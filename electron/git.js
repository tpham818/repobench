'use strict';

const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BUFFER = 64 * 1024 * 1024;

function gitEnv() {
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_EDITOR: 'true',
  };
}

/** Run a git command in a repo. Never rejects; returns a result object. */
function git(repo, args, opts = {}) {
  const { env: extraEnv, ...rest } = opts;
  return new Promise((resolve) => {
    execFile(
      'git',
      ['--no-pager', '-c', 'color.ui=false', '-c', 'core.quotepath=false', ...args],
      {
        cwd: repo,
        maxBuffer: MAX_BUFFER,
        env: { ...gitEnv(), ...(extraEnv || {}) },
        ...rest,
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: stdout || '',
          stderr: stderr || (err ? String(err.message || err) : ''),
          code: err ? err.code : 0,
        });
      },
    );
  });
}

function toResult(r) {
  const message = (r.ok ? r.stdout + r.stderr : r.stderr || r.stdout).trim();
  return { ok: r.ok, message };
}

/* ------------------------------------------------------------------ */
/* Repository discovery                                                */
/* ------------------------------------------------------------------ */

function isRepo(dir) {
  try {
    const stat = fs.statSync(path.join(dir, '.git'));
    return stat.isDirectory() || stat.isFile();
  } catch {
    return false;
  }
}

const SKIP_DIRS = new Set([
  'node_modules',
  'Library',
  'Applications',
  'System',
  'Volumes',
  'Pods',
  '.Trash',
]);

function discoverRepos(root, maxDepth = 2) {
  const found = [];
  const seen = new Set();

  const walk = (dir, depth) => {
    if (found.length >= 300) return;
    const real = (() => {
      try {
        return fs.realpathSync(dir);
      } catch {
        return dir;
      }
    })();
    if (seen.has(real)) return;
    seen.add(real);

    if (isRepo(dir)) {
      found.push(dir);
      return;
    }
    if (depth >= maxDepth) return;

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), depth + 1);
    }
  };

  walk(root, 0);
  return found.sort((a, b) => a.localeCompare(b));
}

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

function parseStatus(out) {
  const result = {
    branch: null,
    oid: null,
    upstream: null,
    ahead: 0,
    behind: 0,
    detached: false,
    files: [],
  };

  const tokens = out.split('\0');
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;

    if (token.startsWith('# ')) {
      const parts = token.slice(2).split(' ');
      const key = parts[0];
      const rest = parts.slice(1).join(' ');
      if (key === 'branch.oid') result.oid = rest;
      else if (key === 'branch.head') {
        result.branch = rest;
        if (rest === '(detached)') result.detached = true;
      } else if (key === 'branch.upstream') result.upstream = rest;
      else if (key === 'branch.ab') {
        result.ahead = parseInt(parts[1]?.replace('+', ''), 10) || 0;
        result.behind = parseInt(parts[2]?.replace('-', ''), 10) || 0;
      }
      continue;
    }

    const kind = token[0];

    if (kind === '?') {
      result.files.push({
        path: token.slice(2),
        untracked: true,
        index: '.',
        workdir: '?',
        type: 'untracked',
      });
      continue;
    }
    if (kind === '!') continue;

    if (kind === '1') {
      const m = token.match(/^1 (\S)(\S) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (.*)$/);
      if (!m) continue;
      result.files.push({
        index: m[1],
        workdir: m[2],
        path: m[9],
        untracked: false,
        type: 'ordinary',
      });
      continue;
    }

    if (kind === '2') {
      const m = token.match(/^2 (\S)(\S) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (.*)$/);
      if (!m) continue;
      const origPath = tokens[i + 1] || '';
      i += 1;
      result.files.push({
        index: m[1],
        workdir: m[2],
        path: m[10],
        origPath,
        untracked: false,
        type: 'rename',
      });
      continue;
    }

    if (kind === 'u') {
      const m = token.match(/^u (\S)(\S) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (.*)$/);
      if (!m) continue;
      result.files.push({
        index: m[1],
        workdir: m[2],
        path: m[11],
        untracked: false,
        type: 'unmerged',
      });
      continue;
    }
  }

  return result;
}

async function getStatus(repo) {
  const r = await git(repo, [
    'status',
    '--porcelain=v2',
    '--branch',
    '--untracked-files=all',
    '-z',
  ]);
  if (!r.ok) throw new Error(r.stderr || 'git status failed');
  const status = parseStatus(r.stdout);

  // Include file mtimes so polling can detect content edits to files that were
  // already modified (git status itself does not change in that case).
  for (const file of status.files) {
    try {
      file.mtimeMs = fs.statSync(path.join(repo, file.path)).mtimeMs;
    } catch {
      file.mtimeMs = 0;
    }
  }

  return status;
}

/* ------------------------------------------------------------------ */
/* Branches                                                            */
/* ------------------------------------------------------------------ */

/**
 * Map local branch refs to every worktree path where they are checked out.
 * A branch is normally checked out at most once, but `git worktree add
 * --force` can check the same branch out in more than one worktree.
 */
async function getWorktreeBranches(repo) {
  const r = await git(repo, ['worktree', 'list', '--porcelain']);
  const byRef = new Map();
  if (!r.ok) return byRef;

  let worktreePath = '';
  for (const line of r.stdout.split('\n')) {
    if (line.startsWith('worktree ')) {
      worktreePath = line.slice('worktree '.length).trim();
    } else if (line.startsWith('branch ')) {
      const ref = line.slice('branch '.length).trim();
      if (worktreePath && ref) {
        const paths = byRef.get(ref) || [];
        paths.push(worktreePath);
        byRef.set(ref, paths);
      }
    } else if (!line.trim()) {
      worktreePath = '';
    }
  }
  return byRef;
}

async function getWorktrees(repo) {
  const r = await git(repo, ['worktree', 'list', '--porcelain']);
  if (!r.ok) return [];

  const list = [];
  let current = null;

  const flush = () => {
    if (current) {
      list.push(current);
      current = null;
    }
  };

  for (const line of r.stdout.split('\n')) {
    if (line.startsWith('worktree ')) {
      flush();
      current = {
        path: line.slice('worktree '.length).trim(),
        head: '',
        branch: null,
        detached: false,
        bare: false,
      };
    } else if (current && line.startsWith('HEAD ')) {
      current.head = line.slice('HEAD '.length).trim();
    } else if (current && line.startsWith('branch ')) {
      const ref = line.slice('branch '.length).trim();
      current.branch = ref.replace(/^refs\/heads\//, '');
    } else if (current && line === 'detached') {
      current.detached = true;
    } else if (current && line === 'bare') {
      current.bare = true;
    }
  }
  flush();

  return list;
}

async function getBranches(repo) {
  const fmt = [
    '%(refname)',
    '%(refname:short)',
    '%(objectname:short)',
    '%(upstream:short)',
    '%(committerdate:iso8601)',
    '%(subject)',
    '%(symref)',
  ].join('%09');

  const [r, headResult, worktreeBranches, remoteHead, initDefault] = await Promise.all([
    git(repo, ['for-each-ref', `--format=${fmt}`, 'refs/heads', 'refs/remotes']),
    git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']),
    getWorktreeBranches(repo),
    git(repo, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']),
    git(repo, ['config', '--get', 'init.defaultBranch']),
  ]);
  if (!r.ok) return [];

  // Resolve HEAD from this worktree instead of trusting %(HEAD): linked
  // worktrees can otherwise make a second branch look checked out.
  const currentBranch = headResult.ok ? headResult.stdout.trim() : '';

  const branches = [];
  for (const line of r.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [refname, short, sha, upstream, date, subject, symref] = line.split('\t');
    if (!refname || !short) continue;
    if (symref) continue; // skip origin/HEAD style symbolic refs
    const remote = refname.startsWith('refs/remotes/');
    const current = !remote && short === currentBranch;
    const worktreePaths = remote ? [] : worktreeBranches.get(refname) || [];
    branches.push({
      name: short,
      full: refname,
      remote,
      sha: sha || '',
      upstream: upstream || '',
      date: date || '',
      subject: subject || '',
      current,
      worktree: worktreePaths[0] || null,
      worktrees: worktreePaths,
    });
  }

  // Keep the repository's default branch at the top, then sort the rest
  // alphabetically. Pins are handled by the UI as a separate section.
  const localNames = new Set(
    branches.filter((branch) => !branch.remote).map((branch) => branch.name),
  );
  let preferred = '';
  if (remoteHead.ok && remoteHead.stdout.trim()) {
    const ref = remoteHead.stdout.trim().replace(/^[^/]+\//, '');
    if (localNames.has(ref)) preferred = ref;
  }
  if (!preferred && initDefault.ok && initDefault.stdout.trim()) {
    const ref = initDefault.stdout.trim();
    if (localNames.has(ref)) preferred = ref;
  }
  if (!preferred && localNames.has('main')) preferred = 'main';
  if (!preferred && localNames.has('master')) preferred = 'master';

  branches.sort((a, b) => {
    if (a.remote !== b.remote) return a.remote ? 1 : -1;
    if (!a.remote) {
      if (a.name === preferred && b.name !== preferred) return -1;
      if (b.name === preferred && a.name !== preferred) return 1;
    }
    return a.name.localeCompare(b.name);
  });
  return branches;
}

/* ------------------------------------------------------------------ */
/* Log                                                                 */
/* ------------------------------------------------------------------ */

async function getLog(repo, limit = 200, ref = 'HEAD', all = false) {
  const fmt = [
    '%H',
    '%h',
    '%an',
    '%ae',
    '%aI',
    '%cn',
    '%ce',
    '%cI',
    '%P',
    '%T',
    '%D',
    '%s',
    '%b',
  ].join('%x1f');

  const revisions = all ? ['--branches', '--remotes', '--tags'] : [ref || 'HEAD'];
  const r = await git(repo, [
    'log',
    ...revisions,
    '--decorate-refs-exclude=refs/remotes/*/HEAD',
    '-n',
    String(limit),
    `--pretty=format:${fmt}`,
    '-z',
  ]);
  if (!r.ok) {
    if (/does not have any commits|unknown revision|bad default revision|ambiguous argument 'HEAD'/i.test(r.stderr)) {
      return [];
    }
    throw new Error(r.stderr);
  }

  const commits = r.stdout
    .split('\0')
    .filter((record) => record.trim().length > 0)
    .map((record) => {
      const parts = record.split('\x1f');
      const [
        hash,
        short,
        author,
        email,
        authorDate,
        committer,
        committerEmail,
        committerDate,
        parents,
        tree,
        refs,
        subject,
      ] = parts;
      const body = parts.slice(12).join('\x1f').trim();
      return {
        hash,
        short,
        author,
        email,
        date: authorDate,
        authorDate,
        committer: committer || '',
        committerEmail: committerEmail || '',
        committerDate: committerDate || '',
        parents: parents ? parents.split(' ').filter(Boolean) : [],
        tree: tree || '',
        refs: refs ? refs.split(', ').filter(Boolean) : [],
        subject: subject || '',
        body,
      };
    });

  if (all) {
    const head = await git(repo, ['rev-list', 'HEAD', '-n', String(limit)]);
    const headCommits = new Set(
      head.ok ? head.stdout.split('\n').map((hash) => hash.trim()).filter(Boolean) : [],
    );
    for (const commit of commits) {
      commit.onHeadBranch = headCommits.has(commit.hash);
    }
  }

  return commits;
}

/* ------------------------------------------------------------------ */
/* Diffs                                                               */
/* ------------------------------------------------------------------ */

async function getFileDiff(repo, filePath, untracked) {
  const parts = [];

  if (untracked) {
    const r = await git(repo, ['diff', '--no-index', '--', '/dev/null', filePath]);
    if (r.stdout.trim()) parts.push({ label: 'New file', diff: r.stdout });
    return { parts };
  }

  const staged = await git(repo, ['diff', '--cached', '--', filePath]);
  if (staged.stdout.trim()) parts.push({ label: 'Staged', diff: staged.stdout });

  const unstaged = await git(repo, ['diff', '--', filePath]);
  if (unstaged.stdout.trim()) parts.push({ label: 'Unstaged', diff: unstaged.stdout });

  return { parts };
}

async function getCommitDiff(repo, hash) {
  // Diff against the first parent so merge commits show what they brought in.
  // Falls back to `git show` for root commits, which have no parent.
  let r = await git(repo, ['diff', '--no-color', `${hash}^1`, hash]);
  if (!r.ok) r = await git(repo, ['show', '--no-color', '--format=', '--patch', hash]);
  return { ok: r.ok, diff: r.stdout, message: r.ok ? '' : r.stderr || 'Unable to load commit' };
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

async function stage(repo, paths) {
  return toResult(await git(repo, ['add', '--', ...paths]));
}

async function stageAll(repo) {
  return toResult(await git(repo, ['add', '-A']));
}

async function unstage(repo, paths) {
  let r = await git(repo, ['restore', '--staged', '--', ...paths]);
  if (!r.ok) r = await git(repo, ['reset', 'HEAD', '--', ...paths]);
  if (!r.ok) r = await git(repo, ['rm', '-r', '--cached', '--ignore-unmatch', '--', ...paths]);
  return toResult(r);
}

async function untrack(repo, paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
  if (list.length === 0) return { ok: false, message: 'No files selected.' };
  return toResult(
    await git(repo, ['rm', '--cached', '-r', '-f', '--ignore-unmatch', '--', ...list]),
  );
}

async function unstageAll(repo) {
  let r = await git(repo, ['restore', '--staged', '.']);
  if (!r.ok) r = await git(repo, ['reset', 'HEAD']);
  if (!r.ok) r = await git(repo, ['rm', '-r', '--cached', '--ignore-unmatch', '.']);
  return toResult(r);
}

async function discard(repo, entries) {
  const messages = [];
  let ok = true;

  for (const entry of entries) {
    const p = entry.path;
    if (entry.untracked) {
      const r = await git(repo, ['clean', '-f', '--', p]);
      if (!r.ok) {
        ok = false;
        messages.push(r.stderr);
      }
      continue;
    }

    if (entry.index === 'A') {
      // Newly staged file: unstage it, then remove it from the working tree.
      await git(repo, ['restore', '--staged', '--', p]);
      const r = await git(repo, ['clean', '-f', '--', p]);
      if (!r.ok) {
        ok = false;
        messages.push(r.stderr);
      }
      continue;
    }

    const r = await git(repo, ['restore', '--staged', '--worktree', '--', p]);
    if (!r.ok) {
      ok = false;
      messages.push(r.stderr);
    }
  }

  return { ok, message: messages.join('\n').trim() };
}

/**
 * Move selected working-copy files to the operating system's trash. Files that
 * were only staged as new are removed from the index first so they don't linger
 * as staged additions.
 */
async function trash(repo, entries, trashItem) {
  const list = Array.isArray(entries) ? entries : [entries];
  const byPath = new Map();
  for (const entry of list) {
    if (!entry || typeof entry.path !== 'string' || !entry.path) continue;
    const previous = byPath.get(entry.path);
    if (!previous || entry.index === 'A') byPath.set(entry.path, entry);
  }
  if (byPath.size === 0) return { ok: false, message: 'No files selected.' };

  const root = path.resolve(repo);
  let ok = true;
  const messages = [];

  for (const [relative, entry] of byPath) {
    const full = path.resolve(repo, relative);
    if (full === root || !full.startsWith(root + path.sep)) {
      ok = false;
      messages.push(`Refusing to trash path outside repository: ${relative}`);
      continue;
    }

    if (!entry.untracked && entry.index === 'A') {
      const unstaged = await unstage(repo, [relative]);
      if (!unstaged.ok) {
        ok = false;
        messages.push(unstaged.message || `Could not unstage ${relative}`);
        continue;
      }
    }

    try {
      fs.lstatSync(full);
    } catch {
      ok = false;
      messages.push(`File not found: ${relative}`);
      continue;
    }

    try {
      await trashItem(full);
    } catch (error) {
      ok = false;
      messages.push(String(error?.message || error));
    }
  }

  return { ok, message: messages.join('\n').trim() };
}

async function commit(repo, message, amend, signOff = false) {
  if (!message || !message.trim()) {
    if (!amend) return { ok: false, message: 'Commit message is required.' };
  }
  const args = ['commit'];
  if (amend) args.push('--amend');
  if (signOff) args.push('--signoff');
  if (message && message.trim()) {
    args.push('-m', message);
  } else {
    args.push('--no-edit');
  }
  return toResult(await git(repo, args));
}

async function amendMessage(repo, message) {
  if (!message || !message.trim()) {
    return { ok: false, message: 'Commit message is required.' };
  }
  // --only keeps already-staged changes out of the amended commit.
  return toResult(await git(repo, ['commit', '--amend', '--only', '-m', message]));
}

async function currentBranch(repo) {
  const r = await git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return r.ok ? r.stdout.trim() : '';
}

async function firstRemote(repo) {
  const r = await git(repo, ['remote']);
  const remotes = r.ok ? r.stdout.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  return remotes.includes('origin') ? 'origin' : remotes[0] || 'origin';
}

async function push(repo) {
  let r = await git(repo, ['push']);
  if (!r.ok && /no upstream branch|has no upstream/i.test(r.stderr)) {
    const branch = await currentBranch(repo);
    const remote = await firstRemote(repo);
    r = await git(repo, ['push', '-u', remote, branch]);
  }
  return toResult(r);
}

async function pull(repo) {
  return toResult(await git(repo, ['pull']));
}

async function fetchRemotes(repo) {
  return toResult(await git(repo, ['fetch', '--all', '--prune']));
}

async function stashList(repo) {
  const r = await git(repo, [
    'stash',
    'list',
    '--pretty=format:%gd%x1f%H%x1f%gs%x1f%ci',
  ]);
  if (!r.ok) return [];
  return r.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [ref, hash, message, date] = line.split('\x1f');
      return {
        ref,
        hash: hash || '',
        message: message || '',
        date: date || '',
      };
    });
}

async function getStashDiff(repo, ref) {
  const r = await git(repo, ['stash', 'show', '--no-color', '--patch', ref]);
  return { ok: r.ok, diff: r.stdout, message: r.ok ? '' : r.stderr || 'Unable to load stash' };
}

async function getTags(repo) {
  const fmt = '%(refname:short)%09%(objectname:short)%09%(creatordate:iso8601)';
  const r = await git(repo, ['for-each-ref', `--format=${fmt}`, 'refs/tags']);
  if (!r.ok) return [];
  return r.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, sha, date] = line.split('\t');
      return { name, sha: sha || '', date: date || '' };
    });
}

async function getRemotes(repo) {
  const r = await git(repo, ['remote', '-v']);
  if (!r.ok) return [];
  const byName = new Map();
  for (const line of r.stdout.split('\n')) {
    const match = line.match(/^(\S+)\t(.+?) \((fetch|push)\)$/);
    if (!match) continue;
    const [, name, url] = match;
    if (!byName.has(name)) byName.set(name, { name, url });
  }
  return [...byName.values()];
}

async function getIdentity(repo) {
  const [name, email] = await Promise.all([
    git(repo, ['config', 'user.name']),
    git(repo, ['config', 'user.email']),
  ]);
  return {
    name: name.ok ? name.stdout.trim() : '',
    email: email.ok ? email.stdout.trim() : '',
  };
}

async function stashSave(repo, message, includeUntracked = true, entries = null) {
  if (Array.isArray(entries) && entries.length > 0) {
    return stashSelected(repo, message, includeUntracked !== false, entries);
  }
  const args = ['stash', 'push'];
  if (includeUntracked) args.push('--include-untracked');
  if (message && message.trim()) args.push('-m', message.trim());
  return toResult(await git(repo, args));
}

/**
 * Stash only the selected paths, leaving every other staged/unstaged change
 * untouched. `git stash push -- <pathspec>` still captures unrelated staged
 * changes and can include other paths in the stash object, so build a partial
 * stash commit with a temporary index instead.
 */
async function stashSelected(repo, message, includeUntracked, entries) {
  const headResult = await git(repo, ['rev-parse', '--verify', 'HEAD']);
  if (!headResult.ok) {
    return { ok: false, message: 'Cannot stash changes before the first commit.' };
  }
  const head = headResult.stdout.trim();

  const selected = entries.filter(
    (entry) => entry && entry.path && (!entry.untracked || includeUntracked),
  );
  if (selected.length === 0) return { ok: false, message: 'No changes to stash.' };
  if (selected.some((entry) => entry.type === 'unmerged')) {
    return { ok: false, message: 'Resolve merge conflicts before stashing selected files.' };
  }

  const trackedPaths = [];
  const untrackedPaths = [];
  const seenTracked = new Set();
  const seenUntracked = new Set();
  for (const entry of selected) {
    if (entry.untracked) {
      if (!seenUntracked.has(entry.path)) {
        seenUntracked.add(entry.path);
        untrackedPaths.push(entry.path);
      }
      continue;
    }
    for (const relative of [entry.path, entry.origPath]) {
      if (relative && !seenTracked.has(relative)) {
        seenTracked.add(relative);
        trackedPaths.push(relative);
      }
    }
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repobench-stash-'));
  const workIndex = path.join(tempDir, 'work.index');
  const stagedIndex = path.join(tempDir, 'staged.index');
  const untrackedIndex = path.join(tempDir, 'untracked.index');

  try {
    // Worktree tree for tracked selected paths.
    let r = await git(repo, ['read-tree', head], { env: { GIT_INDEX_FILE: workIndex } });
    if (!r.ok) return toResult(r);
    if (trackedPaths.length > 0) {
      r = await git(repo, ['add', '-A', '--', ...trackedPaths], {
        env: { GIT_INDEX_FILE: workIndex },
      });
      if (!r.ok) return toResult(r);
    }
    const workTreeResult = await git(repo, ['write-tree'], {
      env: { GIT_INDEX_FILE: workIndex },
    });
    if (!workTreeResult.ok) return toResult(workTreeResult);
    const workTree = workTreeResult.stdout.trim();

    // Index tree for tracked selected paths, copied from the real index.
    r = await git(repo, ['read-tree', head], { env: { GIT_INDEX_FILE: stagedIndex } });
    if (!r.ok) return toResult(r);

    if (trackedPaths.length > 0) {
      const ls = await git(repo, ['ls-files', '-s', '-z', '--', ...trackedPaths]);
      if (!ls.ok) return toResult(ls);
      const indexEntries = new Map();
      for (const record of ls.stdout.split('\0')) {
        if (!record) continue;
        const tab = record.indexOf('\t');
        if (tab === -1) continue;
        const [mode, sha, stage] = record.slice(0, tab).split(' ');
        const relative = record.slice(tab + 1);
        if (!indexEntries.has(relative)) indexEntries.set(relative, []);
        indexEntries.get(relative).push({ mode, sha, stage });
      }

      for (const relative of trackedPaths) {
        const list = indexEntries.get(relative) || [];
        if (list.some((item) => item.stage !== '0')) {
          return { ok: false, message: 'Resolve merge conflicts before stashing selected files.' };
        }
        const entry = list[0];
        const args = entry
          ? ['update-index', '--add', '--cacheinfo', entry.mode, entry.sha, relative]
          : ['update-index', '--force-remove', '--', relative];
        const updated = await git(repo, args, { env: { GIT_INDEX_FILE: stagedIndex } });
        if (!updated.ok) return toResult(updated);
      }
    }

    const stagedTreeResult = await git(repo, ['write-tree'], {
      env: { GIT_INDEX_FILE: stagedIndex },
    });
    if (!stagedTreeResult.ok) return toResult(stagedTreeResult);
    const stagedTree = stagedTreeResult.stdout.trim();

    // Untracked selected files live in a third parent, like git stash does.
    let untrackedTree = '';
    if (untrackedPaths.length > 0) {
      r = await git(repo, ['read-tree', '--empty'], {
        env: { GIT_INDEX_FILE: untrackedIndex },
      });
      if (!r.ok) return toResult(r);
      r = await git(repo, ['add', '-f', '--', ...untrackedPaths], {
        env: { GIT_INDEX_FILE: untrackedIndex },
      });
      if (!r.ok) return toResult(r);
      const untrackedTreeResult = await git(repo, ['write-tree'], {
        env: { GIT_INDEX_FILE: untrackedIndex },
      });
      if (!untrackedTreeResult.ok) return toResult(untrackedTreeResult);
      untrackedTree = untrackedTreeResult.stdout.trim();
    }

    const headTreeResult = await git(repo, ['rev-parse', `${head}^{tree}`]);
    if (!headTreeResult.ok) return toResult(headTreeResult);
    const headTree = headTreeResult.stdout.trim();
    if (workTree === headTree && stagedTree === headTree && untrackedPaths.length === 0) {
      return { ok: false, message: 'No changes to stash.' };
    }

    const branch = await currentBranch(repo);
    const label = branch && branch !== 'HEAD' ? branch : head.slice(0, 7);
    const cleanMessage = ((message || '').trim() || `WIP on ${label}`).replace(/\r?\n/g, ' ');

    const indexCommitResult = await git(repo, [
      'commit-tree',
      stagedTree,
      '-p',
      head,
      '-m',
      `index on ${label}: ${cleanMessage}`,
    ]);
    if (!indexCommitResult.ok) return toResult(indexCommitResult);
    const indexCommit = indexCommitResult.stdout.trim();

    let untrackedCommit = '';
    if (untrackedTree) {
      const untrackedCommitResult = await git(repo, [
        'commit-tree',
        untrackedTree,
        '-m',
        `untracked files on ${label}: ${cleanMessage}`,
      ]);
      if (!untrackedCommitResult.ok) return toResult(untrackedCommitResult);
      untrackedCommit = untrackedCommitResult.stdout.trim();
    }

    const commitArgs = ['commit-tree', workTree, '-p', head, '-p', indexCommit];
    if (untrackedCommit) commitArgs.push('-p', untrackedCommit);
    commitArgs.push('-m', `On ${label}: ${cleanMessage}`);
    const stashCommitResult = await git(repo, commitArgs);
    if (!stashCommitResult.ok) return toResult(stashCommitResult);
    const stashCommit = stashCommitResult.stdout.trim();

    const stored = await git(repo, [
      'stash',
      'store',
      '-m',
      `On ${label}: ${cleanMessage}`,
      stashCommit,
    ]);
    if (!stored.ok) return toResult(stored);

    // Reset only the stashed paths in the real index and working tree.
    const inHead = new Set();
    if (trackedPaths.length > 0) {
      const headPathsResult = await git(repo, [
        'ls-tree',
        '-r',
        '-z',
        '--name-only',
        head,
        '--',
        ...trackedPaths,
      ]);
      if (headPathsResult.ok) {
        for (const relative of headPathsResult.stdout.split('\0')) {
          if (relative) inHead.add(relative);
        }
      }
    }

    let ok = true;
    const messages = [];
    for (const relative of trackedPaths) {
      if (inHead.has(relative)) {
        const restored = await git(repo, [
          'restore',
          '--source=HEAD',
          '--staged',
          '--worktree',
          '--',
          relative,
        ]);
        if (!restored.ok) {
          ok = false;
          messages.push(restored.stderr || `Could not restore ${relative}`);
        }
      } else {
        await git(repo, ['rm', '--cached', '-f', '--ignore-unmatch', '--', relative]);
        const cleaned = await git(repo, ['clean', '-f', '-d', '--', relative]);
        if (!cleaned.ok) {
          ok = false;
          messages.push(cleaned.stderr || `Could not remove ${relative}`);
        }
      }
    }
    for (const relative of untrackedPaths) {
      const cleaned = await git(repo, ['clean', '-f', '-d', '--', relative]);
      if (!cleaned.ok) {
        ok = false;
        messages.push(cleaned.stderr || `Could not remove ${relative}`);
      }
    }

    return { ok, message: messages.join('\n').trim() };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup failures */
    }
  }
}

async function stashPop(repo, ref) {
  return toResult(await git(repo, ['stash', 'pop', ref]));
}

async function stashApply(repo, ref, options = {}) {
  const args = ['stash', options.deleteAfter ? 'pop' : 'apply'];
  if (options.restoreIndex) args.push('--index');
  args.push(ref);
  return toResult(await git(repo, args));
}

async function stashDrop(repo, ref) {
  return toResult(await git(repo, ['stash', 'drop', ref]));
}

function gitWithInput(repo, args, input) {
  return new Promise((resolve) => {
    const child = spawn(
      'git',
      ['--no-pager', '-c', 'color.ui=false', '-c', 'core.quotepath=false', ...args],
      { cwd: repo, env: gitEnv() },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      resolve({ ok: false, stdout, stderr: String(error.message || error), code: -1 });
    });
    child.on('close', (code) => {
      resolve({ ok: code === 0, stdout, stderr, code });
    });
    child.stdin.write(input || '');
    child.stdin.end();
  });
}

/**
 * Apply a single-hunk patch produced from the working diff.
 * mode: stage   -> apply to the index
 *       unstage -> reverse-apply a staged hunk back out of the index
 *       discard -> reverse-apply an unstaged hunk to the working tree
 */
async function applyHunk(repo, patch, mode) {
  if (typeof patch !== 'string' || !patch.trim()) {
    return { ok: false, message: 'Empty patch.' };
  }
  const args = ['apply', '--whitespace=nowarn'];
  if (mode === 'stage') args.push('--cached');
  else if (mode === 'unstage') args.push('--cached', '--reverse');
  else if (mode === 'discard') args.push('--reverse');
  else return { ok: false, message: 'Unknown hunk action.' };

  const input = patch.endsWith('\n') ? patch : patch + '\n';
  return toResult(await gitWithInput(repo, args, input));
}

async function merge(repo, branch, options = {}) {
  const args = ['merge'];
  if (options.squash) args.push('--squash');
  else if (options.noFastForward) args.push('--no-ff');
  args.push('--no-edit', branch);

  const result = await git(repo, args);
  if (!result.ok) return toResult(result);

  if (options.squash) {
    if (options.commit === false) {
      return {
        ok: true,
        message: 'Merge applied. Changes are staged for you to commit.',
      };
    }
    return toResult(
      await git(repo, ['commit', '-m', options.message || `Merge branch '${branch}'`]),
    );
  }

  return { ok: true, message: 'Merged.' };
}

async function squash(repo, count, message) {
  if (!Number.isInteger(count) || count < 2) {
    return { ok: false, message: 'Select at least two commits to squash.' };
  }
  if (!message || !message.trim()) {
    return { ok: false, message: 'A squash message is required.' };
  }
  const reset = await git(repo, ['reset', '--soft', `HEAD~${count}`]);
  if (!reset.ok) return toResult(reset);
  return toResult(await git(repo, ['commit', '-m', message]));
}

async function runScriptedRebase(repo, base, todo, message) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repobench-rebase-'));
  const todoPath = path.join(tempDir, 'todo.txt');
  const messagePath = path.join(tempDir, 'message.txt');
  const sequenceEditor = path.join(tempDir, 'sequence-editor.sh');
  const commitEditor = path.join(tempDir, 'commit-editor.sh');

  fs.writeFileSync(todoPath, todo + '\n');
  fs.writeFileSync(messagePath, (message || '').trim() + '\n');
  fs.writeFileSync(sequenceEditor, `#!/bin/sh\ncp "${todoPath}" "$1"\n`);
  fs.writeFileSync(commitEditor, `#!/bin/sh\ncp "${messagePath}" "$1"\n`);
  fs.chmodSync(sequenceEditor, 0o755);
  fs.chmodSync(commitEditor, 0o755);

  const rebase = await git(repo, ['rebase', '-i', base], {
    env: {
      ...gitEnv(),
      GIT_SEQUENCE_EDITOR: sequenceEditor,
      GIT_EDITOR: commitEditor,
    },
  });

  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    /* ignore cleanup failures */
  }

  if (!rebase.ok) {
    await git(repo, ['rebase', '--abort']);
    return { ok: false, message: rebase.stderr || 'History rewrite failed.' };
  }

  return { ok: true, message: '' };
}

/**
 * Temporarily stash all local changes before an operation that needs a clean
 * working tree/index (such as a middle-of-history squash or message rewrite).
 */
async function preserveLocalChanges(repo, label) {
  const status = await getStatus(repo);
  if (status.files.length === 0) return { active: false };
  if (status.files.some((file) => file.type === 'unmerged')) {
    return { active: false, error: 'Resolve merge conflicts before rewriting history.' };
  }

  const marker = `repobench-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const saved = await git(repo, ['stash', 'push', '--include-untracked', '-m', marker]);
  if (!saved.ok) {
    return {
      active: false,
      error: saved.stderr || computedMessage(saved) || 'Could not preserve local changes.',
    };
  }

  const top = await git(repo, ['stash', 'list', '-1', '--pretty=format:%s']);
  if (!top.ok || !top.stdout.includes(marker)) {
    return { active: false, error: 'Could not preserve local changes.' };
  }
  return { active: true, marker };
}

function computedMessage(result) {
  return (result.stdout + result.stderr).trim();
}

async function restoreLocalChanges(repo, preserved) {
  if (!preserved || !preserved.active) return { ok: true, message: '' };

  const top = await git(repo, ['stash', 'list', '-1', '--pretty=format:%s']);
  if (!top.ok || !top.stdout.includes(preserved.marker)) {
    return { ok: false, message: 'The saved local changes could not be found in the stash.' };
  }

  const popped = await git(repo, ['stash', 'pop', '--index', 'stash@{0}']);
  if (popped.ok) return { ok: true, message: '' };
  return {
    ok: false,
    message: computedMessage(popped) || 'Could not restore local changes.',
  };
}

async function finishWithLocalChanges(repo, preserved, result) {
  const restored = await restoreLocalChanges(repo, preserved);
  if (restored.ok) return result;
  const prefix = result.ok
    ? 'Commits were squashed, but local changes could not be restored automatically.'
    : `${result.message || 'History rewrite failed.'}\nLocal changes could not be restored automatically.`;
  return {
    ok: false,
    message: `${prefix} ${restored.message}\nYour changes are preserved in stash@{0}.`,
  };
}

/**
 * Squash a contiguous range of commits on the current branch.
 * Tip ranges use reset --soft; middle ranges use a scripted interactive rebase.
 * Local working-copy changes are stashed and restored around the rewrite.
 */
async function squashRange(repo, oldest, newest, message) {
  if (!oldest || !newest) return { ok: false, message: 'Select a commit range.' };
  if (oldest === newest) return { ok: false, message: 'Select at least two commits.' };
  if (!message || !message.trim()) {
    return { ok: false, message: 'A squash message is required.' };
  }

  const headResult = await git(repo, ['rev-parse', 'HEAD']);
  if (!headResult.ok) return { ok: false, message: 'This repository has no commits.' };
  const head = headResult.stdout.trim();

  const oldestResult = await git(repo, ['rev-parse', '--verify', `${oldest}^{commit}`]);
  const newestResult = await git(repo, ['rev-parse', '--verify', `${newest}^{commit}`]);
  if (!oldestResult.ok || !newestResult.ok) {
    return { ok: false, message: 'One of the selected commits could not be resolved.' };
  }
  const oldestSha = oldestResult.stdout.trim();
  const newestSha = newestResult.stdout.trim();

  let check = await git(repo, ['merge-base', '--is-ancestor', newestSha, head]);
  if (!check.ok) return { ok: false, message: 'The selected range is not on the current branch.' };
  check = await git(repo, ['merge-base', '--is-ancestor', oldestSha, newestSha]);
  if (!check.ok) return { ok: false, message: 'Select a contiguous range of commits.' };

  const parentResult = await git(repo, ['rev-parse', '--verify', `${oldestSha}^`]);
  if (!parentResult.ok) return { ok: false, message: "The initial commit can't be squashed." };
  const base = parentResult.stdout.trim();

  const merges = await git(repo, ['rev-list', '--merges', `${base}..${newestSha}`]);
  if (merges.ok && merges.stdout.trim()) {
    return {
      ok: false,
      message: 'Squashing a range that contains a merge commit is not supported yet.',
    };
  }

  // Validate the commit list before touching the working copy.
  let list = [];
  let oldestIndex = -1;
  let newestIndex = -1;
  if (newestSha !== head) {
    const log = await git(repo, ['log', '--reverse', '--format=%H%x1f%s', `${base}..HEAD`]);
    if (!log.ok) return toResult(log);
    list = log.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, subject] = line.split('\x1f');
        return { hash, subject: subject || '' };
      });
    oldestIndex = list.findIndex((commit) => commit.hash === oldestSha);
    newestIndex = list.findIndex((commit) => commit.hash === newestSha);
    if (oldestIndex === -1 || newestIndex === -1 || oldestIndex >= newestIndex) {
      return { ok: false, message: 'The selected range could not be found.' };
    }
  }

  const preserved = await preserveLocalChanges(repo, 'squash');
  if (preserved.error) return { ok: false, message: preserved.error };

  if (newestSha === head) {
    const reset = await git(repo, ['reset', '--soft', base]);
    if (!reset.ok) return finishWithLocalChanges(repo, preserved, toResult(reset));
    const committed = toResult(await git(repo, ['commit', '-m', message]));
    return finishWithLocalChanges(repo, preserved, committed);
  }

  const todo = list
    .map((commit, index) => {
      const command = index > oldestIndex && index <= newestIndex ? 'squash' : 'pick';
      return `${command} ${commit.hash} ${commit.subject}`;
    })
    .join('\n');

  const result = await runScriptedRebase(repo, base, todo, message);
  return finishWithLocalChanges(
    repo,
    preserved,
    result.ok ? { ok: true, message: 'Commits squashed.' } : result,
  );
}

async function editCommitMessage(repo, hash, message) {
  if (!message || !message.trim()) {
    return { ok: false, message: 'A commit message is required.' };
  }
  if (!hash) return { ok: false, message: 'Select a commit.' };

  const head = await git(repo, ['rev-parse', 'HEAD']);
  if (!head.ok) return { ok: false, message: 'This repository has no commits.' };
  const headSha = head.stdout.trim();

  const resolved = await git(repo, ['rev-parse', '--verify', `${hash}^{commit}`]);
  if (!resolved.ok) return { ok: false, message: 'The selected commit could not be resolved.' };
  const sha = resolved.stdout.trim();

  if (sha === headSha) return amendMessage(repo, message);

  const ancestor = await git(repo, ['merge-base', '--is-ancestor', sha, headSha]);
  if (!ancestor.ok) {
    return { ok: false, message: 'The selected commit is not on the current branch.' };
  }

  const parent = await git(repo, ['rev-parse', '--verify', `${sha}^`]);
  if (!parent.ok) return { ok: false, message: "Editing the initial commit isn't supported yet." };
  const base = parent.stdout.trim();

  const merges = await git(repo, ['rev-list', '--merges', `${base}..HEAD`]);
  if (merges.ok && merges.stdout.trim()) {
    return {
      ok: false,
      message: 'Editing messages across merge commits is not supported yet.',
    };
  }

  const log = await git(repo, ['log', '--reverse', '--format=%H%x1f%s', `${base}..HEAD`]);
  if (!log.ok) return toResult(log);

  const list = log.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [commitHash, subject] = line.split('\x1f');
      return { hash: commitHash, subject: subject || '' };
    });

  const index = list.findIndex((commit) => commit.hash === sha);
  if (index === -1) return { ok: false, message: 'The selected commit could not be found.' };

  const todo = list
    .map((commit, position) => {
      const command = position === index ? 'reword' : 'pick';
      return `${command} ${commit.hash} ${commit.subject}`;
    })
    .join('\n');

  const result = await runScriptedRebase(repo, base, todo, message);
  return result.ok ? { ok: true, message: 'Commit message updated.' } : result;
}

async function resetToCommit(repo, hash, mode = 'mixed') {
  const allowed = new Set(['soft', 'mixed', 'hard']);
  if (!allowed.has(mode)) return { ok: false, message: 'Unknown reset mode.' };
  if (!hash) return { ok: false, message: 'Select a commit.' };
  return toResult(await git(repo, ['reset', `--${mode}`, hash]));
}

async function revertCommits(repo, hashes, options = {}) {
  const list = (Array.isArray(hashes) ? hashes : [hashes]).filter(Boolean);
  if (list.length === 0) return { ok: false, message: 'Select a commit.' };

  for (const hash of list) {
    const parents = await git(repo, ['rev-list', '--parents', '-n', '1', hash]);
    if (!parents.ok) return toResult(parents);
    if (parents.stdout.trim().split(' ').filter(Boolean).length > 2) {
      return { ok: false, message: 'Reverting merge commits is not supported yet.' };
    }
  }

  const autoCommit = options.autoCommit !== false;
  const result = await git(repo, [
    'revert',
    autoCommit ? '--no-edit' : '--no-commit',
    ...list,
  ]);
  if (!result.ok) {
    await git(repo, ['revert', '--abort']);
    return { ok: false, message: result.stderr || 'Revert failed.' };
  }
  return {
    ok: true,
    message: autoCommit
      ? `Reverted ${list.length} commit${list.length === 1 ? '' : 's'}.`
      : `Applied revert for ${list.length} commit${list.length === 1 ? '' : 's'} to the working copy.`,
  };
}

async function undoLastCommit(repo) {
  const head = await git(repo, ['rev-parse', 'HEAD']);
  if (!head.ok) return { ok: false, message: 'There is no commit to undo.' };
  const parent = await git(repo, ['rev-parse', 'HEAD^']);
  if (!parent.ok) return { ok: false, message: "The initial commit can't be undone." };
  return toResult(await git(repo, ['reset', '--soft', 'HEAD^']));
}

async function createBranchAt(repo, name, ref, options = {}) {
  const trimmed = (name || '').trim();
  if (!trimmed) return { ok: false, message: 'Branch name is required.' };
  if (options.checkout === false) {
    return toResult(await git(repo, ['branch', trimmed, ref || 'HEAD']));
  }
  return toResult(await git(repo, ['checkout', '-b', trimmed, ref || 'HEAD']));
}

async function createTagAt(repo, name, ref) {
  const trimmed = (name || '').trim();
  if (!trimmed) return { ok: false, message: 'Tag name is required.' };
  return toResult(await git(repo, ['tag', trimmed, ref || 'HEAD']));
}

async function deleteTag(repo, name) {
  return toResult(await git(repo, ['tag', '-d', name]));
}

async function addRemote(repo, name, url) {
  const trimmedName = (name || '').trim();
  const trimmedUrl = (url || '').trim();
  if (!trimmedName || !trimmedUrl) return { ok: false, message: 'Remote name and URL are required.' };
  return toResult(await git(repo, ['remote', 'add', trimmedName, trimmedUrl]));
}

async function removeRemote(repo, name) {
  return toResult(await git(repo, ['remote', 'remove', name]));
}

async function setRemoteUrl(repo, name, url) {
  const trimmedUrl = (url || '').trim();
  if (!trimmedUrl) return { ok: false, message: 'Remote URL is required.' };
  return toResult(await git(repo, ['remote', 'set-url', name, trimmedUrl]));
}

async function sync(repo) {
  const pullResult = await git(repo, ['pull']);
  if (!pullResult.ok) return toResult(pullResult);
  return push(repo);
}

async function forcePush(repo) {
  let result = await git(repo, ['push', '--force-with-lease']);
  if (!result.ok && /no upstream branch|has no upstream/i.test(result.stderr)) {
    const branch = await currentBranch(repo);
    const remote = await firstRemote(repo);
    result = await git(repo, ['push', '--force-with-lease', '-u', remote, branch]);
  }
  return toResult(result);
}

function repoNameFromUrl(url) {
  const cleaned = (url || '').trim().replace(/\/+$/, '');
  const last = cleaned.split(/[/:]/).filter(Boolean).pop() || 'repository';
  return last.replace(/\.git$/i, '') || 'repository';
}

async function cloneRepository(url, parentDir, name) {
  const trimmedUrl = (url || '').trim();
  if (!trimmedUrl) return { ok: false, message: 'Repository URL is required.' };
  if (!parentDir) return { ok: false, message: 'Choose a destination folder.' };

  const parent = path.resolve(parentDir);
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
    return { ok: false, message: 'The destination folder does not exist.' };
  }

  const repoName = (name || '').trim() || repoNameFromUrl(trimmedUrl);
  if (!/^[A-Za-z0-9._-]+$/.test(repoName) || repoName === '.' || repoName === '..') {
    return { ok: false, message: 'Invalid repository folder name.' };
  }

  const destination = path.join(parent, repoName);
  if (fs.existsSync(destination)) {
    return { ok: false, message: `Destination already exists: ${destination}` };
  }

  const result = await git(parent, ['clone', trimmedUrl, destination]);
  if (!result.ok) return { ok: false, message: result.stderr || 'Clone failed.' };

  return { ok: true, message: `Cloned into ${destination}`, path: destination };
}

async function checkout(repo, name, remote) {
  if (remote) {
    const local = name.split('/').slice(1).join('/') || name;
    return toResult(await git(repo, ['checkout', '-b', local, '--track', name]));
  }
  return toResult(await git(repo, ['checkout', name]));
}

/* ------------------------------------------------------------------ */
/* Branch actions                                                      */
/* ------------------------------------------------------------------ */

async function branchUpstream(repo, name) {
  const result = await git(repo, [
    'for-each-ref',
    '--format=%(upstream:short)',
    `refs/heads/${name}`,
  ]);
  return result.ok ? result.stdout.trim() : '';
}

function splitUpstream(upstream) {
  const slash = (upstream || '').indexOf('/');
  if (slash === -1) return null;
  return {
    remote: upstream.slice(0, slash),
    branch: upstream.slice(slash + 1),
  };
}

async function branchWorktree(repo, name) {
  const worktrees = await getWorktreeBranches(repo);
  const paths = worktrees.get(`refs/heads/${name}`) || [];
  if (paths.length === 0) return '';
  const resolved = path.resolve(repo);
  return paths.find((item) => path.resolve(item) === resolved) || paths[0];
}

async function pullBranch(repo, name) {
  const worktree = await branchWorktree(repo, name);
  if (!worktree) {
    return {
      ok: false,
      message: `"${name}" is not checked out in a worktree, so it cannot be pulled safely.`,
    };
  }
  return toResult(await git(worktree, ['pull']));
}

async function pushBranch(repo, name) {
  const worktree = await branchWorktree(repo, name);
  if (worktree) return push(worktree);

  const upstream = await branchUpstream(repo, name);
  const split = splitUpstream(upstream);
  if (split) {
    return toResult(await git(repo, ['push', split.remote, `${name}:${split.branch}`]));
  }

  const remote = await firstRemote(repo);
  return toResult(await git(repo, ['push', '--set-upstream', remote, name]));
}

async function forcePushBranch(repo, name) {
  const worktree = await branchWorktree(repo, name);
  if (worktree) return forcePush(worktree);

  const upstream = await branchUpstream(repo, name);
  const split = splitUpstream(upstream);
  const remote = split ? split.remote : await firstRemote(repo);
  const refspec = split ? `${name}:${split.branch}` : name;
  const args = ['push', '--force-with-lease'];
  if (!upstream) args.push('--set-upstream');
  args.push(remote, refspec);
  return toResult(await git(repo, args));
}

async function renameBranch(repo, name, nextName) {
  const trimmed = (nextName || '').trim();
  if (!trimmed) return { ok: false, message: 'Branch name is required.' };
  if (trimmed === name) return { ok: true, message: '' };
  return toResult(await git(repo, ['branch', '-m', name, trimmed]));
}

function splitRemoteBranch(name) {
  const slash = (name || '').indexOf('/');
  if (slash === -1) return null;
  return {
    remote: name.slice(0, slash),
    branch: name.slice(slash + 1),
  };
}

/** Local branches whose upstream is the given remote branch. */
async function localBranchesTracking(repo, remoteBranch) {
  const r = await git(repo, [
    'for-each-ref',
    '--format=%(refname:short)%09%(upstream:short)',
    'refs/heads',
  ]);
  if (!r.ok) return [];
  return r.stdout
    .split('\n')
    .map((line) => line.split('\t'))
    .filter(([ref, upstream]) => ref && upstream === remoteBranch)
    .map(([ref]) => ref);
}

async function pullRemoteBranch(repo, name) {
  const split = splitRemoteBranch(name);
  if (!split) return { ok: false, message: 'Could not determine the remote branch.' };

  // Prefer pulling the local branch that tracks this remote branch, in the
  // worktree where it is checked out. Otherwise just fetch the remote ref.
  const tracking = await localBranchesTracking(repo, name);
  for (const local of tracking) {
    const worktree = await branchWorktree(repo, local);
    if (worktree) return toResult(await git(worktree, ['pull']));
  }

  const result = await git(repo, ['fetch', split.remote, split.branch]);
  if (result.ok) return { ok: true, message: `Fetched ${name}` };
  return toResult(result);
}

async function trackRemoteBranch(repo, name) {
  const split = splitRemoteBranch(name);
  if (!split) return { ok: false, message: 'Could not determine the remote branch.' };
  const local = split.branch;

  const exists = await git(repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${local}`]);
  if (exists.ok) {
    const r = await git(repo, ['branch', `--set-upstream-to=${name}`, local]);
    if (r.ok) return { ok: true, message: `${local} now tracks ${name}` };
    return toResult(r);
  }

  const r = await git(repo, ['branch', '--track', local, name]);
  if (r.ok) return { ok: true, message: `Created ${local} tracking ${name}` };
  return toResult(r);
}

async function renameRemoteBranch(repo, name, nextName) {
  const split = splitRemoteBranch(name);
  if (!split) return { ok: false, message: 'Could not determine the remote branch.' };
  const trimmed = (nextName || '').trim();
  if (!trimmed) return { ok: false, message: 'Branch name is required.' };
  if (trimmed === split.branch) return { ok: true, message: '' };

  const pushResult = await git(repo, [
    'push',
    split.remote,
    `${name}:refs/heads/${trimmed}`,
  ]);
  if (!pushResult.ok) return toResult(pushResult);

  const deleteResult = await git(repo, ['push', split.remote, '--delete', split.branch]);
  if (!deleteResult.ok) {
    return {
      ok: false,
      message: `Created ${split.remote}/${trimmed}, but deleting ${name} failed: ${
        deleteResult.stderr || deleteResult.stdout
      }`,
    };
  }

  const nextRemoteBranch = `${split.remote}/${trimmed}`;
  for (const local of await localBranchesTracking(repo, name)) {
    await git(repo, ['branch', `--set-upstream-to=${nextRemoteBranch}`, local]);
  }
  await git(repo, ['fetch', split.remote, '--prune']);
  return { ok: true, message: `Renamed ${name} to ${nextRemoteBranch}` };
}

async function deleteRemoteBranch(repo, name) {
  const split = splitRemoteBranch(name);
  if (!split) return { ok: false, message: 'Could not determine the remote branch.' };
  const result = await git(repo, ['push', split.remote, '--delete', split.branch]);
  if (!result.ok) return toResult(result);
  await git(repo, ['fetch', split.remote, '--prune']);
  return { ok: true, message: `Deleted ${name}` };
}

function parseRemoteUrl(raw) {
  const value = (raw || '').trim();
  if (!value) return null;

  // SCP-like syntax: git@github.com:owner/repo.git
  if (!value.includes('://')) {
    const match = value.match(/^(?:[^@/]+@)?([^:/]+):(.+)$/);
    if (match) return { host: match[1], path: match[2] };
    return null;
  }

  try {
    const parsed = new URL(value);
    if (!['http:', 'https:', 'ssh:', 'git:'].includes(parsed.protocol)) return null;
    return { host: parsed.host, path: parsed.pathname.replace(/^\/+/, '') };
  } catch {
    return null;
  }
}

function pullRequestTarget(raw) {
  const parsed = parseRemoteUrl(raw);
  if (!parsed) return null;
  const repoPath = parsed.path.replace(/\/+$/, '').replace(/\.git$/i, '');
  const host = parsed.host.toLowerCase();
  const provider = host.includes('github')
    ? 'github'
    : host.includes('gitlab')
      ? 'gitlab'
      : host.includes('bitbucket')
        ? 'bitbucket'
        : '';
  if (!provider || !repoPath) return null;
  return { provider, host: parsed.host, repoPath };
}

async function pullRequestUrl(repo, branch, remoteBranch = false) {
  const name = (branch || '').trim();
  if (!name) return { ok: false, message: 'Select a branch.' };

  let remote = '';
  let source = name;
  if (remoteBranch) {
    const slash = name.indexOf('/');
    if (slash === -1) return { ok: false, message: 'Could not determine the remote branch.' };
    remote = name.slice(0, slash);
    source = name.slice(slash + 1);
  } else {
    const split = splitUpstream(await branchUpstream(repo, name));
    if (split) {
      remote = split.remote;
      source = split.branch;
    }
  }
  if (!remote) remote = await firstRemote(repo);

  const urlResult = await git(repo, ['remote', 'get-url', remote]);
  if (!urlResult.ok) {
    return { ok: false, message: `Could not read the URL for remote "${remote}".` };
  }

  const target = pullRequestTarget(urlResult.stdout);
  if (!target) {
    return {
      ok: false,
      message: `Creating pull requests is only supported for GitHub, GitLab, and Bitbucket remotes (${remote}).`,
    };
  }

  const encoded = encodeURIComponent(source);
  let url;
  if (target.provider === 'gitlab') {
    url = `https://${target.host}/${target.repoPath}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encoded}`;
  } else if (target.provider === 'bitbucket') {
    url = `https://${target.host}/${target.repoPath}/pull-requests/new?source=${encoded}`;
  } else {
    const sourcePath = source.split('/').map(encodeURIComponent).join('/');
    url = `https://${target.host}/${target.repoPath}/compare/${sourcePath}?expand=1`;
  }

  return { ok: true, message: url, url };
}

async function createBranch(repo, name) {
  const trimmed = (name || '').trim();
  if (!trimmed) return { ok: false, message: 'Branch name is required.' };
  return toResult(await git(repo, ['checkout', '-b', trimmed]));
}

async function deleteBranch(repo, name, options = {}) {
  const upstreamResult = await git(repo, [
    'for-each-ref',
    '--format=%(upstream:short)',
    `refs/heads/${name}`,
  ]);
  const upstream = upstreamResult.ok ? upstreamResult.stdout.trim() : '';

  let localResult;
  if (options.force) {
    localResult = await git(repo, ['branch', '-D', name]);
  } else {
    localResult = await git(repo, ['branch', '-d', name]);

    // `git branch -d` refuses when the branch is merged into HEAD but not into
    // its upstream (e.g. local commits not pushed yet). In that case the
    // commits are already reachable from HEAD, so force deletion is safe.
    if (!localResult.ok) {
      const mergedResult = await git(repo, ['branch', '--merged', 'HEAD', '--format=%(refname:short)']);
      const mergedBranches = mergedResult.ok
        ? mergedResult.stdout.split('\n').map((entry) => entry.trim())
        : [];
      if (mergedBranches.includes(name)) {
        localResult = await git(repo, ['branch', '-D', name]);
      }
    }
  }

  if (!localResult.ok) return toResult(localResult);

  if (!options.deleteRemote || !upstream) return localResult;

  const slash = upstream.indexOf('/');
  if (slash === -1) return localResult;

  const remote = upstream.slice(0, slash);
  const remoteBranch = upstream.slice(slash + 1);
  const remoteResult = await git(repo, ['push', remote, '--delete', remoteBranch]);
  if (!remoteResult.ok) {
    return {
      ok: false,
      localDeleted: true,
      message: `Local branch deleted, but deleting ${upstream} failed: ${
        remoteResult.stderr || remoteResult.stdout
      }`,
    };
  }

  return { ok: true, message: `Deleted ${name} and ${upstream}.` };
}

/**
 * Delete several local branches one by one. A branch Git refuses to delete does
 * not stop the rest; `deleted` lists the local branches that are gone.
 */
async function deleteBranches(repo, names, options = {}) {
  const deleted = [];
  const failures = [];
  const remotesHandled = new Set();

  for (const name of names) {
    // Branches can share an upstream, which can only be deleted once.
    const upstream = options.deleteRemote ? await branchUpstream(repo, name) : '';
    const result = await deleteBranch(repo, name, {
      force: options.force,
      deleteRemote: Boolean(upstream) && !remotesHandled.has(upstream),
    });
    if (result.ok || result.localDeleted) {
      deleted.push(name);
      if (upstream) remotesHandled.add(upstream);
    }
    if (!result.ok) {
      const reason = (result.message || result.stderr || '').trim() || 'Could not delete the branch.';
      failures.push(names.length > 1 ? `${name}: ${reason}` : reason);
    }
  }

  return { ok: failures.length === 0, message: failures.join('\n'), deleted };
}

module.exports = {
  git,
  isRepo,
  discoverRepos,
  getStatus,
  getBranches,
  getWorktrees,
  getLog,
  getTags,
  getRemotes,
  getIdentity,
  getFileDiff,
  getCommitDiff,
  getStashDiff,
  stage,
  stageAll,
  unstage,
  unstageAll,
  untrack,
  discard,
  trash,
  commit,
  amendMessage,
  applyHunk,
  push,
  pull,
  fetchRemotes,
  stashList,
  stashSave,
  stashPop,
  stashApply,
  stashDrop,
  merge,
  squash,
  squashRange,
  editCommitMessage,
  resetToCommit,
  revertCommits,
  undoLastCommit,
  createBranchAt,
  createTagAt,
  deleteTag,
  addRemote,
  removeRemote,
  setRemoteUrl,
  sync,
  forcePush,
  cloneRepository,
  checkout,
  createBranch,
  deleteBranch,
  deleteBranches,
  pullBranch,
  pushBranch,
  forcePushBranch,
  renameBranch,
  pullRemoteBranch,
  trackRemoteBranch,
  renameRemoteBranch,
  deleteRemoteBranch,
  pullRequestUrl,
};

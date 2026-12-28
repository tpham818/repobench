import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type {
  ActionResult,
  Branch,
  Commit,
  DiffPart,
  FileStatus,
  HunkMode,
  Identity,
  Notify,
  Remote,
  Stash,
  Status,
  Tag,
  View,
  Worktree,
} from '../types';
import { basename, countBranches, fileKey, pluralize } from '../util';
import { BranchBulkContextMenu, BranchContextMenu } from './BranchContextMenu';
import { BranchMenu } from './BranchMenu';
import { FileContextMenu } from './FileContextMenu';
import { HistoryView } from './HistoryView';
import { RepoSidebar } from './RepoSidebar';
import { StashesView } from './StashesView';
import { Toolbar } from './Toolbar';
import { WorkingCopy } from './WorkingCopy';
import { WorkingDiff } from './WorkingDiff';

const EMPTY_IDENTITY: Identity = { name: '', email: '' };

type FileSelection = {
  keys: string[];
  anchorKey: string | null;
  activeKey: string | null;
  initialized: boolean;
};

const EMPTY_FILE_SELECTION: FileSelection = {
  keys: [],
  anchorKey: null,
  activeKey: null,
  initialized: false,
};

export function RepoShell({
  repoPath,
  view,
  branchName,
  isMac,
  canBack,
  canForward,
  notify,
  onBack,
  onForward,
  onHome,
  onView,
  onSelectBranch,
  onSwitchWorktree,
  onOpenWorktreeInNewTab,
  openWorktreePaths,
  onAddRepo,
}: {
  repoPath: string;
  view: View;
  branchName?: string;
  isMac: boolean;
  canBack: boolean;
  canForward: boolean;
  notify: Notify;
  onBack: () => void;
  onForward: () => void;
  onHome: () => void;
  onView: (view: View) => void;
  onSelectBranch: (branchName: string) => void;
  onSwitchWorktree: (path: string) => void;
  onOpenWorktreeInNewTab: (path: string) => void;
  openWorktreePaths: string[];
  onAddRepo: () => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [pinnedBranches, setPinnedBranches] = useState<string[]>([]);
  const [commits, setCommits] = useState<Commit[]>([]);
  const [branchCommits, setBranchCommits] = useState<Commit[]>([]);
  const [stashes, setStashes] = useState<Stash[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [remotes, setRemotes] = useState<Remote[]>([]);
  const [worktrees, setWorktrees] = useState<Worktree[]>([]);
  const [identity, setIdentity] = useState<Identity>(EMPTY_IDENTITY);

  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selection, setSelection] = useState<FileSelection>(EMPTY_FILE_SELECTION);
  const [fileMenu, setFileMenu] = useState<{
    x: number;
    y: number;
    keys: string[];
  } | null>(null);
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null);
  const [selectedStash, setSelectedStash] = useState<string | null>(null);

  const [workingParts, setWorkingParts] = useState<DiffPart[]>([]);
  const [workingLoading, setWorkingLoading] = useState(false);
  const [commitDiff, setCommitDiff] = useState('');
  const [commitLoading, setCommitLoading] = useState(false);
  const [stashDiff, setStashDiff] = useState('');
  const [stashLoading, setStashLoading] = useState(false);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [amend, setAmend] = useState(false);
  const [signOff, setSignOff] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<Branch | null>(null);
  const [mergeSquash, setMergeSquash] = useState(false);
  const [mergeNoFastForward, setMergeNoFastForward] = useState(false);
  const [mergeCommit, setMergeCommit] = useState(true);
  const [branchPromptOpen, setBranchPromptOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchParent, setNewBranchParent] = useState('');
  const [newBranchCheckout, setNewBranchCheckout] = useState(true);
  const [deleteBranchTargets, setDeleteBranchTargets] = useState<Branch[]>([]);
  const [deleteBranchesKept, setDeleteBranchesKept] = useState<string[]>([]);
  const [deleteRemoteBranch, setDeleteRemoteBranch] = useState(false);
  const [forceDeleteBranch, setForceDeleteBranch] = useState(false);
  const [stashPromptOpen, setStashPromptOpen] = useState(false);
  const [stashTargets, setStashTargets] = useState<FileStatus[] | null>(null);
  const [stashMessage, setStashMessage] = useState('');
  const [stashIncludeUntracked, setStashIncludeUntracked] = useState(true);
  const [stashApplyTarget, setStashApplyTarget] = useState<Stash | null>(null);
  const [stashRestoreIndex, setStashRestoreIndex] = useState(false);
  const [stashDeleteAfter, setStashDeleteAfter] = useState(false);

  const [branchAnchor, setBranchAnchor] = useState<{ x: number; y: number } | null>(null);
  const [branchContext, setBranchContext] = useState<{
    branch: Branch;
    anchor: { x: number; y: number };
  } | null>(null);
  // Two or more local branches selected in the sidebar, otherwise empty: a
  // single selection is simply the branch whose history is being viewed.
  const [selectedBranchNames, setSelectedBranchNames] = useState<string[]>([]);
  const branchSelectionAnchor = useRef<string | null>(null);
  const [branchBulkAnchor, setBranchBulkAnchor] = useState<{ x: number; y: number } | null>(null);
  const [renameBranchTarget, setRenameBranchTarget] = useState<Branch | null>(null);
  const [renameBranchName, setRenameBranchName] = useState('');
  const [renameRemoteTarget, setRenameRemoteTarget] = useState<Branch | null>(null);
  const [renameRemoteName, setRenameRemoteName] = useState('');
  const [deleteRemoteTarget, setDeleteRemoteTarget] = useState<Branch | null>(null);
  const [tagTarget, setTagTarget] = useState<{ ref: string; label: string } | null>(null);
  const [tagTargetName, setTagTargetName] = useState('');

  const sortedFiles = useMemo(
    () =>
      [...(status?.files ?? [])].sort(
        (a, b) => a.path.localeCompare(b.path) || Number(a.untracked) - Number(b.untracked),
      ),
    [status],
  );
  const fileByKey = useMemo(
    () => new Map(sortedFiles.map((file) => [fileKey(file), file])),
    [sortedFiles],
  );
  const selectedFiles = useMemo(
    () =>
      selection.keys
        .map((key) => fileByKey.get(key))
        .filter((file): file is FileStatus => Boolean(file)),
    [selection.keys, fileByKey],
  );
  const activeFile =
    selectedFiles.find((file) => fileKey(file) === selection.activeKey) ??
    selectedFiles[0] ??
    null;
  const selectedKeySet = useMemo(() => new Set(selection.keys), [selection.keys]);
  const fileMenuFiles = useMemo(() => {
    if (!fileMenu) return [];
    const keys = new Set(fileMenu.keys);
    return sortedFiles.filter((file) => keys.has(fileKey(file)));
  }, [fileMenu, sortedFiles]);

  const multiSelection = useMemo(() => {
    const names = new Set(selectedBranchNames);
    const existing = branches.filter((branch) => !branch.remote && names.has(branch.name));
    return existing.length > 1 ? existing : [];
  }, [selectedBranchNames, branches]);
  const multiBranches = useMemo(
    () => multiSelection.map((branch) => branch.name),
    [multiSelection],
  );
  const deleteUpstreams = [
    ...new Set(deleteBranchTargets.map((branch) => branch.upstream).filter(Boolean)),
  ];

  // Navigating anywhere outside the selected branches drops the selection.
  useEffect(() => {
    setSelectedBranchNames((prev) =>
      prev.length === 0 || (view === 'branch' && branchName && prev.includes(branchName))
        ? prev
        : [],
    );
  }, [view, branchName, repoPath]);

  const refresh = useCallback(async () => {
    try {
      const [
        nextStatus,
        nextBranches,
        nextPinnedBranches,
        nextCommits,
        nextStashes,
        nextTags,
        nextRemotes,
        nextWorktrees,
        nextIdentity,
      ] = await Promise.all([
        api.status(repoPath),
        api.branches(repoPath),
        api.pinnedBranches(repoPath),
        api.log(repoPath, 300, 'HEAD', true),
        api.stashList(repoPath),
        api.tags(repoPath),
        api.remotes(repoPath),
        api.worktrees(repoPath),
        api.identity(repoPath),
      ]);
      setStatus(nextStatus);
      setBranches(nextBranches);
      setPinnedBranches(nextPinnedBranches);
      setCommits(nextCommits);
      setStashes(nextStashes);
      setTags(nextTags);
      setRemotes(nextRemotes);
      setWorktrees(nextWorktrees);
      setIdentity(nextIdentity);
    } catch (error: any) {
      notify('err', error?.message || String(error));
    } finally {
      setLoading(false);
    }
  }, [repoPath, notify]);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  // Poll the working tree so external edits show up without a manual refresh.
  const quietRefreshBusy = useRef(false);
  const refreshStatusQuiet = useCallback(async () => {
    if (quietRefreshBusy.current) return;
    quietRefreshBusy.current = true;
    try {
      const [nextStatus, nextStashes] = await Promise.all([
        api.status(repoPath),
        api.stashList(repoPath),
      ]);
      setStatus((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(nextStatus) ? prev : nextStatus,
      );
      setStashes((prev) =>
        JSON.stringify(prev) === JSON.stringify(nextStashes) ? prev : nextStashes,
      );
    } catch {
      /* ignore transient errors while the repo is changing */
    } finally {
      quietRefreshBusy.current = false;
    }
  }, [repoPath]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') refreshStatusQuiet();
    };
    const interval = window.setInterval(tick, 2000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refreshStatusQuiet]);

  useEffect(() => {
    if (!status) return;
    setSelection((prev) => {
      const available = new Map(sortedFiles.map((file) => [fileKey(file), file]));
      const hadKeys = prev.keys.length > 0;
      let keys = prev.keys.filter((key) => available.has(key));
      let anchorKey =
        prev.anchorKey && available.has(prev.anchorKey) ? prev.anchorKey : null;
      let activeKey = prev.activeKey && available.has(prev.activeKey) ? prev.activeKey : null;

      if (keys.length === 0 && sortedFiles.length > 0 && (hadKeys || !prev.initialized)) {
        const firstKey = fileKey(sortedFiles[0]);
        keys = [firstKey];
        anchorKey = firstKey;
        activeKey = firstKey;
      } else if (keys.length > 0) {
        if (!activeKey) activeKey = keys[0];
        if (!anchorKey) anchorKey = activeKey;
      }

      const unchanged =
        keys.length === prev.keys.length &&
        keys.every((key, index) => key === prev.keys[index]) &&
        anchorKey === prev.anchorKey &&
        activeKey === prev.activeKey;
      if (unchanged) return prev;
      return {
        keys,
        anchorKey,
        activeKey,
        initialized: prev.initialized || keys.length > 0,
      };
    });
  }, [status, sortedFiles]);

  useEffect(() => {
    if (view !== 'working') setFileMenu(null);
  }, [view]);

  useEffect(() => {
    if (view !== 'branch' || !branchName) {
      setBranchCommits([]);
      return;
    }
    let cancelled = false;
    api
      .log(repoPath, 300, branchName)
      .then((list) => {
        if (!cancelled) setBranchCommits(list);
      })
      .catch((error: any) => {
        if (!cancelled) notify('err', error?.message || String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [view, branchName, repoPath, tick, notify]);

  useEffect(() => {
    if (view !== 'history' && view !== 'branch') return;
    const list = view === 'branch' ? branchCommits : commits;
    if (list.length === 0) {
      setSelectedCommit(null);
      return;
    }
    if (selectedCommit && list.some((commit) => commit.hash === selectedCommit)) return;
    setSelectedCommit(list[0].hash);
  }, [view, commits, branchCommits, selectedCommit]);

  useEffect(() => {
    if (stashes.length === 0) {
      setSelectedStash(null);
      return;
    }
    if (selectedStash && stashes.some((stash) => stash.ref === selectedStash)) return;
    setSelectedStash(stashes[0].ref);
  }, [stashes, selectedStash]);

  const activePath = activeFile?.path ?? null;
  const activeUntracked = activeFile?.untracked ?? false;

  useEffect(() => {
    if (view !== 'working' || !activePath) {
      setWorkingParts([]);
      return;
    }
    let cancelled = false;
    setWorkingLoading(true);
    api
      .fileDiff(repoPath, activePath, activeUntracked)
      .then((result) => {
        if (!cancelled) setWorkingParts(result.parts);
      })
      .catch((error: any) => {
        if (!cancelled) notify('err', error?.message || String(error));
      })
      .finally(() => {
        if (!cancelled) setWorkingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, activePath, activeUntracked, repoPath, tick, notify, status]);

  useEffect(() => {
    const active = view === 'branch' ? branchCommits : commits;
    if (
      (view !== 'history' && view !== 'branch') ||
      !selectedCommit ||
      !active.some((commit) => commit.hash === selectedCommit)
    ) {
      setCommitDiff('');
      return;
    }
    let cancelled = false;
    setCommitLoading(true);
    api
      .commitDiff(repoPath, selectedCommit)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) notify('err', result.message || 'Could not load commit');
        setCommitDiff(result.ok ? result.diff : '');
      })
      .catch((error: any) => {
        if (!cancelled) notify('err', error?.message || String(error));
      })
      .finally(() => {
        if (!cancelled) setCommitLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, selectedCommit, commits, branchCommits, repoPath, tick, notify]);

  useEffect(() => {
    if (view !== 'stashes' || !selectedStash) {
      setStashDiff('');
      return;
    }
    let cancelled = false;
    setStashLoading(true);
    api
      .stashDiff(repoPath, selectedStash)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) notify('err', result.message || 'Could not load stash');
        setStashDiff(result.ok ? result.diff : '');
      })
      .catch((error: any) => {
        if (!cancelled) notify('err', error?.message || String(error));
      })
      .finally(() => {
        if (!cancelled) setStashLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, selectedStash, repoPath, tick, notify]);

  const run = useCallback(
    async (
      fn: () => Promise<ActionResult>,
      okMessage?: string,
      options?: { silentError?: boolean },
    ): Promise<ActionResult> => {
      setBusy(true);
      try {
        const result = await fn();
        if (!result || result.ok === false) {
          if (!options?.silentError) {
            notify('err', (result && result.message && result.message.trim()) || 'Command failed');
          }
        } else if (okMessage) {
          notify('ok', okMessage);
        }
        setTick((value) => value + 1);
        return result;
      } catch (error: any) {
        notify('err', error?.message || String(error));
        return { ok: false, message: String(error) };
      } finally {
        setBusy(false);
      }
    },
    [notify],
  );

  const commitMessage = [subject.trim(), body.trim()].filter(Boolean).join('\n\n');

  const handleSelectFile = useCallback(
    (
      file: FileStatus,
      modifiers: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
    ) => {
      const key = fileKey(file);

      if (modifiers.shiftKey) {
        setSelection((prev) => {
          const anchorKey = prev.anchorKey ?? prev.activeKey ?? key;
          const anchorIndex = sortedFiles.findIndex((item) => fileKey(item) === anchorKey);
          const index = sortedFiles.findIndex((item) => fileKey(item) === key);
          if (anchorIndex === -1 || index === -1) {
            return { keys: [key], anchorKey: key, activeKey: key, initialized: true };
          }
          const start = Math.min(anchorIndex, index);
          const end = Math.max(anchorIndex, index);
          const keys = sortedFiles.slice(start, end + 1).map(fileKey);
          return { keys, anchorKey, activeKey: key, initialized: true };
        });
        return;
      }

      if (modifiers.metaKey || modifiers.ctrlKey) {
        setSelection((prev) => {
          const exists = prev.keys.includes(key);
          const remaining = exists
            ? prev.keys.filter((item) => item !== key)
            : [...prev.keys, key];
          const remainingSet = new Set(remaining);
          const keys = sortedFiles
            .map(fileKey)
            .filter((item) => remainingSet.has(item));
          let activeKey = prev.activeKey;
          if (exists && prev.activeKey === key) {
            activeKey = keys[keys.length - 1] ?? null;
          } else if (!exists) {
            activeKey = key;
          }
          return { keys, anchorKey: key, activeKey, initialized: true };
        });
        return;
      }

      setSelection({ keys: [key], anchorKey: key, activeKey: key, initialized: true });
    },
    [sortedFiles],
  );

  const handleFileContextMenu = useCallback(
    (file: FileStatus, anchor: { x: number; y: number }) => {
      const key = fileKey(file);
      const keys = selection.keys.includes(key) ? selection.keys : [key];
      setSelection((prev) => {
        if (prev.keys.includes(key)) {
          return {
            ...prev,
            activeKey: key,
            anchorKey: prev.anchorKey ?? key,
            initialized: true,
          };
        }
        return { keys: [key], anchorKey: key, activeKey: key, initialized: true };
      });
      setFileMenu({ x: anchor.x, y: anchor.y, keys });
    },
    [selection.keys],
  );

  const handleCommit = async () => {
    const result = await run(
      () => api.commit(repoPath, commitMessage, amend, signOff),
      amend ? 'Amended commit' : 'Committed',
    );
    if (result.ok) {
      setSubject('');
      setBody('');
      setAmend(false);
      setSignOff(false);
    }
  };

  const handleToggleStage = (file: FileStatus) => {
    const staged = !file.untracked && file.type !== 'unmerged' && file.index !== '.';
    run(() => (staged ? api.unstage(repoPath, [file.path]) : api.stage(repoPath, [file.path])));
  };

  const handleStageFiles = (files: FileStatus[]) => {
    const paths = [...new Set(files.map((file) => file.path))];
    if (paths.length === 0) return;
    run(
      () => api.stage(repoPath, paths),
      paths.length === 1 ? 'Staged 1 item' : `Staged ${paths.length} items`,
    );
  };

  const handleUnstageFiles = (files: FileStatus[]) => {
    const paths = [
      ...new Set(
        files
          .filter(
            (file) =>
              !file.untracked && file.type !== 'unmerged' && file.index !== '.',
          )
          .map((file) => file.path),
      ),
    ];
    if (paths.length === 0) return;
    run(
      () => api.unstage(repoPath, paths),
      paths.length === 1 ? 'Unstaged 1 item' : `Unstaged ${paths.length} items`,
    );
  };

  const handleUntrackFiles = (files: FileStatus[]) => {
    const paths = [
      ...new Set(files.filter((file) => !file.untracked).map((file) => file.path)),
    ];
    if (paths.length === 0) return;
    run(
      () => api.untrack(repoPath, paths),
      paths.length === 1 ? 'Untracked 1 item' : `Untracked ${paths.length} items`,
    );
  };

  const handleTrashFiles = (files: FileStatus[]) => {
    if (files.length === 0) return;
    const pathCount = new Set(files.map((file) => file.path)).size;
    run(
      () =>
        api.trash(
          repoPath,
          files.map((file) => ({
            path: file.path,
            untracked: file.untracked,
            index: file.index,
          })),
        ),
      pathCount === 1 ? 'Moved 1 item to Trash' : `Moved ${pathCount} items to Trash`,
    );
  };

  const handleDiscard = (files: FileStatus[]) => {
    if (!window.confirm(`Discard ${pluralize(files.length, 'file')}? This cannot be undone.`)) {
      return;
    }
    run(
      () =>
        api.discard(
          repoPath,
          files.map((file) => ({
            path: file.path,
            untracked: file.untracked,
            index: file.index,
          })),
        ),
      'Changes discarded',
    );
  };

  const handleAmendToggle = (next: boolean) => {
    setAmend(next);
    if (next && !subject.trim() && commits[0]) {
      setSubject(commits[0].subject);
      setBody(commits[0].body);
    }
  };

  const handleHunk = (patch: string, mode: HunkMode) => {
    run(
      () => api.applyHunk(repoPath, patch, mode),
      mode === 'stage' ? 'Chunk staged' : mode === 'unstage' ? 'Chunk unstaged' : 'Chunk discarded',
    );
  };

  const openStashPromptFor = (files: FileStatus[] | null) => {
    if ((files ?? status?.files ?? []).length === 0) {
      notify('err', 'No local changes to stash.');
      return;
    }
    setStashTargets(files);
    const branchLabel = status?.detached ? 'detached HEAD' : status?.branch || 'current branch';
    setStashMessage(`WIP on ${branchLabel}`);
    setStashPromptOpen(true);
  };

  const openStashPrompt = () => openStashPromptFor(null);
  const handleStashFiles = (files: FileStatus[]) => openStashPromptFor(files);

  const confirmStashSave = async () => {
    if (!stashMessage.trim() || busy) return;
    const targets = stashTargets;
    const result = await run(
      () =>
        api.stashSave(
          repoPath,
          stashMessage.trim(),
          stashIncludeUntracked,
          targets
            ? targets.map((file) => ({
                path: file.path,
                origPath: file.origPath,
                untracked: file.untracked,
                index: file.index,
                type: file.type,
              }))
            : undefined,
        ),
      'Changes stashed',
    );
    if (result.ok) {
      setStashPromptOpen(false);
      setStashMessage('');
      setStashTargets(null);
    }
  };

  const handleCheckout = (branch: Branch) => {
    if (!branch.remote && branch.name === status?.branch) return;
    const targetWorktree = branch.remote
      ? null
      : branch.worktrees?.[0] ?? branch.worktree ?? null;
    if (targetWorktree && targetWorktree !== repoPath) {
      // The branch is already checked out elsewhere. Rather than refusing,
      // switch the app to that worktree and show its working copy.
      onSwitchWorktree(targetWorktree);
      return;
    }
    if (targetWorktree) {
      notify(
        'err',
        `"${branch.name}" is already checked out in worktree ${targetWorktree}.`,
      );
      return;
    }
    if ((status?.files.length ?? 0) > 0) {
      const confirmed = window.confirm(
        `Check out "${branch.name}" with uncommitted changes? Git may carry them to the new branch or refuse the checkout.`,
      );
      if (!confirmed) return;
    }
    run(() => api.checkout(repoPath, branch.name, branch.remote), `Checked out ${branch.name}`);
  };

  const handleBranchPull = (branch: Branch) =>
    run(() => api.pullBranch(repoPath, branch.name), `Pulled ${branch.name}`);

  const handleBranchPush = (branch: Branch) =>
    run(() => api.pushBranch(repoPath, branch.name), `Pushed ${branch.name}`);

  const handleBranchForcePush = (branch: Branch) => {
    const confirmed = window.confirm(
      `Force push "${branch.name}" with lease?\n\nThis overwrites the remote branch, but only if it has not changed since your last fetch.`,
    );
    if (!confirmed) return;
    run(() => api.forcePushBranch(repoPath, branch.name), `Force pushed ${branch.name}`);
  };

  const openRenameBranch = (branch: Branch) => {
    setRenameBranchTarget(branch);
    setRenameBranchName(branch.name);
  };

  const confirmRenameBranch = async () => {
    if (!renameBranchTarget || busy) return;
    const target = renameBranchTarget;
    const nextName = renameBranchName.trim();
    if (!nextName || nextName === target.name) {
      setRenameBranchTarget(null);
      return;
    }
    const result = await run(
      () => api.renameBranch(repoPath, target.name, nextName),
      `Renamed ${target.name} to ${nextName}`,
    );
    if (result.ok) {
      setRenameBranchTarget(null);
      if (branchName === target.name) onSelectBranch(nextName);
    }
  };

  const openCreateTagFrom = (branch: Branch) => {
    setTagTarget({ ref: branch.name, label: branch.name });
    setTagTargetName('');
  };

  const confirmCreateTagFrom = async () => {
    if (!tagTarget || busy || !tagTargetName.trim()) return;
    const name = tagTargetName.trim();
    const target = tagTarget;
    const result = await run(
      () => api.createTagAt(repoPath, name, target.ref),
      `Created tag ${name}`,
    );
    if (result.ok) setTagTarget(null);
  };

  const handleCreatePullRequest = (branch: Branch) =>
    run(
      () => api.createPullRequest(repoPath, branch.name, branch.remote),
      'Opened pull request page',
    );

  const handleCopyBranchName = async (branch: Branch) => {
    try {
      await navigator.clipboard.writeText(branch.name);
      notify('ok', `Copied ${branch.name}`);
    } catch {
      notify('err', 'Could not copy to the clipboard.');
    }
  };

  const handlePinBranches = async (targets: Branch[], pinned: boolean) => {
    const names = targets.map((branch) => branch.name);
    const label = names.length === 1 ? names[0] : countBranches(names.length);
    const result = await run(
      () => api.setBranchesPinned(repoPath, names, pinned),
      `${pinned ? 'Pinned' : 'Unpinned'} ${label}`,
    );
    if (result.ok) {
      setPinnedBranches((prev) => {
        const others = prev.filter((name) => !names.includes(name));
        return pinned ? [...others, ...names] : others;
      });
    }
  };

  const isCheckedOut = (branch: Branch) =>
    branch.name === status?.branch || Boolean(branch.worktree) || branch.worktrees.length > 0;

  const handleLocalBranchClick = (
    branch: Branch,
    modifiers: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
    order: string[],
  ) => {
    const { name } = branch;
    const viewed = view === 'branch' && branchName && order.includes(branchName) ? branchName : null;
    const selected = multiBranches.length > 0 ? multiBranches : viewed ? [viewed] : [];
    let next = [name];

    if (modifiers.shiftKey) {
      const last = branchSelectionAnchor.current;
      const anchor = order.indexOf((last && selected.includes(last) ? last : viewed) ?? name);
      const index = order.indexOf(name);
      next = order.slice(Math.min(anchor, index), Math.max(anchor, index) + 1);
      branchSelectionAnchor.current = order[anchor];
    } else {
      if (modifiers.metaKey || modifiers.ctrlKey) {
        const toggled = selected.includes(name)
          ? selected.filter((item) => item !== name)
          : [...selected, name];
        if (toggled.length > 0) next = order.filter((item) => toggled.includes(item));
      }
      branchSelectionAnchor.current = name;
    }

    setSelectedBranchNames(next.length > 1 ? next : []);
    // The history pane always shows one of the selected branches.
    if (!viewed || !next.includes(viewed)) onSelectBranch(next.includes(name) ? name : next[0]);
  };

  const handleBranchMenu = (branch: Branch, anchor: { x: number; y: number }) => {
    if (!branch.remote && multiBranches.includes(branch.name)) {
      setBranchBulkAnchor(anchor);
      return;
    }
    setSelectedBranchNames([]);
    setBranchContext({ branch, anchor });
  };

  const handleMerge = (branch: Branch) => {
    setMergeTarget(branch);
    setMergeSquash(false);
    setMergeNoFastForward(false);
    setMergeCommit(true);
  };

  const confirmMerge = async () => {
    if (!mergeTarget || busy) return;
    const target = mergeTarget;
    const result = await run(
      () =>
        api.merge(repoPath, target.name, {
          squash: mergeSquash,
          noFastForward: mergeNoFastForward,
          commit: mergeCommit,
        }),
      mergeSquash
        ? mergeCommit
          ? 'Merged and committed'
          : 'Merge applied'
        : 'Merged',
    );
    if (result.ok) setMergeTarget(null);
  };

  const handleDeleteBranches = (targets: Branch[]) => {
    setDeleteBranchTargets(targets.filter((branch) => !isCheckedOut(branch)));
    setDeleteBranchesKept(targets.filter(isCheckedOut).map((branch) => branch.name));
    setDeleteRemoteBranch(false);
    setForceDeleteBranch(false);
  };

  const confirmDeleteBranches = async () => {
    if (deleteBranchTargets.length === 0 || busy) return;
    const targets = deleteBranchTargets;
    const names = targets.map((branch) => branch.name);
    let deleted: string[] = [];
    await run(
      async () => {
        const result = await api.deleteBranches(repoPath, names, {
          deleteRemote: deleteRemoteBranch,
          force: forceDeleteBranch,
        });
        deleted = result.deleted;
        // Leave a deleted branch's history before the refresh tries to load it.
        if (view === 'branch' && branchName && deleted.includes(branchName)) onView('history');
        if (!result.ok && deleted.length > 0 && names.length > 1) {
          return {
            ok: false,
            message: `Deleted ${deleted.length} of ${countBranches(names.length)}.\n${result.message}`,
          };
        }
        return result;
      },
      `Deleted ${names.length === 1 ? names[0] : countBranches(names.length)}`,
    );
    // Keep whatever Git refused in the dialog so it can be retried with force.
    setDeleteBranchTargets(targets.filter((branch) => !deleted.includes(branch.name)));
  };

  const openCreateBranch = (parent?: string) => {
    setNewBranchName('');
    setNewBranchParent(
      parent || status?.branch || branches.find((item) => !item.remote)?.name || 'HEAD',
    );
    setNewBranchCheckout(true);
    setBranchPromptOpen(true);
  };

  const confirmCreateBranch = async () => {
    if (!newBranchName.trim() || busy) return;
    const result = await run(
      () =>
        api.createBranchAt(repoPath, newBranchName.trim(), newBranchParent, {
          checkout: newBranchCheckout,
        }),
      `Created ${newBranchName.trim()}`,
    );
    if (result.ok) setBranchPromptOpen(false);
  };

  const handleEditMessage = (hash: string, message: string) =>
    run(() => api.editCommitMessage(repoPath, hash, message), 'Commit message updated');

  const handleSquashRange = (oldest: string, newest: string, message: string) =>
    run(() => api.squashRange(repoPath, oldest, newest, message), 'Commits squashed');

  const handleReset = (hash: string, mode: 'soft' | 'mixed' | 'hard') => {
    if (
      mode === 'hard' &&
      !window.confirm('Hard reset will discard all local changes after this commit. Continue?')
    ) {
      return;
    }
    run(() => api.resetToCommit(repoPath, hash, mode), `Reset HEAD (${mode})`);
  };

  const handleRevert = (hashes: string[], autoCommit: boolean) => {
    run(
      () => api.revertCommits(repoPath, hashes, { autoCommit }),
      autoCommit ? 'Commit reverted' : 'Revert applied to the working copy',
    );
  };

  const handleUndoCommit = () => {
    if (!window.confirm('Undo the last commit? Its changes will remain staged.')) return;
    run(() => api.undoLastCommit(repoPath), 'Last commit undone');
  };

  const handleCreateTag = (name: string) =>
    run(() => api.createTagAt(repoPath, name, 'HEAD'), `Created tag ${name}`);

  const handleDeleteTag = (name: string) => {
    if (!window.confirm(`Delete tag "${name}"?`)) return;
    run(() => api.deleteTag(repoPath, name), `Deleted tag ${name}`);
  };

  const handleAddRemote = (name: string, url: string) =>
    run(() => api.addRemote(repoPath, name, url), `Added remote ${name}`);

  const handleRemoveRemote = (name: string) => {
    if (!window.confirm(`Remove remote "${name}"?`)) return;
    run(() => api.removeRemote(repoPath, name), `Removed remote ${name}`);
  };

  const handleSetRemoteUrl = (name: string, url: string) =>
    run(() => api.setRemoteUrl(repoPath, name, url), `Updated remote ${name}`);

  const handleRemotePull = (branch: Branch) =>
    run(() => api.pullRemoteBranch(repoPath, branch.name), `Pulled ${branch.name}`);

  const handleRemoteTrack = (branch: Branch) =>
    run(() => api.trackRemoteBranch(repoPath, branch.name), `Tracked ${branch.name}`);

  const openRenameRemote = (branch: Branch) => {
    setRenameRemoteTarget(branch);
    setRenameRemoteName(branch.name.split('/').slice(1).join('/'));
  };

  const confirmRenameRemote = async () => {
    if (!renameRemoteTarget || busy) return;
    const target = renameRemoteTarget;
    const nextName = renameRemoteName.trim();
    if (!nextName) return;
    const result = await run(
      () => api.renameRemoteBranch(repoPath, target.name, nextName),
      `Renamed ${target.name}`,
    );
    if (result.ok) setRenameRemoteTarget(null);
  };

  const confirmDeleteRemote = async () => {
    if (!deleteRemoteTarget || busy) return;
    const target = deleteRemoteTarget;
    const result = await run(
      () => api.deleteRemoteBranch(repoPath, target.name),
      `Deleted ${target.name}`,
    );
    if (result.ok) setDeleteRemoteTarget(null);
  };

  const handleStashApply = (stash: Stash) => {
    setStashApplyTarget(stash);
    setStashRestoreIndex(false);
    setStashDeleteAfter(false);
  };

  const confirmStashApply = async () => {
    if (!stashApplyTarget || busy) return;
    const target = stashApplyTarget;
    const result = await run(
      () =>
        api.stashApply(repoPath, target.ref, {
          restoreIndex: stashRestoreIndex,
          deleteAfter: stashDeleteAfter,
        }),
      stashDeleteAfter ? `Applied and deleted ${target.ref}` : `Applied ${target.ref}`,
    );
    if (result.ok) setStashApplyTarget(null);
  };

  const handleStashDrop = (stash: Stash) => {
    if (!window.confirm(`Delete ${stash.ref}? This cannot be undone.`)) return;
    run(() => api.stashDrop(repoPath, stash.ref), `Deleted ${stash.ref}`);
  };

  const handlePush = useCallback(async () => {
    const first = await run(() => api.push(repoPath), undefined, { silentError: true });
    if (first.ok) {
      notify('ok', 'Pushed');
      return;
    }

    const rejectedBecauseDiverged = /non-fast-forward|rejected|fetch first|failed to push some refs/i.test(
      first.message,
    );

    if (rejectedBecauseDiverged) {
      const confirmed = window.confirm(
        'Push was rejected because the remote has commits you do not have.\n\nForce push with lease? This overwrites the remote branch, but only if it has not changed since your last fetch.',
      );
      if (confirmed) {
        await run(() => api.forcePush(repoPath), 'Force pushed');
        return;
      }
    }

    notify('err', first.message || 'Push failed');
  }, [run, notify, repoPath]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const element = event.target instanceof Element ? (event.target as HTMLElement) : null;
      const typing =
        element &&
        (element.tagName === 'INPUT' ||
          element.tagName === 'TEXTAREA' ||
          element.tagName === 'SELECT' ||
          element.isContentEditable);
      if (typing) return;

      const meta = event.metaKey || event.ctrlKey;

      if (meta && !event.shiftKey && !event.altKey) {
        if (event.key === '1') {
          event.preventDefault();
          onView('working');
          return;
        }
        if (event.key === '2') {
          event.preventDefault();
          onView('history');
          return;
        }
        if (event.key === '3') {
          event.preventDefault();
          onView('stashes');
          return;
        }
        if (event.key.toLowerCase() === 'a' && view === 'working') {
          if (sortedFiles.length === 0) return;
          event.preventDefault();
          setSelection((prev) => {
            const keys = sortedFiles.map(fileKey);
            const activeKey =
              prev.activeKey && keys.includes(prev.activeKey) ? prev.activeKey : keys[0];
            return {
              keys,
              anchorKey: keys[0] ?? null,
              activeKey: activeKey ?? null,
              initialized: true,
            };
          });
          return;
        }
      }

      if (meta && event.shiftKey && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'f') {
          event.preventDefault();
          run(() => api.fetch(repoPath), 'Fetched');
          return;
        }
        if (key === 'p') {
          event.preventDefault();
          run(() => api.pull(repoPath), 'Pulled');
          return;
        }
        if (key === 'u') {
          event.preventDefault();
          handlePush();
          return;
        }
        if (key === 'e') {
          event.preventDefault();
          run(() => api.stageAll(repoPath), 'Staged all changes');
          return;
        }
        if (event.key === 'Backspace' && view === 'working' && selectedFiles.length > 0) {
          event.preventDefault();
          handleDiscard(selectedFiles);
          return;
        }
      }

      if (meta && event.shiftKey && event.altKey && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        run(() => api.unstageAll(repoPath), 'Unstaged all changes');
        return;
      }

      if (event.code === 'Space' && view === 'working' && selectedFiles.length > 0) {
        const interactive = element?.closest(
          'button, a, input, textarea, select, [contenteditable="true"]',
        );
        if (interactive) return;
        event.preventDefault();
        const allFullyStaged = selectedFiles.every(
          (file) =>
            !file.untracked &&
            file.type !== 'unmerged' &&
            file.index !== '.' &&
            file.workdir === '.',
        );
        if (allFullyStaged) handleUnstageFiles(selectedFiles);
        else handleStageFiles(selectedFiles);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, selectedFiles, sortedFiles, status, repoPath, run, onView, handlePush]);

  const branch = status?.detached ? 'detached HEAD' : status?.branch || '…';
  const branchInfo = branchName ? branches.find((item) => item.name === branchName) : null;
  const commitCount = (count: number) => `${count} Commit${count === 1 ? '' : 's'}`;
  const subtitle =
    view === 'working'
      ? `Working Copy (${branch}${status?.files.length ? ` — ${pluralize(status.files.length, 'Changed File')}` : ''})`
      : view === 'history'
        ? `All Branches (${commitCount(commits.length)})`
        : view === 'branch'
          ? `${branchName || branch} (${commitCount(branchCommits.length)})`
          : `Stashes (${stashes.length} Stash${stashes.length === 1 ? '' : 'es'})`;

  return (
    <div className="shell">
      <Toolbar
        isMac={isMac}
        mode="repo"
        title={basename(repoPath)}
        subtitle={subtitle}
        canBack={canBack}
        canForward={canForward}
        busy={busy}
        onBack={onBack}
        onForward={onForward}
        onHome={onHome}
        onRefresh={() => setTick((value) => value + 1)}
        onFetch={() => run(() => api.fetch(repoPath), 'Fetched')}
        onPull={() => run(() => api.pull(repoPath), 'Pulled')}
        onPush={handlePush}
        onSync={() => run(() => api.sync(repoPath), 'Synced')}
        onStash={openStashPrompt}
        canStash={(status?.files.length ?? 0) > 0}
        onOpenFolder={() => api.openFolder(repoPath)}
      />

      <div className="shell-body">
        <RepoSidebar
          view={view}
          status={status}
          branches={branches}
          pinnedBranches={pinnedBranches}
          stashes={stashes}
          tags={tags}
          remotes={remotes}
          worktrees={worktrees}
          activePath={repoPath}
          openWorktreePaths={openWorktreePaths}
          busy={busy}
          selectedBranch={view === 'branch' ? branchName ?? null : null}
          onView={onView}
          multiSelected={multiBranches}
          onSelectBranch={(branchItem) => onSelectBranch(branchItem.name)}
          onLocalBranchClick={handleLocalBranchClick}
          onCheckoutBranch={handleCheckout}
          onBranchMenu={handleBranchMenu}
          onRequestCreateBranch={() => openCreateBranch()}
          onCreateTag={handleCreateTag}
          onDeleteTag={handleDeleteTag}
          onAddRemote={handleAddRemote}
          onRemoveRemote={handleRemoveRemote}
          onSetRemoteUrl={handleSetRemoteUrl}
          onOpenWorktree={onOpenWorktreeInNewTab}
          onAddRepo={onAddRepo}
          onOpenFolder={() => api.openFolder(repoPath)}
        />

        {loading && !status ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>Loading {basename(repoPath)}…</span>
          </div>
        ) : view === 'working' ? (
          <div className="view-split">
            <WorkingCopy
              status={status}
              identity={identity}
              selectedKeys={selectedKeySet}
              subject={subject}
              body={body}
              amend={amend}
              busy={busy}
              onSelectFile={handleSelectFile}
              onFileContextMenu={handleFileContextMenu}
              onSubject={setSubject}
              onBody={setBody}
              onAmend={handleAmendToggle}
              signOff={signOff}
              onSignOff={setSignOff}
              onCommit={handleCommit}
              onToggleStage={handleToggleStage}
              onStageAll={() => run(() => api.stageAll(repoPath))}
              onUnstageAll={() => run(() => api.unstageAll(repoPath))}
              onDiscard={handleDiscard}
              onBranchMenu={setBranchAnchor}
            />
            <WorkingDiff
              parts={workingParts}
              filePath={activePath}
              untracked={activeUntracked}
              loading={workingLoading}
              busy={busy}
              onHunkAction={handleHunk}
            />
          </div>
        ) : view === 'branch' ? (
          <HistoryView
            context="branch"
            commits={branchCommits}
            branchLabel={branchName || branch}
            upstreamLabel={branchInfo?.upstream || 'No Tracking'}
            selectedCommit={selectedCommit}
            diff={commitDiff}
            diffLoading={commitLoading}
            busy={busy}
            dirty={(status?.files.length ?? 0) > 0}
            canRewrite={branchName === status?.branch}
            notify={notify}
            onSelect={setSelectedCommit}
            onSquash={handleSquashRange}
            onEditMessage={handleEditMessage}
            onReset={handleReset}
            onRevert={handleRevert}
            onUndoCommit={handleUndoCommit}
            onBranchMenu={setBranchAnchor}
          />
        ) : view === 'history' ? (
          <HistoryView
            context="history"
            commits={commits}
            branchLabel={branch}
            upstreamLabel={status?.upstream || 'No Tracking'}
            selectedCommit={selectedCommit}
            diff={commitDiff}
            diffLoading={commitLoading}
            busy={busy}
            dirty={(status?.files.length ?? 0) > 0}
            canRewrite
            notify={notify}
            onSelect={setSelectedCommit}
            onSquash={handleSquashRange}
            onEditMessage={handleEditMessage}
            onReset={handleReset}
            onRevert={handleRevert}
            onUndoCommit={handleUndoCommit}
            onBranchMenu={setBranchAnchor}
          />
        ) : (
          <StashesView
            stashes={stashes}
            selected={selectedStash}
            diff={stashDiff}
            diffLoading={stashLoading}
            busy={busy}
            canStash={(status?.files.length ?? 0) > 0}
            onSelect={setSelectedStash}
            onSave={openStashPrompt}
            onApply={handleStashApply}
            onDrop={handleStashDrop}
          />
        )}
      </div>

      {view === 'working' && fileMenu && fileMenuFiles.length > 0 && (
        <FileContextMenu
          files={fileMenuFiles}
          anchor={{ x: fileMenu.x, y: fileMenu.y }}
          busy={busy}
          onClose={() => setFileMenu(null)}
          onStage={handleStageFiles}
          onUnstage={handleUnstageFiles}
          onUntrack={handleUntrackFiles}
          onTrash={handleTrashFiles}
          onDiscard={handleDiscard}
          onStash={handleStashFiles}
        />
      )}

      {branchAnchor && (
        <BranchMenu
          branches={branches}
          currentBranch={status?.branch ?? null}
          anchor={branchAnchor}
          busy={busy}
          onClose={() => setBranchAnchor(null)}
          onCheckout={handleCheckout}
          onBranchMenu={(branchItem, anchor) =>
            setBranchContext({ branch: branchItem, anchor })
          }
          onMerge={handleMerge}
          onDelete={(branch) => handleDeleteBranches([branch])}
          onCreateRequest={openCreateBranch}
        />
      )}

      {branchContext && (
        <BranchContextMenu
          branch={branchContext.branch}
          repoPath={repoPath}
          currentBranch={status?.branch ?? null}
          anchor={branchContext.anchor}
          busy={busy}
          pinned={pinnedBranches.includes(branchContext.branch.name)}
          onClose={() => setBranchContext(null)}
          onCheckout={handleCheckout}
          onSwitchWorktree={onSwitchWorktree}
          onPin={(branch) =>
            handlePinBranches([branch], !pinnedBranches.includes(branch.name))
          }
          onPull={handleBranchPull}
          onPush={handleBranchPush}
          onForcePush={handleBranchForcePush}
          onMerge={handleMerge}
          onRename={openRenameBranch}
          onDelete={(branch) => handleDeleteBranches([branch])}
          onCreateBranch={(branch) => openCreateBranch(branch.name)}
          onCreateTag={openCreateTagFrom}
          onCreatePullRequest={handleCreatePullRequest}
          onOpenWorktreeInNewTab={onOpenWorktreeInNewTab}
          onCopyName={handleCopyBranchName}
          onRemotePull={handleRemotePull}
          onRemoteTrack={handleRemoteTrack}
          onRemoteRename={openRenameRemote}
          onRemoteDelete={setDeleteRemoteTarget}
        />
      )}

      {branchBulkAnchor && multiSelection.length > 0 && (
        <BranchBulkContextMenu
          branches={multiSelection}
          deletableCount={multiSelection.filter((branch) => !isCheckedOut(branch)).length}
          allPinned={multiBranches.every((name) => pinnedBranches.includes(name))}
          anchor={branchBulkAnchor}
          busy={busy}
          onClose={() => setBranchBulkAnchor(null)}
          onPin={handlePinBranches}
          onDelete={handleDeleteBranches}
        />
      )}

      {stashPromptOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setStashPromptOpen(false);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">
              {stashTargets
                ? stashTargets.length === 1
                  ? 'Stash Selected File'
                  : `Stash ${stashTargets.length} Selected Files`
                : 'Save Stash'}
            </div>
            <p className="modal-copy">
              {stashTargets
                ? `Give the stash a name. Changes in the ${pluralize(
                    stashTargets.length,
                    'selected file',
                  )} will be saved and cleaned up; other local changes are left untouched.`
                : 'Give the stash a name. All current changes will be saved and the working tree will be left clean.'}
            </p>
            <input
              className="text-input"
              autoFocus
              placeholder="Stash message"
              value={stashMessage}
              spellCheck={false}
              onChange={(event) => setStashMessage(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmStashSave();
                }
                if (event.key === 'Escape' && !busy) setStashPromptOpen(false);
              }}
            />
            <label className="checkbox modal-checkbox">
              <input
                type="checkbox"
                checked={stashIncludeUntracked}
                onChange={(event) => setStashIncludeUntracked(event.target.checked)}
              />
              Include untracked files
            </label>
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setStashPromptOpen(false)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || !stashMessage.trim()}
                onClick={confirmStashSave}
              >
                Save Stash
              </button>
            </div>
          </div>
        </div>
      )}

      {stashApplyTarget && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setStashApplyTarget(null);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Apply Stash</div>
            <p className="modal-copy">
              Apply <strong>{stashApplyTarget.ref}</strong> — {stashApplyTarget.message}
            </p>
            <div className="modal-options">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={stashRestoreIndex}
                  onChange={(event) => setStashRestoreIndex(event.target.checked)}
                />
                Restore staging area status
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={stashDeleteAfter}
                  onChange={(event) => setStashDeleteAfter(event.target.checked)}
                />
                Delete stash after applying
              </label>
            </div>
            {(status?.files.length ?? 0) > 0 && (
              <p className="warn small">
                You have uncommitted changes. Applying this stash may create conflicts.
              </p>
            )}
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setStashApplyTarget(null)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={confirmStashApply}
              >
                {stashDeleteAfter ? 'Apply & Delete' : 'Apply'}
              </button>
            </div>
          </div>
        </div>
      )}

      {mergeTarget && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setMergeTarget(null);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Merge Branch</div>
            <p className="modal-copy">
              Merge <strong>{mergeTarget.name}</strong> into{' '}
              <strong>{status?.branch || 'the current branch'}</strong>.
            </p>
            <div className="modal-options">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={mergeSquash}
                  onChange={(event) => setMergeSquash(event.target.checked)}
                />
                Squash commits
              </label>
              <span className="modal-option-desc">
                Apply all merged changes as a single commit.
              </span>

              <label className={`checkbox ${mergeSquash ? 'disabled' : ''}`}>
                <input
                  type="checkbox"
                  disabled={mergeSquash}
                  checked={mergeNoFastForward}
                  onChange={(event) => setMergeNoFastForward(event.target.checked)}
                />
                Always create a merge commit
              </label>
              <span className="modal-option-desc">
                Create a merge commit even if the merge can fast-forward.
              </span>

              <label className={`checkbox ${mergeSquash ? '' : 'disabled'}`}>
                <input
                  type="checkbox"
                  disabled={!mergeSquash}
                  checked={mergeCommit}
                  onChange={(event) => setMergeCommit(event.target.checked)}
                />
                Commit merged changes immediately
              </label>
              <span className="modal-option-desc">
                For squash merges, commit the result now. Otherwise changes are left staged.
              </span>
            </div>
            {(status?.files.length ?? 0) > 0 && (
              <p className="warn small">Commit or stash changes before merging.</p>
            )}
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setMergeTarget(null)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || (status?.files.length ?? 0) > 0}
                onClick={confirmMerge}
              >
                Merge
              </button>
            </div>
          </div>
        </div>
      )}

      {branchPromptOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setBranchPromptOpen(false);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Create Branch</div>
            <p className="modal-copy">Create a new branch from an existing branch.</p>
            <input
              className="text-input"
              autoFocus
              placeholder="Branch name"
              value={newBranchName}
              spellCheck={false}
              onChange={(event) => setNewBranchName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmCreateBranch();
                }
                if (event.key === 'Escape' && !busy) setBranchPromptOpen(false);
              }}
            />
            <label className="modal-field">
              <span className="modal-field-label">Parent branch</span>
              <select
                className="text-input"
                value={newBranchParent}
                onChange={(event) => setNewBranchParent(event.target.value)}
              >
                {branches
                  .filter((branch) => !branch.remote)
                  .map((branch) => (
                    <option key={branch.name} value={branch.name}>
                      {branch.name}
                    </option>
                  ))}
                {!branches.some(
                  (branch) => !branch.remote && branch.name === newBranchParent,
                ) && <option value={newBranchParent}>{newBranchParent}</option>}
              </select>
            </label>
            <label className="checkbox modal-checkbox">
              <input
                type="checkbox"
                checked={newBranchCheckout}
                onChange={(event) => setNewBranchCheckout(event.target.checked)}
              />
              Check out after creating
            </label>
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setBranchPromptOpen(false)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || !newBranchName.trim()}
                onClick={confirmCreateBranch}
              >
                Create Branch
              </button>
            </div>
          </div>
        </div>
      )}

      {renameBranchTarget && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setRenameBranchTarget(null);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Rename Branch</div>
            <p className="modal-copy">
              Rename <strong>{renameBranchTarget.name}</strong>. Worktrees that have this branch
              checked out will keep working with the new name.
            </p>
            <input
              className="text-input"
              autoFocus
              placeholder="Branch name"
              value={renameBranchName}
              spellCheck={false}
              onChange={(event) => setRenameBranchName(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmRenameBranch();
                }
                if (event.key === 'Escape' && !busy) setRenameBranchTarget(null);
              }}
            />
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setRenameBranchTarget(null)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || !renameBranchName.trim()}
                onClick={confirmRenameBranch}
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {renameRemoteTarget && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setRenameRemoteTarget(null);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Rename Remote Branch</div>
            <p className="modal-copy">
              Rename <strong>{renameRemoteTarget.name}</strong> on the remote. The new branch is
              pushed first, then the old branch is deleted.
            </p>
            <input
              className="text-input"
              autoFocus
              placeholder="Branch name"
              value={renameRemoteName}
              spellCheck={false}
              onChange={(event) => setRenameRemoteName(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmRenameRemote();
                }
                if (event.key === 'Escape' && !busy) setRenameRemoteTarget(null);
              }}
            />
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setRenameRemoteTarget(null)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || !renameRemoteName.trim()}
                onClick={confirmRenameRemote}
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteRemoteTarget && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setDeleteRemoteTarget(null);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Delete Remote Branch</div>
            <p className="modal-copy">
              Delete <strong>{deleteRemoteTarget.name}</strong> from the remote? This cannot be
              undone.
            </p>
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setDeleteRemoteTarget(null)}
              >
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={confirmDeleteRemote}
              >
                Delete Branch
              </button>
            </div>
          </div>
        </div>
      )}

      {tagTarget && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setTagTarget(null);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Create Tag</div>
            <p className="modal-copy">
              Create a tag at <strong>{tagTarget.label}</strong>.
            </p>
            <input
              className="text-input"
              autoFocus
              placeholder="Tag name"
              value={tagTargetName}
              spellCheck={false}
              onChange={(event) => setTagTargetName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmCreateTagFrom();
                }
                if (event.key === 'Escape' && !busy) setTagTarget(null);
              }}
            />
            <div className="modal-actions">
              <button className="btn" disabled={busy} onClick={() => setTagTarget(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || !tagTargetName.trim()}
                onClick={confirmCreateTagFrom}
              >
                Create Tag
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteBranchTargets.length > 0 && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setDeleteBranchTargets([]);
          }}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">
              {deleteBranchTargets.length === 1
                ? 'Delete Branch'
                : `Delete ${countBranches(deleteBranchTargets.length)}`}
            </div>
            {deleteBranchTargets.length === 1 ? (
              <p className="modal-copy">
                Delete <strong>{deleteBranchTargets[0].name}</strong>?
              </p>
            ) : (
              <ul className="modal-list">
                {deleteBranchTargets.map((branch) => (
                  <li key={branch.name}>{branch.name}</li>
                ))}
              </ul>
            )}
            {deleteBranchesKept.length > 0 && (
              <p className="modal-copy">
                Checked out, so not deleted: <strong>{deleteBranchesKept.join(', ')}</strong>
              </p>
            )}
            {deleteUpstreams.length > 0 && (
              <div className="modal-options">
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={deleteRemoteBranch}
                    onChange={(event) => setDeleteRemoteBranch(event.target.checked)}
                  />
                  Also delete the tracked remote branch{deleteUpstreams.length === 1 ? '' : 'es'}
                </label>
                <span className="modal-option-desc modal-upstreams">
                  {deleteUpstreams.join(', ')}
                </span>
              </div>
            )}
            <div className="modal-options">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={forceDeleteBranch}
                  onChange={(event) => setForceDeleteBranch(event.target.checked)}
                />
                Force delete if not fully merged
              </label>
              <span className="modal-option-desc">
                This can discard commits that are not reachable from another branch.
              </span>
            </div>
            <p className="muted small">
              {deleteBranchTargets.length === 1
                ? 'If the branch is merged into HEAD, it can be deleted safely even if it has not been pushed.'
                : 'Branches merged into HEAD can be deleted safely even if they have not been pushed.'}
            </p>
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setDeleteBranchTargets([])}
              >
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={confirmDeleteBranches}
              >
                {deleteBranchTargets.length === 1
                  ? 'Delete Branch'
                  : `Delete ${countBranches(deleteBranchTargets.length)}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

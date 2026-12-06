export type DiffLineType = 'add' | 'del' | 'ctx' | 'meta';

export type DiffLine = {
  type: DiffLineType;
  text: string;
  oldNo?: number;
  newNo?: number;
};

export type DiffHunk = {
  header: string;
  lines: DiffLine[];
};

export type DiffFile = {
  path: string;
  oldPath?: string;
  status: string;
  binary: boolean;
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
};

const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Parses a unified diff (as produced by `git diff`, `git show`, etc.) into
 * files, hunks, and numbered lines. Tolerant of binary patches, renames,
 * mode changes, and `--no-index` diffs against /dev/null.
 */
export function parseDiff(raw: string): DiffFile[] {
  const files: DiffFile[] = [];
  let current: DiffFile | null = null;
  let hunk: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;

  const lines = raw.split('\n');

  const startFile = () => {
    const file: DiffFile = {
      path: '',
      status: 'modified',
      binary: false,
      hunks: [],
      additions: 0,
      deletions: 0,
    };
    files.push(file);
    hunk = null;
    return file;
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (line.endsWith('\r')) line = line.slice(0, -1);

    if (line.startsWith('diff --git ')) {
      current = startFile();
      const m = line.match(/^diff --git a\/(.*) b\/(.*)$/);
      if (m) {
        current.path = m[2];
        current.oldPath = m[1];
      }
      continue;
    }

    if (!current) continue;

    // New hunk inside the current file.
    if (line.startsWith('@@')) {
      const m = line.match(HUNK_RE);
      hunk = { header: line, lines: [] };
      current.hunks.push(hunk);
      oldNo = m ? parseInt(m[1], 10) : 1;
      newNo = m ? parseInt(m[2], 10) : 1;
      continue;
    }

    // Everything after a hunk starts belongs to that hunk until the next file.
    if (hunk) {
      if (line === '') continue;
      const tag = line[0];
      const text = line.slice(1);
      if (tag === '+') {
        hunk.lines.push({ type: 'add', text, newNo: newNo++ });
        current.additions++;
      } else if (tag === '-') {
        hunk.lines.push({ type: 'del', text, oldNo: oldNo++ });
        current.deletions++;
      } else if (tag === ' ') {
        hunk.lines.push({ type: 'ctx', text, oldNo: oldNo++, newNo: newNo++ });
      } else if (tag === '\\') {
        hunk.lines.push({ type: 'meta', text: line });
      } else {
        hunk.lines.push({ type: 'meta', text: line });
      }
      continue;
    }

    // File-level metadata before the first hunk.
    if (line.startsWith('new file mode')) current.status = 'added';
    else if (line.startsWith('deleted file mode')) current.status = 'deleted';
    else if (line.startsWith('rename from ')) {
      current.oldPath = line.slice('rename from '.length);
      current.status = 'renamed';
    } else if (line.startsWith('rename to ')) {
      current.path = line.slice('rename to '.length);
      current.status = 'renamed';
    } else if (line.startsWith('Binary files') || line.startsWith('GIT binary patch')) {
      current.binary = true;
    } else if (line.startsWith('--- ')) {
      if (line === '--- /dev/null') current.status = 'added';
    } else if (line.startsWith('+++ ')) {
      const p = line.slice(4);
      if (p === '/dev/null') current.status = 'deleted';
      else if (p.startsWith('b/')) current.path = p.slice(2);
    }
  }

  return files.filter((f) => f.path.length > 0 || f.hunks.length > 0);
}

export function diffTotals(files: DiffFile[]): {
  files: number;
  hunks: number;
  additions: number;
  deletions: number;
} {
  let hunks = 0;
  let additions = 0;
  let deletions = 0;
  for (const file of files) {
    hunks += file.hunks.length;
    additions += file.additions;
    deletions += file.deletions;
  }
  return { files: files.length, hunks, additions, deletions };
}

/**
 * Rebuild a minimal patch containing only one hunk, using the original file
 * headers from a raw diff. Used by the diff pane's Stage/Unstage/Discard actions.
 */
export function extractHunkPatch(raw: string, fileIndex: number, hunkIndex: number): string | null {
  const lines = raw.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));

  const fileStarts: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('diff --git ')) fileStarts.push(i);
  }
  if (fileIndex < 0 || fileIndex >= fileStarts.length) return null;

  const start = fileStarts[fileIndex];
  const end = fileIndex + 1 < fileStarts.length ? fileStarts[fileIndex + 1] : lines.length;

  const header: string[] = [];
  let firstHunk = -1;
  for (let i = start; i < end; i++) {
    if (lines[i].startsWith('@@')) {
      firstHunk = i;
      break;
    }
    header.push(lines[i]);
  }
  if (firstHunk === -1) return null;

  const hunkStarts: number[] = [];
  for (let i = firstHunk; i < end; i++) {
    if (lines[i].startsWith('@@')) hunkStarts.push(i);
  }
  if (hunkIndex < 0 || hunkIndex >= hunkStarts.length) return null;

  const hunkStart = hunkStarts[hunkIndex];
  const hunkEnd = hunkIndex + 1 < hunkStarts.length ? hunkStarts[hunkIndex + 1] : end;

  const patchLines = [...header, ...lines.slice(hunkStart, hunkEnd)].filter(
    (line, index, arr) => !(index === arr.length - 1 && line === ''),
  );

  return patchLines.join('\n') + '\n';
}

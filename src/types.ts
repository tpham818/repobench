export type View = 'working' | 'history' | 'stashes' | 'branch';

export type FileStatus = {
  path: string;
  origPath?: string;
  untracked: boolean;
  index: string;
  workdir: string;
  type: 'ordinary' | 'rename' | 'unmerged' | 'untracked';
  mtimeMs?: number;
};

export type Status = {
  branch: string | null;
  oid: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  detached: boolean;
  files: FileStatus[];
};

export type Branch = {
  name: string;
  full: string;
  remote: boolean;
  sha: string;
  upstream: string;
  date: string;
  subject: string;
  current: boolean;
  worktree: string | null;
  worktrees: string[];
};

export type Commit = {
  hash: string;
  short: string;
  author: string;
  email: string;
  date: string;
  authorDate: string;
  committer: string;
  committerEmail: string;
  committerDate: string;
  parents: string[];
  tree: string;
  subject: string;
  body: string;
  refs: string[];
  onHeadBranch?: boolean;
};

export type Stash = {
  ref: string;
  hash: string;
  message: string;
  date: string;
};

export type Worktree = {
  path: string;
  branch: string | null;
  head: string;
  detached: boolean;
  bare: boolean;
};

export type Tag = {
  name: string;
  sha: string;
  date: string;
};

export type Remote = {
  name: string;
  url: string;
};

export type Identity = {
  name: string;
  email: string;
};

export type Repository = {
  id: string;
  name: string;
  path: string;
  exists: boolean;
};

export type ActionResult = {
  ok: boolean;
  message: string;
};

export type DiffPart = {
  label: string;
  diff: string;
};

export type SelectedFile = {
  path: string;
  untracked: boolean;
};

export type HunkMode = 'stage' | 'unstage' | 'discard';

export type Notify = (kind: 'ok' | 'err', text: string) => void;

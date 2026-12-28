import type {
  ActionResult,
  Branch,
  Commit,
  DiffPart,
  FileStatus,
  HunkMode,
  Identity,
  Repository,
  Remote,
  Stash,
  Status,
  Tag,
  Worktree,
} from './types';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  (window as any).api.invoke(channel, ...args) as Promise<T>;

export const api = {
  platform: () => invoke<string>('app:platform'),

  listRepos: () => invoke<Repository[]>('repos:list'),
  addRepo: () =>
    invoke<{
      ok: boolean;
      canceled?: boolean;
      message?: string;
      repository?: { id: string; name: string; path: string };
    }>('repos:add'),
  removeRepo: (id: string) => invoke<ActionResult>('repos:remove', id),

  status: (repo: string) => invoke<Status>('repo:status', repo),
  branches: (repo: string) => invoke<Branch[]>('repo:branches', repo),
  worktrees: (repo: string) => invoke<Worktree[]>('repo:worktrees', repo),
  pinnedBranches: (repo: string) => invoke<string[]>('repo:pinnedBranches', repo),
  setBranchesPinned: (repo: string, names: string[], pinned: boolean) =>
    invoke<ActionResult>('repo:setBranchesPinned', repo, names, pinned),
  log: (repo: string, limit = 300, ref = 'HEAD', all = false) =>
    invoke<Commit[]>('repo:log', repo, limit, ref, all),
  tags: (repo: string) => invoke<Tag[]>('repo:tags', repo),
  remotes: (repo: string) => invoke<Remote[]>('repo:remotes', repo),
  identity: (repo: string) => invoke<Identity>('repo:identity', repo),
  fileDiff: (repo: string, filePath: string, untracked: boolean) =>
    invoke<{ parts: DiffPart[] }>('repo:fileDiff', repo, filePath, untracked),
  commitDiff: (repo: string, hash: string) =>
    invoke<{ ok: boolean; diff: string; message: string }>('repo:commitDiff', repo, hash),
  stashDiff: (repo: string, ref: string) =>
    invoke<{ ok: boolean; diff: string; message: string }>('repo:stashDiff', repo, ref),

  stage: (repo: string, paths: string[]) => invoke<ActionResult>('repo:stage', repo, paths),
  stageAll: (repo: string) => invoke<ActionResult>('repo:stageAll', repo),
  unstage: (repo: string, paths: string[]) => invoke<ActionResult>('repo:unstage', repo, paths),
  unstageAll: (repo: string) => invoke<ActionResult>('repo:unstageAll', repo),
  untrack: (repo: string, paths: string[]) => invoke<ActionResult>('repo:untrack', repo, paths),
  discard: (repo: string, entries: Pick<FileStatus, 'path' | 'untracked' | 'index'>[]) =>
    invoke<ActionResult>('repo:discard', repo, entries),
  trash: (
    repo: string,
    entries: Pick<FileStatus, 'path' | 'untracked' | 'index'>[],
  ) => invoke<ActionResult>('repo:trash', repo, entries),
  applyHunk: (repo: string, patch: string, mode: HunkMode) =>
    invoke<ActionResult>('repo:applyHunk', repo, patch, mode),
  commit: (repo: string, message: string, amend: boolean, signOff = false) =>
    invoke<ActionResult>('repo:commit', repo, message, amend, signOff),
  amendMessage: (repo: string, message: string) =>
    invoke<ActionResult>('repo:amendMessage', repo, message),

  push: (repo: string) => invoke<ActionResult>('repo:push', repo),
  pull: (repo: string) => invoke<ActionResult>('repo:pull', repo),
  fetch: (repo: string) => invoke<ActionResult>('repo:fetch', repo),

  sync: (repo: string) => invoke<ActionResult>('repo:sync', repo),
  forcePush: (repo: string) => invoke<ActionResult>('repo:forcePush', repo),

  stashList: (repo: string) => invoke<Stash[]>('repo:stashList', repo),
  stashSave: (
    repo: string,
    message: string,
    includeUntracked = true,
    entries?: Pick<FileStatus, 'path' | 'origPath' | 'untracked' | 'index' | 'type'>[],
  ) => invoke<ActionResult>('repo:stashSave', repo, message, includeUntracked, entries),
  stashPop: (repo: string, ref: string) => invoke<ActionResult>('repo:stashPop', repo, ref),
  stashApply: (
    repo: string,
    ref: string,
    options?: { restoreIndex?: boolean; deleteAfter?: boolean },
  ) => invoke<ActionResult>('repo:stashApply', repo, ref, options),
  stashDrop: (repo: string, ref: string) => invoke<ActionResult>('repo:stashDrop', repo, ref),

  merge: (repo: string, branch: string, options?: { squash?: boolean; noFastForward?: boolean; commit?: boolean; message?: string }) =>
    invoke<ActionResult>('repo:merge', repo, branch, options),
  squash: (repo: string, count: number, message: string) =>
    invoke<ActionResult>('repo:squash', repo, count, message),
  squashRange: (repo: string, oldest: string, newest: string, message: string) =>
    invoke<ActionResult>('repo:squashRange', repo, oldest, newest, message),
  editCommitMessage: (repo: string, hash: string, message: string) =>
    invoke<ActionResult>('repo:editCommitMessage', repo, hash, message),
  resetToCommit: (repo: string, hash: string, mode: 'soft' | 'mixed' | 'hard') =>
    invoke<ActionResult>('repo:resetToCommit', repo, hash, mode),
  revertCommits: (
    repo: string,
    hashes: string[],
    options?: { autoCommit?: boolean },
  ) => invoke<ActionResult>('repo:revertCommits', repo, hashes, options),
  undoLastCommit: (repo: string) => invoke<ActionResult>('repo:undoLastCommit', repo),
  createBranchAt: (
    repo: string,
    name: string,
    ref: string,
    options?: { checkout?: boolean },
  ) => invoke<ActionResult>('repo:createBranchAt', repo, name, ref, options),
  checkout: (repo: string, name: string, remote: boolean) =>
    invoke<ActionResult>('repo:checkout', repo, name, remote),
  pushBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:pushBranch', repo, name),
  pullBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:pullBranch', repo, name),
  forcePushBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:forcePushBranch', repo, name),
  renameBranch: (repo: string, name: string, nextName: string) =>
    invoke<ActionResult>('repo:renameBranch', repo, name, nextName),
  pullRemoteBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:pullRemoteBranch', repo, name),
  trackRemoteBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:trackRemoteBranch', repo, name),
  renameRemoteBranch: (repo: string, name: string, nextName: string) =>
    invoke<ActionResult>('repo:renameRemoteBranch', repo, name, nextName),
  deleteRemoteBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:deleteRemoteBranch', repo, name),
  createPullRequest: (repo: string, name: string, remote: boolean) =>
    invoke<ActionResult>('repo:createPullRequest', repo, name, remote),
  createBranch: (repo: string, name: string) =>
    invoke<ActionResult>('repo:createBranch', repo, name),
  deleteBranches: (
    repo: string,
    names: string[],
    options?: { deleteRemote?: boolean; force?: boolean },
  ) =>
    invoke<ActionResult & { deleted: string[] }>('repo:deleteBranches', repo, names, options),
  createTagAt: (repo: string, name: string, ref: string) =>
    invoke<ActionResult>('repo:createTagAt', repo, name, ref),
  deleteTag: (repo: string, name: string) => invoke<ActionResult>('repo:deleteTag', repo, name),
  addRemote: (repo: string, name: string, url: string) =>
    invoke<ActionResult>('repo:addRemote', repo, name, url),
  removeRemote: (repo: string, name: string) =>
    invoke<ActionResult>('repo:removeRemote', repo, name),
  setRemoteUrl: (repo: string, name: string, url: string) =>
    invoke<ActionResult>('repo:setRemoteUrl', repo, name, url),
  chooseDirectory: () => invoke<string | null>('dialog:directory'),
  cloneRepo: (url: string, parentDir: string, name?: string) =>
    invoke<{
      ok: boolean;
      message: string;
      path?: string;
      repository?: { id: string; name: string; path: string };
    }>('repos:clone', url, parentDir, name),
  openFolder: (repo: string) => invoke<ActionResult>('repo:openFolder', repo),
};

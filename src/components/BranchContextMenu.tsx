import { useEffect, useRef } from 'react';
import type { Branch } from '../types';
import { basename, countBranches } from '../util';
import { Icon } from './Icon';

type MenuItemProps = {
  icon: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
  onSelect: () => void;
};

function MenuItem({ icon, label, disabled, danger, title, onSelect }: MenuItemProps) {
  return (
    <button
      className={`branch-context-item ${danger ? 'danger' : ''}`}
      disabled={disabled}
      title={title}
      onClick={() => {
        if (!disabled) onSelect();
      }}
    >
      <Icon name={icon} size={14} />
      <span>{label}</span>
    </button>
  );
}

/** Close a menu on Escape or on a press outside the returned ref. */
function useDismiss(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return ref;
}

function menuPosition(anchor: { x: number; y: number }) {
  const width = 280;
  const left = Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8));
  const top = Math.max(52, Math.min(anchor.y, window.innerHeight - 220));
  const maxHeight = Math.max(180, window.innerHeight - top - 8);
  return { left, top, width, maxHeight };
}

export function BranchContextMenu({
  branch,
  repoPath,
  currentBranch,
  anchor,
  busy,
  pinned,
  onClose,
  onCheckout,
  onSwitchWorktree,
  onPin,
  onPull,
  onPush,
  onForcePush,
  onMerge,
  onRename,
  onDelete,
  onCreateBranch,
  onCreateTag,
  onCreatePullRequest,
  onOpenWorktreeInNewTab,
  onCopyName,
  onRemotePull,
  onRemoteTrack,
  onRemoteRename,
  onRemoteDelete,
}: {
  branch: Branch;
  repoPath: string;
  currentBranch: string | null;
  anchor: { x: number; y: number };
  busy: boolean;
  pinned: boolean;
  onClose: () => void;
  onCheckout: (branch: Branch) => void;
  onSwitchWorktree: (path: string) => void;
  onPin: (branch: Branch) => void;
  onPull: (branch: Branch) => void;
  onPush: (branch: Branch) => void;
  onForcePush: (branch: Branch) => void;
  onMerge: (branch: Branch) => void;
  onRename: (branch: Branch) => void;
  onDelete: (branch: Branch) => void;
  onCreateBranch: (branch: Branch) => void;
  onCreateTag: (branch: Branch) => void;
  onCreatePullRequest: (branch: Branch) => void;
  onOpenWorktreeInNewTab: (path: string) => void;
  onCopyName: (branch: Branch) => void;
  onRemotePull: (branch: Branch) => void;
  onRemoteTrack: (branch: Branch) => void;
  onRemoteRename: (branch: Branch) => void;
  onRemoteDelete: (branch: Branch) => void;
}) {
  const ref = useDismiss(onClose);

  const isCurrent = !branch.remote && branch.name === currentBranch;
  const worktrees = !branch.remote
    ? branch.worktrees?.length
      ? branch.worktrees
      : branch.worktree
        ? [branch.worktree]
        : []
    : [];
  const otherWorktrees = worktrees.filter((path) => path !== repoPath);
  const worktree = otherWorktrees[0] ?? null;
  const multipleWorktrees = otherWorktrees.length > 1;
  const showWorktreeList = otherWorktrees.length > 0 && (isCurrent || multipleWorktrees);
  const { left, top, width, maxHeight } = menuPosition(anchor);

  const select = (action: (branch: Branch) => void) => {
    onClose();
    action(branch);
  };

  const selectPath = (path: string, action: (path: string) => void) => {
    onClose();
    action(path);
  };

  if (branch.remote) {
    const shortName = branch.name.split('/').pop() || branch.name;
    return (
      <div className="branch-context-menu" style={{ left, top, width, maxHeight }} ref={ref}>
        <MenuItem
          icon="download"
          label={`Pull “${shortName}”…`}
          disabled={busy}
          onSelect={() => select(onRemotePull)}
        />
        <MenuItem
          icon="branch"
          label={`Track “${shortName}”…`}
          disabled={busy}
          onSelect={() => select(onRemoteTrack)}
        />
        <MenuItem
          icon="plus"
          label={`Create New Branch from “${shortName}”…`}
          disabled={busy}
          onSelect={() => select(onCreateBranch)}
        />
        <MenuItem
          icon="pullRequest"
          label={`Create New Pull Request from “${shortName}”…`}
          disabled={busy}
          onSelect={() => select(onCreatePullRequest)}
        />

        <div className="branch-context-sep" />

        <MenuItem
          icon="pencil"
          label={`Rename “${shortName}”…`}
          disabled={busy}
          onSelect={() => select(onRemoteRename)}
        />
        <MenuItem
          icon="trash"
          label={`Delete “${shortName}”…`}
          danger
          disabled={busy}
          onSelect={() => select(onRemoteDelete)}
        />
      </div>
    );
  }

  return (
    <div className="branch-context-menu" style={{ left, top, width, maxHeight }} ref={ref}>
      <div className="branch-context-head">
        <Icon name={worktree ? 'worktree' : branch.remote ? 'cloud' : 'branch'} size={14} />
        <span className="branch-context-title" title={branch.name}>
          {branch.name}
        </span>
        {isCurrent && <span className="head-badge">HEAD</span>}
        {worktree && <span className="worktree-badge">WT</span>}
      </div>

      {isCurrent && (
        <div className="branch-context-note">Currently checked out in this worktree</div>
      )}
      {otherWorktrees.length > 0 && (
        <div className="branch-context-note" title={otherWorktrees.join('\n')}>
          {multipleWorktrees
            ? `${isCurrent ? 'Also checked out' : 'Checked out'} in ${otherWorktrees.length} worktrees`
            : `${isCurrent ? 'Also checked out' : 'Checked out'} in worktree “${basename(
                worktree,
              )}”${isCurrent ? '' : ' — Check Out switches to it'}`}
        </div>
      )}

      {!branch.remote && (
        <>
          <MenuItem
            icon="pin"
            label={pinned ? `Unpin “${branch.name}”` : `Pin “${branch.name}”`}
            disabled={busy}
            onSelect={() => select(onPin)}
          />
          <div className="branch-context-sep" />
        </>
      )}

      {showWorktreeList ? (
        <>
          {isCurrent && (
            <MenuItem
              icon="branch"
              label="Check Out"
              disabled
              title="This branch is already checked out in this worktree"
              onSelect={() => {}}
            />
          )}
          <div className="branch-context-label">Worktrees</div>
          {otherWorktrees.map((path) => (
            <MenuItem
              key={`switch:${path}`}
              icon="worktree"
              label={`Switch to “${basename(path)}”`}
              disabled={busy}
              title={`Switch this window to ${path}`}
              onSelect={() => selectPath(path, onSwitchWorktree)}
            />
          ))}
          {otherWorktrees.map((path) => (
            <MenuItem
              key={`tab:${path}`}
              icon="plus"
              label={`Open “${basename(path)}” in New Tab`}
              disabled={busy}
              title={`Open ${path} in a new tab`}
              onSelect={() => selectPath(path, onOpenWorktreeInNewTab)}
            />
          ))}
        </>
      ) : (
        <>
          <MenuItem
            icon={worktree ? 'worktree' : 'branch'}
            label={branch.remote ? 'Check Out as Local Branch' : 'Check Out'}
            disabled={busy || isCurrent}
            title={
              isCurrent
                ? 'This branch is already checked out in this worktree'
                : worktree
                  ? `This branch is checked out in worktree “${basename(worktree)}” — checking out switches to that worktree`
                  : branch.remote
                    ? `Create a local branch tracking ${branch.name} and check it out`
                    : `Check out ${branch.name}`
            }
            onSelect={() => select(onCheckout)}
          />
          {worktree && (
            <MenuItem
              icon="worktree"
              label="Open Worktree in New Tab"
              disabled={busy}
              title={`Open ${worktree} in a new tab`}
              onSelect={() => selectPath(worktree, onOpenWorktreeInNewTab)}
            />
          )}
        </>
      )}

      {!branch.remote && (
        <MenuItem
          icon="download"
          label="Pull"
          disabled={busy || (!isCurrent && !worktree)}
          title={
            !isCurrent && !worktree
              ? 'Only a branch checked out in a worktree can be pulled'
              : 'Pull from the tracking remote branch'
          }
          onSelect={() => select(onPull)}
        />
      )}
      {!branch.remote && (
        <MenuItem
          icon="upload"
          label="Push"
          disabled={busy}
          onSelect={() => select(onPush)}
        />
      )}
      {!branch.remote && (
        <MenuItem
          icon="cloud"
          label="Force Push with Lease"
          disabled={busy}
          onSelect={() => select(onForcePush)}
        />
      )}

      <div className="branch-context-sep" />

      {!branch.remote && !isCurrent && (
        <MenuItem
          icon="merge"
          label={`Merge into ${currentBranch || 'current branch'}`}
          disabled={busy || !currentBranch}
          onSelect={() => select(onMerge)}
        />
      )}
      {!branch.remote && (
        <MenuItem
          icon="pencil"
          label="Rename…"
          disabled={busy || !!worktree}
          title={worktree ? 'Rename the branch from its worktree' : undefined}
          onSelect={() => select(onRename)}
        />
      )}
      {!branch.remote && !isCurrent && (
        <MenuItem
          icon="trash"
          label="Delete…"
          danger
          disabled={busy || !!worktree}
          title={worktree ? 'A branch checked out in a worktree cannot be deleted' : undefined}
          onSelect={() => select(onDelete)}
        />
      )}

      <div className="branch-context-sep" />

      <MenuItem
        icon="plus"
        label="Create New Branch from…"
        disabled={busy}
        onSelect={() => select(onCreateBranch)}
      />
      <MenuItem
        icon="tag"
        label="Create New Tag from…"
        disabled={busy}
        onSelect={() => select(onCreateTag)}
      />
      <MenuItem
        icon="pullRequest"
        label="Create Pull Request from…"
        disabled={busy}
        onSelect={() => select(onCreatePullRequest)}
      />

      <div className="branch-context-sep" />

      <MenuItem
        icon="copy"
        label="Copy Branch Name to Clipboard"
        disabled={busy}
        onSelect={() => select(onCopyName)}
      />
    </div>
  );
}

/** Actions for several local branches selected in the sidebar. */
export function BranchBulkContextMenu({
  branches,
  deletableCount,
  allPinned,
  anchor,
  busy,
  onClose,
  onPin,
  onDelete,
}: {
  branches: Branch[];
  deletableCount: number;
  allPinned: boolean;
  anchor: { x: number; y: number };
  busy: boolean;
  onClose: () => void;
  onPin: (branches: Branch[], pinned: boolean) => void;
  onDelete: (branches: Branch[]) => void;
}) {
  const ref = useDismiss(onClose);

  return (
    <div className="branch-context-menu" style={menuPosition(anchor)} ref={ref}>
      <MenuItem
        icon="pin"
        label={`${allPinned ? 'Unpin' : 'Pin'} ${countBranches(branches.length)}`}
        disabled={busy}
        onSelect={() => {
          onClose();
          onPin(branches, !allPinned);
        }}
      />
      <div className="branch-context-sep" />
      <MenuItem
        icon="trash"
        label={`Delete ${countBranches(deletableCount || branches.length)}…`}
        danger
        disabled={busy || deletableCount === 0}
        title={
          deletableCount < branches.length ? 'Checked-out branches cannot be deleted' : undefined
        }
        onSelect={() => {
          onClose();
          onDelete(branches);
        }}
      />
    </div>
  );
}

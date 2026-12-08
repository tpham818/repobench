import { useEffect, useRef } from 'react';
import type { Branch } from '../types';
import { basename } from '../util';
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

export function BranchContextMenu({
  branch,
  currentBranch,
  anchor,
  busy,
  pinned,
  onClose,
  onCheckout,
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
  onOpenWorktree,
  onOpenWorktreeTerminal,
  onCopyName,
}: {
  branch: Branch;
  currentBranch: string | null;
  anchor: { x: number; y: number };
  busy: boolean;
  pinned: boolean;
  onClose: () => void;
  onCheckout: (branch: Branch) => void;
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
  onOpenWorktree: (branch: Branch) => void;
  onOpenWorktreeTerminal: (branch: Branch) => void;
  onCopyName: (branch: Branch) => void;
}) {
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

  const isCurrent = !branch.remote && branch.name === currentBranch;
  const worktree = !branch.remote && !isCurrent ? branch.worktree : null;
  const width = 280;
  const left = Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8));
  const top = Math.max(52, Math.min(anchor.y, window.innerHeight - 460));

  const select = (action: (branch: Branch) => void) => {
    onClose();
    action(branch);
  };

  return (
    <div className="branch-context-menu" style={{ left, top, width }} ref={ref}>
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
      {worktree && (
        <div className="branch-context-note" title={worktree}>
          Checked out in worktree “{basename(worktree)}”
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

      {!isCurrent && !worktree && (
        <MenuItem
          icon="branch"
          label={branch.remote ? 'Check Out as Local Branch' : 'Check Out'}
          disabled={busy}
          onSelect={() => select(onCheckout)}
        />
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

      {worktree && (
        <>
          <div className="branch-context-sep" />
          <MenuItem
            icon="folder"
            label="Open Worktree in Finder"
            disabled={busy}
            onSelect={() => select(onOpenWorktree)}
          />
          <MenuItem
            icon="external"
            label="Open Worktree in Terminal"
            disabled={busy}
            onSelect={() => select(onOpenWorktreeTerminal)}
          />
        </>
      )}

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

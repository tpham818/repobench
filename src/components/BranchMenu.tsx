import { useEffect, useRef } from 'react';
import type { Branch } from '../types';
import { Icon } from './Icon';

export function BranchMenu({
  branches,
  currentBranch,
  anchor,
  busy,
  onClose,
  onCheckout,
  onBranchMenu,
  onMerge,
  onDelete,
  onCreateRequest,
}: {
  branches: Branch[];
  currentBranch: string | null;
  anchor: { x: number; y: number };
  busy: boolean;
  onClose: () => void;
  onCheckout: (branch: Branch) => void;
  onBranchMenu: (branch: Branch, anchor: { x: number; y: number }) => void;
  onMerge: (branch: Branch) => void;
  onDelete: (branch: Branch) => void;
  onCreateRequest: () => void;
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

  const locals = branches.filter((branch) => !branch.remote);
  const remotes = branches.filter((branch) => branch.remote);
  const left = Math.max(10, Math.min(anchor.x, window.innerWidth - 320));
  const top = Math.max(58, Math.min(anchor.y + 6, window.innerHeight - 460));

  return (
    <div className="branch-menu" style={{ left, top }} ref={ref}>
      <div className="branch-menu-head">
        <span>Branches</span>
        <button
          className="icon-btn"
          title="New branch"
          onClick={() => {
            onCreateRequest();
            onClose();
          }}
        >
          <Icon name="plus" size={14} />
        </button>
      </div>

      <div className="branch-menu-list">
        <div className="branch-menu-section">Local</div>
        {locals.map((branch) => {
          const current = branch.name === currentBranch;
          const worktrees = branch.remote
            ? []
            : branch.worktrees?.length
              ? branch.worktrees
              : branch.worktree
                ? [branch.worktree]
                : [];
          const worktree = current ? null : worktrees[0] ?? null;
          const extraWorktrees = current ? Math.max(0, worktrees.length - 1) : 0;
          return (
            <div
              className={`branch-menu-row ${current ? 'current' : ''}`}
              key={branch.full}
              onContextMenu={(event) => {
                event.preventDefault();
                onBranchMenu(branch, { x: event.clientX, y: event.clientY });
                onClose();
              }}
            >
              <button
                className="branch-menu-name"
                disabled={current || busy}
                onClick={() => {
                  onCheckout(branch);
                  onClose();
                }}
                title={
                  current
                    ? `Currently checked out${
                        extraWorktrees > 0
                          ? ` (also in ${extraWorktrees} other worktree${
                              extraWorktrees === 1 ? '' : 's'
                            })`
                          : ''
                      }`
                    : worktree
                      ? worktrees.length > 1
                        ? `Switch to the first of ${worktrees.length} worktrees`
                        : `Switch to worktree ${worktree}`
                      : `Check out ${branch.name}`
                }
              >
                <Icon name={worktree ? 'worktree' : 'branch'} size={14} />
                <span className="branch-menu-label">{branch.name}</span>
                {(worktree || extraWorktrees > 0) && (
                  <span
                    className="worktree-badge"
                    title={
                      current
                        ? `Also checked out in ${extraWorktrees} other worktree${
                            extraWorktrees === 1 ? '' : 's'
                          }`
                        : worktrees.length > 1
                          ? `Checked out in ${worktrees.length} worktrees`
                          : `Checked out in worktree ${worktree}`
                    }
                  >
                    WT
                  </span>
                )}
                {current && <span className="head-badge">HEAD</span>}
              </button>
              <span className="branch-menu-actions">
                {!current && (
                  <button
                    className="icon-btn"
                    title={`Merge ${branch.name} into ${currentBranch || 'current'}`}
                    disabled={busy}
                    onClick={() => {
                      onMerge(branch);
                      onClose();
                    }}
                  >
                    <Icon name="merge" size={13} />
                  </button>
                )}
                {!current && (
                  <button
                    className="icon-btn danger"
                    title={`Delete ${branch.name}`}
                    disabled={busy}
                    onClick={() => {
                      onDelete(branch);
                      onClose();
                    }}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                )}
              </span>
            </div>
          );
        })}

        {remotes.length > 0 && (
          <>
            <div className="branch-menu-section">Remote</div>
            {remotes.slice(0, 40).map((branch) => (
              <div
                className="branch-menu-row"
                key={branch.full}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onBranchMenu(branch, { x: event.clientX, y: event.clientY });
                  onClose();
                }}
              >
                <button
                  className="branch-menu-name"
                  disabled={busy}
                  onClick={() => {
                    onCheckout(branch);
                    onClose();
                  }}
                  title={`Check out ${branch.name}`}
                >
                  <Icon name="cloud" size={14} />
                  <span className="branch-menu-label">{branch.name}</span>
                </button>
                <span className="branch-menu-actions">
                  <button
                    className="icon-btn"
                    title={`Merge ${branch.name} into ${currentBranch || 'current'}`}
                    disabled={busy}
                    onClick={() => {
                      onMerge(branch);
                      onClose();
                    }}
                  >
                    <Icon name="merge" size={13} />
                  </button>
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

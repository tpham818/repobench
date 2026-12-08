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
          const worktree = current ? null : branch.worktree;
          return (
            <div className={`branch-menu-row ${current ? 'current' : ''}`} key={branch.full}>
              <button
                className="branch-menu-name"
                disabled={current || busy || !!worktree}
                onClick={() => {
                  onCheckout(branch);
                  onClose();
                }}
                title={
                  current
                    ? 'Currently checked out'
                    : worktree
                      ? `Checked out in worktree ${worktree}`
                      : `Check out ${branch.name}`
                }
              >
                <Icon name={worktree ? 'worktree' : 'branch'} size={14} />
                <span className="branch-menu-label">{branch.name}</span>
                {worktree && <span className="worktree-badge">WT</span>}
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
              <div className="branch-menu-row" key={branch.full}>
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

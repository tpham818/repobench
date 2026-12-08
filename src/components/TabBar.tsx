import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { Worktree } from '../types';
import { basename } from '../util';
import { Icon } from './Icon';

export type TabInfo = {
  id: string;
  repoPath: string;
};

export function TabBar({
  isMac,
  tabs,
  activeTabId,
  home,
  onSelect,
  onClose,
  onOpenWorktree,
}: {
  isMac: boolean;
  tabs: TabInfo[];
  activeTabId: string | null;
  home: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onOpenWorktree: (path: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [worktrees, setWorktrees] = useState<Worktree[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const activePath =
    tabs.find((tab) => tab.id === activeTabId)?.repoPath ?? tabs[0]?.repoPath ?? null;

  useEffect(() => {
    if (!menuOpen || !activePath) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .worktrees(activePath)
      .then((list) => {
        if (!cancelled) setWorktrees(list.filter((item) => !item.bare));
      })
      .catch((reason: any) => {
        if (!cancelled) {
          setWorktrees([]);
          setError(reason?.message || String(reason));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [menuOpen, activePath]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  return (
    <header className={`tab-bar ${isMac ? 'mac' : ''}`}>
      <div className="tab-list">
        {tabs.map((tab) => {
          const active = !home && tab.id === activeTabId;
          return (
            <div className={`window-tab ${active ? 'active' : ''}`} key={tab.id}>
              <button
                className="window-tab-main"
                title={tab.repoPath}
                onClick={() => onSelect(tab.id)}
              >
                <Icon name="worktree" size={13} />
                <span className="window-tab-label">{basename(tab.repoPath)}</span>
              </button>
              <button
                className="window-tab-close"
                title="Close tab"
                onClick={() => onClose(tab.id)}
              >
                <Icon name="x" size={11} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="tab-new-wrap" ref={menuRef}>
        <button
          className="tab-new"
          title="Open worktree in a new tab"
          disabled={!activePath}
          onClick={() => {
            if (!activePath) return;
            setMenuOpen((value) => !value);
          }}
        >
          <Icon name="plus" size={14} />
        </button>

        {menuOpen && (
          <div className="tab-new-menu">
            <div className="tab-new-head">Open worktree in new tab</div>
            {loading && <div className="tab-new-empty">Loading worktrees…</div>}
            {!loading && error && <div className="tab-new-empty">{error}</div>}
            {!loading && !error && worktrees.length === 0 && (
              <div className="tab-new-empty">No worktrees found</div>
            )}
            {!loading &&
              !error &&
              worktrees.map((worktree) => {
                const folder = basename(worktree.path);
                const label = worktree.branch
                  ? worktree.branch === folder
                    ? worktree.branch
                    : `${worktree.branch} — ${folder}`
                  : worktree.detached
                    ? `${folder} — detached HEAD`
                    : folder;
                const current = worktree.path === activePath;
                const open = tabs.some((tab) => tab.repoPath === worktree.path);
                return (
                  <button
                    className="tab-new-item"
                    key={worktree.path}
                    title={worktree.path}
                    disabled={current}
                    onClick={() => {
                      onOpenWorktree(worktree.path);
                      setMenuOpen(false);
                    }}
                  >
                    <Icon name="worktree" size={14} />
                    <span className="tab-new-text">
                      <span className="tab-new-label">{label}</span>
                      <span className="tab-new-path">{worktree.path}</span>
                    </span>
                    {current ? (
                      <span className="tab-new-badge">Current</span>
                    ) : open ? (
                      <span className="tab-new-badge">Open</span>
                    ) : null}
                  </button>
                );
              })}
          </div>
        )}
      </div>
    </header>
  );
}

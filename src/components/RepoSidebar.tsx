import { useState, type ReactNode } from 'react';
import type { Branch, Remote, Stash, Status, Tag, View, Worktree } from '../types';
import { basename } from '../util';
import { Icon } from './Icon';

type RemoteTreeNode = {
  name: string;
  path: string;
  branch?: Branch;
  children: Map<string, RemoteTreeNode>;
};

function buildRemoteTree(branches: Branch[]): RemoteTreeNode {
  const root: RemoteTreeNode = { name: '', path: '', children: new Map() };
  for (const branch of branches) {
    const short = branch.name.split('/').slice(1).join('/');
    if (!short) continue;
    const parts = short.split('/');
    let node = root;
    parts.forEach((part, index) => {
      let child = node.children.get(part);
      if (!child) {
        child = {
          name: part,
          path: parts.slice(0, index + 1).join('/'),
          children: new Map(),
        };
        node.children.set(part, child);
      }
      node = child;
    });
    node.branch = branch;
  }
  return root;
}

function countTreeBranches(node: RemoteTreeNode): number {
  let count = node.branch ? 1 : 0;
  for (const child of node.children.values()) count += countTreeBranches(child);
  return count;
}

function SideItem({
  icon,
  label,
  active,
  count,
  onClick,
}: {
  icon: string;
  label: string;
  active?: boolean;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button className={`side-item ${active ? 'active' : ''}`} onClick={onClick}>
      <Icon name={icon} size={16} />
      <span className="side-label">{label}</span>
      {count !== undefined && count > 0 && <span className="side-count">{count}</span>}
    </button>
  );
}

export function RepoSidebar({
  view,
  status,
  branches,
  pinnedBranches,
  stashes,
  tags,
  remotes,
  worktrees,
  activePath,
  openWorktreePaths,
  busy,
  selectedBranch,
  multiSelected,
  onView,
  onSelectBranch,
  onLocalBranchClick,
  onCheckoutBranch,
  onBranchMenu,
  onRequestCreateBranch,
  onCreateTag,
  onDeleteTag,
  onAddRemote,
  onRemoveRemote,
  onSetRemoteUrl,
  onOpenWorktree,
  onAddRepo,
  onOpenFolder,
}: {
  view: View;
  status: Status | null;
  branches: Branch[];
  pinnedBranches: string[];
  stashes: Stash[];
  tags: Tag[];
  remotes: Remote[];
  worktrees: Worktree[];
  activePath: string;
  openWorktreePaths: string[];
  busy: boolean;
  selectedBranch?: string | null;
  /** Local branches in a multi-selection; empty when at most one is selected. */
  multiSelected: string[];
  onView: (view: View) => void;
  onSelectBranch: (branch: Branch) => void;
  /** `order` is the local branch names as listed, for range selection. */
  onLocalBranchClick: (
    branch: Branch,
    modifiers: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
    order: string[],
  ) => void;
  onCheckoutBranch: (branch: Branch) => void;
  onBranchMenu: (branch: Branch, anchor: { x: number; y: number }) => void;
  onRequestCreateBranch: () => void;
  onCreateTag: (name: string) => void;
  onDeleteTag: (name: string) => void;
  onAddRemote: (name: string, url: string) => void;
  onRemoveRemote: (name: string) => void;
  onSetRemoteUrl: (name: string, url: string) => void;
  onOpenWorktree: (path: string) => void;
  onAddRepo: () => void;
  onOpenFolder: () => void;
}) {
  const [tagsOpen, setTagsOpen] = useState(false);
  const [remotesOpen, setRemotesOpen] = useState(true);
  const [collapsedRemotes, setCollapsedRemotes] = useState<Set<string>>(new Set());
  const [expandedRemoteFolders, setExpandedRemoteFolders] = useState<Set<string>>(
    new Set(),
  );
  const [tagForm, setTagForm] = useState(false);
  const [tagName, setTagName] = useState('');
  const [remoteForm, setRemoteForm] = useState<{
    mode: 'add' | 'edit';
    name: string;
    url: string;
  } | null>(null);

  const locals = branches.filter((branch) => !branch.remote);
  const pinnedSet = new Set(pinnedBranches);
  const pinnedLocals = locals.filter((branch) => pinnedSet.has(branch.name));
  const unpinnedLocals = locals.filter((branch) => !pinnedSet.has(branch.name));
  const localOrder = [...pinnedLocals, ...unpinnedLocals].map((branch) => branch.name);
  const currentBranch = status?.branch ?? null;
  const visibleWorktrees = worktrees.filter((worktree) => !worktree.bare);

  const toggleRemote = (name: string) => {
    setCollapsedRemotes((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleRemoteFolder = (key: string) => {
    setExpandedRemoteFolders((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderBranch = (branch: Branch) => {
    const current = branch.name === currentBranch && !branch.remote;
    const worktrees = !branch.remote
      ? branch.worktrees?.length
        ? branch.worktrees
        : branch.worktree
          ? [branch.worktree]
          : []
      : [];
    const worktree = current ? null : worktrees[0] ?? null;
    const extraWorktrees = current ? Math.max(0, worktrees.length - 1) : 0;
    const selected = selectedBranch === branch.name || multiSelected.includes(branch.name);
    const title = current
      ? `${branch.name} — currently checked out${
          extraWorktrees > 0
            ? ` (also in ${extraWorktrees} other worktree${extraWorktrees === 1 ? '' : 's'})`
            : ''
        }`
      : worktree
        ? worktrees.length > 1
          ? `${branch.name} — show history (double-click to switch to the first of ${worktrees.length} worktrees)`
          : `${branch.name} — show history (double-click to switch to worktree ${worktree})`
        : `${branch.name} — show history (double-click to check out)`;
    return (
      <div
        className="side-branch-wrap"
        key={branch.full}
        onContextMenu={(event) => {
          event.preventDefault();
          if (busy) return;
          onBranchMenu(branch, { x: event.clientX, y: event.clientY });
        }}
      >
        <button
          className={`side-branch ${current ? 'current' : ''} ${
            selected ? 'selected' : ''
          } ${worktree ? 'in-worktree' : ''}`}
          title={title}
          disabled={busy}
          onClick={(event) => onLocalBranchClick(branch, event, localOrder)}
          onDoubleClick={(event) => {
            if (busy || current) return;
            // Quick modified clicks edit the selection; they must not check out.
            if (event.shiftKey || event.metaKey || event.ctrlKey) return;
            onCheckoutBranch(branch);
          }}
        >
          <Icon name={worktree ? 'worktree' : 'branch'} size={15} />
          <span className="side-label">{branch.name}</span>
          {current && (
            <span className="branch-sync">
              {status && status.ahead > 0 && <>↑{status.ahead}</>}
              {status && status.behind > 0 && <>↓{status.behind}</>}
            </span>
          )}
          {(worktree || extraWorktrees > 0) && (
            <span
              className="worktree-badge"
              title={
                current
                  ? `Also checked out in ${extraWorktrees} other worktree${
                      extraWorktrees === 1 ? '' : 's'
                    }`
                  : worktree
                    ? `Checked out in ${
                        worktrees.length > 1
                          ? `${worktrees.length} worktrees, including “${basename(worktree)}”`
                          : `worktree “${basename(worktree)}”`
                      } — double-click to switch to it`
                    : ''
              }
            >
              WT
            </span>
          )}
          {current && <span className="head-badge">HEAD</span>}
        </button>
        <button
          className="icon-btn branch-more"
          title="Branch actions"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            onBranchMenu(branch, { x: rect.left, y: rect.bottom });
          }}
        >
          <Icon name="more" size={14} />
        </button>
      </div>
    );
  };

  const renderRemoteBranch = (branch: Branch, depth = 0, label?: string) => {
    const selected = selectedBranch === branch.name;
    const short = label ?? branch.name.split('/').slice(1).join('/');
    return (
      <button
        key={branch.full}
        className={`side-branch side-remote-branch ${selected ? 'selected' : ''}`}
        style={{ paddingLeft: 32 + depth * 14 }}
        title={`${branch.name} — show history (double-click to check out)`}
        disabled={busy}
        onClick={() => onSelectBranch(branch)}
        onDoubleClick={() => {
          if (!busy) onCheckoutBranch(branch);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          if (busy) return;
          onBranchMenu(branch, { x: event.clientX, y: event.clientY });
        }}
      >
        <Icon name="branch" size={13} />
        <span className="side-label">{short}</span>
      </button>
    );
  };

  const renderRemoteNode = (
    remoteName: string,
    node: RemoteTreeNode,
    depth: number,
  ): ReactNode[] =>
    [...node.children.values()].map((child) => {
      const key = `${remoteName}:${child.path}`;
      const isFolder = child.children.size > 0;
      const expanded = expandedRemoteFolders.has(key);
      const rows: ReactNode[] = [];
      if (isFolder) {
        rows.push(
          <button
            key={`folder:${key}`}
            className="side-remote-folder"
            style={{ paddingLeft: 20 + depth * 14 }}
            title={child.path}
            onClick={() => toggleRemoteFolder(key)}
          >
            <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={11} />
            <Icon name="folder" size={13} />
            <span className="side-label">{child.name}</span>
            <span className="side-count">{countTreeBranches(child)}</span>
          </button>,
        );
      }
      if (child.branch) {
        rows.push(renderRemoteBranch(child.branch, isFolder ? depth + 1 : depth, child.name));
      }
      if (isFolder && expanded) {
        rows.push(...renderRemoteNode(remoteName, child, depth + 1));
      }
      return rows;
    });

  const createTag = () => {
    if (!tagName.trim()) return;
    onCreateTag(tagName.trim());
    setTagName('');
    setTagForm(false);
  };

  const saveRemote = () => {
    if (!remoteForm) return;
    if (!remoteForm.name.trim() || !remoteForm.url.trim()) return;
    if (remoteForm.mode === 'add') {
      onAddRemote(remoteForm.name.trim(), remoteForm.url.trim());
    } else {
      onSetRemoteUrl(remoteForm.name, remoteForm.url.trim());
    }
    setRemoteForm(null);
  };

  return (
    <aside className="repo-sidebar">
      <div className="sidebar-scroll">
        <div className="side-section">
          <div className="side-heading">Workspace</div>
          <SideItem
            icon="folder"
            label="Working Copy"
            active={view === 'working'}
            count={status?.files.length}
            onClick={() => onView('working')}
          />
          <SideItem
            icon="clock"
            label="History"
            active={view === 'history'}
            onClick={() => onView('history')}
          />
          <SideItem
            icon="archive"
            label="Stashes"
            active={view === 'stashes'}
            count={stashes.length}
            onClick={() => onView('stashes')}
          />
        </div>

        {pinnedLocals.length > 0 && (
          <div className="side-section">
            <div className="side-heading">
              <Icon name="pin" size={12} />
              <span>Pinned</span>
              <span className="side-count">{pinnedLocals.length}</span>
            </div>
            {pinnedLocals.map(renderBranch)}
          </div>
        )}

        <div className="side-section">
          <div className="side-heading with-action">
            <span>Branches</span>
            <button
              className="icon-btn"
              title="New branch"
              onClick={onRequestCreateBranch}
            >
              <Icon name="plus" size={13} />
            </button>
          </div>

          {unpinnedLocals.map(renderBranch)}
          {locals.length === 0 && <div className="side-empty">No local branches</div>}
        </div>

        <div className="side-section">
          <div className="side-heading with-action">
            <button className="side-heading-label" onClick={() => setTagsOpen((value) => !value)}>
              <Icon name={tagsOpen ? 'chevronDown' : 'chevronRight'} size={11} />
              <span>Tags</span>
              {tags.length > 0 && <span className="side-count">{tags.length}</span>}
            </button>
            <button
              className="icon-btn"
              title="New tag"
              onClick={() => setTagForm((value) => !value)}
            >
              <Icon name="plus" size={13} />
            </button>
          </div>

          {tagForm && (
            <div className="side-create">
              <input
                className="text-input"
                autoFocus
                placeholder="Tag name"
                value={tagName}
                spellCheck={false}
                onChange={(event) => setTagName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') createTag();
                  if (event.key === 'Escape') setTagForm(false);
                }}
              />
              <div className="side-form-actions">
                <button className="btn sm" disabled={!tagName.trim()} onClick={createTag}>
                  Create
                </button>
                <button className="link-btn" onClick={() => setTagForm(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {tagsOpen &&
            tags.slice(0, 30).map((tag) => (
              <div className="side-muted-row" key={tag.name} title={`${tag.name} ${tag.sha}`}>
                <Icon name="tag" size={13} />
                <span className="side-label">{tag.name}</span>
                <button
                  className="icon-btn danger side-row-action"
                  title="Delete tag"
                  onClick={() => onDeleteTag(tag.name)}
                >
                  <Icon name="trash" size={12} />
                </button>
              </div>
            ))}
          {tagsOpen && tags.length === 0 && <div className="side-empty">No tags</div>}
        </div>

        <div className="side-section">
          <div className="side-heading with-action">
            <button
              className="side-heading-label"
              onClick={() => setRemotesOpen((value) => !value)}
            >
              <Icon name={remotesOpen ? 'chevronDown' : 'chevronRight'} size={11} />
              <span>Remotes</span>
            </button>
            <button
              className="icon-btn"
              title="Add remote"
              onClick={() => setRemoteForm({ mode: 'add', name: '', url: '' })}
            >
              <Icon name="plus" size={13} />
            </button>
          </div>

          {remoteForm && (
            <div className="side-create">
              <input
                className="text-input"
                autoFocus
                placeholder="Remote name"
                value={remoteForm.name}
                disabled={remoteForm.mode === 'edit'}
                spellCheck={false}
                onChange={(event) =>
                  setRemoteForm({ ...remoteForm, name: event.target.value })
                }
              />
              <input
                className="text-input remote-url-input"
                placeholder="Remote URL"
                value={remoteForm.url}
                spellCheck={false}
                onChange={(event) =>
                  setRemoteForm({ ...remoteForm, url: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveRemote();
                  if (event.key === 'Escape') setRemoteForm(null);
                }}
              />
              <div className="side-form-actions">
                <button
                  className="btn sm"
                  disabled={!remoteForm.name.trim() || !remoteForm.url.trim()}
                  onClick={saveRemote}
                >
                  {remoteForm.mode === 'add' ? 'Add' : 'Save'}
                </button>
                <button className="link-btn" onClick={() => setRemoteForm(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {remotesOpen &&
            remotes.map((remote) => {
              const expanded = !collapsedRemotes.has(remote.name);
              const remoteBranches = branches.filter(
                (branch) => branch.remote && branch.name.startsWith(`${remote.name}/`),
              );
              const remoteTree = buildRemoteTree(remoteBranches);
              return (
                <div className="side-remote" key={remote.name}>
                  <div className="side-muted-row remote-row" title={remote.url}>
                    <button
                      className="remote-toggle"
                      title={expanded ? 'Collapse remote' : 'Expand remote'}
                      onClick={() => toggleRemote(remote.name)}
                    >
                      <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={11} />
                    </button>
                    <Icon name="cloud" size={13} />
                    <span className="side-label">{remote.name}</span>
                    <span className="side-row-actions">
                      <button
                        className="icon-btn"
                        title="Edit remote"
                        onClick={() =>
                          setRemoteForm({ mode: 'edit', name: remote.name, url: remote.url })
                        }
                      >
                        <Icon name="pencil" size={12} />
                      </button>
                      <button
                        className="icon-btn danger"
                        title="Remove remote"
                        onClick={() => onRemoveRemote(remote.name)}
                      >
                        <Icon name="trash" size={12} />
                      </button>
                    </span>
                  </div>
                  {expanded && renderRemoteNode(remote.name, remoteTree, 0)}
                  {expanded && remoteBranches.length === 0 && (
                    <div className="side-empty">No branches fetched</div>
                  )}
                </div>
              );
            })}
          {remotesOpen && remotes.length === 0 && <div className="side-empty">No remotes</div>}
        </div>

        <div className="side-section">
          <div className="side-heading">
            <Icon name="worktree" size={12} />
            <span>Worktrees</span>
            {visibleWorktrees.length > 0 && (
              <span className="side-count">{visibleWorktrees.length}</span>
            )}
          </div>
          {visibleWorktrees.map((worktree) => {
            const folder = basename(worktree.path);
            const label =
              worktree.branch || (worktree.detached ? `${folder} (detached)` : folder);
            const current = worktree.path === activePath;
            const open = openWorktreePaths.includes(worktree.path);
            return (
              <button
                key={worktree.path}
                className={`side-worktree ${current ? 'current' : ''}`}
                title={worktree.path}
                disabled={current || busy}
                onClick={() => onOpenWorktree(worktree.path)}
              >
                <Icon name="worktree" size={14} />
                <span className="side-label">{label}</span>
                {current ? (
                  <span className="side-pill">Current</span>
                ) : open ? (
                  <span className="side-pill">Open</span>
                ) : null}
              </button>
            );
          })}
          {visibleWorktrees.length === 0 && <div className="side-empty">No worktrees</div>}
        </div>
      </div>

      <div className="sidebar-bottom">
        <button className="icon-btn" title="Add repository" onClick={onAddRepo}>
          <Icon name="plus" size={15} />
        </button>
        <button className="icon-btn" title="Reveal in Finder" onClick={onOpenFolder}>
          <Icon name="external" size={14} />
        </button>
      </div>
    </aside>
  );
}

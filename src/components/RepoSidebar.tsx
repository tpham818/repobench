import { useState } from 'react';
import type { Branch, Remote, Stash, Status, Tag, View } from '../types';
import { Icon } from './Icon';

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
  stashes,
  tags,
  remotes,
  busy,
  selectedBranch,
  onView,
  onSelectBranch,
  onBranchMenu,
  onRequestCreateBranch,
  onCreateTag,
  onDeleteTag,
  onAddRemote,
  onRemoveRemote,
  onSetRemoteUrl,
  onAddRepo,
  onOpenFolder,
}: {
  view: View;
  status: Status | null;
  branches: Branch[];
  stashes: Stash[];
  tags: Tag[];
  remotes: Remote[];
  busy: boolean;
  selectedBranch?: string | null;
  onView: (view: View) => void;
  onSelectBranch: (branch: Branch) => void;
  onBranchMenu: (branch: Branch, anchor: { x: number; y: number }) => void;
  onRequestCreateBranch: () => void;
  onCreateTag: (name: string) => void;
  onDeleteTag: (name: string) => void;
  onAddRemote: (name: string, url: string) => void;
  onRemoveRemote: (name: string) => void;
  onSetRemoteUrl: (name: string, url: string) => void;
  onAddRepo: () => void;
  onOpenFolder: () => void;
}) {
  const [tagsOpen, setTagsOpen] = useState(false);
  const [remotesOpen, setRemotesOpen] = useState(true);
  const [tagForm, setTagForm] = useState(false);
  const [tagName, setTagName] = useState('');
  const [remoteForm, setRemoteForm] = useState<{
    mode: 'add' | 'edit';
    name: string;
    url: string;
  } | null>(null);

  const locals = branches.filter((branch) => !branch.remote);
  const currentBranch = status?.branch ?? null;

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

          {locals.map((branch) => {
            const current = branch.name === currentBranch || branch.current;
            const selected = selectedBranch === branch.name;
            return (
              <div className="side-branch-wrap" key={branch.full}>
                <button
                  className={`side-branch ${current ? 'current' : ''} ${selected ? 'selected' : ''}`}
                  title={`${branch.name} — show history`}
                  disabled={busy}
                  onClick={() => onSelectBranch(branch)}
                >
                  <Icon name="branch" size={15} />
                  <span className="side-label">{branch.name}</span>
                  {current && (
                    <span className="branch-sync">
                      {status && status.ahead > 0 && <>↑{status.ahead}</>}
                      {status && status.behind > 0 && <>↓{status.behind}</>}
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
          })}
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
            remotes.map((remote) => (
              <div className="side-muted-row" key={remote.name} title={remote.url}>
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
            ))}
          {remotesOpen && remotes.length === 0 && <div className="side-empty">No remotes</div>}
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

import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Branch, Commit, Notify, Remote, Repository, Status } from '../types';
import { friendlyDate, pluralize } from '../util';
import { Icon } from './Icon';
import { Toolbar } from './Toolbar';

type RepoDetails = {
  status: Status;
  lastCommit: Commit | null;
  remotes: Remote[];
  branches: Branch[];
};

export function HomeShell({
  repos,
  selectedRepo,
  isMac,
  loading,
  refreshToken,
  canBack,
  canForward,
  notify,
  onSelectRepo,
  onOpenRepo,
  onAddRepo,
  onRemoveRepo,
  onRefresh,
  onBack,
  onForward,
  onHome,
}: {
  repos: Repository[];
  selectedRepo: string | null;
  isMac: boolean;
  loading: boolean;
  refreshToken: number;
  canBack: boolean;
  canForward: boolean;
  notify: Notify;
  onSelectRepo: (path: string | null) => void;
  onOpenRepo: (path: string) => void;
  onAddRepo: () => void;
  onRemoveRepo: (id: string) => void;
  onRefresh: () => void | Promise<unknown>;
  onBack: () => void;
  onForward: () => void;
  onHome: () => void;
}) {
  const [details, setDetails] = useState<RepoDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloneUrl, setCloneUrl] = useState('');
  const [cloneParent, setCloneParent] = useState('');
  const [cloneBusy, setCloneBusy] = useState(false);

  const selectedMeta = useMemo(
    () => repos.find((repo) => repo.path === selectedRepo) || null,
    [repos, selectedRepo],
  );

  useEffect(() => {
    if (!selectedRepo || !selectedMeta?.exists) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setDetailsLoading(true);
    Promise.all([
      api.status(selectedRepo),
      api.log(selectedRepo, 1),
      api.remotes(selectedRepo),
      api.branches(selectedRepo),
    ])
      .then(([status, log, remotes, branches]) => {
        if (cancelled) return;
        setDetails({ status, lastCommit: log[0] || null, remotes, branches });
      })
      .catch((error: any) => {
        if (!cancelled) notify('err', error?.message || String(error));
      })
      .finally(() => {
        if (!cancelled) setDetailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRepo, selectedMeta?.exists, refreshToken, notify]);

  const openClone = () => {
    setCloneUrl('');
    setCloneParent('');
    setCloneOpen(true);
  };

  const closeClone = () => {
    if (!cloneBusy) setCloneOpen(false);
  };

  const chooseParent = async () => {
    try {
      const directory = await api.chooseDirectory();
      if (directory) setCloneParent(directory);
    } catch (error: any) {
      notify('err', error?.message || String(error));
    }
  };

  const doClone = async () => {
    if (!cloneUrl.trim() || !cloneParent || cloneBusy) return;
    setCloneBusy(true);
    try {
      const result = await api.cloneRepo(cloneUrl.trim(), cloneParent);
      if (!result.ok) {
        notify('err', result.message || 'Clone failed.');
        return;
      }
      notify('ok', 'Repository cloned.');
      setCloneOpen(false);
      setCloneUrl('');
      setCloneParent('');
      await Promise.resolve(onRefresh());
      if (result.path) onSelectRepo(result.path);
    } catch (error: any) {
      notify('err', error?.message || String(error));
    } finally {
      setCloneBusy(false);
    }
  };

  return (
    <div className="shell">
      <Toolbar
        isMac={isMac}
        mode="home"
        title="Repositories"
        subtitle={`${repos.length} repositor${repos.length === 1 ? 'y' : 'ies'}`}
        canBack={canBack}
        canForward={canForward}
        onBack={onBack}
        onForward={onForward}
        onHome={onHome}
        onAdd={onAddRepo}
        onClone={openClone}
        onRefresh={onRefresh}
      />

      <div className="shell-body">
        <aside className="home-sidebar">
          <div className="sidebar-scroll">
            <div className="side-section">
              <div className="side-heading">Repositories</div>

              {repos.map((repo) => (
                <div className="repo-item-wrap" key={repo.id}>
                  <button
                    className={`repo-item ${selectedRepo === repo.path ? 'active' : ''} ${repo.exists ? '' : 'missing'}`}
                    title={repo.path}
                    onClick={() => onSelectRepo(repo.path)}
                    onDoubleClick={() => repo.exists && onOpenRepo(repo.path)}
                  >
                    <Icon name="folder" size={14} />
                    <span className="repo-item-name">{repo.name}</span>
                    {!repo.exists && <span className="repo-missing">missing</span>}
                  </button>
                  <button
                    className="icon-btn danger repo-remove"
                    title="Remove repository"
                    onClick={() => onRemoveRepo(repo.id)}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </div>
              ))}

              {repos.length === 0 && !loading && (
                <div className="side-empty">
                  No repositories yet. Use Add Repository and choose the repository's root folder.
                </div>
              )}
            </div>
          </div>

          <div className="sidebar-bottom">
            <button className="icon-btn" title="Add repository" onClick={onAddRepo}>
              <Icon name="plus" size={15} />
            </button>
            <button className="icon-btn" title="Refresh repositories" onClick={onRefresh}>
              <Icon name="refresh" size={14} />
            </button>
          </div>
        </aside>

        <main className="home-main">
          {!selectedMeta ? (
            <div className="dropzone-wrap">
              <div className="dropzone">
                <div className="dropzone-icon">
                  <Icon name="folder" size={46} />
                  <span className="dropzone-git">
                    <Icon name="branch" size={18} />
                  </span>
                </div>
                <h2>Add a Git Repository</h2>
                <p>
                  Choose the root folder of the repository — the folder that contains the{' '}
                  <code>.git</code> directory.
                </p>
                <div className="dropzone-actions">
                  <button className="btn primary" onClick={onAddRepo}>
                    <Icon name="plus" size={15} /> Add Repository
                  </button>
                  <button className="btn" onClick={openClone}>
                    <Icon name="download" size={15} /> Clone Repository
                  </button>
                </div>
              </div>
              <p className="dropzone-hint">
                Double-click a repository in the sidebar to open it.
              </p>
            </div>
          ) : (
            <div className="repo-detail">
              <div className="repo-detail-head">
                <div className="repo-detail-title">
                  <div className="repo-detail-icon">
                    <Icon name="folder" size={22} />
                  </div>
                  <div>
                    <div className="repo-detail-name">{selectedMeta.name}</div>
                    <div className="repo-detail-project">
                      {selectedMeta.exists ? 'Git Repository' : 'Folder no longer exists'}
                    </div>
                  </div>
                </div>
                <div className="repo-detail-actions">
                  <button
                    className="btn primary"
                    disabled={!selectedMeta.exists}
                    onClick={() => onOpenRepo(selectedMeta.path)}
                  >
                    Open Repository
                  </button>
                </div>
              </div>

              {!selectedMeta.exists ? (
                <div className="diff-note">
                  This repository folder is missing or is no longer a Git repository. You can remove
                  it from RepoBench.
                </div>
              ) : detailsLoading || !details ? (
                <div className="detail-loading">
                  <span className="spinner" />
                </div>
              ) : (
                <div className="repo-detail-rows">
                  <DetailRow label="Location" value={selectedMeta.path} mono />
                  <DetailRow label="Current Branch" value={details.status.branch || 'detached HEAD'} />
                  <DetailRow
                    label="Status"
                    value={
                      details.status.files.length === 0
                        ? 'No changes'
                        : pluralize(details.status.files.length, 'changed file')
                    }
                  />
                  <DetailRow
                    label="Last Commit"
                    value={
                      details.lastCommit
                        ? `${details.lastCommit.subject} — ${friendlyDate(details.lastCommit.authorDate || details.lastCommit.date)}`
                        : 'No commits yet'
                    }
                  />
                  <DetailRow
                    label="Branches"
                    value={`${details.branches.filter((branch) => !branch.remote).length} local`}
                  />
                  <DetailRow
                    label="Remotes"
                    value={
                      details.remotes.length === 0 ? (
                        'None'
                      ) : (
                        <div className="remote-list">
                          {details.remotes.map((remote) => (
                            <div className="remote-row" key={remote.name}>
                              <span className="remote-name">{remote.name}</span>
                              <span className="remote-url" title={remote.url}>
                                {remote.url}
                              </span>
                            </div>
                          ))}
                        </div>
                      )
                    }
                  />
                </div>
              )}

              <div className="repo-detail-footnote">
                Double-click the repository in the sidebar at any time to open it.
              </div>
            </div>
          )}
        </main>
      </div>

      {cloneOpen && (
        <div className="modal-backdrop" onClick={closeClone} role="presentation">
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Clone Repository</div>
            <p className="modal-copy">Clone a remote repository into a local folder.</p>

            <input
              className="text-input"
              autoFocus
              placeholder="https://github.com/user/repo.git"
              value={cloneUrl}
              spellCheck={false}
              onChange={(event) => setCloneUrl(event.target.value)}
            />

            <div className="clone-destination">
              <input
                className="text-input"
                placeholder="Destination folder"
                value={cloneParent}
                spellCheck={false}
                onChange={(event) => setCloneParent(event.target.value)}
              />
              <button className="btn" onClick={chooseParent} disabled={cloneBusy}>
                Choose…
              </button>
            </div>
            <p className="muted small clone-note">
              The repository is cloned into a folder named after the URL.
            </p>

            {cloneBusy && (
              <div className="clone-status">
                <span className="spinner small" />
                <span>Cloning… this can take a while for large repositories.</span>
              </div>
            )}

            <div className="modal-actions">
              <button className="btn" onClick={closeClone} disabled={cloneBusy}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={doClone}
                disabled={cloneBusy || !cloneUrl.trim() || !cloneParent}
              >
                Clone
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className={`detail-value ${mono ? 'mono' : ''}`}>{value}</span>
    </div>
  );
}

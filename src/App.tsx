import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { HomeShell } from './components/HomeShell';
import { Icon } from './components/Icon';
import { RepoShell } from './components/RepoShell';
import type { Notify, Repository, View } from './types';

type Location =
  | { kind: 'home' }
  | { kind: 'repo'; repoPath: string; view: View; branch?: string };
type Toast = { id: number; kind: 'ok' | 'err'; text: string };

export default function App() {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [homeSelected, setHomeSelected] = useState<string | null>(null);
  const [nav, setNav] = useState<{ stack: Location[]; index: number }>({
    stack: [{ kind: 'home' }],
    index: 0,
  });
  const [isMac, setIsMac] = useState(true);
  const [toast, setToast] = useState<Toast | null>(null);

  const current = nav.stack[nav.index];
  const canBack = nav.index > 0;
  const canForward = nav.index < nav.stack.length - 1;

  const notify = useCallback<Notify>((kind, text) => {
    setToast({ id: Date.now() + Math.random(), kind, text });
  }, []);

  useEffect(() => {
    api
      .platform()
      .then((platform) => setIsMac(platform === 'darwin'))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.kind === 'err' ? 7000 : 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadRepos = useCallback(async (): Promise<Repository[]> => {
    try {
      const list = await api.listRepos();
      setRepos(list);
      setRefreshToken((value) => value + 1);
      return list;
    } catch (error: any) {
      notify('err', error?.message || String(error));
      return [];
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadRepos();
  }, [loadRepos]);

  // Drop a stale home selection if its repo disappears after a rescan.
  useEffect(() => {
    if (!homeSelected) return;
    const exists = repos.some((repo) => repo.path === homeSelected);
    if (!exists && !loading) setHomeSelected(null);
  }, [repos, homeSelected, loading]);

  const navigate = useCallback((location: Location) => {
    setNav((prev) => {
      const currentLocation = prev.stack[prev.index];
      if (JSON.stringify(currentLocation) === JSON.stringify(location)) return prev;
      const stack = [...prev.stack.slice(0, prev.index + 1), location];
      return { stack, index: stack.length - 1 };
    });
  }, []);

  const back = () => setNav((prev) => (prev.index > 0 ? { ...prev, index: prev.index - 1 } : prev));
  const forward = () =>
    setNav((prev) =>
      prev.index < prev.stack.length - 1 ? { ...prev, index: prev.index + 1 } : prev,
    );

  const goHome = () => navigate({ kind: 'home' });

  const openRepo = (path: string) => {
    setHomeSelected(path);
    navigate({ kind: 'repo', repoPath: path, view: 'working' });
  };

  const handleAddRepo = async () => {
    try {
      const result = await api.addRepo();
      if (!result?.ok) {
        if (result?.message) notify('err', result.message);
        return;
      }
      const list = await loadRepos();
      notify('ok', 'Repository added');
      if (result.repository) {
        const repo = list.find((item) => item.id === result.repository!.id);
        if (repo) setHomeSelected(repo.path);
      }
    } catch (error: any) {
      notify('err', error?.message || String(error));
    }
  };

  const handleRemoveRepo = async (id: string) => {
    const repo = repos.find((item) => item.id === id);
    if (!repo) return;
    const confirmed = window.confirm(
      `Remove "${repo.name}" from RepoBench? Files on disk are not touched.`,
    );
    if (!confirmed) return;

    if (current.kind === 'repo' && current.repoPath === repo.path) {
      navigate({ kind: 'home' });
    }
    if (homeSelected === repo.path) setHomeSelected(null);

    try {
      await api.removeRepo(id);
      await loadRepos();
      notify('ok', 'Repository removed');
    } catch (error: any) {
      notify('err', error?.message || String(error));
    }
  };

  return (
    <div className={`app ${isMac ? 'mac' : ''}`}>
      {current.kind === 'home' ? (
        <HomeShell
          repos={repos}
          selectedRepo={homeSelected}
          isMac={isMac}
          loading={loading}
          refreshToken={refreshToken}
          canBack={canBack}
          canForward={canForward}
          notify={notify}
          onSelectRepo={setHomeSelected}
          onOpenRepo={openRepo}
          onAddRepo={handleAddRepo}
          onRemoveRepo={handleRemoveRepo}
          onRefresh={loadRepos}
          onBack={back}
          onForward={forward}
          onHome={goHome}
        />
      ) : (
        <RepoShell
          key={current.repoPath}
          repoPath={current.repoPath}
          view={current.view}
          branchName={current.branch}
          isMac={isMac}
          canBack={canBack}
          canForward={canForward}
          notify={notify}
          onBack={back}
          onForward={forward}
          onHome={goHome}
          onView={(view) => navigate({ kind: 'repo', repoPath: current.repoPath, view })}
          onSelectBranch={(branch) =>
            navigate({
              kind: 'repo',
              repoPath: current.repoPath,
              view: 'branch',
              branch,
            })
          }
          onAddRepo={handleAddRepo}
        />
      )}

      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          <Icon name={toast.kind === 'ok' ? 'check' : 'warning'} size={15} />
          <span>{toast.text}</span>
          <button className="toast-close" onClick={() => setToast(null)} title="Dismiss">
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { HomeShell } from './components/HomeShell';
import { Icon } from './components/Icon';
import { RepoShell } from './components/RepoShell';
import { TabBar } from './components/TabBar';
import type { Notify, Repository, View } from './types';

type TabView = { view: View; branch?: string };
type RepoTab = {
  id: string;
  repoPath: string;
  history: TabView[];
  index: number;
};
type Toast = { id: number; kind: 'ok' | 'err'; text: string };

const WORKING: TabView = { view: 'working' };

function newTab(repoPath: string): RepoTab {
  return {
    id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    repoPath,
    history: [WORKING],
    index: 0,
  };
}

export default function App() {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [homeSelected, setHomeSelected] = useState<string | null>(null);
  const [tabs, setTabs] = useState<RepoTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [home, setHome] = useState(true);
  const [isMac, setIsMac] = useState(true);
  const [toast, setToast] = useState<Toast | null>(null);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;
  const current = activeTab ? activeTab.history[activeTab.index] : null;
  const showRepo = !home && !!activeTab && !!current;
  const canBack = showRepo && !!activeTab && activeTab.index > 0;
  const canForward = showRepo && !!activeTab && activeTab.index < activeTab.history.length - 1;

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

  const navigateTab = useCallback(
    (location: TabView) => {
      if (!activeTabId) return;
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          const currentLocation = tab.history[tab.index];
          if (
            currentLocation.view === location.view &&
            currentLocation.branch === location.branch
          ) {
            return tab;
          }
          const history = [...tab.history.slice(0, tab.index + 1), location];
          return { ...tab, history, index: history.length - 1 };
        }),
      );
    },
    [activeTabId],
  );

  const activateTab = useCallback((id: string) => {
    setActiveTabId(id);
    setHome(false);
  }, []);

  const openRepo = (path: string) => {
    setHomeSelected(path);
    setHome(false);
    const existing = tabs.find((tab) => tab.repoPath === path);
    if (existing) {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === existing.id ? { ...tab, history: [WORKING], index: 0 } : tab,
        ),
      );
      setActiveTabId(existing.id);
      return;
    }
    const tab = newTab(path);
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
  };

  const openWorktreeInNewTab = (path: string) => {
    setHome(false);
    const existing = tabs.find((tab) => tab.repoPath === path);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const tab = newTab(path);
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
  };

  const switchWorktree = (path: string) => {
    setHome(false);
    const existing = tabs.find((tab) => tab.repoPath === path);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    if (!activeTabId) {
      openWorktreeInNewTab(path);
      return;
    }
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === activeTabId
          ? { ...tab, repoPath: path, history: [WORKING], index: 0 }
          : tab,
      ),
    );
  };

  const closeTab = (id: string) => {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index === -1) return;
    const next = tabs.filter((tab) => tab.id !== id);
    setTabs(next);
    if (id !== activeTabId) return;
    if (next.length === 0) {
      setActiveTabId(null);
      setHome(true);
      return;
    }
    setActiveTabId(next[Math.min(index, next.length - 1)].id);
  };

  const goHome = () => setHome(true);
  const back = () => {
    if (!showRepo || !activeTabId) return;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === activeTabId && tab.index > 0 ? { ...tab, index: tab.index - 1 } : tab,
      ),
    );
  };
  const forward = () => {
    if (!showRepo || !activeTabId) return;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === activeTabId && tab.index < tab.history.length - 1
          ? { ...tab, index: tab.index + 1 }
          : tab,
      ),
    );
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

    const removedTab = tabs.find((tab) => tab.repoPath === repo.path);
    if (removedTab) {
      const index = tabs.findIndex((tab) => tab.id === removedTab.id);
      const next = tabs.filter((tab) => tab.id !== removedTab.id);
      setTabs(next);
      if (removedTab.id === activeTabId) {
        if (next.length === 0) {
          setActiveTabId(null);
          setHome(true);
        } else {
          setActiveTabId(next[Math.min(index, next.length - 1)].id);
        }
      }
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
    <div className={`app ${isMac ? 'mac' : ''} ${tabs.length > 0 ? 'has-tabs' : ''}`}>
      {tabs.length > 0 && (
        <TabBar
          isMac={isMac}
          tabs={tabs}
          activeTabId={activeTabId}
          home={home}
          onSelect={activateTab}
          onClose={closeTab}
        />
      )}

      {!showRepo || !activeTab || !current ? (
        <HomeShell
          repos={repos}
          selectedRepo={homeSelected}
          isMac={isMac}
          loading={loading}
          refreshToken={refreshToken}
          canBack={false}
          canForward={false}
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
          key={`${activeTab.id}:${activeTab.repoPath}`}
          repoPath={activeTab.repoPath}
          view={current.view}
          branchName={current.branch}
          isMac={isMac}
          canBack={canBack}
          canForward={canForward}
          notify={notify}
          onBack={back}
          onForward={forward}
          onHome={goHome}
          onView={(view) => navigateTab({ view })}
          onSelectBranch={(branch) => navigateTab({ view: 'branch', branch })}
          onSwitchWorktree={switchWorktree}
          onOpenWorktreeInNewTab={openWorktreeInNewTab}
          openWorktreePaths={tabs.map((tab) => tab.repoPath)}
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

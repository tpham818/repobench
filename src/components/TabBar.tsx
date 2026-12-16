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
}: {
  isMac: boolean;
  tabs: TabInfo[];
  activeTabId: string | null;
  home: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}) {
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
                <span className="window-tab-label">
                  {tab.repoPath.split(/[\\/]/).filter(Boolean).pop() || tab.repoPath}
                </span>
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
    </header>
  );
}

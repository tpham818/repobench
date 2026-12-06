import { Icon } from './Icon';

export function Toolbar({
  isMac,
  mode,
  title,
  subtitle,
  canBack,
  canForward,
  busy,
  onBack,
  onForward,
  onHome,
  onAdd,
  onClone,
  onRefresh,
  onFetch,
  onPull,
  onPush,
  onSync,
  onStash,
  canStash,
  onOpenFolder,
}: {
  isMac: boolean;
  mode: 'home' | 'repo';
  title: string;
  subtitle?: string;
  canBack: boolean;
  canForward: boolean;
  busy?: boolean;
  onBack: () => void;
  onForward: () => void;
  onHome: () => void;
  onAdd?: () => void;
  onClone?: () => void;
  onRefresh: () => void;
  onFetch?: () => void;
  onPull?: () => void;
  onPush?: () => void;
  onSync?: () => void;
  onStash?: () => void;
  canStash?: boolean;
  onOpenFolder?: () => void;
}) {
  return (
    <header className={`toolbar ${isMac ? 'mac' : ''}`}>
      <div className="toolbar-left">
        <button className="tb-btn" title="Repositories" onClick={onHome}>
          <Icon name="repos" size={16} />
        </button>

        <div className="tb-group">
          <button className="tb-btn" title="Back" disabled={!canBack} onClick={onBack}>
            <Icon name="chevronLeft" size={17} />
          </button>
          <button className="tb-btn" title="Forward" disabled={!canForward} onClick={onForward}>
            <Icon name="chevronRight" size={17} />
          </button>
        </div>

        <div className="tb-title">
          <div className="tb-title-main" title={title}>
            {title}
          </div>
          {subtitle && (
            <div className="tb-title-sub" title={subtitle}>
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div className="toolbar-right">
        {mode === 'home' ? (
          <>
            <button className="tb-pill" onClick={onAdd}>
              <Icon name="plus" size={15} /> Add Repository
            </button>
            <button className="tb-pill" onClick={onClone}>
              <Icon name="download" size={15} /> Clone
            </button>
            <button className="tb-btn" title="Refresh" onClick={onRefresh}>
              <Icon name="refresh" size={16} />
            </button>
          </>
        ) : (
          <>
            {busy && <span className="spinner small" />}
            <div className="tb-group">
              <button className="tb-btn" title="Fetch (⇧⌘F)" disabled={busy} onClick={onFetch}>
                <Icon name="cloudDownload" size={16} />
              </button>
              <button className="tb-btn" title="Pull (⇧⌘P)" disabled={busy} onClick={onPull}>
                <Icon name="download" size={16} />
              </button>
              <button className="tb-btn" title="Push (⇧⌘U)" disabled={busy} onClick={onPush}>
                <Icon name="upload" size={16} />
              </button>
              <button className="tb-btn" title="Sync (pull then push)" disabled={busy} onClick={onSync}>
                <Icon name="sync" size={16} />
              </button>
            </div>

            <button
              className="tb-btn"
              title="Stash changes…"
              disabled={busy || canStash === false}
              onClick={onStash}
            >
              <Icon name="archive" size={16} />
            </button>

            <button className="tb-btn" title="Refresh" onClick={onRefresh}>
              <Icon name="refresh" size={16} />
            </button>
            <button className="tb-btn" title="Reveal in Finder" onClick={onOpenFolder}>
              <Icon name="external" size={15} />
            </button>
          </>
        )}
      </div>
    </header>
  );
}

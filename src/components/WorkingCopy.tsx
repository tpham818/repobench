import type { FileStatus, Identity, Status } from '../types';
import { fileKey, pluralize, statusInfo } from '../util';
import { Avatar } from './Avatar';
import { FileIcon } from './FileIcon';
import { Icon } from './Icon';

type SelectModifiers = {
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
};

export function WorkingCopy({
  status,
  identity,
  selectedKeys,
  subject,
  body,
  amend,
  busy,
  onSelectFile,
  onFileContextMenu,
  onSubject,
  onBody,
  onAmend,
  signOff,
  onSignOff,
  onCommit,
  onToggleStage,
  onStageAll,
  onUnstageAll,
  onDiscard,
  onBranchMenu,
}: {
  status: Status | null;
  identity: Identity;
  selectedKeys: Set<string>;
  subject: string;
  body: string;
  amend: boolean;
  busy: boolean;
  onSelectFile: (file: FileStatus, modifiers: SelectModifiers) => void;
  onFileContextMenu: (file: FileStatus, anchor: { x: number; y: number }) => void;
  onSubject: (value: string) => void;
  onBody: (value: string) => void;
  onAmend: (value: boolean) => void;
  signOff: boolean;
  onSignOff: (value: boolean) => void;
  onCommit: () => void;
  onToggleStage: (file: FileStatus) => void;
  onStageAll: () => void;
  onUnstageAll: () => void;
  onDiscard: (files: FileStatus[]) => void;
  onBranchMenu: (anchor: { x: number; y: number }) => void;
}) {
  const files = status?.files ?? [];
  const staged = files.filter(
    (file) => !file.untracked && file.type !== 'unmerged' && file.index !== '.',
  );
  const unstaged = files.filter(
    (file) => file.untracked || (file.type !== 'unmerged' && file.workdir !== '.'),
  );
  const conflicts = files.filter((file) => file.type === 'unmerged');
  const canCommit = !busy && subject.trim().length > 0 && (staged.length > 0 || amend);

  const sorted = [...files].sort(
    (a, b) => a.path.localeCompare(b.path) || Number(a.untracked) - Number(b.untracked),
  );
  const selectedCount = files.filter((file) => selectedKeys.has(fileKey(file))).length;

  const keyDown = (event: React.KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canCommit) {
      event.preventDefault();
      onCommit();
    }
  };

  return (
    <section className="list-col">
      <div className="list-context">
        <button
          className="context-branch"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onBranchMenu({ x: rect.left, y: rect.bottom });
          }}
          title="Branch actions"
        >
          <Icon name="branch" size={15} />
          <span>{status?.detached ? 'detached HEAD' : status?.branch || '…'}</span>
          <Icon name="chevronDown" size={12} />
        </button>
        <span className="context-sep">›</span>
        <span className="context-upstream">{status?.upstream || 'No Tracking'}</span>
        <span className="spacer" />
        <button
          className="icon-btn"
          title="Branch actions"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onBranchMenu({ x: rect.right - 260, y: rect.bottom });
          }}
        >
          <Icon name="sliders" size={16} />
        </button>
      </div>

      <div className="composer">
        <div className="subject-wrap">
          <input
            className="subject-input"
            placeholder="Commit Subject"
            value={subject}
            spellCheck={false}
            onChange={(event) => onSubject(event.target.value)}
            onKeyDown={keyDown}
          />
          <span className="char-count">{subject.length}</span>
        </div>

        <textarea
          className="body-input"
          placeholder="Commit Description"
          value={body}
          rows={4}
          spellCheck={false}
          onChange={(event) => onBody(event.target.value)}
          onKeyDown={keyDown}
        />

        <div className="composer-toolbar">
          <button
            className="icon-btn"
            title="Clear message"
            disabled={!subject && !body}
            onClick={() => {
              onSubject('');
              onBody('');
            }}
          >
            <Icon name="undo" size={14} />
          </button>
          <span className="spacer" />
          <span className="commit-shortcut">⌘↵ to commit</span>
        </div>

        <div className="commit-ident">
          <div className="commit-toggles">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={amend}
                onChange={(event) => onAmend(event.target.checked)}
              />
              Amend
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={signOff}
                onChange={(event) => onSignOff(event.target.checked)}
              />
              Sign Off
            </label>
          </div>
          <div className="ident-right">
            <div className="ident-text">
              <span>{identity.name || 'Unknown author'}</span>
              <span>{identity.email || 'no user.email set'}</span>
            </div>
            <Avatar name={identity.name || 'You'} size={38} />
          </div>
        </div>

        {conflicts.length > 0 && (
          <div className="inline-warning">
            <Icon name="warning" size={14} />
            {conflicts.length} unresolved conflict{conflicts.length === 1 ? '' : 's'} — resolve and
            stage the files before committing.
          </div>
        )}

        <div className="composer-actions">
          {unstaged.length > 0 ? (
            <button className="btn" disabled={busy} onClick={onStageAll}>
              Stage All
            </button>
          ) : (
            <button className="btn" disabled={busy || staged.length === 0} onClick={onUnstageAll}>
              Unstage All
            </button>
          )}
          <span className="spacer" />
          <button className="btn primary commit-btn" disabled={!canCommit} onClick={onCommit}>
            Commit
          </button>
        </div>
      </div>

      <div className="file-list">
        <div className="file-list-head">
          <span className="col-status">Status</span>
          <span className="col-name">Filename</span>
          <span className="col-extra" />
        </div>
        <div className="file-list-scroll">
          {sorted.map((file) => (
            <FileRow
              key={fileKey(file)}
              file={file}
              selected={selectedKeys.has(fileKey(file))}
              busy={busy}
              onSelect={(modifiers) => onSelectFile(file, modifiers)}
              onContextMenu={(anchor) => onFileContextMenu(file, anchor)}
              onToggleStage={() => onToggleStage(file)}
              onDiscard={() => onDiscard([file])}
            />
          ))}
          {sorted.length === 0 && (
            <div className="list-empty">
              <Icon name="check" size={20} />
              <p>
                {status?.oid === '(initial)'
                  ? 'No commits yet — stage files to make the first one.'
                  : 'No local changes'}
              </p>
            </div>
          )}
        </div>
        <div className="file-list-footer">
          {pluralize(files.length, 'changed file')}
          {selectedCount > 1 && <span>{selectedCount} selected</span>}
          <span className="spacer" />
          {staged.length > 0 && <span>{staged.length} staged</span>}
          {unstaged.length > 0 && <span>{unstaged.length} unstaged</span>}
        </div>
      </div>
    </section>
  );
}

function FileRow({
  file,
  selected,
  busy,
  onSelect,
  onContextMenu,
  onToggleStage,
  onDiscard,
}: {
  file: FileStatus;
  selected: boolean;
  busy: boolean;
  onSelect: (modifiers: SelectModifiers) => void;
  onContextMenu: (anchor: { x: number; y: number }) => void;
  onToggleStage: () => void;
  onDiscard: () => void;
}) {
  const info = statusInfo(file);
  const staged = !file.untracked && file.type !== 'unmerged' && file.index !== '.';
  const partial = staged && file.workdir !== '.';

  return (
    <div
      className={`file-row ${selected ? 'active' : ''}`}
      onClick={(event) => {
        onSelect({
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
        });
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu({ x: event.clientX, y: event.clientY });
      }}
      role="button"
      aria-selected={selected}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect({
            shiftKey: event.shiftKey,
            metaKey: event.metaKey,
            ctrlKey: event.ctrlKey,
          });
        }
      }}
    >
      <button
        className={`file-check ${staged ? 'checked' : ''} ${partial ? 'partial' : ''}`}
        title={staged ? 'Unstage file' : 'Stage file'}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          onToggleStage();
        }}
      >
        {staged && <Icon name="check" size={11} strokeWidth={2.4} />}
      </button>

      <span className={`status-badge ${info.kind}`} title={info.label}>
        {info.letter}
      </span>

      <FileIcon path={file.path} />
      <span className="file-name" title={file.path}>
        {file.path}
      </span>

      <button
        className="icon-btn row-action"
        title={file.untracked ? 'Delete file' : 'Discard changes'}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          onDiscard();
        }}
      >
        <Icon name="undo" size={13} />
      </button>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import type { FileStatus } from '../types';
import { pluralize } from '../util';
import { Icon } from './Icon';

type MenuItemProps = {
  icon: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
  onSelect: () => void;
};

function MenuItem({ icon, label, disabled, danger, title, onSelect }: MenuItemProps) {
  return (
    <button
      className={`branch-context-item ${danger ? 'danger' : ''}`}
      disabled={disabled}
      title={title}
      onClick={() => {
        if (!disabled) onSelect();
      }}
    >
      <Icon name={icon} size={14} />
      <span>{label}</span>
    </button>
  );
}

export function FileContextMenu({
  files,
  anchor,
  busy,
  onClose,
  onStage,
  onUnstage,
  onUntrack,
  onTrash,
  onDiscard,
  onStash,
}: {
  files: FileStatus[];
  anchor: { x: number; y: number };
  busy: boolean;
  onClose: () => void;
  onStage: (files: FileStatus[]) => void;
  onUnstage: (files: FileStatus[]) => void;
  onUntrack: (files: FileStatus[]) => void;
  onTrash: (files: FileStatus[]) => void;
  onDiscard: (files: FileStatus[]) => void;
  onStash: (files: FileStatus[]) => void;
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

  const count = files.length;
  const itemLabel = pluralize(count, 'Item');
  const isStaged = (file: FileStatus) =>
    !file.untracked && file.type !== 'unmerged' && file.index !== '.';
  const isFullyStaged = (file: FileStatus) =>
    isStaged(file) && (file.workdir === '.' || file.type === 'unmerged');
  const canStage = files.some((file) => !isFullyStaged(file));
  const canUnstage = files.some(isStaged);
  const canUntrack = files.some((file) => !file.untracked);
  const width = 260;
  const left = Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8));
  const top = Math.max(52, Math.min(anchor.y, window.innerHeight - 330));
  const maxHeight = Math.max(180, window.innerHeight - top - 8);

  const select = (action: (files: FileStatus[]) => void) => {
    onClose();
    action(files);
  };

  return (
    <div
      className="branch-context-menu file-context-menu"
      style={{ left, top, width, maxHeight }}
      ref={ref}
    >
      <div className="branch-context-head">
        <Icon name="file" size={14} />
        <span className="branch-context-title" title={files.map((file) => file.path).join('\n')}>
          {count === 1 ? files[0].path : `${count} files selected`}
        </span>
      </div>
      <div className="branch-context-sep" />

      <MenuItem
        icon="plus"
        label={`Stage ${itemLabel}`}
        disabled={busy || !canStage}
        onSelect={() => select(onStage)}
      />
      <MenuItem
        icon="minus"
        label={`Unstage ${itemLabel}`}
        disabled={busy || !canUnstage}
        onSelect={() => select(onUnstage)}
      />
      <MenuItem
        icon="x"
        label={`Untrack ${itemLabel}`}
        disabled={busy || !canUntrack}
        title="Remove from version control but keep the files on disk"
        onSelect={() => select(onUntrack)}
      />

      <div className="branch-context-sep" />

      <MenuItem
        icon="undo"
        label="Discard Local Changes…"
        danger
        disabled={busy}
        onSelect={() => select(onDiscard)}
      />
      <MenuItem
        icon="trash"
        label="Move to Trash"
        danger
        disabled={busy}
        onSelect={() => select(onTrash)}
      />
      <MenuItem
        icon="stash"
        label={`Stash ${itemLabel}…`}
        disabled={busy}
        onSelect={() => select(onStash)}
      />
    </div>
  );
}

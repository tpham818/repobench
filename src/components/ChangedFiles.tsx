import { useMemo, useState } from 'react';
import { diffTotals, type DiffFile } from '../diff';
import { DiffBody } from './DiffBody';
import { FileIcon } from './FileIcon';
import { Icon } from './Icon';

const STATUS_META: Record<string, { label: string; letter: string; kind: string }> = {
  added: { label: 'added', letter: 'A', kind: 'added' },
  deleted: { label: 'deleted', letter: 'D', kind: 'deleted' },
  renamed: { label: 'renamed', letter: 'R', kind: 'renamed' },
  modified: { label: 'modified', letter: 'M', kind: 'modified' },
};

export function ChangedFiles({
  files,
  emptyText = 'No changes in this revision.',
}: {
  files: DiffFile[];
  emptyText?: string;
}) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const totals = useMemo(() => diffTotals(files), [files]);

  if (files.length === 0) {
    return <div className="diff-note">{emptyText}</div>;
  }

  const allExpanded = expanded.size === files.length;
  const toggle = (index: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  return (
    <div className="changed-files">
      <div className="changed-files-summary">
        <button
          className="link-btn"
          onClick={() =>
            setExpanded(allExpanded ? new Set() : new Set(files.map((_, index) => index)))
          }
        >
          {allExpanded ? 'Collapse All' : 'Expand All'}
        </button>
        <span className="muted">
          Showing {totals.files} changed file{totals.files === 1 ? '' : 's'} with{' '}
          {totals.additions} addition{totals.additions === 1 ? '' : 's'} and {totals.deletions}{' '}
          deletion{totals.deletions === 1 ? '' : 's'}
        </span>
      </div>

      {files.map((file, index) => {
        const meta = STATUS_META[file.status] || STATUS_META.modified;
        const isOpen = expanded.has(index);
        return (
          <div className="changed-file" key={`${file.path}:${index}`}>
            <button className="changed-file-row" onClick={() => toggle(index)}>
              <Icon
                name="chevronRight"
                size={13}
                className={`disclosure ${isOpen ? 'open' : ''}`}
              />
              <span className={`change-kind ${meta.kind}`}>{meta.label}</span>
              <span className={`status-badge ${meta.kind}`}>{meta.letter}</span>
              <FileIcon path={file.path} />
              <span className="changed-file-path" title={file.path}>
                {file.path}
              </span>
              <span className="changed-file-stats">
                <span className="add">+{file.additions}</span>
                <span className="del">−{file.deletions}</span>
              </span>
            </button>
            {isOpen && <DiffBody file={file} fileIndex={index} />}
          </div>
        );
      })}
    </div>
  );
}

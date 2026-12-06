import { useEffect, useMemo, useState } from 'react';
import { diffTotals, extractHunkPatch, parseDiff, type DiffFile } from '../diff';
import type { DiffPart, HunkMode } from '../types';
import { DiffBody } from './DiffBody';
import { FileIcon } from './FileIcon';
import { Icon } from './Icon';
import { Segmented } from './Segmented';

export function WorkingDiff({
  parts,
  filePath,
  untracked,
  loading,
  busy,
  onHunkAction,
}: {
  parts: DiffPart[];
  filePath: string | null;
  untracked: boolean;
  loading: boolean;
  busy: boolean;
  onHunkAction: (patch: string, mode: HunkMode) => void;
}) {
  const available = parts.map((part) => part.label);
  const preferred = available.includes('Staged') ? 'Staged' : available[0] || 'Unstaged';
  const [tab, setTab] = useState(preferred);

  useEffect(() => {
    if (!available.includes(tab)) setTab(preferred);
  }, [filePath, available.join('|')]);

  const activePart = parts.find((part) => part.label === tab) || parts[0];
  const files = useMemo(
    () => (activePart ? parseDiff(activePart.diff) : []),
    [activePart?.diff],
  );
  const totals = useMemo(() => diffTotals(files), [files]);

  if (!filePath) {
    return (
      <div className="detail-empty">
        <div className="detail-empty-icon">
          <Icon name="file" size={28} />
        </div>
        <h3>No file selected</h3>
        <p>Select a changed file to inspect its diff.</p>
      </div>
    );
  }

  const labelOptions = untracked
    ? []
    : [
        { value: 'Staged', label: 'Staged', disabled: !available.includes('Staged') },
        { value: 'Unstaged', label: 'Unstaged', disabled: !available.includes('Unstaged') },
      ];

  const hunkAction = (
    fileIndex: number,
    hunkIndex: number,
    file: DiffFile,
    mode: HunkMode,
  ) => {
    if (!activePart || file.status !== 'modified') return;
    const patch = extractHunkPatch(activePart.diff, fileIndex, hunkIndex);
    if (!patch) return;
    if (mode === 'discard' && !window.confirm('Discard this chunk? This cannot be undone.')) return;
    onHunkAction(patch, mode);
  };

  return (
    <section className="detail-col">
      <div className="pane-head">
        <FileIcon path={filePath} size={16} />
        <span className="pane-title" title={filePath}>
          {filePath}
        </span>
        <span className="spacer" />
        {untracked ? (
          <span className="segmented-single">New file</span>
        ) : (
          <Segmented options={labelOptions} value={tab} onChange={setTab} />
        )}
      </div>

      {loading ? (
        <div className="pane-loading">
          <span className="spinner" />
        </div>
      ) : files.length === 0 ? (
        <div className="diff-note">
          {untracked
            ? 'Untracked file — stage it to see its contents in Git.'
            : 'No textual diff for this file.'}
        </div>
      ) : (
        <>
          <div className="diff-summary">
            {totals.hunks} chunk{totals.hunks === 1 ? '' : 's'},{' '}
            <span className="add">{totals.additions} insertion{totals.additions === 1 ? '' : 's'}</span>
            ,{' '}
            <span className="del">{totals.deletions} deletion{totals.deletions === 1 ? '' : 's'}</span>
          </div>
          <div className="pane-body">
            {files.map((file, fileIndex) => (
              <DiffBody
                key={`${file.path}:${fileIndex}`}
                file={file}
                fileIndex={fileIndex}
                renderHunkActions={
                  file.status === 'modified' && !untracked
                    ? (fi, hi, f) => (
                        <span className="hunk-actions">
                          {activePart?.label === 'Staged' && (
                            <button
                              className="hunk-btn"
                              disabled={busy}
                              onClick={() => hunkAction(fi, hi, f, 'unstage')}
                            >
                              Unstage Chunk
                            </button>
                          )}
                          {activePart?.label === 'Unstaged' && (
                            <>
                              <button
                                className="hunk-btn"
                                disabled={busy}
                                onClick={() => hunkAction(fi, hi, f, 'stage')}
                              >
                                Stage Chunk
                              </button>
                              <button
                                className="hunk-btn"
                                disabled={busy}
                                onClick={() => hunkAction(fi, hi, f, 'discard')}
                              >
                                Discard Chunk
                              </button>
                            </>
                          )}
                        </span>
                      )
                    : undefined
                }
              />
            ))}
          </div>
          <div className="pane-footer">
            <span>
              {totals.files} file{totals.files === 1 ? '' : 's'} · {totals.hunks} chunk
              {totals.hunks === 1 ? '' : 's'}
            </span>
            <span className="spacer" />
            <span className="muted">Context: 3 lines</span>
          </div>
        </>
      )}
    </section>
  );
}

import { useMemo } from 'react';
import { diffTotals, parseDiff } from '../diff';
import type { Stash } from '../types';
import { friendlyDate, longDate } from '../util';
import { ChangedFiles } from './ChangedFiles';
import { Icon } from './Icon';

function parseStash(stash: Stash): { branch: string; message: string } {
  const match = stash.message.match(/^(?:WIP on|On) ([^:]+):\s*(.*)$/);
  if (!match) return { branch: '', message: stash.message };
  return { branch: match[1].trim(), message: match[2].trim() || stash.message };
}

export function StashesView({
  stashes,
  selected,
  diff,
  diffLoading,
  busy,
  canStash,
  onSelect,
  onSave,
  onApply,
  onDrop,
}: {
  stashes: Stash[];
  selected: string | null;
  diff: string;
  diffLoading: boolean;
  busy: boolean;
  canStash: boolean;
  onSelect: (ref: string) => void;
  onSave: () => void;
  onApply: (stash: Stash) => void;
  onDrop: (stash: Stash) => void;
}) {
  const selectedStash = stashes.find((stash) => stash.ref === selected) || null;
  const files = useMemo(() => parseDiff(diff), [diff]);
  const totals = useMemo(() => diffTotals(files), [files]);
  const parsed = selectedStash ? parseStash(selectedStash) : null;

  return (
    <div className="stashes-view">
      <section className="list-col">
        <div className="list-context">
          <Icon name="archive" size={15} className="context-icon" />
          <span className="context-title">Stashes</span>
          <span className="muted small">{stashes.length}</span>
          <span className="spacer" />
          <button
            className="btn sm"
            disabled={busy || !canStash}
            title={canStash ? 'Save current changes to a stash' : 'No working changes to stash'}
            onClick={onSave}
          >
            Save Stash…
          </button>
          <button
            className="btn sm primary"
            disabled={busy || !selectedStash}
            title={selectedStash ? 'Apply the selected stash to the working copy' : 'Select a stash to apply'}
            onClick={() => selectedStash && onApply(selectedStash)}
          >
            Apply Stash
          </button>
        </div>

        {stashes.length === 0 ? (
          <div className="list-empty">
            <Icon name="archive" size={20} />
            <p>No stashes saved</p>
          </div>
        ) : (
          <div className="stash-scroll">
            {stashes.map((stash) => {
              const info = parseStash(stash);
              return (
                <div className="stash-item-wrap" key={stash.ref}>
                  <button
                    className={`stash-item ${stash.ref === selected ? 'selected' : ''}`}
                    onClick={() => onSelect(stash.ref)}
                  >
                    <div className="stash-line1">
                      <span className="stash-based">Based on</span>
                      {info.branch && <span className="ref-pill local">{info.branch}</span>}
                      <span className="spacer" />
                      <span className="stash-date">{friendlyDate(stash.date)}</span>
                    </div>
                    <div className="stash-message" title={stash.message}>
                      {info.message}
                    </div>
                  </button>
                  <button
                    className="icon-btn danger stash-delete"
                    title="Delete stash"
                    disabled={busy}
                    onClick={() => onDrop(stash)}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="file-list-footer">
          {stashes.length} stash{stashes.length === 1 ? '' : 'es'}
        </div>
      </section>

      <section className="detail-col">
        {!selectedStash || !parsed ? (
          <div className="detail-empty">
            <div className="detail-empty-icon">
              <Icon name="archive" size={26} />
            </div>
            <h3>No stash selected</h3>
            <p>Select a stash to inspect and restore its changes.</p>
          </div>
        ) : (
          <>
            <div className="detail-scroll">
              <div className="meta-layout">
                <div className="meta-grid">
                  <MetaRow label="Stash" value={selectedStash.ref} mono />
                  <MetaRow label="Commit Hash" value={selectedStash.hash} mono />
                  <MetaRow label="Based on" value={parsed.branch || 'Unknown branch'} />
                  <MetaRow label="Date" value={longDate(selectedStash.date)} />
                  <MetaRow label="Message" value={parsed.message} />
                </div>
              </div>

              <div className="commit-message">
                <p className="commit-subject-line">{parsed.message}</p>
              </div>

              {diffLoading ? (
                <div className="pane-loading">
                  <span className="spinner" />
                </div>
              ) : (
                <ChangedFiles files={files} emptyText="This stash has no textual changes." />
              )}
            </div>

            <div className="pane-footer">
              <span>
                {totals.files} changed file{totals.files === 1 ? '' : 's'}
              </span>
              <span className="spacer" />
              <span className="add">+{totals.additions}</span>
              <span className="del">−{totals.deletions}</span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function MetaRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="meta-row">
      <span className="meta-label">{label}</span>
      <span className={`meta-value ${mono ? 'mono' : ''}`}>{value}</span>
    </div>
  );
}

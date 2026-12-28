import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { diffTotals, parseDiff } from '../diff';
import { buildGraph, laneColor, type GraphEdge } from '../graph';
import type { Commit, Notify } from '../types';
import { longDate, monthLabel, shortDate } from '../util';
import { Avatar } from './Avatar';
import { ChangedFiles } from './ChangedFiles';
import { Icon } from './Icon';

const ROW_H = 68;
const GROUP_H = 36;
const LANE_W = 10;
const GRAPH_PAD = 8;
// Height of the bend where a line changes lanes. Must stay under half a row.
const BEND_H = 24;

const laneX = (lane: number) => GRAPH_PAD + lane * LANE_W;

/** Runs straight down the edge's lane, bending only right next to a commit. */
function edgePath(edge: GraphEdge, y1: number, y2: number): string {
  const x1 = laneX(edge.fromLane);
  const x = laneX(edge.lane);
  const x2 = laneX(edge.toLane);
  if (y2 <= y1) return `M ${x1} ${y1} L ${x2} ${y2}`;
  let d = `M ${x1} ${y1}`;
  if (x !== x1) d += ` C ${x1} ${y1 + BEND_H}, ${x} ${y1}, ${x} ${y1 + BEND_H}`;
  if (x !== x2) d += ` L ${x} ${y2 - BEND_H} C ${x} ${y2}, ${x2} ${y2 - BEND_H}, ${x2} ${y2}`;
  else d += ` L ${x2} ${y2}`;
  return d;
}

const REF_RANK: Record<string, number> = {
  head: 0,
  current: 1,
  remote: 2,
  local: 3,
  tag: 4,
};

type ContextMenuState = { x: number; y: number; hash: string };
type SquashRequest = {
  oldest: Commit;
  newest: Commit;
  count: number;
};
type MessageRequest = {
  commit: Commit;
  isHead: boolean;
};
type ResetRequest = {
  commit: Commit;
};

const RESET_MODES = ['soft', 'mixed', 'hard'] as const;
type ResetMode = (typeof RESET_MODES)[number];

type RefPill = { label: string; kind: string };

function splitRefs(refs: string[]): RefPill[] {
  const pills: RefPill[] = [];
  for (const ref of refs) {
    if (ref.startsWith('HEAD -> ')) {
      pills.push({ label: 'HEAD', kind: 'head' });
      const name = ref.slice('HEAD -> '.length);
      if (name) pills.push({ label: name, kind: 'current' });
    } else if (ref === 'HEAD') {
      pills.push({ label: 'HEAD', kind: 'head' });
    } else if (ref.startsWith('tag: ')) {
      pills.push({ label: ref.slice(5), kind: 'tag' });
    } else if (ref.includes('/')) {
      pills.push({ label: ref, kind: 'remote' });
    } else {
      pills.push({ label: ref, kind: 'local' });
    }
  }
  return pills;
}

function groupByMonth(commits: Commit[]): { label: string; commits: Commit[] }[] {
  const groups: { label: string; commits: Commit[] }[] = [];
  for (const commit of commits) {
    const label = monthLabel(commit.authorDate || commit.date) || 'Unknown date';
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.commits.push(commit);
    else groups.push({ label, commits: [commit] });
  }
  return groups;
}

export function HistoryView({
  commits,
  context,
  branchLabel,
  upstreamLabel,
  selectedCommit,
  diff,
  diffLoading,
  busy,
  dirty,
  canRewrite,
  notify,
  onSelect,
  onSquash,
  onEditMessage,
  onReset,
  onRevert,
  onUndoCommit,
  onBranchMenu,
}: {
  commits: Commit[];
  context: 'history' | 'branch';
  branchLabel: string;
  upstreamLabel: string;
  selectedCommit: string | null;
  diff: string;
  diffLoading: boolean;
  busy: boolean;
  dirty: boolean;
  canRewrite: boolean;
  notify: Notify;
  onSelect: (hash: string) => void;
  onSquash: (oldest: string, newest: string, message: string) => void;
  onEditMessage: (hash: string, message: string) => void;
  onReset: (hash: string, mode: ResetMode) => void;
  onRevert: (hashes: string[], autoCommit: boolean) => void;
  onUndoCommit: () => void;
  onBranchMenu: (anchor: { x: number; y: number }) => void;
}) {
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [squashRequest, setSquashRequest] = useState<SquashRequest | null>(null);
  const [squashMessage, setSquashMessage] = useState('');
  const [messageRequest, setMessageRequest] = useState<MessageRequest | null>(null);
  const [messageSubject, setMessageSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [resetRequest, setResetRequest] = useState<ResetRequest | null>(null);
  const [resetMode, setResetMode] = useState<ResetMode>('mixed');
  const [revertRequest, setRevertRequest] = useState<{
    hashes: string[];
    count: number;
  } | null>(null);
  const [revertAutoCommit, setRevertAutoCommit] = useState(true);

  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const normalized = query.trim().toLowerCase();
  const searching = normalized.length > 0;

  const visible = useMemo(() => {
    if (!searching) return commits;
    return commits.filter((commit) => {
      return (
        commit.subject.toLowerCase().includes(normalized) ||
        commit.body.toLowerCase().includes(normalized) ||
        commit.author.toLowerCase().includes(normalized) ||
        commit.email.toLowerCase().includes(normalized) ||
        commit.hash.toLowerCase().includes(normalized) ||
        commit.short.toLowerCase().includes(normalized) ||
        commit.refs.some((ref) => ref.toLowerCase().includes(normalized))
      );
    });
  }, [commits, normalized, searching]);

  const groups = useMemo(() => groupByMonth(visible), [visible]);
  const graph = useMemo(() => buildGraph(visible), [visible]);
  const showGraph = !searching;
  const graphWidth = GRAPH_PAD * 2 + Math.max(0, ...graph.rowLanes) * LANE_W;

  // Text starts right after the lanes in use at that row, not the widest row.
  const rowIndent = (row: number) =>
    showGraph ? GRAPH_PAD + (graph.rowLanes[row] ?? 1) * LANE_W + 10 : 24;

  const layout = useMemo(() => {
    const items: (
      | { type: 'group'; label: string; y: number; row: number }
      | { type: 'commit'; commit: Commit; y: number; row: number }
    )[] = [];
    const yOf = new Map<string, number>();
    let y = 0;
    let row = 0;
    for (const group of groups) {
      items.push({ type: 'group', label: group.label, y, row });
      y += GROUP_H;
      for (const commit of group.commits) {
        yOf.set(commit.hash, y);
        items.push({ type: 'commit', commit, y, row });
        y += ROW_H;
        row += 1;
      }
    }
    return { items, yOf, height: y };
  }, [groups]);

  const selectedCommits = useMemo(
    () => commits.filter((commit) => selection.has(commit.hash)),
    [commits, selection],
  );
  const selectedOnHead = selectedCommits.every((commit) => commit.onHeadBranch !== false);
  // In All Branches/History, commits from other branches can sit between
  // consecutive commits on the current branch. A range is contiguous if the
  // selected commits are consecutive in the current branch's own history.
  const rangeSource = selectedOnHead
    ? commits.filter((commit) => commit.onHeadBranch !== false)
    : commits;
  const selectedIndices = selectedCommits
    .map((commit) => rangeSource.findIndex((item) => item.hash === commit.hash))
    .filter((index) => index >= 0);
  const contiguous =
    selectedIndices.length === selectedCommits.length &&
    selectedIndices.length > 1 &&
    selectedIndices.every((value, index, array) => index === 0 || value === array[index - 1] + 1);
  const selectedCount = selectedCommits.length;
  const rangeOldest = selectedCommits[selectedCommits.length - 1] || null;
  const rangeNewest = selectedCommits[0] || null;

  const primaryIndex = selectedCommit
    ? commits.findIndex((commit) => commit.hash === selectedCommit)
    : -1;
  const selected = primaryIndex >= 0 ? commits[primaryIndex] : null;
  const files = useMemo(() => parseDiff(diff), [diff]);
  const totals = useMemo(() => diffTotals(files), [files]);
  const refs = selected ? splitRefs(selected.refs) : [];

  // History can include remote branches and tags, so the first row is not
  // necessarily HEAD. Resolve the real HEAD from its decoration instead.
  const headHash = useMemo(() => {
    const head = commits.find((commit) =>
      commit.refs.some((ref) => ref === 'HEAD' || ref.startsWith('HEAD -> ')),
    );
    return head?.hash ?? commits[0]?.hash ?? null;
  }, [commits]);

  const canRangeSquash =
    canRewrite && !busy && selectedCount > 1 && contiguous && selectedOnHead;
  const canRevert = canRewrite && !dirty && !busy;

  // Reset the selection when switching branch/history context.
  useEffect(() => {
    setQuery('');
    setSelection(new Set(selectedCommit ? [selectedCommit] : []));
    setAnchor(selectedCommit);
    setMenu(null);
    setSquashRequest(null);
    setMessageRequest(null);
    setResetRequest(null);
    setRevertRequest(null);
  }, [context, branchLabel]);

  // Keep a selection in sync when RepoShell auto-selects a commit.
  useEffect(() => {
    if (!selectedCommit) return;
    setSelection((prev) => (prev.has(selectedCommit) ? prev : new Set([selectedCommit])));
    setAnchor(selectedCommit);
  }, [selectedCommit]);

  // Drop hashes that no longer exist after a rewrite.
  useEffect(() => {
    setSelection((prev) => {
      const next = new Set([...prev].filter((hash) => commits.some((commit) => commit.hash === hash)));
      return next.size === prev.size ? prev : next;
    });
  }, [commits]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Keep the detail pane in sync with the filtered list.
  useEffect(() => {
    if (!searching || visible.length === 0) return;
    if (!selectedCommit || !visible.some((commit) => commit.hash === selectedCommit)) {
      const next = visible[0];
      onSelect(next.hash);
      setSelection(new Set([next.hash]));
      setAnchor(next.hash);
    }
  }, [searching, visible, selectedCommit, onSelect]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('ok', label);
    } catch {
      notify('err', 'Could not copy to the clipboard.');
    }
  };

  const handleRowClick = (commit: Commit, event: ReactMouseEvent<HTMLDivElement>) => {
    const index = visible.findIndex((item) => item.hash === commit.hash);
    const anchorIndex = anchor ? visible.findIndex((item) => item.hash === anchor) : -1;

    if (event.shiftKey && anchorIndex !== -1 && index !== -1) {
      const start = Math.min(anchorIndex, index);
      const end = Math.max(anchorIndex, index);
      const next = new Set<string>();
      for (let i = start; i <= end; i++) next.add(visible[i].hash);
      setSelection(next);
      onSelect(commit.hash);
      return;
    }

    if (event.metaKey || event.ctrlKey) {
      const next = new Set(selection);
      if (next.has(commit.hash)) next.delete(commit.hash);
      else next.add(commit.hash);
      if (next.size === 0) next.add(commit.hash);
      setSelection(next);
      setAnchor(commit.hash);
      if (next.has(commit.hash)) {
        onSelect(commit.hash);
      } else if (selectedCommit === commit.hash) {
        const fallback = commits.find((item) => next.has(item.hash));
        if (fallback) onSelect(fallback.hash);
      }
      return;
    }

    setSelection(new Set([commit.hash]));
    setAnchor(commit.hash);
    onSelect(commit.hash);
  };

  const handleRowContext = (commit: Commit, event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!selection.has(commit.hash)) {
      setSelection(new Set([commit.hash]));
      setAnchor(commit.hash);
      onSelect(commit.hash);
    }
    setMenu({ x: event.clientX, y: event.clientY, hash: commit.hash });
  };

  const openSquash = (oldest: Commit, newest: Commit, suggestion?: string) => {
    const oldestIndex = commits.findIndex((commit) => commit.hash === oldest.hash);
    const newestIndex = commits.findIndex((commit) => commit.hash === newest.hash);
    if (oldestIndex < 0 || newestIndex < 0 || oldestIndex <= newestIndex) return;
    setSquashRequest({
      oldest,
      newest,
      count: oldestIndex - newestIndex + 1,
    });
    setSquashMessage(suggestion || oldest.subject);
    setMenu(null);
  };

  const openRangeSquash = () => {
    if (!rangeOldest || !rangeNewest) return;
    openSquash(rangeOldest, rangeNewest, rangeOldest.subject);
  };

  const confirmSquash = () => {
    if (!squashRequest || !squashMessage.trim()) return;
    onSquash(squashRequest.oldest.hash, squashRequest.newest.hash, squashMessage);
    setSquashRequest(null);
  };

  const openMessageEditor = (commit: Commit) => {
    setMessageSubject(commit.subject);
    setMessageBody(commit.body || '');
    setMessageRequest({ commit, isHead: commit.hash === headHash });
    setMenu(null);
  };

  const confirmMessageEdit = () => {
    if (!messageRequest || !messageSubject.trim()) return;
    const body = messageBody.trim();
    onEditMessage(
      messageRequest.commit.hash,
      body ? `${messageSubject.trim()}\n\n${body}` : messageSubject.trim(),
    );
    setMessageRequest(null);
  };

  const openReset = (commit: Commit) => {
    setResetMode('mixed');
    setResetRequest({ commit });
    setMenu(null);
  };

  const confirmReset = () => {
    if (!resetRequest) return;
    onReset(resetRequest.commit.hash, resetMode);
    setResetRequest(null);
  };

  const openRevert = (hashes: string[]) => {
    setRevertAutoCommit(true);
    setRevertRequest({ hashes, count: hashes.length });
    setMenu(null);
  };

  const confirmRevert = () => {
    if (!revertRequest) return;
    onRevert(revertRequest.hashes, revertAutoCommit);
    setRevertRequest(null);
  };

  const copyHashes = (hashes: string[]) =>
    copyText(hashes.join('\n'), `Copied ${hashes.length} commit hash${hashes.length === 1 ? '' : 'es'}.`);

  const copyInfo = (items: Commit[]) =>
    copyText(
      items
        .map((commit) =>
          [
            `${commit.short} ${commit.subject}`,
            `${commit.author} <${commit.email}>`,
            longDate(commit.authorDate || commit.date),
            commit.hash,
          ].join('\n'),
        )
        .join('\n\n'),
      'Copied commit info.',
    );

  const menuCommit = menu ? commits.find((commit) => commit.hash === menu.hash) || null : null;
  const menuIsMulti = menu ? selection.has(menu.hash) && selection.size > 1 : false;
  const menuSelection = menuIsMulti ? selectedCommits : menuCommit ? [menuCommit] : [];

  const menuLeft = menu ? Math.max(10, Math.min(menu.x, window.innerWidth - 270)) : 0;
  const menuTop = menu ? Math.max(60, Math.min(menu.y, window.innerHeight - 360)) : 0;

  return (
    <div className="history-view">
      <section className="list-col">
        <div className="list-context">
          <button
            className="context-branch"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              onBranchMenu({ x: rect.left, y: rect.bottom });
            }}
          >
            <Icon name="branch" size={15} />
            <span>{branchLabel}</span>
            {context === 'history' && <Icon name="chevronDown" size={12} />}
          </button>
          {context === 'history' && (
            <>
              <span className="context-sep">›</span>
              <span className="context-upstream">{upstreamLabel || 'No Tracking'}</span>
            </>
          )}
          <span className="spacer" />

          <div className="commit-search">
            <Icon name="search" size={13} />
            <input
              ref={searchRef}
              className="commit-search-input"
              placeholder="Search commits"
              value={query}
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button className="icon-btn" title="Clear search" onClick={() => setQuery('')}>
                <Icon name="x" size={12} />
              </button>
            )}
          </div>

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

        {commits.length === 0 ? (
          <div className="list-empty">
            <Icon name="commit" size={20} />
            <p>No commits yet</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="list-empty">
            <Icon name="search" size={20} />
            <p>No commits match “{query.trim()}”</p>
          </div>
        ) : (
          <div className="commit-scroll">
            <div className="commit-canvas" style={{ height: layout.height }}>
              {showGraph && (
                <svg
                  className="commit-graph"
                  width={graphWidth}
                  height={layout.height}
                  aria-hidden="true"
                >
                  {graph.edges.map((edge, index) => {
                    const from = visible[edge.fromRow];
                    const to = visible[edge.toRow];
                    if (!from || !to) return null;
                    const y1 = (layout.yOf.get(from.hash) ?? 0) + ROW_H / 2;
                    const y2 = (layout.yOf.get(to.hash) ?? 0) + ROW_H / 2;
                    return (
                      <path
                        key={`${index}:${from.hash}:${to.hash}`}
                        d={edgePath(edge, y1, y2)}
                        fill="none"
                        stroke={laneColor(edge.lane)}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    );
                  })}
                  {visible.map((commit) => {
                    const y = (layout.yOf.get(commit.hash) ?? 0) + ROW_H / 2;
                    const lane = graph.laneOf.get(commit.hash) ?? 0;
                    return (
                      <circle
                        key={commit.hash}
                        cx={laneX(lane)}
                        cy={y}
                        r={3.5}
                        fill="var(--bg)"
                        stroke={laneColor(lane)}
                        strokeWidth={2}
                      />
                    );
                  })}
                </svg>
              )}

              {layout.items.map((item) =>
                item.type === 'group' ? (
                  <div
                    className="commit-group"
                    key={`group:${item.label}`}
                    style={{ height: GROUP_H, paddingLeft: rowIndent(item.row) }}
                  >
                    {item.label}
                  </div>
                ) : (
                  <CommitRow
                    key={item.commit.hash}
                    commit={item.commit}
                    selected={selection.has(item.commit.hash)}
                    multi={selectedCount > 1 && selection.has(item.commit.hash)}
                    primary={item.commit.hash === selectedCommit}
                    head={item.commit.hash === headHash}
                    style={{ height: ROW_H, paddingLeft: rowIndent(item.row) }}
                    onClick={(event) => handleRowClick(item.commit, event)}
                    onContextMenu={(event) => handleRowContext(item.commit, event)}
                  />
                ),
              )}
            </div>
          </div>
        )}

        <div className="file-list-footer">
          {visible.length} commit{visible.length === 1 ? '' : 's'}
          {searching && commits.length !== visible.length && (
            <span className="muted">of {commits.length}</span>
          )}
          <span className="spacer" />
          {context === 'history' && upstreamLabel && <span>{upstreamLabel}</span>}
        </div>
      </section>

      <section className="detail-col">
        {selectedCount > 1 ? (
          <>
            <div className="detail-empty multi-summary">
              <div className="detail-empty-icon">
                <Icon name="commit" size={26} />
              </div>
              <h3>{selectedCount} commits selected</h3>
              {rangeOldest && rangeNewest && (
                <p className="muted">
                  {rangeNewest.short} … {rangeOldest.short}
                  {contiguous ? ` · ${rangeNewest.subject}` : ' · non-contiguous selection'}
                </p>
              )}
              <p className="muted small">
                Right-click the selection to squash or revert.
              </p>
              {!contiguous && (
                <p className="warn">Select a contiguous range to squash.</p>
              )}
              {dirty && (
                <p className="muted small">
                  Squashing keeps local changes; commit or stash them before reverting.
                </p>
              )}
            </div>
          </>
        ) : !selected ? (
          <div className="detail-empty">
            <div className="detail-empty-icon">
              <Icon name="commit" size={26} />
            </div>
            <h3>No commit selected</h3>
            <p>Select a commit to see its details and changes.</p>
          </div>
        ) : (
          <>
            <div className="detail-scroll">
              <div className="meta-layout">
                <div className="meta-grid">
                  <MetaRow label="Author" value={`${selected.author} <${selected.email}>`} />
                  <MetaRow label="Author Date" value={longDate(selected.authorDate)} />
                  <MetaRow
                    label="Committer"
                    value={`${selected.committer || selected.author} <${selected.committerEmail || selected.email}>`}
                  />
                  <MetaRow
                    label="Committer Date"
                    value={longDate(selected.committerDate || selected.date)}
                  />
                  <MetaRow label="Commit Hash" value={selected.hash} mono />
                  {selected.parents.map((parent, index) => (
                    <MetaRow
                      key={parent}
                      label={selected.parents.length > 1 ? `Parent Hash ${index + 1}` : 'Parent Hash'}
                      value={parent}
                      mono
                    />
                  ))}
                  <MetaRow label="Tree Hash" value={selected.tree} mono />
                  {refs.length > 0 && (
                    <MetaRow
                      label="Refs"
                      value={
                        <span className="ref-list">
                          {refs.map((ref) => (
                            <span className={`ref-pill ${ref.kind}`} key={`${ref.kind}:${ref.label}`}>
                              {ref.label}
                            </span>
                          ))}
                        </span>
                      }
                    />
                  )}
                </div>
                <Avatar name={selected.author} size={72} className="big-avatar" />
              </div>

              <div className="commit-message">
                <p className="commit-subject-line">{selected.subject}</p>
                {selected.body && <p className="commit-body-text">{selected.body}</p>}
              </div>

              {diffLoading ? (
                <div className="pane-loading">
                  <span className="spinner" />
                </div>
              ) : (
                <ChangedFiles files={files} emptyText="This commit has no textual changes." />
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

      {menu && menuCommit && (
        <div
          className="commit-menu"
          ref={menuRef}
          style={{ left: menuLeft, top: menuTop }}
        >
          <button
            className="commit-menu-item"
            onClick={() => {
              copyHashes(menuSelection.map((commit) => commit.hash));
              setMenu(null);
            }}
          >
            {menuIsMulti
              ? `Copy ${menuSelection.length} Commit Hashes`
              : 'Copy Commit Hash'}
          </button>
          <button
            className="commit-menu-item"
            onClick={() => {
              copyInfo(menuSelection);
              setMenu(null);
            }}
          >
            Copy Commit Info
          </button>
          <div className="commit-menu-sep" />

          {menuIsMulti ? (
            <>
              <button
                className="commit-menu-item"
                disabled={!canRangeSquash}
                onClick={openRangeSquash}
              >
                Squash {selectedCount} Revisions…
              </button>
              <button
                className="commit-menu-item"
                disabled={!canRevert}
                onClick={() => openRevert(selectedCommits.map((commit) => commit.hash))}
              >
                Revert {selectedCount} Revisions…
              </button>
            </>
          ) : (
            canRewrite && (
              <>
                <button className="commit-menu-item" onClick={() => openReset(menuCommit)}>
                  Reset HEAD to “{menuCommit.short}”…
                </button>
                <button
                  className="commit-menu-item"
                  disabled={!canRevert}
                  onClick={() => openRevert([menuCommit.hash])}
                >
                  Revert “{menuCommit.short}”…
                </button>
                {menuCommit.onHeadBranch !== false && (
                  <>
                    <div className="commit-menu-sep" />
                    <button
                      className="commit-menu-item"
                      onClick={() => openMessageEditor(menuCommit)}
                    >
                      {menuCommit.hash === headHash
                        ? 'Amend Message…'
                        : 'Edit Commit Message…'}
                    </button>
                    {menuCommit.hash === headHash && (
                      <button
                        className="commit-menu-item"
                        disabled={busy}
                        onClick={() => {
                          onUndoCommit();
                          setMenu(null);
                        }}
                      >
                        Undo Commit…
                      </button>
                    )}
                  </>
                )}
              </>
            )
          )}
        </div>
      )}

      {squashRequest && (
        <div
          className="modal-backdrop"
          onClick={() => setSquashRequest(null)}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Squash {squashRequest.count} commits</div>
            <p className="modal-copy">
              Combine {squashRequest.count} commits into one with this message:
            </p>
            <textarea
              className="text-input"
              rows={4}
              value={squashMessage}
              onChange={(event) => setSquashMessage(event.target.value)}
            />
            <div className="modal-actions">
              <button className="btn" onClick={() => setSquashRequest(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || !squashMessage.trim()}
                onClick={confirmSquash}
              >
                Squash
              </button>
            </div>
          </div>
        </div>
      )}

      {messageRequest && (
        <div
          className="modal-backdrop"
          onClick={() => setMessageRequest(null)}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">
              {messageRequest.isHead ? 'Amend Commit Message' : 'Edit Commit Message'}
            </div>
            <p className="modal-copy">
              {messageRequest.isHead
                ? 'Update the current HEAD commit message. Staged changes stay out of this amend.'
                : `Rewrite the message of ${messageRequest.commit.short}. Later commits will be replayed.`}
            </p>
            <input
              className="text-input"
              placeholder="Subject"
              value={messageSubject}
              spellCheck={false}
              onChange={(event) => setMessageSubject(event.target.value)}
            />
            <textarea
              className="text-input"
              rows={4}
              placeholder="Description"
              value={messageBody}
              spellCheck={false}
              onChange={(event) => setMessageBody(event.target.value)}
            />
            {!messageRequest.isHead && dirty && (
              <p className="warn small">Commit or stash changes first.</p>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setMessageRequest(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={
                  busy || !messageSubject.trim() || (!messageRequest.isHead && dirty)
                }
                onClick={confirmMessageEdit}
              >
                {messageRequest.isHead ? 'Save Message' : 'Rewrite Message'}
              </button>
            </div>
          </div>
        </div>
      )}

      {resetRequest && (
        <div
          className="modal-backdrop"
          onClick={() => setResetRequest(null)}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">Reset HEAD to {resetRequest.commit.short}</div>
            <p className="modal-copy">
              This moves the current branch to this commit. Choose what happens to the changes:
            </p>
            <div className="reset-options">
              {RESET_MODES.map((mode) => (
                <label
                  className={`reset-option ${resetMode === mode ? 'active' : ''}`}
                  key={mode}
                >
                  <input
                    type="radio"
                    name="reset-mode"
                    checked={resetMode === mode}
                    onChange={() => setResetMode(mode)}
                  />
                  <span className="reset-option-text">
                    <span className="reset-option-label">
                      {mode[0].toUpperCase() + mode.slice(1)}
                    </span>
                    <span className="reset-option-desc">
                      {mode === 'soft' && 'Keep all changes staged.'}
                      {mode === 'mixed' && 'Keep changes in the working tree.'}
                      {mode === 'hard' && 'Discard all local changes.'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {resetMode === 'hard' && (
              <p className="warn small">Hard reset permanently discards local changes.</p>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setResetRequest(null)}>
                Cancel
              </button>
              <button
                className={`btn ${resetMode === 'hard' ? 'danger' : 'primary'}`}
                disabled={busy}
                onClick={confirmReset}
              >
                Reset ({resetMode})
              </button>
            </div>
          </div>
        </div>
      )}

      {revertRequest && (
        <div
          className="modal-backdrop"
          onClick={() => setRevertRequest(null)}
          role="presentation"
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">
              Revert {revertRequest.count} commit{revertRequest.count === 1 ? '' : 's'}
            </div>
            <p className="modal-copy">
              This undoes the selected changes. You can either create the revert commit right away
              or leave the changes in the working copy for review.
            </p>
            <div className="modal-options">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={revertAutoCommit}
                  onChange={(event) => setRevertAutoCommit(event.target.checked)}
                />
                Automatically commit reverted changes
              </label>
            </div>
            <p className="muted small">
              Without this option, the changes are applied to the working copy and left
              uncommitted.
            </p>
            {dirty && <p className="warn small">Commit or stash changes first.</p>}
            <div className="modal-actions">
              <button className="btn" onClick={() => setRevertRequest(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy || dirty}
                onClick={confirmRevert}
              >
                Revert
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CommitRow({
  commit,
  selected,
  multi,
  primary,
  head,
  style,
  onClick,
  onContextMenu,
}: {
  commit: Commit;
  selected: boolean;
  multi: boolean;
  primary: boolean;
  head: boolean;
  style: React.CSSProperties;
  onClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>) => void;
}) {
  const refs = splitRefs(commit.refs);
  const orderedRefs = [...refs].sort(
    (a, b) => (REF_RANK[a.kind] ?? 9) - (REF_RANK[b.kind] ?? 9),
  );
  const shownRefs = orderedRefs.slice(0, 3);
  const extraRefs = orderedRefs.length - shownRefs.length;
  return (
    <div
      className={`commit-row ${selected ? 'selected' : ''} ${multi ? 'multi' : ''} ${primary ? 'primary' : ''} ${head ? 'head' : ''}`}
      style={style}
      onClick={onClick}
      onContextMenu={onContextMenu}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          onClick(event as unknown as ReactMouseEvent<HTMLDivElement>);
        }
      }}
    >
      <Avatar name={commit.author} size={34} />
      <div className="commit-main">
        <div className="commit-line1">
          <span className="commit-author">{commit.author}</span>
          {shownRefs.map((ref) => (
            <span className={`ref-pill ${ref.kind}`} key={`${ref.kind}:${ref.label}`}>
              {ref.label}
            </span>
          ))}
          {extraRefs > 0 && (
            <span
              className="ref-pill more"
              title={orderedRefs
                .slice(3)
                .map((ref) => ref.label)
                .join(', ')}
            >
              +{extraRefs}
            </span>
          )}
          <span className="spacer" />
          <span className="commit-date">{shortDate(commit.authorDate || commit.date)}</span>
        </div>
        <div className="commit-line2">
          <span className="commit-sha">{commit.short}</span>
          <span className="commit-subject" title={commit.subject}>
            {commit.subject}
          </span>
        </div>
      </div>
    </div>
  );
}

function MetaRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="meta-row">
      <span className="meta-label">{label}</span>
      <span className={`meta-value ${mono ? 'mono' : ''}`}>{value}</span>
    </div>
  );
}

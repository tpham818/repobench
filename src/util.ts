import type { FileStatus } from './types';

export function basename(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

export function splitPath(p: string): { dir: string; name: string } {
  const idx = p.lastIndexOf('/');
  if (idx === -1) return { dir: '', name: p };
  return { dir: p.slice(0, idx + 1), name: p.slice(idx + 1) };
}

export function timeAgo(input: string): string {
  const t = new Date(input).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  const min = 60_000;
  const hour = 60 * min;
  const day = 24 * hour;
  const week = 7 * day;
  const month = 30 * day;
  const year = 365 * day;

  if (diff < 0) return 'just now';
  if (diff < min) return 'just now';
  if (diff < hour) return `${Math.floor(diff / min)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < week) return `${Math.floor(diff / day)}d ago`;
  if (diff < month) return `${Math.floor(diff / week)}w ago`;
  if (diff < year) return `${Math.floor(diff / month)}mo ago`;
  return `${Math.floor(diff / year)}y ago`;
}

export type StatusInfo = {
  letter: string;
  kind: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflict';
  label: string;
};

const CODE_MAP: Record<string, StatusInfo> = {
  A: { letter: 'A', kind: 'added', label: 'Added' },
  M: { letter: 'M', kind: 'modified', label: 'Modified' },
  D: { letter: 'D', kind: 'deleted', label: 'Deleted' },
  R: { letter: 'R', kind: 'renamed', label: 'Renamed' },
  C: { letter: 'C', kind: 'added', label: 'Copied' },
  T: { letter: 'T', kind: 'modified', label: 'Type changed' },
  U: { letter: 'U', kind: 'conflict', label: 'Unmerged' },
};

/**
 * Stable identity for a working-copy row. An untracked file can coexist with
 * a staged deletion of the same path (for example after "Untrack"), so the
 * path alone is not unique.
 */
export function fileKey(file: Pick<FileStatus, 'path' | 'untracked'>): string {
  return `${file.untracked ? 'untracked' : 'tracked'}:${file.path}`;
}

export function statusInfo(file: FileStatus): StatusInfo {
  if (file.untracked) return { letter: 'U', kind: 'untracked', label: 'Untracked' };
  if (file.type === 'unmerged') return { letter: '!', kind: 'conflict', label: 'Conflict' };
  const code = file.workdir !== '.' ? file.workdir : file.index;
  return CODE_MAP[code] || { letter: code, kind: 'modified', label: 'Modified' };
}

export function refBadge(ref: string): { label: string; kind: 'current' | 'local' | 'remote' | 'tag' } {
  if (ref.startsWith('HEAD -> ')) return { label: ref.slice('HEAD -> '.length), kind: 'current' };
  if (ref === 'HEAD') return { label: 'HEAD', kind: 'current' };
  if (ref.startsWith('tag: ')) return { label: ref.slice(5), kind: 'tag' };
  if (ref.includes('/')) return { label: ref, kind: 'remote' };
  return { label: ref, kind: 'local' };
}

export function pluralize(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function countBranches(n: number): string {
  return `${n} Branch${n === 1 ? '' : 'es'}`;
}

export function friendlyDate(input: string): string {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOf = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.round((startOf(now).getTime() - startOf(date).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function longDate(input: string): string {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return input;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function monthLabel(input: string): string {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  return date
    .toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    .toUpperCase();
}

export function shortDate(input: string): string {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'numeric',
    day: 'numeric',
    year: '2-digit',
  });
}

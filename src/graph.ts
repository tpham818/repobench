import type { Commit } from './types';

export const LANE_COLORS = [
  '#0a84ff',
  '#ff453a',
  '#30d158',
  '#ff9f0a',
  '#bf5af2',
  '#64d2ff',
  '#ff375f',
  '#5e5ce6',
];

export type GraphEdge = {
  fromLane: number;
  fromRow: number;
  toLane: number;
  toRow: number;
  color: string;
};

export type GraphInfo = {
  laneOf: Map<string, number>;
  rowOf: Map<string, number>;
  edges: GraphEdge[];
  maxLane: number;
};

/**
 * Assigns lanes to a newest-first commit list so the history graph can draw
 * parallel branches. Approximate but stable for normal (non-pathological) DAGs.
 */
export function buildGraph(commits: Commit[]): GraphInfo {
  const rowOf = new Map<string, number>();
  commits.forEach((commit, index) => rowOf.set(commit.hash, index));

  const lanes: (string | null)[] = [];
  const laneOf = new Map<string, number>();
  let maxLane = 0;

  commits.forEach((commit) => {
    let lane = lanes.indexOf(commit.hash);
    if (lane === -1) {
      const free = lanes.indexOf(null);
      if (free === -1) {
        lane = lanes.length;
        lanes.push(commit.hash);
      } else {
        lane = free;
        lanes[free] = commit.hash;
      }
    }
    laneOf.set(commit.hash, lane);
    maxLane = Math.max(maxLane, lane);

    const [first, ...rest] = commit.parents;
    lanes[lane] = first && rowOf.has(first) ? first : null;

    for (const parent of rest) {
      if (!rowOf.has(parent)) continue;
      if (!lanes.includes(parent)) {
        const free = lanes.indexOf(null);
        if (free === -1) lanes.push(parent);
        else lanes[free] = parent;
      }
    }

    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();
  });

  const edges: GraphEdge[] = [];
  commits.forEach((commit) => {
    const fromLane = laneOf.get(commit.hash);
    const fromRow = rowOf.get(commit.hash);
    if (fromLane === undefined || fromRow === undefined) return;
    for (const parent of commit.parents) {
      const toLane = laneOf.get(parent);
      const toRow = rowOf.get(parent);
      if (toLane === undefined || toRow === undefined) continue;
      edges.push({
        fromLane,
        fromRow,
        toLane,
        toRow,
        color: LANE_COLORS[fromLane % LANE_COLORS.length],
      });
    }
  });

  return { laneOf, rowOf, edges, maxLane };
}

export function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length];
}

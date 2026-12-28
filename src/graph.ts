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
  /** Lane the line runs down between the two commits. */
  lane: number;
  toLane: number;
  toRow: number;
};

export type GraphInfo = {
  laneOf: Map<string, number>;
  edges: GraphEdge[];
  /** Number of lanes in use at each row, so rows only indent as far as needed. */
  rowLanes: number[];
};

/**
 * Assigns lanes to a newest-first commit list so the history graph can draw
 * parallel branches. Each line keeps its own lane until it reaches its parent,
 * and the lane is then reused, so the graph is only as wide as the number of
 * branches open at the same time.
 */
export function buildGraph(commits: Commit[]): GraphInfo {
  const rowOf = new Map<string, number>();
  commits.forEach((commit, index) => rowOf.set(commit.hash, index));

  // The commit each lane is heading down to, or null when the lane is free.
  const lanes: (string | null)[] = [];
  const laneOf = new Map<string, number>();
  const rowLanes: number[] = [];
  const lines: { from: string; to: string; lane: number }[] = [];

  const claimLane = (hash: string) => {
    const free = lanes.indexOf(null);
    if (free === -1) return lanes.push(hash) - 1;
    lanes[free] = hash;
    return free;
  };

  commits.forEach((commit, row) => {
    const reserved = lanes.indexOf(commit.hash);
    const lane = reserved === -1 ? claimLane(commit.hash) : reserved;
    laneOf.set(commit.hash, lane);
    const lanesAbove = lanes.length;

    // Every line heading for this commit ends here, so free all of their lanes.
    lanes.forEach((hash, index) => {
      if (hash === commit.hash) lanes[index] = null;
    });

    commit.parents.forEach((parent, index) => {
      const parentRow = rowOf.get(parent);
      if (parentRow === undefined) return;
      let line = lane;
      // With skewed commit dates a parent can be listed above its child. It is
      // already placed, so it must not hold a lane open.
      if (parentRow > row) {
        if (index === 0) {
          lanes[lane] = parent;
        } else {
          const existing = lanes.indexOf(parent);
          line = existing === -1 ? claimLane(parent) : existing;
        }
      }
      lines.push({ from: commit.hash, to: parent, lane: line });
    });

    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();
    rowLanes.push(Math.max(lanesAbove, lanes.length));
  });

  const edges = lines.map(({ from, to, lane }) => ({
    fromLane: laneOf.get(from)!,
    fromRow: rowOf.get(from)!,
    lane,
    toLane: laneOf.get(to)!,
    toRow: rowOf.get(to)!,
  }));

  return { laneOf, edges, rowLanes };
}

export function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length];
}

// Puzzle checker: an exhaustive search for a solution that meets the main goal
// and all three stars. Used by the tests to prove that every puzzle is
// solvable and that its daily set is exact (one tile fewer of any kind makes
// three stars impossible). Not imported by the client or the server.
//
// The search only places pieces that can help a goal. That is complete for the
// current rules because an extra piece never helps:
// - water that does not join the spring's channel never flows;
// - houses, trees and mills only count for their own goals and block walkers;
// - masonry or walls on meadow add no walkable cell that meadow lacks;
// - masonry on water is never walkable, so it only matters as a dam;
// - landscape (bushes, boulders, rock, reeds) is fixed start data: bushes and
//   boulders hold a cell (no water, no building), rock takes no water, reeds
//   take no building (houses, trees, mills, bridges, dams).
// Masonry on water (carved or not) is tried on every water cell, bridges on
// every water cell where a bridge fits (engine `bridgeSpan`) on the final
// river. A bridge keeps the span it was built with, so building it early and
// flooding a bank later only ever leads into water; that could matter only for
// two bridges in a row, and every daily set has at most one bridge.

import {
  apply,
  bridgeSpan,
  evaluate,
  findStruct,
  flowDistances,
  neighbors,
  parseCell,
  startState,
  walkRoute,
  type Action,
  type Board,
  type GameState,
  type Goal,
  type PlaceKind,
  type Puzzle,
  type Tool,
} from './engine.ts';

export type Solution = { actions: Action[] };

const ANCHOR = new Set(['spring', 'jetty', 'home', 'bakery', 'oak', 'millA']);
const MASONRY = new Set(['wall', 'block']);

/**
 * Calls `visit` once for every connected set of `allowed` cells that touches
 * `roots` (the roots themselves are not part of the set), up to `max` cells.
 */
export function connectedSets(
  size: number,
  roots: readonly number[],
  allowed: (i: number) => boolean,
  max: number,
  visit: (set: readonly number[]) => boolean | void
): boolean {
  const inSet = new Set<number>();
  const set: number[] = [];
  const rec = (frontier: number[], banned: Set<number>): boolean => {
    if (visit(set) === true) return true;
    if (set.length >= max) return false;
    const localBanned = new Set(banned);
    for (let k = 0; k < frontier.length; k++) {
      const v = frontier[k]!;
      const next = frontier.slice(k + 1);
      const seen = new Set([...localBanned, ...frontier, ...inSet]);
      for (const u of neighbors(size, v)) {
        if (!seen.has(u) && allowed(u)) {
          next.push(u);
          seen.add(u);
        }
      }
      inSet.add(v);
      set.push(v);
      const stop = rec(next, new Set([...localBanned, v]));
      set.pop();
      inSet.delete(v);
      if (stop) return true;
      localBanned.add(v);
    }
    return false;
  };
  const start: number[] = [];
  for (const r of roots)
    for (const u of neighbors(size, r))
      if (!roots.includes(u) && !start.includes(u) && allowed(u)) start.push(u);
  return rec(start, new Set(roots));
}

function subsets<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [head, ...rest] = items;
  return [
    ...subsets(rest, k - 1).map((s) => [head!, ...s]),
    ...subsets(rest, k),
  ];
}

function clone(board: Board): Board {
  return { size: board.size, cells: board.cells.map((c) => ({ ...c })) };
}

/** Searches for main + 3 stars. `set` overrides the puzzle's daily set. */
export function solve(
  p: Puzzle,
  set: Readonly<Partial<Record<Tool, number>>> = p.set
): Solution | null {
  let found: Solution | null = null;
  search(p, set, (s) => {
    found = s;
    return true;
  });
  return found;
}

/** Counts three-star layouts, up to `cap`. A design aid for openness. */
export function countSolutions(p: Puzzle, cap = 10_000): number {
  let n = 0;
  search(p, p.set, () => ++n >= cap);
  return n;
}

/** Pieces that make up a plan: the river, the carved stone, bridges and dams. */
const PLAN_PIECES: ReadonlySet<string> = new Set([
  'water',
  'bridge',
  'block',
  'strike',
]);

export type Openness = {
  /** Three-star layouts, houses, trees and mills included. */
  layouts: number;
  /**
   * Different plans: layouts reduced to river, strikes, bridges and dams
   * (houses, trees and mills do not count), where two reduced layouts that
   * differ by moving one piece are the same plan. Water that enters the
   * jetty from the left or from the right is one plan.
   */
  plans: number;
  /** True when `cap` stopped the search; both numbers are then lower bounds. */
  capped: boolean;
};

/** How open a puzzle is, for design and tests. Stops after `cap` layouts. */
export function openness(p: Puzzle, cap = 5_000): Openness {
  const plans = new Map<string, string[]>();
  let layouts = 0;
  search(p, p.set, (s) => {
    layouts++;
    const pieces = s.actions
      .map((a) => `${a.t === 'strike' ? 'strike' : a.tool}:${a.cell}`)
      .filter((x) => PLAN_PIECES.has(x.split(':')[0]!))
      .sort();
    plans.set(pieces.join(','), pieces);
    return layouts >= cap;
  });
  // Merge plans that differ by one piece (same tool, one cell moved).
  const list = [...plans.values()];
  const parent = list.map((_, i) => i);
  const find = (x: number): number =>
    parent[x] === x ? x : (parent[x] = find(parent[x]!));
  const seen = new Map<string, number>();
  list.forEach((pieces, i) =>
    pieces.forEach((piece, k) => {
      const key = `${piece.split(':')[0]}|${pieces.filter((_, j) => j !== k).join(',')}`;
      const other = seen.get(key);
      if (other === undefined) seen.set(key, i);
      else parent[find(i)] = find(other);
    })
  );
  return {
    layouts,
    plans: new Set(list.map((_, i) => find(i))).size,
    capped: layouts >= cap,
  };
}

/** Calls `fn` for every three-star layout; `fn` returns true to stop. */
export function eachSolution(
  p: Puzzle,
  fn: (s: Solution) => boolean | void
): void {
  search(p, p.set, (s) => fn(s) === true);
}

function search(
  p: Puzzle,
  set: Readonly<Partial<Record<Tool, number>>>,
  onFound: (s: Solution) => boolean
): void {
  const puzzle: Puzzle = { ...p, set };
  const count = (t: Tool) => set[t] ?? 0;
  const base = startState(puzzle).board;
  const n = base.size;
  const spring = findStruct(base, new Set(['spring']))[0];
  if (spring === undefined) return;
  const goals: Goal[] = [p.main, ...p.stars];
  const has = (type: Goal['type']) => goals.some((g) => g.type === type);

  const canHoldWater = (i: number) => {
    const c = base.cells[i]!;
    if (c.base !== 'meadow' || c.ground === 'rock') return false;
    if (c.struct === null) return true;
    return MASONRY.has(c.struct) && !ANCHOR.has(c.struct);
  };
  // Start masonry that a strike can open for walkers (when it stays on meadow).
  const startMasonry = base.cells.flatMap((c, i) =>
    c.struct !== null && MASONRY.has(c.struct) ? [i] : []
  );

  connectedSets(n, [spring], canHoldWater, count('water'), (water) => {
    // Crossing pieces on the water cells.
    const wet = clone(base);
    for (const i of water) wet.cells[i]!.base = 'water';
    // Reeds take no building, not even a bridge or a dam on the water.
    const free = water.filter(
      (i) => base.cells[i]!.struct === null && base.cells[i]!.ground !== 'reeds'
    );
    const bridgeable = free.filter((i) => bridgeSpan(wet, i) !== null);
    const stoneOnWater = water.filter((i) => base.cells[i]!.struct !== null);
    const bridgeSets = [0, 1, 2, 3]
      .filter((k) => k <= count('bridge'))
      .flatMap((k) => subsets(bridgeable, k));
    for (const bridges of bridgeSets) {
      const rest = free.filter((i) => !bridges.includes(i));
      const blockSets = [0, 1, 2, 3]
        .filter((k) => k <= count('block'))
        .flatMap((k) => subsets(rest, k));
      for (const blocks of blockSets) {
        const carvable = [...stoneOnWater, ...blocks];
        const gates = startMasonry.filter((i) => !water.includes(i));
        const strikeable = [...carvable, ...gates];
        const strikeSets = [0, 1, 2, 3, 4]
          .filter((k) => k <= count('pickaxe'))
          .flatMap((k) => subsets(strikeable, k));
        for (const strikes of strikeSets)
          if (tryLayout(water, bridges, blocks, strikes)) return true;
      }
    }
    return false;
  });

  /** Returns true when the caller wants the search to stop. */
  function tryLayout(
    water: readonly number[],
    bridges: readonly number[],
    blocks: readonly number[],
    strikes: readonly number[]
  ): boolean {
    const b = clone(base);
    for (const i of water) b.cells[i]!.base = 'water';
    for (const i of bridges) {
      b.cells[i]!.struct = 'bridge';
      b.cells[i]!.span = bridgeSpan(b, i)!;
    }
    for (const i of blocks) b.cells[i]!.struct = 'block';
    for (const i of strikes) b.cells[i]!.carved = true;
    const flow = flowDistances(b);
    const touches = (i: number) => neighbors(n, i).some((x) => flow.has(x));
    // Riverside only: the spring looks like water, so its neighbours are bank.
    const onBank = (i: number) =>
      touches(i) || neighbors(n, i).some((x) => x === spring);
    if (p.main.type === 'boat' || has('boat')) {
      const jetty = findStruct(b, new Set(['jetty']));
      if (!jetty.some(touches)) return false;
    }
    const meadowFree = (i: number) =>
      b.cells[i]!.base === 'meadow' &&
      b.cells[i]!.struct === null &&
      b.cells[i]!.ground !== 'reeds';

    // Mill options.
    let millSets: number[][] = [[]];
    if (has('mill')) {
      const anchorTurns = findStruct(b, new Set(['millA'])).some(touches);
      if (!anchorTurns) {
        if (count('mill') < 1) return false;
        millSets = b.cells.flatMap((_, i) =>
          meadowFree(i) && touches(i) ? [[i]] : []
        );
      }
    }

    // House options: a cluster goal and/or a riverside goal.
    let houseSets: number[][] = [[]];
    const cluster = goals.find(
      (g): g is Goal & { type: 'houses' } => g.type === 'houses'
    );
    const riverside = goals.find(
      (g): g is Goal & { type: 'riverside' } => g.type === 'riverside'
    );
    if (cluster) {
      const home = parseCell(cluster.home, n);
      const clusterSeed = [home];
      // Neighbouring homes already count toward the cluster.
      for (let k = 0; k < clusterSeed.length; k++)
        for (const x of neighbors(n, clusterSeed[k]!))
          if (b.cells[x]!.struct === 'home' && !clusterSeed.includes(x))
            clusterSeed.push(x);
      houseSets = [];
      connectedSets(n, clusterSeed, meadowFree, count('house'), (hs) => {
        // Cluster size: new houses plus every home they join.
        const all = new Set([...clusterSeed, ...hs]);
        for (const h of hs)
          for (const x of neighbors(n, h))
            if (b.cells[x]!.struct === 'home') all.add(x);
        if (all.size >= cluster.n) {
          houseSets.push([...hs]);
          return false;
        }
        return false;
      });
      // Keep only minimal sets (a larger superset never helps).
      houseSets = houseSets.filter(
        (s) =>
          !houseSets.some(
            (t) => t.length < s.length && t.every((x) => s.includes(x))
          )
      );
    }
    if (riverside) {
      const next: number[][] = [];
      // Homes on the riverbank count too.
      const homesOnBank = findStruct(b, new Set(['home'])).filter(
        onBank
      ).length;
      for (const hs of houseSets) {
        const have = homesOnBank + hs.filter(onBank).length;
        const need = Math.max(0, riverside.n - have);
        if (hs.length + need > count('house')) continue;
        const bank = b.cells.flatMap((_, i) =>
          meadowFree(i) && onBank(i) && !hs.includes(i) ? [i] : []
        );
        for (const extra of subsets(bank, need)) next.push([...hs, ...extra]);
      }
      houseSets = next;
    }
    if ((cluster || riverside) && houseSets.length === 0) return false;

    // Forest options.
    let treeSets: number[][] = [[]];
    const forest = goals.find(
      (g): g is Goal & { type: 'forest' } => g.type === 'forest'
    );
    if (forest) {
      if (count('tree') < forest.n) return false;
      treeSets = [];
      for (let root = 0; root < n * n; root++) {
        if (!meadowFree(root)) continue;
        const allowed = (i: number) => i > root && meadowFree(i);
        connectedSets(n, [root], allowed, forest.n - 1, (rest) => {
          if (rest.length === forest.n - 1) treeSets.push([root, ...rest]);
        });
      }
    }

    const walks = goals.filter(
      (g): g is Goal & { type: 'walk' } => g.type === 'walk'
    );
    for (const mills of millSets)
      for (const houses of houseSets) {
        if (houses.some((h) => mills.includes(h))) continue;
        for (const trees of treeSets) {
          if (trees.some((t) => mills.includes(t) || houses.includes(t)))
            continue;
          const full = clone(b);
          for (const i of mills) full.cells[i]!.struct = 'mill';
          for (const i of houses) full.cells[i]!.struct = 'house';
          for (const i of trees) full.cells[i]!.struct = 'tree';
          const walksOk = walks.every(
            (g) => walkRoute(full, parseCell(g.from, n), parseCell(g.to, n)).ok
          );
          if (!walksOk) continue;
          const actions = toActions(water, bridges, blocks, strikes, {
            mill: mills,
            house: houses,
            tree: trees,
          });
          if (!confirm(puzzle, actions))
            throw new Error('Solver and engine disagree');
          if (onFound({ actions })) return true;
        }
      }
    return false;
  }
}

function toActions(
  water: readonly number[],
  bridges: readonly number[],
  blocks: readonly number[],
  strikes: readonly number[],
  rest: Partial<Record<PlaceKind, readonly number[]>>
): Action[] {
  const place = (tool: PlaceKind, cells: readonly number[]): Action[] =>
    cells.map((cell) => ({ t: 'place', tool, cell }));
  return [
    ...place('water', water),
    ...place('bridge', bridges),
    ...place('block', blocks),
    ...(Object.entries(rest) as [PlaceKind, number[]][]).flatMap(([t, c]) =>
      place(t, c)
    ),
    ...strikes.map((cell): Action => ({ t: 'strike', cell })),
  ];
}

/** Replays with the real engine; the search must agree with it. */
function confirm(p: Puzzle, actions: readonly Action[]): boolean {
  let state: GameState = startState(p);
  for (const a of actions) state = apply(p, state, a);
  const r = evaluate(p, state.board);
  return r.main && r.stars.every(Boolean);
}

/** Tools whose count can drop by one and still allow three stars. */
export function slack(p: Puzzle): Tool[] {
  return (Object.keys(p.set) as Tool[]).filter((t) => {
    const less = { ...p.set, [t]: (p.set[t] ?? 0) - 1 };
    return solve(p, less) !== null;
  });
}

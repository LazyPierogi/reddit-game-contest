// Diorama rules engine.
// TypeScript port of docs/prototype/paper_kit.py (the paper reference).
// Pure and deterministic: the client uses it for live feedback, the server
// uses it to replay a player's actions and compute the score.

export const ROWS = 'ABCDEF';

export type PlaceKind =
  'water' | 'bridge' | 'wall' | 'block' | 'house' | 'tree' | 'mill';
export type Tool = PlaceKind | 'pickaxe';
export type AnchorKind =
  'spring' | 'jetty' | 'home' | 'bakery' | 'oak' | 'millA';
/** Landscape pieces that stand on a start board (puzzle data only). */
export type LandscapeKind = 'bush' | 'boulder';
export type StructKind =
  Exclude<PlaceKind, 'water'> | AnchorKind | LandscapeKind;

/**
 * Ground that changes what a meadow cell allows (puzzle data only):
 * 'rock' takes no water (people walk, houses stand); 'reeds' take no building
 * (people walk, the river may run through).
 */
export type Ground = 'rock' | 'reeds';

/**
 * Which neighbours a bridge joins: 'col' = the cells above and below it (same
 * column), 'row' = the cells left and right of it (same row).
 */
export type Span = 'col' | 'row';

export type Cell = {
  base: 'meadow' | 'water';
  struct: StructKind | null;
  carved: boolean;
  who: string | null;
  /** Rock or reeds underfoot; fixed for the whole puzzle. */
  ground?: Ground;
  /** Set on bridges only: the two banks the bridge joins. */
  span?: Span;
};

/** Square board. Cell index = row * size + col. */
export type Board = { size: number; cells: Cell[] };

export type Goal =
  | { type: 'boat'; text: string }
  | { type: 'mill'; text: string }
  | { type: 'walk'; from: string; to: string; text: string }
  | { type: 'houses'; home: string; n: number; text: string }
  | { type: 'forest'; n: number; text: string }
  | { type: 'riverside'; n: number; text: string };

export type Puzzle = {
  id: number;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  scene: string;
  size: number;
  anchors: readonly { kind: AnchorKind; cell: string; who?: string }[];
  start: readonly {
    kind: 'wall' | 'block' | 'tree' | LandscapeKind;
    cell: string;
  }[];
  /** Rock and reeds. A cell holds one ground kind. */
  ground?: readonly { kind: Ground; cell: string }[];
  set: Readonly<Partial<Record<Tool, number>>>;
  main: Goal;
  stars: readonly [Goal, Goal, Goal];
  /** Shown after two runs below three stars: what is possible, never where. */
  hint?: { tool: Tool; text: string };
};

export type Action =
  { t: 'place'; tool: PlaceKind; cell: number } | { t: 'strike'; cell: number };

export type Refusal =
  | 'out-of-board'
  | 'none-left'
  | 'occupied'
  | 'anchor'
  | 'needs-meadow'
  | 'needs-water'
  | 'needs-banks'
  | 'jetty-bank'
  | 'dry-ground'
  | 'no-building'
  | 'not-masonry'
  | 'already-carved';

export type GameState = { board: Board; used: Partial<Record<Tool, number>> };
export type Result = { main: boolean; stars: [boolean, boolean, boolean] };
export type Route = { ok: boolean; path: number[] };

const CARVABLE: ReadonlySet<StructKind> = new Set(['wall', 'block']);
const ANCHORS: ReadonlySet<StructKind> = new Set([
  'spring',
  'jetty',
  'home',
  'bakery',
  'oak',
  'millA',
]);

// ---------------------------------------------------------------- geometry

export function parseCell(ref: string, size: number): number {
  const r = ROWS.indexOf(ref.charAt(0));
  const c = Number(ref.slice(1)) - 1;
  if (r < 0 || r >= size || !Number.isInteger(c) || c < 0 || c >= size) {
    throw new Error(`Cell ${ref} is outside a ${size}x${size} board`);
  }
  return r * size + c;
}

export function cellName(i: number, size: number): string {
  return `${ROWS.charAt(Math.floor(i / size))}${(i % size) + 1}`;
}

/** Orthogonal neighbours in the reference order: down, up, right, left. */
export function neighbors(size: number, i: number): number[] {
  const r = Math.floor(i / size);
  const c = i % size;
  const out: number[] = [];
  if (r + 1 < size) out.push(i + size);
  if (r - 1 >= 0) out.push(i - size);
  if (c + 1 < size) out.push(i + 1);
  if (c - 1 >= 0) out.push(i - 1);
  return out;
}

export function manhattan(size: number, a: number, b: number): number {
  return (
    Math.abs(Math.floor(a / size) - Math.floor(b / size)) +
    Math.abs((a % size) - (b % size))
  );
}

function cellAt(board: Board, i: number): Cell {
  const cell = board.cells[i];
  if (!cell) throw new Error(`No cell ${i}`);
  return cell;
}

export function findStruct(
  board: Board,
  kinds: ReadonlySet<StructKind>
): number[] {
  const out: number[] = [];
  board.cells.forEach((cell, i) => {
    if (cell.struct && kinds.has(cell.struct)) out.push(i);
  });
  return out;
}

/**
 * The banks a bridge on water cell `i` would join, or null when it joins
 * nothing. A bridge spans the river: on one axis both neighbours are land (in
 * the board, not water, not the spring), and on the other axis at least one
 * neighbour is river (water or the spring). So it fits a straight stretch or
 * the end of a river, never a bend, the board edge, or a lone puddle. The
 * jetty is not a bank: nobody walks on it (Mario, 2026-12-08). `jettyIsLand`
 * only lets the move check tell that case apart.
 */
export function bridgeSpan(
  board: Board,
  i: number,
  jettyIsLand = false
): Span | null {
  const n = board.size;
  const r = Math.floor(i / n);
  const c = i % n;
  const at = (rr: number, cc: number): Cell | undefined =>
    rr >= 0 && rr < n && cc >= 0 && cc < n
      ? board.cells[rr * n + cc]
      : undefined;
  const land = (x: Cell | undefined) =>
    x !== undefined &&
    x.base === 'meadow' &&
    x.struct !== 'spring' &&
    (jettyIsLand || x.struct !== 'jetty');
  const river = (x: Cell | undefined) =>
    x !== undefined && (x.base === 'water' || x.struct === 'spring');
  const up = at(r - 1, c);
  const down = at(r + 1, c);
  const left = at(r, c - 1);
  const right = at(r, c + 1);
  if (land(up) && land(down) && (river(left) || river(right))) return 'col';
  if (land(left) && land(right) && (river(up) || river(down))) return 'row';
  return null;
}

// ---------------------------------------------------------------- state

export function startBoard(p: Puzzle): Board {
  const cells: Cell[] = Array.from({ length: p.size * p.size }, () => ({
    base: 'meadow',
    struct: null,
    carved: false,
    who: null,
  }));
  const board = { size: p.size, cells };
  for (const a of p.anchors) {
    const cell = cellAt(board, parseCell(a.cell, p.size));
    cell.struct = a.kind;
    cell.who = a.who ?? null;
  }
  for (const s of p.start)
    cellAt(board, parseCell(s.cell, p.size)).struct = s.kind;
  for (const g of p.ground ?? [])
    cellAt(board, parseCell(g.cell, p.size)).ground = g.kind;
  return board;
}

export function startState(p: Puzzle): GameState {
  return { board: startBoard(p), used: {} };
}

export function remaining(p: Puzzle, state: GameState, tool: Tool): number {
  return (p.set[tool] ?? 0) - (state.used[tool] ?? 0);
}

/** Why an action is not allowed, or null when it is. */
export function check(
  p: Puzzle,
  state: GameState,
  action: Action
): Refusal | null {
  const { board } = state;
  if (
    !Number.isInteger(action.cell) ||
    action.cell < 0 ||
    action.cell >= board.cells.length
  ) {
    return 'out-of-board';
  }
  const tool: Tool = action.t === 'strike' ? 'pickaxe' : action.tool;
  if (remaining(p, state, tool) <= 0) return 'none-left';
  const cell = cellAt(board, action.cell);
  const isAnchor = cell.struct !== null && ANCHORS.has(cell.struct);

  if (action.t === 'strike') {
    if (isAnchor) return 'anchor';
    if (cell.struct === null || !CARVABLE.has(cell.struct))
      return 'not-masonry';
    return cell.carved ? 'already-carved' : null;
  }

  switch (action.tool) {
    case 'water':
      // Water may be laid under masonry; it stays blocked until carved.
      if (isAnchor) return 'anchor';
      if (cell.ground === 'rock') return 'dry-ground';
      if (cell.struct !== null && !CARVABLE.has(cell.struct)) return 'occupied';
      return cell.base === 'meadow' ? null : 'occupied';
    case 'bridge':
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      if (cell.base !== 'water') return 'needs-water';
      if (cell.ground === 'reeds') return 'no-building';
      if (bridgeSpan(board, action.cell)) return null;
      return bridgeSpan(board, action.cell, true)
        ? 'jetty-bank'
        : 'needs-banks';
    case 'wall':
    case 'block':
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      return cell.ground === 'reeds' ? 'no-building' : null;
    case 'house':
    case 'tree':
    case 'mill':
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      if (cell.base !== 'meadow') return 'needs-meadow';
      return cell.ground === 'reeds' ? 'no-building' : null;
  }
}

/** Returns the next state. Throws when the action is refused. */
export function apply(p: Puzzle, state: GameState, action: Action): GameState {
  const refusal = check(p, state, action);
  if (refusal) throw new Error(`Action refused: ${refusal}`);
  const board: Board = {
    size: state.board.size,
    cells: state.board.cells.map((c) => ({ ...c })),
  };
  const cell = cellAt(board, action.cell);
  const tool: Tool = action.t === 'strike' ? 'pickaxe' : action.tool;
  if (action.t === 'strike') cell.carved = true;
  else if (action.tool === 'water') cell.base = 'water';
  else {
    cell.struct = action.tool;
    // The bridge keeps the banks it was built between, even if one floods later.
    if (action.tool === 'bridge')
      cell.span = bridgeSpan(state.board, action.cell)!;
  }
  return {
    board,
    used: { ...state.used, [tool]: (state.used[tool] ?? 0) + 1 },
  };
}

/** Replays actions from the start board. Stops at the first refused action. */
export function replay(
  p: Puzzle,
  actions: readonly Action[]
): { state: GameState; invalidAt: number | null } {
  let state = startState(p);
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (!action || check(p, state, action)) return { state, invalidAt: i };
    state = apply(p, state, action);
  }
  return { state, invalidAt: null };
}

/**
 * Takes back the player's latest action on `cell`. Later actions that the new
 * board no longer allows (a bridge whose water is gone) go with it and are
 * listed in `dropped`. Returns null when the player did nothing on that cell.
 */
export function withdraw(
  p: Puzzle,
  actions: readonly Action[],
  cell: number
): { actions: Action[]; dropped: Action[] } | null {
  const at = actions.findLastIndex((a) => a.cell === cell);
  if (at < 0) return null;
  let state = startState(p);
  const kept: Action[] = [];
  const dropped: Action[] = [];
  actions.forEach((action, i) => {
    if (i === at) return;
    if (check(p, state, action)) {
      dropped.push(action);
      return;
    }
    state = apply(p, state, action);
    kept.push(action);
  });
  return { actions: kept, dropped };
}

/** Cells where the tool can be used right now (ignores the remaining count). */
export function targets(p: Puzzle, state: GameState, tool: Tool): number[] {
  const probe: GameState = {
    board: state.board,
    used: { ...state.used, [tool]: 0 },
  };
  const out: number[] = [];
  for (let i = 0; i < state.board.cells.length; i++) {
    const action: Action =
      tool === 'pickaxe'
        ? { t: 'strike', cell: i }
        : { t: 'place', tool, cell: i };
    if (check({ ...p, set: { ...p.set, [tool]: 1 } }, probe, action) === null)
      out.push(i);
  }
  return out;
}

// ---------------------------------------------------------------- physics

export function flows(cell: Cell): boolean {
  if (cell.base !== 'water') return false;
  if (cell.struct === null || cell.struct === 'bridge') return true;
  return CARVABLE.has(cell.struct) && cell.carved;
}

/**
 * Whether people can stand on a cell. Masonry is never walked over: carved on
 * meadow it is a passage (gate, archway); carved on water it is an arch for
 * the river only. Only bridges cross water. Fruit bushes are low: people walk
 * through them (they still take the cell from water and buildings).
 */
export function walkable(cell: Cell): boolean {
  const s = cell.struct;
  if (s === 'bridge') return true;
  if (s === 'wall' || s === 'block')
    return cell.carved && cell.base === 'meadow';
  return (s === null || s === 'bush') && cell.base === 'meadow';
}

/** People step on and off a bridge only at its two ends. */
function bridgeAllows(
  cell: Cell,
  i: number,
  other: number,
  size: number
): boolean {
  if (cell.struct !== 'bridge') return true;
  const sameColumn = i % size === other % size;
  return cell.span === 'col' ? sameColumn : !sameColumn;
}

/** Whether a walker can step from cell `a` to the neighbouring cell `b`. */
export function canStep(board: Board, a: number, b: number): boolean {
  const cb = cellAt(board, b);
  return (
    walkable(cb) &&
    bridgeAllows(cellAt(board, a), a, b, board.size) &&
    bridgeAllows(cb, b, a, board.size)
  );
}

/** Flowing cells mapped to their BFS distance from the spring (1 = touches the spring). */
export function flowDistances(board: Board): Map<number, number> {
  const dist = new Map<number, number>();
  const spring = findStruct(board, new Set(['spring']))[0];
  if (spring === undefined) return dist;
  const queue: number[] = [];
  for (const n of neighbors(board.size, spring)) {
    if (flows(cellAt(board, n))) {
      dist.set(n, 1);
      queue.push(n);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head]!;
    for (const n of neighbors(board.size, cur)) {
      if (!dist.has(n) && flows(cellAt(board, n))) {
        dist.set(n, dist.get(cur)! + 1);
        queue.push(n);
      }
    }
  }
  return dist;
}

function bfsRoute(
  board: Board,
  start: number,
  passable: (from: number, to: number) => boolean,
  arrived: (i: number) => boolean,
  fallbackScore: (i: number, depth: number) => number
): Route {
  const parent = new Map<number, number>();
  const depth = new Map<number, number>();
  const queue: number[] = [];
  for (const n of neighbors(board.size, start)) {
    if (passable(start, n)) {
      parent.set(n, start);
      depth.set(n, 1);
      queue.push(n);
    }
  }
  const trace = (end: number): number[] => {
    const path = [end];
    let cur = end;
    while (cur !== start) {
      cur = parent.get(cur)!;
      path.unshift(cur);
    }
    return path;
  };
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head]!;
    if (arrived(cur)) return { ok: true, path: trace(cur) };
    for (const n of neighbors(board.size, cur)) {
      if (!parent.has(n) && n !== start && passable(cur, n)) {
        parent.set(n, cur);
        depth.set(n, depth.get(cur)! + 1);
        queue.push(n);
      }
    }
  }
  // Failed: stop where the route got "best", so Bring to life shows why.
  let best: number | null = null;
  let bestScore = Infinity;
  for (const i of queue) {
    const score = fallbackScore(i, depth.get(i)!);
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return { ok: false, path: best === null ? [start] : trace(best) };
}

/**
 * Route of a walker from one anchor to another. On success the path ends at the
 * destination; on failure it ends at the reachable cell nearest to it.
 */
export function walkRoute(board: Board, from: number, to: number): Route {
  const route = bfsRoute(
    board,
    from,
    (a, b) => canStep(board, a, b),
    (i) =>
      neighbors(board.size, i).includes(to) &&
      bridgeAllows(cellAt(board, i), i, to, board.size),
    (i, d) => manhattan(board.size, i, to) * 1000 + d
  );
  return route.ok ? { ok: true, path: [...route.path, to] } : route;
}

/**
 * For a walk that fails: the uncarved masonry cells on the cheapest route that
 * would work if they were carved. Empty when no carving helps (a river with no
 * bridge, a house in the way). The client lights these cells up.
 */
export function walkBlockers(board: Board, from: number, to: number): number[] {
  const WALL_COST = 50;
  const isMasonry = (i: number): boolean => {
    const c = cellAt(board, i);
    return (
      (c.struct === 'wall' || c.struct === 'block') &&
      !c.carved &&
      c.base === 'meadow'
    );
  };
  const cost = new Map<number, number>([[from, 0]]);
  const parent = new Map<number, number>();
  const open = new Set<number>([from]);
  while (open.size > 0) {
    let cur = -1;
    for (const i of open) if (cur < 0 || cost.get(i)! < cost.get(cur)!) cur = i;
    open.delete(cur);
    if (
      cur !== from &&
      neighbors(board.size, cur).includes(to) &&
      bridgeAllows(cellAt(board, cur), cur, to, board.size)
    ) {
      const walls: number[] = [];
      for (let i = cur; i !== from; i = parent.get(i)!)
        if (isMasonry(i)) walls.push(i);
      return walls.reverse();
    }
    for (const n of neighbors(board.size, cur)) {
      const masonry = isMasonry(n);
      if (!masonry && !canStep(board, cur, n)) continue;
      if (
        masonry &&
        !(
          bridgeAllows(cellAt(board, cur), cur, n, board.size) &&
          bridgeAllows(cellAt(board, n), n, cur, board.size)
        )
      )
        continue;
      const next = cost.get(cur)! + (masonry ? WALL_COST : 1);
      if (next < (cost.get(n) ?? Infinity)) {
        cost.set(n, next);
        parent.set(n, cur);
        open.add(n);
      }
    }
  }
  return [];
}

/**
 * Route of the boat from the spring through flowing water. On success the path
 * ends on the water cell beside the jetty; on failure at the end of the channel.
 */
export function boatRoute(board: Board): Route {
  const spring = findStruct(board, new Set(['spring']))[0];
  const jetty = findStruct(board, new Set(['jetty']))[0];
  if (spring === undefined) return { ok: false, path: [] };
  return bfsRoute(
    board,
    spring,
    (_, i) => flows(cellAt(board, i)),
    (i) => jetty !== undefined && neighbors(board.size, i).includes(jetty),
    (i, d) =>
      -d * 1000 + (jetty === undefined ? 0 : manhattan(board.size, i, jetty))
  );
}

export function clusterSize(
  board: Board,
  kinds: ReadonlySet<StructKind>,
  seed?: number
): number {
  const seen = new Set<number>();
  let best = 0;
  for (let i = 0; i < board.cells.length; i++) {
    const s = cellAt(board, i).struct;
    if (seen.has(i) || s === null || !kinds.has(s)) continue;
    const comp = new Set([i]);
    const queue = [i];
    for (let head = 0; head < queue.length; head++) {
      for (const n of neighbors(board.size, queue[head]!)) {
        const ns = cellAt(board, n).struct;
        if (!comp.has(n) && ns !== null && kinds.has(ns)) {
          comp.add(n);
          queue.push(n);
        }
      }
    }
    comp.forEach((x) => seen.add(x));
    if (seed !== undefined && comp.has(seed)) return comp.size;
    best = Math.max(best, comp.size);
  }
  return seed !== undefined ? 0 : best;
}

// ---------------------------------------------------------------- goals

/** What counts as a house in goals: placed houses and the cast's homes, not the bakery. */
export const HOUSES: ReadonlySet<StructKind> = new Set(['house', 'home']);

const touchesFlow = (
  board: Board,
  flowing: Map<number, number>,
  i: number
): boolean => neighbors(board.size, i).some((n) => flowing.has(n));

export function checkGoal(board: Board, goal: Goal): boolean {
  const flowing = flowDistances(board);
  switch (goal.type) {
    case 'boat':
      return findStruct(board, new Set(['jetty'])).some((j) =>
        touchesFlow(board, flowing, j)
      );
    case 'mill':
      return findStruct(board, new Set(['millA', 'mill'])).some((m) =>
        touchesFlow(board, flowing, m)
      );
    case 'walk':
      return walkRoute(
        board,
        parseCell(goal.from, board.size),
        parseCell(goal.to, board.size)
      ).ok;
    case 'houses':
      return (
        clusterSize(board, HOUSES, parseCell(goal.home, board.size)) >= goal.n
      );
    case 'forest':
      return clusterSize(board, new Set(['tree'])) >= goal.n;
    case 'riverside': {
      // Every house counts, homes included (as in the 'houses' goal). The
      // spring looks like water, so a house beside it is on the riverbank.
      const spring = findStruct(board, new Set(['spring']));
      return (
        findStruct(board, HOUSES).filter(
          (h) =>
            touchesFlow(board, flowing, h) ||
            neighbors(board.size, h).some((x) => spring.includes(x))
        ).length >= goal.n
      );
    }
  }
}

export function evaluate(p: Puzzle, board: Board): Result {
  const [a, b, c] = p.stars;
  return {
    main: checkGoal(board, p.main),
    stars: [checkGoal(board, a), checkGoal(board, b), checkGoal(board, c)],
  };
}

/** Ranks results: the main goal first, then the number of stars. */
export function resultRank(r: Result | null): number {
  if (!r) return -1;
  return (r.main ? 10 : 0) + r.stars.filter(Boolean).length;
}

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
export type StructKind = Exclude<PlaceKind, 'water'> | AnchorKind;

export type Cell = {
  base: 'meadow' | 'water';
  struct: StructKind | null;
  carved: boolean;
  who: string | null;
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
  start: readonly { kind: 'wall' | 'block' | 'tree'; cell: string }[];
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

function manhattan(size: number, a: number, b: number): number {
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
      if (cell.struct !== null && !CARVABLE.has(cell.struct)) return 'occupied';
      return cell.base === 'meadow' ? null : 'occupied';
    case 'bridge':
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      return cell.base === 'water' ? null : 'needs-water';
    case 'wall':
    case 'block':
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      return null;
    case 'house':
    case 'tree':
    case 'mill':
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      return cell.base === 'meadow' ? null : 'needs-meadow';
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
  else cell.struct = action.tool;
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

export function walkable(cell: Cell): boolean {
  const s = cell.struct;
  if (s === 'bridge' || s === 'block') return true; // bridge deck or masonry top
  if (s === 'wall') return cell.carved && cell.base === 'meadow'; // a carved wall on meadow is a gate
  return s === null && cell.base === 'meadow';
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
  passable: (i: number) => boolean,
  arrived: (i: number) => boolean,
  fallbackScore: (i: number, depth: number) => number
): Route {
  const parent = new Map<number, number>();
  const depth = new Map<number, number>();
  const queue: number[] = [];
  for (const n of neighbors(board.size, start)) {
    if (passable(n)) {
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
      if (!parent.has(n) && n !== start && passable(n)) {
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
    (i) => walkable(cellAt(board, i)),
    (i) => neighbors(board.size, i).includes(to),
    (i, d) => manhattan(board.size, i, to) * 1000 + d
  );
  return route.ok ? { ok: true, path: [...route.path, to] } : route;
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
    (i) => flows(cellAt(board, i)),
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
        clusterSize(
          board,
          new Set(['house', 'home']),
          parseCell(goal.home, board.size)
        ) >= goal.n
      );
    case 'forest':
      return clusterSize(board, new Set(['tree'])) >= goal.n;
    case 'riverside':
      return (
        findStruct(board, new Set(['house'])).filter((h) =>
          touchesFlow(board, flowing, h)
        ).length >= goal.n
      );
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

// Diorama rules engine.
// TypeScript port of docs/prototype/paper_kit.py (the paper reference).
// Pure and deterministic: the client uses it for live feedback, the server
// uses it to replay a player's actions and compute the score.

export const ROWS = 'ABCDEF';

export type PlaceKind =
  | 'water'
  | 'bridge'
  | 'wall'
  | 'house'
  | 'tree'
  | 'mill'
  | 'landing'
  | 'fence'
  | 'lantern';
export type Tool = PlaceKind | 'pickaxe';
/**
 * Fixed puzzle tiles. 'fold' is where the sheep start; 'garden' is the place
 * the sheep must not reach.
 */
export type AnchorKind =
  | 'spring'
  | 'jetty'
  | 'home'
  | 'bakery'
  | 'oak'
  | 'millA'
  | 'fold'
  | 'garden';
/** Landscape pieces that stand on a start board (puzzle data only). */
export type LandscapeKind = 'bush' | 'boulder';
/**
 * Stone gate that stands open while a mill beside it turns (puzzle data only).
 * The pickaxe does nothing to it.
 */
export type GateKind = 'millgate';
export type StructKind =
  Exclude<PlaceKind, 'water'> | AnchorKind | LandscapeKind | GateKind;
/** Who moves on the board: people ride landings, sheep never pass a fence. */
export type Walker = 'person' | 'sheep';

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
  /** `lit`: a night walk; every cell on the way must be lit. */
  | { type: 'walk'; from: string; to: string; lit?: boolean; text: string }
  /** The sheep from the fold `from` must not reach `to`. */
  | { type: 'sheep'; from: string; to: string; text: string }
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
    kind: 'wall' | 'tree' | 'landing' | GateKind | LandscapeKind;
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

const CARVABLE: ReadonlySet<StructKind> = new Set(['wall']);
const ANCHORS: ReadonlySet<StructKind> = new Set([
  'spring',
  'jetty',
  'home',
  'bakery',
  'oak',
  'millA',
  'fold',
  'garden',
]);
/** Low pieces people walk over: the bush, and the player's landing, fence and lantern. */
const OPEN_GROUND: ReadonlySet<StructKind> = new Set([
  'bush',
  'landing',
  'fence',
  'lantern',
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
      if (cell.struct !== null) return isAnchor ? 'anchor' : 'occupied';
      return cell.ground === 'reeds' ? 'no-building' : null;
    case 'house':
    case 'tree':
    case 'mill':
    case 'landing':
    case 'fence':
    case 'lantern':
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
 * Whether people can stand on a cell, as far as the cell alone tells. Masonry
 * is never walked over: carved on meadow it is a passage (gate, archway);
 * carved on water it is an arch for the river only. Only bridges cross water.
 * Fruit bushes are low: people walk through them (they still take the cell
 * from water and buildings). Landings, lanterns and fences (people open the
 * wicket) are walked over too. A mill gate is closed here: whether it stands
 * open depends on its mill (`openGates`).
 */
export function walkable(cell: Cell): boolean {
  const s = cell.struct;
  if (s === 'bridge') return true;
  if (s === 'wall') return cell.carved && cell.base === 'meadow';
  return (s === null || OPEN_GROUND.has(s)) && cell.base === 'meadow';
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

/** Mill gates that stand open: a mill beside them turns. */
export function openGates(board: Board): Set<number> {
  const flowing = flowDistances(board);
  const open = new Set<number>();
  for (const g of findStruct(board, new Set(['millgate']))) {
    const turning = neighbors(board.size, g).some((m) => {
      const s = cellAt(board, m).struct;
      return (s === 'mill' || s === 'millA') && millTurns(board, flowing, m);
    });
    if (turning) open.add(g);
  }
  return open;
}

/** Buildings whose windows glow at night and light the cells beside them. */
const LIT_WINDOWS: ReadonlySet<StructKind> = new Set(['house', 'home', 'bakery', 'mill', 'millA']);

/**
 * Cells lit at night: a lantern lights its own cell and its four neighbours;
 * the windows of every house and mill (homes and the bakery included,
 * Mario: every lit window lights) light the cells beside it.
 */
export function litCells(board: Board): Set<number> {
  const lit = new Set<number>();
  board.cells.forEach((cell, i) => {
    if (cell.struct === 'lantern') lit.add(i);
    if (cell.struct === 'lantern' || (cell.struct && LIT_WINDOWS.has(cell.struct)))
      for (const n of neighbors(board.size, i)) lit.add(n);
  });
  return lit;
}

/**
 * A landing Mario's boat calls at, and where on its way: `at` indexes
 * boatRoute's path, `water` is that path cell (the boat waits there).
 */
export type BoatStop = { cell: number; at: number; water: number };

/**
 * Landings Mario's boat calls at, in the order it passes them: each beside a
 * cell of the boat's route (the spring included). The boat sails one way, from
 * the spring toward the jetty, so a rider goes from a stop to one with the
 * same or a later `at` (the same `at` is a crossing to the other bank).
 */
export function boatStops(board: Board): BoatStop[] {
  const path = boatRoute(board).path;
  const stops: BoatStop[] = [];
  for (const cell of findStruct(board, new Set(['landing']))) {
    const at = path.findIndex((w) => neighbors(board.size, cell).includes(w));
    if (at >= 0) stops.push({ cell, at, water: path[at]! });
  }
  return stops.sort((a, b) => a.at - b.at || a.cell - b.cell);
}

/** The stops a rider may get off at after boarding at `cell` (none if `cell` is no stop). */
function rideTargets(stops: readonly BoatStop[], cell: number): number[] {
  const from = stops.find((s) => s.cell === cell);
  return from ? stops.filter((s) => s.cell !== cell && s.at >= from.at).map((s) => s.cell) : [];
}

/**
 * The step rule for one walker on one board. People pass open mill gates and
 * fences (they open the wicket); sheep pass open mill gates but never a fence.
 * `lit` limits the walk to lit cells (a night walk).
 */
export function stepper(
  board: Board,
  who: Walker = 'person',
  lit?: ReadonlySet<number>
): (a: number, b: number) => boolean {
  const open = openGates(board);
  return (a, b) => {
    const cb = cellAt(board, b);
    if (who === 'sheep' && cb.struct === 'fence') return false;
    if (lit && !lit.has(b)) return false;
    return (
      (walkable(cb) || open.has(b)) &&
      bridgeAllows(cellAt(board, a), a, b, board.size) &&
      bridgeAllows(cb, b, a, board.size)
    );
  };
}

/** Whether a person can step from cell `a` to the neighbouring cell `b`. */
export function canStep(board: Board, a: number, b: number): boolean {
  return stepper(board)(a, b);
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
  fallbackScore: (i: number, depth: number) => number,
  next: (i: number) => number[] = (i) => neighbors(board.size, i)
): Route {
  const parent = new Map<number, number>();
  const depth = new Map<number, number>();
  const queue: number[] = [];
  for (const n of next(start)) {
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
    for (const n of next(cur)) {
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
 * Route of a person from one anchor to another. On success the path ends at
 * the destination; on failure it ends at the reachable cell nearest to it.
 * Two landings by the river follow each other in the path: that step is a
 * boat ride (`ridePath` gives the water between them). A `lit` walk keeps to
 * lit cells.
 */
export function walkRoute(
  board: Board,
  from: number,
  to: number,
  lit = false
): Route {
  const light = lit ? litCells(board) : undefined;
  const step = stepper(board, 'person', light);
  const reach = (i: number) =>
    neighbors(board.size, i).includes(to) &&
    bridgeAllows(cellAt(board, i), i, to, board.size);
  const score = (i: number, d: number) => manhattan(board.size, i, to) * 1000 + d;
  const direct = bfsRoute(board, from, step, reach, score);
  if (direct.ok) return { ok: true, path: [...direct.path, to] };
  // On foot it fails: ride Mario's boat once, from a landing reached on foot
  // to one it calls at later, then walk on. A ride shows in the path as a
  // step between two landings that do not touch.
  const stops = boatStops(board);
  let best: number[] | null = null;
  for (const a of stops) {
    const head = bfsRoute(board, from, step, (i) => i === a.cell, () => 0);
    if (!head.ok) continue;
    for (const b of rideTargets(stops, a.cell)) {
      if (light && !light.has(b)) continue; // a night rider lands on lit ground
      // bfsRoute never tests its start: a landing beside the goal is done.
      const tail = reach(b) ? { ok: true, path: [b] } : bfsRoute(board, b, step, reach, score);
      if (!tail.ok) continue;
      const path = [...head.path, ...tail.path, to];
      if (!best || path.length < best.length) best = path;
    }
  }
  if (best) return { ok: true, path: best };
  // No ride gets there. Still show the boat's part, so the player sees which
  // landing is wrong: ride to the next stop and stand there, stuck, or wait
  // on the landing when the boat goes nowhere from it.
  let tried: number[] | null = null;
  let waited: number[] | null = null;
  for (const a of stops) {
    const head = bfsRoute(board, from, step, (i) => i === a.cell, () => 0);
    if (!head.ok) continue;
    const b = rideTargets(stops, a.cell).find((c) => !light || light.has(c));
    if (b === undefined) {
      if (!waited || head.path.length < waited.length) waited = head.path;
      continue;
    }
    const path = [...head.path, b];
    if (!tried || head.path.length < tried.length) tried = path;
  }
  return { ok: false, path: tried ?? waited ?? direct.path };
}

/** Where a walk boards Mario's boat and gets off: its route's step between two landings that do not touch. */
export function rideOf(
  board: Board,
  path: readonly number[]
): { from: number; to: number } | null {
  for (let k = 1; k < path.length; k++)
    if (!neighbors(board.size, path[k - 1]!).includes(path[k]!))
      return { from: path[k - 1]!, to: path[k]! };
  return null;
}

/** What a landing's flag says: people board the boat here, or get off here. */
export type LandingRole = 'board' | 'alight';

/**
 * The landings the walks use, as walkRoute plays them: where each walker
 * boards and gets off, or the landing they wait on when the boat takes them
 * nowhere. A landing no walk uses has no role (its flag stays furled).
 */
export function landingRoles(
  board: Board,
  walks: readonly { from: string; to: string; lit?: boolean }[]
): Map<number, LandingRole> {
  const roles = new Map<number, LandingRole>();
  const stops = new Set(boatStops(board).map((s) => s.cell));
  for (const w of walks) {
    const route = walkRoute(board, parseCell(w.from, board.size), parseCell(w.to, board.size), w.lit === true);
    const ride = rideOf(board, route.path);
    if (ride) {
      roles.set(ride.from, 'board');
      if (roles.get(ride.to) !== 'board') roles.set(ride.to, 'alight');
    } else if (!route.ok && stops.has(route.path.at(-1)!)) roles.set(route.path.at(-1)!, 'board');
  }
  return roles;
}

/**
 * Where the walks cross fences: per fence cell, a mask of the world
 * directions (bit 0 row+1, 1 column+1, 2 row-1, 3 column-1) through which a
 * walker enters or leaves it. The fence shows its wicket there.
 */
export function fenceCrossings(
  board: Board,
  walks: readonly { from: string; to: string; lit?: boolean }[]
): Map<number, number> {
  const n = board.size;
  const dirOf = (i: number, j: number) => [n, 1, -n, -1].indexOf(j - i);
  const out = new Map<number, number>();
  for (const w of walks) {
    const { path } = walkRoute(board, parseCell(w.from, n), parseCell(w.to, n), w.lit === true);
    path.forEach((i, k) => {
      if (cellAt(board, i).struct !== 'fence') return;
      let m = out.get(i) ?? 0;
      for (const j of [path[k - 1], path[k + 1]]) {
        const d = j === undefined ? -1 : dirOf(i, j);
        if (d >= 0) m |= 1 << d;
      }
      out.set(i, m);
    });
  }
  return out;
}

/**
 * Route of the sheep from their fold toward `to`. They walk like people but
 * never pass a fence and never board a boat. The sheep goal holds when this
 * route fails.
 */
export function sheepRoute(board: Board, from: number, to: number): Route {
  const step = stepper(board, 'sheep');
  const route = bfsRoute(
    board,
    from,
    step,
    (i) =>
      neighbors(board.size, i).includes(to) &&
      bridgeAllows(cellAt(board, i), i, to, board.size),
    (i, d) => manhattan(board.size, i, to) * 1000 + d
  );
  return route.ok ? { ok: true, path: [...route.path, to] } : route;
}

/**
 * For a walk that fails: the shut cells on the cheapest route that would work
 * if they opened: uncarved stone walls (the pickaxe) and closed mill gates (a
 * turning mill beside them). A shut gate costs a little less than a wall, so
 * the gate a puzzle offers wins over breaking through. Empty when nothing shut
 * is in the way (a river with no bridge, a house in the way). The client
 * lights these cells up and names them.
 */
export function walkBlockers(board: Board, from: number, to: number): number[] {
  const WALL_COST = 50;
  const GATE_COST = 40;
  const step = stepper(board);
  const stops = boatStops(board);
  const gatesUp = openGates(board);
  const shutCost = (i: number): number => {
    const c = cellAt(board, i);
    if (c.base !== 'meadow') return 0;
    if (c.struct === 'wall' && !c.carved) return WALL_COST;
    if (c.struct === 'millgate' && !gatesUp.has(i)) return GATE_COST;
    return 0;
  };
  const isMasonry = (i: number): boolean => shutCost(i) > 0;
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
    const near = neighbors(board.size, cur);
    const rides = rideTargets(stops, cur);
    for (const n of [...near, ...rides]) {
      const masonry = isMasonry(n);
      if (!masonry && near.includes(n) && !step(cur, n)) continue;
      if (
        masonry &&
        !(
          bridgeAllows(cellAt(board, cur), cur, n, board.size) &&
          bridgeAllows(cellAt(board, n), n, cur, board.size)
        )
      )
        continue;
      const next = cost.get(cur)! + (masonry ? shutCost(n) : 1);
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

/**
 * A mill at `i` turns beside flowing water or right beside the spring itself
 * (Mario, 2026-12-18: the spring looks like water, so a mill beside it that
 * stands still reads as a bug). `flowing` is `flowDistances(board)`.
 */
export const millTurns = (
  board: Board,
  flowing: Map<number, number>,
  i: number
): boolean =>
  touchesFlow(board, flowing, i) ||
  neighbors(board.size, i).some((n) => cellAt(board, n).struct === 'spring');

export function checkGoal(board: Board, goal: Goal): boolean {
  const flowing = flowDistances(board);
  switch (goal.type) {
    case 'boat':
      return findStruct(board, new Set(['jetty'])).some((j) =>
        touchesFlow(board, flowing, j)
      );
    case 'mill':
      return findStruct(board, new Set(['millA', 'mill'])).some((m) =>
        millTurns(board, flowing, m)
      );
    case 'walk':
      return walkRoute(
        board,
        parseCell(goal.from, board.size),
        parseCell(goal.to, board.size),
        goal.lit === true
      ).ok;
    case 'sheep':
      return !sheepRoute(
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

/** A night puzzle: one of its goals is a lit walk. The scene shows dusk. */
export function isNight(p: Puzzle): boolean {
  return [p.main, ...p.stars].some((g) => g.type === 'walk' && g.lit === true);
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

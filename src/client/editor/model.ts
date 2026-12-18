// Pure data operations for the local puzzle editor.
// Never mutates the source Puzzle in place; returns a fresh Puzzle on each edit.

import {
  cellName,
  type Action,
  type AnchorKind,
  type Goal,
  type Ground,
  type LandscapeKind,
  type Puzzle,
  type Tool,
} from '../../shared/engine.ts';

export const ALL_TOOLS: readonly Tool[] = [
  'water',
  'bridge',
  'wall',
  'house',
  'tree',
  'mill',
  'landing',
  'fence',
  'lantern',
  'pickaxe',
];

export type StartPieceKind =
  | 'wall'
  | 'tree'
  | 'landing'
  | 'millgate'
  | LandscapeKind;

export type Brush =
  | { type: 'clear' }
  | { type: 'anchor'; kind: AnchorKind; who?: string }
  | { type: 'start'; kind: StartPieceKind }
  | { type: 'ground'; kind: Ground };

export type PaletteItem = {
  id: string;
  label: string;
  group: 'mode' | 'anchor' | 'piece' | 'ground';
  brush: Brush;
  swatch: string;
};

export const PALETTE_ITEMS: readonly PaletteItem[] = [
  {
    id: 'clear',
    label: 'Eraser',
    group: 'mode',
    brush: { type: 'clear' },
    swatch: '#e8dfd0',
  },
  {
    id: 'spring',
    label: 'Spring',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'spring' },
    swatch: '#4aa3c8',
  },
  {
    id: 'jetty',
    label: 'Jetty',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'jetty' },
    swatch: '#9c7853',
  },
  {
    id: 'home-mario',
    label: 'Mario Home',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'home', who: 'Mario' },
    swatch: '#c8664a',
  },
  {
    id: 'home-barb',
    label: 'Barb Home',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'home', who: 'Barb' },
    swatch: '#d9a441',
  },
  {
    id: 'bakery',
    label: 'Bakery',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'bakery' },
    swatch: '#d1824b',
  },
  {
    id: 'oak',
    label: 'Old Oak',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'oak' },
    swatch: '#4e7742',
  },
  {
    id: 'millA',
    label: "Barb's Mill",
    group: 'anchor',
    brush: { type: 'anchor', kind: 'millA', who: 'Barb' },
    swatch: '#b87a52',
  },
  {
    id: 'fold',
    label: 'Sheepfold',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'fold' },
    swatch: '#e9e2d4',
  },
  {
    id: 'garden',
    label: 'Garden',
    group: 'anchor',
    brush: { type: 'anchor', kind: 'garden' },
    swatch: '#7fa456',
  },
  {
    id: 'wall',
    label: 'Wall',
    group: 'piece',
    brush: { type: 'start', kind: 'wall' },
    swatch: '#a69888',
  },
  {
    id: 'millgate',
    label: 'Mill gate',
    group: 'piece',
    brush: { type: 'start', kind: 'millgate' },
    swatch: '#8f8172',
  },
  {
    id: 'landing',
    label: 'Landing',
    group: 'piece',
    brush: { type: 'start', kind: 'landing' },
    swatch: '#c9b79a',
  },
  {
    id: 'tree',
    label: 'Tree',
    group: 'piece',
    brush: { type: 'start', kind: 'tree' },
    swatch: '#587f4a',
  },
  {
    id: 'bush',
    label: 'Bush',
    group: 'piece',
    brush: { type: 'start', kind: 'bush' },
    swatch: '#789e52',
  },
  {
    id: 'boulder',
    label: 'Boulder',
    group: 'piece',
    brush: { type: 'start', kind: 'boulder' },
    swatch: '#7d756d',
  },
  {
    id: 'rock',
    label: 'Rock',
    group: 'ground',
    brush: { type: 'ground', kind: 'rock' },
    swatch: '#b5ab9e',
  },
  {
    id: 'reeds',
    label: 'Reeds',
    group: 'ground',
    brush: { type: 'ground', kind: 'reeds' },
    swatch: '#7c9a6e',
  },
];

export type ResolverReport = {
  ok: boolean;
  startMainMet: boolean;
  solvable: boolean;
  plans: number;
  layouts: number;
  capped: boolean;
  cap: number;
  slack: Tool[];
  rules: {
    plansMin: number;
    plansMax: number;
    layoutsMin: number;
    plansOk: boolean;
    layoutsOk: boolean;
    exactOk: boolean;
    startOk: boolean;
    allOk: boolean;
  };
  sampleSolution: Action[] | null;
  durationMs: number;
  error?: string;
};

export function clonePuzzle(p: Puzzle): Puzzle {
  return {
    ...p,
    anchors: p.anchors.map((a) => ({ ...a })),
    start: p.start.map((s) => ({ ...s })),
    ...(p.ground ? { ground: p.ground.map((g) => ({ ...g })) } : {}),
    set: { ...p.set },
    main: { ...p.main },
    stars: [{ ...p.stars[0] }, { ...p.stars[1] }, { ...p.stars[2] }],
    ...(p.hint ? { hint: { ...p.hint } } : {}),
  };
}

function remapGoalCell(goal: Goal, oldCell: string, newCell: string): Goal {
  if (goal.type === 'walk' || goal.type === 'sheep') {
    return {
      ...goal,
      from: goal.from === oldCell ? newCell : goal.from,
      to: goal.to === oldCell ? newCell : goal.to,
    };
  }
  if (goal.type === 'houses') {
    return {
      ...goal,
      home: goal.home === oldCell ? newCell : goal.home,
    };
  }
  return { ...goal };
}

/** Which anchor kinds a goal's cell reference may point at. */
function goalCellRefs(goal: Goal): { cell: string; kinds: readonly AnchorKind[] }[] {
  switch (goal.type) {
    case 'walk':
      return [
        { cell: goal.from, kinds: ['home'] },
        { cell: goal.to, kinds: ['home', 'bakery', 'millA', 'jetty', 'oak'] },
      ];
    case 'sheep':
      return [
        { cell: goal.from, kinds: ['fold'] },
        { cell: goal.to, kinds: ['garden'] },
      ];
    case 'houses':
      return [{ cell: goal.home, kinds: ['home'] }];
    default:
      return [];
  }
}

/**
 * Cells the goals point at that hold no anchor now, and that an anchor of
 * `kind` could belong to. After Eraser removes Mario's home the goals still
 * name its cell; this finds that cell again when the home is placed anew.
 */
function danglingCells(puzzle: Puzzle, kind: AnchorKind): string[] {
  const held = new Set(puzzle.anchors.map((a) => a.cell));
  const found = new Set<string>();
  for (const goal of [puzzle.main, ...puzzle.stars]) {
    for (const ref of goalCellRefs(goal)) {
      if (!held.has(ref.cell) && ref.kinds.includes(kind)) found.add(ref.cell);
    }
  }
  return [...found];
}

/**
 * Applies a brush to a board cell, returning a new Puzzle.
 * - `clear` removes any anchor, start piece, and ground on that cell.
 * - `ground` toggles/sets the cell's ground without removing a structure.
 * - `start` replaces any anchor or start piece on that cell.
 * - `anchor` replaces any anchor or start piece on that cell; if an anchor with
 *   the same `kind` and `who` already exists elsewhere, it is moved and any
 *   goal referencing its old cell is updated automatically. After Eraser, the
 *   goals still name the empty cell: when exactly one such cell fits the
 *   anchor's kind, the goals follow the new anchor there (with two erased
 *   homes it is unclear which is which, so nothing moves).
 */
export function applyBrush(
  puzzle: Puzzle,
  cellIndex: number,
  brush: Brush
): Puzzle {
  const ref = cellName(cellIndex, puzzle.size);
  const next = clonePuzzle(puzzle);
  const anchors = [...next.anchors];
  const start = [...next.start];
  const ground = [...(next.ground ?? [])];

  if (brush.type === 'clear') {
    const filteredGround = ground.filter((g) => g.cell !== ref);
    return {
      ...next,
      anchors: anchors.filter((a) => a.cell !== ref),
      start: start.filter((s) => s.cell !== ref),
      ...(filteredGround.length > 0 ? { ground: filteredGround } : { ground: [] }),
    };
  }

  if (brush.type === 'ground') {
    const existing = ground.find((g) => g.cell === ref);
    const others = ground.filter((g) => g.cell !== ref);
    const updated =
      existing && existing.kind === brush.kind
        ? others
        : [...others, { kind: brush.kind, cell: ref }];
    return { ...next, ground: updated };
  }

  if (brush.type === 'start') {
    return {
      ...next,
      anchors: anchors.filter((a) => a.cell !== ref),
      start: [...start.filter((s) => s.cell !== ref), { kind: brush.kind, cell: ref }],
    };
  }

  // Anchor brush: move existing matching anchor (same kind & who) if present.
  const prevMatch = anchors.find(
    (a) => a.kind === brush.kind && (a.who ?? undefined) === brush.who
  );
  const filteredAnchors = anchors.filter(
    (a) => a.cell !== ref && a !== prevMatch
  );
  filteredAnchors.push({
    kind: brush.kind,
    cell: ref,
    ...(brush.who ? { who: brush.who } : {}),
  });

  let main = next.main;
  let stars: [Goal, Goal, Goal] = [
    next.stars[0],
    next.stars[1],
    next.stars[2],
  ];
  const from = prevMatch
    ? prevMatch.cell
    : (() => {
        const orphans = danglingCells(next, brush.kind);
        return orphans.length === 1 ? orphans[0] : undefined;
      })();
  if (from !== undefined && from !== ref) {
    main = remapGoalCell(main, from, ref);
    stars = [
      remapGoalCell(stars[0], from, ref),
      remapGoalCell(stars[1], from, ref),
      remapGoalCell(stars[2], from, ref),
    ];
  }

  return {
    ...next,
    anchors: filteredAnchors,
    start: start.filter((s) => s.cell !== ref),
    main,
    stars,
  };
}

/** Adjusts a resource count in `puzzle.set` by `delta` (+1 or -1). */
export function adjustToolCount(
  puzzle: Puzzle,
  tool: Tool,
  delta: number
): Puzzle {
  const cur = puzzle.set[tool] ?? 0;
  const val = Math.max(0, Math.min(20, cur + delta));
  const nextSet: Partial<Record<Tool, number>> = {};
  for (const t of ALL_TOOLS) {
    const n = t === tool ? val : (puzzle.set[t] ?? 0);
    if (n > 0) nextSet[t] = n;
  }
  return { ...clonePuzzle(puzzle), set: nextSet };
}

export function puzzleSignature(p: Puzzle): string {
  const norm = {
    id: p.id,
    size: p.size,
    anchors: [...p.anchors].sort((a, b) => a.cell.localeCompare(b.cell)),
    start: [...p.start].sort((a, b) => a.cell.localeCompare(b.cell)),
    ground: [...(p.ground ?? [])].sort((a, b) => a.cell.localeCompare(b.cell)),
    set: ALL_TOOLS.reduce<Record<string, number>>((acc, t) => {
      const n = p.set[t] ?? 0;
      if (n > 0) acc[t] = n;
      return acc;
    }, {}),
    main: p.main,
    stars: p.stars,
  };
  return JSON.stringify(norm);
}

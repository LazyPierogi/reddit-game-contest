// What to teach, and when. Pure functions of the puzzle and the board, so they
// work the same on every day's puzzle and node can test them. The tour never
// solves a puzzle: it names the goal, the first tool that matters, and which
// cells that tool may legally use. Which of those cells is right stays open.

import {
  apply,
  canStep,
  check,
  clusterSize,
  findStruct,
  flowDistances,
  HOUSES,
  manhattan,
  millTurns,
  neighbors,
  parseCell,
  replay,
  targets,
  withdraw,
  walkBlockers,
  walkRoute,
  type Action,
  type Board,
  type GameState,
  type Goal,
  type Puzzle,
  type Result,
  type Tool,
} from '../../shared/engine.ts';
import { refusalHelp } from './content.ts';

/** Tunable pacing of the first session, in one place. */
export const INTRO = {
  /** Repeat a visible cue after a pause. */
  idleMs: 6000,
  /** After this many runs below the goal the tour hands over to the daily hint. */
  maxRetryRuns: 2,
  /** A gentle tool mask fades after this long (the message stays). */
  gentleMaskMs: 3600,
  /** Two refused moves within `windowMs` light the cells that would work for `spotMs`. */
  refusalRepeat: { count: 2, windowMs: 6000, spotMs: 3200 },
  /** One loop of the teaching hand. */
  handLoopMs: 2700,
  /** Cross-fade of the spotlight between two masks. */
  spotTweenMs: 300,
} as const;

/** A mask that lights more cells than this stops meaning anything. */
export const MAX_SPOT_CELLS = 10;

/** Tray order the tour falls back to when no tool matches the goal. */
const FALLBACK_TOOLS: readonly Tool[] = [
  'water',
  'house',
  'tree',
  'mill',
  'bridge',
  'pickaxe',
];

const KIND_SET = {
  spring: new Set(['spring'] as const),
  tree: new Set(['tree'] as const),
} as const;

function touchesAny(board: Board, i: number, of: ReadonlySet<number>): boolean {
  return neighbors(board.size, i).some((n) => of.has(n));
}

// ------------------------------------------------------------------ goal

/** The places a goal is about, for the objective spotlight. */
export function objectiveCells(p: Puzzle, board: Board, goal: Goal = p.main): number[] {
  const n = board.size;
  switch (goal.type) {
    case 'walk':
      return [parseCell(goal.from, n), parseCell(goal.to, n)];
    case 'boat':
      return findStruct(board, new Set(['spring', 'jetty']));
    case 'mill':
      return findStruct(board, new Set(['millA']));
    case 'houses':
      return [parseCell(goal.home, n)];
    case 'riverside':
      return findStruct(board, new Set(['home']));
    case 'forest':
      return [];
    case 'sheep':
      return [parseCell(goal.from, n), parseCell(goal.to, n)];
  }
}

/** The goal's own chip text is enough for the tour's headline. */
export function objectiveText(p: Puzzle): string {
  return `${p.main.text}.`;
}

// ------------------------------------------------------------------ tools

/** Tools the player can use today, in tray order. */
export function trayTools(p: Puzzle): Tool[] {
  return (Object.keys(p.set) as Tool[]).filter((t) => (p.set[t] ?? 0) > 0);
}

/**
 * The first tool that matters for today's main goal. A walker stopped by
 * stone starts with the pickaxe; every river goal starts with water.
 */
export function firstTool(p: Puzzle, board: Board): Tool {
  const have = new Set(trayTools(p));
  const goal = p.main;
  if (goal.type === 'walk' && have.has('pickaxe')) {
    const from = parseCell(goal.from, board.size);
    const to = parseCell(goal.to, board.size);
    const walls = walkBlockers(board, from, to).filter(
      (i) => board.cells[i]?.struct === 'wall'
    );
    if (!walkRoute(board, from, to).ok && walls.length > 0) return 'pickaxe';
  }
  if (goal.type === 'houses' && have.has('house')) return 'house';
  if (goal.type === 'forest' && have.has('tree')) return 'tree';
  if (have.has('water')) return 'water';
  return FALLBACK_TOOLS.find((t) => have.has(t)) ?? trayTools(p)[0] ?? 'water';
}

export type Focus = {
  /** Every cell the tool may use right now. */
  all: number[];
  /** The sensible starting cells among them. */
  cells: number[];
  /** The cells the mask cuts out: `cells`, or none when they would light up half the board. */
  spot: number[];
  /** What must exist before the tool has a place to go. */
  needs: 'river' | null;
};

/**
 * Legal cells for a tool, narrowed to where it starts to make sense: water
 * grows from the spring or the river, a mill and the riverside houses stand
 * beside flowing water, trees and houses begin next to their own kind.
 */
export function focusCells(p: Puzzle, state: GameState, tool: Tool): Focus {
  const board = state.board;
  const all = targets(p, state, tool);
  const flowing = new Set(flowDistances(board).keys());
  const spring = new Set(findStruct(board, KIND_SET.spring));
  const houses = new Set(findStruct(board, HOUSES));
  const trees = new Set(findStruct(board, KIND_SET.tree));
  const by = (near: ReadonlySet<number>) =>
    all.filter((i) => touchesAny(board, i, near));
  const orAll = (picked: number[]) => (picked.length > 0 ? picked : all);

  let cells = all;
  let needs: Focus['needs'] = null;
  switch (tool) {
    case 'water':
      cells = orAll(by(new Set([...flowing, ...spring])));
      // On a fresh river, avoid demonstrating a detour that can exhaust
      // the day's water before it reaches the destination (Two errands).
      if (flowing.size === 0 && (p.main.type === 'boat' || p.main.type === 'mill')) {
        const end = objectiveCells(p, board).find((i) => !spring.has(i));
        if (end !== undefined) {
          const distance = (i: number) => manhattan(board.size, i, end);
          const nearest = Math.min(...cells.map(distance));
          cells = cells.filter((i) => distance(i) === nearest);
        }
      }
      break;
    case 'mill':
      cells = by(flowing);
      if (cells.length === 0) needs = 'river';
      break;
    case 'house':
      cells = orAll(by(new Set([...flowing, ...houses])));
      break;
    case 'tree':
      cells = orAll(by(trees));
      break;
    default:
      break;
  }
  const spot = cells.length > 0 && cells.length <= MAX_SPOT_CELLS ? cells : [];
  return { all, cells, spot, needs };
}

/** One cell for the hand to point at: a legal start, never "the answer". */
export function demoCell(p: Puzzle, state: GameState, tool: Tool): number | null {
  const f = focusCells(p, state, tool);
  return f.cells[0] ?? f.all[0] ?? null;
}

// ------------------------------------------------------------------ preview

export type Preview = { ok: boolean; text: string };

const actionFor = (tool: Tool, cell: number): Action =>
  tool === 'pickaxe'
    ? { t: 'strike', cell }
    : { t: 'place', tool, cell };

/**
 * What a piece would do if it landed on `cell`, in one short line. Used for
 * hover (mouse) and drag (touch) previews. Refusals come with their remedy.
 */
export function previewFor(
  p: Puzzle,
  state: GameState,
  tool: Tool,
  cell: number
): Preview | null {
  const action = actionFor(tool, cell);
  const refusal = check(p, state, action);
  if (refusal) {
    const text = refusalHelp(refusal, tool);
    return text ? { ok: false, text } : null;
  }
  if (tool === 'water') return null;
  const next = apply(p, state, action).board;
  const flowing = flowDistances(next);
  const wet = touchesAny(next, cell, new Set(flowing.keys()));
  switch (tool) {
    case 'bridge':
      return { ok: true, text: 'People cross here, and step on and off at the two ends.' };
    case 'house': {
      const group = clusterSize(next, HOUSES, cell);
      const bank = wet ? 'On the riverbank. ' : '';
      return {
        ok: true,
        text: `${bank}${group > 1 ? `Touches ${group - 1} other house${group > 2 ? 's' : ''}.` : 'Stands alone.'}`.trim(),
      };
    }
    case 'tree': {
      const group = clusterSize(next, KIND_SET.tree, cell);
      return {
        ok: true,
        text: group > 1 ? `A grove of ${group}.` : 'A lone tree. Plant beside another to grow a grove.',
      };
    }
    case 'mill':
      return millTurns(next, flowing, cell)
        ? { ok: true, text: 'Will turn: it touches flowing water or the spring.' }
        : { ok: true, text: 'Will stand still: no flowing water beside it yet.' };
    case 'pickaxe':
      return state.board.cells[cell]?.base === 'water'
        ? { ok: true, text: 'Opens an arch: the river runs under it.' }
        : { ok: true, text: 'Opens a gate: people walk through.' };
    default:
      return { ok: true, text: '' };
  }
}

// ------------------------------------------------------------------ intro

/** Only a newly placed water tile under uncarved, actionable masonry. */
export function archTarget(p: Puzzle, state: GameState, placed?: Action): number | null {
  if (placed?.t !== 'place' || placed.tool !== 'water') return null;
  const cell = placed.cell;
  return check(p, state, { t: 'strike', cell }) === null ? cell : null;
}

export type IntroFacts = {
  /** The tour has neither finished nor been skipped. */
  active: boolean;
  /** The player tapped "Next" on the goal, or resumed a board in progress. */
  objectiveSeen: boolean;
  /** Pieces and carvings on the board. */
  placed: number;
  tool: Tool | null;
  busy: boolean;
  mainMet: boolean;
};

export type IntroStep =
  | 'off'
  | 'objective'
  | 'pick'
  | 'place'
  | 'free'
  | 'run'
  | 'running';

/** The step the first session is in, derived from facts so undo and reloads just work. */
export function introStep(f: IntroFacts): IntroStep {
  if (!f.active) return 'off';
  if (f.busy) return 'running';
  if (f.placed === 0) {
    if (f.tool) return 'place';
    return f.objectiveSeen ? 'pick' : 'objective';
  }
  return f.mainMet ? 'run' : 'free';
}

export type BlockedExit = { who: string; cells: number[] };

/** A walker stuck at home needs a first step, even if the full route still fails. */
export function blockedExit(
  puzzle: Puzzle,
  board: Board,
  actions: readonly Action[]
): BlockedExit | null {
  for (const goal of [puzzle.main, ...puzzle.stars]) {
    if (goal.type !== 'walk') continue;
    const home = parseCell(goal.from, board.size);
    const exits = neighbors(board.size, home);
    if (exits.some((cell) => canStep(board, home, cell))) continue;
    // Use the same one-tap withdrawal as the board. A fixed prop, or a
    // bridge that would leave water behind, is not a useful suggestion.
    const cells = exits.filter((cell) => {
      const taken = withdraw(puzzle, actions, cell);
      return taken && canStep(replay(puzzle, taken.actions).state.board, home, cell);
    });
    if (cells.length) return { who: board.cells[home]?.who ?? 'The walker', cells };
  }
  return null;
}

export type Outcome = 'perfect' | 'stars-left' | 'retry';

export function outcomeOf(result: Result): Outcome {
  if (!result.main) return 'retry';
  return result.stars.every(Boolean) ? 'perfect' : 'stars-left';
}

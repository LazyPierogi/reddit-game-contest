import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  apply,
  check,
  evaluate,
  replay,
  startState,
  targets,
  type Action,
  type Puzzle,
  type Refusal,
  type Tool,
} from '../../shared/engine.ts';
import { PUZZLES } from '../../shared/puzzles.ts';
import {
  doText,
  noTargetsHelp,
  refusalHelp,
  TOOL_LABEL,
  TOOL_LESSON,
} from './content.ts';
import {
  archTarget,
  blockedExit,
  demoCell,
  firstTool,
  focusCells,
  introStep,
  MAX_SPOT_CELLS,
  objectiveCells,
  outcomeOf,
  previewFor,
  trayTools,
  type IntroFacts,
} from './plan.ts';

const TRAY_TOOLS: Tool[] = [
  'water',
  'bridge',
  'house',
  'tree',
  'mill',
  'pickaxe',
];
const REFUSALS: Refusal[] = [
  'out-of-board',
  'none-left',
  'occupied',
  'anchor',
  'needs-meadow',
  'needs-water',
  'needs-banks',
  'jetty-bank',
  'dry-ground',
  'no-building',
  'not-masonry',
  'already-carved',
];

const actionFor = (tool: Tool, cell: number): Action =>
  tool === 'pickaxe' ? { t: 'strike', cell } : { t: 'place', tool, cell };

describe('tour content', () => {
  it('teaches all six tray tools, in words and in a gesture', () => {
    const used = new Set(PUZZLES.flatMap((p) => trayTools(p)));
    for (const tool of TRAY_TOOLS)
      assert.ok(used.has(tool), `${tool} appears in a puzzle`);
    for (const tool of TRAY_TOOLS) {
      assert.ok(TOOL_LESSON[tool].rule.length > 10, tool);
      assert.ok(TOOL_LESSON[tool].limit.length > 5, tool);
      assert.ok(doText(tool).includes('glowing'), tool);
      assert.ok(TOOL_LABEL[tool].length > 0);
    }
  });

  it('answers every refusal with a remedy (except out-of-board, which is silent)', () => {
    for (const refusal of REFUSALS) {
      for (const tool of TRAY_TOOLS) {
        const text = refusalHelp(refusal, tool);
        if (refusal === 'out-of-board') assert.equal(text, '');
        else assert.ok(text.length > 15, `${refusal}/${tool}`);
      }
    }
    assert.ok(refusalHelp('none-left', 'water').includes('Undo'));
  });

  it('says what to do when a tool has nowhere to go', () => {
    for (const tool of TRAY_TOOLS) assert.ok(noTargetsHelp(tool).length > 15);
  });
});

describe('the tour on every daily puzzle', () => {
  it('covers the five main goal types across the sixteen days', () => {
    const types = new Set(PUZZLES.map((p) => p.main.type));
    assert.deepEqual(
      [...types].sort(),
      ['boat', 'mill', 'riverside', 'sheep', 'walk']
    );
    assert.equal(PUZZLES.length, 16);
  });

  for (const p of PUZZLES) {
    describe(`puzzle ${p.id} (${p.main.type})`, () => {
      const state = startState(p);

      it('names a first tool from the tray that has somewhere to go', () => {
        const tool = firstTool(p, state.board);
        assert.ok(trayTools(p).includes(tool), `${tool} is in today's set`);
        const focus = focusCells(p, state, tool);
        assert.ok(focus.all.length > 0, 'legal cells exist');
        assert.ok(focus.cells.length > 0, 'a starting set exists');
        assert.equal(focus.needs, null);
        assert.notEqual(demoCell(p, state, tool), null);
      });

      it('highlights only cells the engine allows', () => {
        for (const tool of trayTools(p)) {
          const legal = new Set(targets(p, state, tool));
          const focus = focusCells(p, state, tool);
          for (const c of focus.all) assert.ok(legal.has(c));
          for (const c of focus.cells)
            assert.ok(legal.has(c), `${tool} focus ${c}`);
          for (const c of focus.spot) assert.ok(focus.cells.includes(c));
          assert.ok(focus.spot.length <= MAX_SPOT_CELLS);
          for (const c of focus.cells)
            assert.equal(check(p, state, actionFor(tool, c)), null);
        }
      });

      it('never earns the stars with its first step', () => {
        // A walk goal can be met by one gate, so the main goal may already be
        // within reach of the first tool. The bonus stars never are.
        const tool = firstTool(p, state.board);
        const cell = demoCell(p, state, tool)!;
        const next = apply(p, state, actionFor(tool, cell));
        assert.equal(evaluate(p, next.board).stars.every(Boolean), false);
      });

      it('lights the places the main goal is about', () => {
        const cells = objectiveCells(p, state.board);
        if (p.main.type === 'forest') assert.equal(cells.length, 0);
        else assert.ok(cells.length >= 1, 'something to point at');
        for (const c of cells)
          assert.ok(c >= 0 && c < state.board.cells.length);
      });

      it('keeps legal water cells quiet and previews other tools', () => {
        for (const tool of trayTools(p)) {
          for (let i = 0; i < state.board.cells.length; i++) {
            const preview = previewFor(p, state, tool, i);
            const refusal = check(p, state, actionFor(tool, i));
            if (refusal === null && tool === 'water') assert.equal(preview, null);
            else if (refusal === null) assert.ok(preview?.ok, `${tool}@${i}`);
            else if (preview) assert.equal(preview.ok, false);
          }
        }
      });
    });
  }

  it('starts with the pickaxe where stone stands between a walker and the goal', () => {
    for (const p of PUZZLES.filter(
      (q) => q.main.type === 'walk' && (q.set.pickaxe ?? 0) > 0
    )) {
      assert.equal(
        firstTool(p, startState(p).board),
        'pickaxe',
        `puzzle ${p.id}`
      );
    }
  });

  it('starts with water for every river goal', () => {
    for (const p of PUZZLES.filter((q) => q.main.type !== 'walk')) {
      assert.equal(
        firstTool(p, startState(p).board),
        'water',
        `puzzle ${p.id}`
      );
    }
  });

  it('falls back to a tool in the tray when the set has no water', () => {
    const noWater: Puzzle = { ...PUZZLES[1]!, set: { house: 2, tree: 1 } };
    assert.equal(firstTool(noWater, startState(noWater).board), 'house');
  });
});

describe('blocked home exits', () => {
  const tree = (cell: number): Action => ({ t: 'place', tool: 'tree', cell });
  const water = (cell: number): Action => ({ t: 'place', tool: 'water', cell });
  function exit(puzzle: Puzzle, actions: Action[]) {
    const run = replay(puzzle, actions);
    assert.equal(run.invalidAt, null);
    return blockedExit(puzzle, run.state.board, actions);
  }

  it('only prompts when all three of Mario’s exits are blocked', () => {
    const puzzle = PUZZLES[2]!;
    const actions = [tree(5), tree(11), tree(15)];
    const blocked = exit(puzzle, actions);
    assert.equal(blocked?.who, 'Mario');
    assert.deepEqual(new Set(blocked?.cells), new Set([5, 11, 15]));
    for (const removed of actions)
      assert.equal(exit(puzzle, actions.filter((a) => a !== removed)), null);
  });

  it('excludes the fixed spring beside Barb and ignores a wall farther away', () => {
    const puzzle = PUZZLES[7]!;
    assert.equal(exit(puzzle, []), null);
    const blocked = exit(puzzle, [water(7), water(2)]);
    assert.equal(blocked?.who, 'Barb');
    assert.deepEqual(new Set(blocked?.cells), new Set([7, 2]));
  });

  it('also checks a bonus walk', () => {
    const blocked = exit(PUZZLES[0]!, [tree(3), tree(9)]);
    assert.equal(blocked?.who, 'Barb');
  });
});

describe('focus and preview rules', () => {
  const p = PUZZLES[0]!;

  it('teaches an arch only on a fresh water drop under carvable stone', () => {
    const water = { t: 'place', tool: 'water', cell: 12 } as const;
    {
      const puzzle = { ...p, start: [{ kind: 'wall' as const, cell: 'C3' }] };
      const wet = apply(puzzle, startState(puzzle), water);
      assert.equal(archTarget(puzzle, wet, water), 12);
      assert.equal(archTarget(puzzle, wet), null); // Undo or restore
      const carved = apply(puzzle, wet, { t: 'strike', cell: 12 });
      assert.equal(archTarget(puzzle, carved, water), null);
      const empty = { ...puzzle, set: { ...puzzle.set, pickaxe: 0 } };
      assert.equal(archTarget(empty, wet, water), null);
    }
    const open = { ...water, cell: 7 };
    assert.equal(archTarget(p, apply(p, startState(p), open), open), null);
  });

  it('starts water at the spring, and a mill only once a river runs', () => {
    const state = startState(p);
    const water = focusCells(p, state, 'water');
    assert.ok(
      water.cells.every((c) => Math.abs(c - 2) <= 5),
      'near the spring A3'
    );
    assert.ok(
      water.cells.length < water.all.length,
      'narrowed from every meadow cell'
    );
    const mill = focusCells(p, state, 'mill');
    assert.equal(mill.needs, 'river');
    assert.deepEqual(mill.spot, []);
    const wet = apply(p, state, { t: 'place', tool: 'water', cell: 7 });
    assert.equal(wet.board.cells[7]!.base, 'water');
    assert.equal(focusCells(p, wet, 'mill').needs, null);
  });

  it('keeps the lesson visible over every legal water target', () => {
    const state = startState(p);
    for (const cell of [7, 12, 6]) { // linked, under stone, isolated
      assert.equal(previewFor(p, state, 'water', cell), null);
    }
  });

  it('previews a refusal in plain words', () => {
    const state = startState(p);
    const anchor = previewFor(p, state, 'water', 2)!; // the spring itself
    assert.equal(anchor.ok, false);
    assert.ok(anchor.text.includes('belongs to the scene'));
    const pick = previewFor(p, state, 'pickaxe', 0)!;
    assert.equal(pick.ok, false);
    assert.ok(pick.text.includes('only carves stone'));
  });

  it('describes a pickaxe strike by what it opens', () => {
    const state = startState(p);
    const gate = previewFor(p, state, 'pickaxe', 10)!; // C1, a wall on meadow
    assert.ok(gate.ok && gate.text.includes('gate'));
    const wet = apply(p, state, { t: 'place', tool: 'water', cell: 12 });
    const arch = previewFor(p, wet, 'pickaxe', 12)!;
    assert.ok(arch.ok && arch.text.includes('arch'));
  });
});

describe('first-session steps', () => {
  const base: IntroFacts = {
    active: true,
    objectiveSeen: false,
    placed: 0,
    tool: null,
    busy: false,
    mainMet: false,
  };
  const step = (over: Partial<IntroFacts>) => introStep({ ...base, ...over });

  it('walks goal, piece, place, run', () => {
    assert.equal(step({}), 'objective');
    assert.equal(step({ objectiveSeen: true }), 'pick');
    assert.equal(step({ objectiveSeen: true, tool: 'water' }), 'place');
    assert.equal(step({ objectiveSeen: true, placed: 1 }), 'free');
    assert.equal(step({ objectiveSeen: true, placed: 2 }), 'free');
  });

  it('teaches the tool a player picked, even before the goal was read', () => {
    assert.equal(step({ tool: 'house' }), 'place');
  });

  it('offers Bring to life only for the main goal, even on the first move', () => {
    assert.equal(
      step({ objectiveSeen: true, placed: 1, mainMet: true }),
      'run'
    );
    assert.equal(
      step({ objectiveSeen: true, placed: 5, tool: 'water' }),
      'free'
    );
  });

  it('is silent during a run and once the tour is over', () => {
    assert.equal(step({ busy: true, placed: 3 }), 'running');
    assert.equal(step({ active: false, placed: 3 }), 'off');
  });

  it('adapts to saved progress and undo (derived, not stored)', () => {
    // Undoing a winning move returns to quiet building.
    assert.equal(
      step({ objectiveSeen: true, placed: 3, mainMet: true }),
      'run'
    );
    assert.equal(step({ objectiveSeen: true, placed: 2 }), 'free');
    // Undo back to nothing: the piece step again, not the goal.
    assert.equal(step({ objectiveSeen: true, placed: 0 }), 'pick');
  });

  it('ranks outcomes', () => {
    assert.equal(
      outcomeOf({ main: false, stars: [true, true, true] }),
      'retry'
    );
    assert.equal(
      outcomeOf({ main: true, stars: [true, false, false] }),
      'stars-left'
    );
    assert.equal(
      outcomeOf({ main: true, stars: [true, true, true] }),
      'perfect'
    );
  });
});

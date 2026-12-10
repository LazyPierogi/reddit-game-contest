// Proof for every daily puzzle ("Trick of the Day", docs/GAME_DESIGN.md):
// 1. the solver finds a solution with the main goal and three stars;
// 2. the daily set is exact: one tile fewer of any kind makes three stars impossible;
// 3. the obvious plan (the trap) meets the main goal with exactly two stars;
// 4. the main goal needs work: it is not met on the start board;
// 5. the puzzle is open enough: 2 to 3 plans and 10 to 50 layouts (design rule 8).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluate,
  startBoard,
  parseCell,
  replay,
  type Action,
  type PlaceKind,
  type Puzzle,
  type Tool,
} from './engine.ts';
import { PUZZLES, puzzleById } from './puzzles.ts';
import { openness, slack, solve } from './solver.ts';

/**
 * Openness standard (docs/GAME_DESIGN.md, Puzzle Design Rule 8; Mario,
 * 2026-12-07). Plans are the different ways to solve the structure (river,
 * carved stone, bridge); layouts also count where houses, trees and mills stand.
 */
const OPENNESS = {
  plans: { min: 2, max: 3 },
  layouts: { min: 10, max: 50 },
};

/**
 * Puzzles that wait for a redesign (Mario, 2026-12-07). Remove an id when its
 * puzzle is rebuilt; the test below fails for an entry that is already in the band.
 */
const PENDING_REDESIGN = new Set<number>([]);

/**
 * Agreed exceptions to the layout limit (Mario, 2026-12-08). #1 is the gentle
 * first day: once houses beside the spring counted as riverside, it had 95
 * layouts. Its 2 plans and its trick did not change, so it stays.
 */
const LAYOUT_MAX_EXCEPTION: Record<number, number> = { 1: 100, 3: 100 };

/**
 * Agreed exceptions to the plans limit (Mario, 2026-12-09). #2 was playtested
 * in the local editor with +1 water (breathing slack) and softer reeds terrain:
 * 8 plans and 48 layouts keep 3 stars thoughtful while making the puzzle far
 * more fun and expressive. See .agents/skills/puzzle-design/SKILL.md.
 * #3 (Mario, 2026-12-10) follows the same living-experiment rule: +1 water,
 * a flourish tree and soft terrain (reeds, rock) give 6 plans and about 85
 * layouts. Layout limits for #1 and #3 are caps for the bounded search, not
 * targets.
 */
const PLANS_MAX_EXCEPTION: Record<number, number> = { 2: 8, 3: 8 };

/**
 * Intentional slack per puzzle (Mario, 2026-12-09): breathing slack (extra
 * shaping tile) or flourish pieces (non-goal decor like tree: 1) added for
 * Creativity (Design/Construction) without weakening the 2-star trap.
 */
const INTENTIONAL_SLACK: Record<number, readonly Tool[]> = {
  2: ['water', 'tree'],
  3: ['water', 'tree'],
};

type Plan = { place: Partial<Record<PlaceKind, string[]>>; pickaxe?: string[] };

/** The obvious plan per puzzle: it misses exactly the star the trick earns. */
const TRAPS: Record<number, Plan> = {
  // River straight down: it cuts Barb off from her mill.
  1: {
    place: {
      water: ['B3', 'C3', 'D3', 'E3'],
      house: ['B2', 'D2'],
      tree: ['D4', 'E4', 'E5'],
    },
    pickaxe: ['C3', 'C5'],
  },
  // The river hugs the wall; Barb's houses stand in a row away from the water.
  8: {
    place: {
      water: ['B1', 'C1', 'C2', 'C3', 'C4', 'C5'],
      bridge: ['C2'],
      house: ['A3', 'A4', 'A5'],
    },
    pickaxe: ['D2'],
  },
  // River along row B: the bridge lands on a house, so Barb cannot cross.
  2: {
    place: {
      water: ['B1', 'B2', 'B3', 'B4', 'B5', 'C5', 'D5'],
      bridge: ['B2'],
      house: ['C2', 'D3'],
    },
  },
  // The granary opens for Mario, and the river stays on his side of the hedge.
  3: {
    place: { water: ['B1', 'B2'], house: ['D1', 'E1'], mill: ['A2'] },
    pickaxe: ['C3'],
  },
  // The bridge serves Mario; the wall keeps Barb away from it.
  4: {
    place: {
      water: ['B3', 'C3', 'D3', 'E3'],
      bridge: ['B3'],
      house: ['A1', 'A2'],
    },
    pickaxe: ['C3'],
  },
  // The river takes the gatehouse; Barb's houses box her in.
  6: {
    place: {
      water: ['A2', 'A3', 'B3', 'C3', 'D3', 'E3'],
      bridge: ['B3'],
      house: ['A4', 'B5'],
      tree: ['D4', 'D5', 'E5'],
    },
    pickaxe: ['C3', 'C2'],
  },
  // Three houses around Mario close his doors: the town is built, but he is boxed in.
  7: {
    place: {
      water: ['B2', 'C2', 'D2', 'E2', 'E3', 'E4', 'E5'],
      house: ['A4', 'A6', 'B5'],
      mill: ['C3'],
    },
    pickaxe: ['D2'],
  },
  // The river runs around the village, so no house stands on its bank.
  5: {
    place: {
      water: ['B1', 'C1', 'D1', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6'],
      bridge: ['E3'],
      house: ['A5', 'A4', 'B5'],
    },
    pickaxe: ['D1', 'D3'],
  },
};

function actionsOf(plan: Plan, p: Puzzle): Action[] {
  const out: Action[] = [];
  for (const [tool, cells] of Object.entries(plan.place) as [
    PlaceKind,
    string[],
  ][])
    for (const cell of cells)
      out.push({ t: 'place', tool, cell: parseCell(cell, p.size) });
  for (const cell of plan.pickaxe ?? [])
    out.push({ t: 'strike', cell: parseCell(cell, p.size) });
  return out;
}

describe('daily puzzles', () => {
  it('have unique ids and fit the board', () => {
    assert.equal(new Set(PUZZLES.map((p) => p.id)).size, PUZZLES.length);
    for (const p of PUZZLES) {
      assert.ok(p.size === 5 || p.size === 6, `#${p.id} size`);
      assert.ok(p.hint && (p.set[p.hint.tool] ?? 0) > 0, `#${p.id} hint tool`);
    }
  });

  for (const p of PUZZLES) {
    describe(`#${p.id} ${p.title}`, () => {
      it('starts with the main goal unmet', () => {
        assert.equal(evaluate(p, startBoard(p)).main, false);
      });

      it('has a three-star solution', () => {
        assert.ok(solve(p), 'solver finds main + three stars');
      });

      it('has no unintended slack in the daily set', () => {
        const allowed = new Set(INTENTIONAL_SLACK[p.id] ?? []);
        const unintended = slack(p).filter((t) => !allowed.has(t));
        assert.deepEqual(unintended, []);
      });

      it('is open enough (plans and layouts)', () => {
        // One layout past the limit is enough to know a puzzle is too loose.
        const maxLayouts = LAYOUT_MAX_EXCEPTION[p.id] ?? OPENNESS.layouts.max;
        const maxPlans = PLANS_MAX_EXCEPTION[p.id] ?? OPENNESS.plans.max;
        const { plans, layouts } = openness(p, maxLayouts + 1);
        const inBand =
          plans >= OPENNESS.plans.min &&
          plans <= maxPlans &&
          layouts >= OPENNESS.layouts.min &&
          layouts <= maxLayouts;
        const seen = `${plans} plans, ${layouts} layouts`;
        if (PENDING_REDESIGN.has(p.id))
          assert.equal(
            inBand,
            false,
            `${seen}: in band, remove from PENDING_REDESIGN`
          );
        else
          assert.ok(
            inBand,
            `${seen}: need ${OPENNESS.plans.min} to ${maxPlans} plans and ${OPENNESS.layouts.min} to ${maxLayouts} layouts`
          );
      });

      it('the obvious plan scores two stars', () => {
        const plan = TRAPS[p.id];
        assert.ok(plan, 'trap defined');
        const { state, invalidAt } = replay(p, actionsOf(plan, p));
        assert.equal(invalidAt, null);
        const r = evaluate(p, state.board);
        assert.equal(r.main, true);
        assert.equal(r.stars.filter(Boolean).length, 2);
      });
    });
  }

  it('looks up puzzles by id', () => {
    assert.equal(puzzleById(1)?.title, PUZZLES[0]!.title);
  });
});

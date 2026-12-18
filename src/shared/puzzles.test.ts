// Proof for every daily puzzle ("Trick of the Day", docs/GAME_DESIGN.md):
// 1. the solver finds a solution with the main goal and three stars;
// 2. the obvious plan (the trap) meets the main goal with exactly two stars;
// 3. the main goal needs work: it is not met on the start board;
// 4. the puzzle is open enough: 3 to 10 plans and at least 10 layouts (design
//    rule 8). Slack (a spare tile) is allowed; the trap proves it does not make
//    3 stars easy.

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
} from './engine.ts';
import { PUZZLES, puzzleById } from './puzzles.ts';
import { openness, solve } from './solver.ts';

/**
 * Openness standard (docs/GAME_DESIGN.md, Puzzle Design Rule 8; Mario,
 * 2026-12-17). Plans are the different ways to solve the structure (river,
 * carved stone, bridge); layouts also count where houses, trees and mills
 * stand. Plans: 3 to 10, more is too loose. Layouts: at least 10, no upper
 * limit. The trap below keeps 3 stars thoughtful. The search stops at
 * `SEARCH_CAP` layouts so the test stays fast; a puzzle that reaches it is
 * far too loose and fails.
 */
const OPENNESS = {
  plans: { min: 3, max: 10 },
  layouts: { min: 10 },
};
const SEARCH_CAP = 5_000;

/**
 * Week 1 puzzles built under the old 2 to 3 plans standard that keep 2 plans
 * (Mario, 2026-12-17: new puzzles move within 3 to 10; these stay as they are
 * until he reworks them). Remove an id when its puzzle reaches 3 plans.
 */
const PLANS_MIN_EXCEPTION: Record<number, number> = { 1: 2, 4: 2, 5: 2 };

/**
 * Puzzles that wait for a redesign (Mario, 2026-12-07). Remove an id when its
 * puzzle is rebuilt; the test below fails for an entry that is already above
 * the floor.
 */
const PENDING_REDESIGN = new Set<number>([]);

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
  // The shortest river to the mill runs down the wall beside the spring and
  // along the bakery's street: it cuts Barb off from the bakery.
  6: {
    place: {
      water: ['A2', 'B2', 'C2', 'D2', 'D3', 'D4'],
      house: ['A3', 'A4'],
      tree: ['B3', 'B4', 'B5'],
    },
    pickaxe: ['C2'],
  },
  // The river takes the gate in the wall straight to the jetty; the town is
  // built, but Mario is boxed in and cannot reach the bakery.
  7: {
    place: {
      water: ['B2', 'C2', 'C3', 'D3', 'E3', 'E4', 'E5', 'E6'],
      house: ['A4', 'A6', 'B4'],
      mill: ['B3'],
    },
    pickaxe: ['D3'],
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
  // Week 2. One river cell (B4) feeds the gate's mill; the houses stay away from the water.
  9: {
    place: {
      water: ['B4'],
      mill: ['C4'],
      house: ['A1', 'A2'],
      tree: ['D1', 'E1', 'D2'],
    },
  },
  // The river runs straight down; the landings sit across from each other and the houses stay at home.
  10: {
    place: {
      water: ['B4', 'C4', 'D4'],
      landing: ['C3', 'C5'],
      house: ['C1', 'A1'],
    },
  },
  // A house closes the gap in the river's wall, and shuts Barb out with the sheep.
  11: {
    place: { water: ['B3', 'C3', 'D3'], mill: ['B2'], house: ['E3'] },
  },
  // The houses light the walk and one lantern fills the gap, but no mill stands by the river.
  12: {
    place: { water: ['B5', 'B4'], house: ['B2', 'B3'], lantern: ['D3'] },
  },
  // A short river brings the boat to the jetty and the houses stand by Mario's;
  // no mill turns, so the gates stay shut and Mario cannot walk to the bakery.
  13: { place: { water: ['A3', 'A4'], house: ['B3', 'B4'] } },
  // The bridge serves Mario; Barb gets no landings.
  14: {
    place: {
      water: ['B4', 'C4', 'C3', 'D3', 'E3', 'F3'],
      bridge: ['B4'],
      house: ['D1'],
    },
  },
  // The gate opens and nothing stops the flock.
  15: {
    place: { water: ['A5', 'A4', 'B4'], mill: ['C4'], house: ['B5', 'B6'] },
  },
  // A short river and a lit walk on foot; the boat never reaches the jetty.
  16: {
    place: {
      water: ['B3'],
      mill: ['B2'],
      house: ['D1', 'B1'],
      lantern: ['C3'],
    },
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

      it('is open enough (plans and layouts)', () => {
        const { plans, layouts, capped } = openness(p, SEARCH_CAP);
        const minPlans = PLANS_MIN_EXCEPTION[p.id] ?? OPENNESS.plans.min;
        const inBand =
          !capped &&
          plans >= minPlans &&
          plans <= OPENNESS.plans.max &&
          layouts >= OPENNESS.layouts.min;
        const seen = `${plans} plans, ${layouts} layouts${capped ? ' (search cap reached)' : ''}`;
        if (PENDING_REDESIGN.has(p.id))
          assert.equal(
            inBand,
            false,
            `${seen}: in the standard, remove from PENDING_REDESIGN`
          );
        else
          assert.ok(
            inBand,
            `${seen}: need ${minPlans} to ${OPENNESS.plans.max} plans and at least ${OPENNESS.layouts.min} layouts`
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

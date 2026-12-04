// Proof for every daily puzzle ("Trick of the Day", docs/GAME_DESIGN.md):
// 1. the solver finds a solution with the main goal and three stars;
// 2. the daily set is exact: one tile fewer of any kind makes three stars impossible;
// 3. the obvious plan (the trap) meets the main goal with exactly two stars.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluate,
  parseCell,
  replay,
  type Action,
  type PlaceKind,
  type Puzzle,
} from './engine.ts';
import { PUZZLES, puzzleById } from './puzzles.ts';
import { slack, solve } from './solver.ts';

type Plan = { place: Partial<Record<PlaceKind, string[]>>; pickaxe?: string[] };

/** The obvious plan per puzzle: it misses exactly the star the trick earns. */
const TRAPS: Record<number, Plan> = {
  1: {
    place: {
      water: ['B2', 'C2', 'D2', 'D3', 'E3'],
      house: ['B1', 'D1'],
      mill: ['C3'],
    },
  },
  2: {
    place: {
      water: ['B3', 'C3', 'D3', 'E3'],
      house: ['B2', 'D2'],
      tree: ['D4', 'E4', 'E5'],
    },
    pickaxe: ['C3', 'C5'],
  },
  3: {
    place: {
      water: ['B1', 'B2', 'B3', 'B4', 'B5', 'C5', 'D5'],
      bridge: ['B4'],
      house: ['C2', 'C4'],
    },
  },
  4: {
    place: { water: ['B3', 'C3', 'D3'], house: ['B1', 'D1'], mill: ['C2'] },
    pickaxe: ['C3'],
  },
  5: {
    place: { water: ['B3', 'C3', 'D3'], bridge: ['B3'], house: ['A1', 'A2'] },
  },
  6: {
    place: {
      water: ['B1', 'B2', 'B3', 'C3', 'D3', 'D4', 'D5'],
      house: ['B5', 'B4'],
      mill: ['A2'],
    },
    pickaxe: ['C3'],
  },
  7: {
    place: {
      water: ['B2', 'C2', 'D2', 'E2', 'E3', 'F3', 'F4'],
      house: ['A6', 'B5', 'B6'],
      mill: ['C3'],
    },
    pickaxe: ['D2'],
  },
  8: {
    place: {
      water: ['B1', 'C1', 'C2', 'D2', 'E2', 'F2', 'F3', 'F4', 'F5'],
      house: ['B6', 'B5', 'B4'],
      mill: ['B2'],
    },
    pickaxe: ['D2'],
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
      it('has a three-star solution', () => {
        assert.ok(solve(p), 'solver finds main + three stars');
      });

      it('has an exact daily set', () => {
        assert.deepEqual(slack(p), []);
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

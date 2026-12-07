// The solver must agree with the real engine on landscape (bushes, boulders,
// rock, reeds): a brute-force count over every legal river must match it.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  check,
  evaluate,
  flowDistances,
  parseCell,
  replay,
  startState,
  type Action,
  type Puzzle,
} from './engine.ts';
import { countSolutions, eachSolution, solve } from './solver.ts';

const boat = { type: 'boat', text: '' } as const;

// 4x4, spring A1, jetty D4. Bush B1, boulder C2, rock A3, reeds B3.
const LAND: Puzzle = {
  id: 98,
  title: 'Landscape river',
  difficulty: 'Easy',
  scene: '',
  size: 4,
  anchors: [
    { kind: 'spring', cell: 'A1' },
    { kind: 'jetty', cell: 'D4' },
  ],
  start: [
    { kind: 'bush', cell: 'B1' },
    { kind: 'boulder', cell: 'C2' },
  ],
  ground: [
    { kind: 'rock', cell: 'A3' },
    { kind: 'reeds', cell: 'B3' },
  ],
  set: { water: 6 },
  main: boat,
  stars: [boat, boat, boat],
};

/** Every river of at most `max` legal water cells, checked with the engine. */
function bruteForceRivers(p: Puzzle, max: number): number {
  const legal: number[] = [];
  for (let i = 0; i < p.size * p.size; i++)
    if (
      check(p, startState(p), { t: 'place', tool: 'water', cell: i }) === null
    )
      legal.push(i);
  let n = 0;
  const walk = (from: number, chosen: number[]) => {
    const actions = chosen.map((cell): Action => ({
      t: 'place',
      tool: 'water',
      cell,
    }));
    const { state, invalidAt } = replay(p, actions);
    assert.equal(invalidAt, null);
    const flowing = flowDistances(state.board);
    const connected = chosen.every((c) => flowing.has(c));
    const r = evaluate(p, state.board);
    if (connected && r.main && r.stars.every(Boolean)) n++;
    if (chosen.length === max) return;
    for (let k = from; k < legal.length; k++)
      walk(k + 1, [...chosen, legal[k]!]);
  };
  walk(0, []);
  return n;
}

describe('solver with landscape', () => {
  it('finds the same rivers as a brute-force search', () => {
    const solver = countSolutions(LAND, 1_000_000);
    assert.ok(solver > 0);
    assert.equal(solver, bruteForceRivers(LAND, LAND.set.water!));
  });

  it('never lays water on a bush, boulder or rock', () => {
    const solution = solve(LAND);
    assert.ok(solution);
    const banned = ['B1', 'C2', 'A3'].map((c) => parseCell(c, LAND.size));
    for (const a of solution.actions)
      assert.ok(!banned.includes(a.cell), `cell ${a.cell}`);
  });

  it('builds on rock but never in reeds', () => {
    const goal = { type: 'mill', text: '' } as const;
    const p: Puzzle = {
      id: 97,
      title: 'Landscape mill',
      difficulty: 'Easy',
      scene: '',
      size: 4,
      anchors: [{ kind: 'spring', cell: 'A1' }],
      start: [],
      ground: [
        { kind: 'reeds', cell: 'A2' },
        { kind: 'reeds', cell: 'B1' },
        { kind: 'rock', cell: 'B2' },
      ],
      set: { water: 2, mill: 1 },
      main: goal,
      stars: [goal, goal, goal],
    };
    const reeds = ['A2', 'B1'].map((c) => parseCell(c, p.size));
    const rock = parseCell('B2', p.size);
    const mills = new Set<number>();
    eachSolution(p, (s) => {
      for (const a of s.actions)
        if (a.t === 'place' && a.tool === 'mill') mills.add(a.cell);
    });
    assert.ok(mills.size > 0);
    assert.ok(mills.has(rock), 'a mill may stand on rock');
    for (const c of reeds) assert.ok(!mills.has(c), `no mill in reeds ${c}`);
  });
});

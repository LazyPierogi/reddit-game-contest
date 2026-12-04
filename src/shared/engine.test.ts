import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  apply,
  boatRoute,
  check,
  evaluate,
  flowDistances,
  parseCell,
  remaining,
  replay,
  startState,
  targets,
  walkRoute,
  type Action,
  type PlaceKind,
  type Puzzle,
} from './engine.ts';
import { PAPER_PUZZLES, paperPuzzle } from './paper-puzzles.ts';
import { PUZZLES } from './puzzles.ts';
import {
  dayKeyOf,
  dayNumber,
  FIRST_DAY,
  isDayKey,
  puzzleForDay,
  ROTATION_START,
} from './daily.ts';

// Solutions and traps from docs/prototype/paper_kit.py, with the results the
// Python reference reports. The port must agree with the reference exactly.
type Fixture = {
  puzzle: number;
  name: string;
  place: Partial<Record<PlaceKind, string[]>>;
  pickaxe?: string[];
  expect: { main: boolean; stars: [boolean, boolean, boolean] };
};

const ALL = {
  main: true,
  stars: [true, true, true] as [boolean, boolean, boolean],
};
const NO_WALK = {
  main: true,
  stars: [false, true, true] as [boolean, boolean, boolean],
};

const FIXTURES: Fixture[] = [
  {
    puzzle: 1,
    name: 'Intended: bridge',
    expect: ALL,
    place: {
      water: ['B2', 'C2', 'C3', 'C4', 'D4'],
      bridge: ['C3'],
      house: ['A2', 'A4'],
      mill: ['D2'],
    },
  },
  {
    puzzle: 1,
    name: 'Alternative: masonry block + pickaxe underpass',
    expect: ALL,
    place: {
      water: ['B2', 'C2', 'C3', 'C4', 'D4'],
      block: ['C3'],
      house: ['A2', 'A4'],
      mill: ['D2'],
    },
    pickaxe: ['C3'],
  },
  {
    puzzle: 1,
    name: "Alternative: river along row B, bridge at Bram's door",
    expect: ALL,
    place: {
      water: ['B2', 'B3', 'B4', 'C4', 'D4'],
      bridge: ['B3'],
      house: ['A2', 'A4'],
      mill: ['C2'],
    },
  },
  {
    puzzle: 1,
    name: "Trap: mill at Bram's door walls him in",
    expect: NO_WALK,
    place: {
      water: ['B2', 'C2', 'C3', 'C4', 'D4'],
      bridge: ['C3'],
      house: ['A2', 'A4'],
      mill: ['B3'],
    },
  },
  {
    puzzle: 2,
    name: 'Intended: river bends left, Mira keeps her side',
    expect: ALL,
    place: {
      water: ['A2', 'B2', 'C2', 'D2'],
      house: ['B1', 'D1'],
      tree: ['A4', 'B4', 'B3'],
    },
    pickaxe: ['C2', 'C5'],
  },
  {
    puzzle: 2,
    name: 'Trap: straight river cuts Mira off',
    expect: NO_WALK,
    place: {
      water: ['B3', 'C3', 'D3', 'E3'],
      house: ['B2', 'D2'],
      tree: ['D4', 'E4', 'E5'],
    },
    pickaxe: ['C3', 'C5'],
  },
  {
    puzzle: 3,
    name: 'Intended: underpass at D4 plus gate at D3',
    expect: ALL,
    place: {
      water: ['A2', 'B2', 'B3', 'C3', 'C4', 'D4', 'E4', 'E5', 'F5'],
      block: ['D4'],
      house: ['A5', 'A4', 'A3'],
      mill: ['B4'],
    },
    pickaxe: ['D4', 'D3'],
  },
  {
    puzzle: 3,
    name: 'Trap: houses around Mira’s door',
    expect: NO_WALK,
    place: {
      water: ['A2', 'B2', 'B3', 'C3', 'C4', 'D4', 'E4', 'E5', 'F5'],
      block: ['D4'],
      house: ['A5', 'B6', 'B5'],
      mill: ['C2'],
    },
    pickaxe: ['D4', 'D3'],
  },
];

function puzzle(id: number): Puzzle {
  const p = paperPuzzle(id);
  assert.ok(p, `puzzle ${id} exists`);
  return p;
}

function actionsOf(f: Fixture, p: Puzzle): Action[] {
  const actions: Action[] = [];
  for (const [tool, cells] of Object.entries(f.place) as [
    PlaceKind,
    string[],
  ][]) {
    for (const cell of cells)
      actions.push({ t: 'place', tool, cell: parseCell(cell, p.size) });
  }
  for (const cell of f.pickaxe ?? [])
    actions.push({ t: 'strike', cell: parseCell(cell, p.size) });
  return actions;
}

describe('paper puzzles agree with the Python reference', () => {
  for (const f of FIXTURES) {
    it(`#${f.puzzle} ${f.name}`, () => {
      const p = puzzle(f.puzzle);
      const { state, invalidAt } = replay(p, actionsOf(f, p));
      assert.equal(invalidAt, null);
      assert.deepEqual(evaluate(p, state.board), f.expect);
    });
  }

  it('every puzzle has a three-star solution and a trap', () => {
    for (const p of PAPER_PUZZLES) {
      const own = FIXTURES.filter((f) => f.puzzle === p.id);
      assert.ok(
        own.some((f) => f.expect.main && f.expect.stars.every(Boolean)),
        `#${p.id} solvable`
      );
      assert.ok(
        own.some((f) => !f.expect.stars.every(Boolean)),
        `#${p.id} has a trap`
      );
    }
  });
});

describe('placement rules', () => {
  const p = puzzle(1);
  const at = (ref: string) => parseCell(ref, p.size);

  it('refuses anchors, wrong ground, and empty stock', () => {
    const s = startState(p);
    assert.equal(
      check(p, s, { t: 'place', tool: 'water', cell: at('B1') }),
      'anchor'
    );
    assert.equal(
      check(p, s, { t: 'place', tool: 'bridge', cell: at('C3') }),
      'needs-water'
    );
    assert.equal(check(p, s, { t: 'strike', cell: at('A3') }), 'anchor');
    assert.equal(check(p, s, { t: 'strike', cell: at('C3') }), 'not-masonry');
    const one = apply(p, s, { t: 'place', tool: 'mill', cell: at('C3') });
    assert.equal(
      check(p, one, { t: 'place', tool: 'mill', cell: at('C4') }),
      'none-left'
    );
    assert.equal(
      check(p, one, { t: 'place', tool: 'water', cell: at('C3') }),
      'occupied'
    );
  });

  it('bridges need water; houses need meadow', () => {
    let s = apply(p, startState(p), {
      t: 'place',
      tool: 'water',
      cell: at('C3'),
    });
    assert.equal(
      check(p, s, { t: 'place', tool: 'house', cell: at('C3') }),
      'needs-meadow'
    );
    s = apply(p, s, { t: 'place', tool: 'bridge', cell: at('C3') });
    assert.equal(
      check(p, s, { t: 'place', tool: 'block', cell: at('C3') }),
      'occupied'
    );
  });

  it('a carved object cannot be struck again', () => {
    let s = apply(p, startState(p), {
      t: 'place',
      tool: 'block',
      cell: at('C3'),
    });
    s = apply(p, s, { t: 'strike', cell: at('C3') });
    assert.equal(remaining(p, s, 'pickaxe'), 0);
    const richer: Puzzle = { ...p, set: { ...p.set, pickaxe: 2 } };
    assert.equal(
      check(richer, s, { t: 'strike', cell: at('C3') }),
      'already-carved'
    );
  });

  it('undo is a shorter replay and refunds the pickaxe', () => {
    const actions: Action[] = [
      { t: 'place', tool: 'block', cell: at('C3') },
      { t: 'strike', cell: at('C3') },
    ];
    assert.equal(remaining(p, replay(p, actions).state, 'pickaxe'), 0);
    assert.equal(
      remaining(p, replay(p, actions.slice(0, -1)).state, 'pickaxe'),
      1
    );
  });

  it('replay stops at the first refused action', () => {
    const actions: Action[] = [
      { t: 'place', tool: 'water', cell: at('B2') },
      { t: 'place', tool: 'house', cell: at('B2') },
      { t: 'place', tool: 'house', cell: at('A2') },
    ];
    assert.equal(replay(p, actions).invalidAt, 1);
  });

  it('targets lists only legal cells', () => {
    const s = startState(puzzle(2));
    const strikable = targets(puzzle(2), s, 'pickaxe');
    assert.deepEqual(
      strikable,
      ['C1', 'C2', 'C3', 'C4', 'C5'].map((c) => parseCell(c, 5))
    );
  });
});

describe('water and routes', () => {
  const p = puzzle(1);
  const at = (ref: string) => parseCell(ref, p.size);
  const river = ['B2', 'C2', 'C3', 'C4', 'D4'].map((c): Action => ({
    t: 'place',
    tool: 'water',
    cell: at(c),
  }));

  it('uncarved masonry on water stops the flow; carving restores it', () => {
    const blocked = replay(p, [
      ...river,
      { t: 'place', tool: 'block', cell: at('C3') },
    ]).state;
    assert.ok(!flowDistances(blocked.board).has(at('C4')));
    assert.equal(boatRoute(blocked.board).ok, false);
    const carved = apply(p, blocked, { t: 'strike', cell: at('C3') });
    assert.ok(flowDistances(carved.board).has(at('C4')));
    assert.equal(boatRoute(carved.board).ok, true);
  });

  it('a failed boat stops at the end of the channel', () => {
    const half = replay(p, river.slice(0, 3)).state;
    const route = boatRoute(half.board);
    assert.equal(route.ok, false);
    assert.equal(route.path.at(-1), at('C3'));
    assert.equal(route.path[0], at('B1'));
  });

  it('a successful walk ends at the destination; a failed one stops short', () => {
    const open = replay(p, []).state;
    const ok = walkRoute(open.board, at('A3'), at('E3'));
    assert.equal(ok.ok, true);
    assert.equal(ok.path.at(-1), at('E3'));
    const cut = replay(p, river).state;
    const fail = walkRoute(cut.board, at('A3'), at('E3'));
    assert.equal(fail.ok, false);
    assert.notEqual(fail.path.at(-1), at('E3'));
  });

  it('is deterministic', () => {
    const a = replay(p, river).state;
    const b = replay(p, river).state;
    assert.deepEqual(evaluate(p, a.board), evaluate(p, b.board));
    assert.deepEqual(boatRoute(a.board), boatRoute(b.board));
  });
});

describe('daily rotation', () => {
  it('numbers days from the first day in UTC', () => {
    assert.equal(dayNumber(FIRST_DAY), 1);
    assert.equal(dayNumber('2026-11-14'), 2);
    assert.equal(dayKeyOf(new Date('2026-11-13T23:59:59Z')), '2026-11-13');
  });

  it('rotates through every puzzle and is stable per day', () => {
    const ids = new Set<number>();
    for (let d = 0; d < PUZZLES.length; d++) {
      const key = dayKeyOf(new Date(Date.parse(FIRST_DAY) + d * 86_400_000));
      ids.add(puzzleForDay(key).id);
      assert.equal(puzzleForDay(key).id, puzzleForDay(key).id);
    }
    assert.equal(ids.size, PUZZLES.length);
    assert.ok(
      puzzleForDay('2026-11-01'),
      'days before launch still map to a puzzle'
    );
  });

  it('shows a different puzzle on each judging day, in order', () => {
    const week = [9, 10, 11, 12, 13, 14, 15, 16].map(
      (d) => puzzleForDay(`2026-12-${String(d).padStart(2, '0')}`).id
    );
    assert.deepEqual(
      week,
      PUZZLES.map((p) => p.id)
    );
    assert.equal(puzzleForDay(ROTATION_START).id, PUZZLES[0]!.id);
  });

  it('validates day keys', () => {
    assert.ok(isDayKey('2026-12-09'));
    assert.ok(!isDayKey('2026-13-40'));
    assert.ok(!isDayKey('yesterday'));
  });
});

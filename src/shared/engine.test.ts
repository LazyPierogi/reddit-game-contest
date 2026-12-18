import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  apply,
  boatRoute,
  bridgeSpan,
  canStep,
  check,
  evaluate,
  flowDistances,
  parseCell,
  remaining,
  replay,
  startState,
  targets,
  walkable,
  walkBlockers,
  walkRoute,
  withdraw,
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

// Solutions and traps from docs/prototype/paper_kit.py. The port agreed with
// the Python reference until 2026-12-04, when masonry stopped carrying walkers
// (people pass through carved masonry on meadow, never over it) and bridges
// had to span the river. Fixtures that changed because of that say so.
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
    name: 'Former underpass: nobody walks over a carved wall in the river',
    expect: NO_WALK,
    place: {
      water: ['B2', 'C2', 'C3', 'C4', 'D4'],
      wall: ['C3'],
      house: ['A2', 'A4'],
      mill: ['D2'],
    },
    pickaxe: ['C3'],
  },
  {
    puzzle: 1,
    name: "Alternative: river along row B, bridge at Mario's door",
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
    name: "Trap: mill at Mario's door walls him in",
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
    name: 'Intended: river bends left, Barb keeps her side',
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
    name: 'Trap: straight river cuts Barb off',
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
    name: 'Former underpass at D4: without a bridge Barb cannot cross',
    expect: NO_WALK,
    place: {
      water: ['A2', 'B2', 'B3', 'C3', 'C4', 'D4', 'E4', 'E5', 'F5'],
      wall: ['D4'],
      house: ['A5', 'A4', 'A3'],
      mill: ['B4'],
    },
    pickaxe: ['D4', 'D3'],
  },
  {
    puzzle: 3,
    name: 'Trap: houses around Barb’s door',
    expect: NO_WALK,
    place: {
      water: ['A2', 'B2', 'B3', 'C3', 'C4', 'D4', 'E4', 'E5', 'F5'],
      wall: ['D4'],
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

  it('every puzzle has a trap', () => {
    for (const p of PAPER_PUZZLES) {
      const own = FIXTURES.filter((f) => f.puzzle === p.id);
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
    let s = replay(
      p,
      ['B2', 'C2', 'C3', 'C4'].map((c): Action => ({
        t: 'place',
        tool: 'water',
        cell: at(c),
      }))
    ).state;
    assert.equal(
      check(p, s, { t: 'place', tool: 'house', cell: at('C3') }),
      'needs-meadow'
    );
    s = apply(p, s, { t: 'place', tool: 'bridge', cell: at('C3') });
    assert.equal(
      check(p, s, { t: 'place', tool: 'wall', cell: at('C3') }),
      'occupied'
    );
  });

  it('a carved object cannot be struck again', () => {
    let s = apply(p, startState(p), {
      t: 'place',
      tool: 'wall',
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
      { t: 'place', tool: 'wall', cell: at('C3') },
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

describe('bridges span the river', () => {
  // Paper #1: spring B1. River B2, C2, C3, C4, D4 bends at C2 and C4.
  const p = puzzle(1);
  const at = (ref: string) => parseCell(ref, p.size);
  const river = (cells: string[]) =>
    replay(
      p,
      cells.map((c): Action => ({ t: 'place', tool: 'water', cell: at(c) }))
    ).state;
  const bridge = (s: ReturnType<typeof river>, ref: string) =>
    check(p, s, { t: 'place', tool: 'bridge', cell: at(ref) });

  it('fits a straight stretch and the end of a river', () => {
    const s = river(['B2', 'C2', 'C3', 'C4', 'D4']);
    assert.equal(bridgeSpan(s.board, at('C3')), 'col');
    assert.equal(bridge(s, 'C3'), null);
    assert.equal(bridgeSpan(s.board, at('D4'), true), 'row'); // river end: water above only
  });

  it('never ends on the jetty, and says so', () => {
    const s = river(['B2', 'C2', 'C3', 'C4', 'D4']);
    // D4 is a river end, but one of its banks is the jetty.
    assert.equal(bridgeSpan(s.board, at('D4')), null);
    assert.equal(bridge(s, 'D4'), 'jetty-bank');
  });

  it('is refused on a bend, at the board edge, and on a lone puddle', () => {
    const s = river(['B2', 'C2', 'C3', 'C4', 'D4']);
    assert.equal(bridge(s, 'C2'), 'needs-banks'); // bend
    assert.equal(bridge(river(['A1', 'A2']), 'A1'), 'needs-banks'); // board edge
    assert.equal(bridge(river(['D2']), 'D2'), 'needs-banks'); // not part of a river
  });

  it('carries walkers only between its two banks', () => {
    let s = river(['B2', 'C2', 'C3', 'C4', 'D4']);
    s = apply(p, s, { t: 'place', tool: 'bridge', cell: at('C3') });
    assert.equal(s.board.cells[at('C3')]!.span, 'col');
    assert.ok(canStep(s.board, at('B3'), at('C3')));
    assert.ok(canStep(s.board, at('C3'), at('D3')));
    // Its sides face the water, so nobody steps on or off sideways.
    assert.ok(!canStep(s.board, at('C3'), at('C2')));
  });
});

describe('withdrawing a placed piece', () => {
  const p = puzzle(1);
  const at = (ref: string) => parseCell(ref, p.size);
  const water = (ref: string): Action => ({
    t: 'place',
    tool: 'water',
    cell: at(ref),
  });

  it('takes back the latest action on a cell and frees the stock', () => {
    const acts: Action[] = [water('B2'), water('C2')];
    const out = withdraw(p, acts, at('C2'))!;
    assert.deepEqual(out.actions, [water('B2')]);
    assert.deepEqual(out.dropped, []);
    const s = replay(p, out.actions).state;
    assert.equal(s.board.cells[at('C2')]!.base, 'meadow');
    assert.equal(s.used.water, 1);
  });

  it('drops later pieces that depended on the removed one', () => {
    const bridge: Action = { t: 'place', tool: 'bridge', cell: at('C3') };
    const acts = ['C2', 'C3'].map(water);
    const out = withdraw(p, [...acts, bridge], at('C2'))!;
    // Without the water at C2 the bridge at C3 has no river beside it.
    assert.deepEqual(out.actions, [water('C3')]);
    assert.deepEqual(out.dropped, [bridge]);
    assert.equal(replay(p, out.actions).invalidAt, null);
  });

  it('returns null when the player did nothing on the cell', () => {
    assert.equal(withdraw(p, [water('B2')], at('C3')), null);
    assert.equal(withdraw(p, [], at('B2')), null);
  });
});

describe('landscape: bushes, boulders, rock and reeds', () => {
  // 5x5, spring A1. Bush B2, boulder B3; rock C1 and D2; reeds C3.
  const p: Puzzle = {
    id: 99,
    title: 'Landscape',
    difficulty: 'Easy',
    scene: '',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'home', cell: 'E5', who: 'Mario' },
    ],
    start: [
      { kind: 'bush', cell: 'B2' },
      { kind: 'boulder', cell: 'B3' },
    ],
    ground: [
      { kind: 'rock', cell: 'C1' },
      { kind: 'rock', cell: 'D2' },
      { kind: 'reeds', cell: 'C3' },
    ],
    set: {
      water: 9,
      bridge: 1,
      house: 3,
      tree: 3,
      mill: 1,
      wall: 1,
      pickaxe: 1,
    },
    main: { type: 'boat', text: '' },
    stars: [
      { type: 'forest', n: 3, text: '' },
      { type: 'forest', n: 3, text: '' },
      { type: 'forest', n: 3, text: '' },
    ],
  };
  const at = (ref: string) => parseCell(ref, p.size);
  const put = (tool: PlaceKind, ref: string) =>
    check(p, startState(p), { t: 'place', tool, cell: at(ref) });

  it('the start board holds the landscape', () => {
    const b = startState(p).board;
    assert.equal(b.cells[at('B2')]!.struct, 'bush');
    assert.equal(b.cells[at('B3')]!.struct, 'boulder');
    assert.equal(b.cells[at('C1')]!.ground, 'rock');
    assert.equal(b.cells[at('C3')]!.ground, 'reeds');
    assert.equal(b.cells[at('A2')]!.ground, undefined);
  });

  it('a bush: people walk through it; water and building stay out', () => {
    const b = startState(p).board;
    assert.ok(walkable(b.cells[at('B2')]!));
    assert.ok(canStep(b, at('A2'), at('B2')));
    for (const tool of ['water', 'house', 'tree', 'mill', 'wall'] as const)
      assert.equal(put(tool, 'B2'), 'occupied', tool);
    assert.equal(
      check(p, startState(p), { t: 'strike', cell: at('B2') }),
      'not-masonry'
    );
  });

  it('a boulder: nobody walks through it; nothing else goes there; the pickaxe is useless', () => {
    const b = startState(p).board;
    assert.ok(!walkable(b.cells[at('B3')]!));
    assert.ok(!canStep(b, at('A3'), at('B3')));
    for (const tool of ['water', 'house', 'tree', 'mill', 'wall'] as const)
      assert.equal(put(tool, 'B3'), 'occupied', tool);
    assert.equal(
      check(p, startState(p), { t: 'strike', cell: at('B3') }),
      'not-masonry'
    );
  });

  it('rock: no river, but people walk and houses stand', () => {
    assert.equal(put('water', 'C1'), 'dry-ground');
    assert.equal(put('house', 'C1'), null);
    assert.equal(put('tree', 'D2'), null);
    assert.ok(walkable(startState(p).board.cells[at('C1')]!));
    assert.ok(!targets(p, startState(p), 'water').includes(at('C1')));
  });

  it('reeds: the river runs through, nothing is built, people walk', () => {
    for (const tool of ['house', 'tree', 'mill', 'wall'] as const)
      assert.equal(put(tool, 'C3'), 'no-building', tool);
    assert.ok(walkable(startState(p).board.cells[at('C3')]!));
    const s = replay(
      p,
      ['A2', 'A3', 'A4', 'B4', 'C4', 'C3'].map((c): Action => ({
        t: 'place',
        tool: 'water',
        cell: at(c),
      }))
    );
    assert.equal(s.invalidAt, null);
    assert.ok(
      flowDistances(s.state.board).has(at('C3')),
      'water flows on reeds'
    );
    // A bridge is a building too, and a house needs dry meadow.
    assert.equal(
      check(p, s.state, { t: 'place', tool: 'bridge', cell: at('C3') }),
      'no-building'
    );
    assert.equal(
      check(p, s.state, { t: 'place', tool: 'house', cell: at('C3') }),
      'needs-meadow'
    );
  });

  it('water cannot be laid through a bush, a boulder or rock', () => {
    const wet = targets(p, startState(p), 'water');
    for (const ref of ['B2', 'B3', 'C1', 'D2'])
      assert.ok(!wet.includes(at(ref)), ref);
    assert.ok(wet.includes(at('C3')));
  });
});

describe('masonry is never walked over', () => {
  const p: Puzzle = { ...puzzle(1), set: { water: 3, wall: 2, pickaxe: 2 } };
  const at = (ref: string) => parseCell(ref, p.size);

  it('carved on meadow it is a passage; carved on water an arch for the river only', () => {
    const s = replay(p, [
      { t: 'place', tool: 'wall', cell: at('C3') },
      { t: 'place', tool: 'water', cell: at('B2') },
      { t: 'place', tool: 'water', cell: at('C2') },
      { t: 'place', tool: 'wall', cell: at('C2') },
    ]).state;
    const cell = (ref: string) => s.board.cells[at(ref)]!;
    assert.equal(walkable(cell('C3')), false); // uncarved
    const carved = replay(p, [
      { t: 'place', tool: 'wall', cell: at('C3') },
      { t: 'place', tool: 'water', cell: at('B2') },
      { t: 'place', tool: 'water', cell: at('C2') },
      { t: 'place', tool: 'wall', cell: at('C2') },
      { t: 'strike', cell: at('C3') },
      { t: 'strike', cell: at('C2') },
    ]).state.board;
    assert.equal(walkable(carved.cells[at('C3')]!), true); // archway
    assert.equal(walkable(carved.cells[at('C2')]!), false); // water arch
    assert.ok(flowDistances(carved).has(at('C2')));
  });
});

describe('what stops a walker', () => {
  const p = PUZZLES.find((x) => x.id === 4)!;
  const at = (ref: string) => parseCell(ref, p.size);
  const river: Action[] = ['B3', 'C3', 'D3', 'E3'].map((r) => ({
    t: 'place',
    tool: 'water',
    cell: at(r),
  }));
  const bridge: Action = { t: 'place', tool: 'bridge', cell: at('B3') };

  it('names the wall that cuts the way once the river is bridged', () => {
    const { board } = replay(p, [
      ...river,
      bridge,
      { t: 'strike', cell: at('C3') },
    ]).state;
    assert.equal(walkRoute(board, at('D5'), at('D2')).ok, false);
    assert.deepEqual(walkBlockers(board, at('D5'), at('D2')), [at('C2')]);
  });

  it('names nothing when no carving helps, and when the walk works', () => {
    const noBridge = replay(p, river).state.board;
    assert.deepEqual(walkBlockers(noBridge, at('D5'), at('D2')), []);
    const open = replay(p, [
      ...river,
      bridge,
      { t: 'strike', cell: at('C3') },
      { t: 'strike', cell: at('C2') },
    ]).state.board;
    assert.equal(walkRoute(open, at('D5'), at('D2')).ok, true);
    assert.deepEqual(walkBlockers(open, at('D5'), at('D2')), []);
  });
});

describe('goals count every house', () => {
  it("riverside counts the cast's homes, not the bakery", () => {
    const p: Puzzle = {
      ...puzzle(1),
      set: { water: 2 },
      main: { type: 'riverside', n: 1, text: '' },
    };
    const at = (ref: string) => parseCell(ref, p.size);
    // Mario's home A3 touches flowing water at A2.
    const s = replay(p, [
      { t: 'place', tool: 'water', cell: at('A1') },
      { t: 'place', tool: 'water', cell: at('A2') },
    ]).state;
    assert.equal(evaluate(p, s.board).main, true);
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
      { t: 'place', tool: 'wall', cell: at('C3') },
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
    assert.equal(dayNumber('2026-12-10'), 2);
    assert.equal(dayNumber('2026-12-16'), 8);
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
      PUZZLES.slice(0, 8).map((p) => p.id)
    );
    // The judging week order (Mario, 2026-12-08): varied tricks and goals.
    assert.deepEqual(week, [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(puzzleForDay(ROTATION_START).id, PUZZLES[0]!.id);
  });

  it('continues with the four new verbs in the second week', () => {
    const week2 = [17, 18, 19, 20, 21, 22, 23, 24].map(
      (d) => puzzleForDay(`2026-12-${String(d).padStart(2, '0')}`).id
    );
    assert.deepEqual(week2, [9, 10, 11, 12, 13, 14, 15, 16]);
    assert.equal(puzzleForDay('2026-12-25').id, 1, 'then it starts over');
  });

  it('validates day keys', () => {
    assert.ok(isDayKey('2026-12-09'));
    assert.ok(!isDayKey('2026-13-40'));
    assert.ok(!isDayKey('yesterday'));
  });
});

// Week 2 verbs (Mario, 2026-12-17): landing, fence and sheep, lantern, mill
// gate. Rules in docs/GAME_DESIGN.md; these tests pin them in the engine and
// check that the solver finds the extras each one needs.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canStep,
  check,
  checkGoal,
  evaluate,
  fenceCrossings,
  isNight,
  litCells,
  openGates,
  parseCell,
  replay,
  boatStops,
  landingRoles,
  rideOf,
  sheepRoute,
  startState,
  stepper,
  walkBlockers,
  walkRoute,
  type Action,
  type Goal,
  type PlaceKind,
  type Puzzle,
} from './engine.ts';
import { openness, solve } from './solver.ts';

const place = (p: Puzzle, tool: PlaceKind, ref: string): Action => ({
  t: 'place',
  tool,
  cell: parseCell(ref, p.size),
});
const board = (p: Puzzle, actions: Action[]) => {
  const r = replay(p, actions);
  assert.equal(r.invalidAt, null, 'every action is legal');
  return r.state.board;
};
const three = (g: Goal): [Goal, Goal, Goal] => [g, g, g];

describe('landing: the river carries people', () => {
  // 5x5. Spring A3, jetty E4: every river of four cells to the jetty cuts the
  // village in two. Mario lives at C1, the bakery is C5.
  const walk: Goal = { type: 'walk', from: 'C1', to: 'C5', text: '' };
  const p: Puzzle = {
    id: 90,
    title: 'Landing',
    difficulty: 'Easy',
    scene: '',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'jetty', cell: 'E4' },
      { kind: 'home', cell: 'C1', who: 'Mario' },
      { kind: 'bakery', cell: 'C5' },
    ],
    start: [],
    ground: [{ kind: 'reeds', cell: 'D2' }],
    set: { water: 4, landing: 2 },
    main: { type: 'boat', text: '' },
    stars: three(walk),
  };
  const at = (ref: string) => parseCell(ref, p.size);
  const river = ['B3', 'C3', 'D3', 'E3'].map((c) => place(p, 'water', c));

  it('stands on meadow beside the river, never on water or reeds', () => {
    const s = replay(p, river).state;
    assert.equal(check(p, s, place(p, 'landing', 'C2')), null);
    assert.equal(check(p, s, place(p, 'landing', 'C3')), 'needs-meadow');
    assert.equal(check(p, s, place(p, 'landing', 'D2')), 'no-building');
  });

  const stopCells = (b: ReturnType<typeof board>) => boatStops(b).map((s) => s.cell);

  it("two landings across the boat's river join the banks", () => {
    const cut = board(p, river);
    assert.equal(walkRoute(cut, at('C1'), at('C5')).ok, false);
    const b = board(p, [
      ...river,
      place(p, 'landing', 'C2'),
      place(p, 'landing', 'C4'),
    ]);
    // Both face C3, the third cell of the boat's way: a crossing.
    assert.deepEqual(boatStops(b), [
      { cell: at('C2'), at: 2, water: at('C3') },
      { cell: at('C4'), at: 2, water: at('C3') },
    ]);
    const route = walkRoute(b, at('C1'), at('C5'));
    assert.equal(route.ok, true);
    // The ride is one step from landing to landing.
    assert.deepEqual(route.path, [at('C1'), at('C2'), at('C4'), at('C5')]);
    assert.ok(canStep(b, at('B2'), at('C2')));
    assert.deepEqual(evaluate(p, b), { main: true, stars: [true, true, true] });
  });

  it('the boat only goes downstream', () => {
    // The boat sails from the spring A3 down to E3. It passes A2 first and
    // D4 later: down from C1's side works, back up from C5's side does not.
    const b = board(p, [
      ...river,
      place(p, 'landing', 'A2'),
      place(p, 'landing', 'D4'),
    ]);
    assert.deepEqual(stopCells(b), [at('A2'), at('D4')]);
    assert.equal(walkRoute(b, at('C1'), at('C5')).ok, true);
    assert.equal(walkRoute(b, at('C5'), at('C1')).ok, false);
  });

  it('landings on one bank still give a ride, so the player sees the mistake', () => {
    // B2 and E2 both stand on Mario's bank: he rides from B2 to E2 and is
    // stuck on the same side. Their flags still fly: board, then get off.
    const b = board(p, [
      ...river,
      place(p, 'landing', 'B2'),
      place(p, 'landing', 'E2'),
    ]);
    const route = walkRoute(b, at('C1'), at('C5'));
    assert.equal(route.ok, false);
    assert.deepEqual(rideOf(b, route.path), { from: at('B2'), to: at('E2') });
    assert.deepEqual(landingRoles(b, [walk]), new Map([[at('B2'), 'board'], [at('E2'), 'alight']]));
  });

  it('a landing the boat passes before the boarding one raises no flag', () => {
    // Mario can reach E2, but the boat passes B4 earlier: nowhere to ride.
    // He waits on E2 (its flag flies) and B4's flag stays furled.
    const b = board(p, [
      ...river,
      place(p, 'landing', 'E2'),
      place(p, 'landing', 'B4'),
    ]);
    const route = walkRoute(b, at('C1'), at('C5'));
    assert.equal(route.ok, false);
    assert.equal(route.path.at(-1), at('E2'));
    assert.equal(rideOf(b, route.path), null);
    assert.deepEqual(landingRoles(b, [walk]), new Map([[at('E2'), 'board']]));
  });

  it('a landing away from the river carries nobody', () => {
    const b = board(p, [
      ...river,
      place(p, 'landing', 'B1'),
      place(p, 'landing', 'C4'),
    ]);
    assert.deepEqual(stopCells(b), [at('C4')]);
    assert.equal(walkRoute(b, at('C1'), at('C5')).ok, false);
  });

  it('a landing beside the spring is on the way', () => {
    const b = board(p, [
      ...river,
      place(p, 'landing', 'A2'),
      place(p, 'landing', 'A4'),
    ]);
    assert.deepEqual(boatStops(b), [
      { cell: at('A2'), at: 0, water: at('A3') },
      { cell: at('A4'), at: 0, water: at('A3') },
    ]);
    assert.equal(walkRoute(b, at('C1'), at('C5')).ok, true);
  });

  it('a landing can stand on the start board', () => {
    const q: Puzzle = {
      ...p,
      start: [{ kind: 'landing', cell: 'C2' }],
      set: { water: 4, landing: 1 },
    };
    const b = board(q, [...river, place(q, 'landing', 'C4')]);
    assert.equal(walkRoute(b, at('C1'), at('C5')).ok, true);
  });

  it('the solver finds the two landings', () => {
    const s = solve(p);
    assert.ok(s);
    const landings = s.actions.filter(
      (a) => a.t === 'place' && a.tool === 'landing'
    );
    assert.equal(landings.length, 2);
    assert.equal(solve(p, { water: 4, landing: 1 }), null);
  });
});

describe('fence and sheep', () => {
  // 5x5. The sheep live in the fold A1; Barb's garden is E5. Barb lives at
  // A3 and walks to the bakery C1. Her home and the bakery hem the fold in,
  // so its only way out is B2.
  const sheep: Goal = { type: 'sheep', from: 'A1', to: 'E5', text: '' };
  const walk: Goal = { type: 'walk', from: 'A3', to: 'C1', text: '' };
  const p: Puzzle = {
    id: 91,
    title: 'Fence',
    difficulty: 'Easy',
    scene: '',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'E1' },
      { kind: 'fold', cell: 'A1' },
      { kind: 'garden', cell: 'E5' },
      { kind: 'home', cell: 'A3', who: 'Barb' },
      { kind: 'bakery', cell: 'C1' },
    ],
    start: [],
    set: { fence: 1 },
    main: sheep,
    stars: [walk, walk, walk],
  };
  const at = (ref: string) => parseCell(ref, p.size);

  it('sheep reach the garden on an open board', () => {
    const b = startState(p).board;
    assert.equal(sheepRoute(b, at('A1'), at('E5')).ok, true);
    assert.equal(evaluate(p, b).main, false);
  });

  it('a fence stops sheep, while people open the wicket', () => {
    const b = board({ ...p, set: { fence: 2 } }, [
      place(p, 'fence', 'A2'),
      place(p, 'fence', 'B1'),
    ]);
    assert.equal(sheepRoute(b, at('A1'), at('E5')).ok, false);
    assert.ok(canStep(b, at('A3'), at('A2')));
    assert.ok(!stepper(b, 'sheep')(at('B2'), at('A2')));
    assert.deepEqual(evaluate(p, b), { main: true, stars: [true, true, true] });
  });

  it('a walk crosses a fence where its wicket stands', () => {
    // A fence line right across the board: Barb has to open a wicket.
    const line = ['A2', 'B2', 'C2', 'D2', 'E2'];
    const b = board(
      { ...p, set: { fence: 5 } },
      line.map((c) => place(p, 'fence', c))
    );
    const { path } = walkRoute(b, at('A3'), at('C1'));
    const crossed = fenceCrossings(b, [walk]);
    const n = p.size;
    for (const i of line.map(at)) {
      const k = path.indexOf(i);
      if (k < 0) {
        assert.equal(crossed.has(i), false, 'no wicket off the path');
        continue;
      }
      // Bits for the step in and the step out (row+1, col+1, row-1, col-1).
      const bit = (j: number) => 1 << [n, 1, -n, -1].indexOf(j - i);
      const want = (k > 0 ? bit(path[k - 1]!) : 0) | (k < path.length - 1 ? bit(path[k + 1]!) : 0);
      assert.equal(crossed.get(i), want);
    }
    assert.ok(crossed.size > 0, 'Barb crosses a fence on her way');
  });

  it('sheep never ride a boat', () => {
    // The river down column 3 cuts the fold A1 off from the garden C5.
    const q: Puzzle = {
      ...p,
      anchors: [
        { kind: 'spring', cell: 'A3' },
        { kind: 'fold', cell: 'A1' },
        { kind: 'garden', cell: 'C5' },
      ],
      set: { water: 4, landing: 2 },
    };
    const b = board(q, [
      ...['B3', 'C3', 'D3', 'E3'].map((c) => place(q, 'water', c)),
      place(q, 'landing', 'C2'),
      place(q, 'landing', 'C4'),
    ]);
    assert.equal(walkRoute(b, at('A1'), at('C5')).ok, true, 'people ride');
    assert.equal(sheepRoute(b, at('A1'), at('C5')).ok, false, 'sheep do not');
  });

  it('fences never go on reeds or water', () => {
    const q: Puzzle = { ...p, ground: [{ kind: 'reeds', cell: 'B2' }] };
    assert.equal(
      check(q, startState(q), place(q, 'fence', 'B2')),
      'no-building'
    );
  });

  it('the solver closes the fold with a fence, a house or a tree', () => {
    const s = solve(p);
    assert.ok(s);
    assert.deepEqual(
      s.actions.map((a) => a.cell),
      [at('B2')]
    );
    assert.equal(solve(p, {}), null);
    assert.ok(solve(p, { house: 1 }));
    assert.ok(solve(p, { tree: 1 }));
  });
});

describe('lanterns and lit windows', () => {
  // 5x5. Night walk along row A from Barb's home A1 to the bakery A5.
  const lit: Goal = { type: 'walk', from: 'A1', to: 'A5', lit: true, text: '' };
  const p: Puzzle = {
    id: 92,
    title: 'Lantern',
    difficulty: 'Easy',
    scene: '',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'E1' },
      { kind: 'home', cell: 'A1', who: 'Barb' },
      { kind: 'bakery', cell: 'A5' },
    ],
    start: [],
    set: { lantern: 1, house: 2 },
    main: lit,
    stars: three(lit),
  };
  const at = (ref: string) => parseCell(ref, p.size);

  it('a night puzzle is one with a lit walk', () => {
    assert.equal(isNight(p), true);
    const day: Goal = { ...lit, lit: false };
    assert.equal(isNight({ ...p, main: day, stars: three(day) }), false);
  });

  it('home and bakery windows light their neighbours', () => {
    const l = litCells(startState(p).board);
    assert.deepEqual([...l].sort((a, b) => a - b), [at('A2'), at('A4'), at('B1'), at('B5')]);
  });

  it('a dark way stops the night walk, not the day walk', () => {
    const b = startState(p).board;
    assert.equal(walkRoute(b, at('A1'), at('A5'), true).ok, false);
    assert.equal(walkRoute(b, at('A1'), at('A5')).ok, true);
  });

  it('a lantern lights its cell and four neighbours, and people walk past it', () => {
    const b = board(p, [place(p, 'lantern', 'A3')]);
    for (const ref of ['A2', 'A3', 'A4', 'B3']) assert.ok(litCells(b).has(at(ref)), ref);
    assert.equal(walkRoute(b, at('A1'), at('A5'), true).ok, true);
    const far = board(p, [place(p, 'lantern', 'C3')]);
    assert.equal(walkRoute(far, at('A1'), at('A5'), true).ok, false);
  });

  it('a mill lights its neighbours too: its windows glow', () => {
    // The tray here has no mill: stand one on the start board by hand.
    const b = startState(p).board;
    b.cells[at('D1')]!.struct = 'mill';
    const l = litCells(b);
    for (const ref of ['C1', 'D2']) assert.ok(l.has(at(ref)), ref);
  });

  it('a row of houses lights the street', () => {
    const b = board(p, [place(p, 'house', 'B3'), place(p, 'house', 'B4')]);
    assert.equal(walkRoute(b, at('A1'), at('A5'), true).ok, true);
  });

  it('the solver uses the lantern or the houses', () => {
    assert.ok(solve(p, { lantern: 1 }));
    // The bakery lights A4, so one house lighting A3 closes the gap.
    assert.ok(solve(p, { house: 1 }));
    assert.equal(solve(p, {}), null);
    assert.equal(openness(p).plans >= 1, true);
  });
});

describe('mill gate', () => {
  // 5x5. A wall runs along row C with a mill gate at C3. The pocket C4 is a
  // dead end (wall below it at D4) where a mill fits beside the gate. Mario
  // lives at A1, the bakery is E3. The spring A4 feeds B4.
  const walk: Goal = { type: 'walk', from: 'A1', to: 'E3', text: '' };
  const p: Puzzle = {
    id: 93,
    title: 'Mill gate',
    difficulty: 'Easy',
    scene: '',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A4' },
      { kind: 'home', cell: 'A1', who: 'Mario' },
      { kind: 'bakery', cell: 'E3' },
    ],
    start: [
      { kind: 'wall', cell: 'C1' },
      { kind: 'wall', cell: 'C2' },
      { kind: 'millgate', cell: 'C3' },
      { kind: 'wall', cell: 'C5' },
      { kind: 'wall', cell: 'D4' },
    ],
    set: { water: 1, mill: 1 },
    main: walk,
    stars: three(walk),
  };
  const at = (ref: string) => parseCell(ref, p.size);

  it('names the shut gate, not a wall, when it stops the walk', () => {
    const b = board(p, []);
    assert.deepEqual(walkBlockers(b, at('A1'), at('E3')), [at('C3')]);
  });

  it('opens for a mill that stands right beside the spring', () => {
    // Mario, 2026-12-18: the spring looks like water, so a mill beside it turns.
    const q: Puzzle = {
      ...p,
      anchors: [
        { kind: 'spring', cell: 'B4' },
        { kind: 'home', cell: 'A1', who: 'Mario' },
        { kind: 'bakery', cell: 'E3' },
      ],
    };
    const b = board(q, [place(q, 'mill', 'C4')]);
    assert.deepEqual([...openGates(b)], [parseCell('C3', q.size)]);
    assert.equal(checkGoal(b, { type: 'mill', text: '' }), true);
    const far = board(q, [place(q, 'mill', 'D3')]);
    assert.equal(checkGoal(far, { type: 'mill', text: '' }), false, 'two cells away is dry');
  });

  it('is closed until a mill beside it turns', () => {
    const shut = board(p, [place(p, 'mill', 'C4')]);
    assert.equal(openGates(shut).size, 0, 'a dry mill does not turn');
    assert.equal(walkRoute(shut, at('A1'), at('E3')).ok, false);
    const open = board(p, [place(p, 'water', 'B4'), place(p, 'mill', 'C4')]);
    assert.deepEqual([...openGates(open)], [at('C3')]);
    assert.equal(walkRoute(open, at('A1'), at('E3')).ok, true);
    assert.ok(stepper(open, 'sheep')(at('B3'), at('C3')), 'sheep pass too');
  });

  it('takes no pickaxe and no water', () => {
    const s = startState(p);
    const q: Puzzle = { ...p, set: { ...p.set, pickaxe: 1 } };
    assert.equal(check(q, s, { t: 'strike', cell: at('C3') }), 'not-masonry');
    assert.equal(check(p, s, place(p, 'water', 'C3')), 'occupied');
  });

  it('the solver places the mill that opens the gate', () => {
    const s = solve(p);
    assert.ok(s);
    const mill = s.actions.find((a) => a.t === 'place' && a.tool === 'mill');
    assert.equal(mill?.cell, at('C4'));
    assert.equal(solve(p, { water: 1 }), null);
  });
});

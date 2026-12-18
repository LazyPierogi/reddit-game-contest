// The daily puzzles ("Trick of the Day", docs/GAME_DESIGN.md). Each one has an
// exact daily set and one trick from the rules; the obvious plan scores the
// main goal and two stars. src/shared/puzzles.test.ts proves every puzzle with
// the solver and keeps the obvious plan (the trap) at two stars.
//
// Order = the judging week (see src/shared/daily.ts): id N shows on day N of
// the rotation, so ids 1 to 8 show from 2026-12-09 to 2026-12-16. The order
// varies the trick and the main goal from day to day and ramps from Easy to
// Hard. Ids were renumbered to match the days on 2026-12-08.
// Solutions live in the tests, not here.

import type { Goal, Puzzle } from './engine.ts';

/** The main goal's mark on its chip and on the share card. */
export const MAIN_MARK: Record<Goal['type'], string> = {
  boat: '⛵',
  mill: '⚙',
  walk: '👣',
  houses: '🏠',
  riverside: '🏠',
  forest: '🌳',
  sheep: '🐑',
};

const walls = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'wall' as const, cell }));
const trees = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'tree' as const, cell }));
const bushes = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'bush' as const, cell }));
const boulders = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'boulder' as const, cell }));
const reeds = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'reeds' as const, cell }));
const rocks = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'rock' as const, cell }));

export const PUZZLES: readonly Puzzle[] = [
  {
    // Trick: water arch through the town wall; the river bends so Barb keeps her side.
    id: 1,
    title: "Barb's mill runs dry",
    difficulty: 'Easy',
    scene:
      'The old town wall cut off Barb’s mill from the spring. Bring the water back.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'millA', cell: 'E2', who: 'Barb' },
      { kind: 'home', cell: 'A5', who: 'Barb' },
    ],
    start: walls('C1', 'C2', 'C3', 'C4', 'C5'),
    set: { water: 4, house: 2, tree: 3, pickaxe: 2 },
    main: { type: 'mill', text: "Barb's mill turns" },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'E2',
        text: 'Barb walks from her house to her mill',
      },
      { type: 'forest', n: 3, text: '3 trees grow side by side' },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
    hint: { tool: 'pickaxe', text: 'Water can run under a wall.' },
  },
  {
    // Trick: the river bends around Mario's row, so his street is the riverbank.
    // Two bushes shut the river out of the west edge and the south, which
    // leaves 3 plans: along row B, down column 2 then along row D, or round
    // by the north edge.
    id: 2,
    title: 'Houses by the water',
    difficulty: 'Medium',
    scene: 'Mario’s neighbours want to live by the river, and Barb still needs her bread.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'E5' },
      { kind: 'home', cell: 'C3', who: 'Mario' },
      { kind: 'home', cell: 'A5', who: 'Barb' },
      { kind: 'bakery', cell: 'E1' },
    ],
    start: bushes('C1'),
    ground: [...reeds('C5', 'D1', 'D2'), ...rocks('E2')],
    set: { water: 8, bridge: 1, house: 2, tree: 1 },
    main: { type: 'riverside', n: 3, text: 'Three houses stand on the riverbank' },
    stars: [
      { type: 'boat', text: 'The boat reaches the jetty' },
      {
        type: 'walk',
        from: 'A5',
        to: 'E1',
        text: 'Barb walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'C3',
        n: 3,
        text: 'Three houses stand together, Mario\'s included',
      },
    ],
    hint: { tool: 'water', text: 'A river can bend around a village.' },
  },
  {
    // Trick: the granary is Mario's archway; the river passes the hedge under
    // the wall, and the bridge lands at the bakery door.
    id: 3,
    title: 'The old granary',
    difficulty: 'Medium',
    scene: 'An old granary stands in the hedge. Mario needs bread, and the boat needs a way through.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'E5' },
      { kind: 'home', cell: 'C1', who: 'Mario' },
      { kind: 'bakery', cell: 'C5' },
    ],
    start: [
      ...walls('B3', 'C3', 'D3'),
      ...trees('A3', 'E3'),
    ],
    ground: [...reeds('C4'), ...rocks('B4')],
    set: { water: 8, bridge: 1, house: 2, tree: 3, mill: 1, pickaxe: 2 },
    main: {
      type: 'walk',
      from: 'C1',
      to: 'C5',
      text: 'Mario walks from his house to the bakery',
    },
    stars: [
      { type: 'boat', text: 'The boat reaches the jetty' },
      {
        type: 'houses',
        home: 'C1',
        n: 3,
        text: 'Three houses stand together, Mario\'s included',
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'pickaxe', text: 'Water can run under a wall.' },
  },
  {
    // Trick: one bridge, two errands. Gates in the wall let both walkers use
    // the same bridge. Two plans: the river passes the wall through the arch
    // at C3 (bridge on the north bank, one gate at C2), or through the open
    // gap at C4 (bridge in the gap, gates at C3 and C5).
    id: 4,
    title: 'Two errands',
    difficulty: 'Medium',
    scene:
      'Mario goes to the bakery and Barb to the old oak, but the village has only one bridge.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'jetty', cell: 'E4' },
      { kind: 'home', cell: 'B1', who: 'Mario' },
      { kind: 'bakery', cell: 'B5' },
      { kind: 'home', cell: 'D5', who: 'Barb' },
      { kind: 'oak', cell: 'D2' },
    ],
    start: walls('C2', 'C3', 'C5'),
    set: { water: 4, bridge: 1, house: 2, pickaxe: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'B1',
        to: 'B5',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'walk',
        from: 'D5',
        to: 'D2',
        text: 'Barb walks from her house to the old oak',
      },
      {
        type: 'houses',
        home: 'B1',
        n: 3,
        text: "Three houses stand together, Mario's included",
      },
    ],
    hint: { tool: 'pickaxe', text: 'Two people can share one bridge.' },
  },
  {
    // Trick: the river runs through the village, along Barb's row of houses,
    // instead of around it. The orchard (bushes in row C) shuts the river out
    // of the middle of the village, so it enters from the north bank and turns
    // down column 5 (2 plans: bridge by Barb's end, or by the jetty).
    id: 5,
    title: 'Lantern night',
    difficulty: 'Hard',
    scene:
      'Tonight is the lantern festival. Barb carries lanterns to the bakery, and the river boat brings more.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'F6' },
      { kind: 'home', cell: 'A6', who: 'Barb' },
      { kind: 'bakery', cell: 'F1' },
    ],
    start: [
      ...walls('D1', 'D2', 'D3', 'D4', 'D5', 'D6'),
      ...bushes('C3', 'C4'),
      ...boulders('F4'),
    ],
    ground: [...reeds('B6', 'C6', 'F5'), ...rocks('F2', 'F3')],
    set: { water: 9, bridge: 1, house: 3, pickaxe: 2 },
    main: {
      type: 'walk',
      from: 'A6',
      to: 'F1',
      text: 'Barb walks from her house to the bakery',
    },
    stars: [
      { type: 'boat', text: 'The lantern boat reaches the jetty' },
      {
        type: 'houses',
        home: 'A6',
        n: 4,
        text: "Four houses stand together, Barb's included",
      },
      { type: 'riverside', n: 3, text: 'Three houses stand on the riverbank' },
    ],
    hint: { tool: 'water', text: 'A river can run through the village.' },
  },
  {
    // Trick: the river passes the wall beside the spring, not through the
    // gatehouse, so Barb's corner stays free for houses. A bush in D1 closes
    // the river's way round the west edge: 3 plans.
    id: 6,
    title: 'The old gatehouse',
    difficulty: 'Medium',
    scene: 'Barb’s mill stands behind the town wall with its old gatehouse. Bring the water to it.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'millA', cell: 'E4', who: 'Barb' },
      { kind: 'home', cell: 'A5', who: 'Barb' },
      { kind: 'bakery', cell: 'E1' },
    ],
    start: [
      ...walls('C1', 'C2', 'C4', 'C5'),
      ...bushes('C3', 'D1'),
    ],
    set: { water: 7, bridge: 1, house: 2, tree: 3, pickaxe: 2 },
    main: { type: 'mill', text: 'Barb\'s mill turns' },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'E1',
        text: 'Barb walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'A5',
        n: 3,
        text: 'Three houses stand together, Barb\'s included',
      },
      { type: 'forest', n: 3, text: '3 trees grow side by side' },
    ],
    hint: { tool: 'pickaxe', text: 'The river can pass the wall anywhere.' },
  },
  {
    // Trick: only three parts of the old wall still stand. One is the arch for
    // the river, one the gate for Mario, and the bridge stands where he crosses
    // the river: by the granary side (gate D4, bridge E4) or round the orchard
    // (gate D1, bridge by the spring). Mario's neighbours must leave him a way
    // out. The orchard (bushes) and the fallen wall (boulders) leave 2 plans.
    id: 7,
    title: 'Behind the wall',
    difficulty: 'Hard',
    scene: 'Market day. Part of the old wall has fallen in. The boat must reach the jetty, and Mario must reach the bakery.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A2' },
      { kind: 'home', cell: 'A5', who: 'Mario' },
      { kind: 'bakery', cell: 'F2' },
      { kind: 'jetty', cell: 'F6' },
    ],
    start: [
      ...walls('D1', 'D3', 'D4', 'D6'),
      ...bushes('A1', 'A3', 'B1', 'C1', 'C4', 'C5'),
      ...boulders('D2', 'D5'),
    ],
    ground: [...reeds('C6', 'E1', 'E6'), ...rocks('D2')],
    set: { water: 9, bridge: 1, house: 3, mill: 1, pickaxe: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'F2',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'A5',
        n: 4,
        text: 'Four houses stand together, Mario\'s included',
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'pickaxe', text: 'One strike lets water through, another lets people through.' },
  },
  {
    // Trick: a bridge at Barb's front door. The river runs straight along her
    // street (row B), so the bridge is her front step and her neighbours live
    // on the riverbank. The obvious river hugs the wall (row C): there people
    // leave a bridge only at its two ends, so its far end must be the gate,
    // and the houses by Barb end up away from the water. The fallen wall
    // (boulders) leaves 3 plans: river by her door, or along the wall with
    // bridge and gate at C2/D2 or at C5/D5.
    id: 8,
    title: 'The spring house',
    difficulty: 'Hard',
    scene: 'Barb lives by the spring. Mario’s boat needs a river to the jetty, and Barb needs bread from behind the old wall.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'C6' },
      { kind: 'home', cell: 'A2', who: 'Barb' },
      { kind: 'bakery', cell: 'E5' },
    ],
    start: [
      ...walls('D1', 'D2', 'D4', 'D5'),
      ...boulders('D3', 'D6', 'F4'),
    ],
    ground: reeds('C3', 'C4', 'E3'),
    set: { water: 7, bridge: 1, house: 3, pickaxe: 1 },
    main: {
      type: 'walk',
      from: 'A2',
      to: 'E5',
      text: 'Barb walks from her house to the bakery',
    },
    stars: [
      { type: 'boat', text: 'Mario’s boat reaches the jetty' },
      {
        type: 'houses',
        home: 'A2',
        n: 4,
        text: 'Four houses stand together, Barb\'s included',
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
    hint: { tool: 'bridge', text: 'A bridge can start at a front door.' },
  },

  // ---- Week 2 (ids 9 to 16): the four new verbs, one at a time, then deeper.
  // Laid out 2026-12-18 with the solver; see docs/GAME_DESIGN.md "Daily Content
  // For Judging" for plans and layouts.
  {
    // Trick: a mill gate opens only while a mill right beside it turns, and
    // that is the pocket C4 (walls close it on the other sides), so the river
    // must reach B4. The 3-star river does a second job: it runs on past the
    // houses (the spring and the river are the bank). The obvious river is
    // the one cell B4; the houses then stand away from the water.
    id: 9,
    title: 'A gate that waits for water',
    difficulty: 'Easy',
    scene: 'The old gate has stuck again, and Mario wants his bread. It only budges when a mill turns beside it.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A4' },
      { kind: 'home', cell: 'B1', who: 'Mario' },
      { kind: 'bakery', cell: 'E3' },
    ],
    start: [
      ...walls('C1', 'C2', 'C5'),
      { kind: 'millgate', cell: 'C3' },
      ...trees('D4'),
    ],
    ground: reeds('E5'),
    set: { water: 5, house: 3, tree: 3, mill: 1 },
    main: {
      type: 'walk',
      from: 'B1',
      to: 'E3',
      text: 'Mario walks from his house to the bakery',
    },
    stars: [
      {
        type: 'houses',
        home: 'B1',
        n: 3,
        text: 'Three houses stand together, Mario\'s included',
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
      { type: 'forest', n: 3, text: 'Three trees stand together' },
    ],
    hint: { tool: 'mill', text: 'A mill right beside the gate lifts it, as long as the mill has water.' },
  },
  {
    // Trick (first landing, no bridge): the river is a road. Mario's boat
    // calls at every landing beside its way, so one landing on each bank
    // carries him across. The 3-star river also bends past his houses. The
    // obvious river runs straight down to the jetty and the houses stay home.
    id: 10,
    title: 'The river is a road',
    difficulty: 'Easy',
    scene:
      'The river cuts the village in two, and there is no bridge. Let the boat do the carrying, and see it to the jetty.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A4' },
      { kind: 'jetty', cell: 'E4' },
      { kind: 'home', cell: 'B1', who: 'Mario' },
      { kind: 'bakery', cell: 'D5' },
    ],
    start: [],
    ground: reeds('E1', 'B5'),
    set: { water: 6, landing: 2, house: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'B1',
        to: 'D5',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'B1',
        n: 3,
        text: "Three houses stand together, Mario's included",
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
    hint: {
      tool: 'landing',
      text: 'The boat gives a lift from one landing to another further along its way.',
    },
  },
  {
    // Trick (first fence): the river is the sheep's wall from the spring down,
    // and the gap at its end is closed with a fence, because a fence stops
    // sheep but Barb walks through its wicket. A house in the gap would stop
    // Barb too: that is the obvious plan, and it leaves her cut off.
    id: 11,
    title: 'Keep the cabbages',
    difficulty: 'Medium',
    scene: 'The sheep have their eyes on Barb’s cabbages. Barb would like to keep them (and still get to the bakery).',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'fold', cell: 'C1' },
      { kind: 'garden', cell: 'C5' },
      { kind: 'home', cell: 'D4', who: 'Barb' },
      { kind: 'bakery', cell: 'E1' },
    ],
    start: [],
    set: { water: 4, house: 1, mill: 1, fence: 2 },
    main: {
      type: 'sheep',
      from: 'C1',
      to: 'C5',
      text: 'The sheep stay out of Barb\'s garden',
    },
    stars: [
      {
        type: 'walk',
        from: 'D4',
        to: 'E1',
        text: 'Barb walks from her house to the bakery',
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'fence', text: 'A fence stops sheep, but people walk right through its gate.' },
  },
  {
    // Trick (first lantern): a row of houses lights the street, so houses and
    // lanterns compete for the same cells. The 3-star plan lets the cluster
    // of houses light Barb's way and spends one lantern on the gap. The
    // obvious plan does that but forgets the mill beside the river.
    id: 12,
    title: 'Light the way',
    difficulty: 'Medium',
    scene:
      'Night falls, and Barb walks to the bakery on lit ground only. Every window helps (houses are lamps too).',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'C5' },
      { kind: 'home', cell: 'B1', who: 'Barb' },
      { kind: 'bakery', cell: 'E5' },
    ],
    start: [{ kind: 'boulder', cell: 'C4' }],
    ground: reeds('A4'),
    set: { lantern: 3, house: 2, water: 3, mill: 1 },
    main: {
      type: 'walk',
      from: 'B1',
      to: 'E5',
      lit: true,
      text: 'Barb walks to the bakery on lit ground',
    },
    stars: [
      {
        type: 'houses',
        home: 'B1',
        n: 3,
        text: "Three houses stand together, Barb's included",
      },
      { type: 'riverside', n: 1, text: 'A house stands on the riverbank' },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: {
      tool: 'lantern',
      text: 'Windows light the street too, not only lanterns.',
    },
  },
  {
    // Trick (second mill gate): one mill in the corner of the wall drives two
    // doors at once, and Mario passes both on his way to the bakery. The
    // obvious river runs along row A straight to the jetty and never reaches
    // the corner, so the gates stay shut.
    id: 13,
    title: 'One wheel, two doors',
    difficulty: 'Medium',
    scene: 'Two old gates stand in the wall, and Mario has to pass both. One mill can drive them (if it stands in the right corner).',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A2' },
      { kind: 'bakery', cell: 'F6' },
      { kind: 'home', cell: 'B2', who: 'Mario' },
      { kind: 'jetty', cell: 'A5' },
    ],
    start: [
      ...walls('C2', 'C5', 'C6', 'E4', 'F4'),
      { kind: 'millgate', cell: 'C3' },
      { kind: 'millgate', cell: 'D4' },
      ...boulders('D1'),
    ],
    ground: reeds('A1', 'A4', 'A6'),
    set: { water: 7, house: 4, tree: 3, mill: 1 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'B2',
        to: 'F6',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'B2',
        n: 3,
        text: 'Three houses stand together, Mario\'s included',
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
    hint: { tool: 'mill', text: 'One mill can lift two gates, if it stands beside both.' },
  },
  {
    // Trick (second landing, with the bridge): one bridge for one walker, the
    // boat for the other. The bridge by the bakery is Mario's way; Barb boards
    // upstream and gets off by her mill. The obvious plan builds the bridge
    // and forgets that Barb is cut off by the wall on the east bank.
    id: 14,
    title: 'Both banks',
    difficulty: 'Hard',
    scene:
      'Mario and Barb both live on the wrong bank. One bridge, one boat, and a ride that only goes downstream.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A4' },
      { kind: 'jetty', cell: 'F4' },
      { kind: 'home', cell: 'C1', who: 'Mario' },
      { kind: 'home', cell: 'D2', who: 'Barb' },
      { kind: 'bakery', cell: 'B5' },
      { kind: 'millA', cell: 'E5', who: 'Barb' },
    ],
    start: walls('D4', 'D5', 'D6'),
    ground: reeds('A1', 'D3', 'F6'),
    set: { water: 6, bridge: 1, landing: 2, house: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'C1',
        to: 'B5',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'walk',
        from: 'D2',
        to: 'E5',
        text: 'Barb walks from her house to her mill',
      },
      {
        type: 'houses',
        home: 'C1',
        n: 3,
        text: "Three houses stand together, Mario's included",
      },
    ],
    hint: {
      tool: 'landing',
      text: 'A bridge serves one of them. The boat can carry the other.',
    },
  },
  {
    // Trick (mill gate with fence and sheep): an open gate lets the sheep
    // through too. The walk needs the gate open; a fence right behind it stops
    // the flock and lets Barb pass. The obvious plan opens the gate and
    // forgets the flock.
    id: 15,
    title: 'Open door, closed flock',
    difficulty: 'Hard',
    scene: 'Barb needs the old gate open, and the sheep are right behind her. (They have noticed the cabbages.)',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A6' },
      { kind: 'fold', cell: 'A1' },
      { kind: 'garden', cell: 'E5' },
      { kind: 'home', cell: 'B2', who: 'Barb' },
      { kind: 'bakery', cell: 'F1' },
    ],
    start: [
      ...walls('C1', 'C2', 'C5', 'C6'),
      { kind: 'millgate', cell: 'C3' },
      ...trees('D4'),
      ...bushes('B1'),
    ],
    set: { water: 4, house: 2, mill: 1, fence: 1 },
    main: {
      type: 'walk',
      from: 'B2',
      to: 'F1',
      text: 'Barb walks from her house to the bakery',
    },
    stars: [
      {
        type: 'sheep',
        from: 'A1',
        to: 'E5',
        text: 'The sheep stay out of Barb\'s garden',
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'fence', text: 'An open gate lets everyone through. A fence stops the sheep, not Barb.' },
  },
  {
    // Trick (lantern with landing): water needs no light, so the boat is the
    // cheapest lit road. Only the two landings and the stretches on land need
    // light. The obvious plan skips the river, lights the walk on foot, and
    // never sails the boat.
    id: 16,
    title: 'Night ferry',
    difficulty: 'Hard',
    scene: 'Night again, with a river between Barb and the bakery. The water needs no lamp, only the landings do.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'jetty', cell: 'F3' },
      { kind: 'home', cell: 'C1', who: 'Barb' },
      { kind: 'bakery', cell: 'D5' },
    ],
    start: [
      ...bushes('A5', 'C2'),
      ...boulders('D4', 'E5'),
    ],
    ground: [...reeds('A2', 'D3', 'F2'), ...rocks('D2')],
    set: { water: 5, house: 2, mill: 1, landing: 2, lantern: 2 },
    main: {
      type: 'walk',
      from: 'C1',
      to: 'D5',
      lit: true,
      text: 'Barb walks to the bakery on lit ground',
    },
    stars: [
      { type: 'boat', text: 'The boat reaches the jetty' },
      {
        type: 'houses',
        home: 'C1',
        n: 3,
        text: 'Three houses stand together, Barb\'s included',
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'landing', text: 'Water needs no light, but both landings do.' },
  },
];

export function puzzleById(id: number): Puzzle | undefined {
  return PUZZLES.find((p) => p.id === id);
}

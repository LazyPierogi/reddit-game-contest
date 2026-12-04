// The daily puzzles ("Trick of the Day", docs/GAME_DESIGN.md). Each one has an
// exact daily set and one trick from the existing rules; the obvious plan
// scores two stars. src/shared/puzzles.test.ts proves every puzzle with the
// solver and keeps the obvious plan (the trap) at two stars.
//
// Order = the judging week: #1 shows on 2026-12-09, #8 on 2026-12-16
// (see src/shared/daily.ts). Solutions live in the tests, not here.

import type { Puzzle } from './engine.ts';

const walls = (...cells: string[]) =>
  cells.map((cell) => ({ kind: 'wall' as const, cell }));

export const PUZZLES: readonly Puzzle[] = [
  {
    // Trick: underpass. No bridge; masonry in the river, carved.
    id: 1,
    title: 'Bram and the storm',
    difficulty: 'Easy',
    scene:
      'Bram must sail home before the storm, then fetch bread from the bakery.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A2' },
      { kind: 'jetty', cell: 'E4' },
      { kind: 'home', cell: 'C1', who: 'Bram' },
      { kind: 'bakery', cell: 'C5' },
    ],
    start: [],
    set: { water: 5, block: 1, house: 2, mill: 1, pickaxe: 1 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'C1',
        to: 'C5',
        text: 'Bram walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'C1',
        n: 3,
        text: "Three houses stand together, Bram's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'block', text: 'Masonry can stand in the river.' },
  },
  {
    // Trick: water arch for the river, gate for Mira.
    id: 2,
    title: "Mira's mill runs dry",
    difficulty: 'Easy',
    scene:
      'The old town wall cut off Mira’s mill from the spring. Bring the water back.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'millA', cell: 'E2', who: 'Mira' },
      { kind: 'home', cell: 'A5', who: 'Mira' },
    ],
    start: walls('C1', 'C2', 'C3', 'C4', 'C5'),
    set: { water: 4, house: 2, tree: 3, pickaxe: 2 },
    main: { type: 'mill', text: "Mira's mill turns" },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'E2',
        text: 'Mira walks from her house to her mill',
      },
      { type: 'forest', n: 3, text: 'A forest of 3 trees grows' },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
    hint: { tool: 'pickaxe', text: 'Water can run under a wall.' },
  },
  {
    // Trick: the river bends around Bram's row, so his street is the riverbank.
    id: 3,
    title: 'Houses by the water',
    difficulty: 'Medium',
    scene:
      'Bram’s neighbours want to live by the river, and Mira still needs her bread.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'E5' },
      { kind: 'home', cell: 'C3', who: 'Bram' },
      { kind: 'home', cell: 'A5', who: 'Mira' },
      { kind: 'bakery', cell: 'E1' },
    ],
    start: [],
    set: { water: 7, bridge: 1, house: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'E1',
        text: 'Mira walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'C3',
        n: 3,
        text: "Three houses stand together, Bram's included",
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
    hint: { tool: 'water', text: 'A river can bend around a village.' },
  },
  {
    // Trick: water under the old granary, carved; Bram walks over it.
    id: 4,
    title: 'The old granary',
    difficulty: 'Medium',
    scene:
      'An old stone granary stands in the meadow. Bram needs a river and a way to the bakery.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'jetty', cell: 'E3' },
      { kind: 'home', cell: 'C1', who: 'Bram' },
      { kind: 'bakery', cell: 'C5' },
      { kind: 'oak', cell: 'B2' },
    ],
    start: [{ kind: 'block', cell: 'C3' }],
    set: { water: 3, house: 2, mill: 1, pickaxe: 1 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'C1',
        to: 'C5',
        text: 'Bram walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'C1',
        n: 3,
        text: "Three houses stand together, Bram's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'pickaxe', text: 'Water can run under old stone.' },
  },
  {
    // Trick: two crossings, one bridge: the second one is an underpass.
    id: 5,
    title: 'Two errands',
    difficulty: 'Medium',
    scene:
      'Bram goes to the bakery and Mira to the old oak, but the village has only one bridge.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'jetty', cell: 'E3' },
      { kind: 'home', cell: 'B1', who: 'Bram' },
      { kind: 'bakery', cell: 'B5' },
      { kind: 'home', cell: 'D5', who: 'Mira' },
      { kind: 'oak', cell: 'D1' },
    ],
    start: ['C1', 'C2', 'C4', 'C5'].map((cell) => ({
      kind: 'tree' as const,
      cell,
    })),
    set: { water: 3, bridge: 1, block: 1, house: 2, pickaxe: 1 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'B1',
        to: 'B5',
        text: 'Bram walks from his house to the bakery',
      },
      {
        type: 'walk',
        from: 'D5',
        to: 'D1',
        text: 'Mira walks from her house to the old oak',
      },
      {
        type: 'houses',
        home: 'B1',
        n: 3,
        text: "Three houses stand together, Bram's included",
      },
    ],
    hint: { tool: 'block', text: 'Masonry can stand in the river.' },
  },
  {
    // Trick: carve the wall for the river; Mira walks over the gatehouse.
    id: 6,
    title: 'The old gatehouse',
    difficulty: 'Medium',
    scene:
      'The town wall has one old gatehouse, and the village has only one pickaxe.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'E5' },
      { kind: 'home', cell: 'A5', who: 'Mira' },
      { kind: 'bakery', cell: 'E1' },
    ],
    start: [...walls('C1', 'C2', 'C4', 'C5'), { kind: 'block', cell: 'C3' }],
    set: { water: 7, bridge: 1, house: 2, mill: 1, pickaxe: 1 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'E1',
        text: 'Mira walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'A5',
        n: 3,
        text: "Three houses stand together, Mira's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'pickaxe', text: 'Water can run under a wall.' },
  },
  {
    // Trick: arch for the river, gate for Bram, and the one bridge.
    id: 7,
    title: 'Behind the wall',
    difficulty: 'Hard',
    scene:
      'Market day. The boat must reach the jetty, and Bram must reach the bakery behind the old wall.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A2' },
      { kind: 'jetty', cell: 'F5' },
      { kind: 'home', cell: 'A5', who: 'Bram' },
      { kind: 'bakery', cell: 'F2' },
    ],
    start: walls('D1', 'D2', 'D3', 'D4', 'D5', 'D6'),
    set: { water: 7, bridge: 1, house: 3, mill: 1, pickaxe: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A5',
        to: 'F2',
        text: 'Bram walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'A5',
        n: 4,
        text: "Four houses stand together, Bram's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'pickaxe', text: 'One strike lets water through, another lets people through.' },
  },
  {
    // Trick: underpass, plus the wall (arch or gate).
    id: 8,
    title: 'Lantern night',
    difficulty: 'Hard',
    scene:
      'Tonight is the lantern festival. Mira must reach the bakery, and the river boat brings the lanterns.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'F6' },
      { kind: 'home', cell: 'A6', who: 'Mira' },
      { kind: 'bakery', cell: 'F1' },
    ],
    start: walls('D1', 'D2', 'D3', 'D4', 'D5'),
    set: { water: 9, block: 1, house: 3, mill: 1, pickaxe: 2 },
    main: { type: 'boat', text: 'The lantern boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A6',
        to: 'F1',
        text: 'Mira walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'A6',
        n: 4,
        text: "Four houses stand together, Mira's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
    hint: { tool: 'block', text: 'Masonry can stand in the river.' },
  },
];

export function puzzleById(id: number): Puzzle | undefined {
  return PUZZLES.find((p) => p.id === id);
}

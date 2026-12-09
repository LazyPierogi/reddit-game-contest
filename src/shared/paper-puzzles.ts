// The three paper-kit puzzles from the spike. They are no longer in the daily
// rotation; the engine tests use them as rule fixtures because the paper
// reference (docs/prototype/paper_kit.py) checks the same boards.

import type { Puzzle } from './engine.ts';

export const PAPER_PUZZLES: readonly Puzzle[] = [
  {
    id: 1,
    title: 'Mario and the storm',
    difficulty: 'Easy',
    scene:
      'Mario the fisherman must sail home before the storm, then fetch bread from the bakery.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'B1' },
      { kind: 'jetty', cell: 'D5' },
      { kind: 'home', cell: 'A3', who: 'Mario' },
      { kind: 'bakery', cell: 'E3' },
    ],
    start: [],
    set: { water: 6, bridge: 1, block: 1, house: 2, mill: 1, pickaxe: 1 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A3',
        to: 'E3',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'A3',
        n: 3,
        text: "Three houses stand together, Mario's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
  },
  {
    id: 2,
    title: "Barb's mill runs dry",
    difficulty: 'Medium',
    scene:
      'The old town wall cut off Barb’s mill from the spring. Bring the water back.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'millA', cell: 'E2', who: 'Barb' },
      { kind: 'home', cell: 'A5', who: 'Barb' },
    ],
    start: [
      { kind: 'wall', cell: 'C1' },
      { kind: 'wall', cell: 'C2' },
      { kind: 'wall', cell: 'C3' },
      { kind: 'wall', cell: 'C4' },
      { kind: 'wall', cell: 'C5' },
    ],
    set: { water: 4, block: 1, house: 2, tree: 3, pickaxe: 2 },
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
  },
  {
    id: 3,
    title: 'Lantern night',
    difficulty: 'Hard',
    scene:
      'Tonight is the lantern festival. Barb must reach the bakery, and the river boat brings the lanterns.',
    size: 6,
    anchors: [
      { kind: 'spring', cell: 'A1' },
      { kind: 'jetty', cell: 'F6' },
      { kind: 'home', cell: 'A6', who: 'Barb' },
      { kind: 'bakery', cell: 'F1' },
    ],
    start: [
      { kind: 'wall', cell: 'D1' },
      { kind: 'wall', cell: 'D2' },
      { kind: 'wall', cell: 'D3' },
    ],
    set: { water: 9, block: 1, house: 3, mill: 1, pickaxe: 2 },
    main: { type: 'boat', text: 'The lantern boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'A6',
        to: 'F1',
        text: 'Barb walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'A6',
        n: 4,
        text: "Four houses stand together, Barb's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
  },
];

export function paperPuzzle(id: number): Puzzle | undefined {
  return PAPER_PUZZLES.find((p) => p.id === id);
}

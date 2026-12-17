// Week 2 verb demos (2026-12-17): one small board per new verb, to see and
// play each rule in the local editor (`npm run local`, ?puzzle=9 to 12).
// Ids follow the daily numbering (Mario, 2026-12-17): 9 mill gate, 10 landing,
// 11 sheep, 12 lantern. They are the seeds of week 2's puzzles.
// Not daily puzzles: they never enter the rotation in daily.ts.

import type { Puzzle } from './engine.ts';

export const VERB_DEMOS: readonly Puzzle[] = [
  {
    id: 9,
    title: 'Demo: the mill gate',
    difficulty: 'Easy',
    scene: 'The old gate is shut. Its drum turns only when a mill stands right beside it and the mill has water.',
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
    set: { water: 1, mill: 1, house: 2 },
    main: {
      type: 'walk',
      from: 'A1',
      to: 'E3',
      text: 'Mario walks from his house to the bakery',
    },
    stars: [
      { type: 'mill', text: 'A mill turns' },
      {
        type: 'houses',
        home: 'A1',
        n: 3,
        text: "Three houses stand together, Mario's included",
      },
      { type: 'riverside', n: 1, text: 'A house stands on the riverbank' },
    ],
  },
  {
    id: 10,
    title: 'Demo: the landing',
    difficulty: 'Easy',
    scene: 'The river cuts the village in two. Mario rows to the bakery.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A3' },
      { kind: 'jetty', cell: 'E4' },
      { kind: 'home', cell: 'C1', who: 'Mario' },
      { kind: 'bakery', cell: 'C5' },
    ],
    start: [],
    ground: [{ kind: 'reeds', cell: 'D2' }],
    set: { water: 4, landing: 2, house: 2 },
    main: { type: 'boat', text: 'The boat reaches the jetty' },
    stars: [
      {
        type: 'walk',
        from: 'C1',
        to: 'C5',
        text: 'Mario walks from his house to the bakery',
      },
      {
        type: 'houses',
        home: 'C1',
        n: 2,
        text: "Two houses stand together, Mario's included",
      },
      { type: 'riverside', n: 2, text: 'Two houses stand on the riverbank' },
    ],
  },
  {
    id: 11,
    title: 'Demo: the sheep',
    difficulty: 'Easy',
    scene: 'The sheep love cabbages. Barb would rather keep hers.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'A5' },
      { kind: 'fold', cell: 'A1' },
      { kind: 'garden', cell: 'E5' },
      { kind: 'home', cell: 'E1', who: 'Barb' },
      { kind: 'bakery', cell: 'A3' },
    ],
    start: [],
    set: { water: 3, fence: 2, house: 2, mill: 1 },
    main: {
      type: 'sheep',
      from: 'A1',
      to: 'E5',
      text: "The sheep stay out of Barb's garden",
    },
    stars: [
      {
        type: 'walk',
        from: 'E1',
        to: 'A3',
        text: 'Barb walks from her house to the bakery',
      },
      {
        type: 'houses',
        home: 'E1',
        n: 3,
        text: "Three houses stand together, Barb's included",
      },
      { type: 'mill', text: 'A mill turns' },
    ],
  },
  {
    id: 12,
    title: 'Demo: lantern night',
    difficulty: 'Easy',
    scene: 'Night falls. Barb walks to the bakery, but only on lit ground.',
    size: 5,
    anchors: [
      { kind: 'spring', cell: 'E1' },
      { kind: 'home', cell: 'A1', who: 'Barb' },
      { kind: 'bakery', cell: 'C5' },
    ],
    start: [],
    // One water only: with two, a mill (its windows light too) and the houses
    // light the way and the lanterns go unused.
    set: { lantern: 2, house: 2, water: 1, mill: 1 },
    main: {
      type: 'walk',
      from: 'A1',
      to: 'C5',
      lit: true,
      text: 'Barb walks to the bakery on lit ground',
    },
    stars: [
      {
        type: 'houses',
        home: 'A1',
        n: 3,
        text: "Three houses stand together, Barb's included",
      },
      { type: 'riverside', n: 1, text: 'A house stands on the riverbank' },
      { type: 'mill', text: 'A mill turns' },
    ],
  },
];

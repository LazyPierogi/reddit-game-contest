// The local editor saves through tools/puzzles-serializer.mjs. A puzzle that
// goes through it must come back whole: a piece the serializer does not know
// would vanish from puzzles.ts without a word (millgate did, 2026-12-18).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Puzzle } from './engine.ts';
import { PUZZLES } from './puzzles.ts';

type Serializer = {
  formatPuzzleObject: (puzzle: Puzzle, leadingComments?: string) => string;
};

// A variable path keeps this plain-JS tool outside the typed source tree.
const serializerPath = '../../tools/puzzles-serializer.mjs';
const { formatPuzzleObject } = (await import(serializerPath)) as Serializer;

const cells =
  (kind: string) =>
  (...list: string[]) =>
    list.map((cell) => ({ kind, cell }));
const helpers = {
  walls: cells('wall'),
  trees: cells('tree'),
  bushes: cells('bush'),
  boulders: cells('boulder'),
  reeds: cells('reeds'),
  rocks: cells('rock'),
};

type Piece = { kind: string; cell: string };
const byCell = (a: Piece, b: Piece) =>
  a.cell.localeCompare(b.cell) || a.kind.localeCompare(b.kind);

function readBack(puzzle: Puzzle): Puzzle {
  const text = formatPuzzleObject(puzzle);
  const build = new Function(...Object.keys(helpers), `return ${text};`);
  return build(...Object.values(helpers)) as Puzzle;
}

// Piece order is not data; everything else must match exactly.
function normal(puzzle: Puzzle): unknown {
  return JSON.parse(
    JSON.stringify({
      ...puzzle,
      start: [...puzzle.start].sort(byCell),
      ground: [...(puzzle.ground ?? [])].sort(byCell),
    })
  );
}

for (const puzzle of PUZZLES) {
  test(`saving puzzle ${puzzle.id} from the editor loses nothing`, () => {
    assert.deepEqual(normal(readBack(puzzle)), normal(puzzle));
  });
}

// Daily content: which puzzle belongs to which UTC day.
// The hand-made puzzles rotate so that puzzle #1 shows on the first judging
// day and each judging day shows a different puzzle.

import type { Puzzle } from './engine.ts';
import { PUZZLES } from './puzzles.ts';

/** Clayhaven #1 is this UTC day: the first judging day (Mario, 2026-12-08).
 * Days before it get 0 or a negative number; only old test posts have them. */
export const FIRST_DAY = '2026-12-09';

/** First judging day (2026-12-09 to 2026-12-16): it shows PUZZLES[0]. */
export const ROTATION_START = '2026-12-09';

const DAY_MS = 86_400_000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function dayKeyOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isDayKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    DAY_KEY.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

/** 1-based day number: the N in "Clayhaven #N". */
export function dayNumber(dayKey: string): number {
  return Math.round((Date.parse(dayKey) - Date.parse(FIRST_DAY)) / DAY_MS) + 1;
}

export function puzzleForDay(dayKey: string): Puzzle {
  const n = dayNumber(dayKey) - dayNumber(ROTATION_START);
  const index = ((n % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const puzzle = PUZZLES[index];
  if (!puzzle) throw new Error('No puzzles defined');
  return puzzle;
}

// Daily content: which puzzle belongs to which UTC day.
// Spike rule: rotate the hand-made puzzles. The generator replaces this later.

import type { Puzzle } from './engine.ts';
import { PUZZLES } from './puzzles.ts';

/** Diorama #1 is this UTC day. */
export const FIRST_DAY = '2026-11-13';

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

/** 1-based day number: the N in "Diorama #N". */
export function dayNumber(dayKey: string): number {
  return Math.round((Date.parse(dayKey) - Date.parse(FIRST_DAY)) / DAY_MS) + 1;
}

export function puzzleForDay(dayKey: string): Puzzle {
  const n = dayNumber(dayKey);
  const index = (((n - 1) % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const puzzle = PUZZLES[index];
  if (!puzzle) throw new Error('No puzzles defined');
  return puzzle;
}

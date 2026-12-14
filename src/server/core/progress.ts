import { redis } from '@devvit/web/server';
import type { Progress } from '../../shared/api.ts';
import {
  evaluate,
  replay,
  resultRank,
  type Action,
  type Result,
} from '../../shared/engine.ts';
import { puzzleForDay } from '../../shared/daily.ts';

// One hash per day: field = userId, value = Progress JSON.
const redisKey = (dayKey: string) => `progress:${dayKey}`;

export async function loadProgress(
  dayKey: string,
  userId: string
): Promise<Progress | null> {
  const raw = await redis.hGet(redisKey(dayKey), userId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Progress;
  } catch {
    return null;
  }
}

export type Scored =
  { ok: true; result: Result } | { ok: false; invalidAt: number };

/** Replays the actions with the shared engine. The client never reports a score. */
export function score(dayKey: string, actions: Action[]): Scored {
  const puzzle = puzzleForDay(dayKey);
  const { state, invalidAt } = replay(puzzle, actions);
  if (invalidAt !== null) return { ok: false, invalidAt };
  return { ok: true, result: evaluate(puzzle, state.board) };
}

export type DayStats = { dayKey: string; players: number; withResult: number };

/** Mod-only tally for one day: logged-in players who saved moves, and how many have a result. */
export async function dayStats(dayKey: string): Promise<DayStats> {
  const rows = await redis.hGetAll(redisKey(dayKey));
  let withResult = 0;
  for (const raw of Object.values(rows)) {
    try {
      if ((JSON.parse(raw) as Progress).best) withResult++;
    } catch {
      // A corrupt row counts as a player with no result.
    }
  }
  return { dayKey, players: Object.keys(rows).length, withResult };
}

export async function saveProgress(
  dayKey: string,
  userId: string,
  actions: Action[],
  result: Result,
  lived: boolean
): Promise<Progress> {
  const previous = await loadProgress(dayKey, userId);
  const best =
    lived && resultRank(result) > resultRank(previous?.best ?? null)
      ? result
      : (previous?.best ?? null);
  const progress: Progress = { dayKey, actions, best, updatedAt: Date.now() };
  await redis.hSet(redisKey(dayKey), { [userId]: JSON.stringify(progress) });
  return progress;
}

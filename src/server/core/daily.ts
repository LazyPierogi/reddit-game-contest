import { context, reddit } from '@devvit/web/server';
import type { DioramaPostData } from '../../shared/api.ts';
import {
  dayKeyOf,
  dayNumber,
  isDayKey,
  puzzleForDay,
} from '../../shared/daily.ts';

/**
 * The day a request plays. A daily post is pinned to its own day through post
 * data; a post without a day (the demo post) always plays today (UTC).
 */
export function requestDayKey(): string {
  const pinned = (context.postData as Partial<DioramaPostData> | undefined)
    ?.dayKey;
  return isDayKey(pinned) ? pinned : dayKeyOf(new Date());
}

export function postTitle(dayKey: string): string {
  return `Clayhaven #${dayNumber(dayKey)} · ${puzzleForDay(dayKey).title}`;
}

/** Creates the daily post for a day. Pass no day for the always-today demo post. */
export async function createDioramaPost(dayKey?: string) {
  const postData: DioramaPostData | undefined = dayKey ? { dayKey } : undefined;
  return await reddit.submitCustomPost({
    title: dayKey ? postTitle(dayKey) : 'Clayhaven · today’s village',
    ...(postData ? { postData } : {}),
  });
}

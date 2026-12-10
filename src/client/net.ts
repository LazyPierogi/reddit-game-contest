// Server calls with a local fallback. Outside Reddit (local preview) and for
// logged-out players, progress lives in localStorage only.

import { context } from '@devvit/web/client';
import type {
  DioramaPostData,
  InitResponse,
  Progress,
  SaveResponse,
  ShareResponse,
} from '../shared/api.ts';
import { dayKeyOf, isDayKey, puzzleForDay } from '../shared/daily.ts';
import {
  evaluate,
  replay,
  resultRank,
  type Action,
  type Puzzle,
  type Result,
} from '../shared/engine.ts';

const storeKey = (dayKey: string) => `diorama:${dayKey}`;

function readLocal(dayKey: string): Progress | null {
  try {
    const raw = localStorage.getItem(storeKey(dayKey));
    return raw ? (JSON.parse(raw) as Progress) : null;
  } catch {
    return null;
  }
}

function writeLocal(progress: Progress): void {
  try {
    localStorage.setItem(storeKey(progress.dayKey), JSON.stringify(progress));
  } catch {
    // Storage can be blocked; the game still works for this session.
  }
}

async function call<T>(
  path: string,
  body?: unknown,
  timeoutMs = 6000
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => null)) as
      (T & { message?: string }) | null;
    if (!res.ok || !data)
      throw new Error(data?.message ?? `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** True inside a Reddit post (Devvit injects its context). */
export const onReddit = () => Boolean(context?.postId);
export const loggedIn = () => Boolean(context?.userId);

/**
 * Today's day without a server call: the post's pinned day, else UTC today.
 * Same rule as the server's requestDayKey(), so the inline view can show the
 * right puzzle before /api/init answers.
 */
export function localDayKey(): string {
  const pinned = (context?.postData as Partial<DioramaPostData> | undefined)
    ?.dayKey;
  if (isDayKey(pinned)) return pinned;
  // Local preview only: ?day=2026-12-09 picks a day to test its puzzle.
  if (!onReddit()) {
    const asked = new URLSearchParams(window.location.search).get('day');
    if (isDayKey(asked)) return asked;
  }
  return dayKeyOf(new Date());
}

export async function init(): Promise<InitResponse> {
  if (onReddit()) {
    try {
      const data = await call<InitResponse>('/api/init');
      if (isDayKey(data.dayKey)) {
        return { ...data, progress: data.progress ?? readLocal(data.dayKey) };
      }
    } catch (error) {
      console.warn('init offline', error);
    }
  }
  const dayKey = localDayKey();
  return { type: 'init', dayKey, username: null, progress: readLocal(dayKey) };
}

/**
 * `puzzle` is the puzzle the player is actually on. The local editor can open
 * a puzzle other than the day's (`?puzzle=N`, drafts), and scoring must follow
 * it; otherwise the result would come from a different puzzle's rules.
 */
export async function save(
  dayKey: string,
  puzzle: Puzzle,
  actions: Action[],
  lived: boolean
): Promise<Progress & { result: Result }> {
  const previous = readLocal(dayKey);
  const result = evaluate(puzzle, replay(puzzle, actions).state.board);
  // A puzzle that is not the day's own (local editor) never touches the day's stored progress.
  if (puzzle.id !== puzzleForDay(dayKey).id && !onReddit()) {
    return { dayKey, actions, best: result, updatedAt: Date.now(), result };
  }
  const localBest =
    lived && resultRank(result) > resultRank(previous?.best ?? null)
      ? result
      : (previous?.best ?? null);
  const local: Progress = {
    dayKey,
    actions,
    best: localBest,
    updatedAt: Date.now(),
  };
  writeLocal(local);
  if (!onReddit()) return { ...local, result };
  const data = await call<SaveResponse>('/api/save', {
    dayKey,
    actions,
    lived,
  });
  // Logged-out players get no server best; keep the local one.
  const best = data.progress.best ?? localBest;
  return { ...data.progress, best, result: data.result };
}

export async function share(
  dayKey: string,
  image: string
): Promise<ShareResponse> {
  return await call<ShareResponse>('/api/share', { dayKey, image }, 30000);
}

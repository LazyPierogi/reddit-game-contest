// Client-server contract. The server replays actions with the shared engine,
// so the client never reports a score; it only reports what the player did.

import type { Action, PlaceKind, Result } from './engine.ts';

export type Progress = {
  dayKey: string;
  actions: Action[];
  /** Best result among Bring to life runs. Failed runs never lower it. */
  best: Result | null;
  updatedAt: number;
};

export type InitResponse = {
  type: 'init';
  dayKey: string;
  username: string | null;
  progress: Progress | null;
};

export type SaveRequest = {
  dayKey: string;
  actions: Action[];
  /** True when the save comes from Bring to life (the only scored moment). */
  lived: boolean;
};

export type SaveResponse = { type: 'save'; progress: Progress; result: Result };

export type ShareRequest = { dayKey: string; image: string };
export type ShareResponse = {
  type: 'share';
  commentId: string;
  mediaUrl: string;
};

export type ErrorResponse = { status: 'error'; message: string };

/** Data attached to a daily post when it is created. */
export type DioramaPostData = { dayKey: string };

export const MAX_ACTIONS = 200;

const PLACE_KINDS: ReadonlySet<string> = new Set<PlaceKind>([
  'water',
  'bridge',
  'wall',
  'house',
  'tree',
  'mill',
  'landing',
  'fence',
  'lantern',
]);

/** Shape check for untrusted action lists. Rules are checked later by replay. */
export function parseActions(value: unknown): Action[] | null {
  if (!Array.isArray(value) || value.length > MAX_ACTIONS) return null;
  const out: Action[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) return null;
    const { t, tool, cell } = item as Record<string, unknown>;
    if (typeof cell !== 'number' || !Number.isInteger(cell)) return null;
    if (t === 'strike') out.push({ t, cell });
    else if (
      t === 'place' &&
      typeof tool === 'string' &&
      PLACE_KINDS.has(tool)
    ) {
      out.push({ t, tool: tool as PlaceKind, cell });
    } else return null;
  }
  return out;
}

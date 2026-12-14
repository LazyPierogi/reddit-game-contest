// What the player has already been taught, kept on this device. The intro
// (first session) is one flag; each tool has its own lesson, remembered across
// days, so a new puzzle with a new tool still gets one gentle introduction.

import { TOOL_LABEL } from './content.ts';
import type { Tool } from '../../shared/engine.ts';

export type IntroState = 'new' | 'done' | 'skipped';

export type Onboarding = {
  v: 1;
  archShown?: boolean;
  intro: IntroState;
  /** Lessons per tool: 1 = shown, 2+ = shown again, 'taught' once used. */
  tools: Partial<Record<Tool, number>>;
};

export const ONBOARDING_KEY = 'clayhaven:onboarding';
/** The previous water-only coach wrote this; it counts as a finished intro. */
export const LEGACY_COACH_KEY = 'diorama:coached';

/** A lesson that has been shown this often, or used once, is not shown again. */
export const LESSON_SHOWS_MAX = 2;
export const TAUGHT = 99;

type Backing = Pick<Storage, 'getItem' | 'setItem'>;

const fresh = (): Onboarding => ({ v: 1, intro: 'new', tools: {} });

function browserStorage(): Backing | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // blocked storage throws on access
  }
}

function lessonCounts(raw: unknown): Onboarding['tools'] {
  const valid: Onboarding['tools'] = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return valid;
  for (const [tool, count] of Object.entries(raw)) {
    if (Object.hasOwn(TOOL_LABEL, tool) && Number.isInteger(count) &&
        count >= 0 && count <= TAUGHT) valid[tool as Tool] = count;
  }
  return valid;
}

export function loadOnboarding(storage: Backing | null = browserStorage()): Onboarding {
  if (!storage) return fresh();
  try {
    const raw = storage.getItem(ONBOARDING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Onboarding>;
      if (parsed && parsed.v === 1) {
        return {
          v: 1,
          archShown: parsed.archShown === true,
          intro:
            parsed.intro === 'done' || parsed.intro === 'skipped'
              ? parsed.intro
              : 'new',
          tools: lessonCounts(parsed.tools),
        };
      }
    }
    if (storage.getItem(LEGACY_COACH_KEY) === '1') {
      return { v: 1, intro: 'done', tools: {} };
    }
  } catch {
    // Corrupt value: start over rather than break the game.
  }
  return fresh();
}

export function saveOnboarding(
  state: Onboarding,
  storage: Backing | null = browserStorage()
): void {
  try {
    storage?.setItem(ONBOARDING_KEY, JSON.stringify(state));
  } catch {
    // Private mode: the lessons show again next time, which is fine.
  }
}

export function lessonDue(state: Onboarding, tool: Tool): boolean {
  return (state.tools[tool] ?? 0) < LESSON_SHOWS_MAX;
}

export function noteLessonShown(state: Onboarding, tool: Tool): Onboarding {
  const seen = state.tools[tool] ?? 0;
  if (seen >= TAUGHT) return state;
  return { ...state, tools: { ...state.tools, [tool]: seen + 1 } };
}

export function markTaught(state: Onboarding, tool: Tool): Onboarding {
  if ((state.tools[tool] ?? 0) >= TAUGHT) return state;
  return { ...state, tools: { ...state.tools, [tool]: TAUGHT } };
}

export function finishIntro(state: Onboarding, how: 'done' | 'skipped'): Onboarding {
  // A replay must preserve the choice made on the first visit.
  return state.intro === 'new' ? { ...state, intro: how } : state;
}

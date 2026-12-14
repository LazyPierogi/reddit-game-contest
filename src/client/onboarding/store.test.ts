import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  finishIntro,
  LEGACY_COACH_KEY,
  lessonDue,
  loadOnboarding,
  markTaught,
  noteLessonShown,
  ONBOARDING_KEY,
  saveOnboarding,
} from './store.ts';

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
};

describe('onboarding memory', () => {
  it('starts new on a fresh device or without storage', () => {
    assert.equal(loadOnboarding(memory()).intro, 'new');
    assert.equal(loadOnboarding(null).intro, 'new');
  });

  it('counts the old water-only coach as a finished intro', () => {
    const state = loadOnboarding(memory({ [LEGACY_COACH_KEY]: '1' }));
    assert.equal(state.intro, 'done');
    assert.deepEqual(state.tools, {});
  });

  it('keeps the original preference after a replay', () => {
    const done = finishIntro(loadOnboarding(null), 'done');
    assert.equal(finishIntro(done, 'skipped'), done);
    const skipped = finishIntro(loadOnboarding(null), 'skipped');
    assert.equal(finishIntro(skipped, 'done'), skipped);
  });

  it('keeps valid counts when another saved lesson is corrupt', () => {
    const tools = { water: '1', tree: 99, mill: -1, house: 1.1, bridge: 100, unknown: 1 };
    const storage = memory({ [ONBOARDING_KEY]: JSON.stringify({ v: 1, tools }) });
    assert.deepEqual(loadOnboarding(storage).tools, { tree: 99 });
  });

  it('survives a corrupt value', () => {
    assert.equal(loadOnboarding(memory({ [ONBOARDING_KEY]: '{nope' })).intro, 'new');
    assert.equal(loadOnboarding(memory({ [ONBOARDING_KEY]: '{"v":9}' })).intro, 'new');
  });

  it('round-trips the intro and the per-tool lessons across days', () => {
    const store = memory();
    let state = loadOnboarding(store);
    state = finishIntro(state, 'skipped');
    state = markTaught(state, 'water');
    saveOnboarding(state, store);
    const back = loadOnboarding(store);
    assert.equal(back.intro, 'skipped');
    assert.ok(!lessonDue(back, 'water'));
    assert.ok(lessonDue(back, 'bridge'));
  });

  it('shows a lesson twice at most, and never again once the tool was used', () => {
    let state = loadOnboarding(memory());
    assert.ok(lessonDue(state, 'mill'));
    state = noteLessonShown(state, 'mill');
    assert.ok(lessonDue(state, 'mill'));
    state = noteLessonShown(state, 'mill');
    assert.ok(!lessonDue(state, 'mill'));
    state = markTaught(loadOnboarding(memory()), 'house');
    assert.ok(!lessonDue(state, 'house'));
    assert.equal(noteLessonShown(state, 'house'), state);
  });

  it('remembers the arch independently of the general pickaxe lesson', () => {
    const store = memory();
    const state = markTaught(loadOnboarding(store), 'pickaxe');
    assert.ok(!state.archShown);
    saveOnboarding({ ...state, archShown: true }, store);
    assert.equal(loadOnboarding(store).archShown, true);
  });

  it('keeps going when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(loadOnboarding(broken).intro, 'new');
    saveOnboarding(loadOnboarding(null), broken); // must not throw
  });
});

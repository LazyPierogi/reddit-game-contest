import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LANE_PRIORITY, LaneModel, type LaneKind } from './lane-model.ts';

const msg = (kind: LaneKind, text: string, ttl?: number) => ({
  kind,
  text,
  ...(ttl === undefined ? {} : { ttl }),
});

describe('guidance lane', () => {
  it('clears board explanations on tool pick but keeps save warnings', () => {
    const lane = new LaneModel();
    lane.set(msg('guide', 'tool lesson'), 0);
    lane.set({ ...msg('notice', 'wall'), clearOnToolPick: true }, 1);
    lane.toolPicked();
    assert.equal(lane.current(2)?.msg.text, 'tool lesson');
    lane.set(msg('notice', 'save failed'), 3);
    lane.toolPicked();
    assert.equal(lane.current(4)?.msg.text, 'save failed');
  });

  it('keeps the same lesson through hovers and refusals without queuing them', () => {
    const lane = new LaneModel();
    lane.set(msg('preview', 'old'), 0);
    lane.set({ ...msg('guide', 'Place water'), exclusive: true }, 1);
    const lesson = lane.current(1);
    assert.equal(lesson?.msg.text, 'Place water');
    for (const kind of ['preview', 'notice', 'error', 'tip'] as const) {
      lane.set(msg(kind, 'fixed piece'), 2);
      assert.deepEqual(lane.current(2), lesson);
    }
    lane.clear('guide');
    assert.equal(lane.current(3), null);
    lane.set(msg('error', 'fixed piece'), 4);
    assert.equal(lane.current(4)?.msg.text, 'fixed piece');
  });

  it('defers save and share results until the lesson ends, with time to read each', () => {
    const lane = new LaneModel();
    lane.set({ ...msg('guide', 'Place water'), exclusive: true }, 0);
    lane.set(msg('share', 'shared', 2000), 10);
    lane.set(msg('save', 'save failed', 3600), 20);
    lane.set(msg('error', 'fixed piece', 1000), 30);
    assert.equal(lane.current(9000)?.msg.kind, 'guide');
    lane.clear('guide');
    assert.equal(lane.current(9001)?.msg.kind, 'save');
    assert.equal(lane.nextExpiry(9001), 12601);
    assert.equal(lane.current(12601)?.msg.kind, 'share');
    assert.equal(lane.current(14601), null);
  });

  it('orders the kinds from refusal down to ambient tips', () => {
    const order: LaneKind[] = ['error', 'notice', 'preview', 'guide', 'hint', 'tip'];
    for (let i = 1; i < order.length; i++)
      assert.ok(LANE_PRIORITY[order[i - 1]!] > LANE_PRIORITY[order[i]!]);
  });

  it('shows one message at a time: the highest priority', () => {
    const lane = new LaneModel();
    lane.set(msg('tip', 'pick a piece'), 0);
    lane.set(msg('guide', 'tour step'), 0);
    lane.set(msg('hint', 'daily hint'), 0);
    assert.equal(lane.current(1)?.msg.text, 'tour step');
    lane.set(msg('error', 'not there', 1000), 10);
    assert.equal(lane.current(11)?.msg.text, 'not there');
  });

  it('falls back to what waited underneath when a message expires', () => {
    const lane = new LaneModel();
    lane.set(msg('guide', 'tour step'), 0);
    lane.set(msg('error', 'not there', 500), 100);
    assert.equal(lane.current(300)?.msg.text, 'not there');
    assert.equal(lane.nextExpiry(300), 600);
    assert.equal(lane.current(700)?.msg.text, 'tour step');
    assert.equal(lane.nextExpiry(700), null);
  });

  it('keeps a hint behind the tour and brings it back after', () => {
    const lane = new LaneModel();
    lane.set(msg('hint', 'daily hint'), 0);
    lane.set(msg('guide', 'tour step'), 0);
    assert.equal(lane.current(1)?.msg.text, 'tour step');
    lane.clear('guide');
    assert.equal(lane.current(2)?.msg.text, 'daily hint');
  });

  it('replaces a message of the same kind and changes its id', () => {
    const lane = new LaneModel();
    lane.set(msg('preview', 'a', 1000), 0);
    const first = lane.current(1)!;
    lane.set(msg('preview', 'b', 1000), 5);
    const second = lane.current(6)!;
    assert.equal(second.msg.text, 'b');
    assert.notEqual(first.id, second.id);
  });

  it('is empty once everything is cleared or expired', () => {
    const lane = new LaneModel();
    lane.set(msg('notice', 'x', 10), 0);
    assert.equal(lane.current(20), null);
    lane.set(msg('guide', 'y'), 0);
    lane.clearAll();
    assert.equal(lane.current(21), null);
    assert.ok(!lane.has('guide', 21));
  });
});

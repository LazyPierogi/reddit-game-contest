// The guidance lane's brain: one slot on screen, many senders. The highest
// priority message that has not expired shows; the rest wait underneath and
// come back when it goes. Pure, so node can test it.

export type LaneKind =
  'save' | 'share' | 'error' | 'notice' | 'preview' | 'guide' | 'hint' | 'tip';

/**
 * error: a refused move outside a teaching step.
 * notice: feedback the player just asked for (goal rule, removed piece).
 * preview: what a piece would do on the cell under the pointer or finger.
 * guide: the tutorial or a tool lesson.
 * hint: the daily hint.
 * tip: ambient nudges ("Pick a piece below").
 */
export const LANE_PRIORITY: Record<LaneKind, number> = {
  save: 8,
  share: 7,
  error: 6,
  notice: 5,
  preview: 4,
  guide: 3,
  hint: 2,
  tip: 1,
};

export type LaneAction = {
  label: string;
  run: () => void;
  primary?: boolean;
};

export type LaneMessage = {
  kind: LaneKind;
  text: string;
  clearOnToolPick?: boolean;
  /** Keep a teaching step stable while the player explores the board. */
  exclusive?: boolean;
  /** Bold first line (a tool name, "Your goal"). */
  title?: string;
  /** Smaller second line; dropped on short screens. */
  detail?: string;
  /** Progress through the first-session tour. */
  step?: { n: number; of: number };
  actions?: readonly LaneAction[];
  /** Milliseconds on screen; omit to stay until cleared. */
  ttl?: number;
};

const isStatus = (kind: LaneKind) => kind === 'save' || kind === 'share';

type Slot = { msg: LaneMessage; expires: number; id: number };

export class LaneModel {
  private slots = new Map<LaneKind, Slot>();
  private serial = 0;

  /** Sets (or replaces) the message of its kind. */
  set(msg: LaneMessage, now: number): void {
    if (msg.kind !== 'guide' && !isStatus(msg.kind) && this.teaching) return;
    if (msg.exclusive) {
      this.clear('preview');
      this.clear('error');
      this.clear('notice');
      this.clear('tip');
    }
    this.slots.set(msg.kind, {
      msg,
      // Save and share results get their full reading time once visible.
      expires: isStatus(msg.kind) || msg.ttl === undefined ? Infinity : now + msg.ttl,
      id: ++this.serial,
    });
  }

  get teaching(): boolean {
    return this.slots.get('guide')?.msg.exclusive === true;
  }

  clear(kind: LaneKind): void {
    this.slots.delete(kind);
  }

  toolPicked(): void {
    for (const [kind, slot] of this.slots) {
      if (slot.msg.clearOnToolPick) this.clear(kind);
    }
  }

  clearAll(): void {
    this.slots.clear();
  }

  has(kind: LaneKind, now: number): boolean {
    this.prune(now);
    return this.slots.has(kind);
  }

  /** The message to show now, with an id that changes when the message does. */
  current(now: number): { msg: LaneMessage; id: number } | null {
    this.prune(now);
    const lesson = this.slots.get('guide');
    if (lesson?.msg.exclusive) return lesson;
    let best: Slot | null = null;
    for (const [kind, slot] of this.slots) {
      if (!best || LANE_PRIORITY[kind] > LANE_PRIORITY[best.msg.kind])
        best = slot;
    }
    if (best && best.expires === Infinity && best.msg.ttl !== undefined)
      best.expires = now + best.msg.ttl;
    return best ? { msg: best.msg, id: best.id } : null;
  }

  /** When the visible message set next changes by itself, or null. */
  nextExpiry(now: number): number | null {
    this.prune(now);
    let next = Infinity;
    for (const slot of this.slots.values()) next = Math.min(next, slot.expires);
    return Number.isFinite(next) ? next : null;
  }

  private prune(now: number): void {
    for (const [kind, slot] of this.slots) {
      if (slot.expires <= now) this.slots.delete(kind);
    }
  }
}

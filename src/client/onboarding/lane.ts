// The guidance lane: the one place the game talks to the player. It floats
// above the tray on phones and sits in the left column on wide screens, so a
// message never lands on the board. game.css owns where it is; this owns what
// it says. Priorities live in lane-model.ts.

import { LaneModel, type LaneMessage } from './lane-model.ts';

export class Lane {
  private model = new LaneModel();
  private timer = 0;
  private shownId = -1;
  private readonly textEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly detailEl: HTMLElement;
  private readonly stepEl: HTMLElement;
  private readonly actionsEl: HTMLElement;

  constructor(private readonly root: HTMLElement) {
    this.titleEl = root.querySelector<HTMLElement>('.lane-title')!;
    this.textEl = root.querySelector<HTMLElement>('.lane-text')!;
    this.detailEl = root.querySelector<HTMLElement>('.lane-detail')!;
    this.stepEl = root.querySelector<HTMLElement>('.lane-step')!;
    this.actionsEl = root.querySelector<HTMLElement>('.lane-actions')!;
  }

  /** Shows `msg`, or queues it behind a higher-priority message. */
  set(msg: LaneMessage): void {
    this.model.set(msg, performance.now());
    this.render();
  }

  clear(kind: LaneMessage['kind']): void {
    this.model.clear(kind);
    this.render();
  }

  get teaching(): boolean {
    return this.model.teaching;
  }

  toolPicked(): void {
    this.model.toolPicked();
    this.render();
  }

  has(kind: LaneMessage['kind']): boolean {
    return this.model.has(kind, performance.now());
  }

  /** The element, for layout checks (insets, tests). */
  get element(): HTMLElement {
    return this.root;
  }

  private render(): void {
    clearTimeout(this.timer);
    const now = performance.now();
    const cur = this.model.current(now);
    const next = this.model.nextExpiry(now);
    if (next !== null) {
      this.timer = window.setTimeout(() => this.render(), Math.max(16, next - now));
    }
    if (!cur) {
      this.shownId = -1;
      this.root.hidden = true;
      delete this.root.dataset.kind;
      return;
    }
    if (cur.id === this.shownId) return;
    this.shownId = cur.id;
    const { msg } = cur;
    this.root.hidden = false;
    this.root.dataset.kind = msg.kind;
    this.root.setAttribute('aria-live', msg.kind === 'error' ? 'assertive' : 'polite');
    this.titleEl.textContent = msg.title ?? '';
    this.titleEl.hidden = !msg.title;
    this.textEl.textContent = msg.text;
    this.detailEl.textContent = msg.detail ?? '';
    this.detailEl.hidden = !msg.detail;
    this.stepEl.hidden = !msg.step;
    this.stepEl.replaceChildren(
      ...(msg.step
        ? Array.from({ length: msg.step.of }, (_, i) => {
            const dot = document.createElement('i');
            if (i < msg.step!.n) dot.className = 'on';
            return dot;
          })
        : [])
    );
    if (msg.step) this.stepEl.setAttribute('aria-label', `Step ${msg.step.n} of ${msg.step.of}`);
    this.actionsEl.hidden = !msg.actions?.length;
    this.actionsEl.replaceChildren(
      ...(msg.actions ?? []).map((a) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = a.primary ? 'lane-btn primary' : 'lane-btn';
        b.textContent = a.label;
        b.addEventListener('click', a.run);
        return b;
      })
    );
    // Restart the entrance so a new message reads as new.
    this.root.classList.remove('enter');
    void this.root.offsetWidth;
    this.root.classList.add('enter');
  }
}

// The hand cue: a finger that shows a gesture. `tap` glides to a target and
// presses it; `drag` carries a piece from the tray to a cell. It runs a few
// loops (never forever), re-aims when the layout or camera moves, and stays
// hidden with reduced motion (the mask and the pulsing tray say the same).

import type { Tool } from '../../shared/engine.ts';
import { createToolIcon } from '../icons.ts';
import type { Pt } from './geometry.ts';
import { INTRO } from './plan.ts';

export type Gesture =
  | { kind: 'tap'; from?: () => Pt | null; to: () => Pt | null }
  | { kind: 'drag'; tool: Tool; from: () => Pt | null; to: () => Pt | null };

/** The fingertip is at (13, 2) of the hand's 32-unit box; the piece rides above it. */
const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Hand {
  private anim: Animation | null = null;
  private ghostAnim: Animation | null = null;
  private gesture: Gesture | null = null;
  private loops = 1;

  constructor(
    private readonly el: HTMLElement,
    private readonly ghost: HTMLElement
  ) {}

  get active(): boolean {
    return this.gesture !== null;
  }

  show(gesture: Gesture, loops = 3): void {
    this.gesture = gesture;
    this.loops = loops;
    this.play();
  }

  hide(): void {
    this.gesture = null;
    this.stop();
    this.el.hidden = true;
    this.ghost.hidden = true;
  }

  /** Aims the same gesture again (resize, rotation, a moved target). */
  refresh(): void {
    if (this.gesture) this.play();
  }

  private stop(): void {
    this.anim?.cancel();
    this.ghostAnim?.cancel();
    this.anim = null;
    this.ghostAnim = null;
  }

  private play(): void {
    const g = this.gesture;
    this.stop();
    if (!g || reducedMotion()) {
      this.el.hidden = true;
      this.ghost.hidden = true;
      return;
    }
    const to = g.to();
    // Tray taps start just above the target. Only a drag carries a piece.
    const from = g.from ? g.from() : to && { x: to.x, y: to.y - 56 };
    if (!from || !to) {
      this.el.hidden = true;
      this.ghost.hidden = true;
      return;
    }
    const at = (p: Pt, s = 1) => `translate(${p.x}px, ${p.y}px) scale(${s})`;
    const opts: KeyframeAnimationOptions = {
      duration: INTRO.handLoopMs,
      iterations: this.loops,
    };
    this.el.hidden = false;
    if (g.kind === 'tap') {
      this.ghost.hidden = true;
      this.anim = this.el.animate(
        [
          { offset: 0, opacity: 0, transform: at(from) },
          { offset: 0.12, opacity: 1, transform: at(from), easing: 'ease-in-out' },
          { offset: 0.5, opacity: 1, transform: at(to) },
          { offset: 0.58, opacity: 1, transform: at(to, 0.82) },
          { offset: 0.68, opacity: 1, transform: at(to) },
          { offset: 0.82, opacity: 0, transform: at(to) },
          { offset: 1, opacity: 0, transform: at(to) },
        ],
        opts
      );
    } else {
      this.ghost.replaceChildren(createToolIcon(g.tool));
      this.ghost.hidden = false;
      this.anim = this.el.animate(
        [
          { offset: 0, opacity: 0, transform: at(from) },
          { offset: 0.1, opacity: 1, transform: at(from) },
          { offset: 0.2, opacity: 1, transform: at(from, 0.84), easing: 'ease-in-out' },
          { offset: 0.62, opacity: 1, transform: at(to, 0.84) },
          { offset: 0.72, opacity: 1, transform: at(to) },
          { offset: 0.86, opacity: 0, transform: at(to) },
          { offset: 1, opacity: 0, transform: at(to) },
        ],
        opts
      );
      // The piece rides just above the fingertip, then settles on the cell.
      const lift = (p: Pt, s: number) =>
        `translate(${p.x}px, ${p.y - 34}px) scale(${s})`;
      this.ghostAnim = this.ghost.animate(
        [
          { offset: 0, opacity: 0, transform: lift(from, 0.6) },
          { offset: 0.18, opacity: 0, transform: lift(from, 0.6) },
          { offset: 0.24, opacity: 1, transform: lift(from, 1), easing: 'ease-in-out' },
          { offset: 0.62, opacity: 1, transform: lift(to, 1) },
          { offset: 0.72, opacity: 1, transform: `translate(${to.x}px, ${to.y - 8}px) scale(0.8)` },
          { offset: 0.8, opacity: 0, transform: `translate(${to.x}px, ${to.y}px) scale(0.5)` },
          { offset: 1, opacity: 0, transform: `translate(${to.x}px, ${to.y}px) scale(0.5)` },
        ],
        opts
      );
    }
    const anim = this.anim;
    anim.onfinish = () => {
      if (this.anim !== anim) return;
      this.gesture = null;
      this.el.hidden = true;
      this.ghost.hidden = true;
    };
  }
}

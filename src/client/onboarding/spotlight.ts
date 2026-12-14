// The spotlight mask: the screen dims and soft, rounded cutouts light what the
// tour is about. A cutout follows a DOM element or board cells projected
// through the camera, so it stays put through rotation and resize.
//
// It never takes input (pointer-events: none) and never runs a frame loop of
// its own: it paints once when asked to, when the camera or layout moves, and
// for a short tween when the target changes. With nothing to show it is hidden.

import {
  boxPolygon,
  centroid,
  polygonBounds,
  scaleAbout,
  type Pt,
} from './geometry.ts';
import { INTRO } from './plan.ts';

export type SpotStrength = 'gentle' | 'strong';

export type SpotTarget =
  | { kind: 'el'; el: () => Element | null; pad?: number }
  | { kind: 'cells'; cells: readonly number[]; height?: number; pad?: number };

export type SpotRequest = {
  /** Same key = same target (it only tracks); a new key plays the tween. */
  key: string;
  targets: readonly SpotTarget[];
  strength: SpotStrength;
};

export type SpotHost = {
  /** Screen outline of a board cell (padding and height in world units). */
  cellPolygon(cell: number, pad: number, height: number): Pt[] | null;
};

/** How dark each strength dims the screen. Gentle is a hint, strong a stage light. */
export const DIM: Record<SpotStrength, number> = { gentle: 0.3, strong: 0.58 };
/** Corner radius of a cutout and the softness of its edge, in CSS px. */
const ROUND_PX = 8;
const FEATHER_PX = 10;
const INK = '43, 36, 32';

type Layer = { req: SpotRequest; alpha: number; grow: number };

export class Spotlight {
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private current: SpotRequest | null = null;
  private leaving: SpotRequest | null = null;
  private t = 1;
  private raf = 0;
  private painting = 0;
  private lastDump = '';

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly host: SpotHost
  ) {
    this.ctx = canvas.getContext('2d')!;
    canvas.hidden = true;
  }

  get active(): boolean {
    return this.current !== null;
  }

  get key(): string | null {
    return this.current?.key ?? null;
  }

  /** Lights `req`; null fades the mask out. */
  set(req: SpotRequest | null): void {
    if (!req && !this.current) return;
    if (req && this.current && req.key === this.current.key) {
      // Same stage: keep tracking, but a new strength or target set applies at once.
      this.current = req;
      this.refresh();
      return;
    }
    this.leaving = this.current;
    this.current = req;
    if (req) this.canvas.hidden = false;
    this.size();
    this.t = 0;
    if (this.reduced() || (!this.leaving && !this.current)) {
      this.t = 1;
      this.finish();
      this.paint();
      return;
    }
    this.tween();
  }

  /** Ends the mask at once, with no tween (a run starts, the page hides). */
  clear(): void {
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.painting);
    this.raf = 0;
    this.painting = 0;
    this.current = null;
    this.leaving = null;
    this.t = 1;
    this.canvas.hidden = true;
    this.canvas.removeAttribute('data-key');
    this.canvas.removeAttribute('data-cutouts');
    this.lastDump = '';
  }

  /** The camera, the layout, or a target moved: paint again, once per frame. */
  refresh(): void {
    if (!this.current && !this.leaving) return;
    if (this.raf || this.painting) return; // a tween or a queued paint covers it
    this.painting = requestAnimationFrame(() => {
      this.painting = 0;
      this.size();
      this.paint();
    });
  }

  private reduced(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private size(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (dpr === this.dpr && w === this.w && h === this.h && this.canvas.width > 0)
      return;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  private tween(): void {
    cancelAnimationFrame(this.painting);
    this.painting = 0;
    const start = performance.now();
    const step = (now: number) => {
      this.t = Math.min(1, (now - start) / INTRO.spotTweenMs);
      this.paint();
      if (this.t < 1) this.raf = requestAnimationFrame(step);
      else {
        this.raf = 0;
        this.finish();
      }
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(step);
  }

  private finish(): void {
    this.leaving = null;
    if (!this.current) {
      this.canvas.hidden = true;
      this.canvas.removeAttribute('data-key');
      this.canvas.removeAttribute('data-cutouts');
      this.lastDump = '';
    }
  }

  /** Screen outlines for a request, resolved now (so they follow the camera). */
  private shapes(req: SpotRequest): Pt[][] {
    const out: Pt[][] = [];
    for (const t of req.targets) {
      if (t.kind === 'el') {
        const el = t.el();
        if (!el || (el instanceof HTMLElement && el.hidden)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const pad = t.pad ?? 2;
        out.push(
          boxPolygon({
            x: r.left - pad,
            y: r.top - pad,
            w: r.width + pad * 2,
            h: r.height + pad * 2,
          })
        );
      } else {
        for (const cell of t.cells) {
          const poly = this.host.cellPolygon(cell, t.pad ?? 0.12, t.height ?? 0.35);
          if (poly && poly.length >= 3) out.push(poly);
        }
      }
    }
    return out;
  }

  private paint(): void {
    const { ctx, dpr } = this;
    const ease = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);
    const t = ease(this.t);
    const layers: Layer[] = [];
    if (this.leaving) layers.push({ req: this.leaving, alpha: 1 - t, grow: 1 + t * 0.12 });
    if (this.current) layers.push({ req: this.current, alpha: t, grow: 1.28 - t * 0.28 });

    // The dim itself eases between the strengths of the two stages.
    const dim =
      (this.leaving ? DIM[this.leaving.strength] * (1 - t) : 0) +
      (this.current ? DIM[this.current.strength] * t : 0);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.fillStyle = `rgba(${INK}, ${dim.toFixed(3)})`;
    ctx.fillRect(0, 0, this.w, this.h);

    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = FEATHER_PX * dpr;
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = ROUND_PX * 2;
    const dump: Pt[][] | null = import.meta.env.DEV ? [] : null;
    for (const layer of layers) {
      // Each cutout cuts as deep as its stage is shown, so stages cross-fade.
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.alpha));
      for (const poly of this.shapes(layer.req)) {
        const c = centroid(poly);
        const pts = layer.grow === 1 ? poly : scaleAbout(poly, c, layer.grow);
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (layer.req === this.current) dump?.push(poly);
      }
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';

    // A readable record of where the light is, for tests and debugging.
    if (dump && this.t >= 1 && this.current) {
      const text = JSON.stringify(
        dump.map((p) => {
          const b = polygonBounds(p);
          return [b.x, b.y, b.w, b.h].map(Math.round);
        })
      );
      if (text !== this.lastDump) {
        this.lastDump = text;
        this.canvas.dataset.key = this.current.key;
        this.canvas.dataset.strength = this.current.strength;
        this.canvas.dataset.cutouts = text;
      }
    }
  }
}

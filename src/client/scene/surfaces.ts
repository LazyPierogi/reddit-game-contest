// Hand-made surfaces painted at load time on small canvases: no image files,
// so the inline bundle stays light. Each surface has a colour map and a bump
// map from the same strokes, which gives the soft, pressed, toy-village relief
// of the render target (docs/art/render-target.png).

import * as THREE from 'three';

/** What a full-cell base is made of (GAME_DESIGN.md, full-cell bases). */
export type BaseKind =
  | 'cobbles' // cottage, bakery
  | 'footing' // watermill, old masonry
  | 'earth' // wall segment
  | 'gravel' // boulder
  | 'lush' // fruit bush, reeds
  | 'litter' // tree: mossy floor with fallen leaves
  | 'planks'; // jetty

export type Surface = { map: THREE.Texture; bump: THREE.Texture };

type Paint = (c: Ctx, b: Ctx, rnd: () => number, s: number) => void;
type Ctx = CanvasRenderingContext2D;

const SIZE = 256;
const cache = new Map<string, Surface>();

/** Small deterministic random source, so every load paints the same board. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rnd: () => number, list: readonly T[]): T =>
  list[Math.floor(rnd() * list.length)]!;

/** Wobbly closed blob, like a pebble pressed into clay. */
function pebble(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  rnd: () => number,
  points = 9
): void {
  ctx.beginPath();
  const pts: [number, number][] = [];
  for (let k = 0; k < points; k++) {
    const a = (k / points) * Math.PI * 2;
    const j = 0.86 + rnd() * 0.22;
    const px = Math.cos(a) * rx * j;
    const py = Math.sin(a) * ry * j;
    pts.push([
      x + px * Math.cos(rot) - py * Math.sin(rot),
      y + px * Math.sin(rot) + py * Math.cos(rot),
    ]);
  }
  // Smooth closed curve through midpoints.
  const mid = (p: [number, number], q: [number, number]) =>
    [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
  const m0 = mid(pts[pts.length - 1]!, pts[0]!);
  ctx.moveTo(m0[0], m0[1]);
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k]!;
    const m = mid(p, pts[(k + 1) % pts.length]!);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

/** Draws at the point and its wrapped copies, so the canvas tiles. */
function wrapped(s: number, x: number, y: number, r: number, draw: (x: number, y: number) => void): void {
  for (const dx of [-s, 0, s])
    for (const dy of [-s, 0, s]) {
      const px = x + dx;
      const py = y + dy;
      if (px + r < 0 || px - r > s || py + r < 0 || py - r > s) continue;
      draw(px, py);
    }
}

/** Lit stone: lighter toward the sun (upper left), darker rim. */
function litFill(ctx: Ctx, x: number, y: number, r: number, base: string, light: string, dark: string): void {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.15);
  g.addColorStop(0, light);
  g.addColorStop(0.55, base);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fill();
}

function domeFill(ctx: Ctx, x: number, y: number, r: number, peak = 255): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.1);
  g.addColorStop(0, `rgb(${peak},${peak},${peak})`);
  g.addColorStop(0.6, `rgb(${peak * 0.75},${peak * 0.75},${peak * 0.75})`);
  g.addColorStop(1, 'rgb(40,40,40)');
  ctx.fillStyle = g;
  ctx.fill();
}

function shade(hex: string, f: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return `#${c.getHexString()}`;
}

function speckle(ctx: Ctx, rnd: () => number, s: number, n: number, colors: readonly string[], rMin: number, rMax: number): void {
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = pick(rnd, colors);
    ctx.beginPath();
    ctx.arc(rnd() * s, rnd() * s, rMin + rnd() * (rMax - rMin), 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- painters

/** Rounded cobbles in loose courses with sandy joints. */
/** Rounded square with a wobbly outline: a cobble seen from above. */
function squircle(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  rnd: () => number
): void {
  const n = 12;
  const pts: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + 0.26;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const j = 0.93 + rnd() * 0.1;
    const px = Math.sign(ca) * Math.pow(Math.abs(ca), COBBLE.square) * rx * j;
    const py = Math.sign(sa) * Math.pow(Math.abs(sa), COBBLE.square) * ry * j;
    pts.push([
      x + px * Math.cos(rot) - py * Math.sin(rot),
      y + px * Math.sin(rot) + py * Math.cos(rot),
    ]);
  }
  const mid = (p: [number, number], q: [number, number]) =>
    [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
  ctx.beginPath();
  const m0 = mid(pts[n - 1]!, pts[0]!);
  ctx.moveTo(m0[0], m0[1]);
  for (let k = 0; k < n; k++) {
    const m = mid(pts[k]!, pts[(k + 1) % n]!);
    ctx.quadraticCurveTo(pts[k]![0], pts[k]![1], m[0], m[1]);
  }
  ctx.closePath();
}

/** Cobbled yard of the render target: honey stones, domed, tight dark joints. */
const COBBLE = {
  rows: 7,
  /** Joint between stones, in pixels of a 256 texture. */
  gap: 3.5,
  /** Outline exponent: 1 is an ellipse, lower is squarer. */
  square: 0.55,
  grout: '#6f4a2c',
  stones: ['#e9c58f', '#ddb47c', '#f1d4a3', '#d3a56d', '#e5bd86', '#cb9c64', '#efcd98'],
} as const;

const cobbles: Paint = (c, b, rnd, s) => {
  c.fillStyle = COBBLE.grout;
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#000';
  b.fillRect(0, 0, s, s);
  const step = s / COBBLE.rows;
  for (let r = 0; r < COBBLE.rows; r++) {
    let x = -rnd() * step;
    const x0 = x;
    // The row is laid to wrap exactly, so the texture tiles with no seam.
    const widths: number[] = [];
    while (x < x0 + s) {
      const w = step * (0.75 + rnd() * 0.6);
      widths.push(w);
      x += w;
    }
    const fit = s / (x - x0);
    x = x0;
    for (const w0 of widths) {
      const w = w0 * fit;
      const cx = x + w / 2;
      const y = r * step + step / 2 + (rnd() - 0.5) * step * 0.1;
      const rx = w / 2 - COBBLE.gap / 2;
      const ry = step / 2 - COBBLE.gap / 2 - rnd() * 1.5;
      const rot = (rnd() - 0.5) * 0.2;
      const base = pick(rnd, COBBLE.stones);
      const seed = rnd() * 1e9;
      const rr = Math.max(rx, ry);
      wrapped(s, cx, y, rr + 2, (px, py) => {
        // Body: lit from the upper left, darker toward the lower right.
        squircle(c, px, py, rx, ry, rot, random(seed));
        litFill(c, px, py, rr, base, shade(base, 1.14), shade(base, 0.72));
        c.strokeStyle = 'rgba(80,50,25,0.55)';
        c.lineWidth = 1.2;
        c.stroke();
        // Soft gloss near the top left, as on the target's polished stones.
        c.fillStyle = 'rgba(255,246,225,0.35)';
        c.beginPath();
        c.ellipse(px - rx * 0.3, py - ry * 0.35, rx * 0.35, ry * 0.22, -0.3, 0, Math.PI * 2);
        c.fill();
        squircle(b, px, py, rx, ry, rot, random(seed));
        domeFill(b, px, py, rr);
      });
      x += w;
    }
  }
  speckle(c, rnd, s, 60, ['rgba(110,70,35,0.25)', 'rgba(255,240,210,0.3)'], 0.8, 1.8);
};

/** Squared pale stones in courses: a mill's footing. */
const footing: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#a99a86';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#202020';
  b.fillRect(0, 0, s, s);
  const rows = 4;
  const h = s / rows;
  const tones = ['#ddd3c3', '#d3c8b6', '#e6ddcf', '#cbbfac'];
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * h;
    while (x < s) {
      const w = h * (1.0 + rnd() * 0.8);
      const gap = 5;
      const tone = pick(rnd, tones);
      const draw = (ctx: Ctx, fill: (ctx: Ctx) => void) => {
        ctx.beginPath();
        ctx.roundRect(x + gap / 2, r * h + gap / 2, w - gap, h - gap, 9);
        fill(ctx);
      };
      draw(c, (ctx) => {
        const g = ctx.createLinearGradient(x, r * h, x + w * 0.4, r * h + h);
        g.addColorStop(0, shade(tone, 1.07));
        g.addColorStop(1, shade(tone, 0.88));
        ctx.fillStyle = g;
        ctx.fill();
      });
      draw(b, (ctx) => {
        ctx.fillStyle = '#d0d0d0';
        ctx.fill();
      });
      // Soft bevel on the bump map.
      b.beginPath();
      b.roundRect(x + gap / 2 + 6, r * h + gap / 2 + 6, w - gap - 12, h - gap - 12, 6);
      b.fillStyle = '#f4f4f4';
      b.fill();
      x += w;
    }
  }
  speckle(c, rnd, s, 120, ['rgba(120,100,80,0.18)', 'rgba(255,250,240,0.25)'], 1, 2.5);
};

/** Pale gravel: many small pebbles, sun-warm. */
const gravel: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#cdb994';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#3a3a3a';
  b.fillRect(0, 0, s, s);
  const tones = ['#eadcc0', '#e0cfae', '#d6c3a0', '#f1e6d0', '#c9b591', '#dccdb4'];
  for (let k = 0; k < 900; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 2.6 + rnd() * 4.2;
    const tone = pick(rnd, tones);
    const rot = rnd() * Math.PI;
    const seed = rnd() * 1e9;
    wrapped(s, x, y, r, (px, py) => {
      pebble(c, px, py, r, r * 0.8, rot, random(seed), 7);
      litFill(c, px, py, r, tone, shade(tone, 1.08), shade(tone, 0.82));
      pebble(b, px, py, r, r * 0.8, rot, random(seed), 7);
      domeFill(b, px, py, r, 230);
    });
  }
};

/** Packed earth: warm brown, pressed flat, a few pebbles. */
const earth: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#b07f52';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);
  for (let k = 0; k < 40; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 14 + rnd() * 28;
    const tone = rnd() < 0.5 ? 'rgba(196,146,96,0.35)' : 'rgba(140,96,60,0.3)';
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fillStyle = tone;
      c.fill();
    });
  }
  speckle(c, rnd, s, 260, ['#c9986a', '#9a6d45', '#d8ae80', '#8c6040'], 1.2, 2.8);
  speckle(b, rnd, s, 260, ['#b0b0b0', '#5a5a5a'], 1.2, 3);
  for (let k = 0; k < 14; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 3 + rnd() * 4;
    pebble(c, x, y, r, r * 0.8, rnd() * 3, rnd, 7);
    litFill(c, x, y, r, '#d6c2a0', '#eadcc2', '#a8916f');
    pebble(b, x, y, r, r * 0.8, 0, rnd, 7);
    domeFill(b, x, y, r);
  }
};

/** Lush, darker green: dense rounded leaves. */
const lush: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#4f7a2c';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#303030';
  b.fillRect(0, 0, s, s);
  const tones = ['#5d8a31', '#6a9a38', '#4c7a2a', '#77a640', '#58842e'];
  for (let k = 0; k < 520; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 5 + rnd() * 6;
    const tone = pick(rnd, tones);
    const rot = rnd() * Math.PI;
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.ellipse(px, py, r, r * 0.62, rot, 0, Math.PI * 2);
      litFill(c, px, py, r, tone, shade(tone, 1.16), shade(tone, 0.78));
      b.beginPath();
      b.ellipse(px, py, r, r * 0.62, rot, 0, Math.PI * 2);
      domeFill(b, px, py, r, 240);
    });
  }
};

/** Mossy floor under a tree, with a few fallen leaves. */
const litter: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#7b8a40';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#606060';
  b.fillRect(0, 0, s, s);
  const moss = ['#86964a', '#728238', '#8f9e52', '#6c7c35'];
  for (let k = 0; k < 260; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 6 + rnd() * 10;
    const tone = pick(rnd, moss);
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      litFill(c, px, py, r, tone, shade(tone, 1.1), shade(tone, 0.85));
      b.beginPath();
      b.arc(px, py, r, 0, Math.PI * 2);
      domeFill(b, px, py, r, 200);
    });
  }
  const leaves = ['#c98a3e', '#b5672f', '#d9a24c', '#a65a2c'];
  for (let k = 0; k < 34; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 5 + rnd() * 3;
    c.beginPath();
    c.ellipse(x, y, r, r * 0.5, rnd() * Math.PI, 0, Math.PI * 2);
    c.fillStyle = pick(rnd, leaves);
    c.fill();
  }
};

/** Caramel planks with dark gaps and nail heads. */
const planks: Paint = (c, b, rnd, s) => {
  const n = 5;
  const w = s / n;
  c.fillStyle = '#6e4a2e';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#101010';
  b.fillRect(0, 0, s, s);
  const tones = ['#c08a58', '#b67f4e', '#c99563', '#ad7748'];
  for (let k = 0; k < n; k++) {
    const tone = pick(rnd, tones);
    const x = k * w + 3;
    c.beginPath();
    c.roundRect(x, -4, w - 6, s + 8, 6);
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, shade(tone, 1.08));
    g.addColorStop(1, shade(tone, 0.86));
    c.fillStyle = g;
    c.fill();
    b.beginPath();
    b.roundRect(x, -4, w - 6, s + 8, 6);
    b.fillStyle = '#e0e0e0';
    b.fill();
    // Grain.
    for (let g2 = 0; g2 < 6; g2++) {
      const gx = x + 5 + rnd() * (w - 16);
      c.strokeStyle = 'rgba(110,70,40,0.25)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(gx, 0);
      c.bezierCurveTo(gx + 3, s * 0.3, gx - 3, s * 0.7, gx + 1, s);
      c.stroke();
    }
    for (const y of [s * 0.12, s * 0.88]) {
      c.fillStyle = '#5a3c26';
      c.beginPath();
      c.arc(x + w * 0.5 - 3, y, 2.6, 0, Math.PI * 2);
      c.fill();
    }
  }
};

/**
 * Meadow detail: near-white so it multiplies the ground's vertex colours
 * (meadow, banks, river bed). Small rounded leaves, like pressed clay grass.
 */
const meadow: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#ececec';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, s, s);
  for (let k = 0; k < 40; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 20 + rnd() * 40;
    const v = rnd() < 0.5 ? 'rgba(255,255,240,0.22)' : 'rgba(200,205,170,0.2)';
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fillStyle = v;
      c.fill();
    });
  }
  for (let k = 0; k < 1600; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 3 + rnd() * 3.5;
    const rot = -0.6 + rnd() * 1.2;
    const lum = 216 + Math.floor(rnd() * 39);
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.ellipse(px, py, r * 0.55, r, rot, 0, Math.PI * 2);
      c.fillStyle = `rgb(${lum},${lum},${Math.max(180, lum - 14)})`;
      c.fill();
      b.beginPath();
      b.ellipse(px, py, r * 0.55, r, rot, 0, Math.PI * 2);
      domeFill(b, px, py, r, 200);
    });
  }
};

/**
 * Slab side, top to bottom: a meadow lip, an ochre band with a wavy lower
 * edge, then warm brown earth with clumps. u runs around the board, v down.
 */
const side: Paint = (c, b, rnd, s) => {
  const lip = 0.05 * s;
  const band = 0.34 * s;
  c.fillStyle = '#a5643a';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#606060';
  b.fillRect(0, 0, s, s);
  // Brown earth clumps.
  const browns = ['#aa6a3e', '#9c5f36', '#b5764a', '#93582f'];
  for (let k = 0; k < 700; k++) {
    const x = rnd() * s;
    const y = band + rnd() * (s - band);
    const r = 2.5 + rnd() * 5;
    const tone = pick(rnd, browns);
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.ellipse(px, py, r, r * 0.75, rnd() * 3, 0, Math.PI * 2);
      litFill(c, px, py, r, tone, shade(tone, 1.12), shade(tone, 0.85));
      b.beginPath();
      b.ellipse(px, py, r, r * 0.75, 0, 0, Math.PI * 2);
      domeFill(b, px, py, r, 190);
    });
  }
  // Ochre band with a soft wavy lower edge.
  c.beginPath();
  c.moveTo(0, 0);
  const waves = 3;
  for (let x = 0; x <= s; x += 4) {
    const y =
      band +
      Math.sin((x / s) * Math.PI * 2 * waves) * 4 +
      Math.sin((x / s) * Math.PI * 2 * (waves * 2 + 1)) * 2;
    c.lineTo(x, y);
  }
  c.lineTo(s, 0);
  c.closePath();
  const g = c.createLinearGradient(0, lip, 0, band);
  g.addColorStop(0, '#f2a948');
  g.addColorStop(1, '#e48f34');
  c.fillStyle = g;
  c.fill();
  for (let k = 0; k < 90; k++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(255,220,150,0.35)' : 'rgba(170,110,40,0.3)';
    c.beginPath();
    c.arc(rnd() * s, lip + rnd() * (band - lip - 4), 1.5 + rnd() * 2.5, 0, Math.PI * 2);
    c.fill();
  }
  // Meadow lip rolling over the edge.
  const lg = c.createLinearGradient(0, 0, 0, lip);
  lg.addColorStop(0, '#8fae4c');
  lg.addColorStop(1, '#76933c');
  c.fillStyle = lg;
  c.fillRect(0, 0, s, lip);
  // Darker toward the bottom: the slab sits in its own shadow.
  const dg = c.createLinearGradient(0, band, 0, s);
  dg.addColorStop(0, 'rgba(60,35,20,0)');
  dg.addColorStop(1, 'rgba(60,35,20,0.18)');
  c.fillStyle = dg;
  c.fillRect(0, band, s, s - band);
};

/** Cream lime plaster: soft mottles, hand-trowelled. */
const plaster: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#f2e3c6';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);
  for (let k = 0; k < 70; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 10 + rnd() * 30;
    const light = rnd() < 0.5;
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fillStyle = light ? 'rgba(255,248,232,0.35)' : 'rgba(214,190,150,0.22)';
      c.fill();
      b.beginPath();
      b.arc(px, py, r, 0, Math.PI * 2);
      b.fillStyle = light ? 'rgba(200,200,200,0.3)' : 'rgba(60,60,60,0.3)';
      b.fill();
    });
  }
  speckle(c, rnd, s, 160, ['rgba(170,140,100,0.25)', 'rgba(255,255,245,0.4)'], 0.8, 1.8);
};

/** Thick honey thatch: straw strands in overlapping courses. */
const thatch: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#d0902f';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#404040';
  b.fillRect(0, 0, s, s);
  const courses = 4;
  const h = s / courses;
  const straw = ['#f2c35e', '#e8ae45', '#f7d47c', '#d99b38', '#eebb52'];
  for (let r = 0; r < courses; r++) {
    for (let k = 0; k < 220; k++) {
      const x = rnd() * s;
      const y0 = r * h + rnd() * h * 0.3;
      const len = h * (0.6 + rnd() * 0.6);
      const bend = (rnd() - 0.5) * 6;
      c.strokeStyle = pick(rnd, straw);
      c.lineWidth = 1.5 + rnd() * 2;
      c.beginPath();
      c.moveTo(x, y0);
      c.quadraticCurveTo(x + bend, y0 + len / 2, x + bend * 0.5, y0 + len);
      c.stroke();
      b.strokeStyle = `rgba(230,230,230,${0.4 + rnd() * 0.5})`;
      b.lineWidth = 2;
      b.beginPath();
      b.moveTo(x, y0);
      b.quadraticCurveTo(x + bend, y0 + len / 2, x + bend * 0.5, y0 + len);
      b.stroke();
    }
    // Shadow under the next course.
    const g = c.createLinearGradient(0, (r + 1) * h - 10, 0, (r + 1) * h);
    g.addColorStop(0, 'rgba(120,70,20,0)');
    g.addColorStop(1, 'rgba(120,70,20,0.35)');
    c.fillStyle = g;
    c.fillRect(0, (r + 1) * h - 10, s, 10);
  }
};

/** Pale dressed stone in courses, for mill walls and old masonry. */
const masonry: Paint = (c, b, rnd, s) => footing(c, b, rnd, s);

/** Ripple glints for the water's emissive map: soft light streaks on black. */
const ripples: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#000';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);
  c.lineCap = 'round';
  for (let k = 0; k < 70; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const len = 14 + rnd() * 40;
    const bow = 3 + rnd() * 6;
    const alpha = 0.25 + rnd() * 0.55;
    wrapped(s, x, y, len, (px, py) => {
      c.strokeStyle = `rgba(255,255,255,${alpha})`;
      c.lineWidth = 2 + rnd() * 2.5;
      c.beginPath();
      c.moveTo(px - len / 2, py);
      c.quadraticCurveTo(px, py - bow, px + len / 2, py);
      c.stroke();
    });
  }
};

/** White water churned by the mill wheel: clumps of bubbles on transparent. */
const foam: Paint = (c, _b, rnd, s) => {
  c.clearRect(0, 0, s, s);
  for (let k = 0; k < 40; k++) {
    const cx = rnd() * s;
    const cy = rnd() * s;
    const spread = 10 + rnd() * 22;
    const n = 6 + Math.floor(rnd() * 12);
    for (let j = 0; j < n; j++) {
      const x = cx + (rnd() - 0.5) * spread * 2;
      const y = cy + (rnd() - 0.5) * spread;
      const r = 2.5 + rnd() * 7;
      const a = 0.55 + rnd() * 0.45;
      wrapped(s, x, y, r, (px, py) => {
        c.fillStyle = `rgba(255,255,255,${a})`;
        c.beginPath();
        c.arc(px, py, r, 0, Math.PI * 2);
        c.fill();
        // Bubble rim: a faint blue-grey ring makes clumps read as froth.
        c.strokeStyle = 'rgba(160,205,215,0.5)';
        c.lineWidth = 1;
        c.stroke();
      });
    }
  }
};

let fade: THREE.Texture | null = null;

/** Soft oval falloff (alpha map) so a foam patch has no hard edge. */
export function foamFade(): THREE.Texture {
  if (fade) return fade;
  const [el, c] = canvas(64);
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.5, '#e0e0e0');
  g.addColorStop(0.75, '#707070');
  g.addColorStop(1, '#000');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  fade = new THREE.CanvasTexture(el);
  return fade;
}

export type SurfaceKind =
  | BaseKind
  | 'meadow'
  | 'side'
  | 'plaster'
  | 'thatch'
  | 'masonry'
  | 'ripples'
  | 'foam';

const PAINTERS: Record<SurfaceKind, Paint> = {
  ripples,
  foam,
  plaster,
  thatch,
  masonry,
  cobbles,
  footing,
  earth,
  gravel,
  lush,
  litter,
  planks,
  meadow,
  side,
};

function canvas(size: number): [HTMLCanvasElement, Ctx] {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  return [el, el.getContext('2d')!];
}

/** Colour and bump textures for a surface, painted once and shared. */
export function surface(kind: SurfaceKind): Surface {
  let s = cache.get(kind);
  if (s) return s;
  const size = kind === 'meadow' || kind === 'side' ? SIZE * 2 : SIZE;
  const [cEl, c] = canvas(size);
  const [bEl, b] = canvas(size);
  PAINTERS[kind](c, b, random(kind.length * 7919 + kind.charCodeAt(0)), size);
  const map = new THREE.CanvasTexture(cEl);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bEl);
  for (const t of [map, bump]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  s = { map, bump };
  cache.set(kind, s);
  return s;
}

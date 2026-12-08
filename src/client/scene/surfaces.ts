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
  g.addColorStop(0.7, `rgb(${peak * 0.8},${peak * 0.8},${peak * 0.8})`);
  g.addColorStop(1, 'rgb(40,40,40)');
  ctx.fillStyle = g;
  ctx.fill();
}

const shadeCache = new Map<string, string>();
function shade(hex: string, f: number): string {
  const key = `${hex}|${f}`;
  let out = shadeCache.get(key);
  if (!out) {
    const c = new THREE.Color(hex);
    c.multiplyScalar(f);
    out = `#${c.getHexString()}`;
    shadeCache.set(key, out);
  }
  return out;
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
  gap: 1.4,
  /** Outline exponent: 1 is an ellipse, lower is squarer. */
  square: 0.75,
  grout: '#a9814f',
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
      const w = step * (0.65 + rnd() * 0.8);
      widths.push(w);
      x += w;
    }
    const fit = s / (x - x0);
    x = x0;
    for (const w0 of widths) {
      const w = w0 * fit;
      const cx = x + w / 2;
      const y = r * step + step / 2 + (rnd() - 0.5) * step * 0.22;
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
        c.strokeStyle = 'rgba(80,50,25,0.12)';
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
      const gap = 3;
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
};

/** Pale gravel: plump creamy-ivory river pebbles packed tightly with warm tan joints. */
const gravel: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#c29a6c';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#262626';
  b.fillRect(0, 0, s, s);
  const tones = ['#f6e6cd', '#efd9b8', '#e7cca4', '#faedd8', '#e2c59c'];
  for (let k = 0; k < 220; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 8 + rnd() * 7;
    const tone = pick(rnd, tones);
    const rot = rnd() * Math.PI;
    const seed = rnd() * 1e9;
    wrapped(s, x, y, r, (px, py) => {
      pebble(c, px, py, r, r * 0.8, rot, random(seed), 7);
      litFill(c, px, py, r, tone, shade(tone, 1.07), shade(tone, 0.86));
      c.strokeStyle = 'rgba(138,100,60,0.42)';
      c.lineWidth = 1.4;
      c.stroke();
      pebble(b, px, py, r, r * 0.8, rot, random(seed), 7);
      domeFill(b, px, py, r, 242);
    });
  }
};

/** Packed earth: sun-baked warm honey-terracotta dirt with pressed pebbles. */
const earth: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#c48648';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#7c7c7c';
  b.fillRect(0, 0, s, s);
  for (let k = 0; k < 44; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 14 + rnd() * 28;
    const light = rnd() < 0.5;
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      const fg = c.createRadialGradient(px, py, 0, px, py, r);
      fg.addColorStop(0, light ? 'rgba(222,166,102,0.34)' : 'rgba(148,94,48,0.28)');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = fg;
      c.fill();
    });
  }
  // Pressed clay soil dimples and warm grain.
  speckle(c, rnd, s, 55, ['rgba(226,174,116,0.42)', 'rgba(156,100,52,0.34)'], 1.2, 3.0);
  for (let k = 0; k < 28; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 2.6 + rnd() * 3.8;
    pebble(c, x, y, r, r * 0.78, rnd() * 3, rnd, 7);
    litFill(c, x, y, r, '#e2cba4', '#f4e4c4', '#ad8a60');
    pebble(b, x, y, r, r * 0.78, 0, rnd, 7);
    domeFill(b, x, y, r, 210);
  }
};

/** Lush, darker green: plush sculpted carpet of overlapping teardrop clay leaves. */
const lush: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#476321';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#202020';
  b.fillRect(0, 0, s, s);
  const tones = ['#6a8c2e', '#789c36', '#5c7e27', '#86aa3e', '#65882c'];
  // Overlapping chunky teardrop leaves with dark shadowed seams, matching the
  // carved clay leaf carpet under the bush and reeds in docs/art/render-target.png.
  for (let k = 0; k < 175; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const rx = 10 + rnd() * 9;
    const ry = rx * (0.64 + rnd() * 0.14);
    const tone = pick(rnd, tones);
    const rot = rnd() * Math.PI * 2;
    wrapped(s, x, y, rx + 3, (px, py) => {
      c.save();
      c.translate(px, py);
      c.rotate(rot);
      c.beginPath();
      c.moveTo(-rx, 0);
      c.quadraticCurveTo(-rx * 0.1, -ry * 1.15, rx, 0);
      c.quadraticCurveTo(-rx * 0.1, ry * 1.15, -rx, 0);
      c.closePath();
      litFill(c, -rx * 0.1, -ry * 0.15, rx * 1.1, tone, shade(tone, 1.2), shade(tone, 0.72));
      c.strokeStyle = 'rgba(38,56,16,0.45)';
      c.lineWidth = 1.6;
      c.stroke();
      c.restore();

      b.save();
      b.translate(px, py);
      b.rotate(rot);
      b.beginPath();
      b.moveTo(-rx, 0);
      b.quadraticCurveTo(-rx * 0.1, -ry * 1.15, rx, 0);
      b.quadraticCurveTo(-rx * 0.1, ry * 1.15, -rx, 0);
      b.closePath();
      domeFill(b, 0, 0, rx, 220 + Math.floor(rnd() * 35));
      b.restore();
    });
  }
};

/** Soft sunlit mossy floor under a tree: lush feathered meadow moss & clay tufts. */
const litter: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#9aa84f';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#686868';
  b.fillRect(0, 0, s, s);
  const moss = ['#a9b75b', '#8e9e45', '#b4bf64', '#84953f'];
  for (let k = 0; k < 110; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 12 + rnd() * 18;
    const tone = pick(rnd, moss);
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      const fg = c.createRadialGradient(px - r * 0.2, py - r * 0.2, 0, px, py, r);
      fg.addColorStop(0, shade(tone, 1.08));
      fg.addColorStop(0.65, tone);
      fg.addColorStop(1, 'rgba(154,168,79,0)');
      c.fillStyle = fg;
      c.fill();
      b.beginPath();
      b.arc(px, py, r * 0.75, 0, Math.PI * 2);
      domeFill(b, px, py, r * 0.75, 175);
    });
  }
  // Soft carved moss speckles like hand-sculpted grass clay around the roots.
  for (let k = 0; k < 55; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const rx = 5 + rnd() * 6;
    const ry = rx * 0.6;
    const rot = rnd() * Math.PI;
    wrapped(s, x, y, rx + 2, (px, py) => {
      c.beginPath();
      c.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
      c.fillStyle = rnd() < 0.5 ? 'rgba(182,196,94,0.35)' : 'rgba(104,124,42,0.28)';
      c.fill();
    });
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
    for (let g2 = 0; g2 < 3; g2++) {
      const gx = x + 5 + rnd() * (w - 16);
      c.strokeStyle = 'rgba(150,95,50,0.07)';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(gx, 0);
      c.bezierCurveTo(gx + 3, s * 0.3, gx - 3, s * 0.7, gx + 1, s);
      c.stroke();
    }
    for (const y of [s * 0.12, s * 0.88]) {
      c.fillStyle = 'rgba(110,72,44,0.45)';
      c.beginPath();
      c.arc(x + w * 0.5 - 3, y, 2.2, 0, Math.PI * 2);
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
  // Low-contrast olive mottling.
  for (let k = 0; k < 46; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 18 + rnd() * 40;
    const v = rnd() < 0.5 ? 'rgba(255,250,225,0.1)' : 'rgba(196,196,160,0.1)';
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fillStyle = v;
      c.fill();
    });
  }
  // Leaf shapes pressed into the clay: filled, tapered at both ends, often in
  // pairs, softly domed in the bump map so they catch the light.
  const leaf = (ctx: Ctx, px: number, py: number, a: number, len: number, wid: number) => {
    const ex = px + Math.cos(a) * len;
    const ey = py + Math.sin(a) * len;
    const nx = -Math.sin(a) * wid;
    const ny = Math.cos(a) * wid;
    const mx = (px + ex) / 2;
    const my = (py + ey) / 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(mx + nx, my + ny, ex, ey);
    ctx.quadraticCurveTo(mx - nx, my - ny, px, py);
  };
  // Clusters of leaves, as if a sprig was pressed into the clay.
  let cx = 0;
  let cy = 0;
  for (let k = 0; k < 140; k++) {
    if (k % 4 === 0) {
      cx = rnd() * s;
      cy = rnd() * s;
    }
    const x = cx + (rnd() - 0.5) * 30;
    const y = cy + (rnd() - 0.5) * 30;
    const len = 14 + rnd() * 9;
    const wid = len * (0.34 + rnd() * 0.12);
    const rot = rnd() * Math.PI * 2;
    const pair = rnd() < 0.6;
    const lit = rnd() < 0.55;
    wrapped(s, x, y, len + 4, (px, py) => {
      for (const side of pair ? [-1, 1] : [1]) {
        const a = rot + side * 0.5;
        leaf(c, px, py, a, len, wid);
        c.fillStyle = lit ? 'rgba(255,255,235,0.09)' : 'rgba(150,150,105,0.09)';
        c.fill();
        // Soft height gradient: raised along the midrib, falling to the rim.
        leaf(b, px, py, a, len, wid);
        b.fillStyle = '#8c8c8c';
        b.fill();
        leaf(b, px, py, a, len * 0.95, wid * 0.7);
        b.fillStyle = '#a8a8a8';
        b.fill();
        leaf(b, px, py, a, len * 0.9, wid * 0.35);
        b.fillStyle = '#c4c4c4';
        b.fill();
      }
    });
  }
  // A light grain so the clay never looks plastic.
};

/**
 * Slab side, top to bottom: a meadow lip, an ochre band with a wavy lower
 * edge, then warm brown earth with clumps. u runs around the board, v down.
 */
const side: Paint = (c, b, rnd, s) => {
  const lip = 0.016 * s;
  const band = 0.2 * s;
  c.fillStyle = '#935b41';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#606060';
  b.fillRect(0, 0, s, s);
  // Brown earth clumps.
  const browns = ['#a05e3a', '#8f5434', '#ab6c46', '#84492e'];
  for (let k = 0; k < 45; k++) {
    const x = rnd() * s;
    const y = band + rnd() * (s - band);
    const r = 14 + rnd() * 16;
    const tone = pick(rnd, browns);
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.ellipse(px, py, r, r * 0.75, rnd() * 3, 0, Math.PI * 2);
      // Feathered clod: lit centre fading into the earth.
      const fg = c.createRadialGradient(px - r * 0.25, py - r * 0.25, 0, px, py, r);
      fg.addColorStop(0, shade(tone, 1.08));
      fg.addColorStop(0.7, tone);
      fg.addColorStop(1, 'rgba(147,91,65,0)');
      c.fillStyle = fg;
      c.fill();
      b.beginPath();
      b.ellipse(px, py, r, r * 0.75, 0, 0, Math.PI * 2);
      domeFill(b, px, py, r, 190);
    });
  }
  // Broad, soft clods that read at board scale.
  for (let k = 0; k < 22; k++) {
    const x = rnd() * s;
    const y = band + 20 + rnd() * (s - band - 20);
    const r = 26 + rnd() * 16;
    const dark = rnd() < 0.5;
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.ellipse(px, py, r, r * 0.6, 0, 0, Math.PI * 2);
      c.fillStyle = dark ? 'rgba(90,48,26,0.18)' : 'rgba(190,120,72,0.16)';
      c.fill();
      b.beginPath();
      b.ellipse(px, py, r, r * 0.6, 0, 0, Math.PI * 2);
      b.fillStyle = dark ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';
      b.fill();
    });
  }
  // Ochre band with a soft wavy lower edge.
  c.beginPath();
  c.moveTo(0, 0);
  const waves = 2;
  for (let x = 0; x <= s; x += 4) {
    const y =
      band +
      Math.sin((x / s) * Math.PI * 2 * waves) * 9 +
      Math.sin((x / s) * Math.PI * 2 * (waves * 3 + 1)) * 3;
    c.lineTo(x, y);
  }
  c.lineTo(s, 0);
  c.closePath();
  const g = c.createLinearGradient(0, lip, 0, band);
  g.addColorStop(0, '#e9a360');
  g.addColorStop(1, '#d18b4a');
  c.fillStyle = g;
  c.fill();
  // Meadow lip rolling over the edge.
  const lg = c.createLinearGradient(0, 0, 0, lip);
  lg.addColorStop(0, '#a6aa5a');
  lg.addColorStop(1, '#c49a4e');
  c.fillStyle = lg;
  // The grass rolls over the edge unevenly.
  c.beginPath();
  c.moveTo(0, 0);
  for (let x = 0; x <= s; x += 4)
    c.lineTo(x, lip * (0.7 + 0.5 * Math.sin((x / s) * Math.PI * 6) * Math.sin((x / s) * Math.PI * 2 + 1)));
  c.lineTo(s, 0);
  c.closePath();
  c.fill();
  // Darker toward the bottom: the slab sits in its own shadow.
  const dg = c.createLinearGradient(0, band, 0, s);
  dg.addColorStop(0, 'rgba(60,35,20,0)');
  dg.addColorStop(1, 'rgba(60,35,20,0.18)');
  c.fillStyle = dg;
  c.fillRect(0, band, s, s - band);
};

/** Cream lime plaster: warm butter-bisque mottles, hand-trowelled. */
const plaster: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#f8e2b8';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);
  for (let k = 0; k < 28; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 24 + rnd() * 40;
    const light = rnd() < 0.5;
    wrapped(s, x, y, r, (px, py) => {
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      // Feathered: soft radial falloff, no hard rim.
      const fg = c.createRadialGradient(px, py, 0, px, py, r);
      fg.addColorStop(0, light ? 'rgba(255,246,220,0.34)' : 'rgba(216,172,110,0.24)');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = fg;
      c.fill();
      b.beginPath();
      b.arc(px, py, r, 0, Math.PI * 2);
      const bg = b.createRadialGradient(px, py, 0, px, py, r);
      bg.addColorStop(0, light ? 'rgba(200,200,200,0.3)' : 'rgba(60,60,60,0.3)');
      bg.addColorStop(1, 'rgba(128,128,128,0)');
      b.fillStyle = bg;
      b.fill();
    });
  }
};

/** Thick honey thatch: warm golden straw strands in overlapping courses. */
const thatch: Paint = (c, b, rnd, s) => {
  c.fillStyle = '#e3a542';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#404040';
  b.fillRect(0, 0, s, s);
  const courses = 4;
  const h = s / courses;
  const straw = ['#eba947', '#f5c768', '#efb857', '#dc9938', '#f8d27a'];
  for (let r = 0; r < courses; r++) {
    for (let k = 0; k < 85; k++) {
      const x = rnd() * s;
      const y0 = r * h + (rnd() - 0.3) * h * 0.7;
      const len = h * (0.8 + rnd() * 0.7);
      const bend = (rnd() - 0.5) * 6;
      c.strokeStyle = pick(rnd, straw);
      c.lineWidth = 3 + rnd() * 3.5;
      c.beginPath();
      c.moveTo(x, y0);
      c.quadraticCurveTo(x + bend, y0 + len / 2, x + bend * 0.5, y0 + len);
      c.stroke();
      b.strokeStyle = `rgba(230,230,230,${0.1 + rnd() * 0.15})`;
      b.lineWidth = 4;
      b.beginPath();
      b.moveTo(x, y0);
      b.quadraticCurveTo(x + bend, y0 + len / 2, x + bend * 0.5, y0 + len);
      b.stroke();
    }
    // Shadow under the next course.
    const g = c.createLinearGradient(0, (r + 1) * h - 10, 0, (r + 1) * h);
    g.addColorStop(0, 'rgba(120,70,20,0)');
    g.addColorStop(1, 'rgba(120,70,20,0.07)');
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
  // Broken, warped glints: short bright crescents of varying width.
  c.lineCap = 'round';
  // Groups of overlapping streaks at two scales, each tapered at both ends.
  for (let k = 0; k < 9; k++) {
    const gx = rnd() * s;
    const gy = rnd() * s;
    const big = rnd() < 0.4;
    const n = 2 + Math.floor(rnd() * 3);
    for (let j = 0; j < n; j++) {
      const x = gx + (rnd() - 0.5) * 18;
      const y = gy + j * (big ? 7 : 4) + rnd() * 3;
      const len = big ? 26 + rnd() * 26 : 8 + rnd() * 12;
      const bow = (rnd() - 0.5) * (big ? 12 : 5);
      const alpha = 0.35 + rnd() * 0.45;
      const width = big ? 2.5 + rnd() * 3.5 : 1.2 + rnd() * 2;
      wrapped(s, x, y, len, (px, py) => {
        // A lens shape: thick in the middle, pointed at the ends.
        c.fillStyle = `rgba(255,255,255,${alpha})`;
        c.beginPath();
        c.moveTo(px - len / 2, py);
        c.quadraticCurveTo(px, py - bow - width, px + len / 2, py);
        c.quadraticCurveTo(px, py - bow + width, px - len / 2, py);
        c.fill();
      });
    }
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

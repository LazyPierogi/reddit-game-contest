// Dry-stone wall and carved archway matching docs/art/render-target.png:
// plump warm-ivory limestone blocks with crisp recessed joints, a natural
// narrow zig-zag fissure on carvable segments, and a bold wide-open arch of
// seven wedge-shaped voussoirs when carved with the pickaxe.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEVEL } from './look.ts';
import { random, surface } from './surfaces.ts';

/** Bright, warm sunlit ivory-limestone tints matching docs/art/render-target.png. */
const WALL_TINTS = [
  0xf2e6d1,
  0xe8d9bf,
  0xf7eedc,
  0xdfd0b4,
  0xede0c8,
  0xe4d5ba,
] as const;

const WALL = {
  thick: 0.27,
  top: 0.46,
  courses: 3,
  opening: 0.5,
  /** Height from ground to the arch springing line (3 chunky pillar blocks). */
  spring: 0.43,
  /** Radial thickness of the wedge voussoirs crowning the arch. */
  archThick: 0.185,
  voussoirs: 7,
  joint: 0.011,
  mortar: 0x5c4330,
  fissure: 0x3b2618,
  variants: 6,
} as const;

const geoCache = new Map<string, THREE.BufferGeometry>();
let sharedStoneMat: THREE.MeshStandardMaterial | null = null;

function jitter(rnd: () => number, a: number): number {
  return (rnd() - 0.5) * 2 * a;
}

function cachedGeo(
  key: string,
  make: () => THREE.BufferGeometry
): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

/** One shared bright ivory-limestone material (keeps subtle bump, no yellow tint multiply). */
function wallStoneMat(): THREE.MeshStandardMaterial {
  if (!sharedStoneMat) {
    const s = surface('plaster');
    sharedStoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap: s.bump,
      bumpScale: 0.48,
      roughness: 0.84,
      metalness: 0,
      emissive: 0x4a3d2b,
      emissiveIntensity: 0.08,
    });
  }
  return sharedStoneMat;
}

/**
 * Unit plump limestone block (1 x 1 x 1, scaled per stone): pillow-rounded
 * edges with gentle hand-chiselled corner wobble, a softly domed top face, and
 * per-stone limestone tint + baked seam occlusion in vertex colours so all
 * stones in a wall merge into a single draw call.
 */
function plumpBlockGeo(variant: number, tintIdx: number): THREE.BufferGeometry {
  const tintHex = WALL_TINTS[tintIdx % WALL_TINTS.length]!;
  return cachedGeo(`wblock-${variant}-${tintHex}`, () => {
    const box = new RoundedBoxGeometry(1, 1, 1, 1, 0.22);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box);
    box.dispose();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const rnd = random(variant * 977 + 53);
    const corners = Array.from({ length: 8 }, () => [
      jitter(rnd, 0.042),
      jitter(rnd, 0.042),
      jitter(rnd, 0.03),
    ]);
    const tint = new THREE.Color(tintHex);
    const uv = new Float32Array(p.count * 2);
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    const u0 = rnd();

    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = (v.x > 0 ? 1 : 0) + (v.y > 0 ? 2 : 0) + (v.z > 0 ? 4 : 0);
      const [cx, cy, cz] = corners[k]!;
      const topCrown =
        v.y > 0.25 ? 0.045 * Math.max(0, 1 - (v.x * v.x + v.z * v.z) * 2.4) : 0;
      v.x += cx! * Math.abs(v.x) * 2;
      v.y += cy! * Math.abs(v.y) * 2 + topCrown;
      v.z += cz! * Math.abs(v.z) * 2;
      p.setXYZ(i, v.x, v.y, v.z);

      uv[i * 2] = u0 + (v.x + v.z * 0.65) * 0.55;
      uv[i * 2 + 1] = u0 + (v.y + v.z * 0.35) * 0.55;

      const ax = Math.abs(v.x);
      const ay = Math.abs(v.y);
      const az = Math.abs(v.z);
      const edgeProx =
        Math.max(0, ax - 0.34) + Math.max(0, ay - 0.34) + Math.max(0, az - 0.34);
      const bottomShade = v.y < -0.25 ? 0.92 : 1.0;
      const topLift = v.y > 0.3 ? 1.04 : 1.0;
      const s = Math.max(0.76, Math.min(1.06, (1.03 - edgeProx * 0.42) * bottomShade * topLift));
      col.set([tint.r * s, tint.g * s * 0.99, tint.b * s * 0.97], i * 3);
    }

    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * True trapezoidal arch voussoir wedge: wider on the outer arch curve (+y) than
 * on the inner opening (-y), with plump cushion bevels and baked tint + joint AO.
 */
function voussoirGeo(
  variant: number,
  tintIdx: number,
  innerW: number,
  outerW: number,
  radialH: number,
  depth: number
): THREE.BufferGeometry {
  const tintHex = WALL_TINTS[tintIdx % WALL_TINTS.length]!;
  const key = `voussoir-${variant}-${tintHex}-${innerW.toFixed(3)}-${outerW.toFixed(3)}-${radialH.toFixed(3)}-${depth.toFixed(3)}`;
  return cachedGeo(key, () => {
    const box = new RoundedBoxGeometry(1, 1, 1, 1, 0.22);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box);
    box.dispose();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const rnd = random(variant * 613 + 19);
    const corners = Array.from({ length: 8 }, () => [
      jitter(rnd, 0.03),
      jitter(rnd, 0.03),
      jitter(rnd, 0.025),
    ]);
    const tint = new THREE.Color(tintHex);
    const uv = new Float32Array(p.count * 2);
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    const u0 = rnd();

    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = (v.x > 0 ? 1 : 0) + (v.y > 0 ? 2 : 0) + (v.z > 0 ? 4 : 0);
      const [cx, cy, cz] = corners[k]!;
      const t = v.y + 0.5;
      const w = innerW + (outerW - innerW) * t;
      const x = (v.x + cx! * Math.abs(v.x) * 1.4) * w;
      const y = (v.y + cy! * Math.abs(v.y) * 1.4) * radialH;
      const z = (v.z + cz! * Math.abs(v.z) * 1.4) * depth;
      p.setXYZ(i, x, y, z);

      uv[i * 2] = u0 + (v.x + v.z * 0.6) * 0.55;
      uv[i * 2 + 1] = u0 + (v.y + v.z * 0.35) * 0.55;

      const edgeProx =
        Math.max(0, Math.abs(v.x) - 0.34) +
        Math.max(0, Math.abs(v.y) - 0.34) +
        Math.max(0, Math.abs(v.z) - 0.34);
      const innerShadow = 0.88 + 0.16 * t;
      const s = Math.max(0.74, Math.min(1.06, (1.02 - edgeProx * 0.42) * innerShadow));
      col.set([tint.r * s, tint.g * s * 0.99, tint.b * s * 0.97], i * 3);
    }

    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

function blockMesh(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rnd: () => number,
  rotZ = 0
): THREE.Mesh {
  const m = new THREE.Mesh(
    plumpBlockGeo(
      Math.floor(rnd() * WALL.variants),
      Math.floor(rnd() * WALL_TINTS.length)
    ),
    wallStoneMat()
  );
  m.position.set(x, y, z);
  m.rotation.set(jitter(rnd, 0.022), jitter(rnd, 0.032), rotZ + jitter(rnd, 0.026));
  m.scale.set(w, h, d);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function mortarBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: number
): THREE.Mesh {
  const m = new THREE.Mesh(
    cachedGeo(
      `mbox-${w.toFixed(3)}-${h.toFixed(3)}-${d.toFixed(3)}-${hex}`,
      () => {
        const box = new RoundedBoxGeometry(w, h, d, 1, 0.018);
        const g = mergeVertices(box, 1e-4);
        box.dispose();
        const count = g.getAttribute('position').count;
        // Flat UV at origin keeps plaster bump completely smooth on mortar core.
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        const col = new Float32Array(count * 3);
        const c = new THREE.Color(hex);
        for (let i = 0; i < count; i++) col.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return g;
      }
    ),
    wallStoneMat()
  );
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * Lays running-bond plump blocks along [x0, x1] at course y..y+h, choosing a
 * staggered target stone width per course so vertical joints never line up.
 */
function layRun(
  x0: number,
  x1: number,
  y: number,
  h: number,
  thick: number,
  courseIdx: number,
  isTop: boolean,
  rnd: () => number,
  out: THREE.Object3D[]
): void {
  const span = x1 - x0;
  if (span < 0.07) return;
  const targetW = courseIdx === 1 ? 0.21 : 0.27;
  const count = Math.max(1, Math.round(span / targetW));
  const widths: number[] = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    // Stagger first stone on odd courses so courses interlock like true dry-stone.
    const bias = i === 0 && courseIdx % 2 === 1 && count > 1 ? 0.65 : 1.0;
    const w = (0.78 + rnd() * 0.44) * bias;
    widths.push(w);
    sum += w;
  }
  let x = x0;
  for (let i = 0; i < count; i++) {
    const seg = (widths[i]! / sum) * span;
    const bw = Math.max(0.065, seg - WALL.joint);
    const bh = h - WALL.joint * 0.85 + (isTop ? jitter(rnd, 0.014) : jitter(rnd, 0.006));
    const bd = thick + jitter(rnd, 0.018);
    const proud = jitter(rnd, 0.012);
    out.push(
      blockMesh(
        bw,
        bh,
        bd,
        x + seg / 2,
        y + bh / 2 + (isTop ? Math.max(0, jitter(rnd, 0.008)) : 0),
        proud,
        rnd
      )
    );
    x += seg;
  }
}

/**
 * Builds one dry-stone wall cell:
 * - Uncarved: 3 chunky running-bond limestone courses split by a tight, natural
 *   jagged zig-zag fissure (like the cracked wall on the right of the target).
 * - Carved: wide-open round storybook archway (opening = 0.50 cells) framed by
 *   chunky 3-course jamb pillars and 7 plump trapezoidal wedge voussoirs.
 */
export function buildWall(
  carved: boolean,
  onWater: boolean,
  seed: number
): THREE.Group {
  const rnd = random(seed * 13 + 7);
  const { thick, top, courses, opening, spring, archThick, voussoirs } = WALL;
  const ground = onWater ? LEVEL.water - 0.02 : 0;
  const g = new THREE.Group();
  const mCol = WALL.mortar;
  const fCol = WALL.fissure;

  if (!carved) {
    if (onWater) {
      const fh = ground - LEVEL.bed + 0.02;
      g.add(mortarBox(0.98, fh, thick - 0.03, 0, LEVEL.bed + fh / 2 - 0.01, 0, mCol));
    }
    const wallH = top - ground;
    // Continuous recessed mortar core behind normal joints.
    g.add(
      mortarBox(
        0.96,
        wallH - 0.045,
        thick - 0.075,
        0,
        ground + (wallH - 0.045) / 2,
        0,
        mCol
      )
    );

    // Subtle, natural zig-zag fissure splitting the wall courses (not a wide gap).
    const crackBase = ((seed * 37) % 5 - 2) * 0.065 + jitter(rnd, 0.025);
    const weights = [1.06, 0.96, 0.98];
    const wSum = weights.reduce((a, b) => a + b, 0);
    const zig = [-0.048, 0.042, -0.036];
    let y = ground;
    const parts: THREE.Object3D[] = [];
    for (let c = 0; c < courses; c++) {
      const h = (wallH * weights[c]!) / wSum;
      const cx = crackBase + zig[c]!;
      const isTop = c === courses - 1;
      const gap = isTop ? 0.034 : 0.024;
      // Subtle recessed shadow deep inside this course's zig-zag crack (never
      // protruding as a dark bar across the top of the wall).
      const fh = isTop ? h - 0.055 : h - 0.015;
      parts.push(
        mortarBox(
          gap + 0.006,
          fh,
          thick - 0.1,
          cx,
          y + fh / 2,
          0,
          fCol
        )
      );
      layRun(-0.5, cx - gap / 2, y, h, thick, c, isTop, rnd, parts);
      layRun(cx + gap / 2, 0.5, y, h, thick, c, isTop, rnd, parts);
      y += h;
    }
    g.add(...parts);
    return g;
  }

  // Carved archway: 100% open floor and wide round opening with chunky jamb
  // pillars + 7 trapezoidal wedge voussoirs.
  const rIn = opening / 2;
  const rOut = rIn + archThick;
  const rMid = (rIn + rOut) / 2;
  const pillarW = 0.5 - rIn; // 0.25 on each side, flush with neighbouring walls
  const springY = ground + spring;

  for (const sx of [-1, 1] as const) {
    const px = sx * (rIn + pillarW / 2);
    if (onWater) {
      const fh = ground - LEVEL.bed + 0.02;
      g.add(mortarBox(pillarW - 0.01, fh, thick - 0.02, px, LEVEL.bed + fh / 2 - 0.01, 0, mCol));
    }
    g.add(
      mortarBox(
        pillarW - 0.055,
        spring - 0.035,
        thick - 0.065,
        px,
        ground + (spring - 0.035) / 2,
        0,
        mCol
      )
    );
    const ph = spring / 3;
    for (let c = 0; c < 3; c++) {
      const bw = pillarW - WALL.joint * 0.8 + jitter(rnd, 0.008);
      const bh = ph - WALL.joint * 0.75;
      g.add(
        blockMesh(
          bw,
          bh,
          thick + 0.025 + jitter(rnd, 0.012),
          px + jitter(rnd, 0.006),
          ground + (c + 0.5) * ph,
          jitter(rnd, 0.008),
          rnd
        )
      );
    }
  }

  // Recessed warm-umber mortar core tucked cleanly inside the arch ring.
  const coreArc = cachedGeo(`arch-core-${rMid.toFixed(3)}`, () => {
    const geo = new THREE.TorusGeometry(rMid, archThick * 0.28, 6, 14, Math.PI);
    geo.scale(1, 1, (thick - 0.065) / (archThick * 0.56));
    const count = geo.getAttribute('position').count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    const col = new Float32Array(count * 3);
    const c = new THREE.Color(mCol);
    for (let i = 0; i < count; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  });
  const coreMesh = new THREE.Mesh(coreArc, wallStoneMat());
  coreMesh.position.set(0, springY, 0);
  g.add(coreMesh);

  // Seven plump, trapezoidal wedge voussoirs crowning the semicircular opening.
  const innerStep = (Math.PI * rIn) / voussoirs;
  const outerStep = (Math.PI * rOut) / voussoirs;
  for (let k = 0; k < voussoirs; k++) {
    const a = Math.PI - ((k + 0.5) / voussoirs) * Math.PI;
    const isKey = k === Math.floor(voussoirs / 2);
    const vRad = archThick + (isKey ? 0.014 : jitter(rnd, 0.008));
    const vDepth = thick + 0.035 + (isKey ? 0.012 : jitter(rnd, 0.01));
    const vGeo = voussoirGeo(
      (k + seed) % WALL.variants,
      Math.floor(rnd() * WALL_TINTS.length),
      innerStep - WALL.joint * 0.85,
      outerStep - WALL.joint * 0.95,
      vRad,
      vDepth
    );
    const m = new THREE.Mesh(vGeo, wallStoneMat());
    const radialOffset = rMid + (isKey ? 0.008 : 0);
    m.position.set(
      Math.cos(a) * radialOffset,
      springY + Math.sin(a) * radialOffset,
      jitter(rnd, 0.008)
    );
    m.rotation.set(
      jitter(rnd, 0.018),
      jitter(rnd, 0.025),
      a - Math.PI / 2 + jitter(rnd, 0.016)
    );
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  return g;
}

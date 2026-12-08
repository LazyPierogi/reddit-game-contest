// Props: chunky, hand-made shapes for the toy-village look of the render target
// (docs/art/render-target.png). Origin: cell centre at ground level. +z is the
// "front" before rotation. Each prop is baked into one mesh per material, so
// rich shapes stay cheap in draw calls.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ground, StructKind } from '../../shared/engine.ts';
import { ACTOR, BASE, LEVEL, PALETTE } from './look.ts';
import {
  foamFade,
  random,
  surface,
  type BaseKind,
  type SurfaceKind,
} from './surfaces.ts';

export type PropSpec = {
  kind: StructKind | Ground;
  carved: boolean;
  onWater: boolean;
  /** Rotation around y, in quarter turns. */
  turn: number;
  who: string | null;
  seed: number;
};

export const propSignature = (s: PropSpec) =>
  `${s.kind}|${s.carved ? 1 : 0}|${s.onWater ? 1 : 0}|${s.turn}|${s.who ?? ''}`;

/** Shape constants that tune the look, grouped by object. */
const SHAPE = {
  /** Toy cottage: walls fill about 70% of the cell and stand as high as wide. */
  cottage: { w: 0.7, h: 0.62, d: 0.65, rise: 0.27, overhang: 0.04 },
  bakery: { w: 0.76, h: 0.6, d: 0.64, rise: 0.28, overhang: 0.1 },
  mill: { w: 0.66, h: 0.58, d: 0.58, rise: 0.22, overhang: 0.06 },
  wheel: { radius: 0.34, width: 0.2, paddles: 10, y: 0.08, z: 0.62 },
  wall: { thick: 0.26, top: 0.4, courses: 3, opening: 0.34, archTop: 0.64 },
  /** Soft plaster body: rounded edges, a slight taper, gentle hand-made waves. */
  body: { radius: 0.14, taper: 0.05, wave: 0.018 },
  /** Chunky roof: a thick slab under rows of soft, overlapping tiles. */
  roof: { slab: 0.055, tile: 0.18, tileThick: 0.085, gap: 0.007, lift: 0.004, kick: 0.05, ridge: 0.06 },
  thatch: { thick: 0.18, roll: 0.1, ridge: 0.1, wave: 0.014, bundle: 0.15, droop: 0.06 },
  door: { w: 0.28, h: 0.39 },
  /** Home: a little bigger than a plain house, so it reads as someone's. */
  homeScale: 1.05,
} as const;

// ---------------------------------------------------------------- materials

const materials = new Map<number, THREE.MeshStandardMaterial>();
const textured = new Map<string, THREE.MeshStandardMaterial>();
const geometries = new Map<string, THREE.BufferGeometry>();

export function clay(color: number): THREE.MeshStandardMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.86,
      metalness: 0,
    });
    materials.set(color, m);
    joinFamily(m, 'clay');
  }
  return m;
}

/** A painted surface (surfaces.ts), optionally tinted. */
function painted(
  kind: SurfaceKind,
  tint = 0xffffff,
  bump = 1.4
): THREE.MeshStandardMaterial {
  const key = `${kind}|${tint}`;
  let m = textured.get(key);
  if (!m) {
    const s = surface(kind);
    m = new THREE.MeshStandardMaterial({
      color: tint,
      map: s.map,
      bumpMap: s.bump,
      bumpScale: bump,
      roughness: 0.9,
      metalness: 0,
    });
    textured.set(key, m);
    joinFamily(m, `${kind}|${bump}`);
  }
  return m;
}

function geo(
  key: string,
  make: () => THREE.BufferGeometry
): THREE.BufferGeometry {
  let g = geometries.get(key);
  if (!g) {
    g = make();
    geometries.set(key, g);
  }
  return g;
}

/** Rounded box; small parts get fewer bevel segments (phones count triangles). */
const rbox = (w: number, h: number, d: number, r = 0.05) => {
  const seg = Math.max(w, h, d) < 0.3 ? 1 : 2;
  return geo(
    `rb${w},${h},${d},${r},${seg}`,
    () => new RoundedBoxGeometry(w, h, d, seg, r)
  );
};
const blob = (r: number) =>
  geo(`blob${r}`, () => new THREE.IcosahedronGeometry(r, r < 0.05 ? 1 : 2));
const cyl = (rt: number, rb: number, h: number, seg = 14) =>
  geo(
    `cy${rt},${rb},${h},${seg}`,
    () => new THREE.CylinderGeometry(rt, rb, h, seg)
  );
const torus = (r: number, tube: number) =>
  geo(`to${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 8, 28));
/** Triangular prism along x with the ridge on top, unit circumradius. */
const prism = (len: number) =>
  geo(`pr${len}`, () => {
    const g = new THREE.CylinderGeometry(1, 1, len, 3, 1, false, Math.PI / 2);
    g.rotateZ(Math.PI / 2);
    return g;
  });

/** Soft, lumpy ball: a hand-pressed shape, smooth-shaded. */
const lumpy = (r: number, variant: number, amp = 0.12) =>
  geo(`lu${r},${variant},${amp}`, () => {
    const base = new THREE.IcosahedronGeometry(r, r > 0.2 ? 3 : 2);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const k = variant * 1.7 + 0.3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const n =
        Math.sin(v.x * 3.1 + k) * Math.sin(v.y * 2.7 + k * 1.3) +
        0.6 * Math.sin(v.z * 4.3 - k) * Math.sin(v.x * 3.7 + k * 0.7);
      v.multiplyScalar(r * (1 + amp * n));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const uv = new Float32Array(p.count * 2);
    // Planar projection with no seam; about 3 texture repeats per cell.
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      uv[i * 2] = (v.x + v.z * 0.6) * 3;
      uv[i * 2 + 1] = (v.y + v.z * 0.4) * 3;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  });

/** Arched door or window outline, extruded with a soft bevel. */
const arch = (w: number, h: number, depth: number) =>
  geo(`ar${w},${h},${depth}`, () => {
    const s = new THREE.Shape();
    const r = w / 2;
    s.moveTo(-r, 0);
    s.lineTo(-r, h - r);
    s.absarc(0, h - r, r, Math.PI, 0, true);
    s.lineTo(r, 0);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 1,
      curveSegments: 6,
    });
    return g;
  });

/** Arched frame (an upside-down U): outer and inner arch, open at the foot. */
const archFrame = (wo: number, ho: number, wi: number, hi: number, depth: number) =>
  geo(`af${wo},${ho},${wi},${hi},${depth}`, () => {
    const s = new THREE.Shape();
    const ro = wo / 2;
    const ri = wi / 2;
    s.moveTo(-ro, 0);
    s.lineTo(-ro, ho - ro);
    s.absarc(0, ho - ro, ro, Math.PI, 0, true);
    s.lineTo(ro, 0);
    s.lineTo(ri, 0);
    s.lineTo(ri, hi - ri);
    s.absarc(0, hi - ri, ri, 0, Math.PI, false);
    s.lineTo(-ri, 0);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 1,
      curveSegments: 6,
    });
  });

/** Capsule lying along y (rotate it); `len` is the full length with the caps. */
const capsule = (r: number, len: number) =>
  geo(`ca${r},${len}`, () => new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 14));

/**
 * Soft box: really rounded edges plus inner vertices on every face, so it can
 * taper and wave gently like hand-pressed clay. `uv` 'wall' runs u around the
 * sides and v up; 'slab' runs u along x and v along z (roof slabs).
 */
const softBox = (
  w: number,
  h: number,
  d: number,
  r: number,
  o: { taper?: number; wave?: number; variant?: number; uv?: 'wall' | 'slab' } = {}
) => {
  const { taper = 0, wave = 0, variant = 0, uv = 'wall' } = o;
  return geo(`sb${w},${h},${d},${r},${taper},${wave},${variant},${uv}`, () => {
    const N = 10; // segments per axis
    const E = 3; // of which this many on each side form the rounded edge
    const box = new THREE.BoxGeometry(1, 1, 1, N, N, N);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const half = [w / 2, h / 2, d / 2] as const;
    // Unit grid coordinate -> size, with E segments packed into the bevel.
    const spread = (u: number, hf: number) => {
      const k = (u + 0.5) * N;
      if (k <= E) return -hf + r * (k / E);
      if (k >= N - E) return hf - r * ((N - k) / E);
      return -hf + r + ((k - E) / (N - 2 * E)) * 2 * (hf - r);
    };
    const v = new THREE.Vector3();
    const q = new THREE.Vector3();
    const ph = variant * 2.3 + 0.7;
    const face = (c: number, hf: number) => Math.pow(Math.min(1, Math.abs(c) / hf), 6);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.set(spread(v.x, half[0]), spread(v.y, half[1]), spread(v.z, half[2]));
      q.set(
        THREE.MathUtils.clamp(v.x, r - half[0], half[0] - r),
        THREE.MathUtils.clamp(v.y, r - half[1], half[1] - r),
        THREE.MathUtils.clamp(v.z, r - half[2], half[2] - r)
      );
      v.sub(q);
      if (v.lengthSq() > 1e-12) v.setLength(r);
      v.add(q);
      // Waves: each face moves along its own normal, by low, soft sines.
      const wx = Math.sin(v.y * 9 + ph) * Math.sin(v.z * 8 - ph * 1.3);
      const wy = Math.sin(v.x * 7 - ph) * Math.sin(v.z * 9 + ph * 0.7);
      const wz = Math.sin(v.y * 8 - ph * 0.6) * Math.sin(v.x * 9 + ph);
      v.x += Math.sign(v.x) * wave * wx * face(v.x, half[0]);
      v.y += Math.sign(v.y) * wave * wy * face(v.y, half[1]);
      v.z += Math.sign(v.z) * wave * wz * face(v.z, half[2]);
      const t = (v.y + half[1]) / h; // 0 at the foot, 1 at the top
      v.x *= 1 - taper * t;
      v.z *= 1 - taper * t;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const uvs = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (uv === 'wall') {
        uvs[i * 2] = (v.x + v.z) * 1.5;
        uvs[i * 2 + 1] = v.y * 1.5;
      } else {
        uvs[i * 2] = v.x * 1.2;
        uvs[i * 2 + 1] = (v.z + v.y * 0.5) * 1.2;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    return g;
  });
};

type Mat = number | THREE.Material;

function part(
  g: THREE.BufferGeometry,
  mat: Mat,
  x: number,
  y: number,
  z: number,
  rot?: [number, number, number]
): THREE.Mesh {
  const m = new THREE.Mesh(g, typeof mat === 'number' ? clay(mat) : mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...children);
  return g;
}

/**
 * Merges all unnamed meshes under `root` into one mesh per material. Named
 * direct children (a turning wheel, a contact shadow) stay as they are.
 */
function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const out = new THREE.Group();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const tint = new THREE.Color();
  const keep: THREE.Object3D[] = [];
  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (c.name) {
        keep.push(c);
        continue;
      }
      if (c instanceof THREE.Mesh) {
        const src = c.geometry as THREE.BufferGeometry;
        const g = src.index ? src.toNonIndexed() : src.clone();
        for (const k of Object.keys(g.attributes))
          if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color')
            g.deleteAttribute(k);
        if (!g.getAttribute('uv'))
          g.setAttribute(
            'uv',
            new THREE.BufferAttribute(
              new Float32Array(g.getAttribute('position').count * 2),
              2
            )
          );
        g.clearGroups();
        g.applyMatrix4(c.matrixWorld);
        let mat = c.material as THREE.MeshStandardMaterial;
        // Parts that differ only by tint share one vertex-coloured material
        // (plain clay, or one painted surface): one draw per family.
        const fam = family(mat);
        if (fam !== mat) {
          tint.copy(mat.color);
          const n = g.getAttribute('position').count;
          const col = new Float32Array(n * 3);
          // Baked shading in the part's own colours (if any) is kept.
          const own = g.getAttribute('color');
          for (let i = 0; i < n; i++) {
            const k = own ? own.getX(i) : 1;
            col.set([tint.r * k, tint.g * k, tint.b * k], i * 3);
          }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          mat = fam;
        }
        const list = buckets.get(mat) ?? [];
        list.push(g);
        buckets.set(mat, list);
      }
      visit(c);
    }
  };
  visit(root);
  buckets.forEach((geos, mat) => {
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!merged) return;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    out.add(m);
  });
  out.updateMatrixWorld(true);
  for (const k of keep) out.attach(k);
  return out;
}

const jitter = (rnd: () => number, a: number) => (rnd() - 0.5) * 2 * a;

/** Source material -> its shared vertex-coloured family material. */
const families = new Map<THREE.Material, THREE.MeshStandardMaterial>();
const familyByKey = new Map<string, THREE.MeshStandardMaterial>();

/** Registers a tintable material under a family key (map + surface). */
function joinFamily(m: THREE.MeshStandardMaterial, key: string): void {
  let f = familyByKey.get(key);
  if (!f) {
    f = m.clone();
    f.color.setHex(0xffffff);
    f.vertexColors = true;
    familyByKey.set(key, f);
  }
  families.set(m, f);
}

const family = (m: THREE.MeshStandardMaterial) => families.get(m) ?? m;

// ---------------------------------------------------------------- roofs

/** A point on a roof slope: `d` down the slope from the ridge, `up` off it. */
function onSlope(
  s: 1 | -1,
  a: number,
  ridgeY: number,
  d: number,
  up: number
): [number, number] {
  return [
    ridgeY - d * Math.sin(a) + up * Math.cos(a),
    s * (d * Math.cos(a) + up * Math.sin(a)),
  ];
}

/**
 * Chunky gable roof, ridge along x: a thick slab per slope (its edge shows at
 * the eaves and the gable ends), rows of soft overlapping tiles on top, and a
 * rounded ridge. `len` is the ridge length, `half` the reach from ridge to
 * eave, `rise` the height of the slab's underside.
 */
/** Roof tile: a rounded slab with a shallow crown across its width, a little
 *  darker at the upper end where the next row overlaps it. */
const crownedTile = (w: number, th: number, l: number) =>
  geo(`tile${w},${th},${l}`, () => {
    const box = new RoundedBoxGeometry(w, th, l, 1, 0.05);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box); // shared vertices: smooth crown, no facets
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const u = (2 * p.getX(i)) / w;
      p.setY(i, p.getY(i) + th * 0.35 * (1 - u * u));
      // z < 0 is up the slope, under the row above.
      const shade = 1 - 0.18 * Math.max(0, -p.getZ(i) / (l / 2));
      col.set([shade, shade, shade], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });

function tileRoof(
  len: number,
  half: number,
  rise: number,
  ridgeY: number,
  rnd: () => number
): THREE.Group {
  const R = SHAPE.roof;
  const g = new THREE.Group();
  const slope = Math.hypot(half, rise);
  const a = Math.atan2(rise, half);
  const rows = Math.max(3, Math.round(slope / R.tile));
  const cols = Math.max(4, Math.round(len / R.tile));
  const tw = len / cols;
  const rowLen = slope / rows;
  const tones = [PALETTE.roof, 0xd27b5f, 0xdc8a6e, 0xcf775b];
  for (const s of [1, -1] as const) {
    const [sy, sz] = onSlope(s, a, ridgeY, slope / 2, R.slab / 2);
    g.add(
      part(
        softBox(+(len + 0.02).toFixed(3), R.slab, +(slope + 0.02).toFixed(3), 0.03, { uv: 'slab' }),
        0xa84a2e,
        0,
        sy,
        sz,
        [s * a, 0, 0]
      )
    );
    for (let r = 0; r < rows; r++) {
      const d = (r + 0.58) * rowLen; // from the ridge, down the slope
      const [y, z] = onSlope(s, a, ridgeY, d, R.slab + R.tileThick / 2 + R.lift);
      // Running bond: odd rows start with a half tile, and every row stops
      // flush with the gable ends.
      const off = (r % 2) * 0.5;
      const edge = len / 2 - 0.01;
      for (let k = 0; k <= cols; k++) {
        const x0 = Math.max(-edge, -len / 2 + (k - off) * tw);
        const x1 = Math.min(edge, -len / 2 + (k + 1 - off) * tw);
        const w = +(x1 - x0 - R.gap).toFixed(3);
        if (w < tw * 0.3) continue;
        // Hand-pressed: each tile a little plumper or thinner than the next.
        const th = +(R.tileThick * (0.9 + rnd() * 0.25)).toFixed(3);
        g.add(
          part(
            crownedTile(w, th, +(rowLen * (1.26 + rnd() * 0.06)).toFixed(3)),
            tones[Math.floor(rnd() * tones.length)]!,
            (x0 + x1) / 2,
            y,
            z,
            // Hand-laid: each tile tips and rolls a little.
            [s * (a + R.kick) + jitter(rnd, 0.012), jitter(rnd, 0.01), jitter(rnd, 0.012)]
          )
        );
      }
    }
  }
  // Rounded ridge of capping tiles, a little proud of the slabs.
  const caps = Math.max(4, Math.round(len / 0.15));
  const cy = ridgeY + R.slab / Math.cos(a) + 0.012;
  for (let k = 0; k < caps; k++) {
    const x = -len / 2 + (k + 0.5) * (len / caps);
    g.add(
      part(
        cyl(R.ridge * 0.88, R.ridge, +(len / caps - 0.02).toFixed(3), 12),
        0xc56a4e,
        x,
        cy,
        0,
        [0, 0, (k % 2 ? 1 : -1) * Math.PI / 2]
      )
    );
  }
  for (const sx of [-1, 1]) g.add(part(blob(R.ridge * 0.98), 0xc56a4e, (sx * len) / 2, cy, 0));
  return g;
}

/** Thick, puffy honey thatch: soft slabs, rolled eaves and a fat rolled ridge. */
function thatchRoof(
  len: number,
  half: number,
  rise: number,
  ridgeY: number
): THREE.Group {
  const T = SHAPE.thatch;
  const g = new THREE.Group();
  const slope = Math.hypot(half, rise);
  const a = Math.atan2(rise, half);
  const mat = painted('thatch', 0xffffff, 0.8);
  for (const s of [1, -1] as const) {
    const [y, z] = onSlope(s, a, ridgeY, slope / 2 + 0.02, T.thick / 2 - 0.015);
    // The cap droops toward the eave and curls lower at the corners.
    const L = +(len + 0.1).toFixed(3);
    const D = +(slope + 0.06).toFixed(3);
    const cap = softBox(L, T.thick, D, T.thick * 0.45, {
      wave: T.wave,
      variant: s > 0 ? 1 : 2,
      uv: 'slab',
    }).clone();
    const cp = cap.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const down = Math.max(0, (s * cp.getZ(i)) / (D / 2));
      const side = Math.abs(cp.getX(i)) / (L / 2);
      cp.setY(i, cp.getY(i) - T.droop * down * down * (1 + 1.2 * side ** 4));
    }
    cap.computeVertexNormals();
    g.add(part(cap, mat, 0, y, z, [s * a, 0, 0]));
    // Scalloped eave: overlapping rounded bundles hang over the walls.
    const [ey0, ez] = onSlope(s, a, ridgeY, slope + 0.035, T.thick * 0.4);
    const ey = ey0 - T.droop * 0.55;
    const bundles = Math.max(4, Math.round((len + 0.06) / T.bundle));
    const bw = (len + 0.06) / bundles;
    for (let k = 0; k < bundles; k++) {
      const x = -(len + 0.06) / 2 + (k + 0.5) * bw;
      const drop = (k % 2) * 0.01 + ((k * 7) % 3) * 0.006;
      // Long bundles laid along the slope, so they run up into the cap.
      const up = 0.04; // pulled up the slope, so the bundles merge into the cap
      const m = part(
        blob(T.roll),
        mat,
        x,
        ey - drop + 0.02 + up * Math.sin(a),
        ez - s * (0.03 + up * Math.cos(a)),
        [s * a, 0, 0]
      );
      m.scale.set((bw * 0.68) / T.roll, 0.85 + ((k * 5) % 3) * 0.04, 2.0 + ((k * 3) % 2) * 0.2);
      g.add(m);
    }
  }
  // Ridge: a few overlapping straw bundles, not one straight roll.
  const parts = 3;
  const seg = (len + 0.02) / parts;
  for (let k = 0; k < parts; k++) {
    const x = -(len + 0.02) / 2 + (k + 0.5) * seg;
    const r = T.ridge * (k === 1 ? 1.08 : 0.96);
    g.add(part(capsule(r, +(seg * 0.82).toFixed(3)), mat, x, ridgeY + T.thick * 0.7 + (k % 2) * 0.01, 0, [0, 0, Math.PI / 2 + (k - 1) * 0.04]));
  }
  return g;
}

// ---------------------------------------------------------------- buildings

/**
 * Arched plank door, set back inside a deep stone frame on the +z face at
 * `z`, with a step in front.
 */
function door(x: number, z: number, w: number = SHAPE.door.w, h: number = SHAPE.door.h): THREE.Object3D[] {
  const out = [
    part(arch(w + 0.004, h + 0.002, 0.004), 0x2e1e14, x, 0, z),
    part(archFrame(w + 0.002, h + 0.001, w - 0.02, h - 0.012, 0.03), 0x4a3020, x, 0, z),
    part(arch(w - 0.012, h - 0.008, 0.012), PALETTE.wood, x, 0.002, z + 0.002),
    part(archFrame(w + 0.05, h + 0.03, w, h, 0.036), 0xe6d2ae, x, 0, z),
    part(rbox(+(w + 0.1).toFixed(3), 0.03, 0.07, 0.012), PALETTE.stoneDark, x, 0.015, z + 0.035),
  ];
  for (const dx of [-w / 4, 0, w / 4])
    out.push(part(rbox(0.006, +(h * 0.72).toFixed(3), 0.006, 0.002), PALETTE.woodDark, x + dx, h * 0.38, z + 0.021));
  out.push(part(blob(0.014), 0x4a3424, x + w * 0.28, h * 0.45, z + 0.026));
  return out;
}

/** Small, deep-set arched window with a cross bar and a sill; `y` is its centre. */
function window_(x: number, y: number, z: number, rotY = 0, scale = 1): THREE.Object3D {
  const W = +(0.105 * scale).toFixed(3);
  const H = +(0.14 * scale).toFixed(3);
  const g = group(
    part(arch(W + 0.004, H, 0.004), 0x2a1a10, 0, 0, 0),
    // Deep reveal: a darker inner jamb just inside the frame.
    part(archFrame(W + 0.002, H + 0.001, W - 0.016, H - 0.01, 0.02), 0x5a3a22, 0, 0, 0),
    part(rbox(0.007, +(H * 0.85).toFixed(3), 0.01, 0.002), PALETTE.wood, 0, H * 0.43, 0.006),
    part(rbox(+(W * 0.95).toFixed(3), 0.007, 0.01, 0.002), PALETTE.wood, 0, H * 0.5, 0.006),
    part(archFrame(W + 0.03, H + 0.018, W, H, 0.034), 0xead6b4, 0, 0, 0),
    part(rbox(W + 0.05, 0.022, 0.05, 0.01), 0xe0c9a2, 0, -0.006, 0.02)
  );
  g.position.set(x, y - H / 2, z);
  g.rotation.y = rotY;
  return g;
}

/** Big plaster chimney from the wall top `from` to `top`, with a brick cap. */
function chimney(x: number, z: number, from: number, top: number): THREE.Object3D[] {
  const h = +(top - from).toFixed(3);
  return [
    part(rbox(0.15, h, 0.15, 0.04), painted('plaster', 0xf0e0c4), x, from + h / 2, z),
    // Two plump cream courses just under the cap: a hand-built stack.
    part(rbox(0.17, 0.05, 0.17, 0.022), painted('plaster', 0xf3e4c8), x, top - 0.065, z),
    part(rbox(0.165, 0.045, 0.165, 0.02), painted('plaster', 0xeedcbc), x, top - 0.115, z),
    part(rbox(0.19, 0.065, 0.19, 0.024), 0xc4593a, x, top, z),
    part(rbox(0.09, 0.02, 0.09, 0.008), 0x4a3020, x, top + 0.03, z),
  ];
}

/**
 * Cream plaster cottage, toy-like: the gable end faces front (+z) with the
 * door under it, like the target's cottages; tiles or thatch on top.
 */
function cottage(
  dims: { w: number; h: number; d: number; rise: number; overhang: number },
  roof: 'tile' | 'thatch',
  seed: number
): THREE.Group {
  const rnd = random(seed * 31 + 7);
  const { w, h, d, rise, overhang } = dims;
  const B = SHAPE.body;
  const plaster = painted('plaster', 0xffffff, 0.55);
  const front = d / 2 + 0.004;
  const gableW = +(w * (1 - B.taper) - 0.02).toFixed(3);
  const gableD = +(d * (1 - B.taper) - 0.02).toFixed(3);
  const g = group(
    part(
      softBox(w, h, d, B.radius, { taper: B.taper, wave: B.wave, variant: seed % 4 }),
      plaster,
      0,
      h / 2,
      0
    ),
    // Gable ends front and back: a prism under the roof, ridge along z.
    (() => {
      const m = part(prism(gableD), plaster, 0, h + rise / 3 - 0.01, 0, [0, Math.PI / 2, 0]);
      m.scale.set(1, rise / 1.5, gableW / Math.sqrt(3));
      return m;
    })(),
    // Stone plinth peeking out at the foot of the walls.
    part(rbox(+(w + 0.03).toFixed(3), 0.06, +(d + 0.03).toFixed(3), 0.025), PALETTE.stoneDark, 0, 0.03, 0),
    ...door(w * 0.14, front),
    window_(-w * 0.23, h * 0.58, front),
    window_(0, h + rise * 0.3, gableD / 2 + 0.004),
    window_(w / 2 + 0.004, h * 0.55, 0, Math.PI / 2, 1.3),
    window_(-w / 2 - 0.004, h * 0.55, 0, -Math.PI / 2, 1.3)
  );
  const ridgeY = h + rise;
  const half = w / 2 + overhang;
  const len = d + overhang * 2;
  const roofRise = rise + (overhang * rise) / (w / 2);
  const top = roof === 'tile' ? tileRoof(len, half, roofRise, ridgeY, rnd) : thatchRoof(len, half, roofRise, ridgeY);
  top.rotation.y = Math.PI / 2;
  g.add(top);
  g.add(...chimney(-w * 0.2, -d * 0.24, h, ridgeY + 0.25));
  return g;
}

function house(seed: number): THREE.Group {
  return cottage(SHAPE.cottage, 'tile', seed);
}

function home(seed: number, who: string | null): THREE.Group {
  const g = cottage(SHAPE.cottage, 'tile', seed);
  g.scale.setScalar(SHAPE.homeScale);
  return group(g, flag(whoColor(who)));
}

/** Bakery: a broader cottage, puffy honey thatch, a hanging wooden sign. */
function bakery(seed: number): THREE.Group {
  const b = SHAPE.bakery;
  const g = cottage(b, 'thatch', seed);
  // Sign on a bracket from the front-left corner (no letters: a loaf).
  const sx = -b.w / 2 - 0.03;
  const sz = b.d / 2 + 0.02;
  g.add(
    part(rbox(0.025, 0.025, 0.22, 0.008), PALETTE.woodDark, sx, b.h * 0.92, sz + 0.09),
    part(rbox(0.015, 0.06, 0.015, 0.004), PALETTE.woodDark, sx, b.h * 0.85, sz + 0.17),
    part(rbox(0.024, 0.13, 0.17, 0.02), PALETTE.wood, sx, b.h * 0.73, sz + 0.14),
    (() => {
      const loaf = part(blob(0.045), PALETTE.gold, sx - 0.016, b.h * 0.73, sz + 0.14);
      loaf.scale.set(0.5, 0.7, 1.2);
      return loaf;
    })()
  );
  return g;
}

function flag(color: number): THREE.Group {
  return group(
    part(cyl(0.012, 0.014, 0.5, 6), PALETTE.woodDark, -0.44, 0.25, 0.42),
    part(blob(0.02), PALETTE.gold, -0.44, 0.51, 0.42),
    part(rbox(0.14, 0.09, 0.012, 0.012), color, -0.36, 0.45, 0.42)
  );
}

// ---------------------------------------------------------------- mill

function waterWheel(): THREE.Group {
  const { radius: R, width: W, paddles } = SHAPE.wheel;
  const parts: THREE.Object3D[] = [];
  // Built in the yz plane; it turns around x.
  for (const x of [-W / 2, W / 2]) {
    parts.push(part(torus(R * 0.92, 0.055), painted('planks', 0xffffff, 1.2), x, 0, 0, [0, Math.PI / 2, 0]));
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI;
      parts.push(part(rbox(0.036, +(R * 1.86).toFixed(3), 0.044, 0.014), PALETTE.wood, x, 0, 0, [a, 0, 0]));
    }
  }
  for (let k = 0; k < paddles; k++) {
    const a = (k / paddles) * Math.PI * 2;
    parts.push(
      part(
        rbox(W + 0.03, 0.12, 0.036, 0.014),
        k % 2 ? PALETTE.wood : 0xb5743f,
        0,
        Math.sin(a) * R,
        Math.cos(a) * R,
        [a, 0, 0]
      )
    );
  }
  parts.push(part(cyl(0.06, 0.06, W + 0.1, 12), PALETTE.woodDark, 0, 0, 0, [0, 0, Math.PI / 2]));
  const wheel = bake(group(...parts));
  wheel.name = 'wheel';
  return wheel;
}

/**
 * Mill walls of real dry stones, like the field walls: four faces of coursed
 * blocks around a dark core that shows through the joints.
 */
function millWalls(w: number, h: number, d: number, rnd: () => number): THREE.Object3D[] {
  const thick = 0.075;
  const rows = 4;
  const rh = h / rows;
  const out: THREE.Object3D[] = [
    part(rbox(+(w - 0.06).toFixed(3), h, +(d - 0.06).toFixed(3), 0.03), STONE.mortar, 0, h / 2, 0),
  ];
  const face = (len: number, x: number, z: number, rotY: number, bond: number) => {
    const stones: THREE.Object3D[] = [];
    for (let r = 0; r < rows; r++)
      course(-len / 2, len / 2, r * rh, rh, thick, rnd, stones, (r + bond) % 2 ? 0.07 + rnd() * 0.05 : 0);
    const f = group(...stones);
    f.position.set(x, 0, z);
    f.rotation.y = rotY;
    out.push(f);
  };
  face(w, 0, d / 2 - thick / 2, 0, 0);
  face(w, 0, -d / 2 + thick / 2, Math.PI, 1);
  face(d - 2 * thick, w / 2 - thick / 2, 0, Math.PI / 2, 1);
  face(d - 2 * thick, -w / 2 + thick / 2, 0, -Math.PI / 2, 0);
  return out;
}

/** Watermill: chunky dry-stone body, terracotta tiles, a big wheel toward the water (+z). */
function mill(seed: number, big = false): THREE.Group {
  const rnd = random(seed * 17 + 3);
  const m = SHAPE.mill;
  const ridgeY = m.h + m.rise;
  const half = m.d / 2 + m.overhang;
  const len = m.w + m.overhang * 2;
  const front = m.d / 2 + 0.02;
  const wx = m.w * 0.12;
  const g = group(
    ...millWalls(m.w, m.h, m.d, rnd),
    (() => {
      const p = part(prism(+(m.w - 0.03).toFixed(3)), stoneMat(1), 0, 0, 0);
      p.scale.set(1, m.rise / 1.5, (m.d - 0.03) / Math.sqrt(3));
      p.position.y = m.h + m.rise / 3 - 0.01;
      return p;
    })(),
    tileRoof(len, half, m.rise + (m.overhang * m.rise) / (m.d / 2), ridgeY, rnd),
    // Door away from the water, a window toward it.
    (() => {
      const dg = group(...door(0, front, 0.17, 0.29));
      dg.rotation.y = Math.PI;
      return dg;
    })(),
    window_(-m.w * 0.2, m.h * 0.64, front),
    // Axle housing.
    part(rbox(0.15, 0.15, 0.1, 0.035), PALETTE.stoneDark, wx, SHAPE.wheel.y, m.d / 2 + 0.04),
    // Axle out to the wheel.
    part(
      cyl(0.034, 0.034, +(SHAPE.wheel.z - m.d / 2).toFixed(3), 10),
      PALETTE.woodDark,
      wx,
      SHAPE.wheel.y,
      (SHAPE.wheel.z + m.d / 2) / 2,
      [Math.PI / 2, 0, 0]
    )
  );
  const mount = new THREE.Group();
  mount.name = 'mount';
  mount.add(waterWheel());
  mount.position.set(wx, SHAPE.wheel.y, SHAPE.wheel.z);
  mount.rotation.y = Math.PI / 2;
  const out = bake(g);
  out.add(mount);
  out.scale.setScalar(big ? 1.06 : 1);
  return out;
}

// ---------------------------------------------------------------- walls

/** Warm cream to grey-beige: the target's stones differ clearly one to one. */
const STONE_TINTS = [0xdfceb8, 0xd4c1aa, 0xc8b29d, 0xe4d4bf, 0xd9c7b1, 0xcdb9a4];
/** Dry-stone block materials: mottled plaster texture, tinted. */
const stoneMat = (k: number) => painted('plaster', STONE_TINTS[k % STONE_TINTS.length]!, 0.7);

/** Dry-stone look, grouped: sizes are in cells. */
const STONE = {
  /** Shapes to choose from; each is a chiselled, slightly irregular block. */
  variants: 6,
  /** Bevel of the unit block: small, so faces read flat and edges crisp. */
  bevel: 0.24,
  /** How far corners and faces wander, as a share of the block size. */
  wobble: 0.04,
  /** Open joint between stones; the dark core shows through it. */
  joint: 0.009,
  width: [0.18, 0.28],
  mortar: 0x9a8670,
} as const;

/**
 * Unit chiselled stone (1 x 1 x 1, scaled per block): a rounded box with its
 * corners pushed about, a narrower top and a slight lean, so no two stones in
 * a wall share an outline. Flat faces and small bevels keep it reading as cut
 * stone, not as a soft bag.
 */
const stoneGeo = (variant: number) =>
  geo(`stone${variant}`, () => {
    const box = new RoundedBoxGeometry(1, 1, 1, 1, STONE.bevel);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const rnd = random(variant * 977 + 41);
    // One offset per corner (sign of x, y, z): the face planes tilt a little.
    const corner = Array.from({ length: 8 }, () => [
      jitter(rnd, STONE.wobble),
      jitter(rnd, STONE.wobble),
      jitter(rnd, STONE.wobble * 0.6),
    ]);
    const lean = jitter(rnd, 0.025);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = (v.x > 0 ? 1 : 0) + (v.y > 0 ? 2 : 0) + (v.z > 0 ? 4 : 0);
      const [cx, cy, cz] = corner[k]!;
      const t = v.y + 0.5; // 0 at the bottom, 1 at the top
      v.x = v.x * (1 - 0.02 * t) + cx! * Math.abs(v.x) * 2 + lean * t;
      v.y += cy! * Math.abs(v.y) * 2;
      v.z = v.z * (1 - 0.03 * t) + cz! * Math.abs(v.z) * 2;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const uv = new Float32Array(p.count * 2);
    const u0 = rnd();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      uv[i * 2] = u0 + (v.x + v.z * 0.7) * 0.5;
      uv[i * 2 + 1] = u0 + (v.y + v.z * 0.3) * 0.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  });

/** One cut stone of size w x h x d, centred at (x, y, z). */
function stone(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rnd: () => number,
  rotZ = 0
): THREE.Mesh {
  const m = part(
    stoneGeo(Math.floor(rnd() * STONE.variants)),
    stoneMat(Math.floor(rnd() * STONE_TINTS.length)),
    x,
    y,
    z,
    [jitter(rnd, 0.025), jitter(rnd, 0.05), rotZ + jitter(rnd, 0.03)]
  );
  m.scale.set(w, h, d);
  return m;
}

/** One course of dry-stone blocks between x0 and x1, bond offset by `shift`. */
function course(
  x0: number,
  x1: number,
  y: number,
  h: number,
  thick: number,
  rnd: () => number,
  out: THREE.Object3D[],
  shift = 0,
  /** Top course: two stones across the wall, so its top reads as stones, not slabs. */
  split = false
): void {
  const [lo, hi] = STONE.width;
  let x = x0;
  let w = shift > 0 ? shift : lo + rnd() * (hi - lo);
  while (x < x1 - 0.02) {
    if (x1 - (x + w) < lo * 0.7) w = x1 - x;
    // Now and then a stone stands proud or sits back, as in a hand-laid wall.
    const proud = rnd() < 0.3 ? jitter(rnd, 0.018) : 0;
    const bh = h - STONE.joint + jitter(rnd, 0.012);
    if (split) {
      // Front and back halves with their own widths, so the joints wander.
      const d = (thick - STONE.joint * 0.5) / 2;
      for (const sz of [-1, 1])
        out.push(
          stone(w - STONE.joint - rnd() * 0.02, bh + jitter(rnd, 0.008), d, x + w / 2, y + h / 2, sz * (d / 2 + STONE.joint * 0.12) + proud * 0.5, rnd)
        );
    } else
      out.push(
        stone(w - STONE.joint, bh, thick + jitter(rnd, 0.02), x + w / 2, y + h / 2, proud, rnd)
      );
    x += w;
    w = lo + rnd() * (hi - lo);
  }
}

/** Dark mortar core between x0 and x1: what the open joints show. */
const core = (x0: number, x1: number, y0: number, y1: number, thick: number) =>
  part(
    rbox(+(x1 - x0).toFixed(3), +(y1 - y0).toFixed(3), +(thick - 0.08).toFixed(3), 0.02),
    STONE.mortar,
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    0
  );

/** Jagged dark crack on both faces: "the pickaxe works here". */
function crack(x: number, y: number, thick: number): THREE.Object3D[] {
  const segs: [number, number, number][] = [
    [0, 0.05, 0.5],
    [0.012, 0.0, -0.4],
    [-0.006, -0.05, 0.35],
  ];
  const out: THREE.Object3D[] = [];
  for (const z of [thick / 2 + 0.006, -thick / 2 - 0.006])
    for (const [dx, dy, rot] of segs)
      // Deep enough to show through stones that stand proud or sit back.
      out.push(part(rbox(0.016, 0.065, 0.04, 0.004), PALETTE.crack, x + dx, y + dy, z * 0.9, [0, 0, rot]));
  return out;
}

function wall(carved: boolean, onWater: boolean, seed: number): THREE.Group {
  const rnd = random(seed * 13 + 5);
  const { thick, top, courses, opening, archTop } = SHAPE.wall;
  const ground = onWater ? LEVEL.water - 0.02 : 0;
  const parts: THREE.Object3D[] = [
    // Hidden footing down to the river bed.
    part(rbox(0.98, ground - LEVEL.bed + 0.02, thick - 0.04, 0.03), PALETTE.stoneDark, 0, (ground + LEVEL.bed) / 2, 0),
  ];
  // Courses of uneven height, like stones sorted by hand.
  const weights = Array.from({ length: courses }, (_, c) => 1.15 - c * 0.08 + jitter(rnd, 0.12));
  const sum = weights.reduce((a, b) => a + b, 0);
  const rows: [number, number][] = [];
  let y = ground;
  for (const w of weights) {
    const h = ((top - ground) * w) / sum;
    rows.push([y, h]);
    y += h;
  }
  const lay = (x0: number, x1: number) =>
    rows.forEach(([y0, h], c) =>
      course(x0, x1, y0, h, thick, rnd, parts, c % 2 ? 0.07 + rnd() * 0.06 : 0)
    );
  if (!carved) {
    parts.push(core(-0.5, 0.5, ground, top - 0.025, thick));
    lay(-0.5, 0.5);
    parts.push(...crack(0.06, ground + (top - ground) * 0.5, thick));
    return group(...parts);
  }
  // Round arch: pillars, jambs up to the springing line, then voussoirs.
  const r = opening / 2;
  const spring = archTop - r - 0.09;
  parts.push(core(-0.5, -r - 0.01, ground, top - 0.025, thick));
  parts.push(core(r + 0.01, 0.5, ground, top - 0.025, thick));
  lay(-0.5, -r - 0.11);
  lay(r + 0.11, 0.5);
  const jh = (spring - ground) / 4;
  for (const sx of [-1, 1])
    for (let c = 0; c < 4; c++)
      parts.push(
        stone(0.1, jh - STONE.joint * 0.7, thick + 0.02, sx * (r + 0.055), ground + c * jh + jh / 2, 0, rnd)
      );
  const n = 7;
  const mid = r + 0.05;
  for (let k = 0; k < n; k++) {
    const a = Math.PI - ((k + 0.5) / n) * Math.PI;
    parts.push(
      stone(
        0.11,
        (Math.PI * mid) / n - STONE.joint * 0.7,
        thick + 0.03,
        Math.cos(a) * mid,
        spring + Math.sin(a) * mid,
        0,
        rnd,
        a
      )
    );
  }
  return group(...parts);
}

/** Old masonry building (granary, gatehouse): dressed stone. */
function block(carved: boolean): THREE.Group {
  const top = LEVEL.blockTop;
  const h = top - LEVEL.bed;
  const stone = painted('masonry', 0xffffff, 1.6);
  if (!carved) {
    return group(
      part(rbox(0.92, h, 0.92, 0.07), stone, 0, (top + LEVEL.bed) / 2, 0),
      ...crack(0.1, top * 0.5, 0.92)
    );
  }
  // Opening along x: on meadow people walk through it (archway), on water the
  // river and the boat pass under it. Nobody walks on top.
  const side = rbox(0.92, h, 0.22, 0.06);
  return group(
    part(side, stone, 0, (top + LEVEL.bed) / 2, -0.35),
    part(side, stone, 0, (top + LEVEL.bed) / 2, 0.35),
    part(rbox(0.92, 0.18, 0.92, 0.06), PALETTE.stoneDark, 0, top - 0.09, 0)
  );
}

// ---------------------------------------------------------------- greenery

/** Leafy material: the lush leaf painting, tinted per tone. */
/** Small leaf lobe: low detail, since dozens make one crown. */
const leafLobe = (r: number) =>
  geo(`leaf${r}`, () => {
    // Tapered toward +z: the leaf tip.
    const ico = new THREE.IcosahedronGeometry(r, 1);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    const g = mergeVertices(ico); // shared vertices: smooth, not faceted
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const t = 1 - 0.15 * Math.max(0, p.getZ(i) / r);
      p.setXYZ(i, p.getX(i) * t, p.getY(i) * t, p.getZ(i));
    }
    g.computeVertexNormals();
    return g;
  });

/** Olive clay greens for leaf lobes, light to dark. */
const LEAF_TONES = [0x8f9f4c, 0x7d9142, 0x6c8238, 0x879846, 0x5f7732] as const;

/**
 * A crown of plump clay leaf lobes: a dark core with small rounded lobes
 * packed over its upper surface, lighter on top. Reads as leaves, not as a
 * textured ball.
 */
function leafCrown(r: number, x: number, y: number, z: number, rnd: () => number, lobes: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [part(lumpy(r * 0.8, Math.floor(rnd() * 5), 0.1), 0x51702a, x, y, z)];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < lobes; k++) {
    // Fibonacci points on the sphere, skipping the hidden underside.
    const t = 1 - (k + 0.5) / lobes * 1.55;
    const ring = Math.sqrt(Math.max(0, 1 - t * t));
    const a = k * golden + rnd() * 0.4;
    const lr = r * (0.23 + rnd() * 0.16);
    const tone = LEAF_TONES[Math.min(LEAF_TONES.length - 1, Math.floor((1 - (t + 0.55) / 1.55) * 3 + rnd() * 2))]!;
    const dx = Math.cos(a) * ring;
    const dz = Math.sin(a) * ring;
    const m = part(leafLobe(+lr.toFixed(2)), tone, x + dx * r * 0.9, y + t * r * 0.9, z + dz * r * 0.9);
    // A tapered leaf pointing outward and a little up from the crown.
    m.scale.set(0.95, 0.8, 1.1 + rnd() * 0.15);
    m.lookAt(m.position.x + dx, m.position.y + t * 0.6, m.position.z + dz);
    out.push(m);
  }
  return out;
}

function tree(seed: number, big = false): THREE.Group {
  const s = big ? 1.4 : 1.12;
  const tilt = (seed % 7) * 0.05 - 0.15;
  const rnd = random(seed * 13 + 5);
  const g = group(
    part(cyl(0.045 * s, 0.075 * s, 0.26 * s, 9), PALETTE.trunk, 0, 0.13 * s, 0),
    part(cyl(0.075 * s, 0.11 * s, 0.05 * s, 9), PALETTE.trunk, 0, 0.025 * s, 0),
    ...leafCrown(0.25 * s, 0, 0.44 * s, 0, rnd, 20),
    ...leafCrown(0.16 * s, 0.03 * s, 0.62 * s, -0.02 * s, rnd, 9),
    ...leafCrown(0.14 * s, -0.14 * s, 0.4 * s, 0.1 * s, rnd, 7)
  );
  if (big) g.add(...leafCrown(0.15 * s, 0.12 * s, 0.5 * s, 0.12 * s, rnd, 8));
  g.rotation.set(tilt * 0.3, seed * 1.3, tilt * 0.2);
  return g;
}

/** Fruit bush: a low round shrub with red berries. People walk through it. */
function bush(seed: number): THREE.Group {
  const rnd = random(seed * 7 + 1);
  const crowns: [number, number, number, number][] = [
    [0.17, -0.12, 0.13, 0.06],
    [0.19, 0.08, 0.15, -0.07],
    [0.14, 0.12, 0.12, 0.17],
    [0.15, -0.02, 0.24, 0.02],
  ];
  const parts: THREE.Object3D[] = [];
  for (const [r, x, y, z] of crowns) parts.push(...leafCrown(r, x, y, z, rnd, 12));
  // A few low leaves at the foot, so the shrub runs into the ground cover.
  for (let k = 0; k < 14; k++) {
    // Clustered into an uneven skirt: three or four bunches around the foot.
    const a = Math.floor(k / 4) * 1.7 + rnd() * 0.7;
    const rr = 0.25 + rnd() * 0.09;
    const m = part(leafLobe(0.05), LEAF_TONES[1 + (k % 3)]!, Math.cos(a) * rr, 0.03, Math.sin(a) * rr);
    m.scale.set(1, 0.5, 1.4);
    m.lookAt(m.position.x * 2, 0.02, m.position.z * 2);
    parts.push(m);
  }
  const g = group(...parts);
  for (let k = 0; k < 9; k++) {
    const a = rnd() * Math.PI * 2;
    const up = 0.25 + rnd() * 0.8;
    const rr = 0.2 + rnd() * 0.03;
    g.add(
      part(
        blob(0.036),
        PALETTE.berry,
        Math.cos(a) * rr * Math.cos(up * 0.9),
        0.15 + Math.sin(up) * 0.15,
        Math.sin(a) * rr * Math.cos(up * 0.9)
      )
    );
  }
  g.rotation.y = seed * 1.7;
  return g;
}

/** Boulder: big, rounded, uncracked ("the pickaxe does nothing here"). */
function boulder(seed: number): THREE.Group {
  const v = seed % 5;
  const rock = (tint: number) => painted('plaster', tint, 0.45);
  const main = part(lumpy(0.38, v, 0.14), rock(PALETTE.boulder), -0.04, 0.18, -0.03);
  main.scale.set(1.08, 0.8, 0.95);
  const side = part(lumpy(0.17, v + 2, 0.12), rock(PALETTE.boulderLight), 0.29, 0.1, 0.26);
  side.scale.y = 0.8;
  const small = part(lumpy(0.1, v + 4, 0.12), rock(PALETTE.boulder), -0.32, 0.06, 0.29);
  small.scale.y = 0.75;
  const g = group(main, side, small);
  g.rotation.y = seed * 2.1;
  return g;
}

/** Rock ground: flat stones scattered on the cell. Houses may stand on it. */
function rockGround(seed: number): THREE.Group {
  const stones: [number, number, number, number][] = [
    [0.13, -0.28, -0.22, 0],
    [0.1, 0.05, -0.3, 1],
    [0.16, 0.26, -0.12, 0],
    [0.09, -0.12, 0.05, 1],
    [0.12, 0.2, 0.27, 0],
    [0.1, -0.3, 0.26, 1],
    [0.08, 0.02, 0.32, 0],
  ];
  const g = group(
    ...stones.map(([r, x, z, light], k) => {
      const m = part(
        lumpy(r, k, 0.1),
        light ? PALETTE.boulderLight : PALETTE.stoneDark,
        x,
        0.015,
        z
      );
      m.scale.y = 0.3;
      return m;
    })
  );
  g.rotation.y = seed * 1.3;
  return g;
}

/** Reeds: tall green blades with pale seed heads, in meadow or river. */
function reeds(seed: number, onWater: boolean): THREE.Group {
  const rnd = random(seed * 11 + 2);
  const g = new THREE.Group();
  const clumps: [number, number][] = [
    [-0.18, -0.1],
    [0.16, 0.12],
    [-0.02, 0.24],
    [0.2, -0.2],
  ];
  for (const [cx, cz] of clumps) {
    // Shaded root where the blades fan out.
    const root = part(blob(0.07), 0x4d6e26, cx, 0.01, cz);
    root.scale.y = 0.5;
    g.add(root);
    for (let k = 0; k < 5; k++) {
      const h = +(0.24 + rnd() * 0.22).toFixed(2);
      const blade = part(
        geo(`blade${h}`, () => new THREE.ConeGeometry(0.085, h, 5).translate(0, h / 2, 0)),
        k % 2 ? PALETTE.reedDark : PALETTE.leaf,
        cx + jitter(rnd, 0.04),
        0,
        cz + jitter(rnd, 0.04),
        [jitter(rnd, 0.5), rnd() * Math.PI, jitter(rnd, 0.5)]
      );
      blade.scale.z = 0.3;
      g.add(blade);
    }
  }
  // Seed heads on thin stems.
  const heads: [number, number, number][] = [
    [-0.14, -0.06, 0.52],
    [0.02, 0.18, 0.6],
    [0.18, 0.08, 0.48],
    [0.12, -0.18, 0.56],
  ];
  for (const [x, z, h] of heads) {
    g.add(part(cyl(0.009, 0.012, h, 5), PALETTE.reedDark, x, h / 2, z));
    const head = part(
      geo('seedhead', () => new THREE.CapsuleGeometry(0.042, 0.13, 4, 10)),
      PALETTE.reed,
      x,
      h + 0.07,
      z
    );
    g.add(head);
  }
  g.position.y = onWater ? LEVEL.water : 0;
  g.rotation.y = seed * 0.9;
  return g;
}

// ---------------------------------------------------------------- wood

function bridge(): THREE.Group {
  const parts: THREE.Object3D[] = [];
  const n = 7;
  for (let k = 0; k < n; k++) {
    const x = -0.44 + (k + 0.5) * (0.88 / n);
    parts.push(
      part(rbox(0.12, 0.115, +(0.56 + (k % 3) * 0.02).toFixed(3), 0.045), painted('planks', k % 2 ? 0xffffff : 0xe8d6c4, 0.5), x, 0.13, 0, [0, 0, (k % 3 - 1) * 0.02])
    );
  }
  // Stringers under the deck.
  for (const z of [-0.2, 0.2])
    parts.push(part(rbox(1.05, 0.05, 0.05, 0.015), PALETTE.woodDark, 0, 0.085, z));
  // Ramps down to the banks.
  for (const sx of [-1, 1])
    parts.push(part(rbox(0.22, 0.05, 0.52, 0.02), PALETTE.wood, sx * 0.55, 0.075, 0, [0, 0, -sx * 0.4]));
  // Thick log posts at the corners.
  for (const x of [-0.42, 0.42])
    for (const z of [-0.3, 0.3]) {
      parts.push(part(cyl(0.07, 0.072, 0.42, 12), PALETTE.wood, x, 0.06, z));
      parts.push(part(blob(0.07), 0xdcab7a, x, 0.27, z));
    }
  return group(...parts);
}

function jetty(): THREE.Group {
  const parts: THREE.Object3D[] = [
    // Pier out over the water.
    // Joists under the boards.
    part(rbox(0.04, 0.04, 0.46, 0.012), PALETTE.woodDark, -0.15, 0.03, 0.62),
    part(rbox(0.04, 0.04, 0.46, 0.012), PALETTE.woodDark, 0.15, 0.03, 0.62),
  ];
  // Separate bevelled boards with open joints and rounded ends.
  for (let k = 0; k < 4; k++)
    parts.push(
      part(
        rbox(0.098, 0.07 + (k % 2) * 0.012, 0.47 - (k % 3) * 0.015, 0.03),
        painted('planks', k % 2 ? 0xffffff : 0xe8d6c4, 1.2),
        -0.159 + k * 0.106,
        0.07,
        0.62
      )
    );
  for (const x of [-0.18, 0.18]) {
    parts.push(part(cyl(0.07, 0.07, 0.4, 12), PALETTE.wood, x, -0.04, 0.82));
    parts.push(part(blob(0.07), 0xdcab7a, x, 0.16, 0.82));
    parts.push(part(cyl(0.07, 0.07, 0.26, 12), PALETTE.wood, x, 0.11, 0.42));
    parts.push(part(blob(0.07), 0xdcab7a, x, 0.24, 0.42));
  }
  // Lamp post.
  parts.push(part(cyl(0.018, 0.022, 0.5, 6), PALETTE.woodDark, 0.3, 0.27, 0.2));
  parts.push(part(rbox(0.08, 0.02, 0.02, 0.006), PALETTE.woodDark, 0.27, 0.5, 0.2));
  parts.push(part(blob(0.045), PALETTE.gold, 0.24, 0.45, 0.2));
  return group(...parts);
}

/**
 * Decor drawer piece (never touches the rules): a stone-rimmed pool. It was the
 * spring's look; the real spring is now plain water. Not offered to players yet.
 */
export function pond(): THREE.Group {
  const pool = part(cyl(0.24, 0.24, 0.05, 18), PALETTE.water, 0, 0.04, 0);
  const bubble = part(blob(0.07), PALETTE.water, 0, 0.1, 0);
  bubble.name = 'bubble';
  const ring = part(torus(0.27, 0.07), PALETTE.stone, 0, 0.05, 0, [Math.PI / 2, 0, 0]);
  return group(
    ring,
    pool,
    bubble,
    part(blob(0.08), PALETTE.stoneDark, 0.3, 0.05, 0.22)
  );
}

export const whoColor = (who: string | null) =>
  who === 'Bram' ? PALETTE.bram : PALETTE.mira;

// ---------------------------------------------------------------- bases

/** The base under each object (GAME_DESIGN.md, full-cell bases), or null. */
export function baseKind(spec: PropSpec): BaseKind | null {
  if (spec.onWater) return null; // water keeps flowing through the cell
  switch (spec.kind) {
    case 'house':
    case 'home':
    case 'bakery':
      return 'cobbles';
    case 'mill':
    case 'millA':
    case 'block':
      return 'footing';
    case 'wall':
      return 'earth';
    case 'boulder':
      return 'gravel';
    case 'bush':
    case 'reeds':
      return 'lush';
    case 'tree':
    case 'oak':
      return 'litter';
    case 'jetty':
      return 'planks';
    default:
      return null;
  }
}

const baseMaterials = new Map<BaseKind, THREE.MeshStandardMaterial>();
/** Relief per base: soft, so the painted stones read as shape, not grit. */
const BASE_BUMP: Partial<Record<BaseKind, number>> = { cobbles: 0.8, gravel: 0.7, earth: 0.5, footing: 0.7, lush: 0.7, litter: 0.6, planks: 0.5 };

function baseMaterial(kind: BaseKind): THREE.MeshStandardMaterial {
  let m = baseMaterials.get(kind);
  if (!m) {
    const s = surface(kind);
    m = new THREE.MeshStandardMaterial({
      map: s.map,
      bumpMap: s.bump,
      bumpScale: BASE_BUMP[kind] ?? BASE.bump,
      roughness: 0.92,
      metalness: 0,
    });
    baseMaterials.set(kind, m);
  }
  return m;
}

/** Honey cobbles that stand proud in the open strip around a cottage. */
const COBBLE_BAND = { rings: [0.44, 0.38], spacing: 0.08, r: 0.039, tints: [0xe9c58f, 0xddb47c, 0xf1d4a3, 0xd3a56d, 0xe5bd86] };

const pebbleGeo = () =>
  geo('pebble', () => {
    const ico = new THREE.IcosahedronGeometry(1, 1);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    const g = mergeVertices(ico);
    g.computeVertexNormals();
    return g;
  });

/**
 * A ring of real domed cobbles just inside the cell edge, outside the walls,
 * so the yard has a pebbly silhouette at board scale. One baked mesh per tint.
 */
function cobbleBand(seed: number): THREE.Object3D {
  const B = COBBLE_BAND;
  const rnd = random(seed * 53 + 9);
  const parts: THREE.Object3D[] = [];
  B.rings.forEach((ring, row) => {
  const per = Math.round((ring * 2) / B.spacing);
  for (let side = 0; side < 4; side++)
    for (let k = 0; k < per; k++) {
      // Staggered rows, like laid cobbles.
      const t = -ring + (k + 0.5 + row * 0.5) * ((ring * 2) / per);
      if (t > ring) continue;
      const along = t + jitter(rnd, 0.01);
      const across = ring + jitter(rnd, 0.012);
      const [x, z] = [
        [along, across],
        [across, -along],
        [-along, -across],
        [-across, along],
      ][side]!;
      const r = B.r * (0.85 + rnd() * 0.3);
      const m = part(pebbleGeo(), B.tints[Math.floor(rnd() * B.tints.length)]!, x!, BASE.top + r * 0.25, z!);
      m.scale.set(r * (1 + rnd() * 0.25), r * 0.55, r * (1 + rnd() * 0.25));
      m.rotation.y = rnd() * Math.PI;
      m.castShadow = false;
      parts.push(m);
    }
  });
  return bake(group(...parts));
}

/** Larger domed pebbles over the gravel around a boulder. */
const GRAVEL_PEBBLES = { count: 26, clear: 0.33, r: [0.03, 0.05] as const, tints: [0xe6dccb, 0xd8ccb8, 0xcbbfac, 0xefe6d6] };

function gravelPebbles(seed: number): THREE.Object3D {
  const G = GRAVEL_PEBBLES;
  const rnd = random(seed * 61 + 3);
  const parts: THREE.Object3D[] = [];
  for (let tries = 0; parts.length < G.count && tries < 200; tries++) {
    const x = (rnd() - 0.5) * 0.9;
    const z = (rnd() - 0.5) * 0.9;
    if (Math.hypot(x, z) < G.clear) continue;
    const [r0, r1] = G.r;
    const r = r0 + rnd() * (r1 - r0);
    const m = part(pebbleGeo(), G.tints[Math.floor(rnd() * G.tints.length)]!, x, BASE.top + r * 0.2, z);
    m.scale.set(r * (1 + rnd() * 0.3), r * 0.5, r * (1 + rnd() * 0.3));
    m.rotation.y = rnd() * Math.PI;
    m.castShadow = false;
    parts.push(m);
  }
  return bake(group(...parts));
}

/** A full-cell slab with a painted surface. Quarter turns vary the pattern. */
function cellBase(kind: BaseKind, seed: number): THREE.Mesh {
  const h = BASE.top - BASE.bottom;
  const m = new THREE.Mesh(
    rbox(BASE.size, h, BASE.size, BASE.bevel),
    baseMaterial(kind)
  );
  m.name = 'base';
  m.position.y = (BASE.top + BASE.bottom) / 2;
  m.rotation.y = ((seed * 7) % 4) * (Math.PI / 2);
  m.receiveShadow = true;
  return m;
}

let contactMat: THREE.MeshBasicMaterial | null = null;

/** Soft dark pool where an object meets its base (cheap ambient occlusion). */
function contact(rx: number, rz: number): THREE.Mesh {
  if (!contactMat) {
    const el = document.createElement('canvas');
    el.width = el.height = 64;
    const ctx = el.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(70,45,25,1)');
    g.addColorStop(0.78, 'rgba(70,45,25,0.85)');
    g.addColorStop(1, 'rgba(70,45,25,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    contactMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(el),
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
  }
  const m = new THREE.Mesh(
    geo('contact', () => new THREE.PlaneGeometry(1, 1)),
    contactMat
  );
  m.name = 'contact';
  m.rotation.x = -Math.PI / 2;
  m.scale.set(rx * 2, rz * 2, 1);
  m.position.y = 0.004;
  m.renderOrder = 1;
  return m;
}

/** Footprint of the contact shadow per object, in cells (half sizes). */
const CONTACT: Partial<Record<PropSpec['kind'], [number, number]>> = {
  house: [0.41, 0.37],
  home: [0.44, 0.4],
  bakery: [0.46, 0.42],
  mill: [0.37, 0.35],
  millA: [0.4, 0.38],
  tree: [0.26, 0.26],
  oak: [0.35, 0.35],
  bush: [0.36, 0.36],
  boulder: [0.42, 0.38],
  wall: [0.5, 0.2],
};

/** White water where the mill wheel dips into the river. Sizes in cells. */
const FOAM = {
  /** Patch length along the wheel (the paddles throw water both ways) and depth. */
  size: [0.95, 0.46],
  /** Bubble texture repeats over the patch. */
  repeat: [1.3, 0.6],
  /** Height above the water surface, against z-fighting. */
  lift: 0.008,
  /** Texture drift in repeats per second, per layer: the two cross, so it churns. */
  drift: [0.16, -0.11],
  opacity: [1, 0.8],
  /** Bubble clumps where paddles enter and leave the water: x offset from the wheel. */
  clumps: [-0.24, 0.24],
} as const;

let foamMats: THREE.MeshBasicMaterial[] | null = null;

function foamMaterials(): THREE.MeshBasicMaterial[] {
  if (foamMats) return foamMats;
  foamMats = FOAM.opacity.map((opacity) => {
    const map = surface('foam').map.clone();
    map.repeat.set(FOAM.repeat[0], FOAM.repeat[1]);
    map.needsUpdate = true;
    return new THREE.MeshBasicMaterial({
      map,
      alphaMap: foamFade(),
      transparent: true,
      opacity,
      depthWrite: false,
    });
  });
  return foamMats;
}

/** Foam patch, centred under the wheel at world water level. Shown while it turns. */
function foam(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'foam';
  foamMaterials().forEach((mat, k) => {
    const m = new THREE.Mesh(
      geo('foam', () => new THREE.PlaneGeometry(1, 1)),
      mat
    );
    m.rotation.x = -Math.PI / 2;
    m.scale.set(FOAM.size[0] * (1 - k * 0.15), FOAM.size[1] * (1 + k * 0.2), 1);
    m.position.y = k * 0.002;
    m.renderOrder = 2;
    g.add(m);
  });
  const rnd = random(7);
  const bubbles = new THREE.Group();
  for (const cx of FOAM.clumps)
    for (let j = 0; j < 8; j++) {
      const b = new THREE.Mesh(blob(+(0.022 + rnd() * 0.026).toFixed(3)), clay(0xffffff));
      b.position.set(cx + jitter(rnd, 0.09), 0.004, jitter(rnd, 0.11));
      b.scale.y = 0.55;
      bubbles.add(b);
    }
  g.add(...bake(bubbles).children); // one draw for all bubbles
  g.position.set(x, y, z);
  g.visible = false;
  return g;
}

/** Moves the foam texture; call once per frame with the clock in seconds. */
export function tickFoam(seconds: number): void {
  foamMats?.forEach((m, k) => {
    m.map!.offset.set(seconds * FOAM.drift[k]!, seconds * 0.03 * (k ? 1 : -1));
  });
}

export function buildProp(spec: PropSpec): THREE.Object3D {
  const holder = new THREE.Group();
  const base = baseKind(spec);
  if (base) holder.add(cellBase(base, spec.seed));
  if (base === 'cobbles') holder.add(cobbleBand(spec.seed));
  if (base === 'gravel') holder.add(gravelPebbles(spec.seed));
  const obj = bake(group(buildObject(spec)));
  const c = CONTACT[spec.kind];
  if (c && !spec.onWater) obj.add(contact(c[0], c[1]));
  if (base && spec.kind !== 'jetty') obj.position.y = BASE.top;
  const mount = obj.getObjectByName('mount');
  if (mount)
    obj.add(foam(mount.position.x, LEVEL.water + FOAM.lift - obj.position.y, mount.position.z));
  obj.rotation.y += (spec.turn * Math.PI) / 2;
  holder.add(obj);
  return holder;
}

function buildObject(spec: PropSpec): THREE.Object3D {
  switch (spec.kind) {
    case 'house':
      return house(spec.seed);
    case 'home':
      return home(spec.seed, spec.who);
    case 'bakery':
      return bakery(spec.seed);
    case 'tree':
      return tree(spec.seed);
    case 'oak':
      return tree(spec.seed, true);
    case 'mill':
      return mill(spec.seed);
    case 'millA':
      return mill(spec.seed, true);
    case 'bridge':
      return bridge();
    case 'wall':
      return wall(spec.carved, spec.onWater, spec.seed);
    case 'block':
      return block(spec.carved);
    case 'spring':
      return new THREE.Group(); // the terrain draws the spring as water
    case 'jetty':
      return jetty();
    case 'bush':
      return bush(spec.seed);
    case 'boulder':
      return boulder(spec.seed);
    case 'rock':
      return rockGround(spec.seed);
    case 'reeds':
      return reeds(spec.seed, spec.onWater);
  }
}

// ---------------------------------------------------------------- cast

/** Rowboat of the render target. Sizes in cells; +x is the bow, y 0 the water. */
const ROWBOAT = {
  length: 0.7,
  /** Half the width at the widest point. */
  beam: 0.175,
  depth: 0.13,
  /** Gunwale height above the water at the middle; it rises toward the ends. */
  top: 0.115,
  sheer: 0.04,
  /** Where the stern section starts on the sine profile: blunt transom, not a point. */
  transom: 0.19,
  rim: 0.029,
  sections: 18,
  around: 12,
} as const;

/** Hull outline: half width, depth and gunwale height at t (0 stern, 1 bow). */
function hullSection(t: number): { w: number; d: number; y: number; x: number } {
  const B = ROWBOAT;
  const w = B.beam * Math.pow(Math.sin(Math.PI * (B.transom + (1 - B.transom) * t)), 0.65);
  const d = B.depth * (1 - 0.25 * t ** 3) * (1 - 0.3 * (2 * t - 1) ** 4);
  const y = B.top + B.sheer * (1.2 * t * t + 0.6 * (1 - t) * (1 - t));
  return { w, d, y, x: -B.length / 2 + B.length * t };
}

/** Point on the hull shell: t along the boat, a around the section (0 to pi). */
function hullPoint(t: number, a: number): THREE.Vector3 {
  const { w, d, y, x } = hullSection(t);
  const c = Math.cos(a);
  return new THREE.Vector3(
    x,
    y - d * Math.pow(Math.sin(a), 0.6),
    w * Math.sign(c) * Math.pow(Math.abs(c), 0.8)
  );
}

/** Open hull shell with a transom, planks running bow to stern. */
const hullGeometry = () =>
  geo('rowboat-hull', () => {
    const { sections: nU, around: nV } = ROWBOAT;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= nU; i++)
      for (let j = 0; j <= nV; j++) {
        const p = hullPoint(i / nU, (j / nV) * Math.PI);
        pos.push(p.x, p.y, p.z);
        uv.push((j / nV) * 1.3, (i / nU) * 1.6);
      }
    const row = nV + 1;
    for (let i = 0; i < nU; i++)
      for (let j = 0; j < nV; j++) {
        const a = i * row + j;
        idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    // Transom: a fan closing the stern.
    const { y, d, x } = hullSection(0);
    const centre = pos.length / 3;
    pos.push(x, y - d * 0.45, 0);
    uv.push(0.5, 0);
    for (let j = 0; j < nV; j++) idx.push(centre, j, j + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });

/** Gunwale rail along the rim, both sides and across the transom. */
const rimGeometry = () =>
  geo('rowboat-rim', () => {
    const pts: THREE.Vector3[] = [];
    const n = ROWBOAT.sections;
    for (let i = 0; i <= n; i++) pts.push(hullPoint(i / n, 0));
    for (let i = n - 1; i >= 0; i--) pts.push(hullPoint(i / n, Math.PI));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    return new THREE.TubeGeometry(curve, 72, ROWBOAT.rim, 6, true);
  });

let hullMat: THREE.MeshStandardMaterial | null = null;

export function buildBoat(): THREE.Group {
  if (!hullMat) {
    const planks = surface('planks');
    hullMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      bumpMap: planks.bump,
      bumpScale: 1.2,
      roughness: 0.85,
      side: THREE.DoubleSide, // the inside of the open hull shows
    });
    hullMat.color.setRGB(1.25, 1.12, 1.0); // lift the deck planks to the target's caramel
  }
  const parts: THREE.Object3D[] = [
    part(hullGeometry(), hullMat, 0, 0, 0),
    part(rimGeometry(), PALETTE.wood, 0, 0, 0),
  ];
  // Benches across the hull.
  for (const t of [0.3, 0.62]) {
    const { w, y, x } = hullSection(t);
    parts.push(part(rbox(0.075, 0.018, +(2 * w - 0.01).toFixed(3), 0.006), PALETTE.wood, x, y - 0.03, 0));
  }
  // Floor boards.
  const mid = hullSection(0.5);
  const floorY = mid.y - mid.d + 0.022;
  for (const z of [-0.05, 0, 0.05])
    parts.push(part(rbox(+(ROWBOAT.length * 0.58).toFixed(3), 0.01, 0.045, 0.004), 0xc98d55, -0.01, floorY, z));
  // A pair of oars resting on the benches, blades toward the stern.
  for (const sz of [-1, 1]) {
    const L = ROWBOAT.length;
    const oar = group(
      part(cyl(0.009, 0.009, +(L * 0.62).toFixed(3), 6), 0xe0a86c, 0, 0, 0, [0, 0, Math.PI / 2]),
      part(rbox(0.1, 0.009, 0.05, 0.004), 0xe0a86c, +(-L * 0.33).toFixed(3), 0, 0)
    );
    oar.position.set(L * 0.06, hullSection(0.45).y - 0.012, sz * ROWBOAT.beam * 0.5);
    oar.rotation.set(sz * 0.08, sz * 0.12, 0.04);
    parts.push(oar);
  }
  // Mooring rope ring at the bow.
  const bow = hullSection(1);
  parts.push(part(torus(0.022, 0.006), 0xe8d3a8, bow.x - 0.02, bow.y - 0.01, 0, [0, Math.PI / 2, 0]));
  return bake(group(...parts));
}

export function buildWalker(color: number): THREE.Group {
  const g = group(
    part(cyl(0.05, 0.078, 0.17, 14), color, 0, 0.1, 0),
    part(blob(0.058), color, 0, 0.19, 0),
    part(blob(0.068), 0xf3c79a, 0, 0.29, 0)
  );
  g.scale.setScalar(ACTOR.walkerScale); // readable on a phone next to houses
  return g;
}

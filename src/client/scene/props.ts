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
import { BASE, LEVEL, NIGHT, PALETTE } from './look.ts';
import { buildBreadCrest, buildHangingSign, buildThatchDome } from './bakery.ts';
import { buildWalker } from './cast.ts';
import { buildBoulder } from './boulder.ts';
import { buildBush, buildReeds } from './flora.ts';
import { buildTree } from './tree.ts';
import { buildWall } from './wall.ts';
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
  /** Mill gate: world directions (bit 0 +z, 1 +x, 2 -z, 3 -x) that hold a
   *  mill. Fence: its neighbours and wickets (see fence()). Landing: 1 where a walker boards Mario's boat, 2 where one
   *  gets off. Spring: bits 0..3 closed rim sides, bits 4..7 board-edge sides, bits 8..11 springhead side (1-hot). */
  links?: number;
};

export const propSignature = (s: PropSpec) =>
  `${s.kind}|${s.carved ? 1 : 0}|${s.onWater ? 1 : 0}|${s.turn}|${s.who ?? ''}|${s.links ?? 0}`;

/** Shape constants that tune the look, grouped by object. */
const SHAPE = {
  /** Toy cottage: walls fill about 70% of the cell and stand snug and tall. */
  cottage: { w: 0.68, h: 0.58, d: 0.64, rise: 0.32, overhang: 0.055 },
  bakery: { w: 0.78, h: 0.52, d: 0.72, rise: 0.36, overhang: 0.08 },
  mill: { w: 0.66, h: 0.58, d: 0.58, rise: 0.24, overhang: 0.06 },
  wheel: { radius: 0.34, width: 0.2, paddles: 10, y: 0.08, z: 0.62 },
  wall: { thick: 0.26, top: 0.4, courses: 3, opening: 0.34, archTop: 0.64 },
  /** Soft plaster body: rounded edges, a slight taper, gentle hand-made waves. */
  body: { radius: 0.12, taper: 0.04, wave: 0.014 },
  /** Chunky roof: thick slab under 4 rows of plump, softly rounded clay tiles. */
  roof: { slab: 0.048, tile: 0.192, rowStep: 0.145, tileThick: 0.066, gap: 0.009, lift: 0.004, kick: 0.07, ridge: 0.056 },
  door: { w: 0.28, h: 0.38 },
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

/** Warm cream plaster for cottages and bakery: subtle warm bounce keeps shadows creamy. */
const DAY_PLASTER_EMISSIVE = 0.09;
const DAY_THATCH_EMISSIVE = 0.07;
let nightBuildings = false;
let warmPlasterMat: THREE.MeshStandardMaterial | null = null;
function warmPlaster(): THREE.MeshStandardMaterial {
  if (!warmPlasterMat) {
    const s = surface('plaster');
    warmPlasterMat = new THREE.MeshStandardMaterial({
      color: 0xfff6e3,
      map: s.map,
      bumpMap: s.bump,
      bumpScale: 0.5,
      roughness: 0.88,
      metalness: 0,
      emissive: 0x45280e,
      emissiveIntensity: nightBuildings ? NIGHT.plasterEmissive : DAY_PLASTER_EMISSIVE,
    });
  }
  return warmPlasterMat;
}

let thatchDomeMat: THREE.MeshStandardMaterial | null = null;
function thatchMaterial(): THREE.MeshStandardMaterial {
  if (!thatchDomeMat) {
    const s = surface('thatch');
    thatchDomeMat = new THREE.MeshStandardMaterial({
      color: 0xfff4dd,
      vertexColors: true,
      map: s.map,
      bumpMap: s.bump,
      bumpScale: 0.72,
      roughness: 0.9,
      metalness: 0,
      emissive: 0x422508,
      emissiveIntensity: nightBuildings ? NIGHT.thatchEmissive : DAY_THATCH_EMISSIVE,
    });
  }
  return thatchDomeMat;
}

/** Gently warms building plaster & thatch at night so silhouettes stay readable. */
export function setBuildingNight(on: boolean): void {
  nightBuildings = on;
  if (warmPlasterMat) {
    warmPlasterMat.emissiveIntensity = on ? NIGHT.plasterEmissive : DAY_PLASTER_EMISSIVE;
  }
  if (thatchDomeMat) {
    thatchDomeMat.emissiveIntensity = on ? NIGHT.thatchEmissive : DAY_THATCH_EMISSIVE;
  }
}

const WINDOW_DARK = new THREE.Color(0x2a1a10);
const WINDOW_LIT = new THREE.Color(0xfae08c);
let windowPaneMat: THREE.MeshStandardMaterial | null = null;
/** Lowest window glow: 0 by day, lit at night (`setWindowFloor`). */
let windowFloor = 0;
function windowPaneMaterial(): THREE.MeshStandardMaterial {
  if (!windowPaneMat) {
    windowPaneMat = new THREE.MeshStandardMaterial({
      color: WINDOW_DARK.clone(),
      roughness: 0.72,
      metalness: 0,
      emissive: new THREE.Color(0xffad38),
      emissiveIntensity: 0,
    });
  }
  return windowPaneMat;
}

/** Smoothly warms every cottage, home, bakery, and mill window with hearth light (0..1). */
export function setWindowGlow(level: number): void {
  if (!windowPaneMat) return;
  const k = THREE.MathUtils.clamp(Math.max(level, windowFloor), 0, 1);
  windowPaneMat.color.copy(WINDOW_DARK).lerp(WINDOW_LIT, k * 0.96);
  windowPaneMat.emissiveIntensity = k * (windowFloor > 0 ? NIGHT.windowEmissive : 1.85);
}

/** Windows never drop below this glow (night puzzles keep them lit). */
export function setWindowFloor(level: number): void {
  windowFloor = level;
  windowPaneMaterial();
  setWindowGlow(0);
}

function geo(
  key: string,
  make: () => THREE.BufferGeometry
): THREE.BufferGeometry {
  let g = geometries.get(key);
  if (!g) {
    g = make();
    g.userData.shared = true;
    geometries.set(key, g);
  }
  return g;
}

/** Rounded box; welded & indexed once in cache for 3x-4x fewer GPU vertices. */
const rbox = (w: number, h: number, d: number, r = 0.05) => {
  const seg = Math.max(w, h, d) < 0.7 ? 1 : 2;
  return geo(`rb${w},${h},${d},${r},${seg}`, () => {
    const raw = new RoundedBoxGeometry(w, h, d, seg, r);
    const welded = mergeVertices(raw, 1e-4);
    raw.dispose();
    return welded;
  });
};
const blob = (r: number) =>
  geo(`blob${r}`, () => {
    const raw = new THREE.IcosahedronGeometry(r, r < 0.06 ? 1 : 2);
    const welded = mergeVertices(raw, 1e-4);
    raw.dispose();
    return welded;
  });
const cyl = (rt: number, rb: number, h: number, seg = 10) =>
  geo(
    `cy${rt},${rb},${h},${seg}`,
    () => new THREE.CylinderGeometry(rt, rb, h, seg)
  );
const torus = (r: number, tube: number) =>
  geo(`to${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 7, 20));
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
    const base = new THREE.IcosahedronGeometry(r, r > 0.2 ? 2 : 1);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    base.dispose();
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
    const raw = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 1,
      curveSegments: 4,
    });
    const g = mergeVertices(raw, 1e-4);
    raw.dispose();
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
    const raw = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 1,
      curveSegments: 4,
    });
    const g = mergeVertices(raw, 1e-4);
    raw.dispose();
    return g;
  });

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
    const N = 6; // segments per axis (2.8x fewer tris than 10, smooth bevel preserved)
    const E = 2; // of which this many on each side form the rounded edge
    const box = new THREE.BoxGeometry(1, 1, 1, N, N, N);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box);
    box.dispose();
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

/** Ensures a geometry has an index buffer so mergeGeometries stays indexed. */
function ensureIndexed(g: THREE.BufferGeometry): void {
  if (g.index) return;
  const count = g.getAttribute('position').count;
  const idx = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) idx[i] = i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
}

/**
 * Merges all unnamed meshes under `root` into one indexed mesh per material.
 * Preserving indices keeps GPU post-transform vertex cache reuse (~3-5x fewer
 * vertex shader invocations in both main and shadow passes).
 */
function bake(root: THREE.Object3D, castShadow = true): THREE.Group {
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
        const g = src.clone();
        ensureIndexed(g);
        for (const k of Object.keys(g.attributes))
          if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color')
            g.deleteAttribute(k);
        const vertCount = g.getAttribute('position').count;
        if (!g.getAttribute('uv'))
          g.setAttribute(
            'uv',
            new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2)
          );
        g.clearGroups();
        g.applyMatrix4(c.matrixWorld);
        let mat = c.material as THREE.MeshStandardMaterial;
        // Parts that differ only by tint share one vertex-coloured material
        // (plain clay, or one painted surface): one draw per family.
        const fam = family(mat);
        if (fam !== mat) {
          tint.copy(mat.color);
          const col = new Float32Array(vertCount * 3);
          // Baked shading or full RGB vertex colors (if any) are preserved.
          const own = g.getAttribute('color');
          if (own) {
            for (let i = 0; i < vertCount; i++) {
              col[i * 3] = tint.r * own.getX(i);
              col[i * 3 + 1] = tint.g * own.getY(i);
              col[i * 3 + 2] = tint.b * own.getZ(i);
            }
          } else {
            for (let i = 0; i < vertCount; i++) {
              col[i * 3] = tint.r;
              col[i * 3 + 1] = tint.g;
              col[i * 3 + 2] = tint.b;
            }
          }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          mat = fam;
        } else if (mat.vertexColors) {
          if (!g.getAttribute('color')) {
            const col = new Float32Array(vertCount * 3).fill(1);
            g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          }
        } else if (g.getAttribute('color')) {
          g.deleteAttribute('color');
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
    m.castShadow = castShadow;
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
/** Roof tile: plump, chunky hand-pressed clay tile with soft rounded bevels,
 *  shared via quantized sizes across cottages and mills for light geometry. */
const crownedTile = (w: number, th: number, l: number) => {
  const qw = Math.round(w * 50) / 50;
  const qth = Math.round(th * 100) / 100;
  const ql = Math.round(l * 50) / 50;
  return geo(`tile${qw},${qth},${ql}`, () => {
    const r = Math.min(0.028, qth * 0.46, qw * 0.28);
    const box = new RoundedBoxGeometry(qw, qth, ql, 1, r);
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    const g = mergeVertices(box); // shared vertices: smooth chunky crown, low tris
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const u = (2 * p.getX(i)) / qw;
      p.setY(i, p.getY(i) + qth * 0.28 * (1 - u * u));
      // z < 0 is up the slope, tucked under the row above.
      const shade = 1.03 - 0.24 * Math.max(0, -p.getZ(i) / (ql / 2));
      col.set([shade, shade, shade], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
};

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
  // Same chunky 3-4 row / 4-column hand-laid rhythm on both cottages and mills.
  const rows = Math.max(3, Math.min(4, Math.round(slope / R.rowStep)));
  const cols = Math.max(4, Math.round(len / R.tile));
  const tw = len / cols;
  const rowLen = slope / rows;
  const tones = [PALETTE.roof, 0xe17643, 0xcf5d31, 0xe6814c];
  for (const s of [1, -1] as const) {
    const [sy, sz] = onSlope(s, a, ridgeY, slope / 2, R.slab / 2);
    g.add(
      part(
        softBox(+(len + 0.02).toFixed(3), R.slab, +(slope + 0.02).toFixed(3), 0.024, { uv: 'slab' }),
        0x9c3e20,
        0,
        sy,
        sz,
        [s * a, 0, 0]
      )
    );
    for (let r = 0; r < rows; r++) {
      const d = (r + 0.56) * rowLen; // from the ridge, down the slope
      // Running bond: odd rows start with a half tile, flush with gable ends.
      const off = (r % 2) * 0.5;
      const edge = len / 2 - 0.008;
      for (let k = 0; k <= cols; k++) {
        const x0 = Math.max(-edge, -len / 2 + (k - off) * tw);
        const x1 = Math.min(edge, -len / 2 + (k + 1 - off) * tw);
        const w = x1 - x0 - R.gap;
        if (w < tw * 0.32) continue;
        // Hand-laid clay charm: plump quantized thickness & organic nudge/tilt.
        const th = R.tileThick * (rnd() < 0.5 ? 0.94 : 1.08);
        const [y, z] = onSlope(
          s,
          a,
          ridgeY,
          d + jitter(rnd, 0.008),
          R.slab + th / 2 + R.lift + jitter(rnd, 0.004)
        );
        g.add(
          part(
            crownedTile(w, th, rowLen * (rnd() < 0.5 ? 1.14 : 1.2)),
            tones[Math.floor(rnd() * tones.length)]!,
            (x0 + x1) / 2,
            y,
            z,
            [
              s * (a + R.kick) + jitter(rnd, 0.028),
              jitter(rnd, 0.018),
              jitter(rnd, 0.024),
            ]
          )
        );
      }
    }
  }
  // Clean chunky terracotta ridge roll.
  const caps = Math.max(4, Math.round(len / 0.15));
  const cy = ridgeY + R.slab / Math.cos(a) + 0.008;
  for (let k = 0; k < caps; k++) {
    const x = -len / 2 + (k + 0.5) * (len / caps);
    g.add(
      part(
        cyl(R.ridge * 0.9, R.ridge, +(len / caps - 0.012).toFixed(3), 12),
        0xc8582c,
        x,
        cy,
        0,
        [0, 0, (k % 2 ? 1 : -1) * Math.PI / 2]
      )
    );
  }
  for (const sx of [-1, 1]) g.add(part(blob(R.ridge * 0.96), 0xc8582c, (sx * len) / 2, cy, 0));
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
    part(arch(W + 0.004, H, 0.004), windowPaneMaterial(), 0, 0, 0),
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

/** Big plaster chimney from the wall top `from` to `top`, with a terracotta cap. */
function chimney(x: number, z: number, from: number, top: number): THREE.Object3D[] {
  const h = +(top - from).toFixed(3);
  const pMat = warmPlaster();
  return [
    part(rbox(0.15, h, 0.15, 0.036), pMat, x, from + h / 2, z),
    // Two plump cream courses just under the cap: a hand-built stack.
    part(rbox(0.172, 0.048, 0.172, 0.02), pMat, x, top - 0.062, z),
    part(rbox(0.166, 0.044, 0.166, 0.018), pMat, x, top - 0.11, z),
    part(rbox(0.192, 0.065, 0.192, 0.022), 0xd46032, x, top, z),
    part(rbox(0.09, 0.02, 0.09, 0.008), 0x4a3020, x, top + 0.03, z),
  ];
}

/**
 * Cream plaster cottage, toy-like: the gable end faces front (+z) with the
 * door under it, like the target's cottages; crisp terracotta tiles on top.
 */
function cottage(
  dims: { w: number; h: number; d: number; rise: number; overhang: number },
  seed: number
): THREE.Group {
  const rnd = random(seed * 31 + 7);
  const { w, h, d, rise, overhang } = dims;
  const B = SHAPE.body;
  const plaster = warmPlaster();
  const front = d / 2 + 0.004;
  const gableW = +(w * (1 - B.taper) - 0.02).toFixed(3);
  const gableD = +(d * (1 - B.taper) - 0.025).toFixed(3);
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
      const m = part(prism(gableD), plaster, 0, h + rise / 3 - 0.012, 0, [0, Math.PI / 2, 0]);
      m.scale.set(1, rise / 1.5, gableW / Math.sqrt(3));
      return m;
    })(),
    // Stone plinth peeking out at the foot of the walls.
    part(rbox(+(w + 0.03).toFixed(3), 0.06, +(d + 0.03).toFixed(3), 0.025), PALETTE.stoneDark, 0, 0.03, 0),
    ...door(w * 0.13, front),
    window_(-w * 0.24, h * 0.56, front),
    window_(0, h + rise * 0.34, gableD / 2 + 0.004, 0, 0.92),
    window_(w / 2 + 0.004, h * 0.54, 0, Math.PI / 2, 1.25),
    window_(-w / 2 - 0.004, h * 0.54, 0, -Math.PI / 2, 1.25)
  );
  const ridgeY = h + rise;
  const half = w / 2 + overhang;
  const len = d + overhang * 2;
  const roofRise = rise + (overhang * rise) / (w / 2);
  const top = tileRoof(len, half, roofRise, ridgeY, rnd);
  top.rotation.y = Math.PI / 2;
  g.add(top);
  g.add(...chimney(-w * 0.2, -d * 0.24, h, ridgeY + 0.22));
  return g;
}

function house(seed: number): THREE.Group {
  return cottage(SHAPE.cottage, seed);
}

function home(seed: number, who: string | null): THREE.Group {
  const g = cottage(SHAPE.cottage, seed);
  g.scale.setScalar(SHAPE.homeScale);
  return group(g, flag(whoColor(who)));
}

/**
 * Bakery: plump warm-cream hero cottage with a mushroom-cap honey thatch dome,
 * chunky hanging shop sign, and a 3D golden scored artisan bread loaf crest on
 * the roof so players recognise it instantly without needing a UI label.
 */
function bakery(seed: number): THREE.Group {
  const b = SHAPE.bakery;
  const B = SHAPE.body;
  const plaster = warmPlaster();
  const front = b.d / 2 + 0.004;

  const domeW = +(b.w + b.overhang * 2.1).toFixed(3);
  const domeD = +(b.d + b.overhang * 2.1).toFixed(3);
  const domeGeo = geo(`thatch-dome-${domeW}-${domeD}-${b.rise}`, () =>
    buildThatchDome(domeW, domeD, b.rise)
  );
  const domeMesh = new THREE.Mesh(domeGeo, thatchMaterial());
  domeMesh.position.set(0, b.h - 0.06, 0);

  const crest = buildBreadCrest(clay);
  crest.position.set(0.06, b.h + b.rise - 0.03, 0.02);

  const g = group(
    part(
      softBox(b.w, b.h, b.d, B.radius, { taper: B.taper, wave: B.wave, variant: seed % 4 }),
      plaster,
      0,
      b.h / 2,
      0
    ),
    part(
      rbox(+(b.w + 0.035).toFixed(3), 0.06, +(b.d + 0.035).toFixed(3), 0.025),
      PALETTE.stoneDark,
      0,
      0.03,
      0
    ),
    ...door(0, front, 0.29, 0.37),
    window_(-b.w * 0.29, b.h * 0.56, front, 0, 1.05),
    window_(b.w * 0.29, b.h * 0.56, front, 0, 1.05),
    window_(b.w / 2 + 0.004, b.h * 0.54, -0.06, Math.PI / 2, 1.2),
    window_(-b.w / 2 - 0.004, b.h * 0.54, 0, -Math.PI / 2, 1.2),
    domeMesh,
    ...chimney(-b.w * 0.26, -b.d * 0.16, b.h * 0.85, b.h + b.rise + 0.16),
    crest,
    buildHangingSign(b.w, b.h, clay)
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

function wall(carved: boolean, onWater: boolean, seed: number): THREE.Group {
  return buildWall(carved, onWater, seed);
}

/** Mill gate shape: a wooden lift gate whose door winds up on a drum. */
const GATE_SHAPE = {
  post: 0.13,
  postZ: 0.36,
  /** Underside of the cross beam: the raised door tucks just below it. */
  beamBottom: 0.96,
  beam: 0.12,
  drumR: 0.07,
  door: { h: 0.44, w: 0.6, thick: 0.07, rise: 0.5 },
  /** Drive to a neighbouring mill: out along the drum over the mill, then
   *  down into its roof ridge, so the link shows from the camera above. */
  drive: { out: 0.94, low: 0.84, r: 0.03 },
  cog: { r: 0.09, teeth: 8 },
} as const;

function gateCog(x: number, y: number, z: number, axis: 'x' | 'z'): THREE.Object3D[] {
  const { r, teeth } = GATE_SHAPE.cog;
  const rot: [number, number, number] = axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
  const out: THREE.Object3D[] = [part(cyl(r, r, 0.045, 12), PALETTE.wood, x, y, z, rot)];
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * Math.PI * 2;
    const dy = Math.sin(a) * (r + 0.02);
    const da = Math.cos(a) * (r + 0.02);
    out.push(
      part(rbox(0.045, 0.045, 0.045, 0.01), PALETTE.woodDark, axis === 'z' ? x + da : x, y + dy, axis === 'z' ? z : z + da)
    );
  }
  return out;
}

/**
 * Mill gate: two wooden posts, a cross beam, a plank door and a winding drum
 * with a cog at each end. The cogs say "something drives this". Each
 * neighbouring mill gets a wooden drive shaft from the drum into its wall, so a
 * linked gate reads before Bring to life. On Bring to life the drum
 * ('gateDrum') turns and the door ('gateDoor') rises (Diorama.openGates).
 * The opening runs along x. `links` lists world directions (0 +z, 1 +x,
 * 2 -z, 3 -x) that hold a mill.
 */
function millgate(links: number, turn: number): THREE.Group {
  const G = GATE_SHAPE;
  const postH = G.beamBottom + G.beam;
  const drumY = postH + G.drumR;
  const posts: THREE.Object3D[] = [];
  for (const z of [-G.postZ, G.postZ]) {
    posts.push(
      part(rbox(0.22, 0.12, 0.22, 0.04), PALETTE.stoneDark, 0, 0.06, z),
      part(rbox(G.post, postH, G.post, 0.03), PALETTE.woodDark, 0, postH / 2, z),
      part(rbox(0.07, 0.04, 0.04, 0.01), PALETTE.wood, 0, drumY, z)
    );
  }
  const beam = part(rbox(0.15, G.beam, 2 * G.postZ + G.post, 0.03), PALETTE.wood, 0, G.beamBottom + G.beam / 2, 0);

  const d = G.door;
  const planks = painted('planks', 0xe8c9a2, 0.9);
  const brace = Math.atan2(d.h * 0.62, d.w * 0.8);
  const door = group(
    part(rbox(d.thick, d.h, d.w, 0.025), planks, 0, 0, 0),
    part(rbox(d.thick + 0.03, 0.05, d.w + 0.01, 0.012), PALETTE.woodDark, 0, d.h * 0.31, 0),
    part(rbox(d.thick + 0.03, 0.05, d.w + 0.01, 0.012), PALETTE.woodDark, 0, -d.h * 0.31, 0),
    part(rbox(d.thick + 0.025, 0.045, d.w * 0.86, 0.012), PALETTE.woodDark, 0, 0, 0, [brace, 0, 0])
  );
  door.name = 'gateDoor';
  door.position.y = d.h / 2 + 0.01;
  door.userData.rise = d.rise;

  // Ropes from the beam down to the door: they shorten as the door rises.
  const ropeLen = G.beamBottom - (d.h + 0.01);
  const ropeGeo = cyl(0.014, 0.014, ropeLen, 6).clone().translate(0, -ropeLen / 2, 0);
  const ropes = group(
    part(ropeGeo, 0xb89a6e, 0, 0, -d.w * 0.28),
    part(ropeGeo, 0xb89a6e, 0, 0, d.w * 0.28)
  );
  ropes.name = 'gateRope';
  ropes.position.y = G.beamBottom;
  ropes.userData.len = ropeLen;

  // The drum and its end cogs turn together around z.
  const span = 2 * G.postZ + 0.16;
  const drum: THREE.Object3D[] = [
    part(cyl(G.drumR, G.drumR, span, 12), PALETTE.wood, 0, 0, 0, [Math.PI / 2, 0, 0]),
    part(cyl(G.drumR + 0.012, G.drumR + 0.012, 0.03, 12), PALETTE.woodDark, 0, 0, -d.w * 0.28, [Math.PI / 2, 0, 0]),
    part(cyl(G.drumR + 0.012, G.drumR + 0.012, 0.03, 12), PALETTE.woodDark, 0, 0, d.w * 0.28, [Math.PI / 2, 0, 0]),
    ...gateCog(0, 0, span / 2 + 0.02, 'z'),
    ...gateCog(0, 0, -span / 2 - 0.02, 'z'),
  ];

  // Drive shafts to neighbouring mills, in the gate's own frame.
  const drive: THREE.Object3D[] = [];
  const axis = new THREE.Vector3(0, 1, 0);
  const world = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const;
  const { out, low, r } = G.drive;
  world.forEach(([wx, wz], dir) => {
    if (!(links & (1 << dir))) return;
    const v = new THREE.Vector3(wx, 0, wz).applyAxisAngle(axis, (-turn * Math.PI) / 2);
    const alongZ = Math.abs(v.z) > 0.5;
    const s = alongZ ? Math.sign(v.z) : Math.sign(v.x);
    const at = (dist: number, y: number) =>
      alongZ ? new THREE.Vector3(0, y, s * dist) : new THREE.Vector3(s * dist, y, 0);
    const from = alongZ ? span / 2 + 0.05 : 0.09;
    const top = at((from + out) / 2, drumY);
    const len = out - from;
    const rotH: [number, number, number] = alongZ ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
    if (alongZ) drum.push(part(cyl(r, r, len, 8), PALETTE.woodDark, top.x, 0, top.z, rotH));
    else drive.push(part(cyl(r, r, len, 8), PALETTE.woodDark, top.x, drumY, top.z, rotH));
    const corner = at(out, drumY);
    drive.push(
      ...gateCog(corner.x, drumY, corner.z, alongZ ? 'z' : 'x'),
      part(cyl(r, r, drumY - low, 8), PALETTE.woodDark, corner.x, (drumY + low) / 2, corner.z)
    );
  });
  const drumGroup = group(...drum);
  drumGroup.name = 'gateDrum';
  drumGroup.position.y = drumY;

  return group(...posts, beam, door, ropes, drumGroup, ...drive);
}

// ---------------------------------------------------------------- week 2

let lampMat: THREE.MeshStandardMaterial | null = null;
/** Lantern glass: one shared material, so night lights them all at once. */
function lampMaterial(): THREE.MeshStandardMaterial {
  if (!lampMat) {
    lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c2,
      roughness: 0.5,
      emissive: new THREE.Color(0xffb347),
      emissiveIntensity: 0.25,
    });
  }
  return lampMat;
}

/** Lantern glow, 0 (day) to 1 (night). */
export function setLampGlow(level: number): void {
  const m = lampMaterial();
  const k = THREE.MathUtils.clamp(level, 0, 1);
  m.emissiveIntensity = 0.25 + k * NIGHT.lampEmissive;
}

/** Wooden post with an arm and a glass lantern. */
function lantern(): THREE.Group {
  const parts: THREE.Object3D[] = [
    part(cyl(0.035, 0.045, 0.62, 8), PALETTE.woodDark, -0.18, 0.31, -0.18),
    part(blob(0.05), PALETTE.wood, -0.18, 0.63, -0.18),
    part(rbox(0.2, 0.03, 0.03, 0.01), PALETTE.woodDark, -0.1, 0.6, -0.18),
    part(rbox(0.11, 0.025, 0.11, 0.01), PALETTE.woodDark, -0.02, 0.585, -0.18),
    part(rbox(0.1, 0.12, 0.1, 0.02), lampMaterial(), -0.02, 0.51, -0.18),
    part(rbox(0.11, 0.02, 0.11, 0.008), PALETTE.woodDark, -0.02, 0.44, -0.18),
  ];
  return group(...parts);
}

/** Fence shape, in cells. The rails run round the rim of the cell. */
const FENCE = {
  rails: [0.13, 0.27],
  post: { h: 0.36, r: 0.038 },
  /** How far in from the cell centre the rim runs (0.5 is the cell edge). */
  rim: 0.43,
  /** Wicket half-width; a post stands at each side. */
  wicket: 0.15,
} as const;

/** World direction 0 +z, 1 +x, 2 -z, 3 -x, as a unit step. */
const STEP: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/**
 * Fence: a fenced plot. Posts and two rails run round the rim of the cell,
 * and neighbouring fences merge into one plot with one rim, like a real pen,
 * so the plot is what sheep cannot cross. `links`:
 * - bits 0-3: a fence in world direction d (0 +z, 1 +x, 2 -z, 3 -x), so no
 *   rim on that side;
 * - bits 4-7: a fence on the diagonal between d and d+1 (inner corners);
 * - bits 8-11: a wall in direction d, which closes that side instead;
 * - bits 12-15: a wicket on side d, where a walk crosses the fence;
 * - bits 16-19: a gap on side d, no rails (the fold's way out for the sheep).
 */
function fence(seed: number, links: number): THREE.Group {
  return group(...fenceRim(seed, links));
}

/** The posts, rails and gates of a fenced plot's rim (see fence()). */
function fenceRim(seed: number, links: number): THREE.Object3D[] {
  const rnd = random(seed * 31 + 7);
  const F = FENCE;
  const wood = (k: number) => (k % 2 ? PALETTE.wood : 0xdcab7a);
  const parts: THREE.Object3D[] = [];
  const has = (bit: number) => (links & (1 << bit)) !== 0;
  const fenceAt = (d: number) => has(d);
  const diagonal = (d: number, t: number) => has(4 + (t === (d + 1) % 4 ? d : t));
  const side = (d: number) => !fenceAt(d) && !has(8 + d);
  const post = (x: number, z: number) => {
    parts.push(
      part(cyl(F.post.r * 0.9, F.post.r, F.post.h, 8), PALETTE.woodDark, x, F.post.h / 2, z, [jitter(rnd, 0.04), 0, jitter(rnd, 0.04)]),
      part(blob(F.post.r * 1.05), wood(1), x, F.post.h, z)
    );
  };
  for (const d of [0, 1, 2, 3]) {
    if (!side(d)) continue;
    const [nx, nz] = STEP[d]!;
    const [tx, tz] = STEP[(d + 1) % 4]!;
    const at = (u: number): [number, number] => [nx * F.rim + tx * u, nz * F.rim + tz * u];
    /** Where the side ends toward tangent `t` (sign s), and its post. */
    const end = (t: number, s: number): number => {
      if (fenceAt(t)) {
        // An inner corner reaches into the next cell to meet the rim there;
        // a straight run meets the next fence's side on the shared edge.
        const inner = diagonal(d, t);
        const u = inner ? 1 - F.rim : 0.5;
        if (inner ? d % 2 === 0 : t < 2) post(...at(s * u));
        return u;
      }
      // An outer corner: one post, drawn by one of its two sides.
      if (d % 2 === 0 || !side(t)) post(...at(s * F.rim));
      return F.rim;
    };
    const hi = end((d + 1) % 4, 1);
    const lo = end((d + 3) % 4, -1);
    const rail = (a: number, b: number) => {
      const [x, z] = at((a + b) / 2);
      const len = b - a;
      for (const y of F.rails) {
        const g = d % 2 ? rbox(0.035, 0.04, len, 0.012) : rbox(len, 0.04, 0.035, 0.012);
        parts.push(part(g, wood(0), x, y + jitter(rnd, 0.01), z));
      }
    };
    // The fold's way out: the rim breaks off, a plain gap between the corner
    // posts, so the player sees the pen is not shut yet (Mario: no gate there).
    if (has(16 + d)) continue;
    if (!has(12 + d)) {
      post(...at((hi - lo) / 2));
      rail(-lo, hi);
      continue;
    }
    const w = F.wicket;
    post(...at(-w));
    post(...at(w));
    rail(-lo, -w);
    rail(w, hi);
    // The leaf: pickets on a frame with a latch, hung on the post at -w.
    // Turning it by `sign` about y swings it into the plot.
    const pieces = new THREE.Group();
    const [hx, hz] = at(-w);
    const local = (u: number): [number, number] => [tx * u, tz * u];
    for (let k = 0; k < 4; k++) {
      const [x, z] = local(((2 * w) * (k + 0.5)) / 4);
      const g = d % 2 ? rbox(0.03, 0.28, 0.055, 0.012) : rbox(0.055, 0.28, 0.03, 0.012);
      pieces.add(part(g, wood(k), x, 0.18, z));
    }
    for (const y of [0.12, 0.26]) {
      const [x, z] = local(w);
      const g = d % 2 ? rbox(0.035, 0.035, 2 * w - 0.02, 0.01) : rbox(2 * w - 0.02, 0.035, 0.035, 0.01);
      pieces.add(part(g, PALETTE.woodDark, x, y, z));
    }
    const [lx, lz] = local(2 * w - 0.04);
    pieces.add(part(blob(0.022), PALETTE.gold, lx, 0.2, lz));
    // Baked into a mesh or two: a moving leaf stays out of the static batch.
    const leaf = bake(pieces);
    leaf.position.set(hx, 0, hz);
    // A small turn moves the tangent by (tz, -tx); inward is -n.
    const sign = Math.sign(-(tz * nx - tx * nz)) || 1;
    // A wicket swings open as people come near (Diorama.swingWicket).
    leaf.name = 'fenceWicket';
    leaf.userData.side = d;
    leaf.userData.sign = sign;
    parts.push(leaf);
  }
  return parts;
}

/** Landing shape. The bank side is -z, the water side +z. */
const LANDING = {
  /** A short plank step out over the water, where people get on. */
  step: { w: 0.34, d: 0.3, z: 0.42, y: 0.03 },
  pole: { x: -0.3, z: -0.2, h: 0.74 },
  flag: { w: 0.26, h: 0.15 },
  /** Cloth colours: blue where people board, red where they get off. */
  cloth: { board: 0x4f7fc0, alight: 0xd8573f },
  post: { x: 0.24, z: 0.36 },
} as const;

/**
 * Landing: a patch of flat stones on the bank (the rock ground look, light on
 * the eye), a short plank step over the water, a mooring post and a flag
 * pole. The flag says what the landing does for the walks: a blue pennant
 * where someone boards Mario's boat (`role` 1), a red swallowtail where they
 * get off (`role` 2), furled at the foot of the pole when nobody uses it. The
 * cloth is the 'landingFlag' branch, so the diorama can hoist it.
 * Its own look stays apart from the jetty: no pier, no boat.
 */
function landing(seed: number, role: number): THREE.Group {
  const L = LANDING;
  const parts: THREE.Object3D[] = [rockGround(seed)];
  const planks = painted('planks', 0xffffff, 1.1);
  for (let k = 0; k < 3; k++)
    parts.push(
      part(
        rbox(L.step.w / 3 - 0.01, 0.05, L.step.d, 0.015),
        planks,
        (k - 1) * (L.step.w / 3),
        L.step.y,
        L.step.z
      )
    );
  parts.push(
    part(rbox(L.step.w + 0.04, 0.035, 0.04, 0.01), PALETTE.woodDark, 0, L.step.y - 0.03, L.step.z - L.step.d / 2 + 0.03),
    part(cyl(0.03, 0.03, 0.3, 8), PALETTE.woodDark, -L.step.w / 2, -0.06, L.step.z + 0.1),
    part(cyl(0.03, 0.03, 0.3, 8), PALETTE.woodDark, L.step.w / 2, -0.06, L.step.z + 0.1),
    // Mooring post with a coil of rope.
    part(cyl(0.035, 0.042, 0.26, 8), PALETTE.woodDark, L.post.x, 0.13, L.post.z),
    part(blob(0.04), PALETTE.wood, L.post.x, 0.26, L.post.z),
    part(torus(0.045, 0.012), 0xe8d3a8, L.post.x, 0.15, L.post.z, [Math.PI / 2, 0, 0]),
    // Flag pole.
    part(cyl(0.018, 0.024, L.pole.h, 8), PALETTE.woodDark, L.pole.x, L.pole.h / 2, L.pole.z),
    part(blob(0.03), PALETTE.gold, L.pole.x, L.pole.h + 0.01, L.pole.z)
  );
  if (role > 0) {
    const alight = role === 2;
    const flag = new THREE.Shape();
    flag.moveTo(0, 0);
    if (alight) {
      flag.lineTo(L.flag.w, -L.flag.h * 0.2);
      flag.lineTo(L.flag.w * 0.74, -L.flag.h / 2);
      flag.lineTo(L.flag.w, -L.flag.h * 0.8);
    } else flag.lineTo(L.flag.w, -L.flag.h / 2);
    flag.lineTo(0, -L.flag.h);
    flag.closePath();
    const cloth = part(new THREE.ShapeGeometry(flag), flagCloth(alight ? L.cloth.alight : L.cloth.board), 0, 0, 0);
    const hoist = new THREE.Group();
    hoist.name = 'landingFlag';
    hoist.position.set(L.pole.x + 0.015, L.pole.h - 0.02, L.pole.z);
    hoist.rotation.y = -0.35;
    // Where a hoist starts: the foot of the pole, where a furled flag sits.
    hoist.userData.low = 0.28;
    hoist.add(cloth);
    parts.push(hoist);
  } else {
    // Furled: a rolled cloth low on the pole.
    parts.push(part(cyl(0.03, 0.022, 0.16, 8), 0xc9b8a3, L.pole.x + 0.025, 0.2, L.pole.z));
  }
  return group(...parts);
}

const flagMats = new Map<number, THREE.MeshStandardMaterial>();
/** The cloth of a landing's flag, both sides. */
function flagCloth(color: number): THREE.MeshStandardMaterial {
  let m = flagMats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide });
    flagMats.set(color, m);
  }
  return m;
}

/**
 * Sheepfold: a little stone hut with a thatch roof, a door, a hay bale and a
 * trough. No pen of its own: the player builds the pen, so the flock starts
 * free (Mario, 2026-12-17). Once a fence stands beside it, the fold joins
 * that plot's rim, with a gap on each side the sheep can leave by.
 */
function fold(seed: number, links: number): THREE.Group {
  const rnd = random(seed * 13 + 3);
  const stone = painted('masonry', 0xf3ead9, 1.3);
  const parts: THREE.Object3D[] = [
    part(rbox(0.5, 0.36, 0.44, 0.09), stone, -0.12, 0.18, -0.16),
    part(rbox(0.6, 0.12, 0.54, 0.08), thatchMaterial(), -0.12, 0.42, -0.16, [0, 0, 0.02]),
    part(blob(0.17), thatchMaterial(), -0.12, 0.5, -0.16),
    part(rbox(0.16, 0.24, 0.04, 0.03), PALETTE.woodDark, -0.12, 0.12, 0.07),
    part(rbox(0.18, 0.11, 0.12, 0.04), 0xe8d9a0, 0.27, 0.055, 0.14, [0, 0.3 + jitter(rnd, 0.1), 0]),
    part(rbox(0.1, 0.06, 0.24, 0.02), PALETTE.woodDark, 0.3, 0.03, -0.24),
  ];
  // Beside the player's fences the fold joins their plot: one rim round both.
  if (links) parts.push(...fenceRim(seed, links));
  return group(...parts);
}

/** Garden shape, in cells: two raised beds and a scarecrow between them. */
const GARDEN = {
  bed: { w: 0.62, d: 0.3, h: 0.08, x: -0.1, z: 0.2 },
  /** Bed soil: the earth surface's speckled clay, tinted dark and damp. */
  soil: { tint: 0x9a6f55, bump: 0.9 },
  leaf: [0x7fb24a, 0x5f9a3a] as const,
  heart: 0xc2dc86,
  carrot: 0xe8853a,
  scarecrow: { x: 0.38, z: 0 },
} as const;

/**
 * Barb's vegetable garden: two raised beds in plank frames, cabbages in one
 * and carrots in the other, and a little scarecrow, so it reads as a garden
 * from far away and sits on the meadow like the other pieces.
 */
function garden(seed: number): THREE.Group {
  const rnd = random(seed * 17 + 5);
  const G = GARDEN;
  const { w, d, h, x: bx } = G.bed;
  const parts: THREE.Object3D[] = [];
  for (const sz of [-1, 1]) {
    const z = sz * G.bed.z;
    parts.push(part(rbox(w - 0.04, h, d - 0.04, 0.03), painted('earth', G.soil.tint, G.soil.bump), bx, h / 2, z));
    for (const s of [-1, 1]) {
      parts.push(part(rbox(w, h + 0.02, 0.035, 0.01), PALETTE.wood, bx, (h + 0.02) / 2, z + (s * d) / 2));
      parts.push(part(rbox(0.035, h + 0.02, d, 0.01), PALETTE.woodDark, bx + (s * w) / 2, (h + 0.02) / 2, z));
    }
  }
  // Cabbages: a pale heart wrapped in curling outer leaves.
  for (const k of [-1, 0, 1]) {
    const cx = bx + k * 0.2 + jitter(rnd, 0.015);
    const cz = -G.bed.z + jitter(rnd, 0.015);
    const y = h + 0.03;
    parts.push(part(blob(0.05), G.heart, cx, y + 0.03, cz));
    for (let l = 0; l < 5; l++) {
      const a = (l / 5) * Math.PI * 2 + rnd();
      const leaf = part(blob(0.06), G.leaf[l % 2]!, cx + Math.cos(a) * 0.045, y + 0.01, cz + Math.sin(a) * 0.045, [0, -a, 0.5]);
      leaf.scale.set(0.5, 0.45, 0.85);
      parts.push(leaf);
    }
  }
  // Carrots: orange shoulders in the soil, feathery green tops.
  for (let k = 0; k < 4; k++) {
    const cx = bx - 0.24 + k * 0.16;
    const cz = G.bed.z + jitter(rnd, 0.03);
    parts.push(part(cyl(0.028, 0.02, 0.04, 8), G.carrot, cx, h + 0.015, cz));
    for (let t = 0; t < 3; t++) {
      const a = (t - 1) * 0.45 + jitter(rnd, 0.1);
      parts.push(part(cyl(0.008, 0.012, 0.1, 5), G.leaf[t % 2]!, cx + Math.sin(a) * 0.02, h + 0.08, cz, [jitter(rnd, 0.2), 0, a]));
    }
  }
  // Scarecrow: post, arms in a shirt, a straw face and a hat.
  const { x: sx, z: sz } = G.scarecrow;
  parts.push(
    part(cyl(0.018, 0.022, 0.5, 6), PALETTE.woodDark, sx, 0.25, sz),
    part(rbox(0.035, 0.03, 0.3, 0.01), PALETTE.woodDark, sx, 0.38, sz),
    part(rbox(0.09, 0.13, 0.14, 0.03), PALETTE.roof, sx, 0.35, sz),
    part(blob(0.055), 0xe8d9a0, sx, 0.49, sz),
    part(cyl(0.085, 0.085, 0.012, 12), PALETTE.roofAlt, sx, 0.535, sz),
    part(cyl(0.035, 0.045, 0.05, 10), PALETTE.roofAlt, sx, 0.565, sz)
  );
  return group(...parts);
}

/**
 * Sheep coats, by flock index: a cream sheep with a dark face, then a
 * black one with a white face. Legs stay dark on both.
 */
const SHEEP_COATS = [
  { wool: 0xf6efe2, face: 0x4a3b33 },
  { wool: 0x3b3436, face: 0xf3ebdd },
] as const;

/** A sheep: a fluffy body, a face of another shade, dark legs. +x is the front. */
export function buildSheep(seed = 0): THREE.Group {
  const rnd = random(seed * 7 + 11);
  const { wool, face } = SHEEP_COATS[seed % SHEEP_COATS.length]!;
  const dark = 0x4a3b33;
  const parts: THREE.Object3D[] = [];
  for (const [x, y, z, r] of [
    [0, 0.19, 0, 0.12],
    [-0.08, 0.2, 0.05, 0.09],
    [-0.08, 0.2, -0.05, 0.09],
    [0.07, 0.21, 0.04, 0.085],
    [0.07, 0.21, -0.04, 0.085],
    [-0.02, 0.27, 0, 0.09],
  ] as const)
    parts.push(part(blob(r + jitter(rnd, 0.008)), wool, x, y, z));
  parts.push(part(blob(0.06), face, 0.15, 0.23, 0));
  for (const sz of [-1, 1]) {
    parts.push(part(blob(0.025), face, 0.13, 0.27, sz * 0.06));
    for (const x of [-0.07, 0.07])
      parts.push(part(cyl(0.018, 0.018, 0.12, 6), dark, x, 0.06, sz * 0.05));
  }
  return bake(group(...parts));
}

// ---------------------------------------------------------------- greenery

/** Broad-crowned clay tree (or larger oak) with fluted trunk & curved roots. */
function tree(seed: number, big = false): THREE.Group {
  return buildTree(seed, big);
}

/** Fruit bush: plump shingled mound of clay leaves with glossy red berries. */
function bush(seed: number): THREE.Group {
  return buildBush(seed);
}

/** Boulder: plump warm dove-taupe dome with satellite stones & base buds. */
function boulder(seed: number): THREE.Group {
  return buildBoulder(seed);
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

/** Reeds: plump arching clay blades, warm stems and sculpted cream plumes. */
function reeds(seed: number, onWater: boolean): THREE.Group {
  return buildReeds(seed, onWater, waterRing);
}

let ringMat: THREE.MeshBasicMaterial | null = null;

/** Soft painted white-aqua waterline ripple ring around boats and reeds. */
function waterRing(rx: number, rz: number, y: number): THREE.Mesh {
  if (!ringMat) {
    const s = 128;
    const el = document.createElement('canvas');
    el.width = el.height = s;
    const ctx = el.getContext('2d')!;
    const cx = s / 2;
    const cy = s / 2;
    // Soft broken foam halo hugging the waterline, plus an outer ripple arc.
    ctx.lineCap = 'round';
    const arcs: readonly [number, number, number, number, number][] = [
      [0.34, 6.0, 0.15, 2.75, 0.72],
      [0.35, 5.5, 3.1, 5.95, 0.68],
      [0.44, 3.2, 0.6, 2.25, 0.42],
      [0.45, 3.0, 3.55, 5.2, 0.38],
      [0.43, 2.6, 5.55, 6.18, 0.34],
    ];
    for (const [rFrac, lw, a0, a1, alpha] of arcs) {
      ctx.strokeStyle = `rgba(244,252,255,${alpha})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(cx, cy, s * rFrac, a0, a1);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(el);
    tex.colorSpace = THREE.SRGBColorSpace;
    ringMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
  }
  const m = new THREE.Mesh(
    geo('water-ring', () => new THREE.PlaneGeometry(1, 1)),
    ringMat
  );
  m.name = 'water-ring';
  m.rotation.x = -Math.PI / 2;
  m.scale.set(rx, rz, 1);
  m.position.y = y;
  m.renderOrder = 2;
  return m;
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

/** The pier sits to one side so the boat docks beside it, never under it. */
const PIER_X = 0.3;
/** Post radius: slim, so the boat has room beside the pier. */
/** The pier starts past the deck edge instead of overlapping the deck. */
const PIER_Z = 0.05;
const PIER_POST = 0.0455;

function jetty(): THREE.Group {
  const parts: THREE.Object3D[] = [
    // Pier out over the water.
    // Joists under the boards.
    part(rbox(0.04, 0.04, 0.46, 0.012), PALETTE.woodDark, PIER_X, 0.03, 0.62 + PIER_Z),
    part(rbox(0.04, 0.04, 0.46, 0.012), PALETTE.woodDark, 0.106 + PIER_X, 0.03, 0.62 + PIER_Z),
  ];
  // Separate bevelled boards with open joints and rounded ends.
  for (let k = 1; k < 4; k++)
    parts.push(
      part(
        rbox(0.098, 0.07 + (k % 2) * 0.012, 0.47 - (k % 3) * 0.015, 0.03),
        painted('planks', k % 2 ? 0xffffff : 0xe8d6c4, 1.2),
        PIER_X - 0.159 + k * 0.106,
        0.07,
        0.62 + PIER_Z
      )
    );
  for (const x of [PIER_X - 0.1, PIER_X + 0.21]) {
    parts.push(part(cyl(PIER_POST, PIER_POST, 0.4, 12), PALETTE.wood, x, -0.04, 0.82 + PIER_Z));
    parts.push(part(blob(PIER_POST), 0xdcab7a, x, 0.16, 0.82 + PIER_Z));
    parts.push(part(cyl(PIER_POST, PIER_POST, 0.26, 12), PALETTE.wood, x, 0.11, 0.42 + PIER_Z));
    parts.push(part(blob(PIER_POST), 0xdcab7a, x, 0.24, 0.42 + PIER_Z));
  }
  // Lamp post.
  parts.push(part(cyl(0.018, 0.022, 0.5, 6), PALETTE.woodDark, -0.3, 0.27, 0.2));
  parts.push(part(rbox(0.08, 0.02, 0.02, 0.006), PALETTE.woodDark, -0.33, 0.5, 0.2));
  parts.push(part(blob(0.045), PALETTE.gold, -0.38, 0.45, 0.2));
  return group(...parts);
}

/**
 * Fixed water source (Spring): an organic sculpted-stone cairn along the back
 * edge of the spring pool, built purely from layered rocks (large stones at
 * the bottom sealing the full water width down to the riverbed, medium stones
 * in the middle, smaller crown stones on top) with moss tucked in the seams,
 * a glossy water trickle, splash foam, and a live ripple ring. Front and side
 * banks stay natural grass/water so the pool opens cleanly in any direction.
 *
 * `links` bitmask (world dirs: 0 +z south, 1 +x east, 2 -z north, 3 -x west):
 * - bits 0..3: closed sides (non-water, non-mill/landing)
 * - bits 4..7: outer board-edge sides
 * - bits 8..11: 1-hot side hosting the springhead cairn + trickle
 */
const SPRING_ROT = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;
let springTrickleMat: THREE.MeshStandardMaterial | null = null;
function trickleMaterial(): THREE.MeshStandardMaterial {
  if (!springTrickleMat) {
    springTrickleMat = new THREE.MeshStandardMaterial({
      color: PALETTE.waterShallow,
      roughness: 0.22,
      metalness: 0.02,
    });
  }
  return springTrickleMat;
}

const SPRING_STONE_COLS = [
  PALETTE.boulder,
  PALETTE.boulderLight,
  STONE_TINTS[0]!,
  STONE_TINTS[2]!,
  PALETTE.stoneDark,
] as const;

function spring(seed: number, links: number): THREE.Group {
  const edgeMask = (links >> 4) & 0xf;
  const headMask = (links >> 8) & 0xf;
  const root = new THREE.Group();
  const rnd = random(seed * 313 + 79);

  for (let d = 0; d < 4; d++) {
    const bit = 1 << d;
    if (!(headMask & bit)) continue;
    const isEdge = (edgeMask & bit) !== 0;
    const leftEdge = (edgeMask & (1 << ((d + 1) & 3))) !== 0;
    const rightEdge = (edgeMask & (1 << ((d + 3) & 3))) !== 0;

    const side = new THREE.Group();
    side.rotation.y = SPRING_ROT[d]!;

    // Stretch all the way across the water channel into both banks; pull in
    // slightly only on an end that meets a rounded island corner (CORNER=0.25).
    const xL = isEdge && rightEdge ? -0.34 : -0.45;
    const xR = isEdge && leftEdge ? 0.34 : 0.45;
    const span = xR - xL;
    const xMid = (xL + xR) / 2;
    const backZ = isEdge ? 0.445 : 0.415;

    const addStone = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      colIdx: number,
      rx = 0,
      ry = 0,
      rz = 0
    ) => {
      const col = SPRING_STONE_COLS[colIdx % SPRING_STONE_COLS.length]!;
      const s = part(blob(1), painted('plaster', col, 0.65), x, y, z, [
        rx + jitter(rnd, 0.14),
        ry + jitter(rnd, 0.35),
        rz + jitter(rnd, 0.14),
      ]);
      s.scale.set(sx, sy, sz);
      side.add(s);
    };

    // Tier 1 (bottom): large heavy stones spanning the full width of the water
    // and dipping below the riverbed rim so no water gap peeks out on any side.
    const baseCount = 5;
    for (let k = 0; k < baseCount; k++) {
      const t = k / (baseCount - 1);
      const bx = xL + t * span + (k === 0 || k === baseCount - 1 ? 0 : jitter(rnd, 0.018));
      const edgeTaper = 1 - Math.abs(t - 0.5) * 0.22;
      const sx = (0.165 + rnd() * 0.03) * (span / 0.9);
      const sy = isEdge ? (0.23 + rnd() * 0.03) * edgeTaper : 0.14 * edgeTaper;
      const sz = isEdge ? 0.155 + rnd() * 0.02 : 0.13 + rnd() * 0.02;
      const by = isEdge ? -0.145 + (1 - edgeTaper) * 0.03 : -0.075;
      addStone(bx, by, backZ + jitter(rnd, 0.014), sx, sy, sz, seed + k);
    }

    // Subtle dark backing stones tucked behind the base gaps on outer edges so
    // the clay slab rim stays completely sealed.
    if (isEdge) {
      for (let k = 0; k < 4; k++) {
        const t = (k + 0.5) / 4;
        const bx = xL + t * span;
        addStone(bx, -0.19, backZ + 0.035, 0.145, 0.17, 0.11, 4);
      }
    }

    // Tier 2 (middle): medium stones stepping inward to form a rounded cairn,
    // leaving a small natural gap at the centre for the water trickle.
    const midSpecs: [number, number, number, number, number, number, number][] = [
      [xL + span * 0.13, 0.03, backZ - 0.015, 0.135, 0.105, 0.125, 1],
      [xMid - 0.155, 0.075, backZ - 0.02, 0.145, 0.115, 0.13, 0],
      [xMid + 0.155, 0.068, backZ - 0.015, 0.14, 0.11, 0.125, 2],
      [xR - span * 0.13, 0.025, backZ - 0.01, 0.13, 0.1, 0.12, 3],
    ];
    for (const [mx, my, mz, sx, sy, sz, ci] of midSpecs) {
      addStone(mx, my, mz, sx, sy, sz, seed + ci);
    }

    // Tier 3 (crown): smaller stones crowning the centre of the cairn.
    const topSpecs: [number, number, number, number, number, number, number][] = [
      [xMid - 0.075, 0.16, backZ + 0.01, 0.105, 0.082, 0.098, 1],
      [xMid + 0.08, 0.15, backZ + 0.015, 0.098, 0.078, 0.092, 0],
      [xMid - 0.005, 0.21, backZ + 0.03, 0.088, 0.068, 0.082, 2],
    ];
    for (const [tx, ty, tz, sx, sy, sz, ci] of topSpecs) {
      addStone(tx, ty, tz, sx, sy, sz, seed + ci);
    }

    // Soft green moss tucked naturally into the seams between stones.
    const mossSpots: [number, number, number, number, number, number, number][] = [
      [xMid - 0.24, 0.095, backZ - 0.055, 0.058, 0.026, 0.052, PALETTE.leaf],
      [xMid + 0.23, 0.085, backZ - 0.05, 0.055, 0.025, 0.05, PALETTE.tuft],
      [xMid - 0.12, 0.17, backZ - 0.035, 0.05, 0.024, 0.045, PALETTE.leaf],
      [xMid + 0.095, 0.165, backZ - 0.025, 0.046, 0.022, 0.042, PALETTE.leafDark],
      [xMid - 0.01, 0.12, backZ - 0.065, 0.042, 0.02, 0.038, PALETTE.tuft],
    ];
    for (const [mx, my, mz, sx, sy, sz, col] of mossSpots) {
      const m = part(blob(1), col, mx, my, mz);
      m.scale.set(sx, sy, sz);
      side.add(m);
    }

    // Low fan-shaped trickle emerging right near the waterline (narrow at top,
    // wider where it fans out into the pool) so it never drops onto the boat.
    const trickleMat = trickleMaterial();
    const fan = part(
      cyl(0.013, 0.054, 0.088, 10),
      trickleMat,
      xMid,
      LEVEL.water + 0.028,
      backZ - 0.138,
      [0.45, 0, 0]
    );
    fan.scale.set(1, 1, 0.52);
    side.add(fan);

    // Sculpted white splash foam puffs hugging the wide foot of the stream.
    const splashZ = backZ - 0.162;
    const foamPuffs: [number, number, number, number][] = [
      [xMid, LEVEL.water + 0.007, splashZ, 0.034],
      [xMid - 0.04, LEVEL.water + 0.006, splashZ + 0.004, 0.025],
      [xMid + 0.04, LEVEL.water + 0.006, splashZ + 0.004, 0.024],
    ];
    for (const [fx, fy, fz, fr] of foamPuffs) {
      const puff = part(blob(fr), PALETTE.waterFoam, fx, fy, fz);
      puff.scale.y = 0.42;
      side.add(puff);
    }

    // Live animated splash ripple ring (renders in getWaterOverlays under static cache).
    const ring = waterRing(0.22, 0.22, LEVEL.water + 0.01);
    ring.position.set(xMid, LEVEL.water + 0.01, splashZ - 0.006);
    ring.userData.springRipple = true;
    side.add(ring);

    root.add(side);
  }

  return root;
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
  who === 'Mario' ? PALETTE.mario : PALETTE.barb;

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
    case 'millgate':
      return 'footing';
    case 'wall':
    case 'fence':
    case 'fold':
      return 'earth';
    case 'boulder':
    case 'lantern':
      return 'gravel';
    case 'bush':
    case 'reeds':
    case 'garden':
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

/** Open-bottom smooth domed pebble (24 tris vs 80; bottom half sits inside base). */
const pebbleGeo = () =>
  geo('pebble', () => {
    const dome = new THREE.SphereGeometry(1, 6, 3, 0, Math.PI * 2, 0, Math.PI * 0.62);
    dome.deleteAttribute('normal');
    dome.deleteAttribute('uv');
    const g = mergeVertices(dome);
    dome.dispose();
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
  const out = bake(group(...parts), false);
  out.name = 'base-pebbles';
  return out;
}

/** Larger domed pebbles over the gravel around a boulder. */
const GRAVEL_PEBBLES = { count: 32, clear: 0.34, r: [0.032, 0.052] as const, tints: [0xf3e6d0, 0xead8be, 0xdfc9ab, 0xf8eedb] };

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
  const out = bake(group(...parts), false);
  out.name = 'base-pebbles';
  return out;
}

/** A full-cell slab with a painted surface. Quarter turns vary the pattern. */
function cellBase(kind: BaseKind, seed: number): THREE.Mesh {
  const h = BASE.top - BASE.bottom;
  const m = new THREE.Mesh(
    geo(`base-slab-${BASE.size},${h},${BASE.bevel}`, () => {
      const raw = new RoundedBoxGeometry(BASE.size, h, BASE.size, 1, BASE.bevel);
      const welded = mergeVertices(raw, 1e-4);
      raw.dispose();
      return welded;
    }),
    baseMaterial(kind)
  );
  m.name = 'base';
  m.position.y = (BASE.top + BASE.bottom) / 2;
  m.rotation.y = ((seed * 7) % 4) * (Math.PI / 2);
  m.receiveShadow = true;
  return m;
}

let contactMat: THREE.MeshBasicMaterial | null = null;

/** Shared material for the single instanced contact shadow layer in Diorama. */
export function contactShadowMaterial(): THREE.MeshBasicMaterial {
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
      opacity: 0.34,
      depthWrite: false,
    });
  }
  return contactMat;
}

/** Footprint of the contact shadow per object, in cells (half sizes). */
export const CONTACT_SHADOW: Partial<Record<PropSpec['kind'], [number, number]>> = {
  house: [0.41, 0.37],
  home: [0.44, 0.4],
  bakery: [0.46, 0.42],
  mill: [0.37, 0.35],
  millA: [0.4, 0.38],
  tree: [0.34, 0.34],
  oak: [0.41, 0.41],
  bush: [0.36, 0.36],
  boulder: [0.42, 0.4],
  wall: [0.5, 0.2],
  millgate: [0.48, 0.48],
  fold: [0.36, 0.32],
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
  if (base && spec.kind !== 'jetty' && spec.kind !== 'landing')
    obj.position.y = BASE.top;
  const c = CONTACT_SHADOW[spec.kind];
  if (c && !spec.onWater) {
    holder.userData.contact = {
      rx: c[0],
      rz: c[1],
      y: obj.position.y + 0.004,
      turn: spec.turn,
    };
  }
  const mount = obj.getObjectByName('mount');
  if (mount)
    obj.add(foam(mount.position.x, LEVEL.water + FOAM.lift - obj.position.y, mount.position.z));
  obj.rotation.y += (spec.turn * Math.PI) / 2;
  const flue = chimneyFlueLocal(spec.kind);
  if (flue) {
    flue.applyAxisAngle(new THREE.Vector3(0, 1, 0), (spec.turn * Math.PI) / 2);
    flue.y += obj.position.y;
    holder.userData.chimney = flue;
  }
  holder.add(obj);
  return holder;
}

/** Local flue mouth position (pre-turn, pre-base) for props with a chimney. */
function chimneyFlueLocal(kind: PropSpec['kind']): THREE.Vector3 | null {
  if (kind === 'house' || kind === 'home') {
    const c = SHAPE.cottage;
    const s = kind === 'home' ? SHAPE.homeScale : 1;
    return new THREE.Vector3(-c.w * 0.2 * s, (c.h + c.rise + 0.25) * s, -c.d * 0.24 * s);
  }
  if (kind === 'bakery') {
    const b = SHAPE.bakery;
    return new THREE.Vector3(-b.w * 0.26, b.h + b.rise + 0.19, -b.d * 0.16);
  }
  return null;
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
    case 'millgate':
      return millgate(spec.links ?? 0, spec.turn);
    case 'landing':
      return landing(spec.seed, spec.links ?? 0);
    case 'fence':
      return fence(spec.seed, spec.links ?? 0);
    case 'lantern':
      return lantern();
    case 'fold':
      return fold(spec.seed, spec.links ?? 0);
    case 'garden':
      return garden(spec.seed);
    case 'spring':
      return spring(spec.seed, spec.links ?? 0);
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
  const baked = bake(group(...parts));
  baked.add(waterRing(ROWBOAT.length * 1.48, ROWBOAT.beam * 2.55, 0.01));
  return baked;
}

export { buildWalker };

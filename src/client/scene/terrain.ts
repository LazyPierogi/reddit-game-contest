// Clay ground: one heightfield whose channels are carved where the player laid
// water. Square logic, organic shapes: a box filter over the cell grid rounds
// both convex and concave corners, like the dual-grid look, without tile art.

import * as THREE from 'three';
import { LEVEL, PALETTE } from './look.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from './surfaces.ts';

const GROUND_SUBDIV = 20; // vertices per cell edge
const WATER_SUBDIV = 8;
const FILTER = 0.34; // half-width of the box filter, in cells
const CORNER = 0.25; // rounded island corners, in cells
/** Slab side profile: [depth below the rim as a share of the slab, inset]. */
const SKIRT_PROFILE: readonly [number, number][] = [
  [0, 0],
  [0.02, -0.032],
  [0.06, -0.052],
  [0.14, -0.046],
  [0.24, -0.01],
  [0.5, -0.016],
  [0.82, 0.008],
  [0.95, 0.03],
  [1, 0.07],
];
/**
 * Each meadow cell is a soft raised pillow: a rounded shoulder up to `pillow`
 * (kept under BASE.top, so no grass pokes through a base) and a pressed seam
 * between cells. Light and shadow catch every cell edge.
 */
const SEAM = { depth: 0.032, width: 0.04, shade: 0.08, pillow: 0.026, crown: 0.008, shoulder: 0.16, warp: 0.05 };
/** Colour inside a meadow cell: sunny top, deeper edges, large soft blotches. */
const MEADOW = { sun: 0.4, edge: 0.12, blotch: 0.6, blotchScale: 0.55, grain: 0.35 };
/** Sparse grass tufts on free meadow cells: share of cells, size range. */
const TUFT = { share: 0.32, size: [1.2, 1.6], blades: 6 } as const;
/** Cells per repeat of the meadow detail texture. */
const DETAIL_CELLS = 2;
/** Ripple glints on the water: cells per texture repeat, brightness, drift. */
const WATER_GLINT_CELLS = 0.8;
const WATER_GLINT_STRENGTH = 0.16;
const WATER_GLINT_DRIFT = 0.035;
/** How far the visible water edge wanders off the channel line. */
const WATER_EDGE_WARP = 0.12;
/** Ripple normal map: cells per repeat, steepness, drift per second. */
const WATER_RIPPLE = { cells: 1.6, slope: 0.18, drift: 0.02 };
/** Soft warm shadow on the backdrop, pushed away from the sun: size and
 *  offset in board widths, peak opacity. */
const FLOOR_SHADOW = { size: 1.8, offset: 0.4, alpha: 0.52, contactSpan: 1.25, contactAlpha: 0.75 };
/** Board perimeter length per repeat of the side texture. */
const SIDE_REPEAT = 1.3;

type Grid = {
  geo: THREE.BufferGeometry;
  xs: Float32Array;
  zs: Float32Array;
  side: number;
};

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise, 0..1: large soft blotches across the board. */
function blotch(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** One grass tuft: a few flat, tapered blades leaning out, dark at the foot. */
function tuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let k = 0; k < TUFT.blades; k++) {
    const h = 0.08 + hash(k, 3) * 0.05;
    const b = new THREE.ConeGeometry(0.055, h, 5, 2);
    b.translate(0, h / 2, 0);
    b.scale(1, 1, 0.5);
    b.rotateX(0.35 + hash(k, 7) * 0.35);
    b.rotateY((k / TUFT.blades) * Math.PI * 2 + hash(k, 11) * 0.6);
    blades.push(b.toNonIndexed());
  }
  const g = mergeGeometries(blades)!;
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const foot = new THREE.Color(PALETTE.tuftDark);
  const tip = new THREE.Color(PALETTE.tuft);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(foot).lerp(tip, Math.min(1, pos.getY(i) / 0.08));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Tileable ripple normals for the water: a few integer-frequency waves, so the
 * texture wraps with no seam. Gives glossy, broken highlights from the sun.
 */
function rippleNormals(): THREE.Texture {
  const N = 128;
  // Mostly long crests across x: elongated highlights along the flow.
  const waves: [number, number, number, number][] = [
    [1, 2, 0.0, 1],
    [-1, 3, 1.7, 0.8],
    [2, 5, 0.6, 0.45],
    [0, 7, 2.9, 0.3],
    [-3, 9, 4.1, 0.2],
  ];
  const height = (u: number, v: number) =>
    waves.reduce((h, [fx, fz, ph, amp]) => h + amp * Math.sin((fx * u + fz * v) * Math.PI * 2 + ph), 0);
  const data = new Uint8Array(N * N * 4);
  const e = 1 / N;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const v = j / N;
      const dx = (height(u + e, v) - height(u - e, v)) * WATER_RIPPLE.slope;
      const dz = (height(u, v + e) - height(u, v - e)) * WATER_RIPPLE.slope;
      const len = Math.hypot(dx, dz, 1);
      const o = (j * N + i) * 4;
      data[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round(((-dz / len) * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / WATER_RIPPLE.cells, 1 / WATER_RIPPLE.cells);
  tex.needsUpdate = true;
  return tex;
}

/** Box-filtered occupancy of a per-cell field at a world point. Edges clamp. */
function filtered(
  field: ArrayLike<number>,
  n: number,
  x: number,
  z: number
): number {
  const half = n / 2;
  let sum = 0;
  const c0 = Math.floor(x - FILTER + half);
  const c1 = Math.floor(x + FILTER + half);
  const r0 = Math.floor(z - FILTER + half);
  const r1 = Math.floor(z + FILTER + half);
  for (let r = r0; r <= r1; r++) {
    const zLo = Math.max(r - half, z - FILTER);
    const zHi = Math.min(r + 1 - half, z + FILTER);
    if (zHi <= zLo) continue;
    const rr = Math.min(n - 1, Math.max(0, r));
    for (let c = c0; c <= c1; c++) {
      const xLo = Math.max(c - half, x - FILTER);
      const xHi = Math.min(c + 1 - half, x + FILTER);
      if (xHi <= xLo) continue;
      const cc = Math.min(n - 1, Math.max(0, c));
      sum += (field[rr * n + cc] ?? 0) * (xHi - xLo) * (zHi - zLo);
    }
  }
  return sum / (4 * FILTER * FILTER);
}

export function roundCorner(x: number, z: number, half: number): [number, number] {
  const inner = half - CORNER;
  const qx = Math.min(inner, Math.max(-inner, x));
  const qz = Math.min(inner, Math.max(-inner, z));
  const dx = x - qx;
  const dz = z - qz;
  const d = Math.hypot(dx, dz);
  if (d <= CORNER || d === 0) return [x, z];
  return [qx + (dx / d) * CORNER, qz + (dz / d) * CORNER];
}

/** Pull grid samples toward the cell borders so the seam groove and the
 *  rounded shoulder get several vertices. Cell lines stay where they are. */
const EDGE_DENSITY = 0.6;
function cellWarp(t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  return i + f - (EDGE_DENSITY * Math.sin(f * Math.PI * 2)) / (Math.PI * 2);
}

function makeGrid(n: number, subdiv: number, alpha: boolean, edgeDense = false): Grid {
  const side = n * subdiv + 1;
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * (alpha ? 4 : 3));
  const xs = new Float32Array(count);
  const zs = new Float32Array(count);
  const half = n / 2;
  for (let iz = 0; iz < side; iz++) {
    for (let ix = 0; ix < side; ix++) {
      const i = iz * side + ix;
      const gx = edgeDense ? cellWarp(ix / subdiv) : ix / subdiv;
      const gz = edgeDense ? cellWarp(iz / subdiv) : iz / subdiv;
      const [x, z] = roundCorner(-half + gx, -half + gz, half);
      xs[i] = x;
      zs[i] = z;
      positions[i * 3] = x;
      positions[i * 3 + 2] = z;
    }
  }
  const index: number[] = [];
  for (let iz = 0; iz < side - 1; iz++) {
    for (let ix = 0; ix < side - 1; ix++) {
      const a = iz * side + ix;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    uvs[i * 2] = xs[i]! / DETAIL_CELLS;
    uvs[i * 2 + 1] = zs[i]! / DETAIL_CELLS;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, alpha ? 4 : 3));
  geo.setIndex(index);
  return { geo, xs, zs, side };
}

/** Perimeter vertex indices of a grid, in order around the island. */
function perimeter(side: number): number[] {
  const out: number[] = [];
  for (let ix = 0; ix < side - 1; ix++) out.push(ix);
  for (let iz = 0; iz < side - 1; iz++) out.push(iz * side + side - 1);
  for (let ix = side - 1; ix > 0; ix--) out.push((side - 1) * side + ix);
  for (let iz = side - 1; iz > 0; iz--) out.push(iz * side);
  return out;
}

export class Terrain {
  readonly group = new THREE.Group();
  private readonly n: number;
  private readonly ground: Grid;
  private readonly water: Grid;
  private readonly skirt: THREE.BufferGeometry;
  private readonly rim: number[];
  private readonly channel: Float32Array;
  private readonly flow: Float32Array;
  private time = 0;
  private readonly glints: THREE.Texture;
  private readonly ripples: THREE.Texture;
  private readonly tufts: THREE.InstancedMesh;
  private readonly shadow: THREE.Mesh;

  constructor(n: number) {
    this.n = n;
    this.channel = new Float32Array(n * n);
    this.flow = new Float32Array(n * n);
    this.ground = makeGrid(n, GROUND_SUBDIV, false, true);
    this.water = makeGrid(n, WATER_SUBDIV, true);
    // Water maps are sized per cell: one UV unit per cell, not the meadow's
    // DETAIL_CELLS, so glint and ripple repeats keep their intended length.
    const wuv = this.water.geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < wuv.count; i++) wuv.setXY(i, this.water.xs[i]!, this.water.zs[i]!);
    this.rim = perimeter(this.ground.side);

    const meadow = surface('meadow');
    const clay = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: meadow.map,
      bumpMap: meadow.bump,
      bumpScale: 0.9,
      roughness: 0.95,
      metalness: 0,
    });
    const groundMesh = new THREE.Mesh(this.ground.geo, clay);
    groundMesh.receiveShadow = true;

    this.glints = surface('ripples').map.clone();
    this.glints.repeat.set(1 / WATER_GLINT_CELLS, 1 / WATER_GLINT_CELLS);
    this.glints.needsUpdate = true;
    this.ripples = rippleNormals();
    const up = new Float32Array(this.water.xs.length * 3);
    for (let i = 0; i < this.water.xs.length; i++) up[i * 3 + 1] = 1;
    this.water.geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    // Clear coat: a second, sharper sheen over the ripples, like wet glaze.
    const waterMat = new THREE.MeshPhysicalMaterial({
      clearcoat: 0.8,
      clearcoatRoughness: 0.1,
      clearcoatNormalMap: this.ripples,
      clearcoatNormalScale: new THREE.Vector2(1.6, 1.6),
      vertexColors: true,
      normalMap: this.ripples,
      roughness: 0.24,
      metalness: 0,
      alphaTest: 0.5,
      emissive: 0xffffff,
      emissiveIntensity: WATER_GLINT_STRENGTH,
      emissiveMap: this.glints,
    });
    const waterMesh = new THREE.Mesh(this.water.geo, waterMat);
    waterMesh.receiveShadow = true;

    this.skirt = new THREE.BufferGeometry();
    const rows = SKIRT_PROFILE.length;
    const skirtCount = (this.rim.length + 1) * rows;
    this.skirt.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(skirtCount * 3), 3)
    );
    this.skirt.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(skirtCount * 2), 2)
    );
    const idx: number[] = [];
    // One extra column closes the loop with its own u, so the texture wraps.
    for (let k = 0; k < this.rim.length; k++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = k * rows + r;
        const b = (k + 1) * rows + r;
        idx.push(a, b, a + 1, b, b + 1, a + 1); // outward-facing
      }
    }
    this.skirt.setIndex(idx);
    const sideTex = surface('side');
    const sideMat = new THREE.MeshStandardMaterial({
      map: sideTex.map,
      bumpMap: sideTex.bump,
      bumpScale: 0.7,
      roughness: 0.95,
      metalness: 0,
    });
    const skirtMesh = new THREE.Mesh(this.skirt, sideMat);
    skirtMesh.receiveShadow = true;
    skirtMesh.castShadow = true;

    this.tufts = new THREE.InstancedMesh(
      tuftGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }),
      n * n
    );
    this.tufts.count = 0;
    this.tufts.receiveShadow = true;

    this.shadow = this.contactShadow();
    this.group.add(groundMesh, waterMesh, skirtMesh, this.tufts, this.shadow, this.footprint());
    this.rebuildGround();
    this.rebuildWater();
  }

  /** Cells the player dug as channels (base water), flowing or not. */
  setChannels(isChannel: (i: number) => boolean): void {
    let changed = false;
    for (let i = 0; i < this.channel.length; i++) {
      const v = isChannel(i) ? 1 : 0;
      if (this.channel[i] !== v) {
        this.channel[i] = v;
        changed = true;
      }
    }
    if (changed) this.rebuildGround();
  }

  /** A few grass tufts, only on cells where nothing stands (`free`). */
  setTufts(free: (i: number) => boolean): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    let count = 0;
    for (let i = 0; i < this.n * this.n; i++) {
      const c = i % this.n;
      const r = Math.floor(i / this.n);
      if (!free(i) || hash(c * 1.7 + 3, r * 2.3 + 1) >= TUFT.share) continue;
      // Off centre, on the flat top of the pillow.
      at.set(
        c - this.n / 2 + 0.5 + (hash(c, r + 5) - 0.5) * 0.44,
        LEVEL.land + SEAM.pillow - 0.004,
        r - this.n / 2 + 0.5 + (hash(c + 9, r) - 0.5) * 0.44
      );
      q.setFromAxisAngle(up, hash(c + 2, r + 7) * Math.PI * 2);
      size.setScalar(TUFT.size[0] + hash(c + 4, r + 1) * (TUFT.size[1] - TUFT.size[0]));
      this.tufts.setMatrixAt(count++, m.compose(at, q, size));
    }
    this.tufts.count = count;
    this.tufts.instanceMatrix.needsUpdate = true;
    this.tufts.computeBoundingSphere();
  }

  /** Lays the soft floor shadow away from the sun (a world-space position). */
  aimShadow(sun: THREE.Vector3): void {
    const len = Math.hypot(sun.x, sun.z) || 1;
    const k = this.n * FLOOR_SHADOW.offset;
    this.shadow.position.x = (-sun.x / len) * k;
    this.shadow.position.z = (-sun.z / len) * k;
  }

  /** Displayed water level per cell, 0..1 (animated by the caller). */
  setFlow(levels: ArrayLike<number>): void {
    for (let i = 0; i < this.flow.length; i++) this.flow[i] = levels[i] ?? 0;
    this.rebuildWater();
  }

  /** Gentle ripples. Cheap: only moves the water grid. */
  tick(dt: number): void {
    this.time += dt;
    this.glints.offset.set(
      this.time * WATER_GLINT_DRIFT,
      Math.sin(this.time * 0.4) * 0.02
    );
    this.ripples.offset.set(this.time * WATER_RIPPLE.drift, -this.time * WATER_RIPPLE.drift * 0.6);
    const pos = this.water.geo.getAttribute(
      'position'
    ) as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const { xs, zs } = this.water;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!;
      const z = zs[i]!;
      arr[i * 3 + 1] =
        LEVEL.water +
        0.012 * Math.sin(this.time * 1.9 + x * 3.1 + z * 1.7) +
        0.006 * Math.sin(this.time * 3.3 - z * 4.3);
    }
    pos.needsUpdate = true;
  }

  private rebuildGround(): void {
    const { geo, xs, zs } = this.ground;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const cArr = col.array as Float32Array;
    const meadow = new THREE.Color(PALETTE.meadow);
    const meadowDeep = new THREE.Color(PALETTE.meadowDeep);
    const sun = new THREE.Color(PALETTE.meadowSun);
    const meadowEdge = new THREE.Color(PALETTE.meadowEdge);
    const warm = new THREE.Color(PALETTE.meadowWarm);
    const cool = new THREE.Color(PALETTE.meadowCool);
    const earth = new THREE.Color(PALETTE.earth);
    const bed = new THREE.Color(PALETTE.bed);
    const tmp = new THREE.Color();
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!;
      const z = zs[i]!;
      const w = filtered(this.channel, this.n, x, z);
      const dig = smoothstep(0.3, 0.72, w);
      // Pressed seam: 1 on a cell border, 0 inside the cell.
      // The groove wanders a little off the true cell line, as if pressed by hand.
      const wx = x + this.n / 2 + SEAM.warp * (blotch(z * 2.3 + 11, x * 0.9) - 0.5) * 2;
      const wz = z + this.n / 2 + SEAM.warp * (blotch(x * 2.3 + 5, z * 0.9) - 0.5) * 2;
      const fx = wx - Math.floor(wx);
      const fz = wz - Math.floor(wz);
      const edge = Math.min(fx, 1 - fx, fz, 1 - fz);
      // Hand-pressed: the seam width wanders a little along each edge.
      const sw = SEAM.width * (0.75 + 0.5 * blotch(x * 3.1 + 7, z * 3.1 + 3));
      const seam = (1 - smoothstep(0, sw, edge)) * (1 - dig);
      // Rounded shoulder: steep at the cell edge, flat on top.
      // The shoulder is wider in some places, narrower in others.
      const sh = SEAM.shoulder * (0.6 + 0.8 * blotch(x * 2.2 + 13, z * 2.2 + 17));
      const t = Math.min(1, edge / sh);
      const pillow = Math.sqrt(1 - (1 - t) * (1 - t));
      p[i * 3 + 1] =
        LEVEL.land +
        (LEVEL.bed - LEVEL.land) * dig -
        SEAM.depth * seam +
        (SEAM.pillow * pillow + SEAM.crown * Math.sin(fx * Math.PI) * Math.sin(fz * Math.PI)) * (1 - dig);
      const grain = hash(Math.floor(x + this.n / 2), Math.floor(z + this.n / 2));
      if (w < 0.18) {
        const b = blotch(x * MEADOW.blotchScale, z * MEADOW.blotchScale);
        tmp.copy(warm).lerp(cool, b);
        tmp.lerp(meadow, 1 - MEADOW.blotch);
        // Each pad a touch olive or honey, seeded per cell.
        tmp.lerp(grain < 0.5 ? meadowDeep : warm, Math.abs(grain - 0.5) * 2 * MEADOW.grain);
        tmp.lerp(sun, MEADOW.sun * smoothstep(0.04, 0.14, edge));
        tmp.lerp(meadowEdge, MEADOW.edge * (1 - smoothstep(0.02, 0.2, edge)));
      } else if (w < 0.55) tmp.copy(meadow).lerp(earth, smoothstep(0.18, 0.4, w));
      else tmp.copy(earth).lerp(bed, smoothstep(0.55, 0.85, w));
      tmp.multiplyScalar(1 - SEAM.shade * seam);
      cArr[i * 3] = tmp.r;
      cArr[i * 3 + 1] = tmp.g;
      cArr[i * 3 + 2] = tmp.b;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    this.rebuildSkirt();
  }

  private rebuildSkirt(): void {
    const top = this.ground.geo.getAttribute('position').array as Float32Array;
    const pos = this.skirt.getAttribute('position') as THREE.BufferAttribute;
    const uv = this.skirt.getAttribute('uv') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const t = uv.array as Float32Array;
    const rows = SKIRT_PROFILE.length;
    let perimeterLen = 0;
    for (let k = 1; k <= this.rim.length; k++) {
      const a = this.rim[k - 1]!;
      const b = this.rim[k % this.rim.length]!;
      perimeterLen += Math.hypot(top[b * 3]! - top[a * 3]!, top[b * 3 + 2]! - top[a * 3 + 2]!);
    }
    const repeats = Math.max(1, Math.round(perimeterLen / SIDE_REPEAT));
    let u = 0;
    for (let k = 0; k <= this.rim.length; k++) {
      const v = this.rim[k % this.rim.length]!;
      const x = top[v * 3]!;
      const y = top[v * 3 + 1]!;
      const z = top[v * 3 + 2]!;
      if (k > 0) {
        const pv = this.rim[k - 1]!;
        u += Math.hypot(x - top[pv * 3]!, z - top[pv * 3 + 2]!);
      }
      const len = Math.hypot(x, z) || 1;
      // The rolled lip swells and shrinks slowly around the board.
      const swell = 0.6 + 0.8 * blotch(u * 0.9 + 3, 1.7);
      SKIRT_PROFILE.forEach(([depth, inset0], r) => {
        const inset = depth < 0.2 ? inset0 * swell : inset0;
        const o = (k * rows + r) * 3;
        const yy = y + (LEVEL.slabBottom - y) * depth;
        p[o] = x - (x / len) * inset;
        p[o + 1] = yy;
        p[o + 2] = z - (z / len) * inset;
        const uo = (k * rows + r) * 2;
        t[uo] = (u / perimeterLen) * repeats;
        t[uo + 1] = 1 - (LEVEL.land - yy) / (LEVEL.land - LEVEL.slabBottom);
      });
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    this.skirt.computeVertexNormals();
    this.skirt.computeBoundingSphere();
  }

  private rebuildWater(): void {
    const { geo, xs, zs } = this.water;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const c = col.array as Float32Array;
    const base = new THREE.Color(PALETTE.water);
    const deep = new THREE.Color(PALETTE.waterDeep);
    const shallow = new THREE.Color(PALETTE.waterShallow);
    const rim = new THREE.Color(PALETTE.highlight);
    const tmp = new THREE.Color();
    for (let i = 0; i < xs.length; i++) {
      const w = filtered(this.flow, this.n, xs[i]!, zs[i]!);
      // Deep down the middle, a narrow shallow margin, and a thin bright
      // meniscus right at the bank (the mesh is cut at w = 0.5).
      const wobble = 0.14 * (blotch(xs[i]! * 2.7, zs[i]! * 2.7) - 0.5);
      // Darker pools drift down the channel.
      const pool = smoothstep(0.45, 0.8, blotch(xs[i]! * 1.3 + 9, zs[i]! * 1.3 + 4));
      tmp.copy(base).lerp(deep, Math.max(smoothstep(0.9, 1, w), 0.75 * pool * smoothstep(0.6, 0.85, w)));
      // The pale margin is broken into short stretches, not one stripe.
      const broken = 0.4 + 0.6 * smoothstep(0.35, 0.7, blotch(xs[i]! * 5.3 + 2, zs[i]! * 5.3 + 8));
      tmp.lerp(shallow, broken * (1 - smoothstep(0.52, 0.6, w + wobble)));
      // The meniscus comes and goes along the bank.
      const glint = smoothstep(0.35, 0.65, blotch(xs[i]! * 4.1 + 3, zs[i]! * 4.1));
      tmp.lerp(rim, 0.3 * glint * (1 - smoothstep(0.5, 0.55, w + wobble)));
      // Irregular wet edge: the cut line (alpha 0.5) wanders a little.
      const edge = w + WATER_EDGE_WARP * (blotch(xs[i]! * 3.3 + 1, zs[i]! * 3.3 + 7) - 0.5) * (1 - smoothstep(0.5, 0.7, w));
      c.set([tmp.r, tmp.g, tmp.b, edge], i * 4);
    }
    col.needsUpdate = true;
  }

  /** Tight dark contact edge right under the slab, square like the board. */
  private footprint(): THREE.Mesh {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const span = this.n * FLOOR_SHADOW.contactSpan;
    if (ctx) {
      const inner = (size * this.n) / span;
      const o = (size - inner) / 2;
      // Draw the square far off canvas: only its blurred shadow lands here.
      ctx.shadowColor = `rgba(110,55,40,${FLOOR_SHADOW.contactAlpha})`;
      ctx.shadowBlur = size * 0.03;
      ctx.shadowOffsetX = size * 4;
      ctx.fillStyle = '#000';
      ctx.fillRect(o - size * 4, o, inner, inner);
    }
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(span, span),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = LEVEL.slabBottom - 0.015;
    return mesh;
  }

  private contactShadow(): THREE.Mesh {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // The board's square silhouette, blurred wide: drawn off canvas so
      // only its shadow lands on the texture.
      const inner = size / FLOOR_SHADOW.size;
      const o = (size - inner) / 2;
      ctx.shadowColor = `rgba(145,101,88,${FLOOR_SHADOW.alpha})`;
      ctx.shadowBlur = size * 0.11;
      ctx.shadowOffsetX = size * 4;
      ctx.fillStyle = '#000';
      ctx.fillRect(o - size * 4, o, inner, inner);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.n * FLOOR_SHADOW.size, this.n * FLOOR_SHADOW.size),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = LEVEL.slabBottom - 0.02;
    return mesh;
  }
}

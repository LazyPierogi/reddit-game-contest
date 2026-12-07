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
const CORNER = 0.42; // rounded island corners, in cells
/** Slab side profile: [depth below the rim as a share of the slab, inset]. */
const SKIRT_PROFILE: readonly [number, number][] = [
  [0, 0],
  [0.12, 0.004],
  [0.88, 0.012],
  [0.96, 0.03],
  [1, 0.07],
];
/**
 * Each meadow cell is a soft raised pillow: a rounded shoulder up to `pillow`
 * (kept under BASE.top, so no grass pokes through a base) and a pressed seam
 * between cells. Light and shadow catch every cell edge.
 */
const SEAM = { depth: 0.065, width: 0.09, shade: 0.3, pillow: 0.026, shoulder: 0.24 };
/** Colour inside a meadow cell: sunny top, deeper edges, large soft blotches. */
const MEADOW = { sun: 0.55, edge: 0.6, blotch: 0.45, blotchScale: 0.55, grain: 0.25 };
/** Sparse grass tufts on free meadow cells: share of cells, size range. */
const TUFT = { share: 0.32, size: [1.2, 1.6], blades: 6 } as const;
/** Cells per repeat of the meadow detail texture. */
const DETAIL_CELLS = 2;
/** Ripple glints on the water: cells per texture repeat, brightness, drift. */
const WATER_GLINT_CELLS = 0.8;
const WATER_GLINT_STRENGTH = 0.35;
const WATER_GLINT_DRIFT = 0.035;
/** Board perimeter length per repeat of the side texture. */
const SIDE_REPEAT = 3;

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
    const b = new THREE.ConeGeometry(0.03, h, 4, 2);
    b.translate(0, h / 2, 0);
    b.scale(1, 1, 0.4);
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

function roundCorner(x: number, z: number, half: number): [number, number] {
  const inner = half - CORNER;
  const qx = Math.min(inner, Math.max(-inner, x));
  const qz = Math.min(inner, Math.max(-inner, z));
  const dx = x - qx;
  const dz = z - qz;
  const d = Math.hypot(dx, dz);
  if (d <= CORNER || d === 0) return [x, z];
  return [qx + (dx / d) * CORNER, qz + (dz / d) * CORNER];
}

function makeGrid(n: number, subdiv: number, alpha: boolean): Grid {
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
      const [x, z] = roundCorner(
        -half + ix / subdiv,
        -half + iz / subdiv,
        half
      );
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
  private readonly tufts: THREE.InstancedMesh;

  constructor(n: number) {
    this.n = n;
    this.channel = new Float32Array(n * n);
    this.flow = new Float32Array(n * n);
    this.ground = makeGrid(n, GROUND_SUBDIV, false);
    this.water = makeGrid(n, WATER_SUBDIV, true);
    this.rim = perimeter(this.ground.side);

    const meadow = surface('meadow');
    const clay = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: meadow.map,
      bumpMap: meadow.bump,
      bumpScale: 1.2,
      roughness: 0.95,
      metalness: 0,
    });
    const groundMesh = new THREE.Mesh(this.ground.geo, clay);
    groundMesh.receiveShadow = true;

    this.glints = surface('ripples').map.clone();
    this.glints.repeat.set(1 / WATER_GLINT_CELLS, 1 / WATER_GLINT_CELLS);
    this.glints.needsUpdate = true;
    const waterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.12,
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
      bumpScale: 1.4,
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

    this.group.add(groundMesh, waterMesh, skirtMesh, this.tufts, this.contactShadow());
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
      const fx = x + this.n / 2 - Math.floor(x + this.n / 2);
      const fz = z + this.n / 2 - Math.floor(z + this.n / 2);
      const edge = Math.min(fx, 1 - fx, fz, 1 - fz);
      const seam = (1 - smoothstep(0, SEAM.width, edge)) * (1 - dig);
      // Rounded shoulder: steep at the cell edge, flat on top.
      const t = Math.min(1, edge / SEAM.shoulder);
      const pillow = Math.sqrt(1 - (1 - t) * (1 - t));
      p[i * 3 + 1] =
        LEVEL.land +
        (LEVEL.bed - LEVEL.land) * dig -
        SEAM.depth * seam +
        SEAM.pillow * pillow * (1 - dig);
      const grain = hash(Math.floor(x + this.n / 2), Math.floor(z + this.n / 2));
      if (w < 0.18) {
        const b = blotch(x * MEADOW.blotchScale, z * MEADOW.blotchScale);
        tmp.copy(warm).lerp(cool, b);
        tmp.lerp(meadow, 1 - MEADOW.blotch);
        tmp.lerp(meadowDeep, grain * MEADOW.grain);
        tmp.lerp(sun, MEADOW.sun * smoothstep(0.12, 0.45, edge));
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
      SKIRT_PROFILE.forEach(([depth, inset], r) => {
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
    const shallow = new THREE.Color(PALETTE.waterShallow);
    const tmp = new THREE.Color();
    for (let i = 0; i < xs.length; i++) {
      const w = filtered(this.flow, this.n, xs[i]!, zs[i]!);
      // Lighter near the banks reads as shallow water.
      tmp.copy(base).lerp(shallow, 1 - smoothstep(0.5, 0.95, w));
      c.set([tmp.r, tmp.g, tmp.b, w], i * 4);
    }
    col.needsUpdate = true;
  }

  private contactShadow(): THREE.Mesh {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.18,
        size / 2,
        size / 2,
        size / 2
      );
      g.addColorStop(0, 'rgba(60,40,25,0.32)');
      g.addColorStop(1, 'rgba(60,40,25,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.n * 1.7, this.n * 1.7),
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

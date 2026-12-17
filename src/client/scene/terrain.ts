// Clay ground: one heightfield whose channels are carved where the player laid
// water. Square logic, organic shapes: a gently warped box filter over the cell
// grid rounds both convex and concave corners, like the dual-grid look.

import * as THREE from 'three';
import { LEVEL, PALETTE } from './look.ts';
import { buildTuftGeometry } from './flora.ts';
import { surface } from './surfaces.ts';
import { WaterSurface } from './water.ts';

const GROUND_SUBDIV = 14; // vertices per cell edge (edgeDense packs vertices into seams)
const FILTER = 0.34; // half-width of the box filter, in cells
const CORNER = 0.25; // rounded island corners, in cells
/** Subtle hand-sculpted meander on riverbanks (shared with water depth). */
const BANK_WARP = 0.068;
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
const TUFT = {
  share: 0.32,
  size: [1.05, 1.35],
  /** Slightly widen the shadow-only copy to survive shadow-map blur. Keep its
   * height true to the tuft so the shadow stays short and rooted in the grass. */
  casterGrow: { width: 1.25, height: 1 },
} as const;
/** Cells per repeat of the meadow detail texture. */
const DETAIL_CELLS = 2;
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

/** One grass tuft: 3 plump smooth clay buds fanned in a cute crown. */
const tuftGeometry = buildTuftGeometry;
/** Draws nothing on screen (no colour, no depth); the mesh exists only to cast a shadow. */
const TUFT_CASTER_MATERIAL = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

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

/** Gently warped channel occupancy so straight riverbanks meander softly. */
function sampleChannel(
  field: ArrayLike<number>,
  n: number,
  x: number,
  z: number
): number {
  const dx = (blotch(x * 1.45 + 3.7, z * 1.45 + 9.2) - 0.5) * 2 * BANK_WARP;
  const dz = (blotch(x * 1.45 + 14.1, z * 1.45 + 2.5) - 0.5) * 2 * BANK_WARP;
  return filtered(field, n, x + dx, z + dz);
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

function makeGrid(n: number, subdiv: number, edgeDense = false): Grid {
  const side = n * subdiv + 1;
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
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
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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
  private readonly water: WaterSurface;
  private readonly skirt: THREE.BufferGeometry;
  private readonly rim: number[];
  private readonly channel: Float32Array;
  private readonly tufts: THREE.InstancedMesh;
  private readonly tuftCasters: THREE.InstancedMesh;
  private readonly shadow: THREE.Mesh;
  private readonly contact: THREE.Mesh;

  constructor(n: number) {
    this.n = n;
    this.channel = new Float32Array(n * n);
    this.ground = makeGrid(n, GROUND_SUBDIV, true);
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

    this.water = new WaterSurface(
      n,
      this.rim.length,
      roundCorner,
      sampleChannel,
      (x, z) => this.evalHeight(x, z)
    );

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
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
        metalness: 0,
        emissive: 0x263208,
        emissiveIntensity: 0.08,
      }),
      n * n
    );
    this.tufts.count = 0;
    this.tufts.receiveShadow = true;

    // Invisible stand-in for the shadow pass: the enlarged copy casts the shadow.
    // (three tests layers against the main camera, so a shadow-only layer is not an option.)
    this.tuftCasters = new THREE.InstancedMesh(this.tufts.geometry, TUFT_CASTER_MATERIAL, n * n);
    this.tuftCasters.count = 0;
    this.tuftCasters.castShadow = true;
    this.tuftCasters.renderOrder = -1;

    this.shadow = this.contactShadow();
    this.contact = this.footprint();
    this.group.add(groundMesh, this.water.group, skirtMesh, this.tufts, this.tuftCasters, this.shadow, this.contact);
    this.rebuildGround();
  }

  /** Cells the player dug as channels (base water), flowing or not. Returns true if changed. */
  setChannels(isChannel: (i: number) => boolean): boolean {
    let changed = false;
    for (let i = 0; i < this.channel.length; i++) {
      const v = isChannel(i) ? 1 : 0;
      if (this.channel[i] !== v) {
        this.channel[i] = v;
        changed = true;
      }
    }
    if (changed) this.rebuildGround();
    return changed;
  }

  /** Riverbank carve factor at board point (x, z): 0 on dry land, 1 in riverbed. */
  bankDigAt(x: number, z: number): number {
    return smoothstep(0.32, 0.72, sampleChannel(this.channel, this.n, x, z));
  }

  /** A few grass tufts, only on cells where nothing stands (`free`). */
  setTufts(free: (i: number) => boolean): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    const grown = new THREE.Vector3();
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
      // Face the 3-bud fan gently toward the isometric camera with slight variety
      // so tufts always show their charming 3-petal silhouette (never edge-on).
      q.setFromAxisAngle(up, Math.PI * 0.25 + (hash(c + 2, r + 7) - 0.5) * 0.75);
      size.setScalar(TUFT.size[0] + hash(c + 4, r + 1) * (TUFT.size[1] - TUFT.size[0]));
      this.tufts.setMatrixAt(count, m.compose(at, q, size));
      grown.set(
        size.x * TUFT.casterGrow.width,
        size.y * TUFT.casterGrow.height,
        size.z * TUFT.casterGrow.width
      );
      this.tuftCasters.setMatrixAt(count++, m.compose(at, q, grown));
    }
    this.tufts.count = count;
    this.tufts.instanceMatrix.needsUpdate = true;
    this.tufts.computeBoundingSphere();
    this.tuftCasters.count = count;
    this.tuftCasters.instanceMatrix.needsUpdate = true;
    this.tuftCasters.computeBoundingSphere();
  }

  /** Aims the floor shadow and keeps the tiny grass shadows attached to their roots. */
  aimShadow(sun: THREE.DirectionalLight): void {
    const len = Math.hypot(sun.position.x, sun.position.z) || 1;
    const k = this.n * FLOOR_SHADOW.offset;
    this.shadow.position.x = (-sun.position.x / len) * k;
    this.shadow.position.z = (-sun.position.z / len) * k;

    // The shared depth bias is larger than a tuft. Move only its invisible
    // caster toward the light along the same ray to cancel that depth offset
    // without changing its ground projection or other props' shadow settings.
    const { bias, normalBias, camera } = sun.shadow;
    this.tuftCasters.position.copy(sun.position).sub(sun.target.position)
      .normalize().multiplyScalar(-bias * (camera.far - camera.near));
    this.tuftCasters.position.y += normalBias;
  }

  /** Sets river flow direction vectors from BFS distances from the spring. */
  setFlowDirections(dist: ReadonlyMap<number, number>): void {
    this.water.setFlowDirections(dist);
  }

  /** Displayed water level per cell, 0..1 (animated by the caller). */
  setFlow(levels: ArrayLike<number>): void {
    const top = this.ground.geo.getAttribute('position').array as Float32Array;
    this.water.setFlow(levels, top, this.rim);
  }

  /** Gentle animated river ripples and highlights. */
  tick(dt: number): void {
    this.water.tick(dt);
  }

  /** Fast heightfield elevation at (x, z) for water depth sampling (early-outs dry land). */
  private evalHeight(x: number, z: number): number {
    const w = sampleChannel(this.channel, this.n, x, z);
    if (w <= 0.32) return LEVEL.land;
    const dig = smoothstep(0.32, 0.72, w);
    const wx = x + this.n / 2 + SEAM.warp * (blotch(z * 2.3 + 11, x * 0.9) - 0.5) * 2;
    const wz = z + this.n / 2 + SEAM.warp * (blotch(x * 2.3 + 5, z * 0.9) - 0.5) * 2;
    const fx = wx - Math.floor(wx);
    const fz = wz - Math.floor(wz);
    const edge = Math.min(fx, 1 - fx, fz, 1 - fz);
    const sw = SEAM.width * (0.75 + 0.5 * blotch(x * 3.1 + 7, z * 3.1 + 3));
    const seam = (1 - smoothstep(0, sw, edge)) * (1 - dig);
    const sh = SEAM.shoulder * (0.6 + 0.8 * blotch(x * 2.2 + 13, z * 2.2 + 17));
    const t = Math.min(1, edge / sh);
    const pillow = Math.sqrt(1 - (1 - t) * (1 - t));
    return (
      LEVEL.land +
      (LEVEL.bed - LEVEL.land) * dig -
      SEAM.depth * seam +
      (SEAM.pillow * pillow + SEAM.crown * Math.sin(fx * Math.PI) * Math.sin(fz * Math.PI)) * (1 - dig)
    );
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
    const bank = new THREE.Color(PALETTE.meadowBank);
    const bankDeep = new THREE.Color(PALETTE.meadowBankDeep);
    const bed = new THREE.Color(PALETTE.bed);
    const tmp = new THREE.Color();
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!;
      const z = zs[i]!;
      const w = sampleChannel(this.channel, this.n, x, z);
      const dig = smoothstep(0.32, 0.72, w);
      const wx = x + this.n / 2 + SEAM.warp * (blotch(z * 2.3 + 11, x * 0.9) - 0.5) * 2;
      const wz = z + this.n / 2 + SEAM.warp * (blotch(x * 2.3 + 5, z * 0.9) - 0.5) * 2;
      const fx = wx - Math.floor(wx);
      const fz = wz - Math.floor(wz);
      const edge = Math.min(fx, 1 - fx, fz, 1 - fz);
      const sw = SEAM.width * (0.75 + 0.5 * blotch(x * 3.1 + 7, z * 3.1 + 3));
      const seam = (1 - smoothstep(0, sw, edge)) * (1 - dig);
      const sh = SEAM.shoulder * (0.6 + 0.8 * blotch(x * 2.2 + 13, z * 2.2 + 17));
      const t = Math.min(1, edge / sh);
      const pillow = Math.sqrt(1 - (1 - t) * (1 - t));
      p[i * 3 + 1] =
        LEVEL.land +
        (LEVEL.bed - LEVEL.land) * dig -
        SEAM.depth * seam +
        (SEAM.pillow * pillow + SEAM.crown * Math.sin(fx * Math.PI) * Math.sin(fz * Math.PI)) * (1 - dig);

      // Base meadow colour.
      const grain = hash(Math.floor(x + this.n / 2), Math.floor(z + this.n / 2));
      const b = blotch(x * MEADOW.blotchScale, z * MEADOW.blotchScale);
      tmp.copy(warm).lerp(cool, b);
      tmp.lerp(meadow, 1 - MEADOW.blotch);
      tmp.lerp(grain < 0.5 ? meadowDeep : warm, Math.abs(grain - 0.5) * 2 * MEADOW.grain);
      tmp.lerp(sun, MEADOW.sun * smoothstep(0.04, 0.14, edge) * (1 - dig));
      tmp.lerp(meadowEdge, MEADOW.edge * (1 - smoothstep(0.02, 0.2, edge)) * (1 - dig));

      // Lush mossy riverbank rolling into the water (no harsh orange mud collar).
      if (w > 0.26) {
        tmp.lerp(bank, smoothstep(0.26, 0.46, w) * 0.85);
      }
      if (w > 0.42) {
        tmp.lerp(bankDeep, smoothstep(0.42, 0.56, w) * 0.72);
      }
      if (w > 0.56) {
        tmp.lerp(bed, smoothstep(0.56, 0.84, w));
      }

      tmp.multiplyScalar(1 - SEAM.shade * seam);
      cArr[i * 3] = tmp.r;
      cArr[i * 3 + 1] = tmp.g;
      cArr[i * 3 + 2] = tmp.b;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    this.rebuildSkirt();
    this.water.rebuild(p, this.rim);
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
      // Where a river reaches the rim, keep the ochre clay band right below the
      // glossy water cross-section (skipping the thin green grass lip).
      const atWater = y < LEVEL.water - 0.02;
      SKIRT_PROFILE.forEach(([depth, inset0], r) => {
        const inset = depth < 0.2 ? inset0 * swell : inset0;
        const o = (k * rows + r) * 3;
        const yy = y + (LEVEL.slabBottom - y) * depth;
        p[o] = x - (x / len) * inset;
        p[o + 1] = yy;
        p[o + 2] = z - (z / len) * inset;
        const uo = (k * rows + r) * 2;
        t[uo] = (u / perimeterLen) * repeats;
        t[uo + 1] = atWater
          ? 0.97 - depth * 0.97
          : 1 - (LEVEL.land - yy) / (LEVEL.land - LEVEL.slabBottom);
      });
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    this.skirt.computeVertexNormals();
    this.skirt.computeBoundingSphere();
  }

  /** World-space shadow centre for tight stage scissor bounds. */
  get shadowPos(): THREE.Vector3 {
    return this.shadow.position;
  }

  /** Animated translucent river surface mesh (rendered as live overlay when board is static). */
  get waterSurfaceMesh(): THREE.Mesh {
    return this.water.surfaceMesh;
  }

  dispose(): void {
    this.ground.geo.dispose();
    this.skirt.dispose();
    this.water.dispose();
    this.tufts.geometry.dispose();
    (this.tufts.material as THREE.Material).dispose();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== this.tufts) {
        if (o.geometry !== this.ground.geo && o.geometry !== this.skirt) {
          o.geometry.dispose();
        }
        const m = o.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
        if (o === this.shadow || o.position.y < LEVEL.slabBottom) {
          m.map?.dispose();
          m.dispose();
        }
      }
    });
  }

  /** Switches floor shadow and water palette between day and night. */
  setNight(on: boolean): void {
    const cMat = this.contact.material as THREE.MeshBasicMaterial;
    const sMat = this.shadow.material as THREE.MeshBasicMaterial;
    if (on) {
      cMat.color.setRGB(0.015, 0.015, 0.055);
      cMat.opacity = 0.85;
      sMat.color.setRGB(0.02, 0.02, 0.075);
      sMat.opacity = 0.88;
    } else {
      cMat.color.setRGB(110 / 255, 55 / 255, 40 / 255);
      cMat.opacity = 1;
      sMat.color.setRGB(145 / 255, 101 / 255, 88 / 255);
      sMat.opacity = 1;
    }
    this.water.setNight(on);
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
      ctx.shadowColor = `rgba(255,255,255,${FLOOR_SHADOW.contactAlpha})`;
      ctx.shadowBlur = size * 0.03;
      ctx.shadowOffsetX = size * 4;
      ctx.fillStyle = '#fff';
      ctx.fillRect(o - size * 4, o, inner, inner);
    }
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(span, span),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(canvas),
        color: new THREE.Color().setRGB(110 / 255, 55 / 255, 40 / 255),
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
      const inner = size / FLOOR_SHADOW.size;
      const o = (size - inner) / 2;
      ctx.shadowColor = `rgba(255,255,255,${FLOOR_SHADOW.alpha})`;
      ctx.shadowBlur = size * 0.11;
      ctx.shadowOffsetX = size * 4;
      ctx.fillStyle = '#fff';
      ctx.fillRect(o - size * 4, o, inner, inner);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.n * FLOOR_SHADOW.size, this.n * FLOOR_SHADOW.size),
      new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color().setRGB(145 / 255, 101 / 255, 88 / 255),
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = LEVEL.slabBottom - 0.02;
    return mesh;
  }
}

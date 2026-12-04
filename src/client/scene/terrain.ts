// Clay ground: one heightfield whose channels are carved where the player laid
// water. Square logic, organic shapes: a box filter over the cell grid rounds
// both convex and concave corners, like the dual-grid look, without tile art.

import * as THREE from 'three';
import { LEVEL, PALETTE } from './look.ts';

const GROUND_SUBDIV = 14; // vertices per cell edge
const WATER_SUBDIV = 8;
const FILTER = 0.34; // half-width of the box filter, in cells
const CORNER = 0.42; // rounded island corners, in cells
const SKIRT_TAPER = 0.965;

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
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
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

  constructor(n: number) {
    this.n = n;
    this.channel = new Float32Array(n * n);
    this.flow = new Float32Array(n * n);
    this.ground = makeGrid(n, GROUND_SUBDIV, false);
    this.water = makeGrid(n, WATER_SUBDIV, true);
    this.rim = perimeter(this.ground.side);

    const clay = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      metalness: 0,
    });
    const groundMesh = new THREE.Mesh(this.ground.geo, clay);
    groundMesh.receiveShadow = true;
    groundMesh.castShadow = true;

    const waterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0,
      alphaTest: 0.5,
    });
    const waterMesh = new THREE.Mesh(this.water.geo, waterMat);
    waterMesh.receiveShadow = true;

    this.skirt = new THREE.BufferGeometry();
    const skirtCount = this.rim.length * 2;
    this.skirt.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(skirtCount * 3), 3)
    );
    this.skirt.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(skirtCount * 3), 3)
    );
    const idx: number[] = [];
    for (let k = 0; k < this.rim.length; k++) {
      const a = k * 2;
      const b = ((k + 1) % this.rim.length) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1); // outward-facing
    }
    this.skirt.setIndex(idx);
    const skirtMesh = new THREE.Mesh(this.skirt, clay);
    skirtMesh.castShadow = true;

    this.group.add(groundMesh, waterMesh, skirtMesh, this.contactShadow());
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

  /** Displayed water level per cell, 0..1 (animated by the caller). */
  setFlow(levels: ArrayLike<number>): void {
    for (let i = 0; i < this.flow.length; i++) this.flow[i] = levels[i] ?? 0;
    this.rebuildWater();
  }

  /** Gentle ripples. Cheap: only moves the water grid. */
  tick(dt: number): void {
    this.time += dt;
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
    const earth = new THREE.Color(PALETTE.earth);
    const bed = new THREE.Color(PALETTE.bed);
    const tmp = new THREE.Color();
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!;
      const z = zs[i]!;
      const w = filtered(this.channel, this.n, x, z);
      const dig = smoothstep(0.3, 0.72, w);
      p[i * 3 + 1] = LEVEL.land + (LEVEL.bed - LEVEL.land) * dig;
      const grain = hash(x, z);
      if (w < 0.18) tmp.copy(meadow).lerp(meadowDeep, grain * 0.55);
      else if (w < 0.55) tmp.copy(meadow).lerp(earth, smoothstep(0.18, 0.4, w));
      else tmp.copy(earth).lerp(bed, smoothstep(0.55, 0.85, w));
      tmp.offsetHSL(0, 0, (grain - 0.5) * 0.025);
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
    const col = this.skirt.getAttribute('color') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const c = col.array as Float32Array;
    const upper = new THREE.Color(PALETTE.earth);
    const lower = new THREE.Color(PALETTE.earthDark);
    this.rim.forEach((v, k) => {
      const x = top[v * 3]!;
      const y = top[v * 3 + 1]!;
      const z = top[v * 3 + 2]!;
      p.set(
        [x, y, z, x * SKIRT_TAPER, LEVEL.slabBottom, z * SKIRT_TAPER],
        k * 6
      );
      c.set([upper.r, upper.g, upper.b, lower.r, lower.g, lower.b], k * 6);
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.skirt.computeVertexNormals();
    this.skirt.computeBoundingSphere();
  }

  private rebuildWater(): void {
    const { geo, xs, zs } = this.water;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const c = col.array as Float32Array;
    const base = new THREE.Color(PALETTE.water);
    const tmp = new THREE.Color();
    for (let i = 0; i < xs.length; i++) {
      const w = filtered(this.flow, this.n, xs[i]!, zs[i]!);
      // Lighter near the banks reads as shallow water.
      tmp.copy(base).offsetHSL(0, 0, (1 - smoothstep(0.45, 0.9, w)) * 0.08);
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

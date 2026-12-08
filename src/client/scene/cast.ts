// Sculpted polymer-clay figurines for Mario (fisherman) and Barb (miller).
// Shared sculpting helpers, velvety-matte vertex-colored clay material, and
// single-draw-call geometry cache. Local +X is forward, +Y is up, feet at y = 0.

import * as THREE from 'three';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/addons/utils/BufferGeometryUtils.js';
import { ACTOR } from './look.ts';
import { buildBarbGeometry } from './cast-barb.ts';
import { buildMarioGeometry } from './cast-mario.ts';

type CharacterId = 'mario' | 'barb';

const cachedGeos = new Map<CharacterId, THREE.BufferGeometry>();
let castMat: THREE.MeshStandardMaterial | null = null;

/** Shared velvety-matte clay material; vertex colors carry all shading. */
function getCastMat(): THREE.MeshStandardMaterial {
  if (!castMat) {
    castMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0,
      emissive: 0x3b2514,
      emissiveIntensity: 0.068,
    });
  }
  return castMat;
}

export type PartXform = {
  pos?: readonly [number, number, number];
  rot?: readonly [number, number, number];
  scale?: readonly [number, number, number];
};

export type ShadeFn = (
  lx: number,
  ly: number,
  lz: number,
  out: THREE.Color
) => void;

/** Welds vertices for silky normals, bakes vertex colors, and transforms one part. */
export function finishPart(
  source: THREE.BufferGeometry,
  shade: ShadeFn,
  xform: PartXform = {}
): THREE.BufferGeometry {
  const clean = source.clone();
  for (const k of Object.keys(clean.attributes)) {
    if (k !== 'position') clean.deleteAttribute(k);
  }
  const g = mergeVertices(clean, 1e-4);
  clean.dispose();

  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    shade(pos.getX(i), pos.getY(i), pos.getZ(i), c);
    col.set([c.r, c.g, c.b], i * 3);
  }

  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(xform.pos ?? [0, 0, 0])),
    xform.rot
      ? new THREE.Quaternion().setFromEuler(
          new THREE.Euler(xform.rot[0], xform.rot[1], xform.rot[2])
        )
      : new THREE.Quaternion(),
    new THREE.Vector3(...(xform.scale ?? [1, 1, 1]))
  );
  g.applyMatrix4(m);
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export const unitSphere = (wSeg: number, hSeg: number) =>
  new THREE.SphereGeometry(1, wSeg, hSeg);

/** Closed outward-facing revolution surface around +Y with X/Z shaping. */
export function sculptedBody(
  rings: number,
  radial: number,
  yMin: number,
  yMax: number,
  profile: (t: number, theta: number) => { rx: number; rz: number }
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const row = radial + 1;
  for (let iy = 0; iy <= rings; iy++) {
    const t = iy / rings;
    const y = yMin + (yMax - yMin) * t;
    for (let ir = 0; ir <= radial; ir++) {
      const theta = (ir / radial) * Math.PI * 2;
      const { rx, rz } = profile(t, theta);
      pos.push(Math.cos(theta) * rx, y, Math.sin(theta) * rz);
    }
  }
  for (let iy = 0; iy < rings; iy++) {
    for (let ir = 0; ir < radial; ir++) {
      const a = iy * row + ir;
      const b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const bot = pos.length / 3;
  pos.push(0, yMin, 0);
  for (let ir = 0; ir < radial; ir++) idx.push(bot, ir, ir + 1);
  const top = pos.length / 3;
  const topStart = rings * row;
  pos.push(0, yMax, 0);
  for (let ir = 0; ir < radial; ir++) {
    idx.push(top, topStart + ir + 1, topStart + ir);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function vShade(
  botHex: number,
  topHex: number,
  y0: number,
  y1: number
): ShadeFn {
  const bot = new THREE.Color(botHex);
  const top = new THREE.Color(topHex);
  return (_x, y, _z, out) => {
    out.copy(bot).lerp(top, THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1));
  };
}

/** Smooth warm peach-bisque faceless sculpted clay head. */
export function makeHead(
  yCenter: number,
  rx: number,
  ry: number,
  rz: number
): THREE.BufferGeometry {
  const base = unitSphere(14, 10);
  const chin = new THREE.Color(0xe0b286);
  const mid = new THREE.Color(0xf6cca2);
  const brow = new THREE.Color(0xfcd9b4);
  const part = finishPart(
    base,
    (x, y, _z, out) => {
      const t = THREE.MathUtils.clamp((y + 1) * 0.5, 0, 1);
      if (t < 0.42) out.copy(chin).lerp(mid, t / 0.42);
      else out.copy(mid).lerp(brow, (t - 0.42) / 0.58);
      if (x > 0) out.multiplyScalar(1 + 0.025 * x);
    },
    { pos: [0, yCenter, 0], scale: [rx, ry, rz] }
  );
  base.dispose();
  return part;
}

export function bakeCast(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to bake cast geometry');
  merged.computeBoundingSphere();
  return merged;
}

function getCharacterGeometry(id: CharacterId): THREE.BufferGeometry {
  let g = cachedGeos.get(id);
  if (!g) {
    g = id === 'mario' ? buildMarioGeometry() : buildBarbGeometry();
    cachedGeos.set(id, g);
  }
  return g;
}

/**
 * Builds a single-draw-call sculpted clay figurine for Mario or Barb.
 * Reuses cached merged geometry and one shared material (zero extra draws).
 */
export function buildWalker(who: string | null): THREE.Group {
  const id: CharacterId = who === 'Mario' ? 'mario' : 'barb';
  const mesh = new THREE.Mesh(getCharacterGeometry(id), getCastMat());
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const g = new THREE.Group();
  g.add(mesh);
  g.scale.setScalar(ACTOR.walkerScale);
  return g;
}

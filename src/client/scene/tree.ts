// Sculpted broad-crowned clay trees and oaks matching the approved tree reference:
// stout deeply-fluted chestnut-caramel trunk with 6-7 chunky curved roots gripping
// the mossy ground, crowned by a broad, plush multi-lobed cloud canopy.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { getClayTextures } from './boulder.ts';
import { random } from './surfaces.ts';

const geoCache = new Map<string, THREE.BufferGeometry>();
let barkMat: THREE.MeshStandardMaterial | null = null;
let canopyMat: THREE.MeshStandardMaterial | null = null;

function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

function getBarkMat(): THREE.MeshStandardMaterial {
  if (!barkMat) {
    const tex = getClayTextures();
    barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap: tex.bump,
      bumpScale: 0.55,
      roughness: 0.85,
      metalness: 0,
      emissive: 0x2a1508,
      emissiveIntensity: 0.08,
    });
  }
  return barkMat;
}

function getCanopyMat(): THREE.MeshStandardMaterial {
  if (!canopyMat) {
    const tex = getClayTextures();
    canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: tex.map,
      bumpMap: tex.bump,
      bumpScale: 0.72,
      roughness: 0.76,
      metalness: 0,
      emissive: 0x223008,
      emissiveIntensity: 0.08,
    });
  }
  return canopyMat;
}

/** Stout fluted chestnut-caramel clay trunk flaring seamlessly into the roots and crown. */
function trunkGeo(s: number, variant: number): THREE.BufferGeometry {
  const key = `trunk-${s.toFixed(2)}-${variant}`;
  return cached(key, () => {
    const height = 0.48 * s;
    const base = new THREE.CylinderGeometry(1, 1, height, 14, 7, false);
    base.translate(0, height * 0.5 - 0.02, 0);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    base.dispose();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    const col = new Float32Array(pos.count * 3);

    const footCol = new THREE.Color(0xc58142);
    const midCol = new THREE.Color(0x9a5929);
    const shadeCol = new THREE.Color(0x522d13);
    const c = new THREE.Color();
    const ph = variant * 1.7;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = THREE.MathUtils.clamp((y + 0.02) / height, 0, 1);
      const ang = Math.atan2(z, x);
      const radial = Math.hypot(x, z);

      const footFlare = Math.pow(Math.max(0, 1 - t * 2.0), 2.0) * 0.115 * s;
      const topFlare = Math.pow(Math.max(0, (t - 0.55) / 0.45), 1.8) * 0.045 * s;
      const baseR = 0.118 * s + footFlare + topFlare;

      const ridge = Math.sin(ang * 7 + ph + t * 0.45);
      const flute = (0.1 + 0.13 * (1 - t)) * ridge + 0.045 * Math.cos(ang * 14 - ph);
      const r = baseR * (1 + flute);

      if (radial > 1e-4) {
        pos.setXYZ(i, (x / radial) * r, y, (z / radial) * r);
      }
      uvs[i * 2] = (ang / Math.PI) * 1.6;
      uvs[i * 2 + 1] = t * 1.8;

      if (t < 0.52) c.copy(footCol).lerp(midCol, t / 0.52);
      else c.copy(midCol).lerp(shadeCol, Math.pow((t - 0.52) / 0.48, 0.85));
      c.multiplyScalar(0.88 + 0.18 * ridge);
      col.set([c.r, c.g, c.b], i * 3);
    }

    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/** One chunky hand-rolled clay root curving smoothly out of the trunk into the moss. */
function rootGeo(length: number, thick: number, bend: number, variant: number): THREE.BufferGeometry {
  const key = `root-${length.toFixed(2)}-${thick.toFixed(2)}-${bend.toFixed(2)}-${variant}`;
  return cached(key, () => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, thick * 2.2, 0),
      new THREE.Vector3(length * 0.36, thick * 1.05, bend * 0.3),
      new THREE.Vector3(length * 0.72, thick * 0.48, bend),
      new THREE.Vector3(length, -0.008, bend * 1.25),
    ]);
    const base = new THREE.TubeGeometry(curve, 7, 1, 6, false);
    base.deleteAttribute('normal');
    const g = mergeVertices(base);
    base.dispose();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);

    const topCol = new THREE.Color(0xc98444);
    const botCol = new THREE.Color(0x6e3d1a);
    const tipCol = new THREE.Color(0x9b5d2b);
    const c = new THREE.Color();

    const pVec = new THREE.Vector3();
    const center = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const u = THREE.MathUtils.clamp(uv.getX(i), 0, 1);
      curve.getPointAt(u, center);
      pVec.fromBufferAttribute(pos, i).sub(center);

      const r = thick * (0.95 * Math.pow(1 - u * 0.78, 0.72) + 0.36 * (1 - u * 0.55));
      const sy = pVec.y < 0 ? 0.62 : 0.94;
      pos.setXYZ(i, center.x + pVec.x * r, center.y + pVec.y * r * sy, center.z + pVec.z * r);

      const upBlend = THREE.MathUtils.clamp(pVec.y * 0.5 + 0.5, 0, 1);
      c.copy(botCol).lerp(topCol, upBlend).lerp(tipCol, u * 0.32);
      col.set([c.r, c.g, c.b], i * 3);
    }

    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Plump sculpted clay canopy puff: chunky pillowy ball with hand-pinched leaf folds,
 * deep mossy underside AO, and sunlit olive-pistachio crown highlights.
 */
function canopyPuffGeo(
  r: number,
  variant: number,
  shadeHex: number,
  midHex: number,
  sunHex: number
): THREE.BufferGeometry {
  const key = `cpuff-${r.toFixed(2)}-${variant}-${shadeHex}-${sunHex}`;
  return cached(key, () => {
    const base = new THREE.SphereGeometry(r, 10, 8);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    base.dispose();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    const col = new Float32Array(pos.count * 3);

    const shadeCol = new THREE.Color(shadeHex);
    const midCol = new THREE.Color(midHex);
    const sunCol = new THREE.Color(sunHex);
    const c = new THREE.Color();
    const ph = variant * 2.1 + 0.4;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const len = Math.hypot(x, y, z) || 1;
      const nx = x / len;
      const ny = y / len;
      const nz = z / len;
      const ang = Math.atan2(nz, nx);

      const eq = Math.sqrt(Math.max(0, 1 - ny * ny));
      const scallops =
        0.068 * Math.sin(ang * 4 + ph + ny * 1.4) * eq +
        0.042 * Math.cos(ang * 7 - ph * 1.3 + ny * 2.2) * eq +
        0.032 * Math.sin(ny * 4.5 + ang * 2 + ph);
      const crease = -0.032 * Math.pow(Math.abs(Math.sin(ang * 3 + ph * 0.7)), 3) * eq;
      const scale = 1 + scallops + crease;

      const yScale = ny < 0 ? 0.82 : 0.96;
      pos.setXYZ(i, x * scale, y * scale * yScale, z * scale);
      uvs[i * 2] = nx * 0.9 + nz * 0.4 + 0.5;
      uvs[i * 2 + 1] = ny * 0.9 - nz * 0.4 + 0.5;

      const t = THREE.MathUtils.clamp(ny * 0.5 + 0.5, 0, 1);
      if (t < 0.5) c.copy(shadeCol).lerp(midCol, t / 0.5);
      else c.copy(midCol).lerp(sunCol, (t - 0.5) / 0.5);
      c.multiplyScalar(0.92 + 1.15 * (scallops + crease));
      col.set([c.r, c.g, c.b], i * 3);
    }

    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Sculpted clay tree (or larger oak): stout fluted chestnut-caramel trunk,
 * 6-7 chunky curved spreading roots, and a broad plush multi-lobed cloud canopy.
 */
export function buildTree(seed: number, big = false): THREE.Group {
  const s = big ? 1.14 : 1.0;
  const rnd = random(seed * 17 + (big ? 31 : 7));
  const v = seed % 5;
  const g = new THREE.Group();
  const bMat = getBarkMat();
  const cMat = getCanopyMat();

  const trunk = new THREE.Mesh(trunkGeo(s, v), bMat);
  g.add(trunk);

  const rootCount = big ? 7 : 6;
  const rootPhase = rnd() * Math.PI * 2;
  for (let k = 0; k < rootCount; k++) {
    const a = rootPhase + (k / rootCount) * Math.PI * 2 + (rnd() - 0.5) * 0.25;
    const len = (0.31 + rnd() * 0.075) * s;
    const thick = (0.052 + rnd() * 0.011) * s;
    const bend = (rnd() - 0.5) * 0.095 * s;
    const root = new THREE.Mesh(
      rootGeo(+len.toFixed(2), +thick.toFixed(2), +bend.toFixed(2), k % 3),
      bMat
    );
    root.rotation.y = a;
    g.add(root);
  }

  const core = new THREE.Mesh(
    canopyPuffGeo(+(0.25 * s).toFixed(2), 0, 0x2e4510, 0x3b5716, 0x4b6a1e),
    cMat
  );
  core.position.set(0, 0.545 * s, 0);
  core.scale.set(1.16, 0.82, 1.16);
  g.add(core);

  const tiers: readonly {
    count: number;
    ringR: number;
    y: number;
    puffR: number;
    shade: number;
    mid: number;
    sun: number;
  }[] = [
    { count: 8, ringR: 0.285 * s, y: 0.47 * s, puffR: 0.155 * s, shade: 0x354e12, mid: 0x648324, sun: 0x8ea935 },
    { count: 7, ringR: 0.22 * s, y: 0.60 * s, puffR: 0.156 * s, shade: 0x456318, mid: 0x7e9c30, sun: 0xb1c742 },
    { count: 4, ringR: 0.118 * s, y: 0.71 * s, puffR: 0.144 * s, shade: 0x56771f, mid: 0x95b23a, sun: 0xc8d854 },
  ];

  tiers.forEach((tier, ti) => {
    const phase = ti * 0.54 + rnd() * 0.45;
    for (let k = 0; k < tier.count; k++) {
      const a = phase + (k / tier.count) * Math.PI * 2 + (rnd() - 0.5) * 0.18;
      const r = tier.ringR * (0.93 + rnd() * 0.14);
      const pr = tier.puffR * (0.92 + rnd() * 0.16);
      const puff = new THREE.Mesh(
        canopyPuffGeo(+pr.toFixed(2), (k + ti * 3 + v) % 5, tier.shade, tier.mid, tier.sun),
        cMat
      );
      puff.position.set(
        Math.cos(a) * r,
        tier.y + (rnd() - 0.5) * 0.03 * s,
        Math.sin(a) * r
      );
      puff.rotation.set((rnd() - 0.5) * 0.25, a + rnd() * 0.8, (rnd() - 0.5) * 0.25);
      puff.scale.set(1.06, 0.96, 1.04);
      g.add(puff);
    }
  });

  const topPuff = new THREE.Mesh(
    canopyPuffGeo(+(0.148 * s).toFixed(2), v, 0x628524, 0xa2bd40, 0xd4e25e),
    cMat
  );
  topPuff.position.set(0, 0.76 * s, 0);
  topPuff.scale.set(1.08, 0.9, 1.08);
  g.add(topPuff);

  if (big) {
    for (let j = 0; j < 2; j++) {
      const a = rootPhase + 0.8 + j * Math.PI + (rnd() - 0.5) * 0.4;
      const bough = new THREE.Mesh(
        canopyPuffGeo(+(0.145 * s).toFixed(2), (v + j + 1) % 5, 0x3b5716, 0x708f2a, 0x9eb83b),
        cMat
      );
      bough.position.set(Math.cos(a) * 0.32 * s, 0.515 * s, Math.sin(a) * 0.32 * s);
      g.add(bough);
    }
  }

  g.rotation.y = seed * 1.4;
  return g;
}

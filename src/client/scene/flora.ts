// Sculpted clay flora matching docs/art/render-target.png:
// - Fruit bush: cohesive shingled mound of plump teardrop leaves + glossy berries
// - Reeds: tight sculptural clump of arching clay blades, caramel stems & fluffy plumes
// - Grass tuft: cute 3-bud fan of plump sunlit pistachio-clay leaf buds

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEVEL } from './look.ts';
import { random } from './surfaces.ts';

const geoCache = new Map<string, THREE.BufferGeometry>();
let foliageMat: THREE.MeshStandardMaterial | null = null;
let berryMat: THREE.MeshPhysicalMaterial | null = null;
let stemMat: THREE.MeshStandardMaterial | null = null;
let plumeMat: THREE.MeshStandardMaterial | null = null;
let splashMat: THREE.MeshStandardMaterial | null = null;

function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

/** Shared smooth clay foliage material (vertex colours drive root-to-tip shading). */
function getFoliageMat(): THREE.MeshStandardMaterial {
  if (!foliageMat) {
    foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0,
      emissive: 0x26340a,
      emissiveIntensity: 0.08,
    });
  }
  return foliageMat;
}

/** Glossy juicy coral-red berry material with crisp specular morning highlight. */
function getBerryMat(): THREE.MeshPhysicalMaterial {
  if (!berryMat) {
    berryMat = new THREE.MeshPhysicalMaterial({
      color: 0xe34522,
      roughness: 0.22,
      metalness: 0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      emissive: 0x421004,
      emissiveIntensity: 0.08,
    });
  }
  return berryMat;
}

function getStemMat(): THREE.MeshStandardMaterial {
  if (!stemMat) {
    stemMat = new THREE.MeshStandardMaterial({
      color: 0x9c622d,
      roughness: 0.82,
      metalness: 0,
    });
  }
  return stemMat;
}

function getPlumeMat(): THREE.MeshStandardMaterial {
  if (!plumeMat) {
    plumeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0,
      emissive: 0x4d351c,
      emissiveIntensity: 0.09,
    });
  }
  return plumeMat;
}

function getSplashMat(): THREE.MeshStandardMaterial {
  if (!splashMat) {
    splashMat = new THREE.MeshStandardMaterial({
      color: 0xf4fcff,
      roughness: 0.45,
      metalness: 0,
      emissive: 0xdff6fb,
      emissiveIntensity: 0.22,
    });
  }
  return splashMat;
}

// ---------------------------------------------------------------- grass tuft

/** One plump, smooth clay leaf bud (origin at base, pointing up +Y). */
function makeBud(
  height: number,
  rx: number,
  rz: number,
  rootHex: number,
  tipHex: number
): THREE.BufferGeometry {
  const base = new THREE.SphereGeometry(1, 10, 8);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const g = mergeVertices(base).toNonIndexed();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const rootCol = new THREE.Color(rootHex);
  const tipCol = new THREE.Color(tipHex);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -1..1
    const z = pos.getZ(i);
    const t = (y + 1) * 0.5; // 0 = base, 1 = tip
    // Plump teardrop silhouette: fuller around t = 0.35, gently rounded tip.
    const widthProfile = Math.sin(Math.pow(t, 0.78) * Math.PI);
    const sx = x * rx * (0.35 + 0.85 * widthProfile);
    const sz = z * rz * (0.35 + 0.85 * widthProfile);
    const sy = Math.pow(t, 0.92) * height;
    pos.setXYZ(i, sx, sy, sz);

    c.copy(rootCol).lerp(tipCol, Math.pow(t, 0.72));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Meadow grass tuft: 3 plump, smooth clay buds fanned in a cute crown
 * (matching the kępka trawy crop from docs/art/render-target.png).
 */
export function buildTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs: readonly [number, number, number, number, number][] = [
    // [height, rx, rz, leanZ, xOffset] — tightly rooted plump 3-petal sprout crown.
    [0.165, 0.042, 0.032, 0.0, 0.0],
    [0.128, 0.036, 0.028, 0.52, -0.014],
    [0.128, 0.036, 0.028, -0.52, 0.014],
  ];
  for (const [h, rx, rz, lean, dx] of specs) {
    const b = makeBud(h, rx, rz, 0x5d781e, 0xc0d246);
    b.rotateZ(lean);
    b.rotateX(lean === 0 ? 0.08 : -0.06);
    b.translate(dx, -0.014, 0);
    parts.push(b);
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

// ---------------------------------------------------------------- fruit bush

/** Plump sculpted teardrop leaf petal with central rib & baked root-to-tip shading. */
function bushLeafGeo(rootHex: number, tipHex: number): THREE.BufferGeometry {
  return cached(`bleaf-${rootHex}-${tipHex}`, () => {
    const base = new THREE.SphereGeometry(1, 10, 7);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const rootCol = new THREE.Color(rootHex);
    const tipCol = new THREE.Color(tipHex);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i); // -1 = stem root, +1 = rounded leaf tip
      const t = (z + 1) * 0.5;
      // Plump almond leaf: slightly wider near the front-middle, soft rounded point.
      const wScale = 0.76 + 0.48 * Math.sin(Math.pow(t, 0.85) * Math.PI);
      const ridge = y > 0 ? 0.18 * Math.max(0, 1 - Math.abs(x) * 2.8) : 0;
      const droop = -0.18 * t * t;
      pos.setXYZ(i, x * 0.066 * wScale, (y * 0.038 + ridge * 0.028) + droop * 0.06, t * 0.158);

      const shade = 0.78 + 0.28 * (y * 0.5 + 0.5);
      c.copy(rootCol).lerp(tipCol, Math.pow(t, 0.7)).multiplyScalar(shade);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Fruit bush: cohesive, plush shingled clay dome of overlapping plump teardrop
 * leaves topped with glossy coral-red berries (matching the krzak crop).
 */
export function buildBush(seed: number): THREE.Group {
  const rnd = random(seed * 7 + 3);
  const g = new THREE.Group();
  const mat = getFoliageMat();

  // Compact inner dark-moss core tucked deep inside so only sculpted leaves show.
  const coreGeo = cached('bush-core', () => {
    const s = new THREE.SphereGeometry(0.19, 10, 8);
    s.scale(1.05, 0.72, 1.05);
    const p = s.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const baseC = new THREE.Color(0x3a5415);
    for (let i = 0; i < p.count; i++) col.set([baseC.r, baseC.g, baseC.b], i * 3);
    s.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return s;
  });
  const core = new THREE.Mesh(coreGeo, mat);
  core.position.set(0, 0.12, 0);
  g.add(core);

  // Concentric shingled rings climbing smoothly from the leafy skirt all the way
  // over the top crown (negative/shallow pitch tilts leaves gently outward over
  // the dome so every square centimetre is plump sculpted clay leaves).
  const rings: readonly {
    count: number;
    radius: number;
    y: number;
    pitch: number;
    scale: number;
    root: number;
    tip: number;
  }[] = [
    // Skirt ring nestled right into the lush leafy base pad.
    { count: 16, radius: 0.25, y: 0.055, pitch: 0.14, scale: 1.24, root: 0x3b5616, tip: 0x7c9c2e },
    // Lower plump waist ring.
    { count: 15, radius: 0.21, y: 0.145, pitch: 0.24, scale: 1.22, root: 0x45651a, tip: 0x92b136 },
    // Mid upper dome ring.
    { count: 13, radius: 0.145, y: 0.235, pitch: 0.34, scale: 1.18, root: 0x527520, tip: 0xa6c23e },
    // Upper crown ring covering the shoulder completely.
    { count: 9, radius: 0.075, y: 0.305, pitch: 0.38, scale: 1.12, root: 0x608627, tip: 0xb6cf48 },
    // Plush top rosette crowning the centre.
    { count: 6, radius: 0.015, y: 0.345, pitch: 0.26, scale: 1.02, root: 0x6c932c, tip: 0xc2da52 },
  ];

  rings.forEach((ring, ri) => {
    const lGeo = bushLeafGeo(ring.root, ring.tip);
    const phase = ri * 0.42 + rnd() * 0.4;
    for (let k = 0; k < ring.count; k++) {
      const a = phase + (k / ring.count) * Math.PI * 2 + (rnd() - 0.5) * 0.18;
      const r = ring.radius * (0.94 + rnd() * 0.12);
      const m = new THREE.Mesh(lGeo, mat);
      m.position.set(
        Math.cos(a) * r,
        ring.y + (rnd() - 0.5) * 0.016,
        Math.sin(a) * r
      );
      m.rotation.order = 'YXZ';
      m.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      m.rotation.x = ring.pitch + (rnd() - 0.5) * 0.12;
      m.rotation.z = (rnd() - 0.5) * 0.16;
      const sc = ring.scale * (0.92 + rnd() * 0.18);
      m.scale.set(sc, sc, sc);
      g.add(m);
    }
  });

  // 8 plump glossy coral-red berries nestled snugly between the upper clay leaves.
  const bGeo = cached('berry-gloss', () => new THREE.SphereGeometry(0.048, 12, 10));
  const bMat = getBerryMat();
  const berrySpots: readonly [number, number, number, number][] = [
    // [angle, radius, y, scale]
    [0.2, 0.055, 0.365, 1.04],
    [1.15, 0.165, 0.315, 1.0],
    [2.55, 0.185, 0.295, 0.96],
    [3.95, 0.17, 0.31, 1.02],
    [5.25, 0.18, 0.29, 0.95],
    [0.65, 0.275, 0.215, 0.98],
    [2.1, 0.285, 0.205, 1.0],
    [3.55, 0.275, 0.21, 0.94],
    [4.85, 0.285, 0.205, 0.98],
  ];
  for (const [a, r, y, sc] of berrySpots) {
    const ang = a + (rnd() - 0.5) * 0.22;
    const m = new THREE.Mesh(bGeo, bMat);
    m.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
    m.scale.set(sc, sc * 0.94, sc);
    g.add(m);
  }

  g.rotation.y = seed * 1.7;
  return g;
}

// ---------------------------------------------------------------- reeds

/** Plump, gently arching clay reed blade (thick rounded cross-section, soft tip). */
function curvedBladeGeo(
  height: number,
  width: number,
  arch: number
): THREE.BufferGeometry {
  const key = `rblade-${height.toFixed(2)}-${width.toFixed(2)}-${arch.toFixed(2)}`;
  return cached(key, () => {
    const segY = 7;
    const base = new THREE.CylinderGeometry(0.008, 1, height, 6, segY);
    base.translate(0, height / 2, 0);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const footCol = new THREE.Color(0x4b681d);
    const midCol = new THREE.Color(0x7ea02b);
    const tipCol = new THREE.Color(0xb4c642);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = Math.min(1, Math.max(0, y / height));
      // Smoothly tapered plump ribbon: broad belly, soft rounded tip (not sharp spike).
      const taper = Math.sin(Math.pow(1 - t * 0.88, 0.85) * Math.PI * 0.55);
      const bx = x * width * 0.5 * taper;
      const bz = z * width * 0.28 * taper + arch * t * t;
      const by = y - arch * 0.28 * t * t * t;
      pos.setXYZ(i, bx, by, bz);

      if (t < 0.5) c.copy(footCol).lerp(midCol, t * 2);
      else c.copy(midCol).lerp(tipCol, (t - 0.5) * 2);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Plump, sculpted fluffy cream-peach reed plume head: fuller bottom, softly
 * tapered crown, gentle spiral clay tuft relief & warm peach-to-cream shading.
 */
function plumeHeadGeo(): THREE.BufferGeometry {
  return cached('reed-plume', () => {
    const base = new THREE.SphereGeometry(1, 14, 12);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const botCol = new THREE.Color(0xd7a87c);
    const midCol = new THREE.Color(0xf3d7b3);
    const topCol = new THREE.Color(0xfff4e2);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i); // -1..1
      const z = pos.getZ(i);
      const t = (y + 1) * 0.5;
      const ang = Math.atan2(z, x);
      // Plump elongated teardrop plume: fuller around t = 0.32, softly pointed crown.
      const rad = 0.058 * (0.68 + 0.46 * Math.sin(Math.pow(t, 0.72) * Math.PI));
      // Subtle sculpted spiral tufts like hand-pressed clay seed heads.
      const tuft =
        1 +
        0.11 * Math.sin(t * 16.0 + ang * 2.0) * Math.sin(t * Math.PI) +
        0.06 * Math.cos(ang * 4.0 - t * 9.0) * Math.sin(t * Math.PI);
      const rLen = Math.hypot(x, z) || 1;
      const nx = x / rLen;
      const nz = z / rLen;
      const ringR = Math.hypot(x, z);
      pos.setXYZ(i, nx * ringR * rad * tuft, y * 0.15, nz * ringR * rad * tuft);

      const tuftShade = 0.94 + 0.08 * tuft;
      if (t < 0.45) c.copy(botCol).lerp(midCol, t / 0.45);
      else c.copy(midCol).lerp(topCol, (t - 0.45) / 0.55);
      c.multiplyScalar(tuftShade);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Reeds: tight sculptural clump of plump arching blades, warm caramel stems,
 * and 4 fluffy cream-peach plumes (plus sculpted foam splash when in water),
 * matching the trzciny crop from docs/art/render-target.png.
 */
export function buildReeds(
  seed: number,
  onWater: boolean,
  waterRing: (rx: number, rz: number, y: number) => THREE.Mesh
): THREE.Group {
  const rnd = random(seed * 11 + 5);
  const g = new THREE.Group();
  const leafMat = getFoliageMat();
  const sMat = getStemMat();
  const pMat = getPlumeMat();

  // Tight leafy collar hugging the foot of the clump.
  const collarLeaf = bushLeafGeo(0x46631c, 0x84a130);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + rnd() * 0.3;
    const m = new THREE.Mesh(collarLeaf, leafMat);
    m.position.set(Math.cos(a) * 0.09, 0.025, Math.sin(a) * 0.09);
    m.rotation.order = 'YXZ';
    m.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
    m.rotation.x = 0.25;
    m.scale.set(0.95, 0.9, 1.05);
    g.add(m);
  }

  // 12 plump, taller arching clay blades cradling the caramel stems halfway up.
  const bladeCount = 12;
  for (let k = 0; k < bladeCount; k++) {
    const a = (k / bladeCount) * Math.PI * 2 + (rnd() - 0.5) * 0.26;
    const outer = k % 2 === 0;
    const h = outer ? 0.44 + rnd() * 0.14 : 0.54 + rnd() * 0.14;
    const w = outer ? 0.088 : 0.078;
    const arch = outer ? 0.18 + rnd() * 0.07 : 0.09 + rnd() * 0.05;
    const r = outer ? 0.09 + rnd() * 0.05 : 0.035 + rnd() * 0.04;
    const blade = new THREE.Mesh(curvedBladeGeo(h, w, arch), leafMat);
    blade.position.set(Math.cos(a) * r, -0.01, Math.sin(a) * r);
    blade.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
    g.add(blade);
  }

  // 4 thick warm caramel stems + plump sculpted cream-peach plumes.
  const stalks: readonly [number, number, number, number, number][] = [
    // [x, z, stemH, tiltX, tiltZ]
    [-0.14, 0.05, 0.46, 0.12, 0.24],
    [-0.04, -0.06, 0.58, -0.08, 0.08],
    [0.06, 0.02, 0.62, 0.06, -0.06],
    [0.14, -0.05, 0.5, -0.1, -0.26],
  ];
  const headGeo = plumeHeadGeo();
  for (const [x, z, h, tx, tz] of stalks) {
    const stalk = new THREE.Group();
    stalk.position.set(x, 0, z);
    stalk.rotation.set(tx, rnd() * 0.6, tz);

    const stem = new THREE.Mesh(
      cached(`rstem-${h.toFixed(2)}`, () =>
        new THREE.CylinderGeometry(0.018, 0.023, h, 7).translate(0, h / 2, 0)
      ),
      sMat
    );
    stalk.add(stem);

    const head = new THREE.Mesh(headGeo, pMat);
    head.position.set(0, h + 0.085, 0);
    const sc = 0.92 + rnd() * 0.16;
    head.scale.set(sc, sc, sc);
    stalk.add(head);

    g.add(stalk);
  }

  // In water: sculpted white splash foam cushions + painted ripple ring.
  if (onWater) {
    const puffGeo = cached('reed-splash', () => new THREE.IcosahedronGeometry(0.042, 2));
    const spMat = getSplashMat();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      const r = 0.14 + (k % 2) * 0.035;
      const p = new THREE.Mesh(puffGeo, spMat);
      p.position.set(Math.cos(a) * r, 0.008, Math.sin(a) * r);
      p.scale.set(1.15, 0.42, 0.95);
      g.add(p);
    }
    g.add(waterRing(0.62, 0.62, 0.008));
  }

  g.position.y = onWater ? LEVEL.water : 0;
  g.rotation.y = seed * 0.9;
  return g;
}

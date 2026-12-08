// Sculpted clay boulder matching docs/art/render-target.png and the approved
// boulder reference: plump warm dove-taupe clay dome with hand-worked clay swirl
// texture & relief, 2 nested rounded satellite stones, and chunky green clay
// leaf-bud clusters hugging the base seam.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { random } from './surfaces.ts';

const geoCache = new Map<string, THREE.BufferGeometry>();
let stoneMat: THREE.MeshStandardMaterial | null = null;
let budMat: THREE.MeshStandardMaterial | null = null;
let clayPair: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

/**
 * Shared 256px hand-worked polymer-clay swirl texture pair (subtle neutral
 * tonal smear map + crisp thumb-mark & arc-stroke bump map). Neutral near-white
 * albedo preserves vertex colours while adding authentic sculpted clay grain.
 */
export function getClayTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (clayPair) return clayPair;
  const s = 256;
  const cEl = document.createElement('canvas');
  const bEl = document.createElement('canvas');
  cEl.width = cEl.height = bEl.width = bEl.height = s;
  const c = cEl.getContext('2d')!;
  const b = bEl.getContext('2d')!;
  const rnd = random(9041);

  c.fillStyle = '#f2efec';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);

  const wrap = (x: number, y: number, r: number, draw: (px: number, py: number) => void) => {
    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        const px = x + ox;
        const py = y + oy;
        if (px + r < 0 || px - r > s || py + r < 0 || py - r > s) continue;
        draw(px, py);
      }
    }
  };

  // Broad feathered thumb-presses & soft tonal clay mottling.
  for (let k = 0; k < 64; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const rx = 18 + rnd() * 32;
    const ry = rx * (0.48 + rnd() * 0.38);
    const rot = rnd() * Math.PI;
    const light = rnd() < 0.52;
    wrap(x, y, rx + 4, (px, py) => {
      c.save();
      c.translate(px, py);
      c.rotate(rot);
      c.scale(1, ry / rx);
      const cg = c.createRadialGradient(0, 0, 2, 0, 0, rx);
      cg.addColorStop(0, light ? 'rgba(255,253,250,0.34)' : 'rgba(205,196,190,0.28)');
      cg.addColorStop(1, 'rgba(242,239,236,0)');
      c.fillStyle = cg;
      c.beginPath();
      c.arc(0, 0, rx, 0, Math.PI * 2);
      c.fill();
      c.restore();

      b.save();
      b.translate(px, py);
      b.rotate(rot);
      b.scale(1, ry / rx);
      const bg = b.createRadialGradient(0, 0, 2, 0, 0, rx);
      bg.addColorStop(0, light ? 'rgba(235,235,235,0.42)' : 'rgba(30,30,30,0.40)');
      bg.addColorStop(1, 'rgba(128,128,128,0)');
      b.fillStyle = bg;
      b.beginPath();
      b.arc(0, 0, rx, 0, Math.PI * 2);
      b.fill();
      b.restore();
    });
  }

  // Sculpted curved modelling arcs (swirling clay tool & finger ridges).
  c.lineCap = b.lineCap = 'round';
  for (let k = 0; k < 78; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const rad = 11 + rnd() * 24;
    const a0 = rnd() * Math.PI * 2;
    const a1 = a0 + 0.65 + rnd() * 1.35;
    const lw = 3 + rnd() * 4.5;
    const raised = rnd() < 0.55;
    wrap(x, y, rad + lw + 4, (px, py) => {
      c.strokeStyle = raised ? 'rgba(255,252,248,0.26)' : 'rgba(182,170,164,0.24)';
      c.lineWidth = lw;
      c.beginPath();
      c.arc(px, py, rad, a0, a1);
      c.stroke();

      b.strokeStyle = raised ? 'rgba(232,232,232,0.34)' : 'rgba(36,36,36,0.34)';
      b.lineWidth = lw;
      b.beginPath();
      b.arc(px, py, rad, a0, a1);
      b.stroke();
    });
  }

  // Tiny soft clay pits/dimples for authentic matte stone feel.
  for (let k = 0; k < 24; k++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = 2.5 + rnd() * 4;
    wrap(x, y, r + 2, (px, py) => {
      c.fillStyle = 'rgba(168,154,148,0.26)';
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
      b.fillStyle = 'rgba(28,28,28,0.48)';
      b.beginPath();
      b.arc(px, py, r, 0, Math.PI * 2);
      b.fill();
    });
  }

  const map = new THREE.CanvasTexture(cEl);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.6, 1.6);

  const bump = new THREE.CanvasTexture(bEl);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1.6, 1.6);

  clayPair = { map, bump };
  return clayPair;
}

function getStoneMat(): THREE.MeshStandardMaterial {
  if (!stoneMat) {
    const tex = getClayTextures();
    stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: tex.map,
      bumpMap: tex.bump,
      bumpScale: 1.05,
      roughness: 0.82,
      metalness: 0,
      emissive: 0x352c28,
      emissiveIntensity: 0.1,
    });
  }
  return stoneMat;
}

function getBudMat(): THREE.MeshStandardMaterial {
  if (!budMat) {
    budMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0,
      emissive: 0x26340a,
      emissiveIntensity: 0.08,
    });
  }
  return budMat;
}

/**
 * Plump, seated clay boulder dome: smooth egg-like crown, softly tucked flat base,
 * subtle sculpted facets/thumb-presses, zero UV seam, and rich dove-taupe shading.
 */
function domeStoneGeo(
  rx: number,
  height: number,
  rz: number,
  variant: number,
  topHex: number,
  midHex: number,
  footHex: number,
  mossy = false
): THREE.BufferGeometry {
  const key = `dome-${rx.toFixed(2)}-${height.toFixed(2)}-${rz.toFixed(2)}-${variant}-${topHex}-${mossy ? 1 : 0}`;
  return cached(key, () => {
    const wSeg = rx > 0.25 ? 15 : 12;
    const hSeg = rx > 0.25 ? 11 : 9;
    const base = new THREE.SphereGeometry(1, wSeg, hSeg);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    base.dispose();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    const col = new Float32Array(pos.count * 3);

    const topCol = new THREE.Color(topHex);
    const midCol = new THREE.Color(midHex);
    const footCol = new THREE.Color(footHex);
    const mossCol = new THREE.Color(0x9cb14e);
    const c = new THREE.Color();
    const ph = variant * 1.9 + 0.5;

    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i); // -1..1
      const nz = pos.getZ(i);

      const yNorm = ny >= 0 ? Math.pow(ny, 0.86) * height : ny * height * 0.2;
      const wave =
        1 +
        0.045 * Math.sin(nx * 2.5 + ph) * Math.cos(nz * 2.2 - ph * 0.7) +
        0.026 * Math.sin(ny * 3.4 + nx * 2.1 - ph) +
        0.018 * Math.cos(nz * 4.6 + ny * 3.8 + ph);
      const belly = ny >= 0 ? 1.03 + 0.08 * Math.sin(ny * Math.PI) - 0.06 * ny * ny : 1 + ny * 0.14;

      const x = nx * rx * belly * wave;
      const z = nz * rz * belly * wave;
      const y = yNorm * (0.98 + 0.035 * Math.cos(nx * 2.4 - nz * 2.1 + ph));
      pos.setXYZ(i, x, y, z);

      // Smooth isotropic dome UV projection: zero seam and no horizontal crown stretching.
      uvs[i * 2] = x * 1.55 + y * 0.45 + 0.5;
      uvs[i * 2 + 1] = z * 1.55 - y * 0.45 + 0.5;

      const hBlend = THREE.MathUtils.clamp((y / height + 0.08) / 1.08, 0, 1);
      if (hBlend < 0.45) c.copy(footCol).lerp(midCol, hBlend / 0.45);
      else c.copy(midCol).lerp(topCol, (hBlend - 0.45) / 0.55);

      const mottle = 0.94 + 0.09 * Math.sin(nx * 4.8 + nz * 4.1 + ph) * Math.cos(ny * 3.9 - ph);
      c.multiplyScalar(mottle);

      if (mossy) {
        const patch = THREE.MathUtils.clamp(
          0.52 + 0.48 * Math.sin(nx * 3.2 + ph) * Math.cos(nz * 2.6 - ph),
          0,
          1
        );
        c.lerp(mossCol, patch * hBlend * 0.44);
      }
      col.set([c.r, c.g, c.b], i * 3);
    }

    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/** Plump clay leaf bud for tucking snugly around the boulder base. */
function miniBudGeo(h: number, r: number): THREE.BufferGeometry {
  return cached(`mbud-${h.toFixed(2)}-${r.toFixed(2)}`, () => {
    const base = new THREE.SphereGeometry(1, 6, 4);
    base.deleteAttribute('normal');
    base.deleteAttribute('uv');
    const g = mergeVertices(base);
    base.dispose();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const rootCol = new THREE.Color(0x4b6817);
    const tipCol = new THREE.Color(0xbcd143);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = (y + 1) * 0.5;
      const prof = Math.sin(Math.pow(t, 0.78) * Math.PI);
      pos.setXYZ(i, x * r * (0.42 + 0.82 * prof), Math.pow(t, 0.92) * h, z * r * 0.82 * (0.42 + 0.82 * prof));
      c.copy(rootCol).lerp(tipCol, Math.pow(t, 0.68));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}

/** A cute 3-bud clay sprout cluster pressed snugly outside a boulder's base seam. */
function baseBudCluster(x: number, z: number, faceAngle: number, scale: number): THREE.Group {
  const g = new THREE.Group();
  const mat = getBudMat();
  const specs: readonly [number, number, number, number][] = [
    [0.155 * scale, 0.048 * scale, 0.0, 0.0],
    [0.122 * scale, 0.042 * scale, 0.5, -0.028 * scale],
    [0.122 * scale, 0.042 * scale, -0.5, 0.028 * scale],
  ];
  for (const [h, r, lean, dx] of specs) {
    const m = new THREE.Mesh(miniBudGeo(+h.toFixed(2), +r.toFixed(2)), mat);
    m.position.set(dx, -0.012, 0);
    m.rotation.set(0.28, 0, lean);
    g.add(m);
  }
  g.position.set(x, 0, z);
  g.rotation.y = faceAngle;
  return g;
}

/**
 * Boulder: plump warm dove-taupe clay dome with 2 nested rounded satellite stones
 * and chunky green clay leaf-bud clusters hugging the base seam.
 */
export function buildBoulder(seed: number): THREE.Group {
  const v = seed % 5;
  const flip = seed % 2 === 0 ? 1 : -1;
  const g = new THREE.Group();
  const sMat = getStoneMat();

  const main = new THREE.Mesh(
    domeStoneGeo(0.345, 0.425, 0.325, v, 0xd8c8be, 0xbea99e, 0x8f7a70),
    sMat
  );
  main.position.set(-0.055 * flip, 0.02, -0.055);
  g.add(main);

  const side = new THREE.Mesh(
    domeStoneGeo(0.165, 0.215, 0.155, v + 2, 0xd4c3b8, 0xb8a397, 0x8a766c),
    sMat
  );
  side.position.set(0.22 * flip, 0.015, 0.14);
  g.add(side);

  const front = new THREE.Mesh(
    domeStoneGeo(0.132, 0.162, 0.122, v + 4, 0xcec4b4, 0xb5a697, 0x88796f, true),
    sMat
  );
  front.position.set(0.03 * flip, 0.012, 0.27);
  g.add(front);

  g.add(
    baseBudCluster(-0.29 * flip, 0.21, -0.78 * flip, 1.05),
    baseBudCluster(-0.12 * flip, 0.32, -0.25 * flip, 0.92),
    baseBudCluster(0.18 * flip, 0.32, 0.48 * flip, 0.96),
    baseBudCluster(0.35 * flip, 0.04, 1.38 * flip, 0.88),
    baseBudCluster(-0.28 * flip, -0.26, -2.35 * flip, 0.9)
  );

  g.rotation.y = ((seed % 5) - 2) * 0.36;
  return g;
}

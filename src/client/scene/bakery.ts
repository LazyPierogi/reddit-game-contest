// Hero bakery geometry: sculpted cushion-hipped honey thatch roof, hanging
// wooden shop sign (docs/art/render-target.png), and an unmistakable 3D
// artisan scored bread loaf mounted on a carved dark-timber roof crest so the
// bakery reads instantly without a UI label.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './look.ts';

/**
 * Plump, cushion-hipped thatch hood that hugs all four walls softly with
 * rounded-square pillow corners, a warm horizontal ridge, vertical combed
 * straw fluting, and gently scalloped rolled eaves (matching render-target.png).
 */
export function buildThatchDome(
  w: number,
  d: number,
  height: number
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1, 16, 7, 14);
  box.deleteAttribute('normal');
  box.deleteAttribute('uv');
  const g = mergeVertices(box);
  box.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const uv = new Float32Array(pos.count * 2);

  const halfW = w * 0.5;
  const halfD = d * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i) * 2; // -1..1
    const uy = pos.getY(i) + 0.5; // 0 (eave) .. 1 (crest)
    const uz = pos.getZ(i) * 2; // -1..1

    // Rounded-square cushion planform (cozy cottage silhouette, not a round hut).
    const rMax = Math.max(Math.abs(ux), Math.abs(uz));
    const rSq = Math.hypot(ux, uz);
    const angle = Math.atan2(uz, ux);
    let sx = ux;
    let sz = uz;
    if (rSq > 1e-4) {
      const rad = rMax * 0.64 + Math.min(1, rSq) * 0.36;
      const scale = rad / rSq;
      sx = ux * scale;
      sz = uz * scale;
    }

    // Hipped cottage pillow profile: plump rolled overhang at eave, tapering
    // cleanly to a soft elongated horizontal ridge along X.
    const eaveBulge = Math.sin(Math.min(1, uy / 0.28) * Math.PI) * 0.085;
    const domeT = Math.pow(uy, 1.45);
    const rxScale = (1.04 + eaveBulge) * (1 - 0.34 * domeT);
    const rzScale = (1.03 + eaveBulge) * (1 - 0.82 * domeT);

    // Subtle tuck right under the eave bottom so the thatch looks thick & plush.
    const underTuck = uy < 0.08 ? 0.94 + (uy / 0.08) * 0.06 : 1.0;

    // Combed vertical straw bundle fluting down all four slopes.
    const fluteMask = Math.sin(Math.min(1, uy) * Math.PI) * Math.min(1, rMax);
    const flute =
      (Math.sin(angle * 24 + 0.4) * 0.02 + Math.sin(angle * 48 - 0.9) * 0.008) *
      fluteMask;

    // Gentle organic scallop along the overhanging eave rim.
    const eaveWave =
      (1 - Math.min(1, uy / 0.35)) *
      Math.min(1, rMax) *
      (Math.sin(angle * 18 + 0.5) * 0.016 + Math.sin(angle * 8 - 0.3) * 0.009);

    // Soft pillow lift along the ridge crown.
    const crownLift =
      Math.max(0, 1 - (sx * sx * 0.45 + sz * sz * 1.15)) *
      Math.pow(uy, 0.65) *
      0.06;

    const x = sx * halfW * rxScale * underTuck * (1 + flute);
    const z = sz * halfD * rzScale * underTuck * (1 + flute);
    const y = uy * height + crownLift - eaveWave;
    pos.setXYZ(i, x, y, z);

    // Cylindrical UV running from ridge down to eave on all four sides.
    uv[i * 2] = (angle / (Math.PI * 2) + 0.5) * 4.8;
    uv[i * 2 + 1] = (1 - uy) * 1.35;

    // Soft baked occlusion under the eave, sunny golden crown on top.
    const eaveAO = 0.8 + 0.24 * Math.pow(uy, 0.55);
    const fluteShade = 1 + flute * 1.65;
    const s = Math.min(1.08, eaveAO * fluteShade);
    col.set([s, s * 0.99, s * 0.96], i * 3);
  }

  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Chunky 3D artisan hearth loaf (batard) with rich toasted chestnut crust and
 * three bold creamy-flour diagonal score cuts, framed on a dark-timber baker's
 * plaque above the ridge so it contrasts crisply against the honey thatch.
 */
export function buildBreadCrest(
  clay: (color: number) => THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();

  // Dark walnut timber cradle & plaque framing the loaf against the yellow thatch.
  const darkWood = clay(0x5e371c);
  const warmWood = clay(0x8c5328);
  const postGeo = new THREE.CylinderGeometry(0.02, 0.024, 0.14, 8);
  for (const sx of [-0.14, 0.14]) {
    const post = new THREE.Mesh(postGeo, darkWood);
    post.position.set(sx, 0.04, 0);
    g.add(post);
  }
  const plaque = new THREE.Mesh(
    new RoundedBoxGeometry(0.46, 0.036, 0.22, 1, 0.016),
    darkWood
  );
  plaque.position.set(0, 0.102, 0);
  g.add(plaque);

  const inlay = new THREE.Mesh(
    new RoundedBoxGeometry(0.41, 0.016, 0.175, 1, 0.008),
    warmWood
  );
  inlay.position.set(0, 0.118, 0);
  g.add(inlay);

  // Classic elongated artisan batard loaf with tapered ends & toasted crust.
  const loafBase = new THREE.IcosahedronGeometry(1, 2);
  loafBase.deleteAttribute('normal');
  loafBase.deleteAttribute('uv');
  const loafGeo = mergeVertices(loafBase);
  loafBase.dispose();
  const lp = loafGeo.getAttribute('position') as THREE.BufferAttribute;
  const lc = new Float32Array(lp.count * 3);
  const crustTop = new THREE.Color(0xa65018);
  const crustMid = new THREE.Color(0xcf782b);
  const crustBot = new THREE.Color(0xe8c790);
  const tmp = new THREE.Color();

  for (let i = 0; i < lp.count; i++) {
    const nx = lp.getX(i);
    const ny = lp.getY(i);
    const nz = lp.getZ(i);
    // Flat hearth base, plump rounded top, slightly pointed batard tips.
    const y = ny < 0 ? ny * 0.34 : Math.pow(ny, 0.88) * 0.94;
    const taper = 0.84 + 0.24 * (1 - nx * nx);
    lp.setXYZ(i, nx * 0.235, y * 0.102, nz * 0.112 * taper);

    const h = Math.min(1, Math.max(0, (ny + 0.35) / 1.3));
    if (h < 0.42) tmp.copy(crustBot).lerp(crustMid, h / 0.42);
    else tmp.copy(crustMid).lerp(crustTop, (h - 0.42) / 0.58);
    lc.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  loafGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  loafGeo.computeVertexNormals();

  const loafGroup = new THREE.Group();
  loafGroup.position.set(0, 0.156, 0);
  // Subtle tilt toward the camera so all three creamy score cuts read cleanly.
  loafGroup.rotation.x = 0.14;
  // Share the bakery's plain clay material family (vertex colors preserved by bake()).
  loafGroup.add(new THREE.Mesh(loafGeo, clay(0xffffff)));

  // Three bold diagonal baker's score slashes proudly seated on the loaf crown
  // (creamy pale inner crumb flanked by dark caramelized crust ears).
  const slashGeo = new THREE.CapsuleGeometry(0.022, 0.115, 2, 6);
  const slashMat = clay(0xfff4d6);
  const earGeo = new THREE.CapsuleGeometry(0.011, 0.125, 2, 5);
  const earMat = clay(0x7c350d);

  for (const offset of [-0.095, 0, 0.095]) {
    // Follow the curved dome height along X so each slash hugs the top crust.
    const domeY = 0.088 * Math.sqrt(Math.max(0.2, 1 - (offset / 0.235) ** 2));
    const slash = new THREE.Mesh(slashGeo, slashMat);
    slash.position.set(offset, domeY + 0.008, 0.004);
    slash.rotation.set(Math.PI / 2, 0, 0.52);
    slash.scale.set(1.0, 1.0, 0.55);
    loafGroup.add(slash);

    const ear = new THREE.Mesh(earGeo, earMat);
    ear.position.set(offset - 0.019, domeY + 0.007, 0.004);
    ear.rotation.set(Math.PI / 2, 0, 0.52);
    ear.scale.set(1.0, 1.0, 0.65);
    loafGroup.add(ear);
  }

  g.add(loafGroup);
  return g;
}

/**
 * Chunky wooden hanging shop sign extending cleanly past the right eave of the
 * bakery, matching docs/art/render-target.png.
 */
export function buildHangingSign(
  w: number,
  h: number,
  clay: (color: number) => THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  const bx = w / 2 + 0.02;
  const by = h * 0.84;

  const dark = clay(PALETTE.woodDark);
  const wood = clay(PALETTE.wood);
  const gold = clay(0xe39b3d);

  // Horizontal timber arm extending past the plush thatch overhang.
  const beam = new THREE.Mesh(
    new RoundedBoxGeometry(0.36, 0.036, 0.036, 1, 0.012),
    dark
  );
  beam.position.set(bx + 0.16, by, 0.06);
  g.add(beam);

  const brace = new THREE.Mesh(
    new RoundedBoxGeometry(0.18, 0.026, 0.026, 1, 0.008),
    dark
  );
  brace.position.set(bx + 0.07, by - 0.06, 0.06);
  brace.rotation.z = Math.PI / 4;
  g.add(brace);

  const ringGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.045, 6);
  for (const dx of [0.18, 0.28]) {
    const ring = new THREE.Mesh(ringGeo, dark);
    ring.position.set(bx + dx, by - 0.035, 0.06);
    g.add(ring);
  }

  // Chunky wooden signboard hanging clearly outside the eave.
  const board = new THREE.Mesh(
    new RoundedBoxGeometry(0.18, 0.14, 0.036, 1, 0.014),
    wood
  );
  board.position.set(bx + 0.23, by - 0.125, 0.06);
  g.add(board);

  // Raised golden loaf badge on both faces of the plaque.
  const badgeGeo = new THREE.IcosahedronGeometry(0.044, 1);
  for (const sz of [-1, 1]) {
    const badge = new THREE.Mesh(badgeGeo, gold);
    badge.position.set(bx + 0.23, by - 0.125, 0.06 + sz * 0.019);
    badge.scale.set(1.28, 0.72, 0.45);
    g.add(badge);
  }

  return g;
}

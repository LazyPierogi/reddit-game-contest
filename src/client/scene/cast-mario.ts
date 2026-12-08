// Mario (the fisherman): broad blue fisherman peacoat, cozy oatmeal knit
// collar/scarf, grounded leather boots, tucked sleeves, chestnut nape hair,
// and a snug ribbed rolled-cuff fisherman's beanie (watch cap).

import * as THREE from 'three';
import { PALETTE } from './look.ts';
import {
  bakeCast,
  finishPart,
  makeHead,
  sculptedBody,
  unitSphere,
  vShade,
} from './cast.ts';

export function buildMarioGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const coatMid = new THREE.Color(PALETTE.mario); // 0x4f70a6
  const coatDeep = new THREE.Color(0x36507d);
  const coatTop = new THREE.Color(0x688bc2);

  // 1. Grounded dark-leather boots & navy trouser cuffs tucked under coat.
  const bootSrc = unitSphere(9, 6);
  const legSrc = new THREE.CylinderGeometry(0.02, 0.022, 0.048, 8);
  for (const sz of [-1, 1]) {
    parts.push(
      finishPart(bootSrc, vShade(0x322015, 0x5c3e2b, -1, 1), {
        pos: [0.014, 0.019, sz * 0.029],
        scale: [0.035, 0.02, 0.023],
      }),
      finishPart(legSrc, vShade(0x253756, 0x354e78, -0.024, 0.024), {
        pos: [0.002, 0.042, sz * 0.029],
      })
    );
  }
  bootSrc.dispose();
  legSrc.dispose();

  // 2. Sturdy fisherman's peacoat (broad rounded shoulders, slight hem weight).
  const coatSrc = sculptedBody(9, 16, 0.048, 0.214, (t, theta) => {
    const hemTuck = t < 0.08 ? 0.93 + (t / 0.08) * 0.07 : 1;
    const shoulder =
      t > 0.76 ? Math.cos(((t - 0.76) / 0.24) * (Math.PI * 0.42)) : 1;
    const w = (1.03 - 0.11 * t + 0.07 * Math.sin(t * Math.PI)) * shoulder;
    const seam =
      Math.cos(theta) > 0.86
        ? -0.003 * Math.pow((Math.cos(theta) - 0.86) / 0.14, 2)
        : 0;
    return { rx: (0.064 * w + seam) * hemTuck, rz: 0.077 * w * hemTuck };
  });
  parts.push(
    finishPart(coatSrc, (x, y, z, out) => {
      const t = THREE.MathUtils.clamp((y - 0.048) / 0.166, 0, 1);
      if (t < 0.35) out.copy(coatDeep).lerp(coatMid, t / 0.35);
      else out.copy(coatMid).lerp(coatTop, (t - 0.35) / 0.65);
      if (t > 0.86) out.multiplyScalar(0.94 - 0.1 * ((t - 0.86) / 0.14));
      if (x > 0.048 && Math.abs(z) < 0.012) out.multiplyScalar(0.92);
    })
  );
  coatSrc.dispose();

  // Two chunky wooden peacoat buttons along the front placket.
  const btnSrc = unitSphere(7, 5);
  for (const by of [0.122, 0.158]) {
    parts.push(
      finishPart(btnSrc, vShade(0x8a5b32, 0xdba567, -1, 1), {
        pos: [0.062, by, 0.011],
        scale: [0.007, 0.0085, 0.0085],
      })
    );
  }
  btnSrc.dispose();

  // 3. Cozy oatmeal-cream rolled knit collar / scarf + neatly tucked chest tab.
  const scarfSrc = new THREE.TorusGeometry(0.05, 0.019, 7, 16);
  scarfSrc.rotateX(Math.PI / 2);
  const sp = scarfSrc.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    const rib = 1 + 0.04 * Math.cos(Math.atan2(z, x) * 14);
    sp.setXYZ(i, x * 0.94 * rib, y * 1.06, z * 1.08 * rib);
  }
  const scHi = new THREE.Color(0xf8edd8);
  const scLo = new THREE.Color(0xd5c2a3);
  parts.push(
    finishPart(
      scarfSrc,
      (x, y, z, out) => {
        const rib = 0.96 + 0.05 * Math.cos(Math.atan2(z, x) * 14);
        const t = THREE.MathUtils.clamp((y + 0.02) / 0.04, 0, 1);
        out.copy(scLo).lerp(scHi, t).multiplyScalar(rib);
      },
      { pos: [0.002, 0.214, 0] }
    )
  );
  scarfSrc.dispose();

  const tabSrc = unitSphere(8, 6);
  parts.push(
    finishPart(tabSrc, vShade(0xd2bfa0, 0xf6ead3, -1, 1), {
      pos: [0.056, 0.186, 0.021],
      rot: [0.1, 0.24, -0.08],
      scale: [0.009, 0.025, 0.018],
    })
  );
  tabSrc.dispose();

  // 4. Sculpted peacoat sleeves nestled cleanly into the shoulders + cuffs + hands.
  const armSrc = new THREE.CapsuleGeometry(0.019, 0.046, 4, 8);
  const cuffSrc = new THREE.CylinderGeometry(0.021, 0.022, 0.014, 9);
  const handSrc = unitSphere(8, 6);
  for (const sz of [-1, 1]) {
    const rot: [number, number, number] = [sz * 0.24, 0, 0.09];
    parts.push(
      finishPart(armSrc, vShade(0x3a5584, 0x5d80b6, -0.036, 0.036), {
        pos: [0.006, 0.142, sz * 0.065],
        rot,
      }),
      finishPart(cuffSrc, vShade(0x2e456e, 0x47689e, -0.007, 0.007), {
        pos: [0.01, 0.112, sz * 0.074],
        rot,
      }),
      finishPart(handSrc, vShade(0xdba97c, 0xf7cda2, -1, 1), {
        pos: [0.012, 0.098, sz * 0.077],
        scale: [0.0155, 0.0165, 0.015],
      })
    );
  }
  armSrc.dispose();
  cuffSrc.dispose();
  handSrc.dispose();

  // 5. Warm faceless clay head + chestnut hair peeking at nape & temples.
  parts.push(makeHead(0.278, 0.058, 0.06, 0.057));

  const hairSrc = unitSphere(12, 8);
  const hp = hairSrc.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i);
    const z = hp.getZ(i);
    if (x > 0.1) x = 0.1 + (x - 0.1) * 0.2;
    if (y < -0.52) y = -0.52 + (y + 0.52) * 0.28;
    hp.setXYZ(i, x, y, z);
  }
  parts.push(
    finishPart(hairSrc, vShade(0x4b2c16, 0x764a29, -0.7, 0.7), {
      pos: [-0.011, 0.281, 0],
      scale: [0.058, 0.053, 0.059],
    })
  );
  hairSrc.dispose();

  // 6. Snug Fisherman's Beanie (watch cap): ribbed folded cuff + cozy dome
  //    sharing the exact jaunty backward tilt (+rotZ).
  const beanieTilt = 0.24;
  const beaniePos: [number, number, number] = [-0.006, 0.307, 0];

  const cuffHatSrc = new THREE.TorusGeometry(0.054, 0.0125, 7, 20);
  cuffHatSrc.rotateX(Math.PI / 2);
  const cp = cuffHatSrc.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
    const rib = 1 + 0.055 * Math.cos(Math.atan2(z, x) * 16);
    cp.setXYZ(i, x * 1.02 * rib, y * 1.48, z * 0.99 * rib);
  }
  const hatLo = new THREE.Color(0x355284);
  const hatHi = new THREE.Color(0x5d82bc);
  parts.push(
    finishPart(
      cuffHatSrc,
      (x, y, z, out) => {
        const rib = 0.91 + 0.12 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 16));
        const t = THREE.MathUtils.clamp((y + 0.018) / 0.036, 0, 1);
        out.copy(hatLo).lerp(hatHi, t).multiplyScalar(rib);
      },
      { pos: beaniePos, rot: [0, 0, beanieTilt] }
    )
  );
  cuffHatSrc.dispose();

  const domeSrc = unitSphere(18, 9);
  const dp = domeSrc.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < dp.count; i++) {
    const nx = dp.getX(i), ny = dp.getY(i), nz = dp.getZ(i);
    const h = Math.max(0, (ny + 0.22) / 1.22);
    const rib = 1 + 0.048 * Math.cos(Math.atan2(nz, nx) * 16) * Math.sin(h * Math.PI);
    const rScale = (0.96 - 0.14 * h * h) * rib;
    const crownY = ny < -0.22 ? -0.012 : Math.pow(h, 0.86) * 0.066;
    dp.setXYZ(i, nx * 0.057 * rScale - 0.008 * h * h, crownY, nz * 0.055 * rScale);
  }
  const domeLo = new THREE.Color(0x2d4978);
  const domeHi = new THREE.Color(0x557ab4);
  parts.push(
    finishPart(
      domeSrc,
      (x, y, z, out) => {
        const h = THREE.MathUtils.clamp(y / 0.066, 0, 1);
        const rib =
          0.91 + 0.11 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 16)) * Math.sin(h * Math.PI);
        out.copy(domeLo).lerp(domeHi, Math.pow(h, 0.7)).multiplyScalar(rib);
      },
      { pos: beaniePos, rot: [0, 0, beanieTilt] }
    )
  );
  domeSrc.dispose();

  return bakeCast(parts);
}

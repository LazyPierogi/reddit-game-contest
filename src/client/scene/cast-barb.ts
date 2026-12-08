// Barb (the miller): cinched honey-ochre pleated dress, cream linen miller's
// apron with waist sash & back bow, puffed sleeves, dainty shoes, and sleek
// parted chestnut hair gathered into a plump twisted high-back bun wrapped
// with a warm rose-coral ribbon & mini bow.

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

export function buildBarbGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const dressMid = new THREE.Color(PALETTE.barb); // 0xd18a3a
  const dressDeep = new THREE.Color(0xa66220);
  const dressLight = new THREE.Color(0xeeae5a);

  // 1. Dainty grounded shoes peeking beneath the flared skirt.
  const shoeSrc = unitSphere(8, 5);
  for (const sz of [-1, 1]) {
    parts.push(
      finishPart(shoeSrc, vShade(0x3a2417, 0x64412b, -1, 1), {
        pos: [0.016, 0.014, sz * 0.025],
        scale: [0.028, 0.015, 0.019],
      })
    );
  }
  shoeSrc.dispose();

  // 2. Cinched-waist flared pleated A-line dress.
  const dressY0 = 0.016;
  const dressY1 = 0.21;
  const dressRadius = (t: number, theta: number) => {
    if (t < 0.63) {
      const s = t / 0.63;
      const flare = Math.pow(1 - s, 1.25);
      const hemRoll = t < 0.05 ? 0.94 + (t / 0.05) * 0.06 : 1;
      const pleat = 1 + 0.048 * Math.cos(theta * 8) * Math.pow(1 - s, 0.85);
      return {
        rx: (0.042 + 0.048 * flare) * hemRoll * pleat,
        rz: (0.048 + 0.046 * flare) * hemRoll * pleat,
      };
    }
    const b = (t - 0.63) / 0.37;
    const chest = Math.sin(b * Math.PI);
    const neckTuck =
      b > 0.78 ? Math.cos(((b - 0.78) / 0.22) * (Math.PI * 0.45)) : 1;
    return {
      rx: (0.042 + 0.011 * chest) * neckTuck,
      rz: (0.048 + 0.013 * chest) * neckTuck,
    };
  };

  const dressSrc = sculptedBody(11, 20, dressY0, dressY1, dressRadius);
  parts.push(
    finishPart(dressSrc, (x, y, z, out) => {
      const t = THREE.MathUtils.clamp((y - dressY0) / (dressY1 - dressY0), 0, 1);
      const pleat = t < 0.63 ? Math.cos(Math.atan2(z, x) * 8) * (1 - t / 0.63) : 0;
      if (t < 0.63) {
        out.copy(dressDeep).lerp(dressMid, 0.35 + 0.65 * (t / 0.63));
        out.lerp(dressLight, Math.max(0, pleat) * 0.36);
        if (pleat < 0) out.multiplyScalar(1 + pleat * 0.14);
      } else {
        out.copy(dressMid).lerp(dressLight, ((t - 0.63) / 0.37) * 0.55);
      }
      const waistDist = Math.abs(t - 0.63);
      if (waistDist < 0.08) out.multiplyScalar(0.9 + (waistDist / 0.08) * 0.1);
    })
  );
  dressSrc.dispose();

  const collarSrc = new THREE.TorusGeometry(0.035, 0.0095, 6, 14);
  collarSrc.rotateX(Math.PI / 2);
  parts.push(
    finishPart(collarSrc, vShade(0xe0cea9, 0xfbf2de, -0.01, 0.01), {
      pos: [0, 0.208, 0],
    })
  );
  collarSrc.dispose();

  // 3. Cream linen miller's apron: smoothly hugging front panel + sash + back bow.
  const apronPos: number[] = [];
  const apronIdx: number[] = [];
  const aRings = 7, aCols = 8, aRow = aCols + 1;
  const apronY0 = 0.036, apronY1 = 0.194;
  for (let iy = 0; iy <= aRings; iy++) {
    const f = iy / aRings;
    const y = apronY0 + (apronY1 - apronY0) * f;
    const tDress = (y - dressY0) / (dressY1 - dressY0);
    const hemSoft = f < 0.16 ? 0.88 + (f / 0.16) * 0.12 : 1;
    const maxAng =
      tDress > 0.65 ? 0.48 : (0.74 - 0.12 * Math.max(0, tDress - 0.2)) * hemSoft;
    for (let ic = 0; ic <= aCols; ic++) {
      const u = (ic / aCols) * 2 - 1;
      const theta = u * maxAng;
      const { rx, rz } = dressRadius(tDress, theta);
      const edgeTaper = Math.sin(Math.min(1, Math.max(0.08, f)) * Math.PI * 0.92);
      const lift = (0.002 + 0.006 * edgeTaper) * (1 - 0.35 * u * u);
      apronPos.push(Math.cos(theta) * (rx + lift), y, Math.sin(theta) * (rz + lift));
    }
  }
  for (let iy = 0; iy < aRings; iy++) {
    for (let ic = 0; ic < aCols; ic++) {
      const a = iy * aRow + ic;
      const b = a + aRow;
      apronIdx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const apronSrc = new THREE.BufferGeometry();
  apronSrc.setAttribute('position', new THREE.Float32BufferAttribute(apronPos, 3));
  apronSrc.setIndex(apronIdx);
  parts.push(finishPart(apronSrc, vShade(0xe2d3b5, 0xfcf4e2, apronY0, apronY1)));
  apronSrc.dispose();

  const sashSrc = new THREE.TorusGeometry(0.048, 0.01, 6, 16);
  sashSrc.rotateX(Math.PI / 2);
  parts.push(
    finishPart(sashSrc, vShade(0xdecba7, 0xfbf2de, -0.011, 0.011), {
      pos: [0, 0.139, 0],
      scale: [0.95, 1.08, 1.08],
    })
  );
  sashSrc.dispose();

  const bowSrc = unitSphere(8, 6);
  parts.push(
    finishPart(bowSrc, vShade(0xdac6a1, 0xfaf0dc, -1, 1), {
      pos: [-0.05, 0.14, 0],
      scale: [0.013, 0.012, 0.014],
    })
  );
  for (const sz of [-1, 1]) {
    parts.push(
      finishPart(bowSrc, vShade(0xdecba8, 0xfcf4e3, -1, 1), {
        pos: [-0.056, 0.144, sz * 0.022],
        rot: [sz * 0.24, sz * 0.42, 0.15],
        scale: [0.012, 0.0135, 0.022],
      }),
      finishPart(bowSrc, vShade(0xd8c49f, 0xf5e9d1, -1, 1), {
        pos: [-0.059, 0.116, sz * 0.013],
        rot: [sz * 0.16, 0, 0.26],
        scale: [0.0075, 0.025, 0.011],
      })
    );
  }
  bowSrc.dispose();

  // 4. Softly tucked puffed golden sleeves + slender arms + dainty hands.
  const puffSrc = unitSphere(8, 6);
  const foreSrc = new THREE.CapsuleGeometry(0.013, 0.046, 4, 8);
  const handSrc = unitSphere(7, 5);
  for (const sz of [-1, 1]) {
    parts.push(
      finishPart(puffSrc, vShade(0xb56e26, 0xedb25e, -1, 1), {
        pos: [0.002, 0.184, sz * 0.052],
        scale: [0.021, 0.021, 0.02],
      }),
      finishPart(foreSrc, vShade(0xc0792f, 0xe5a24d, -0.032, 0.032), {
        pos: [0.017, 0.15, sz * 0.054],
        rot: [sz * 0.22, 0, -0.44],
      }),
      finishPart(handSrc, vShade(0xdda97d, 0xf7cda2, -1, 1), {
        pos: [0.034, 0.129, sz * 0.047],
        scale: [0.0135, 0.0145, 0.0135],
      })
    );
  }
  puffSrc.dispose();
  foreSrc.dispose();
  handSrc.dispose();

  // 5. Dainty warm faceless clay head.
  parts.push(makeHead(0.268, 0.054, 0.056, 0.054));

  // 6. Sleek sculpted chestnut tied-up hair: continuous parted forehead sweep
  //    + plump twisted high-back bun (koczek) + warm rose-coral ribbon & bow.
  const hairDeep = new THREE.Color(0x522a15);
  const hairMid = new THREE.Color(0x824826);
  const hairLight = new THREE.Color(0xb06a3c);

  const capSrc = unitSphere(16, 11);
  const hcp = capSrc.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < hcp.count; i++) {
    let nx = hcp.getX(i);
    const ny = hcp.getY(i);
    const nz = hcp.getZ(i);
    const faceZone = nx > 0.06 ? (nx - 0.06) / 0.94 : 0;
    const partArch = 0.2 + 0.32 * Math.abs(nz) - 0.16 * nz * nz;
    if (faceZone > 0 && ny < partArch) {
      const pull = Math.min(1, (partArch - ny) / 0.5);
      nx -= faceZone * pull * 0.66;
    }
    const wave = 1 + 0.02 * Math.sin(nz * 10 + ny * 4);
    const backSweep = nx < 0 ? 1.07 : 1.0;
    hcp.setXYZ(i, nx * 0.059 * backSweep * wave, ny * 0.059 * wave, nz * 0.06 * wave);
  }
  parts.push(
    finishPart(
      capSrc,
      (x, y, z, out) => {
        const h = THREE.MathUtils.clamp((y + 0.055) / 0.115, 0, 1);
        const wave = 0.96 + 0.06 * Math.sin(z * 130 + y * 50);
        const partAO =
          y > 0.03 && x > -0.02
            ? 0.86 + 0.14 * Math.min(1, Math.abs(z) / 0.016)
            : 1;
        if (h < 0.45) out.copy(hairDeep).lerp(hairMid, h / 0.45);
        else out.copy(hairMid).lerp(hairLight, (h - 0.45) / 0.55);
        out.multiplyScalar(wave * partAO);
      },
      { pos: [-0.005, 0.275, 0] }
    )
  );
  capSrc.dispose();

  const bunSrc = unitSphere(14, 10);
  const bp = bunSrc.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    const nx = bp.getX(i), ny = bp.getY(i), nz = bp.getZ(i);
    const twist = 1 + 0.065 * Math.sin(Math.atan2(ny, nz) * 4 + nx * 3.5);
    bp.setXYZ(i, nx * 0.037 * twist, ny * 0.041 * twist, nz * 0.043 * twist);
  }
  parts.push(
    finishPart(
      bunSrc,
      (x, y, z, out) => {
        const ridge = 0.92 + 0.13 * (0.5 + 0.5 * Math.sin(Math.atan2(y, z) * 4 + x * 90));
        const h = THREE.MathUtils.clamp((y + 0.04) / 0.08, 0, 1);
        out.copy(hairDeep).lerp(hairLight, 0.28 + 0.72 * h).multiplyScalar(ridge);
      },
      { pos: [-0.064, 0.308, 0], rot: [0, 0, -0.34] }
    )
  );
  bunSrc.dispose();

  const ribRingSrc = new THREE.TorusGeometry(0.031, 0.009, 7, 16);
  ribRingSrc.rotateY(Math.PI / 2);
  const ribDeep = new THREE.Color(0xb84936);
  const ribLight = new THREE.Color(0xec7e68);
  parts.push(
    finishPart(
      ribRingSrc,
      (_x, y, _z, out) => {
        out.copy(ribDeep).lerp(ribLight, THREE.MathUtils.clamp((y + 0.035) / 0.07, 0, 1));
      },
      { pos: [-0.047, 0.299, 0], rot: [0, 0, -0.34] }
    )
  );
  ribRingSrc.dispose();

  const hBowSrc = unitSphere(7, 5);
  parts.push(
    finishPart(hBowSrc, vShade(0xb84936, 0xef856e, -1, 1), {
      pos: [-0.041, 0.331, 0],
      scale: [0.009, 0.0085, 0.01],
    })
  );
  for (const sz of [-1, 1]) {
    parts.push(
      finishPart(hBowSrc, vShade(0xc04f3b, 0xf28d76, -1, 1), {
        pos: [-0.043, 0.333, sz * 0.016],
        rot: [sz * 0.28, sz * 0.25, -0.32],
        scale: [0.009, 0.011, 0.016],
      })
    );
  }
  hBowSrc.dispose();

  return bakeCast(parts);
}

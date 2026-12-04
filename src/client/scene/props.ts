// Clay props built from a few rounded primitives and one material family.
// Origin: cell centre at ground level. +z is the "front" before rotation.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { StructKind } from '../../shared/engine.ts';
import { ACTOR, LEVEL, PALETTE } from './look.ts';

export type PropSpec = {
  kind: StructKind;
  carved: boolean;
  onWater: boolean;
  /** Rotation around y, in quarter turns. */
  turn: number;
  who: string | null;
  seed: number;
};

export const propSignature = (s: PropSpec) =>
  `${s.kind}|${s.carved ? 1 : 0}|${s.onWater ? 1 : 0}|${s.turn}|${s.who ?? ''}`;

const materials = new Map<number, THREE.MeshStandardMaterial>();
const geometries = new Map<string, THREE.BufferGeometry>();

export function clay(color: number): THREE.MeshStandardMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.86,
      metalness: 0,
    });
    materials.set(color, m);
  }
  return m;
}

function geo(
  key: string,
  make: () => THREE.BufferGeometry
): THREE.BufferGeometry {
  let g = geometries.get(key);
  if (!g) {
    g = make();
    geometries.set(key, g);
  }
  return g;
}

const rbox = (w: number, h: number, d: number, r = 0.05) =>
  geo(`rb${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r));
const blob = (r: number) =>
  geo(`blob${r}`, () => new THREE.IcosahedronGeometry(r, 2));
const cyl = (rt: number, rb: number, h: number, seg = 14) =>
  geo(
    `cy${rt},${rb},${h},${seg}`,
    () => new THREE.CylinderGeometry(rt, rb, h, seg)
  );
const cone = (r: number, h: number, seg = 14) =>
  geo(`co${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
/** Triangular prism along x with the ridge on top (a gable roof). */
const prism = (r: number, len: number) =>
  geo(`pr${r},${len}`, () => {
    const g = new THREE.CylinderGeometry(r, r, len, 3, 1, false, Math.PI / 2);
    g.rotateZ(Math.PI / 2);
    return g;
  });

function part(
  g: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
  rot?: [number, number, number]
): THREE.Mesh {
  const m = new THREE.Mesh(g, clay(color));
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...children);
  return g;
}

function cracks(w: number, h: number, d: number): THREE.Object3D[] {
  // Visible crack marks say "the pickaxe works here".
  const line = rbox(0.022, h * 0.42, 0.012, 0.005);
  return [
    part(line, PALETTE.crack, -w * 0.12, h * 0.55, d / 2 + 0.004, [0, 0, 0.5]),
    part(line, PALETTE.crack, w * 0.02, h * 0.38, d / 2 + 0.004, [0, 0, -0.45]),
  ];
}

function house(roof: number, scale = 1): THREE.Group {
  const g = group(
    part(rbox(0.52, 0.36, 0.46, 0.06), PALETTE.cream, 0, 0.18, 0),
    part(prism(0.36, 0.62), roof, 0, 0.54, 0, [0, 0, 0]),
    part(rbox(0.11, 0.17, 0.03, 0.02), PALETTE.woodDark, 0.08, 0.09, 0.235),
    part(rbox(0.09, 0.08, 0.02, 0.015), PALETTE.gold, -0.12, 0.2, 0.235)
  );
  g.scale.setScalar(scale);
  return g;
}

function tree(seed: number, big = false): THREE.Group {
  const s = big ? 1.35 : 1;
  const tilt = (seed % 7) * 0.05 - 0.15;
  const g = group(
    part(cyl(0.045 * s, 0.065 * s, 0.24 * s, 8), PALETTE.trunk, 0, 0.12 * s, 0),
    part(blob(0.23 * s), big ? PALETTE.leafDark : PALETTE.leaf, 0, 0.38 * s, 0),
    part(blob(0.15 * s), PALETTE.leafDark, 0.09 * s, 0.53 * s, -0.04 * s)
  );
  if (big)
    g.add(part(blob(0.16 * s), PALETTE.leaf, -0.13 * s, 0.47 * s, 0.07 * s));
  g.rotation.set(tilt * 0.3, seed * 1.3, tilt * 0.2);
  return g;
}

function mill(big = false): THREE.Group {
  const wheel = new THREE.Group();
  wheel.name = 'wheel';
  const disc = part(cyl(0.2, 0.2, 0.05, 16), PALETTE.wood, 0, 0, 0, [
    0,
    0,
    Math.PI / 2,
  ]);
  wheel.add(disc);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    wheel.add(
      part(
        rbox(0.09, 0.07, 0.14, 0.015),
        PALETTE.woodDark,
        0,
        Math.sin(a) * 0.2,
        Math.cos(a) * 0.2,
        [a, 0, 0]
      )
    );
  }
  // The mount turns the axle toward the water (+z); the wheel spins on x.
  const mount = group(wheel);
  mount.position.set(0, 0.06, 0.3);
  mount.rotation.y = Math.PI / 2;
  const g = group(
    part(cyl(0.17, 0.21, 0.5), PALETTE.stone, 0, 0.25, 0),
    part(cone(0.25, 0.26), PALETTE.roof, 0, 0.63, 0),
    part(rbox(0.09, 0.14, 0.03, 0.02), PALETTE.woodDark, 0, 0.08, -0.2),
    mount
  );
  g.scale.setScalar(big ? 1.12 : 1);
  return g;
}

function bridge(): THREE.Group {
  const deck = group(
    part(rbox(0.5, 0.07, 0.4, 0.03), PALETTE.wood, 0, 0.13, 0),
    part(
      rbox(0.34, 0.07, 0.4, 0.03),
      PALETTE.wood,
      -0.39,
      0.07,
      0,
      [0, 0, 0.32]
    ),
    part(
      rbox(0.34, 0.07, 0.4, 0.03),
      PALETTE.wood,
      0.39,
      0.07,
      0,
      [0, 0, -0.32]
    )
  );
  for (const z of [-0.19, 0.19]) {
    deck.add(
      part(rbox(0.56, 0.035, 0.035, 0.012), PALETTE.woodDark, 0, 0.27, z)
    );
    for (const x of [-0.24, 0.24])
      deck.add(part(cyl(0.02, 0.02, 0.14, 6), PALETTE.woodDark, x, 0.2, z));
  }
  return deck;
}

function wall(carved: boolean, onWater: boolean): THREE.Group {
  const h = 0.34 - LEVEL.bed;
  const y = (0.34 + LEVEL.bed) / 2;
  if (!carved) {
    return group(
      part(rbox(1.0, h, 0.2, 0.05), PALETTE.stone, 0, y, 0),
      ...cracks(1.0, 0.34, 0.2)
    );
  }
  const side = rbox(0.32, h, 0.2, 0.05);
  const g = group(
    part(side, PALETTE.stone, -0.34, y, 0),
    part(side, PALETTE.stone, 0.34, y, 0)
  );
  if (onWater)
    g.add(part(rbox(0.46, 0.12, 0.2, 0.04), PALETTE.stoneDark, 0, 0.29, 0)); // water arch
  else
    g.add(
      part(
        rbox(0.3, 0.2, 0.03, 0.02),
        PALETTE.wood,
        -0.05,
        0.12,
        0.14,
        [0, -0.9, 0]
      )
    ); // gate leaf, open
  return g;
}

function block(carved: boolean): THREE.Group {
  const top = 0.5;
  const h = top - LEVEL.bed;
  if (!carved) {
    return group(
      part(
        rbox(0.92, h, 0.92, 0.07),
        PALETTE.stone,
        0,
        (top + LEVEL.bed) / 2,
        0
      ),
      ...cracks(0.92, top, 0.92)
    );
  }
  // Underpass along x: water and boats pass below, people walk on top.
  const side = rbox(0.92, h, 0.22, 0.06);
  return group(
    part(side, PALETTE.stone, 0, (top + LEVEL.bed) / 2, -0.35),
    part(side, PALETTE.stone, 0, (top + LEVEL.bed) / 2, 0.35),
    part(rbox(0.92, 0.2, 0.92, 0.06), PALETTE.stoneDark, 0, top - 0.1, 0)
  );
}

function spring(): THREE.Group {
  const pool = part(cyl(0.24, 0.24, 0.05, 18), PALETTE.water, 0, 0.04, 0);
  const bubble = part(blob(0.07), PALETTE.water, 0, 0.1, 0);
  bubble.name = 'bubble';
  const ring = part(
    geo('ring', () => new THREE.TorusGeometry(0.27, 0.07, 8, 20)),
    PALETTE.stone,
    0,
    0.05,
    0,
    [Math.PI / 2, 0, 0]
  );
  return group(
    ring,
    pool,
    bubble,
    part(blob(0.08), PALETTE.stoneDark, 0.3, 0.05, 0.22)
  );
}

function jetty(): THREE.Group {
  const g = group(
    part(rbox(0.42, 0.06, 0.8, 0.02), PALETTE.wood, 0, 0.09, 0.12),
    part(cyl(0.035, 0.035, 0.4, 8), PALETTE.woodDark, -0.17, -0.02, 0.46),
    part(cyl(0.035, 0.035, 0.4, 8), PALETTE.woodDark, 0.17, -0.02, 0.46),
    part(cyl(0.02, 0.02, 0.5, 6), PALETTE.woodDark, 0.15, 0.34, -0.15),
    part(blob(0.06), PALETTE.gold, 0.15, 0.62, -0.15)
  );
  return g;
}

function flag(color: number): THREE.Group {
  return group(
    part(cyl(0.012, 0.012, 0.32, 6), PALETTE.woodDark, 0.2, 0.5, -0.14),
    part(rbox(0.12, 0.07, 0.01, 0.01), color, 0.27, 0.62, -0.14)
  );
}

export const whoColor = (who: string | null) =>
  who === 'Bram' ? PALETTE.bram : PALETTE.mira;

export function buildProp(spec: PropSpec): THREE.Object3D {
  let obj: THREE.Object3D;
  switch (spec.kind) {
    case 'house':
      obj = house(PALETTE.roof);
      break;
    case 'home':
      obj = group(house(PALETTE.roof, 1.15), flag(whoColor(spec.who)));
      break;
    case 'bakery':
      obj = group(
        house(PALETTE.roofAlt, 1.1),
        part(cyl(0.09, 0.09, 0.03, 14), PALETTE.gold, 0.3, 0.3, 0.12, [
          Math.PI / 2,
          0,
          0,
        ])
      );
      break;
    case 'tree':
      obj = tree(spec.seed);
      break;
    case 'oak':
      obj = tree(spec.seed, true);
      break;
    case 'mill':
      obj = mill();
      break;
    case 'millA':
      obj = mill(true);
      break;
    case 'bridge':
      obj = bridge();
      break;
    case 'wall':
      obj = wall(spec.carved, spec.onWater);
      break;
    case 'block':
      obj = block(spec.carved);
      break;
    case 'spring':
      obj = spring();
      break;
    case 'jetty':
      obj = jetty();
      break;
  }
  const holder = new THREE.Group();
  obj.rotation.y += (spec.turn * Math.PI) / 2;
  holder.add(obj);
  return holder;
}

export function buildBoat(): THREE.Group {
  const sail = new THREE.Shape();
  sail.moveTo(0, 0);
  sail.lineTo(0, 0.34);
  sail.lineTo(0.2, 0.02);
  sail.closePath();
  const sailMesh = new THREE.Mesh(
    geo('sail', () => new THREE.ShapeGeometry(sail)),
    new THREE.MeshStandardMaterial({
      color: PALETTE.sail,
      roughness: 0.9,
      side: THREE.DoubleSide,
    })
  );
  sailMesh.position.set(-0.02, 0.08, 0);
  sailMesh.castShadow = true;
  return group(
    part(rbox(0.44, 0.12, 0.22, 0.05), PALETTE.wood, 0, 0.03, 0),
    part(cyl(0.012, 0.012, 0.42, 6), PALETTE.woodDark, -0.03, 0.26, 0),
    part(blob(0.035), PALETTE.gold, 0.16, 0.12, 0),
    sailMesh
  );
}

export function buildWalker(color: number): THREE.Group {
  const g = group(
    part(
      geo('body', () => new THREE.CapsuleGeometry(0.07, 0.11, 4, 10)),
      color,
      0,
      0.14,
      0
    ),
    part(blob(0.065), PALETTE.cream, 0, 0.31, 0)
  );
  g.scale.setScalar(ACTOR.walkerScale); // readable on a phone next to houses
  return g;
}

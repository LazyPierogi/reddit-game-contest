// Pooled single-draw-call instanced particle effects & sculpted geometries for
// the victory celebration: clay petals/confetti, sunlit motes, chimney smoke,
// and goal-landmark lookup. Zero per-frame heap allocations.

import * as THREE from 'three';
import {
  findStruct,
  flowDistances,
  HOUSES,
  neighbors,
  parseCell,
  type Board,
  type Goal,
} from '../../shared/engine.ts';

const MAX_CONFETTI = 110;
const MAX_MOTES = 36;
const MAX_SMOKE = 36;

const CONFETTI_COLORS = [
  0xdf6d3c, // terracotta roof
  0xf3c14b, // honey gold
  0xfff3d8, // warm butter cream
  0x84b247, // sunlit meadow sage
  0x55bfd0, // turquoise river
  0xe4573d, // coral berry
];

type ConfettiP = {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  flutter: number;
  phase: number;
  size: number;
};

type MoteP = {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  phase: number;
};

type SmokeP = {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  maxScale: number;
};

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** Plump, soft-beveled 5-pointed sculpted polymer-clay star geometry. */
export function createStarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  const outerR = 0.24;
  const innerR = 0.115;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.082,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 3,
  });
  g.center();
  g.computeVertexNormals();
  return g;
}

/** Soft feathered sunlit ripple shader material (zero hard ring edges). */
export function createSunRippleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xffe08a) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float center = mix(0.12, 0.82, uProgress);
        float width = mix(0.11, 0.16, uProgress);
        float band = exp(-pow((r - center) / width, 2.0));
        float edge = 1.0 - smoothstep(0.75, 1.0, r);
        float a = band * edge * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
}

/** Soft rounded clay petal / pennant tile for instanced confetti. */
function createConfettiGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.068);
  shape.quadraticCurveTo(0.056, 0.02, 0.044, -0.054);
  shape.quadraticCurveTo(0, -0.072, -0.044, -0.054);
  shape.quadraticCurveTo(-0.056, 0.02, 0, 0.068);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 1,
    curveSegments: 3,
  });
  g.center();
  g.computeVertexNormals();
  return g;
}

/** Finds the board cells that visually represent a completed goal. */
export function goalLandmarkCells(board: Board, goal: Goal): number[] {
  const n = board.size;
  const flowing = flowDistances(board);
  switch (goal.type) {
    case 'boat':
      return findStruct(board, new Set(['jetty']));
    case 'mill':
      return findStruct(board, new Set(['millA', 'mill'])).filter((m) =>
        neighbors(n, m).some((nb) => flowing.has(nb))
      );
    case 'walk':
      return [parseCell(goal.to, n)];
    case 'sheep':
      return [parseCell(goal.to, n)];
    case 'houses': {
      const seed = parseCell(goal.home, n);
      const comp = [seed];
      const seen = new Set([seed]);
      for (let h = 0; h < comp.length; h++) {
        for (const nb of neighbors(n, comp[h]!)) {
          const s = board.cells[nb]?.struct;
          if (!seen.has(nb) && s && HOUSES.has(s)) {
            seen.add(nb);
            comp.push(nb);
          }
        }
      }
      return comp;
    }
    case 'forest': {
      const seen = new Set<number>();
      let best: number[] = [];
      for (let i = 0; i < board.cells.length; i++) {
        if (seen.has(i) || board.cells[i]?.struct !== 'tree') continue;
        const comp = [i];
        seen.add(i);
        for (let h = 0; h < comp.length; h++) {
          for (const nb of neighbors(n, comp[h]!)) {
            if (!seen.has(nb) && board.cells[nb]?.struct === 'tree') {
              seen.add(nb);
              comp.push(nb);
            }
          }
        }
        if (comp.length > best.length) best = comp;
      }
      return best;
    }
    case 'riverside':
      return findStruct(board, HOUSES).filter((h) =>
        neighbors(n, h).some((nb) => flowing.has(nb))
      );
  }
}

/** Pooled instanced particle layers: 3 draw calls peak, 0 when idle. */
export class CelebrationParticles {
  readonly group = new THREE.Group();
  private readonly confettiMesh: THREE.InstancedMesh;
  private readonly moteMesh: THREE.InstancedMesh;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly confetti: ConfettiP[] = [];
  private readonly motes: MoteP[] = [];
  private readonly smoke: SmokeP[] = [];
  private smokeTimer = 0;
  private moteTimer = 0;

  constructor() {
    const confettiMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0,
      emissive: 0x3b2410,
      emissiveIntensity: 0.08,
    });
    this.confettiMesh = new THREE.InstancedMesh(
      createConfettiGeometry(),
      confettiMat,
      MAX_CONFETTI
    );
    this.confettiMesh.frustumCulled = false;
    for (let i = 0; i < MAX_CONFETTI; i++) {
      _color.setHex(CONFETTI_COLORS[i % CONFETTI_COLORS.length]!);
      this.confettiMesh.setColorAt(i, _color);
      this.confetti.push({
        active: false, age: 0, life: 1, x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0,
        vrx: 0, vry: 0, vrz: 0, flutter: 5, phase: 0, size: 1,
      });
    }
    if (this.confettiMesh.instanceColor)
      this.confettiMesh.instanceColor.needsUpdate = true;
    this.confettiMesh.count = 0;
    this.confettiMesh.visible = false;

    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xffebb0,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.moteMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.038, 0),
      moteMat,
      MAX_MOTES
    );
    this.moteMesh.frustumCulled = false;
    this.moteMesh.count = 0;
    this.moteMesh.visible = false;
    this.moteMesh.renderOrder = 6;
    for (let i = 0; i < MAX_MOTES; i++) {
      this.motes.push({
        active: false, age: 0, life: 1, x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0, size: 1, phase: 0,
      });
    }

    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xfff8ec,
      roughness: 0.94,
      metalness: 0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.09, 1),
      smokeMat,
      MAX_SMOKE
    );
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.count = 0;
    this.smokeMesh.visible = false;
    this.smokeMesh.renderOrder = 5;
    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smoke.push({
        active: false, age: 0, life: 1, x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0, phase: 0, maxScale: 1,
      });
    }

    this.group.add(this.smokeMesh, this.confettiMesh, this.moteMesh);
  }

  clear(): void {
    this.smokeTimer = 0;
    this.moteTimer = 0;
    for (const c of this.confetti) c.active = false;
    for (const m of this.motes) m.active = false;
    for (const s of this.smoke) s.active = false;
    this.confettiMesh.count = 0;
    this.confettiMesh.visible = false;
    this.moteMesh.count = 0;
    this.moteMesh.visible = false;
    this.smokeMesh.count = 0;
    this.smokeMesh.visible = false;
  }

  spawnConfetti(boardSize: number, count: number, boost: number): void {
    const spread = boardSize * 0.38;
    let spawned = 0;
    for (let i = 0; i < this.confetti.length && spawned < count; i++) {
      const p = this.confetti[i]!;
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      const outSpeed = (0.85 + Math.random() * 1.75) * boost;
      p.active = true;
      p.age = 0;
      p.life = 2.1 + Math.random() * 1.15;
      p.x = Math.cos(angle) * r;
      p.y = 0.55 + Math.random() * 0.55;
      p.z = Math.sin(angle) * r;
      p.vx = Math.cos(angle) * outSpeed + (Math.random() - 0.5) * 0.5;
      p.vy = (2.8 + Math.random() * 2.2) * boost;
      p.vz = Math.sin(angle) * outSpeed + (Math.random() - 0.5) * 0.5;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 8;
      p.vry = (Math.random() - 0.5) * 8;
      p.vrz = (Math.random() - 0.5) * 6;
      p.flutter = 4.2 + Math.random() * 3.5;
      p.phase = Math.random() * Math.PI * 2;
      p.size = 0.78 + Math.random() * 0.58;
      spawned += 1;
    }
  }

  spawnMotes(
    cx: number,
    cy: number,
    cz: number,
    count: number,
    spread: number
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.motes.length && spawned < count; i++) {
      const m = this.motes[i]!;
      if (m.active) continue;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      m.active = true;
      m.age = 0;
      m.life = 1.6 + Math.random() * 1.4;
      m.x = cx + Math.cos(a) * r;
      m.y = cy + (Math.random() - 0.3) * 0.5;
      m.z = cz + Math.sin(a) * r;
      m.vx = Math.cos(a) * (0.12 + Math.random() * 0.25);
      m.vy = 0.35 + Math.random() * 0.55;
      m.vz = Math.sin(a) * (0.12 + Math.random() * 0.25);
      m.size = 0.65 + Math.random() * 0.7;
      m.phase = Math.random() * Math.PI * 2;
      spawned += 1;
    }
  }

  spawnSmoke(origin: THREE.Vector3, ageOffset = 0): void {
    for (let i = 0; i < this.smoke.length; i++) {
      const p = this.smoke[i]!;
      if (p.active) continue;
      p.active = true;
      p.age = ageOffset;
      p.life = 2.6 + Math.random() * 0.8;
      p.x = origin.x + (Math.random() - 0.5) * 0.03;
      p.y = origin.y + 0.03;
      p.z = origin.z + (Math.random() - 0.5) * 0.03;
      p.vx = 0.08 + Math.random() * 0.06;
      p.vy = 0.26 + Math.random() * 0.08;
      p.vz = -0.05 + (Math.random() - 0.5) * 0.06;
      p.phase = Math.random() * Math.PI * 2;
      p.maxScale = 0.95 + Math.random() * 0.45;
      return;
    }
  }

  tick(
    dt: number,
    elapsed: number,
    boardSize: number,
    chimneys: readonly THREE.Vector3[],
    isPerfect: boolean,
    reduced: boolean
  ): void {
    this.tickConfetti(dt);
    this.tickMotes(dt, elapsed, boardSize, isPerfect, reduced);
    this.tickSmoke(dt, chimneys, reduced);
  }

  private tickConfetti(dt: number): void {
    const drag = Math.exp(-1.95 * dt);
    const vDrag = Math.exp(-1.25 * dt);
    let count = 0;
    for (let i = 0; i < this.confetti.length; i++) {
      const p = this.confetti[i]!;
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life || p.y < -0.25) {
        p.active = false;
        continue;
      }
      p.vx *= drag;
      p.vz *= drag;
      p.vy = Math.max(-0.95, p.vy * vDrag - 3.6 * dt);
      p.x += (p.vx + Math.sin(p.age * p.flutter + p.phase) * 0.35) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + Math.cos(p.age * p.flutter * 0.8 + p.phase) * 0.25) * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      const u = p.age / p.life;
      const s =
        p.size *
        Math.min(1, p.age / 0.12) *
        Math.max(0.001, u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      this.confettiMesh.setMatrixAt(count++, _dummy.matrix);
    }
    this.confettiMesh.count = count;
    this.confettiMesh.visible = count > 0;
    if (count > 0) this.confettiMesh.instanceMatrix.needsUpdate = true;
  }

  private tickMotes(
    dt: number,
    t: number,
    boardSize: number,
    isPerfect: boolean,
    reduced: boolean
  ): void {
    if (!reduced) {
      this.moteTimer += dt;
      if (this.moteTimer >= (isPerfect ? 0.24 : 0.42)) {
        this.moteTimer = 0;
        const half = boardSize * 0.44;
        this.spawnMotes(
          (Math.random() - 0.5) * half * 2,
          0.35 + Math.random() * 0.5,
          (Math.random() - 0.5) * half * 2,
          1,
          0.1
        );
      }
    }
    let count = 0;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i]!;
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.life) {
        m.active = false;
        continue;
      }
      m.x += (m.vx + Math.sin(t * 2.2 + m.phase) * 0.12) * dt;
      m.y += m.vy * dt;
      m.z += (m.vz + Math.cos(t * 1.9 + m.phase) * 0.12) * dt;
      const env = Math.sin((m.age / m.life) * Math.PI);
      const twinkle = 0.72 + 0.28 * Math.sin(t * 8 + m.phase);
      _dummy.position.set(m.x, m.y, m.z);
      _dummy.rotation.set(t * 1.4 + m.phase, t * 2.1, 0);
      _dummy.scale.setScalar(Math.max(0.001, m.size * env * twinkle));
      _dummy.updateMatrix();
      this.moteMesh.setMatrixAt(count++, _dummy.matrix);
    }
    this.moteMesh.count = count;
    this.moteMesh.visible = count > 0;
    if (count > 0) this.moteMesh.instanceMatrix.needsUpdate = true;
  }

  private tickSmoke(
    dt: number,
    chimneys: readonly THREE.Vector3[],
    reduced: boolean
  ): void {
    if (chimneys.length > 0) {
      this.smokeTimer += dt;
      if (this.smokeTimer >= (reduced ? 0.95 : 0.46)) {
        this.smokeTimer = 0;
        for (let i = 0; i < chimneys.length; i++) {
          if (Math.random() < 0.72) this.spawnSmoke(chimneys[i]!);
        }
      }
    }
    let count = 0;
    for (let i = 0; i < this.smoke.length; i++) {
      const p = this.smoke[i]!;
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const u = p.age / p.life;
      p.x += (p.vx + Math.sin(p.age * 2.1 + p.phase) * 0.045) * dt;
      p.y += p.vy * (1 - u * 0.35) * dt;
      p.z += (p.vz + Math.cos(p.age * 1.8 + p.phase) * 0.045) * dt;
      const grow = Math.min(1, u / 0.28);
      const shrink = u > 0.58 ? 1 - (u - 0.58) / 0.42 : 1;
      const s =
        p.maxScale *
        (0.35 + 0.65 * easeOutCubic(grow)) *
        Math.max(0.001, shrink * shrink);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.phase, p.age * 0.5, 0);
      _dummy.scale.set(s * 1.08, s * 0.92, s);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(count++, _dummy.matrix);
    }
    this.smokeMesh.count = count;
    this.smokeMesh.visible = count > 0;
    if (count > 0) this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.confettiMesh, this.moteMesh, this.smokeMesh]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

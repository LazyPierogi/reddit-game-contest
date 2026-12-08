// Victory celebration choreography for the 3D diorama:
// - Radial polymer-clay squash-and-stretch wave across every board prop
// - Goal-anchored sculpted 3D golden clay stars synced with UI star pops
// - Joyful walker hops/twirls, buoyant boat bob, warm hearth windows,
//   studio golden-hour glow swell, and pooled particle layers (celebration-fx.ts)

import * as THREE from 'three';
import type { Board, Puzzle, Result } from '../../shared/engine.ts';
import {
  CelebrationParticles,
  createStarGeometry,
  createSunRippleMaterial,
  goalLandmarkCells,
} from './celebration-fx.ts';
import { setWindowGlow } from './props.ts';

const MAX_STARS = 3;

type StarP = {
  active: boolean;
  goalIndex: number;
  delay: number;
  fired: boolean;
  x: number;
  y0: number;
  z: number;
  cells: number[];
};

type PropBounce = {
  obj: THREE.Object3D;
  delay: number;
  dur: number;
  amp: number;
  elapsed: number;
};

type ActorRest = {
  obj: THREE.Object3D;
  kind: 'walker' | 'boat';
  y0: number;
  rotY0: number;
  sx0: number;
  sy0: number;
  sz0: number;
  phase: number;
};

export type CelebrationOptions = {
  board: Board;
  puzzle: Puzzle;
  result: Result;
  props: Map<number, { obj: THREE.Object3D }>;
  actors: THREE.Group;
  cellPosition: (i: number, y?: number) => THREE.Vector3;
  getAzimuth: () => number;
  reducedMotion: boolean;
  onGoalBeat?: ((index: number) => void) | undefined;
  onGlow?: ((level: number) => void) | undefined;
};

const _dummy = new THREE.Object3D();
const easeOutBack = (t: number) =>
  1 + 2.5 * (t - 1) ** 3 + 1.5 * (t - 1) ** 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export class CelebrationController {
  readonly group = new THREE.Group();
  private built = false;
  private active = false;
  private reduced = false;
  private isPerfect = false;
  private boardSize = 5;
  private elapsed = 0;
  private mainBeatFired = false;
  private wave2Fired = false;
  private actorsHopping = false;

  private onGoalBeat: ((index: number) => void) | null = null;
  private onGlow: ((level: number) => void) | null = null;
  private getAzimuth: () => number = () => 0;
  private propsRef: Map<number, { obj: THREE.Object3D }> | null = null;

  private starMesh!: THREE.InstancedMesh;
  private ringMesh!: THREE.Mesh;
  private ringMat!: THREE.ShaderMaterial;
  private fx!: CelebrationParticles;

  private stars: StarP[] = [];
  private chimneys: THREE.Vector3[] = [];
  private bounces: PropBounce[] = [];
  private actorRest: ActorRest[] = [];

  constructor() {
    this.group.name = 'celebration';
    this.group.visible = false;
  }

  get isActive(): boolean {
    return this.active;
  }

  /** True while board props themselves are bouncing (first ~1.5s of victory). */
  get hasPropAnim(): boolean {
    return this.active && this.bounces.length > 0;
  }

  /** True while shadow-casting objects (props or hopping actors) are moving. */
  get needsShadowUpdate(): boolean {
    return (
      this.active &&
      (this.bounces.length > 0 || this.elapsed < 2.2 || this.actorsHopping)
    );
  }

  /** Lazily builds GPU resources once on the first victory. */
  private ensureBuilt(): void {
    if (this.built) return;
    this.built = true;

    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffd25a,
      roughness: 0.38,
      metalness: 0.16,
      emissive: 0xd4851c,
      emissiveIntensity: 0.34,
    });
    this.starMesh = new THREE.InstancedMesh(
      createStarGeometry(),
      starMat,
      MAX_STARS
    );
    this.starMesh.frustumCulled = false;
    this.starMesh.count = 0;
    this.starMesh.visible = false;

    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = createSunRippleMaterial();
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.position.y = 0.065;
    this.ringMesh.renderOrder = 4;
    this.ringMesh.visible = false;

    this.fx = new CelebrationParticles();
    this.group.add(this.ringMesh, this.fx.group, this.starMesh);
  }

  /** Starts the victory celebration choreography for a solved board. */
  play(opts: CelebrationOptions): void {
    this.stop();
    this.ensureBuilt();

    this.active = true;
    this.reduced = opts.reducedMotion;
    this.boardSize = opts.board.size;
    const starCount = opts.result.stars.filter(Boolean).length;
    this.isPerfect = opts.result.main && starCount === opts.result.stars.length;
    this.elapsed = 0;
    this.mainBeatFired = false;
    this.wave2Fired = false;
    this.actorsHopping = false;
    this.onGoalBeat = opts.onGoalBeat ?? null;
    this.onGlow = opts.onGlow ?? null;
    this.getAzimuth = opts.getAzimuth;
    this.propsRef = opts.props;
    this.group.visible = true;
    this.ringMesh.scale.setScalar(this.boardSize * 1.65);

    // Collect every chimney flue mouth in board-local space.
    this.chimneys = [];
    opts.props.forEach(({ obj }) => {
      const flue = obj.userData.chimney as THREE.Vector3 | undefined;
      if (flue) {
        this.chimneys.push(
          new THREE.Vector3(
            obj.position.x + flue.x,
            obj.position.y + flue.y,
            obj.position.z + flue.z
          )
        );
      }
    });

    // Capture resting actor transforms so victory hops/twirls restore cleanly.
    this.actorRest = [];
    opts.actors.children.forEach((obj, idx) => {
      const kind: 'walker' | 'boat' =
        obj.userData.actorKind === 'boat' ? 'boat' : 'walker';
      this.actorRest.push({
        obj,
        kind,
        y0: obj.position.y,
        rotY0: obj.rotation.y,
        sx0: obj.scale.x,
        sy0: obj.scale.y,
        sz0: obj.scale.z,
        phase: idx * 0.65,
      });
    });

    // Radial polymer-clay breath wave across every prop.
    this.bounces = [];
    if (!this.reduced) {
      const amp = this.isPerfect ? 0.145 : 0.095;
      opts.props.forEach(({ obj }) => {
        const dist = Math.hypot(obj.position.x, obj.position.z);
        this.bounces.push({
          obj,
          delay: dist * 0.072,
          dur: 0.56,
          amp,
          elapsed: 0,
        });
      });
    }

    // Staggered 3D golden clay stars above each earned bonus goal's landmark.
    this.stars = [];
    let earnedOrder = 0;
    opts.puzzle.stars.forEach((goal, k) => {
      if (!opts.result.stars[k]) return;
      const cells = goalLandmarkCells(opts.board, goal);
      const center = new THREE.Vector3();
      if (cells.length > 0) {
        for (const c of cells) center.add(opts.cellPosition(c, 0));
        center.divideScalar(cells.length);
      }
      const offsetAngle = earnedOrder * 2.1;
      const spread = cells.length === 0 ? 0.45 : 0.06 * earnedOrder;
      this.stars.push({
        active: !this.reduced,
        goalIndex: k,
        delay: 0.24 + earnedOrder * 0.25,
        fired: false,
        x: center.x + Math.cos(offsetAngle) * spread,
        y0: 1.05,
        z: center.z + Math.sin(offsetAngle) * spread,
        cells,
      });
      earnedOrder += 1;
    });

    if (!this.reduced) {
      this.queueCellsBounce(
        goalLandmarkCells(opts.board, opts.puzzle.main),
        0.05,
        0.17
      );
      this.fx.spawnConfetti(this.boardSize, this.isPerfect ? 64 : 46, 0.85);
      this.fx.spawnMotes(0, 0.9, 0, this.isPerfect ? 16 : 10, 1.8);
    }
    for (let i = 0; i < this.chimneys.length; i++) {
      this.fx.spawnSmoke(this.chimneys[i]!, i * 0.3);
    }
  }

  /** Cleanly stops all celebration effects and restores every transform. */
  stop(): void {
    if (!this.active && !this.built) return;
    this.active = false;
    this.actorsHopping = false;
    this.group.visible = false;

    for (const b of this.bounces) b.obj.scale.set(1, 1, 1);
    this.bounces = [];
    this.propsRef?.forEach(({ obj }) => obj.scale.set(1, 1, 1));
    this.propsRef = null;

    for (const a of this.actorRest) {
      a.obj.position.y = a.y0;
      a.obj.rotation.set(0, a.rotY0, 0);
      a.obj.scale.set(a.sx0, a.sy0, a.sz0);
    }
    this.actorRest = [];
    this.stars = [];
    this.chimneys = [];

    if (this.built) {
      this.fx.clear();
      this.starMesh.count = 0;
      this.starMesh.visible = false;
      this.ringMesh.visible = false;
      this.ringMat.uniforms.uOpacity!.value = 0;
    }

    setWindowGlow(0);
    this.onGlow?.(0);
    this.onGoalBeat = null;
    this.onGlow = null;
  }

  /** Advances every active celebration animation by `dt` seconds. */
  tick(dt: number): void {
    if (!this.active) return;
    const step = Math.min(dt, 0.05);
    this.elapsed += step;
    const t = this.elapsed;

    if (!this.mainBeatFired && t >= 0.06) {
      this.mainBeatFired = true;
      this.onGoalBeat?.(-1);
    }
    if (!this.reduced && this.isPerfect && !this.wave2Fired && t >= 0.62) {
      this.wave2Fired = true;
      this.fx.spawnConfetti(this.boardSize, 46, 1.15);
    }

    const winRamp = Math.min(1, t / 0.65);
    const flicker =
      0.9 + 0.06 * Math.sin(t * 5.2) + 0.04 * Math.sin(t * 9.7 + 1.1);
    setWindowGlow(easeOutCubic(winRamp) * (this.reduced ? 0.85 : flicker));

    const peakGlow = this.isPerfect ? 1.0 : 0.64;
    const restGlow = this.isPerfect ? 0.42 : 0.24;
    const glow =
      t < 0.55
        ? easeOutCubic(t / 0.55) * peakGlow
        : t < 2.6
          ? peakGlow + (restGlow - peakGlow) * easeOutCubic((t - 0.55) / 2.05)
          : restGlow;
    this.onGlow?.(glow);

    if (!this.reduced && t < 0.95) {
      const u = t / 0.95;
      this.ringMesh.visible = true;
      this.ringMat.uniforms.uProgress!.value = easeOutCubic(u);
      this.ringMat.uniforms.uOpacity!.value =
        Math.sin(u * Math.PI) * (this.isPerfect ? 0.34 : 0.24);
    } else if (this.ringMesh.visible) {
      this.ringMesh.visible = false;
    }

    this.tickBounces(step);
    if (!this.reduced) this.tickActors(t);
    this.tickStars(t);
    this.fx.tick(
      step,
      t,
      this.boardSize,
      this.chimneys,
      this.isPerfect,
      this.reduced
    );
  }

  private queueCellsBounce(
    cells: readonly number[],
    delay: number,
    amp: number
  ): void {
    if (!this.propsRef) return;
    for (const i of cells) {
      const entry = this.propsRef.get(i);
      if (entry) {
        this.bounces.push({ obj: entry.obj, delay, dur: 0.52, amp, elapsed: 0 });
      }
    }
  }

  private tickBounces(dt: number): void {
    if (this.bounces.length === 0) return;
    let write = 0;
    for (let i = 0; i < this.bounces.length; i++) {
      const b = this.bounces[i]!;
      b.elapsed += dt;
      if (b.elapsed < b.delay) {
        this.bounces[write++] = b;
        continue;
      }
      const u = (b.elapsed - b.delay) / b.dur;
      if (u >= 1) {
        b.obj.scale.set(1, 1, 1);
        continue;
      }
      const wave = Math.sin(u * Math.PI * 2.25) * (1 - u) * (1 - u * 0.35);
      const sy = 1 + wave * b.amp;
      const sxz = 1 - wave * b.amp * 0.48;
      b.obj.scale.set(sxz, sy, sxz);
      this.bounces[write++] = b;
    }
    this.bounces.length = write;
  }

  private tickActors(t: number): void {
    this.actorsHopping = false;
    for (let i = 0; i < this.actorRest.length; i++) {
      const a = this.actorRest[i]!;
      if (a.kind === 'boat') {
        const excitement = Math.exp(-t * 0.55);
        a.obj.position.y =
          a.y0 + Math.sin(t * 4.2 + a.phase) * (0.012 + 0.022 * excitement);
        a.obj.rotation.z =
          Math.sin(t * 3.1 + a.phase) * (0.03 + 0.05 * excitement);
        a.obj.rotation.x =
          Math.cos(t * 2.5 + a.phase) * (0.02 + 0.035 * excitement);
        continue;
      }
      const hop1 = t - (0.18 + a.phase * 0.14);
      const hop2 = t - (0.72 + a.phase * 0.14);
      const hopDur = 0.46;
      let yOff = 0;
      let spin = 0;
      let stretch = 0;

      if (hop1 > 0 && hop1 < hopDur) {
        const u = hop1 / hopDur;
        yOff = Math.sin(u * Math.PI) * 0.24;
        stretch = Math.sin(u * Math.PI * 2) * 0.12;
      } else if (hop2 > 0 && hop2 < hopDur * 1.15) {
        const u = hop2 / (hopDur * 1.15);
        yOff = Math.sin(u * Math.PI) * (this.isPerfect ? 0.34 : 0.26);
        stretch = Math.sin(u * Math.PI * 2) * 0.14;
        if (this.isPerfect) spin = easeOutCubic(u) * Math.PI * 2;
      } else if (t > 2.2) {
        const cycle = (t - 2.2 + a.phase) % 3.4;
        if (cycle < 0.36) {
          const u = cycle / 0.36;
          yOff = Math.sin(u * Math.PI) * 0.11;
          stretch = Math.sin(u * Math.PI * 2) * 0.06;
        }
      }

      if (yOff > 0) this.actorsHopping = true;
      a.obj.position.y = a.y0 + yOff;
      a.obj.rotation.y = a.rotY0 + spin;
      a.obj.scale.set(
        a.sx0 * (1 - stretch * 0.45),
        a.sy0 * (1 + stretch),
        a.sz0 * (1 - stretch * 0.45)
      );
    }
  }

  private tickStars(t: number): void {
    let count = 0;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i]!;
      const localT = t - s.delay;
      if (localT < 0) continue;

      if (!s.fired) {
        s.fired = true;
        this.onGoalBeat?.(s.goalIndex);
        if (!this.reduced) {
          this.queueCellsBounce(s.cells, 0, 0.16);
          this.fx.spawnMotes(s.x, s.y0 + 0.55, s.z, 6, 0.75);
        }
      }
      if (!s.active) continue;
      if (localT >= 2.65) {
        s.active = false;
        continue;
      }

      const camYaw = this.getAzimuth();
      let scale: number;
      let lift: number;
      let spin: number;
      if (localT < 0.5) {
        const u = localT / 0.5;
        scale = Math.max(0.001, easeOutBack(u) * 1.18);
        lift = easeOutCubic(u) * 0.9;
        // Snappy celebratory 360° spin that lands facing the camera cleanly.
        spin = camYaw + (1 - easeOutCubic(u)) * -Math.PI * 2;
      } else if (localT < 2.1) {
        const u = (localT - 0.5) / 1.6;
        scale = 1.16 + 0.06 * Math.sin(u * Math.PI * 4);
        lift = 0.9 + Math.sin(u * Math.PI * 2) * 0.08 + u * 0.12;
        // Proud camera-facing sway so the 5-pointed clay star always reads clearly.
        spin = camYaw + Math.sin(u * Math.PI * 2) * 0.36;
      } else {
        const u = (localT - 2.1) / 0.55;
        scale = Math.max(0.001, 1.16 * (1 - u * u));
        lift = 1.02 + u * 0.55;
        spin = camYaw + easeOutCubic(u) * Math.PI * 1.25;
      }

      _dummy.position.set(s.x, s.y0 + lift, s.z);
      _dummy.rotation.set(-0.28, spin, Math.sin(localT * 4) * 0.07);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      this.starMesh.setMatrixAt(count++, _dummy.matrix);
    }

    this.starMesh.count = count;
    this.starMesh.visible = count > 0;
    if (count > 0) this.starMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.stop();
    if (!this.built) return;
    this.fx.dispose();
    this.starMesh.geometry.dispose();
    (this.starMesh.material as THREE.Material).dispose();
    this.ringMesh.geometry.dispose();
    this.ringMat.dispose();
  }
}

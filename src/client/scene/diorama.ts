// The 3D diorama: renderer, camera, light, ground, props, live water, picking.
// Game rules stay in src/shared/engine.ts; this file only shows a Board.

import * as THREE from 'three';
import {
  flowDistances,
  neighbors,
  walkable,
  type Board,
  type Cell,
  type Puzzle,
  type Result,
} from '../../shared/engine.ts';
import { CelebrationController } from './celebration.ts';
import { BASE, CAMERA, CAPTURE, LEVEL, LIGHT, MOTION, PALETTE, STUDIO } from './look.ts';
import {
  baseKind,
  buildProp,
  propSignature,
  tickFoam,
  type PropSpec,
} from './props.ts';
import { StudioPipeline } from './studio.ts';
import { roundCorner, Terrain } from './terrain.ts';

/**
 * UI bands around the stage, in CSS px. `soft` is extra room under the board
 * that it gives up only when it has height to spare (a message lane).
 */
export type Insets = {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
  soft?: number;
};

export type DioramaOptions = {
  canvas: HTMLCanvasElement;
  maxPixelRatio: number;
  insets?: () => Insets;
};

type Tween = {
  start: number;
  dur: number;
  /** Follows `runSpeed` instead of the wall clock: elapsed ms so far. */
  scaled: { elapsed: number } | null;
  step: (t: number) => void;
  done: () => void;
};
type PropEntry = { sig: string; obj: THREE.Object3D };

export const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

export class Diorama {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  /** Long lens: near cells read a touch larger, like a photographed miniature. */
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fovDeg, 1, 1, 400);
  readonly actors = new THREE.Group();
  private readonly opts: DioramaOptions;
  private readonly studio: StudioPipeline;
  private readonly sun = new THREE.DirectionalLight(LIGHT.sun, LIGHT.sunIntensity);
  private readonly world = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly celebration = new CelebrationController();
  private terrain: Terrain | null = null;
  private board: Board | null = null;
  private props = new Map<number, PropEntry>();
  /** Meshes under a warm pulse (a blocker), with the material to put back. */
  private flagged = new Map<THREE.Mesh, THREE.MeshStandardMaterial>();
  /** Rock and reeds underfoot; a house may stand on rock, so these are apart. */
  private groundProps = new Map<number, PropEntry>();
  private flowShown = new Float32Array(0);
  private flowTarget = new Float32Array(0);
  private flowStartAt = new Float64Array(0);
  private spinning = new Set<number>();
  private highlight: THREE.InstancedMesh | null = null;
  private refusal: THREE.Mesh;
  private tweens: Tween[] = [];
  /** Playback speed of Bring to life (1 or 2). Changes take effect mid-run. */
  runSpeed = 1;
  private azimuth = THREE.MathUtils.degToRad(CAMERA.baseAzimuthDeg);
  /** Angular velocity (rad/s) for gentle coasting inertia after a drag release. */
  private azimuthVel = 0;
  private onOrbitSettled: (() => void) | null = null;
  private cameraDist = 30;
  private zoomScale = 1;
  private showcase: {
    elapsed: number;
    dur: number;
    az0: number;
    azDelta: number;
    z0: number;
    zTarget: number;
  } | null = null;
  private lastTime = 0;
  private running = false;
  private tickers: ((dt: number, now: number) => void)[] = [];

  constructor(opts: DioramaOptions) {
    this.opts = opts;
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio)
    );
    this.renderer.setClearColor(0x000000, 0);
    // Neutral keeps the warm hues of the palette; ACES greyed them.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = LIGHT.exposure;
    this.renderer.shadowMap.enabled = true;
    // Variance shadows: smooth soft penumbras with no PCF stipple.
    this.renderer.shadowMap.type = THREE.VSMShadowMap;

    this.studio = new StudioPipeline(this.renderer);
    this.scene.environment = this.studio.environment;
    this.scene.environmentIntensity = STUDIO.envIntensity;

    const hemi = new THREE.HemisphereLight(
      LIGHT.sky,
      LIGHT.ground,
      LIGHT.hemiIntensity
    );
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(LIGHT.shadowMapPx, LIGHT.shadowMapPx);
    this.sun.shadow.radius = LIGHT.shadowRadius;
    this.sun.shadow.blurSamples = LIGHT.shadowBlurSamples;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(hemi, this.sun, this.sun.target, this.world);
    this.world.add(this.propsGroup, this.actors, this.celebration.group);

    this.refusal = new THREE.Mesh(
      ringGeometry(),
      new THREE.MeshBasicMaterial({
        color: PALETTE.roof,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.refusal.rotation.x = -Math.PI / 2;
    this.refusal.renderOrder = 4;
    this.world.add(this.refusal);

    const resize = () => this.relayout();
    window.addEventListener('resize', resize);
    new ResizeObserver(resize).observe(opts.canvas);
    document.addEventListener('visibilitychange', () =>
      document.hidden ? this.stop() : this.start()
    );
    this.relayout();
  }

  /** Draw calls and triangles of the main 3D scene pass (excluding post-FX). */
  get renderStats(): { calls: number; triangles: number } {
    return this.studio.stats;
  }

  /** Builds an empty board of the puzzle size. */
  setSize(n: number): void {
    this.stopCelebration(true);
    this.flagProps([]);
    if (this.terrain) this.world.remove(this.terrain.group);
    this.terrain = new Terrain(n);
    this.world.add(this.terrain.group);
    this.props.forEach((p) => this.propsGroup.remove(p.obj));
    this.props.clear();
    this.groundProps.forEach((p) => this.propsGroup.remove(p.obj));
    this.groundProps.clear();
    this.flowShown = new Float32Array(n * n);
    this.flowTarget = new Float32Array(n * n);
    this.flowStartAt = new Float64Array(n * n);
    if (this.highlight) this.world.remove(this.highlight);
    this.highlight = new THREE.InstancedMesh(
      ringGeometry(),
      new THREE.MeshBasicMaterial({
        color: PALETTE.highlight,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      }),
      n * n
    );
    this.highlight.count = 0;
    this.highlight.renderOrder = 3;
    this.world.add(this.highlight);
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -n * 0.74;
    s.right = s.top = n * 0.74;
    s.updateProjectionMatrix();
    this.fit();
  }

  /** Shows a board. `placed` gets the squish-in animation. */
  sync(board: Board, placed?: number): void {
    this.flagProps([]);
    if (!this.terrain || board.size * board.size !== this.flowShown.length)
      this.setSize(board.size);
    this.board = board;
    const channelsChanged = this.terrain!.setChannels(
      (i) =>
        board.cells[i]?.base === 'water' || board.cells[i]?.struct === 'spring'
    );
    this.terrain!.setTufts((i) => {
      const c = board.cells[i];
      return !!c && c.base !== 'water' && !c.struct && !c.ground;
    });

    // Props: rebuild only cells whose look changed.
    board.cells.forEach((cell, i) => {
      const spec = cell.struct ? specFor(board, i, cell) : null;
      const sig = spec ? propSignature(spec) : '';
      const old = this.props.get(i);
      if ((old?.sig ?? '') === sig) return;
      if (old) this.propsGroup.remove(old.obj);
      if (!spec) {
        this.props.delete(i);
        return;
      }
      const obj = buildProp(spec);
      obj.userData.cell = i;
      obj.position.copy(this.cellPosition(i));
      this.propsGroup.add(obj);
      this.shapeBase(obj, i);
      this.props.set(i, { sig, obj });
      if (i === placed) this.squish(obj);
    });

    // Rock and reeds never change; reeds sit lower once water reaches them.
    board.cells.forEach((cell, i) => {
      const covered = cell.ground === 'rock' && cell.struct !== null && hasBase(cell);
      const spec: PropSpec | null =
        cell.ground && !covered
        ? {
            kind: cell.ground,
            carved: false,
            onWater: cell.base === 'water',
            turn: 0,
            who: null,
            seed: i,
          }
        : null;
      const sig = spec ? propSignature(spec) : '';
      const old = this.groundProps.get(i);
      if ((old?.sig ?? '') === sig) return;
      if (old) this.propsGroup.remove(old.obj);
      if (!spec) {
        this.groundProps.delete(i);
        return;
      }
      const obj = buildProp(spec);
      obj.userData.cell = i;
      obj.position.copy(this.cellPosition(i));
      this.propsGroup.add(obj);
      this.shapeBase(obj, i);
      this.groundProps.set(i, { sig, obj });
    });

    // When water channels change, re-conform every existing prop base so placing
    // or undoing water smoothly rounds or restores neighbouring bases live.
    if (channelsChanged) {
      this.props.forEach(({ obj }, i) => this.shapeBase(obj, i));
      this.groundProps.forEach(({ obj }, i) => this.shapeBase(obj, i));
    }

    // Water: newly connected cells fill outward from the old frontier.
    const dist = flowDistances(board);
    this.terrain!.setFlowDirections(dist);
    const now = performance.now();
    let frontier = Infinity;
    dist.forEach((d, i) => {
      if (this.flowTarget[i] === 0) frontier = Math.min(frontier, d);
    });
    for (let i = 0; i < this.flowTarget.length; i++) {
      const d = dist.get(i);
      // The spring is always full: it is where the river starts.
      const source = board.cells[i]?.struct === 'spring';
      const next = d === undefined && !source ? 0 : 1;
      if (next === 1 && this.flowTarget[i] === 0) {
        this.flowStartAt[i] =
          d === undefined
            ? now
            : now + ((d - frontier) / MOTION.flowCellsPerSecond) * 1000;
      }
      this.flowTarget[i] = next;
    }
    this.spinning = new Set(
      board.cells.flatMap((c, i) =>
        (c.struct === 'mill' || c.struct === 'millA') &&
        neighbors(board.size, i).some((n) => dist.has(n))
          ? [i]
          : []
      )
    );
  }

  /** Skips the fill animation (first load, previews). */
  settleWater(): void {
    this.flowShown.set(this.flowTarget);
    this.terrain?.setFlow(this.flowShown);
  }

  setHighlights(cells: readonly number[]): void {
    const h = this.highlight;
    if (!h || !this.board) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-Math.PI / 2, 0, 0)
    );
    cells.forEach((i, k) => {
      const p = this.cellPosition(i, this.markY(i) + 0.025);
      m.compose(p, q, new THREE.Vector3(1, 1, 1));
      h.setMatrixAt(k, m);
    });
    h.count = cells.length;
    h.instanceMatrix.needsUpdate = true;
  }

  /** Warm pulse on the pieces standing on `cells`; an empty list clears it. */
  flagProps(cells: readonly number[]): void {
    this.flagged.forEach((orig, mesh) => {
      (mesh.material as THREE.Material).dispose();
      mesh.material = orig;
    });
    this.flagged.clear();
    for (const i of cells)
      this.props.get(i)?.obj.traverse((o) => {
        if (
          !(o instanceof THREE.Mesh) ||
          o.name === 'base' ||
          o.name === 'contact' ||
          o.parent?.name === 'foam'
        )
          return;
        const orig = o.material as THREE.MeshStandardMaterial;
        const lit = orig.clone();
        lit.color.lerp(new THREE.Color(PALETTE.flag), 0.6);
        lit.emissive.setHex(PALETTE.flag);
        o.material = lit;
        this.flagged.set(o, orig);
      });
  }

  /** "Tink": a short red ring and a wobble. Consumes nothing. */
  refuse(i: number): void {
    const prop = this.props.get(i)?.obj;
    this.refusal.position.copy(this.cellPosition(i, this.surfaceY(i) + 0.03));
    const mat = this.refusal.material as THREE.MeshBasicMaterial;
    void this.animate(360, (t) => {
      mat.opacity = 0.85 * (1 - t);
      if (prop) prop.rotation.z = Math.sin(t * Math.PI * 4) * 0.08 * (1 - t);
    });
  }

  /** Triggers the full 3D celebration choreography for a solved diorama. */
  celebrate(
    puzzle: Puzzle,
    result: Result,
    onGoalBeat?: (index: number) => void
  ): void {
    if (!this.board || !result.main) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isPerfect = result.stars.every(Boolean);
    this.celebration.play({
      board: this.board,
      puzzle,
      result,
      props: this.props,
      actors: this.actors,
      cellPosition: (i, y = 0) => this.cellPosition(i, y),
      getAzimuth: () => this.azimuth,
      reducedMotion: reduced,
      onGoalBeat,
      onGlow: (level) => {
        this.studio.setCelebrationGlow(level);
        this.sun.intensity = LIGHT.sunIntensity * (1 + level * 0.14);
      },
    });
    if (!reduced) {
      this.azimuthVel = 0;
      this.onOrbitSettled = null;
      this.showcase = {
        elapsed: 0,
        dur: isPerfect ? 2.3 : 1.55,
        az0: this.azimuth,
        azDelta: isPerfect ? 0.5 : 0.24,
        z0: this.zoomScale,
        zTarget: isPerfect ? 0.945 : 0.972,
      };
    }
  }

  /** Stops the celebration choreography and restores lighting & camera zoom. */
  stopCelebration(instant = false): void {
    this.celebration.stop();
    this.sun.intensity = LIGHT.sunIntensity;
    this.showcase = null;
    if (this.zoomScale !== 1) {
      if (instant) {
        this.zoomScale = 1;
        this.applyOrbit();
      } else {
        const from = this.zoomScale;
        void this.animate(260, (t) => {
          this.zoomScale = from + (1 - from) * easeInOut(t);
          this.applyOrbit();
        });
      }
    }
  }

  /** Stops any active spin inertia (e.g. when the player catches the board). */
  stopOrbit(): void {
    this.showcase = null;
    this.azimuthVel = 0;
    this.onOrbitSettled = null;
  }

  /** Directly rotates the horizontal turntable angle by `deltaRad`. */
  orbitBy(deltaRad: number): void {
    this.showcase = null;
    this.azimuthVel = 0;
    this.onOrbitSettled = null;
    this.azimuth += deltaRad;
    this.applyOrbit();
  }

  /** Lets the board coast smoothly after a pointer drag ends. */
  flingOrbit(radPerSec: number, onSettled?: () => void): void {
    const clamped = THREE.MathUtils.clamp(radPerSec, -7.5, 7.5);
    if (Math.abs(clamped) < 0.08) {
      this.azimuthVel = 0;
      this.onOrbitSettled = null;
      onSettled?.();
      return;
    }
    this.azimuthVel = clamped;
    this.onOrbitSettled = onSettled ?? null;
  }

  /** Smooth 90-degree step (used by keyboard arrow keys). */
  rotate(dir: 1 | -1): Promise<void> {
    this.stopOrbit();
    const from = this.azimuth;
    const to = from + dir * (Math.PI / 2);
    return this.animate(MOTION.rotateMs, (t) => {
      this.azimuth = from + (to - from) * easeInOut(t);
      this.applyOrbit();
    });
  }

  /** Cell under a screen point, or null. Props win over the ground behind them. */
  cellAt(clientX: number, clientY: number): number | null {
    if (!this.board) return null;
    const rect = this.opts.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    for (const hit of ray.intersectObjects(this.propsGroup.children, true)) {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
        if (typeof o.userData.cell === 'number') return o.userData.cell;
      }
    }
    const hit = ray.ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      new THREE.Vector3()
    );
    if (!hit) return null;
    const n = this.board.size;
    const c = Math.floor(hit.x + n / 2);
    const r = Math.floor(hit.z + n / 2);
    return r >= 0 && r < n && c >= 0 && c < n ? r * n + c : null;
  }

  /** True when cell `i` is an outer slab corner or touches water (incl. diagonally). */
  private needsBaseShaping(i: number): boolean {
    const board = this.board;
    if (!board) return false;
    const n = board.size;
    const c = i % n;
    const r = Math.floor(i / n);
    if ((c === 0 || c === n - 1) && (r === 0 || r === n - 1)) return true;
    for (let dr = -1; dr <= 1; dr++) {
      const nr = r + dr;
      if (nr < 0 || nr >= n) continue;
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nc = c + dc;
        if (nc < 0 || nc >= n) continue;
        const nb = board.cells[nr * n + nc];
        if (nb && (nb.base === 'water' || nb.struct === 'spring')) return true;
      }
    }
    return false;
  }

  /**
   * Conforms a prop's full-cell base (and perimeter cobbles/pebbles) to both
   * the slab's rounded outer corners and any adjacent water channel curves, so
   * bushes, houses, boulders, and walls round into the river just like meadow.
   */
  private shapeBase(obj: THREE.Object3D, i: number): void {
    const terrain = this.terrain;
    const n = this.board?.size ?? 1;
    if (!terrain) return;
    const shape = this.needsBaseShaping(i);
    this.propsGroup.updateMatrixWorld(true);
    const toBoard = this.propsGroup.matrixWorld.clone().invert();
    const h = BASE.top - BASE.bottom;
    const dropSpan = LEVEL.bed - LEVEL.land;

    obj.traverse((o) => {
      if (o.name === 'base' && o instanceof THREE.Mesh) {
        if (!o.userData.origGeo) o.userData.origGeo = o.geometry;
        if (!shape) {
          if (o.geometry !== o.userData.origGeo) {
            o.geometry.dispose();
            o.geometry = o.userData.origGeo as THREE.BufferGeometry;
          }
          return;
        }
        const m = toBoard.clone().multiply(o.matrixWorld);
        const back = m.clone().invert();
        const g = new THREE.BoxGeometry(BASE.size, h, BASE.size, 14, 2, 14);
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        const v = new THREE.Vector3();
        for (let k = 0; k < p.count; k++) {
          const lx = p.getX(k);
          const ly = p.getY(k);
          const lz = p.getZ(k);
          // Soft pressed top bevel along cell edges so land seams stay crisp.
          const edge = Math.min(BASE.size / 2 - Math.abs(lx), BASE.size / 2 - Math.abs(lz));
          const bevelDrop =
            ly > 0 && edge < BASE.bevel
              ? BASE.bevel * 0.55 * (1 - edge / BASE.bevel) ** 2
              : 0;
          v.set(lx, ly - bevelDrop, lz).applyMatrix4(m);
          const [rx, rz] = roundCorner(v.x, v.z, n / 2);
          const dig = terrain.bankDigAt(rx, rz);
          const wy =
            ly >= 0
              ? v.y + (dropSpan - BASE.top * 0.9) * dig
              : v.y + dropSpan * dig * 0.65;
          v.set(rx, wy, rz).applyMatrix4(back);
          p.setXYZ(k, v.x, v.y, v.z);
        }
        g.computeVertexNormals();
        if (o.geometry !== o.userData.origGeo) o.geometry.dispose();
        o.geometry = g;
      }

      if (o.name === 'base-pebbles') {
        o.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const pos = child.geometry.getAttribute('position') as THREE.BufferAttribute;
          if (!child.userData.origPos) {
            child.userData.origPos = (pos.array as Float32Array).slice();
          }
          const orig = child.userData.origPos as Float32Array;
          if (!shape) {
            (pos.array as Float32Array).set(orig);
            pos.needsUpdate = true;
            return;
          }
          const m = toBoard.clone().multiply(child.matrixWorld);
          const back = m.clone().invert();
          const v = new THREE.Vector3();
          for (let k = 0; k < pos.count; k++) {
            v.set(orig[k * 3]!, orig[k * 3 + 1]!, orig[k * 3 + 2]!).applyMatrix4(m);
            const [rx, rz] = roundCorner(v.x, v.z, n / 2);
            const dig = terrain.bankDigAt(rx, rz);
            const wy = v.y + (dropSpan - BASE.top * 1.35) * dig;
            v.set(rx, wy, rz).applyMatrix4(back);
            pos.setXYZ(k, v.x, v.y, v.z);
          }
          pos.needsUpdate = true;
          child.geometry.computeVertexNormals();
        });
      }
    });
  }

  cellPosition(i: number, y = 0): THREE.Vector3 {
    const n = this.board?.size ?? 1;
    return new THREE.Vector3(
      (i % n) - (n - 1) / 2,
      y,
      Math.floor(i / n) - (n - 1) / 2
    );
  }

  /** Height a walker stands at on a cell. */
  standY(i: number): number {
    const cell = this.board?.cells[i];
    if (!cell) return 0;
    if (cell.struct === 'bridge') return 0.165;
    return hasBase(cell) ? BASE.top : 0;
  }

  /** Screen position (CSS px) of a world point. */
  toScreen(v: THREE.Vector3): { x: number; y: number } {
    const p = v.clone().project(this.camera);
    const rect = this.opts.canvas.getBoundingClientRect();
    return {
      x: rect.left + ((p.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - p.y) / 2) * rect.height,
    };
  }

  animate(ms: number, step: (t: number) => void): Promise<void> {
    return new Promise((done) => {
      this.tweens.push({
        start: performance.now(),
        dur: ms,
        scaled: null,
        step,
        done,
      });
    });
  }

  /** Like animate(), but runs faster or slower with `runSpeed`. */
  animateScaled(ms: number, step: (t: number) => void): Promise<void> {
    return new Promise((done) => {
      this.tweens.push({
        start: 0,
        dur: ms,
        scaled: { elapsed: 0 },
        step,
        done,
      });
    });
  }

  onTick(fn: (dt: number, now: number) => void): void {
    this.tickers.push(fn);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
  }

  /**
   * Renders one frame and returns an image cropped to the board.
   * 'share': square JPEG on paper, board centred. 'still': tight transparent
   * WebP whose bounds match fit(), so the inline view can show it before
   * three.js loads and the live scene lands on the same spot.
   */
  capture(kind: 'share' | 'still' = 'share'): string {
    this.studio.render(this.scene, this.camera, this.board?.size ?? 5);
    const src = this.opts.canvas;
    const r = this.boardRectPx();
    const out = document.createElement('canvas');
    const ctx = out.getContext('2d');
    if (!ctx) return src.toDataURL('image/jpeg', 0.85);
    if (kind === 'still') {
      const scale = Math.min(1, CAPTURE.stillMaxPx / Math.max(r.w, r.h));
      out.width = Math.round(r.w * scale);
      out.height = Math.round(r.h * scale);
      ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, out.width, out.height);
      return out.toDataURL('image/webp', CAPTURE.stillQuality);
    }
    const side = CAPTURE.sharePx;
    const scale = (side * CAPTURE.shareFill) / Math.max(r.w, r.h);
    const w = r.w * scale;
    const h = r.h * scale;
    out.width = out.height = side;
    const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const bg = ctx.createRadialGradient(side * 0.34, side * 0.26, 0, side * 0.34, side * 0.26, side * 1.25);
    bg.addColorStop(0, hex(PALETTE.paperLight));
    bg.addColorStop(0.42, hex(PALETTE.paper));
    bg.addColorStop(1, hex(PALETTE.paperDeep));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(
      src,
      r.x,
      r.y,
      r.w,
      r.h,
      (side - w) / 2,
      (side - h) / 2,
      w,
      h
    );
    return out.toDataURL('image/jpeg', CAPTURE.shareQuality);
  }

  /** The board's bounding box (same corners as fit()) in canvas pixels. */
  private boardRectPx(): { x: number; y: number; w: number; h: number } {
    const canvas = this.opts.canvas;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; // prettier-ignore
    for (const corner of this.boardCorners()) {
      const p = corner.project(this.camera);
      const x = ((p.x + 1) / 2) * canvas.width;
      const y = ((1 - p.y) / 2) * canvas.height;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(canvas.width, Math.ceil(x1));
    y1 = Math.min(canvas.height, Math.ceil(y1));
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  /** World-space corners that bound the board, its slab and tall props. */
  private boardCorners(): THREE.Vector3[] {
    const half = (this.board?.size ?? 5) / 2 + 0.05;
    const out: THREE.Vector3[] = [];
    for (const x of [-half, half])
      for (const z of [-half, half])
        for (const y of [LEVEL.slabBottom, 0.9])
          out.push(new THREE.Vector3(x, y, z));
    return out;
  }

  private frame(now: number): void {
    const raw = (now - this.lastTime) / 1000;
    const dt = Math.min(0.05, raw);
    this.lastTime = now;

    this.tweens = this.tweens.filter((tw) => {
      if (tw.scaled)
        tw.scaled.elapsed += Math.min(raw, 0.1) * 1000 * this.runSpeed;
      const t = Math.min(
        1,
        (tw.scaled ? tw.scaled.elapsed : now - tw.start) / tw.dur
      );
      tw.step(t);
      if (t >= 1) tw.done();
      return t < 1;
    });

    if (this.showcase) {
      this.showcase.elapsed += dt;
      const u = Math.min(1, this.showcase.elapsed / this.showcase.dur);
      const e = easeInOut(u);
      this.azimuth = this.showcase.az0 + this.showcase.azDelta * e;
      this.zoomScale =
        this.showcase.z0 + (this.showcase.zTarget - this.showcase.z0) * e;
      this.applyOrbit();
      if (u >= 1) this.showcase = null;
    }

    if (Math.abs(this.azimuthVel) > 0.01) {
      this.azimuth += this.azimuthVel * dt;
      this.azimuthVel *= Math.exp(-6.5 * dt);
      this.applyOrbit();
      if (Math.abs(this.azimuthVel) <= 0.01) {
        this.azimuthVel = 0;
        const done = this.onOrbitSettled;
        this.onOrbitSettled = null;
        done?.();
      }
    }

    let flowChanged = false;
    for (let i = 0; i < this.flowShown.length; i++) {
      const target = this.flowTarget[i]!;
      const shown = this.flowShown[i]!;
      if (shown === target || (target > shown && now < this.flowStartAt[i]!))
        continue;
      const step = dt * (target > shown ? 5 : 8);
      this.flowShown[i] =
        target > shown
          ? Math.min(target, shown + step)
          : Math.max(target, shown - step);
      flowChanged = true;
    }
    if (flowChanged) this.terrain?.setFlow(this.flowShown);
    this.terrain?.tick(dt);

    this.spinning.forEach((i) => {
      const wheel = this.props.get(i)?.obj.getObjectByName('wheel');
      if (wheel) wheel.rotation.x -= dt * 1.6;
    });
    this.props.forEach(({ obj }, i) => {
      const foam = obj.getObjectByName('foam');
      if (foam) foam.visible = this.spinning.has(i);
    });
    tickFoam(now / 1000);
    this.props.forEach(({ obj }) => {
      const bubble = obj.getObjectByName('bubble');
      if (bubble)
        bubble.position.y = 0.1 + Math.abs(Math.sin(now / 380)) * 0.05;
    });
    this.flagged.forEach((_, mesh) => {
      (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.25 + 0.2 * Math.sin(now / 260);
    });
    if (this.highlight) {
      (this.highlight.material as THREE.MeshBasicMaterial).opacity =
        0.45 + 0.3 * Math.sin(now / 260);
    }
    this.tickers.forEach((fn) => fn(raw, now));
    this.celebration.tick(dt);
    this.studio.render(this.scene, this.camera, this.board?.size ?? 5);
  }

  private squish(obj: THREE.Object3D): void {
    void this.animate(MOTION.placeMs, (t) => {
      const e = easeOutBack(t);
      obj.scale.set(
        0.6 + 0.4 * e + 0.2 * (1 - t),
        0.4 + 0.6 * e,
        0.6 + 0.4 * e + 0.2 * (1 - t)
      );
    });
  }

  /**
   * Height of a cell's target mark: sits cleanly above raised meadow pillows
   * (~0.034), full-cell bases (BASE.top), water waves, and walls/blocks.
   */
  private markY(i: number): number {
    const cell = this.board?.cells[i];
    if (!cell) return BASE.top;
    if (cell.struct === 'wall')
      return cell.base === 'water' ? LEVEL.water : BASE.top;
    if (cell.struct === 'block') return LEVEL.blockTop;
    if (cell.base === 'water') return LEVEL.water;
    return Math.max(this.standY(i), BASE.top);
  }

  private surfaceY(i: number): number {
    const cell = this.board?.cells[i];
    if (!cell) return 0;
    if (cell.struct === 'block') return LEVEL.blockTop;
    if (cell.struct === 'wall') return 0.34;
    if (cell.base === 'water') return LEVEL.water;
    return this.standY(i);
  }

  relayout(): void {
    const canvas = this.opts.canvas;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.studio.setSize(w, h);
    this.fit();
  }

  /** Updates camera and sun positions for the current azimuth (no DOM reads). */
  private applyOrbit(): void {
    const el = Math.PI / 2 - THREE.MathUtils.degToRad(CAMERA.elevationDeg);
    this.camera.position.setFromSphericalCoords(
      this.cameraDist * this.zoomScale,
      el,
      this.azimuth
    );
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    // Sun and studio softbox at the upper left of the screen, whatever way the board faces.
    const a = this.azimuth;
    this.scene.environmentRotation.y = a;
    this.sun.position.set(
      -Math.cos(a) * LIGHT.sunLeft - Math.sin(a) * LIGHT.sunBack,
      LIGHT.sunUp,
      Math.sin(a) * LIGHT.sunLeft - Math.cos(a) * LIGHT.sunBack
    );
    this.terrain?.aimShadow(this.sun.position);
  }

  /**
   * Fits the board's rotation-invariant bounding cylinder into the free area
   * between UI insets, so spinning 360° never causes scale pumping.
   */
  private fit(): void {
    const el = Math.PI / 2 - THREE.MathUtils.degToRad(CAMERA.elevationDeg);
    const radius = ((this.board?.size ?? 5) / 2 + 0.05) * Math.SQRT2;
    const dir = new THREE.Vector3().setFromSphericalCoords(1, el, 0);
    const extrema: THREE.Vector3[] = [];
    for (const y of [LEVEL.slabBottom, 0.9]) {
      extrema.push(
        new THREE.Vector3(radius, y, 0),
        new THREE.Vector3(-radius, y, 0),
        new THREE.Vector3(0, y, radius),
        new THREE.Vector3(0, y, -radius)
      );
    }

    const canvas = this.opts.canvas;
    const W = canvas.clientWidth || window.innerWidth;
    const H = canvas.clientHeight || window.innerHeight;
    const insets = this.opts.insets?.() ?? { top: 0, bottom: 0 };
    const left = insets.left ?? 0;
    const right = insets.right ?? 0;
    const pad = CAMERA.pad;
    const availW = Math.max(40, W - left - right - pad * 2);
    const availH = Math.max(40, H - insets.top - insets.bottom - pad * 2);
    const cam = this.camera;
    cam.aspect = W / H;
    cam.clearViewOffset();
    // Pull the camera back along its view line until the cylinder fits the
    // free area; identical for every azimuth.
    let dist = 30;
    let box = { x0: 0, x1: 0, y0: 0, y1: 0 };
    let scale = 1;
    for (let pass = 0; pass < 4; pass++) {
      cam.position.copy(dir).multiplyScalar(dist);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const pt of extrema) {
        const p = pt.clone().project(cam);
        const px = ((p.x + 1) / 2) * W;
        const py = ((1 - p.y) / 2) * H;
        box.x0 = Math.min(box.x0, px);
        box.x1 = Math.max(box.x1, px);
        box.y0 = Math.min(box.y0, py);
        box.y1 = Math.max(box.y1, py);
      }
      scale = Math.max((box.x1 - box.x0) / availW, (box.y1 - box.y0) / availH);
      dist *= scale;
    }
    this.cameraDist = dist;
    // Centre the board in the free area. When the width limits it, lift it
    // by up to the soft inset so the message lane stays clear.
    const spare = Math.max(0, availH - (box.y1 - box.y0) / scale);
    const lift = Math.min(spare, insets.soft ?? 0);
    const targetX = left + pad + availW / 2;
    const targetY = insets.top + pad + (availH - lift) / 2;
    cam.setViewOffset(
      W,
      H,
      (box.x0 + box.x1) / 2 - targetX,
      (box.y0 + box.y1) / 2 - targetY,
      W,
      H
    );
    cam.updateProjectionMatrix();
    this.applyOrbit();
  }
}

// ---------------------------------------------------------------- helpers

function ringGeometry(): THREE.BufferGeometry {
  const outer = roundedRect(0.86, 0.16);
  const inner = roundedRect(0.7, 0.1);
  outer.holes.push(inner);
  return new THREE.ShapeGeometry(outer, 6);
}

function roundedRect(size: number, r: number): THREE.Shape {
  const h = size / 2;
  const s = new THREE.Shape();
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

/** Neighbour in a direction: 0 down (+z), 1 right (+x), 2 up (-z), 3 left (-x). */
function toward(board: Board, i: number, dir: number): Cell | undefined {
  const n = board.size;
  const r = Math.floor(i / n);
  const c = i % n;
  const [dr, dc] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][dir]!;
  const rr = r + dr!;
  const cc = c + dc!;
  return rr >= 0 && rr < n && cc >= 0 && cc < n
    ? board.cells[rr * n + cc]
    : undefined;
}

function firstTurn(
  board: Board,
  i: number,
  ok: (c: Cell) => boolean,
  fallback = 0
): number {
  for (const dir of [0, 1, 3, 2]) {
    const c = toward(board, i, dir);
    if (c && ok(c)) return dir;
  }
  return fallback;
}

const isWater = (c: Cell | undefined) => c?.base === 'water';

/** Whether a cell shows a full-cell base (same rule as props.baseKind). */
function hasBase(cell: Cell): boolean {
  if (cell.base === 'water') return false;
  const kind = cell.struct ?? (cell.ground === 'reeds' ? 'reeds' : null);
  if (!kind) return false;
  return (
    baseKind({ kind, carved: false, onWater: false, turn: 0, who: null, seed: 0 }) !==
    null
  );
}

const BUILDINGS: ReadonlySet<string> = new Set(['house', 'home', 'bakery']);

/**
 * Neighbouring buildings face one way, so they read as one row or block. A
 * straight row faces across its length; any group faces the side where most of
 * its members see a street or the river. A lone building faces open ground.
 */
function buildingTurn(board: Board, i: number): number {
  const n = board.size;
  const group = [i];
  for (let k = 0; k < group.length; k++)
    for (const m of neighbors(n, group[k]!)) {
      const s = board.cells[m]?.struct;
      if (s && BUILDINGS.has(s) && !group.includes(m)) group.push(m);
    }
  if (group.length === 1) return firstTurn(board, i, walkable);
  const rows = new Set(group.map((m) => Math.floor(m / n)));
  const cols = new Set(group.map((m) => m % n));
  const dirs =
    rows.size === 1 ? [0, 2] : cols.size === 1 ? [1, 3] : [0, 1, 3, 2];
  const open = (c: Cell | undefined) =>
    c !== undefined && (walkable(c) || c.base === 'water');
  let best = dirs[0]!;
  let bestScore = -1;
  for (const d of dirs) {
    const score = group.filter((m) => open(toward(board, m, d))).length;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/** How a prop sits on its cell, derived from its neighbours. */
function specFor(board: Board, i: number, cell: Cell): PropSpec {
  const alongX = isWater(toward(board, i, 1)) || isWater(toward(board, i, 3));
  const alongZ = isWater(toward(board, i, 0)) || isWater(toward(board, i, 2));
  const flowing = flowDistances(board);
  let turn = 0;
  switch (cell.struct) {
    case 'bridge':
      // The deck model runs along x; a 'col' bridge joins the cells above and below.
      turn = cell.span === 'col' ? 1 : 0;
      break;
    case 'block': {
      // The opening model runs along x. On water it follows the river; on
      // meadow it crosses the wall or hedge line the building stands in.
      const line = (c: Cell | undefined) =>
        c?.struct === 'wall' || c?.struct === 'block' || c?.struct === 'tree';
      if (cell.base === 'water') turn = alongZ && !alongX ? 1 : 0;
      else if (line(toward(board, i, 1)) || line(toward(board, i, 3))) turn = 1;
      else turn = 0;
      break;
    }
    case 'wall': {
      const wallX =
        toward(board, i, 1)?.struct === 'wall' ||
        toward(board, i, 3)?.struct === 'wall';
      const wallZ =
        toward(board, i, 0)?.struct === 'wall' ||
        toward(board, i, 2)?.struct === 'wall';
      if (wallX) turn = 0;
      else if (wallZ) turn = 1;
      else if (cell.base === 'water') turn = alongX ? 1 : 0;
      break;
    }
    case 'mill':
    case 'millA':
    case 'jetty': {
      const n = board.size;
      const dirs = [i + n, i + 1, i - n, i - 1];
      const flowDir = [0, 1, 3, 2].find((d) => {
        const c = toward(board, i, d);
        return c && isWater(c) && flowing.has(dirs[d]!);
      });
      turn =
        flowDir ??
        firstTurn(board, i, (c) => isWater(c), cell.struct === 'jetty' ? 3 : 0);
      break;
    }
    case 'house':
    case 'home':
    case 'bakery':
      turn = buildingTurn(board, i);
      break;
    default:
      turn = 0;
  }
  return {
    kind: cell.struct!,
    carved: cell.carved,
    onWater: cell.base === 'water',
    turn,
    who: cell.who,
    seed: i,
  };
}

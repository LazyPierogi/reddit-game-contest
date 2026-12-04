// The 3D diorama: renderer, camera, light, ground, props, live water, picking.
// Game rules stay in src/shared/engine.ts; this file only shows a Board.

import * as THREE from 'three';
import {
  flowDistances,
  neighbors,
  walkable,
  type Board,
  type Cell,
} from '../../shared/engine.ts';
import { CAMERA, CAPTURE, LEVEL, MOTION, PALETTE } from './look.ts';
import { buildProp, propSignature, type PropSpec } from './props.ts';
import { Terrain } from './terrain.ts';

export type Insets = { top: number; bottom: number };

export type DioramaOptions = {
  canvas: HTMLCanvasElement;
  maxPixelRatio: number;
  insets?: () => Insets;
};

type Tween = {
  start: number;
  dur: number;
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
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  readonly actors = new THREE.Group();
  private readonly opts: DioramaOptions;
  private readonly sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  private readonly world = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private terrain: Terrain | null = null;
  private board: Board | null = null;
  private props = new Map<number, PropEntry>();
  private flowShown = new Float32Array(0);
  private flowTarget = new Float32Array(0);
  private flowStartAt = new Float64Array(0);
  private spinning = new Set<number>();
  private highlight: THREE.InstancedMesh | null = null;
  private refusal: THREE.Mesh;
  private tweens: Tween[] = [];
  private azimuthIndex = 0;
  private azimuth = THREE.MathUtils.degToRad(CAMERA.baseAzimuthDeg);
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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in three r18x

    const hemi = new THREE.HemisphereLight(0xfff4e2, 0x8a7a6a, 1.35);
    this.sun.position.set(-4, 9, 5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(hemi, this.sun, this.sun.target, this.world);
    this.world.add(this.propsGroup, this.actors);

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
    this.world.add(this.refusal);

    const resize = () => this.relayout();
    window.addEventListener('resize', resize);
    new ResizeObserver(resize).observe(opts.canvas);
    document.addEventListener('visibilitychange', () =>
      document.hidden ? this.stop() : this.start()
    );
    this.relayout();
  }

  /** Builds an empty board of the puzzle size. */
  setSize(n: number): void {
    if (this.terrain) this.world.remove(this.terrain.group);
    this.terrain = new Terrain(n);
    this.world.add(this.terrain.group);
    this.props.forEach((p) => this.propsGroup.remove(p.obj));
    this.props.clear();
    this.flowShown = new Float32Array(n * n);
    this.flowTarget = new Float32Array(n * n);
    this.flowStartAt = new Float64Array(n * n);
    if (this.highlight) this.world.remove(this.highlight);
    this.highlight = new THREE.InstancedMesh(
      ringGeometry(),
      new THREE.MeshBasicMaterial({
        color: PALETTE.highlight,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
      n * n
    );
    this.highlight.count = 0;
    this.world.add(this.highlight);
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -n * 0.85;
    s.right = s.top = n * 0.85;
    s.updateProjectionMatrix();
    this.fit();
  }

  /** Shows a board. `placed` gets the squish-in animation. */
  sync(board: Board, placed?: number): void {
    if (!this.terrain || board.size * board.size !== this.flowShown.length)
      this.setSize(board.size);
    this.board = board;
    this.terrain!.setChannels((i) => board.cells[i]?.base === 'water');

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
      this.props.set(i, { sig, obj });
      if (i === placed) this.squish(obj);
    });

    // Water: newly connected cells fill outward from the old frontier.
    const dist = flowDistances(board);
    const now = performance.now();
    let frontier = Infinity;
    dist.forEach((d, i) => {
      if (this.flowTarget[i] === 0) frontier = Math.min(frontier, d);
    });
    for (let i = 0; i < this.flowTarget.length; i++) {
      const d = dist.get(i);
      const next = d === undefined ? 0 : 1;
      if (next === 1 && this.flowTarget[i] === 0) {
        this.flowStartAt[i] =
          now + ((d! - frontier) / MOTION.flowCellsPerSecond) * 1000;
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
      const p = this.cellPosition(i, this.surfaceY(i) + 0.02);
      m.compose(p, q, new THREE.Vector3(1, 1, 1));
      h.setMatrixAt(k, m);
    });
    h.count = cells.length;
    h.instanceMatrix.needsUpdate = true;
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

  rotate(dir: 1 | -1): Promise<void> {
    this.azimuthIndex += dir;
    const from = this.azimuth;
    const to = THREE.MathUtils.degToRad(
      CAMERA.baseAzimuthDeg + this.azimuthIndex * 90
    );
    return this.animate(MOTION.rotateMs, (t) => {
      this.azimuth = from + (to - from) * easeInOut(t);
      this.fit();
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
    if (cell.struct === 'block') return 0.5;
    if (cell.struct === 'bridge') return 0.165;
    return 0;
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
      this.tweens.push({ start: performance.now(), dur: ms, step, done });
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
    this.renderer.render(this.scene, this.camera);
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
    ctx.fillStyle = '#' + PALETTE.paper.toString(16).padStart(6, '0');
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
      const t = Math.min(1, (now - tw.start) / tw.dur);
      tw.step(t);
      if (t >= 1) tw.done();
      return t < 1;
    });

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
    this.props.forEach(({ obj }) => {
      const bubble = obj.getObjectByName('bubble');
      if (bubble)
        bubble.position.y = 0.1 + Math.abs(Math.sin(now / 380)) * 0.05;
    });
    if (this.highlight) {
      (this.highlight.material as THREE.MeshBasicMaterial).opacity =
        0.45 + 0.3 * Math.sin(now / 260);
    }
    this.tickers.forEach((fn) => fn(raw, now));
    this.renderer.render(this.scene, this.camera);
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

  private surfaceY(i: number): number {
    const cell = this.board?.cells[i];
    if (!cell) return 0;
    if (cell.struct === 'block') return 0.5;
    if (cell.struct === 'wall') return 0.34;
    return cell.base === 'water' ? LEVEL.water : 0;
  }

  relayout(): void {
    const canvas = this.opts.canvas;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.fit();
  }

  /** Fits the board into the area between the UI insets. */
  private fit(): void {
    const el = Math.PI / 2 - THREE.MathUtils.degToRad(CAMERA.elevationDeg);
    const dir = new THREE.Vector3().setFromSphericalCoords(
      30,
      el,
      this.azimuth
    );
    this.camera.position.copy(dir);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();

    const view = this.camera.matrixWorldInverse;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity; // prettier-ignore
    for (const corner of this.boardCorners()) {
      const v = corner.applyMatrix4(view);
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    }
    const canvas = this.opts.canvas;
    const W = canvas.clientWidth || window.innerWidth;
    const H = canvas.clientHeight || window.innerHeight;
    const insets = this.opts.insets?.() ?? { top: 0, bottom: 0 };
    const pad = CAMERA.pad;
    const availW = Math.max(40, W - pad * 2);
    const availH = Math.max(40, H - insets.top - insets.bottom - pad * 2);
    const unit = Math.max((maxX - minX) / availW, (maxY - minY) / availH);
    const shiftPx = insets.top + pad + availH / 2 - H / 2;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2 + shiftPx * unit;
    this.camera.left = cx - (W * unit) / 2;
    this.camera.right = cx + (W * unit) / 2;
    this.camera.top = cy + (H * unit) / 2;
    this.camera.bottom = cy - (H * unit) / 2;
    this.camera.updateProjectionMatrix();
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

/** How a prop sits on its cell, derived from its neighbours. */
function specFor(board: Board, i: number, cell: Cell): PropSpec {
  const alongX = isWater(toward(board, i, 1)) || isWater(toward(board, i, 3));
  const alongZ = isWater(toward(board, i, 0)) || isWater(toward(board, i, 2));
  const flowing = flowDistances(board);
  let turn = 0;
  switch (cell.struct) {
    case 'bridge':
      turn = alongX && !alongZ ? 1 : 0;
      break;
    case 'block':
      turn = alongZ && !alongX ? 1 : 0;
      break;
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
      turn = firstTurn(board, i, walkable);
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

// The 3D diorama: renderer, camera, light, ground, props, live water, picking.
// Game rules stay in src/shared/engine.ts; this file only shows a Board.

import * as THREE from 'three';
import {
  flowDistances,
  litCells,
  millTurns,
  neighbors,
  openGates,
  stepper,
  boatStops,
  landingRoles,
  fenceCrossings,
  type BoatStop,
  type LandingRole,
  walkable,
  type Board,
  type Cell,
  type Puzzle,
  type Result,
} from '../../shared/engine.ts';
import {
  buildStaticBatch,
  disposePropTree,
  disposeStaticBatch,
  setStaticBatchPropMasked,
  setStaticBatchVisible,
  syncContactShadows,
  type StaticBatch,
} from './batch.ts';
import { CelebrationController } from './celebration.ts';
import { BASE, CAMERA, CAPTURE, GATE, HOIST, LEVEL, LIGHT, MOTION, NIGHT, PALETTE, STUDIO } from './look.ts';
import {
  baseKind,
  buildProp,
  contactShadowMaterial,
  propSignature,
  setBuildingNight,
  setLampGlow,
  setWindowFloor,
  tickFoam,
  type PropSpec,
} from './props.ts';
import { StudioPipeline, type ScreenRect } from './studio.ts';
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
type PropEntry = {
  sig: string;
  obj: THREE.Object3D;
  waterMask: number;
  wheel: THREE.Object3D | null;
  foam: THREE.Object3D | null;
  bubble: THREE.Object3D | null;
  ripple: THREE.Object3D | null;
};

const _projVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _rayNdc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _planeHit = new THREE.Vector3();
const _shapeToBoard = new THREE.Matrix4();
const _shapeM = new THREE.Matrix4();
const _shapeBack = new THREE.Matrix4();
const _shapeV = new THREE.Vector3();

export const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/** Tap feedback on a fixed piece: how high, how squashed, how long. */
const HOP = { height: 0.14, squash: 0.12, ms: 480 };
/** Rustle when an actor brushes past reeds or a bush: tilt in radians. */
const WIGGLE = { angle: 0.14, swings: 5, ms: 620 };
/**
 * A wicket as someone passes: it swings open into the plot, stands while
 * they go through, then falls shut and rattles on its latch. Shares of `ms`.
 */
const WICKET_SWING = { angle: 1.45, ms: 1500, open: 0.25, shut: 0.6, rattle: 0.08 };

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Diorama {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  /** Long lens: near cells read a touch larger, like a photographed miniature. */
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fovDeg, 1, 1, 400);
  readonly actors = new THREE.Group();
  private readonly opts: DioramaOptions;
  private readonly studio: StudioPipeline;
  private readonly sun = new THREE.DirectionalLight(LIGHT.sun, LIGHT.sunIntensity);
  private readonly hemi = new THREE.HemisphereLight(
    LIGHT.sky,
    LIGHT.ground,
    LIGHT.hemiIntensity
  );
  /** Sun strength at rest: day or night. The celebration glows from it. */
  private sunBase: number = LIGHT.sunIntensity;
  /** Night puzzle: dusk light, glowing lanterns and windows, lit ground. */
  private night = false;
  /** Warm pools on lit cells (night only). */
  private pools: THREE.InstancedMesh | null = null;
  /** Night halo: soft glow round each lantern's lamp. */
  private halos = {
    lamp: makeHalos(NIGHT.halo.lamp, true),
  };
  /** Lazy golden fireflies drifting over the night board (GPU overlay). */
  private fireflies: NightFireflies | null = null;
  private fireflyOverlay: THREE.Object3D[] = [];
  /** Gate props whose doors are up, unmasked from the static batch. */
  private raisedGates = new Set<THREE.Object3D>();
  private readonly world = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly celebration = new CelebrationController();
  private terrain: Terrain | null = null;
  private board: Board | null = null;
  private boardSize = 5;
  private props = new Map<number, PropEntry>();
  /** Meshes under a warm pulse (a blocker), with the material to put back. */
  private flagged = new Map<THREE.Mesh, THREE.MeshStandardMaterial>();
  private flaggedRoots = new Set<THREE.Object3D>();
  /** Rock and reeds underfoot; a house may stand on rock, so these are apart. */
  private groundProps = new Map<number, PropEntry>();
  private staticBatch: StaticBatch | null = null;
  private staticBatchDirty = true;
  /** Per-prop refcount for props temporarily unmasked from the static batch. */
  private maskedProps = new Map<THREE.Object3D, number>();
  private contacts: THREE.InstancedMesh | null = null;
  private flowShown = new Float32Array(0);
  private flowTarget = new Float32Array(0);
  private flowStartAt = new Float64Array(0);
  /** Mills next to water: their wheels turn only while the village is alive. */
  private wetMills = new Set<number>();
  private millsRunning = false;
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
  /** Incremented whenever camera framing or orbit changes (lets DOM labels skip idle updates). */
  cameraVersion = 0;
  private canvasRect = { left: 0, top: 0, width: 1, height: 1 };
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
  private shadowsDirty = true;
  private depthDirty = true;
  private stageRectDirty = true;
  private waterRectDirty = true;
  private cachedStageRect: ScreenRect | null = null;
  private cachedWaterRect: ScreenRect | null = null;
  private waterOverlayCache: THREE.Object3D[] = [];
  private waterOverlayDirty = true;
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
    // Event-driven shadow map updates: re-render shadows only when scene or sun moves.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.studio = new StudioPipeline(this.renderer);
    this.scene.environment = this.studio.environment;
    this.scene.environmentIntensity = STUDIO.envIntensity;

    const hemi = this.hemi;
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

  /** Marks shadows and screen-space AO stale so the next rendered frame refreshes them. */
  markDirty(): void {
    this.shadowsDirty = true;
    this.depthDirty = true;
    this.waterOverlayDirty = true;
    this.waterRectDirty = true;
    this.studio.invalidateAO();
  }

  /** Draw calls and triangles of the main 3D scene pass (excluding post-FX). */
  get renderStats(): { calls: number; triangles: number } {
    return this.studio.stats;
  }

  /** Builds an empty board of the puzzle size. */
  setSize(n: number): void {
    this.stopCelebration(true);
    this.flagProps([]);
    this.clearStaticBatch();
    this.boardSize = n;
    if (this.terrain) {
      this.world.remove(this.terrain.group);
      this.terrain.dispose();
    }
    this.terrain = new Terrain(n);
    this.terrain.setNight(this.night);
    this.world.add(this.terrain.group);
    this.props.forEach((p) => {
      this.propsGroup.remove(p.obj);
      disposePropTree(p.obj);
    });
    this.props.clear();
    this.raisedGates.clear();
    this.groundProps.forEach((p) => {
      this.propsGroup.remove(p.obj);
      disposePropTree(p.obj);
    });
    this.groundProps.clear();
    this.flowShown = new Float32Array(n * n);
    this.flowTarget = new Float32Array(n * n);
    this.flowStartAt = new Float64Array(n * n);
    if (this.contacts) {
      this.world.remove(this.contacts);
      this.contacts.geometry.dispose();
    }
    this.contacts = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      contactShadowMaterial(),
      n * n
    );
    this.contacts.count = 0;
    this.contacts.visible = false;
    this.contacts.renderOrder = 1;
    this.world.add(this.contacts);
    if (this.highlight) {
      this.world.remove(this.highlight);
      this.highlight.geometry.dispose();
      (this.highlight.material as THREE.Material).dispose();
    }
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
    if (this.pools) {
      this.world.remove(this.pools);
      this.pools.geometry.dispose();
    }
    this.pools = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(NIGHT.poolSize, NIGHT.poolSize),
      poolMaterial(),
      n * n
    );
    this.pools.count = 0;
    // Before the water (renderOrder 1): the static cache redraws the water
    // over everything at rest, so drawing pools after it while the board
    // turns made their edges over water flicker on and off.
    this.pools.renderOrder = 0;
    this.world.add(this.pools);
    if (this.fireflies) {
      this.world.remove(this.fireflies.points);
      this.fireflies.dispose();
    }
    this.fireflies = makeFireflies(n);
    this.fireflies.points.visible = this.night;
    this.fireflies.setViewportHeight(
      (this.canvasRect.height || window.innerHeight) * this.renderer.getPixelRatio()
    );
    this.world.add(this.fireflies.points);
    this.fireflyOverlay = [this.fireflies.points];
    this.waterOverlayDirty = true;
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -n * 0.74;
    s.right = s.top = n * 0.74;
    s.updateProjectionMatrix();
    this.fit();
    this.markDirty();
  }

  /** The puzzle's walks: their landings fly flags (see landingRoles). */
  private walks: readonly { from: string; to: string; lit?: boolean }[] = [];

  /** Sets the walks whose landings fly flags; call before sync() for a new puzzle. */
  setWalks(walks: readonly { from: string; to: string; lit?: boolean }[]): void {
    this.walks = walks;
  }

  /**
   * A landing's flag runs up its pole when the landing gets a job (people
   * board or get off here): the player sees the moment it starts to work.
   */
  private hoist(obj: THREE.Object3D): void {
    const flag = obj.getObjectByName('landingFlag');
    if (!flag) return;
    // Fly the cloth toward the camera, a little turned for depth, so the
    // pole never hides it, whichever way the landing faces.
    obj.updateWorldMatrix(true, false);
    const eye = flag.parent!.worldToLocal(this.camera.position.clone()).sub(flag.position);
    flag.rotation.y = Math.atan2(eye.x, eye.z) + HOIST.turn;
    if (prefersReducedMotion()) return;
    const top = flag.position.y;
    const low = flag.userData.low as number;
    const total = HOIST.delayMs + HOIST.ms;
    const pose = (u: number) => {
      // Pulled up hand over hand: slow start, slow stop at the top...
      flag.position.y = low + (top - low) * easeInOut(u);
      // ...and the cloth opens in the breeze as it rises, with a small flutter past full.
      flag.scale.x = HOIST.furled + (1 - HOIST.furled) * easeOutBack(Math.min(1, u * 1.25));
    };
    pose(0);
    void this.animate(total, (t) => {
      pose(Math.max(0, (t * total - HOIST.delayMs) / HOIST.ms));
    });
  }

  /** Shows a board. `placed` gets the squish-in animation. */
  sync(board: Board, placed?: number): void {
    this.flagProps([]);
    if (!this.terrain || board.size * board.size !== this.flowShown.length)
      this.setSize(board.size);
    this.board = board;
    this.boardSize = board.size;
    const channelsChanged = this.terrain!.setChannels(
      (i) =>
        board.cells[i]?.base === 'water' || board.cells[i]?.struct === 'spring'
    );
    this.terrain!.setTufts((i) => {
      const c = board.cells[i];
      return !!c && c.base !== 'water' && !c.struct && !c.ground;
    });

    // Compute river flow distances once for both prop orientations and water fill.
    const dist = flowDistances(board);
    const stops = boatStops(board);
    const roles = landingRoles(board, this.walks);
    const wickets = fenceWickets(board, this.walks);
    let propsChanged = false;

    // Props: rebuild only cells whose look changed.
    board.cells.forEach((cell, i) => {
      const spec = cell.struct ? specFor(board, i, cell, dist, stops, roles, wickets) : null;
      const sig = spec ? propSignature(spec) : '';
      const old = this.props.get(i);
      if ((old?.sig ?? '') === sig) return;
      propsChanged = true;
      if (old) {
        this.propsGroup.remove(old.obj);
        disposePropTree(old.obj);
        this.raisedGates.delete(old.obj);
      }
      if (!spec) {
        this.props.delete(i);
        return;
      }
      const obj = buildProp(spec);
      obj.userData.cell = i;
      obj.position.copy(this.cellPosition(i));
      this.propsGroup.add(obj);
      const mask = this.waterNeighborMask(i);
      this.shapeBase(obj, mask);
      const ring = obj.getObjectByName('water-ring') ?? null;
      this.props.set(i, {
        sig,
        obj,
        waterMask: mask,
        wheel: obj.getObjectByName('wheel') ?? null,
        foam: obj.getObjectByName('foam') ?? null,
        bubble: obj.getObjectByName('bubble') ?? null,
        ripple: ring?.userData.springRipple ? ring : null,
      });
      if (i === placed) this.squish(obj);
      if (spec.kind === 'landing' && (spec.links ?? 0) > 0) this.hoist(obj);
    });

    // Rock and reeds never change; reeds sit lower once water reaches them.
    board.cells.forEach((cell, i) => {
      // A landing brings its own flat stones (props.landing).
      const covered =
        cell.ground === 'rock' &&
        cell.struct !== null &&
        (hasBase(cell) || cell.struct === 'landing');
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
      propsChanged = true;
      if (old) {
        this.propsGroup.remove(old.obj);
        disposePropTree(old.obj);
      }
      if (!spec) {
        this.groundProps.delete(i);
        return;
      }
      const obj = buildProp(spec);
      obj.userData.cell = i;
      obj.position.copy(this.cellPosition(i));
      this.propsGroup.add(obj);
      const mask = this.waterNeighborMask(i);
      this.shapeBase(obj, mask);
      this.groundProps.set(i, {
        sig,
        obj,
        waterMask: mask,
        wheel: null,
        foam: null,
        bubble: null,
        ripple: null,
      });
    });

    // When water channels change, re-conform only props whose own 8-cell water
    // neighbourhood actually changed.
    if (channelsChanged) {
      this.props.forEach((entry, i) => {
        const mask = this.waterNeighborMask(i);
        if (mask !== entry.waterMask) {
          entry.waterMask = mask;
          this.shapeBase(entry.obj, mask);
          propsChanged = true;
        }
      });
      this.groundProps.forEach((entry, i) => {
        const mask = this.waterNeighborMask(i);
        if (mask !== entry.waterMask) {
          entry.waterMask = mask;
          this.shapeBase(entry.obj, mask);
          propsChanged = true;
        }
      });
    }

    if (propsChanged) {
      this.clearStaticBatch();
      if (this.contacts) syncContactShadows(this.contacts, this.props);
    }

    // Water: newly connected cells fill outward from the old frontier.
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
    this.wetMills = new Set(
      board.cells.flatMap((c, i) =>
        (c.struct === 'mill' || c.struct === 'millA') &&
        millTurns(board, dist, i)
          ? [i]
          : []
      )
    );
    this.updateSpinning();
    this.syncPools();
    this.markDirty();
  }

  /**
   * Night puzzles: dusk light, lanterns and windows glow, and every lit cell
   * gets a warm pool on the ground. Light is a material, like water: it always
   * shows, so the player sees the lit way while building.
   */
  setNight(on: boolean): void {
    this.night = on;
    this.sunBase = on ? NIGHT.sunIntensity : LIGHT.sunIntensity;
    this.sun.intensity = this.sunBase;
    this.sun.color.set(on ? NIGHT.sun : LIGHT.sun);
    this.hemi.color.set(on ? NIGHT.sky : LIGHT.sky);
    this.hemi.groundColor.set(on ? NIGHT.ground : LIGHT.ground);
    this.hemi.intensity = on ? NIGHT.hemiIntensity : LIGHT.hemiIntensity;
    this.renderer.toneMappingExposure = on ? NIGHT.exposure : LIGHT.exposure;
    this.scene.environment = this.studio.setNight(on);
    this.scene.environmentIntensity = on ? NIGHT.envIntensity : STUDIO.envIntensity;
    this.terrain?.setNight(on);
    if (this.fireflies) this.fireflies.points.visible = on;
    setBuildingNight(on);
    setLampGlow(on ? 1 : 0);
    setWindowFloor(on ? NIGHT.windowGlow : 0);
    document.body.classList.toggle('night', on);
    this.applyOrbit();
    this.syncPools();
    this.shadowsDirty = true;
    this.studio.invalidateAO();
    this.markDirty();
  }

  private syncPools(): void {
    const pools = this.pools;
    if (!pools) return;
    const board = this.board;
    // Open water needs no light (only landings must be lit), and a pool at
    // the waterline fights the moving water surface: it flickered as the
    // board turned and sank under the water as it filled. A bridge keeps its
    // pool, on the deck.
    const lit =
      this.night && board
        ? [...litCells(board)].filter((i) => {
            const c = board.cells[i];
            return c?.base !== 'water' || c.struct === 'bridge';
          })
        : [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const one = new THREE.Vector3(1, 1, 1);
    lit.forEach((i, k) => {
      const c = board?.cells[i];
      const y = c?.struct === 'bridge' ? this.standY(i) : this.markY(i);
      m.compose(this.cellPosition(i, y + 0.012), q, one);
      pools.setMatrixAt(k, m);
    });
    pools.count = lit.length;
    pools.instanceMatrix.needsUpdate = true;
    this.syncHalos();
    this.waterOverlayDirty = true;
  }

  /**
   * Night halo: a soft glow round every lantern's lamp. Static points, one
   * draw call, rebuilt only when the board changes.
   */
  private syncHalos(): void {
    const lamps: THREE.Vector3[] = [];
    if (this.night && this.board) {
      this.board.cells.forEach((c, i) => {
        if (c.struct !== 'lantern') return;
        const obj = this.props.get(i)?.obj;
        if (!obj) return;
        obj.updateWorldMatrix(true, false);
        lamps.push(obj.localToWorld(new THREE.Vector3(...NIGHT.halo.lamp.at)));
      });
    }
    const points = this.halos.lamp;
    points.geometry.dispose();
    points.geometry = new THREE.BufferGeometry().setFromPoints(lamps);
    points.visible = lamps.length > 0;
    if (!points.parent) this.world.add(points);
  }

  /**
   * Bring to life: mill gates whose mill turns lift their doors. Call after
   * setMillsRunning(true); resolves when the doors are up.
   */
  async openGates(): Promise<void> {
    if (!this.board) return;
    const doors = [...openGates(this.board)].flatMap((i) => {
      const entry = this.props.get(i);
      const door = entry?.obj.getObjectByName('gateDoor');
      if (!entry || !door || this.raisedGates.has(entry.obj)) return [];
      door.userData.y0 ??= door.position.y;
      return [
        {
          obj: entry.obj,
          door,
          y0: door.userData.y0 as number,
          drum: entry.obj.getObjectByName('gateDrum') ?? null,
          rope: entry.obj.getObjectByName('gateRope') ?? null,
        },
      ];
    });
    if (doors.length === 0) return;
    doors.forEach((d) => {
      this.maskProp(d.obj);
      this.raisedGates.add(d.obj);
    });
    await this.animateScaled(GATE.riseMs, (t) => {
      const e = easeInOut(t);
      doors.forEach((d) => {
        const rise = (d.door.userData.rise as number) * e;
        d.door.position.y = d.y0 + rise;
        // The drum winds the ropes in as the door rises.
        if (d.drum) d.drum.rotation.z = -e * GATE.drumTurns * Math.PI * 2;
        if (d.rope) {
          const len = d.rope.userData.len as number;
          d.rope.scale.y = Math.max(0.02, (len - rise) / len);
        }
      });
    });
    this.markDirty();
  }

  /** Lowers every raised gate door (the player builds again). */
  closeGates(): void {
    this.raisedGates.forEach((obj) => {
      const door = obj.getObjectByName('gateDoor');
      if (door) door.position.y = door.userData.y0 as number;
      const drum = obj.getObjectByName('gateDrum');
      if (drum) drum.rotation.z = 0;
      const rope = obj.getObjectByName('gateRope');
      if (rope) rope.scale.y = 1;
      this.unmaskProp(obj);
    });
    this.raisedGates.clear();
    this.markDirty();
  }

  /**
   * Wheels are machines, not materials: they stand still while the player
   * builds and turn only after Bring to life (playtest 2026-12-09).
   */
  setMillsRunning(on: boolean): void {
    if (!on) this.closeGates();
    if (this.millsRunning === on) return;
    this.millsRunning = on;
    this.updateSpinning();
    this.markDirty();
  }

  private updateSpinning(): void {
    this.spinning = this.millsRunning ? new Set(this.wetMills) : new Set();
    this.props.forEach((entry, i) => {
      if (entry.foam) entry.foam.visible = this.spinning.has(i);
    });
  }

  /** Skips the fill animation (first load, previews). */
  settleWater(): void {
    this.flowShown.set(this.flowTarget);
    this.terrain?.setFlow(this.flowShown);
    this.depthDirty = true;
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
    this.waterOverlayDirty = true;
    this.studio.invalidateAO();
  }

  /** Warm pulse on the pieces standing on `cells`; an empty list clears it. */
  flagProps(cells: readonly number[]): void {
    this.studio.invalidateAO();
    this.flagged.forEach((orig, mesh) => {
      (mesh.material as THREE.Material).dispose();
      mesh.material = orig;
    });
    this.flagged.clear();
    this.flaggedRoots.forEach((obj) => this.unmaskProp(obj));
    this.flaggedRoots.clear();
    for (const i of cells) {
      const root = this.props.get(i)?.obj;
      if (!root) continue;
      let hit = false;
      root.traverse((o) => {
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
        hit = true;
      });
      if (hit) {
        this.flaggedRoots.add(root);
        this.maskProp(root);
      }
    }
  }

  /** "Tink": a short red ring and a wobble. Consumes nothing. */
  refuse(i: number): void {
    const prop = this.props.get(i)?.obj;
    this.refusal.position.copy(this.cellPosition(i, this.surfaceY(i) + 0.03));
    const mat = this.refusal.material as THREE.MeshBasicMaterial;
    if (prop) this.maskProp(prop);
    void this.animate(360, (t) => {
      mat.opacity = 0.85 * (1 - t);
      if (prop) prop.rotation.z = Math.sin(t * Math.PI * 4) * 0.08 * (1 - t);
    }).then(() => {
      if (prop) this.unmaskProp(prop);
    });
  }

  /** Pieces mid-animation, so two tweens never fight over one piece. */
  private busyProps = new Set<THREE.Object3D>();

  /** The piece on a cell: a standing prop, else reeds underfoot. */
  private pieceAt(i: number): THREE.Object3D | undefined {
    return this.props.get(i)?.obj ?? this.groundProps.get(i)?.obj;
  }

  /**
   * Runs one short prop animation with the static batch off, then restores.
   * The ground slab under the piece stays put: only the plants move.
   */
  private animateProp(
    obj: THREE.Object3D,
    ms: number,
    step: (t: number) => void,
    restore: () => void
  ): void {
    if (this.busyProps.has(obj)) return;
    this.busyProps.add(obj);
    // Mask only this prop out of the merged static batch while it moves.
    this.maskProp(obj);
    const slabs = obj.children.filter((c) => c.name === 'base');
    const rest = slabs.map((c) => ({
      c,
      pos: c.position.clone(),
      quat: c.quaternion.clone(),
      scale: c.scale.clone(),
    }));
    const objPos = obj.position.clone();
    const objQuat = obj.quaternion.clone();
    const inv = new THREE.Quaternion();
    const want = new THREE.Vector3();
    const pin = () => {
      inv.copy(obj.quaternion).invert();
      for (const r of rest) {
        // Keep the slab where it stood: undo the piece's move, turn and squash.
        want
          .copy(r.pos)
          .applyQuaternion(objQuat)
          .add(objPos)
          .sub(obj.position)
          .applyQuaternion(inv)
          .divide(obj.scale);
        r.c.position.copy(want);
        r.c.quaternion.copy(inv).multiply(objQuat).multiply(r.quat);
        r.c.scale.set(
          r.scale.x / obj.scale.x,
          r.scale.y / obj.scale.y,
          r.scale.z / obj.scale.z
        );
      }
    };
    void this.animate(ms, (t) => {
      step(t);
      pin();
    }).then(() => {
      restore();
      for (const r of rest) {
        r.c.position.copy(r.pos);
        r.c.quaternion.copy(r.quat);
        r.c.scale.copy(r.scale);
      }
      this.busyProps.delete(obj);
      this.unmaskProp(obj);
    });
  }

  /** "Boing": a small squash, hop and settle on the piece standing on cell `i`. */
  bounce(i: number): void {
    const obj = this.pieceAt(i);
    if (!obj || prefersReducedMotion()) return;
    const rest = obj.position.y;
    this.animateProp(
      obj,
      HOP.ms,
      (t) => {
        // Quick crouch (0..0.22), spring up and land (0.22..1) with a soft settle.
        const crouch = t < 0.22 ? Math.sin((t / 0.22) * Math.PI * 0.5) : 0;
        const air = t < 0.22 ? 0 : Math.sin(((t - 0.22) / 0.78) * Math.PI);
        const settle = Math.sin(t * Math.PI * 3) * (1 - t) * 0.03;
        obj.position.y = rest + air * HOP.height;
        const sxz = 1 + crouch * HOP.squash * 0.5 - air * HOP.squash * 0.25 - settle;
        obj.scale.set(
          sxz,
          1 - crouch * HOP.squash + air * HOP.squash * 0.35 + settle,
          sxz
        );
      },
      () => {
        obj.position.y = rest;
        obj.scale.set(1, 1, 1);
      }
    );
  }

  /** Leaf rustle: a short sway on reeds or a bush that someone brushes past. */
  wiggle(i: number): void {
    const obj = this.pieceAt(i);
    if (!obj || prefersReducedMotion()) return;
    const { x, z } = obj.rotation;
    this.animateProp(
      obj,
      WIGGLE.ms,
      (t) => {
        const fade = 1 - t;
        obj.rotation.z = z + Math.sin(t * Math.PI * WIGGLE.swings) * WIGGLE.angle * fade;
        obj.rotation.x =
          x + Math.sin(t * Math.PI * WIGGLE.swings + 1.3) * WIGGLE.angle * 0.5 * fade;
      },
      () => {
        obj.rotation.x = x;
        obj.rotation.z = z;
      }
    );
  }

  /** Swings the wicket on side `side` of fence cell `i` (see WICKET_SWING). */
  swingWicket(i: number, side: number): void {
    const obj = this.props.get(i)?.obj;
    let leaf: THREE.Object3D | undefined;
    obj?.traverse((o) => {
      if (o.name === 'fenceWicket' && o.userData.side === side) leaf = o;
    });
    if (!leaf || leaf.userData.swinging || prefersReducedMotion()) return;
    const gate = leaf;
    const W = WICKET_SWING;
    const sign = gate.userData.sign as number;
    gate.userData.swinging = true;
    void this.animateScaled(W.ms, (t) => {
      let a: number;
      if (t < W.open) a = easeOutBack(t / W.open);
      else if (t < W.shut) a = 1;
      else {
        // Falls shut, then a small knock back off the latch.
        const u = (t - W.shut) / (1 - W.shut);
        a = u < 0.7 ? 1 - easeInOut(u / 0.7) : W.rattle * Math.sin(((u - 0.7) / 0.3) * Math.PI);
      }
      gate.rotation.y = sign * W.angle * a;
      this.markDirty();
    }).then(() => {
      gate.rotation.y = 0;
      gate.userData.swinging = false;
      this.markDirty();
    });
  }

  /** Screen point (CSS px) at the middle of the board, for messages. */
  boardCenterOnScreen(): { x: number; y: number } {
    return this.toScreen(new THREE.Vector3(0, 0.2, 0));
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
        this.sun.intensity = this.sunBase * (1 + level * 0.14);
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
    this.sun.intensity = this.sunBase;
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
    const rect = this.canvasRect;
    _rayNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    _raycaster.setFromCamera(_rayNdc, this.camera);
    for (const hit of _raycaster.intersectObjects(this.propsGroup.children, true)) {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
        if (typeof o.userData.cell === 'number') return o.userData.cell;
      }
    }
    const hit = _raycaster.ray.intersectPlane(_groundPlane, _planeHit);
    if (!hit) return null;
    const n = this.board.size;
    const c = Math.floor(hit.x + n / 2);
    const r = Math.floor(hit.z + n / 2);
    return r >= 0 && r < n && c >= 0 && c < n ? r * n + c : null;
  }

  /** Bitmask of outer slab corner + 8-neighbour water cells (0 = standard square base). */
  private waterNeighborMask(i: number): number {
    const board = this.board;
    if (!board) return 0;
    const n = board.size;
    const c = i % n;
    const r = Math.floor(i / n);
    let mask = 0;
    if ((c === 0 || c === n - 1) && (r === 0 || r === n - 1)) mask |= 1 << 8;
    let bit = 0;
    for (let dr = -1; dr <= 1; dr++) {
      const nr = r + dr;
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nc = c + dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
          const nb = board.cells[nr * n + nc];
          if (nb && (nb.base === 'water' || nb.struct === 'spring')) {
            mask |= 1 << bit;
          }
        }
        bit++;
      }
    }
    return mask;
  }

  /**
   * Conforms a prop's full-cell base (and perimeter cobbles/pebbles) to both
   * the slab's rounded outer corners and any adjacent water channel curves, so
   * bushes, houses, boulders, and walls round into the river just like meadow.
   */
  private shapeBase(obj: THREE.Object3D, mask: number): void {
    const terrain = this.terrain;
    const n = this.boardSize;
    if (!terrain) return;
    const shape = mask !== 0;
    this.propsGroup.updateMatrixWorld(true);
    _shapeToBoard.copy(this.propsGroup.matrixWorld).invert();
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
        _shapeM.multiplyMatrices(_shapeToBoard, o.matrixWorld);
        _shapeBack.copy(_shapeM).invert();
        const g = new THREE.BoxGeometry(BASE.size, h, BASE.size, 8, 1, 8);
        const p = g.getAttribute('position') as THREE.BufferAttribute;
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
          _shapeV.set(lx, ly - bevelDrop, lz).applyMatrix4(_shapeM);
          const [rx, rz] = roundCorner(_shapeV.x, _shapeV.z, n / 2);
          const dig = terrain.bankDigAt(rx, rz);
          const wy =
            ly >= 0
              ? _shapeV.y + (dropSpan - BASE.top * 0.9) * dig
              : _shapeV.y + dropSpan * dig * 0.65;
          _shapeV.set(rx, wy, rz).applyMatrix4(_shapeBack);
          p.setXYZ(k, _shapeV.x, _shapeV.y, _shapeV.z);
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
          _shapeM.multiplyMatrices(_shapeToBoard, child.matrixWorld);
          _shapeBack.copy(_shapeM).invert();
          for (let k = 0; k < pos.count; k++) {
            _shapeV.set(orig[k * 3]!, orig[k * 3 + 1]!, orig[k * 3 + 2]!).applyMatrix4(_shapeM);
            const [rx, rz] = roundCorner(_shapeV.x, _shapeV.z, n / 2);
            const dig = terrain.bankDigAt(rx, rz);
            const wy = _shapeV.y + (dropSpan - BASE.top * 1.35) * dig;
            _shapeV.set(rx, wy, rz).applyMatrix4(_shapeBack);
            pos.setXYZ(k, _shapeV.x, _shapeV.y, _shapeV.z);
          }
          pos.needsUpdate = true;
          child.geometry.computeVertexNormals();
        });
      }
    });
  }

  cellPosition(i: number, y = 0): THREE.Vector3 {
    const n = this.boardSize;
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

  /** Screen position (CSS px) of a world point (uses cached canvas rect, zero reflows). */
  toScreen(v: THREE.Vector3): { x: number; y: number } {
    _projVec.copy(v).project(this.camera);
    const rect = this.canvasRect;
    return {
      x: rect.left + ((_projVec.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - _projVec.y) / 2) * rect.height,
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
    this.syncStaticBatch();
    if (this.shadowsDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
    }
    this.studio.render(this.scene, this.camera, this.boardSize, {
      depthDirty: true,
      scissorCss: null,
    });
    this.depthDirty = false;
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
    if (this.night) {
      const bg = ctx.createRadialGradient(
        side * 0.72,
        side * 0.18,
        0,
        side * 0.72,
        side * 0.18,
        side * 1.15
      );
      bg.addColorStop(0, hex(NIGHT.skyBg.inner));
      bg.addColorStop(0.45, hex(NIGHT.skyBg.mid));
      bg.addColorStop(1, hex(NIGHT.skyBg.outer));
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, side, side);
      const mx = side * 0.82;
      const my = side * 0.14;
      const halo = ctx.createRadialGradient(mx, my, 0, mx, my, side * 0.14);
      halo.addColorStop(0, 'rgba(255, 245, 212, 0.92)');
      halo.addColorStop(0.18, 'rgba(255, 236, 188, 0.34)');
      halo.addColorStop(1, 'rgba(174, 192, 255, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, side, side);
    } else {
      const bg = ctx.createRadialGradient(side * 0.34, side * 0.26, 0, side * 0.34, side * 0.26, side * 1.25);
      bg.addColorStop(0, hex(PALETTE.paperLight));
      bg.addColorStop(0.42, hex(PALETTE.paper));
      bg.addColorStop(1, hex(PALETTE.paperDeep));
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, side, side);
    }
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

    if (this.tweens.length > 0) {
      this.markDirty();
      // A step may start a new tween (a walker brushing reeds). Those land in a
      // fresh list so the filter below cannot overwrite them.
      const running = this.tweens;
      this.tweens = [];
      const kept = running.filter((tw) => {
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
      this.tweens = kept.concat(this.tweens);
    }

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
    if (flowChanged) {
      this.terrain?.setFlow(this.flowShown);
      this.depthDirty = true;
    }
    this.terrain?.tick(dt);
    if (this.night) this.fireflies?.tick(dt);

    if (this.spinning.size > 0) {
      this.markDirty();
      this.spinning.forEach((i) => {
        const wheel = this.props.get(i)?.wheel;
        if (wheel) wheel.rotation.x -= dt * 1.6;
      });
    }
    if (this.spinning.size > 0) tickFoam(now / 1000);
    this.props.forEach((entry) => {
      if (entry.bubble)
        entry.bubble.position.y = 0.1 + Math.abs(Math.sin(now / 380)) * 0.05;
      if (entry.ripple) {
        const s = 0.21 + 0.035 * Math.sin(now / 420);
        entry.ripple.scale.set(s, s, 1);
      }
    });
    this.flagged.forEach((_, mesh) => {
      (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.25 + 0.2 * Math.sin(now / 260);
    });
    if (this.highlight && this.highlight.count > 0) {
      (this.highlight.material as THREE.MeshBasicMaterial).opacity =
        0.45 + 0.3 * Math.sin(now / 260);
    }
    this.tickers.forEach((fn) => fn(raw, now));
    this.celebration.tick(dt);
    if (this.celebration.isActive) {
      this.depthDirty = true;
      this.studio.invalidateAO();
      if (this.celebration.needsShadowUpdate) this.shadowsDirty = true;
    }
    this.syncStaticBatch();
    if (this.shadowsDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
    }
    const scissorCss = this.celebration.isActive ? null : this.stageScissorCss();
    const hasHighlights = (this.highlight?.count ?? 0) > 0;
    const hasFireflies = this.night && (this.fireflies?.points.visible ?? false);
    const allowStaticCache =
      !this.celebration.isActive &&
      this.flagged.size === 0 &&
      this.spinning.size === 0 &&
      this.maskedProps.size === 0;
    const overlayMeshes = allowStaticCache ? this.getWaterOverlays() : undefined;
    const overlayScissorCss = allowStaticCache
      ? hasHighlights
        ? scissorCss
        : this.waterScissorCss()
      : null;
    const postOverlays =
      allowStaticCache && hasFireflies ? this.fireflyOverlay : undefined;
    this.studio.render(this.scene, this.camera, this.boardSize, {
      depthDirty: this.depthDirty,
      scissorCss,
      overlayMeshes,
      overlayScissorCss,
      postOverlays,
      allowStaticCache,
    });
    this.depthDirty = false;
  }

  /** Collects animated transparent overlays (water, waterline rings, highlights). */
  private getWaterOverlays(): readonly THREE.Object3D[] {
    if (!this.waterOverlayDirty) return this.waterOverlayCache;
    const out: THREE.Object3D[] = [];
    if (this.terrain) out.push(this.terrain.waterSurfaceMesh);
    const collectRings = (root: THREE.Object3D) => {
      root.traverse((o) => {
        if (o.name === 'water-ring' && o.visible) out.push(o);
      });
    };
    collectRings(this.propsGroup);
    collectRings(this.actors);
    if (this.highlight && this.highlight.count > 0) out.push(this.highlight);
    this.waterOverlayCache = out;
    this.waterOverlayDirty = false;
    return out;
  }

  /** Tight CSS-px bounding box covering only flowing water cells (typically 5-18% of screen). */
  private waterScissorCss(): ScreenRect | null {
    if (!this.board || !this.terrain) return null;
    if (!this.waterRectDirty) return this.cachedWaterRect;
    this.waterRectDirty = false;
    const W = this.canvasRect.width || window.innerWidth;
    const H = this.canvasRect.height || window.innerHeight;
    const n = this.boardSize;
    const half = n / 2;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let anyWater = false;
    const projectPt = (x: number, y: number, z: number) => {
      _projVec.set(x, y, z).project(this.camera);
      const px = ((_projVec.x + 1) / 2) * W;
      const py = ((1 - _projVec.y) / 2) * H;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    };
    for (let i = 0; i < this.board.cells.length; i++) {
      const c = this.board.cells[i]!;
      if (c.base !== 'water' && c.struct !== 'spring') continue;
      anyWater = true;
      const cx = (i % n) - half + 0.5;
      const cz = Math.floor(i / n) - half + 0.5;
      for (const dx of [-0.62, 0.62]) {
        for (const dz of [-0.62, 0.62]) {
          projectPt(cx + dx, LEVEL.water + 0.04, cz + dz);
          projectPt(cx + dx, LEVEL.bed, cz + dz);
        }
      }
    }
    if (!anyWater) {
      this.cachedWaterRect = null;
      return null;
    }
    const rx = Math.max(0, Math.floor(x0));
    const ry = Math.max(0, Math.floor(y0));
    const rw = Math.max(1, Math.min(W, Math.ceil(x1)) - rx);
    const rh = Math.max(1, Math.min(H, Math.ceil(y1)) - ry);
    this.cachedWaterRect = { x: rx, y: ry, w: rw, h: rh };
    return this.cachedWaterRect;
  }

  private clearStaticBatch(): void {
    if (this.staticBatch) {
      this.world.remove(this.staticBatch.group);
      disposeStaticBatch(this.staticBatch);
      this.staticBatch = null;
    }
    this.staticBatchDirty = true;
  }

  private maskProp(obj: THREE.Object3D): void {
    const next = (this.maskedProps.get(obj) ?? 0) + 1;
    this.maskedProps.set(obj, next);
    if (next === 1 && this.staticBatch) {
      setStaticBatchPropMasked(this.staticBatch, obj, true);
    }
  }

  private unmaskProp(obj: THREE.Object3D): void {
    const cur = this.maskedProps.get(obj) ?? 0;
    if (cur <= 1) {
      this.maskedProps.delete(obj);
      if (this.staticBatch) {
        setStaticBatchPropMasked(this.staticBatch, obj, false);
      }
    } else {
      this.maskedProps.set(obj, cur - 1);
    }
  }

  /** Toggles the merged static board batch on at rest, off only during full-board celebration bounce. */
  private syncStaticBatch(): void {
    const canBatch = !this.celebration.hasPropAnim;
    if (!canBatch) {
      if (this.staticBatch && this.staticBatch.group.visible) {
        setStaticBatchVisible(this.staticBatch, false);
      }
      return;
    }
    if (this.staticBatchDirty) {
      // Wait until any freshly placed prop finishes its squish-in so rest transforms bake cleanly.
      if (this.maskedProps.size > 0) return;
      this.clearStaticBatch();
      this.staticBatch = buildStaticBatch(this.propsGroup);
      this.world.add(this.staticBatch.group);
      this.staticBatchDirty = false;
      setStaticBatchVisible(this.staticBatch, true);
      return;
    }
    if (this.staticBatch && !this.staticBatch.group.visible) {
      setStaticBatchVisible(this.staticBatch, true);
    }
  }

  /** Tight CSS-px screen bounding box covering board, tall props, and floor shadow. */
  private stageScissorCss(): ScreenRect | null {
    if (!this.board || !this.terrain) return null;
    if (!this.stageRectDirty && this.cachedStageRect) return this.cachedStageRect;
    const W = this.canvasRect.width || window.innerWidth;
    const H = this.canvasRect.height || window.innerHeight;
    const n = this.boardSize;
    const sp = this.terrain.shadowPos;
    const shadowHalf = n * 0.82;
    const boardHalf = n / 2 + 0.35;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    const projectPt = (x: number, y: number, z: number) => {
      _projVec.set(x, y, z).project(this.camera);
      const px = ((_projVec.x + 1) / 2) * W;
      const py = ((1 - _projVec.y) / 2) * H;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    };
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        projectPt(sp.x + sx * shadowHalf, LEVEL.slabBottom - 0.02, sp.z + sz * shadowHalf);
        projectPt(sx * boardHalf, LEVEL.slabBottom, sz * boardHalf);
        projectPt(sx * boardHalf, 1.5, sz * boardHalf);
      }
    }
    const rx = Math.max(0, Math.floor(x0));
    const ry = Math.max(0, Math.floor(y0));
    const rw = Math.max(1, Math.min(W, Math.ceil(x1)) - rx);
    const rh = Math.max(1, Math.min(H, Math.ceil(y1)) - ry);
    this.cachedStageRect = { x: rx, y: ry, w: rw, h: rh };
    this.stageRectDirty = false;
    return this.cachedStageRect;
  }

  private squish(obj: THREE.Object3D): void {
    this.maskProp(obj);
    void this.animate(MOTION.placeMs, (t) => {
      const e = easeOutBack(t);
      obj.scale.set(
        0.6 + 0.4 * e + 0.2 * (1 - t),
        0.4 + 0.6 * e,
        0.6 + 0.4 * e + 0.2 * (1 - t)
      );
    }).then(() => {
      this.unmaskProp(obj);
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
    if (cell.struct === 'millgate') return LEVEL.gateTop;
    if (cell.base === 'water') return LEVEL.water;
    return Math.max(this.standY(i), BASE.top);
  }

  private surfaceY(i: number): number {
    const cell = this.board?.cells[i];
    if (!cell) return 0;
    if (cell.struct === 'millgate') return LEVEL.gateTop;
    if (cell.struct === 'wall') return 0.34;
    if (cell.base === 'water') return LEVEL.water;
    return this.standY(i);
  }

  relayout(): void {
    const canvas = this.opts.canvas;
    const r = canvas.getBoundingClientRect();
    const w = r.width || window.innerWidth;
    const h = r.height || window.innerHeight;
    this.canvasRect = { left: r.left, top: r.top, width: w, height: h };
    this.renderer.setSize(w, h, false);
    this.studio.setSize(w, h);
    this.fireflies?.setViewportHeight(h * this.renderer.getPixelRatio());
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
    // Key light & softbox sit at the upper left by day, and swing to the upper
    // right by night so shadows and moonlight agree with the CSS moon.
    const a = this.azimuth;
    this.scene.environmentRotation.y = a;
    const side = this.night ? -LIGHT.sunLeft : LIGHT.sunLeft;
    this.sun.position.set(
      -Math.cos(a) * side - Math.sin(a) * LIGHT.sunBack,
      LIGHT.sunUp,
      Math.sin(a) * side - Math.cos(a) * LIGHT.sunBack
    );
    this.terrain?.aimShadow(this.sun);
    this.stageRectDirty = true;
    this.cameraVersion += 1;
    this.markDirty();
  }

  /**
   * Fits the board's rotation-invariant bounding cylinder into the free area
   * between UI insets, so spinning 360° never causes scale pumping.
   */
  private fit(): void {
    const el = Math.PI / 2 - THREE.MathUtils.degToRad(CAMERA.elevationDeg);
    const radius = (this.boardSize / 2 + 0.05) * Math.SQRT2;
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

/** Row and column steps: world directions 0 +z, 1 +x, 2 -z, 3 -x, then the
 *  diagonals between d and d+1. */
const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
] as const;

/** Index of the neighbour of `i` along STEPS[k], or -1 off the board. */
function stepIndex(board: Board, i: number, k: number): number {
  const n = board.size;
  const [dr, dc] = STEPS[k]!;
  const r = Math.floor(i / n) + dr;
  const c = (i % n) + dc;
  return r < 0 || c < 0 || r >= n || c >= n ? -1 : r * n + c;
}

/** Part of a fenced plot: a fence, or the fold once a fence stands beside it. */
function isPen(board: Board, i: number): boolean {
  const s = board.cells[i]?.struct;
  if (s === 'fence') return true;
  if (s !== 'fold') return false;
  return [0, 1, 2, 3].some((d) => board.cells[stepIndex(board, i, d)]?.struct === 'fence');
}

/** A plot cell's neighbours for fence(): pen sides, inner corners, walls. */
function plotLinks(board: Board, i: number): number {
  let links = 0;
  for (const d of [0, 1, 2, 3]) {
    const side = stepIndex(board, i, d);
    if (side >= 0 && isPen(board, side)) links |= 1 << d;
    if (board.cells[side]?.struct === 'wall') links |= 1 << (8 + d);
    const diag = stepIndex(board, i, 4 + d);
    if (diag >= 0 && isPen(board, diag)) links |= 1 << (4 + d);
  }
  return links;
}

/**
 * Wickets per fence cell, as a mask of world directions: where a walk
 * crosses the fence. A plot of joined fences no walk crosses still shows one
 * wicket, on its first open side, so the player sees people may pass.
 */
function fenceWickets(
  board: Board,
  walks: readonly { from: string; to: string; lit?: boolean }[]
): Map<number, number> {
  const out = fenceCrossings(board, walks);
  const isFence = (c: Cell | undefined) => c?.struct === 'fence';
  const seen = new Set<number>();
  board.cells.forEach((cell, start) => {
    if (cell.struct !== 'fence' || seen.has(start)) return;
    const plot = [start];
    seen.add(start);
    for (let k = 0; k < plot.length; k++)
      for (const j of neighbors(board.size, plot[k]!))
        if (!seen.has(j) && isFence(board.cells[j])) {
          seen.add(j);
          plot.push(j);
        }
    if (plot.some((j) => (out.get(j) ?? 0) > 0)) return;
    for (const j of plot) {
      const d = [0, 1, 2, 3].find((d) => {
        const k = stepIndex(board, j, d);
        return !(k >= 0 && isPen(board, k)) && board.cells[k]?.struct !== 'wall';
      });
      if (d !== undefined) return void out.set(j, 1 << d);
    }
  });
  return out;
}

/** How a prop sits on its cell, derived from its neighbours. */
function specFor(
  board: Board,
  i: number,
  cell: Cell,
  flowing: ReadonlyMap<number, number>,
  stops: readonly BoatStop[],
  roles: ReadonlyMap<number, LandingRole>,
  wickets: ReadonlyMap<number, number>
): PropSpec {
  const alongX = isWater(toward(board, i, 1)) || isWater(toward(board, i, 3));
  let turn = 0;
  let links = 0;
  switch (cell.struct) {
    case 'bridge':
      // The deck model runs along x; a 'col' bridge joins the cells above and below.
      turn = cell.span === 'col' ? 1 : 0;
      break;
    case 'millgate': {
      // The opening model runs along x and crosses the wall or hedge line
      // the gate stands in.
      const line = (c: Cell | undefined) =>
        c?.struct === 'wall' || c?.struct === 'millgate' || c?.struct === 'tree';
      turn = line(toward(board, i, 1)) || line(toward(board, i, 3)) ? 1 : 0;
      links = [0, 1, 2, 3].reduce((m, d) => {
        const s = toward(board, i, d)?.struct;
        return s === 'mill' || s === 'millA' ? m | (1 << d) : m;
      }, 0);
      break;
    }
    case 'fence':
      links = plotLinks(board, i) | ((wickets.get(i) ?? 0) << 12);
      break;
    case 'fold': {
      // Beside a fence the fold joins its plot; the sheep's ways out are
      // gaps in its rim.
      if (!isPen(board, i)) break;
      const sheep = stepper(board, 'sheep');
      const n = board.size;
      const dirs = [i + n, i + 1, i - n, i - 1];
      links = plotLinks(board, i);
      for (const d of [0, 1, 2, 3])
        if (!(links & (1 << d)) && toward(board, i, d) && sheep(i, dirs[d]!)) links |= 1 << (16 + d);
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
    case 'landing':
    case 'jetty': {
      const n = board.size;
      const dirs = [i + n, i + 1, i - n, i - 1];
      // A landing beside the spring faces the spring: it is river too.
      const spring = (c: Cell | undefined) =>
        cell.struct === 'landing' && c?.struct === 'spring';
      const flowDir = [0, 1, 3, 2].find((d) => {
        const c = toward(board, i, d);
        return (c && isWater(c) && flowing.has(dirs[d]!)) || spring(c);
      });
      turn =
        flowDir ??
        firstTurn(board, i, (c) => isWater(c), cell.struct === 'jetty' ? 3 : 0);
      if (cell.struct === 'landing') {
        // The plank reaches to where Mario's boat calls, so people step
        // on and off right at its end.
        const stop = stops.find((s) => s.cell === i);
        const at = stop ? dirs.indexOf(stop.water) : -1;
        if (at >= 0) turn = at;
        const role = roles.get(i);
        links = role === 'board' ? 1 : role === 'alight' ? 2 : 0;
      }
      break;
    }
    case 'house':
    case 'home':
    case 'bakery':
      turn = buildingTurn(board, i);
      break;
    case 'spring': {
      let rimMask = 0;
      let edgeMask = 0;
      for (let d = 0; d < 4; d++) {
        const nb = toward(board, i, d);
        if (nb === undefined) {
          rimMask |= 1 << d;
          edgeMask |= 1 << d;
        } else if (
          !isWater(nb) &&
          nb.struct !== 'mill' &&
          nb.struct !== 'millA' &&
          nb.struct !== 'landing'
        ) {
          rimMask |= 1 << d;
        }
      }
      // Prefer an outer board-edge side (back edges North/West first) for the
      // mossy springhead rocks; fall back to any closed land bank when inland.
      const headOrder = [2, 3, 0, 1];
      const headDir =
        headOrder.find((d) => (edgeMask & (1 << d)) !== 0) ??
        headOrder.find((d) => (rimMask & (1 << d)) !== 0);
      const headMask = headDir !== undefined ? 1 << headDir : 0;
      links = rimMask | (edgeMask << 4) | (headMask << 8);
      break;
    }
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
    links,
  };
}

/** A soft round glow texture: white in the middle, fading to nothing. */
let glowTex: THREE.CanvasTexture | null = null;
function glowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const s = 128;
  const el = document.createElement('canvas');
  el.width = el.height = s;
  const ctx = el.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  glowTex = new THREE.CanvasTexture(el);
  return glowTex;
}

/** Additive glow points for night halos (see NIGHT.halo). */
function makeHalos(
  look: { color: number; size: number; opacity: number },
  depthTest: boolean
): THREE.Points {
  const points = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      map: glowTexture(),
      color: look.color,
      // Points scale by half the canvas height over distance, which ignores
      // the narrow field of view; dividing by tan(fov/2) makes `size` cells.
      size: look.size / Math.tan(THREE.MathUtils.degToRad(CAMERA.fovDeg) / 2),
      sizeAttenuation: true,
      transparent: true,
      opacity: look.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest,
    })
  );
  // Before the water, like the pools, so a halo over water looks the same
  // turning and at rest.
  points.renderOrder = 0;
  points.frustumCulled = false;
  points.visible = false;
  return points;
}

let poolMat: THREE.MeshBasicMaterial | null = null;
/** Soft warm honey-gold light pool for a lit cell at night (additive, no depth write). */
function poolMaterial(): THREE.MeshBasicMaterial {
  if (poolMat) return poolMat;
  const s = 128;
  const el = document.createElement('canvas');
  el.width = el.height = s;
  const ctx = el.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,244,205,1)');
  g.addColorStop(0.26, 'rgba(255,216,136,0.78)');
  g.addColorStop(0.54, 'rgba(255,164,72,0.34)');
  g.addColorStop(0.8, 'rgba(255,132,44,0.08)');
  g.addColorStop(1, 'rgba(255,120,36,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(el);
  poolMat = new THREE.MeshBasicMaterial({
    map: tex,
    color: NIGHT.pool,
    transparent: true,
    opacity: NIGHT.poolOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return poolMat;
}

type NightFireflies = {
  points: THREE.Points;
  tick(dt: number): void;
  setViewportHeight(px: number): void;
  dispose(): void;
};

/**
 * Lazy golden fireflies drifting over the night diorama: 1 GPU draw call,
 * 0 ms CPU per frame (all drift & twinkle live in the vertex shader), custom
 * additive-RGB / normal-alpha blending so fireflies glow cleanly over both
 * the dark meadow and the twilight sky above the rim.
 */
function makeFireflies(boardSize: number): NightFireflies {
  const count = NIGHT.fireflies.count;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const span = Math.max(2, boardSize - 0.5);
  // Deterministic R2 quasirandom scatter (plastic constant) for organic 2D spread.
  const frac = (x: number) => x - Math.floor(x);
  for (let i = 0; i < count; i++) {
    const u = frac(0.5 + (i + 1) * 0.7548776662);
    const v = frac(0.5 + (i + 1) * 0.569840291);
    const w = frac(0.37 + (i + 1) * 0.61803398875);
    positions[i * 3] = (u - 0.5) * span;
    positions[i * 3 + 1] = 0.34 + w * 0.62;
    positions[i * 3 + 2] = (v - 0.5) * span;
    seeds[i * 4] = frac(u * 3.1 + v) * Math.PI * 2;
    seeds[i * 4 + 1] = 0.34 + v * 0.38;
    seeds[i * 4 + 2] = 0.22 + w * 0.28;
    seeds[i * 4 + 3] = frac(u + w * 1.7);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(CAMERA.fovDeg) / 2);
  const uniforms = {
    uTime: { value: 0 },
    uScale: { value: 1 },
    tDepth: { value: null as THREE.Texture | null },
    uInvResolution: { value: new THREE.Vector2(1, 1) },
    uUseDepthTex: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uScale;
      varying float vBlink;
      void main() {
        float phase = aSeed.x;
        float speed = aSeed.y;
        float rad = aSeed.z;
        vec3 pos = position;
        pos.x += sin(uTime * speed + phase) * rad;
        pos.z += cos(uTime * speed * 0.83 + phase * 1.37) * rad;
        pos.y += sin(uTime * speed * 1.25 + phase * 2.1) * 0.14;
        float wave = 0.5 + 0.5 * sin(uTime * (1.2 + aSeed.w * 1.15) + phase * 2.4);
        vBlink = 0.2 + 0.8 * pow(wave, 1.85);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((uScale * (0.65 + 0.55 * vBlink)) / max(1.0, -mv.z), 2.0, 24.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDepth;
      uniform vec2 uInvResolution;
      uniform float uUseDepthTex;
      varying float vBlink;
      void main() {
        if (uUseDepthTex > 0.5) {
          float sceneDepth = texture2D(tDepth, gl_FragCoord.xy * uInvResolution).r;
          if (gl_FragCoord.z > sceneDepth) discard;
        }
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p) * 2.0;
        if (r > 1.0) discard;
        float core = exp(-r * r * 14.0);
        float halo = pow(max(0.0, 1.0 - r), 2.3) * 0.58;
        float glow = clamp((core + halo) * vBlink, 0.0, 1.0);
        vec3 col = mix(vec3(0.15,
        1.45, 2.05), vec3(1.25,
        2.55, 2.85), core);
        gl_FragColor = vec4(col, glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    toneMapped: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });

  const points = new THREE.Points(geo, mat);
  points.renderOrder = 2;
  points.frustumCulled = false;
  points.visible = false;

  return {
    points,
    tick(dt: number) {
      uniforms.uTime.value += dt;
    },
    setViewportHeight(px: number) {
      uniforms.uScale.value =
        (NIGHT.fireflies.size / tanHalfFov) * Math.max(1, px) * 0.5;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

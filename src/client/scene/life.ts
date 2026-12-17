// Bring to life: the boat sails and the characters walk along the routes the
// engine finds. A failed route stops where it fails, so the player sees why.

import * as THREE from 'three';
import {
  boatRoute,
  boatStops,
  canStep,
  findStruct,
  neighbors,
  parseCell,
  rideOf,
  sheepRoute,
  stepper,
  walkRoute,
  type BoatStop,
  type Board,
  type Goal,
  type Puzzle,
} from '../../shared/engine.ts';
import { easeInOut, type Diorama } from './diorama.ts';
import { LEVEL, MOTION } from './look.ts';
import { buildBoat, buildSheep, buildWalker } from './props.ts';

export type Say = (at: THREE.Vector3, text: string) => void;

/** Yaw that makes an actor at `a` face `b` (same convention as travel()). */
function faceYaw(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.atan2(b.x - a.x, b.z - a.z) - Math.PI / 2;
}

/**
 * Yaw of the boat at the spring: facing the next water cell, or the jetty when
 * the route is a single cell. One owner, so the waiting boat and the sailing
 * boat start with the same heading and never swing round when the run begins.
 */
function boatStartYaw(
  d: Diorama,
  board: Board,
  path: number[]
): number | undefined {
  const spring = path[0];
  const jetty = findStruct(board, new Set(['jetty']))[0];
  const toward = path[1] ?? jetty;
  if (spring === undefined || toward === undefined) return undefined;
  return faceYaw(d.cellPosition(spring), d.cellPosition(toward));
}

/**
 * Before Bring to life, the cast waits where its run starts: the boat in the
 * spring pool, each walker at their door facing the first step of the route.
 */
export function placeIdle(d: Diorama, p: Puzzle, board: Board): void {
  d.actors.clear();
  d.markDirty();
  const goals = [p.main, ...p.stars];
  if (hasBoat(p)) {
    const route = boatRoute(board);
    const spring = route.path[0];
    if (spring !== undefined) {
      const boat = buildBoat();
      boat.userData.actorKind = 'boat';
      boat.position.copy(d.cellPosition(spring, LEVEL.water));
      boat.rotation.y = boatStartYaw(d, board, route.path) ?? 0;
      d.actors.add(boat);
    }
  }
  for (const g of goals) {
    if (g.type !== 'walk') continue;
    const from = parseCell(g.from, board.size);
    const to = parseCell(g.to, board.size);
    // Wait on the open side that faces the camera, so the player sees them.
    const open = neighbors(board.size, from).filter((n) =>
      canStep(board, from, n)
    );
    const front = (i: number) => d.toScreen(d.cellPosition(i)).y;
    const step =
      open.sort((a, b) => front(b) - front(a))[0] ??
      walkRoute(board, from, to).path[1] ??
      to;
    const walker = buildWalker(board.cells[from]?.who ?? null);
    walker.userData.actorKind = 'walker';
    const home = d.cellPosition(from, d.standY(from));
    // Same spot walk() starts from, just outside the walls.
    const out = d.cellPosition(step, home.y).sub(home).normalize();
    const door = home.clone().addScaledVector(out, DOOR_OUT);
    walker.position.copy(door);
    walker.rotation.y = faceYaw(home, door);
    d.actors.add(walker);
  }
  for (const g of goals) {
    if (g.type !== 'sheep') continue;
    // The flock always waits at the same spots in the fold's yard: placing
    // fences never moves it, so a gap in the pen stays in plain sight.
    const fold = parseCell(g.from, board.size);
    const centre = d.cellPosition(fold, d.standY(fold));
    const ahead = faceYaw(centre, centre.clone().add(new THREE.Vector3(0, 0, 1)));
    SHEEP_FLOCK.forEach((offset, k) => {
      const sheep = buildSheep(k);
      sheep.userData.actorKind = 'sheep';
      sheep.position.copy(centre).add(new THREE.Vector3(offset.at[0], 0, offset.at[1]));
      sheep.rotation.y = ahead + offset.yaw;
      d.actors.add(sheep);
    });
  }
}

/**
 * Mario's boat is on the river when a goal sails it or the puzzle has
 * landings: it is also the ferry that carries people between them.
 */
function hasBoat(p: Puzzle): boolean {
  return (
    [p.main, ...p.stars].some((g) => g.type === 'boat') ||
    (p.set.landing ?? 0) > 0 ||
    p.start.some((s) => s.kind === 'landing')
  );
}

/**
 * Two sheep leave the fold. `at`: where each waits in the fold's yard (x, z
 * cells from the fold centre, see SHEEP_PEN_YARD), `yaw` off facing +z.
 */
const SHEEP_FLOCK = [
  { at: [0.06, 0.3], yaw: 0.5, delayMs: 0, pace: 1, stride: 0.42, hop: 0.045 },
  { at: [-0.22, 0.27], yaw: -0.3, delayMs: 950, pace: 1.04, stride: 0.34, hop: 0.06 },
] as const;
/**
 * Silly sheep: each wanders off the straight line between cells by up to
 * `side` cells, at a few bends per cell, and dawdles a random extra
 * `dawdleMs` before setting off, so the two never walk in step.
 */
const SHEEP_WANDER = { side: 0.13, bends: 2, dawdleMs: 260 };
/**
 * A penned flock grazes after Bring to life: a few short strolls round its
 * pasture, each to a random spot up to `spread` cells off a cell centre, with
 * a pause between, kept `apart` cells from where the other sheep stands or
 * heads. Capped, so the scene comes to rest.
 */
const SHEEP_ROAM = { strolls: 6, pauseMs: [600, 1800], spread: 0.26, pace: 0.55, hop: 0.6, apart: 0.24, tries: 6 } as const;
/**
 * The fold's yard, in cells from the fold centre (the hut stands back and
 * left, the hay bale front right): where grazing sheep stand (`x`, `z`), the
 * lanes past the hut's sides, the hut's right wall and the yard's edge row.
 */
const SHEEP_PEN_YARD = { x: [-0.3, 0.3], z: [0.26, 0.38], lane: [-0.45, 0.43], hutX: -0.12, edgeZ: 0.32 } as const;
/** Sheep trot a little slower than people walk. */
const SHEEP_SPEED = 0.8;

/** Corner radius in cells: routes turn in soft arcs, not at sharp angles. */
/** Where a walker waits outside a building, in cells from its centre. */
const DOOR_OUT = 0.44;
const TURN_RADIUS = 0.4;
/** Share of the trip spent speeding up, and again slowing down. */
const RAMP = 0.15;

/** Straight legs joined by small arcs, so motion never stops at a cell. */
function smoothPath(points: THREE.Vector3[]): THREE.CurvePath<THREE.Vector3> {
  const pts = points.filter(
    (p, i) => i === 0 || p.distanceTo(points[i - 1]!) > 1e-4
  );
  const path = new THREE.CurvePath<THREE.Vector3>();
  let cursor = pts[0]!;
  for (let k = 1; k < pts.length; k++) {
    const p = pts[k]!;
    const next = pts[k + 1];
    if (next === undefined) {
      path.add(new THREE.LineCurve3(cursor, p));
      break;
    }
    const back = cursor.distanceTo(p);
    const fwd = p.distanceTo(next);
    const r = Math.min(TURN_RADIUS, back / 2, fwd / 2);
    const entry = p.clone().lerp(cursor, r / back);
    const exit = p.clone().lerp(next, r / fwd);
    path.add(new THREE.LineCurve3(cursor, entry));
    path.add(new THREE.QuadraticBezierCurve3(entry, p, exit));
    cursor = exit;
  }
  return path;
}

/**
 * Something on the route that reacts once when an actor comes within `reach`
 * of `at`: reeds and bushes rustle, a wicket swings open.
 */
type Brush = { cell: number; at: THREE.Vector3; reach?: number; act?: () => void };

/**
 * How close (in cells) to the cell centre an actor must be to rustle reeds or
 * a bush. Keep it above ~0.15: a sharp turn cuts the corner that close.
 */
const BRUSH_RADIUS = 0.22;

/** How near (cells) a walker is to a wicket when it starts to swing open. */
const WICKET_REACH = 0.5;

/**
 * The reeds and bushes along a route, and the wickets it goes through, in
 * the order the route reaches them. A wicket stands on the side of a fence
 * cell (fence() in props.ts), so it swings at the step into or out of one.
 */
function brushAlong(d: Diorama, board: Board, cells: number[]): Brush[] {
  const n = board.size;
  const out: Brush[] = [];
  cells.forEach((i, k) => {
    const c = board.cells[i];
    if (c && (c.struct === 'bush' || c.ground === 'reeds')) out.push({ cell: i, at: d.cellPosition(i) });
    const next = cells[k + 1];
    if (next === undefined) return;
    for (const [fence, other] of [
      [i, next],
      [next, i],
    ] as const) {
      if (board.cells[fence]?.struct !== 'fence') continue;
      const side = [n, 1, -n, -1].indexOf(other - fence);
      if (side < 0) continue;
      const at = d.cellPosition(fence).lerp(d.cellPosition(other), 0.43);
      out.push({ cell: fence, at, reach: WICKET_REACH, act: () => d.swingWicket(fence, side) });
    }
  });
  return out;
}

/**
 * Fraction of the distance covered at time fraction t: speed up over the
 * first `a` of the time, cruise, slow down over the last `b`.
 */
function trapezoid(t: number, a = RAMP, b = RAMP): number {
  const norm = 1 - a / 2 - b / 2;
  if (t < a) return t ** 2 / (2 * a) / norm;
  if (t > 1 - b) return 1 - (1 - t) ** 2 / (2 * b) / norm;
  return (a / 2 + (t - a)) / norm;
}

/**
 * A move that speeds up over its first `inCells` and slows down over its
 * last `outCells` (distance, not time), so a long trip still arrives gently.
 */
type Ease = { inCells?: number; outCells?: number };

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * One continuous move along the whole route: constant speed between a soft
 * start and stop, a steady hop, and a heading that follows the curve.
 */
async function travel(
  d: Diorama,
  actor: THREE.Object3D,
  points: THREE.Vector3[],
  cellsPerSecond: number,
  hop: number,
  stride: number,
  brush: Brush[] = [],
  ease?: Ease
): Promise<void> {
  const path = smoothPath(points);
  const length = path.getLength();
  if (length < 1e-4) return;
  // Ramps as time shares. By distance: at cruise speed 1, a ramp covering a
  // share f of the way takes 2f, so the trip takes 1 + fIn + fOut.
  let a = RAMP;
  let b = RAMP;
  let span = 1 / (1 - RAMP);
  if (ease) {
    const fa = Math.min(0.5, (ease.inCells ?? 0) / length) || RAMP / 2 / (1 - RAMP);
    const fb = Math.min(0.5, (ease.outCells ?? 0) / length) || RAMP / 2 / (1 - RAMP);
    span = 1 + fa + fb;
    a = (2 * fa) / span;
    b = (2 * fb) / span;
  }
  const startYaw = actor.rotation.y;
  const headingAt = (u: number) => {
    const tan = path.getTangentAt(u);
    return Math.atan2(tan.x, tan.z) - Math.PI / 2;
  };
  let heading = startYaw + wrapAngle(headingAt(0) - startYaw);
  const ms = ((length * span) / cellsPerSecond) * 1000;
  await d.animateScaled(ms, (t) => {
    const u = trapezoid(t, a, b);
    const walked = u * length;
    actor.position.copy(path.getPointAt(u));
    // Reeds and bushes rustle once, when the actor first comes close.
    for (let k = brush.length - 1; k >= 0; k--) {
      const b = brush[k]!;
      if (Math.hypot(actor.position.x - b.at.x, actor.position.z - b.at.z) < (b.reach ?? BRUSH_RADIUS)) {
        if (b.act) b.act();
        else d.wiggle(b.cell);
        brush.splice(k, 1);
      }
    }
    // Hops fade in and out so the actor lands cleanly at both ends.
    const fade = Math.min(1, walked / 0.3, (length - walked) / 0.3);
    actor.position.y +=
      Math.abs(Math.sin((walked / stride) * Math.PI)) * hop * fade;
    heading += wrapAngle(headingAt(Math.min(1, u + 0.001)) - heading);
    const turnIn = Math.min(1, walked / 0.4);
    actor.rotation.y = startYaw + (heading - startYaw) * easeInOut(turnIn);
  });
}

/** How long a walker takes to turn around once the goal is reached. */
const TURN_TO_PLAYER_MS = 280;

/** After arriving, the walker turns to face the player, back to the building. */
async function faceCamera(d: Diorama, actor: THREE.Object3D): Promise<void> {
  const from = actor.rotation.y;
  const to =
    from + wrapAngle(faceYaw(actor.position, d.camera.position) - from);
  await d.animateScaled(TURN_TO_PLAYER_MS, (t) => {
    actor.rotation.y = from + (to - from) * easeInOut(t);
  });
}

async function bump(d: Diorama, actor: THREE.Object3D): Promise<void> {
  const base = actor.position.clone();
  const fwd = new THREE.Vector3(
    Math.cos(actor.rotation.y),
    0,
    -Math.sin(actor.rotation.y)
  ).multiplyScalar(0.14);
  await d.animateScaled(380, (t) => {
    actor.position.copy(base).addScaledVector(fwd, Math.sin(t * Math.PI));
  });
}

/** How far the boat creeps toward the jetty (0 = water cell centre). Small, so the bow stops short of the deck. */
const BOAT_DOCK_PULL = 0.12;

/**
 * One walker's boat trip: they board at landing `from` and get off at `to`.
 * The walker resolves `ready` once they wait on the boarding landing; the
 * boat resolves `landed` once they stand on the far landing again.
 */
type Rider = {
  walker: Promise<THREE.Object3D>;
  from: number;
  to: number;
  ready: Deferred<THREE.Object3D>;
  landed: Deferred<void>;
};

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/**
 * Mario's boat sails from the spring toward the jetty. It calls at the
 * landings where someone boards or gets off: it waits for a rider, they step
 * in, it sails on, they step out, and the boat carries on to the jetty.
 */
export async function sailBoat(
  d: Diorama,
  board: Board,
  say: Say,
  riders: readonly Rider[] = []
): Promise<boolean> {
  const route = boatRoute(board);
  if (route.path.length === 0) return false;
  const boat = buildBoat();
  boat.userData.actorKind = 'boat';
  const stops = new Map(boatStops(board).map((s) => [s.cell, s]));
  const water = (k: number) => d.cellPosition(route.path[k]!, LEVEL.water);
  boat.position.copy(water(0)); // where placeIdle() left it waiting
  // Start with the heading it waited with, so it never swings round first.
  boat.rotation.y = boatStartYaw(d, board, route.path) ?? 0;
  d.actors.add(boat);
  // One glide from where the boat is to `end` (path cell `to` when omitted):
  // the last water cell is left out, so arriving beside a landing or the
  // jetty is a single soft curve, not a stop and then a sideways nudge.
  let k = 0;
  let moored = false; // the boat starts this leg from a landing
  const sail = async (to: number, end = water(to), mooring = false) => {
    const ease = { inCells: moored ? BOAT_EASE.leaveCells : 0, outCells: mooring ? BOAT_EASE.arriveCells : 0 };
    moored = mooring;
    if (to === k) {
      await glide(d, boat, end);
      return;
    }
    const points = [boat.position.clone()];
    for (let j = k + 1; j < to; j++) points.push(water(j));
    points.push(end);
    await travel(
      d,
      boat,
      points,
      MOTION.boatCellsPerSecond,
      0.015,
      1.4,
      brushAlong(d, board, route.path.slice(k + 1, to + 1)),
      ease
    );
    k = to;
  };
  const aboard = new Set<Rider>();
  const done = new Set<Rider>();
  const ats = [...new Set(riders.flatMap((r) => [stops.get(r.from)!.at, stops.get(r.to)!.at]))].sort(
    (a, b) => a - b
  );
  for (const at of ats) {
    // Calls at this bend of the river: drop riders off first, then pick
    // riders up; one who crosses to the other bank is dropped off after.
    for (;;) {
      const here = (cell: number) => stops.get(cell)!.at === at;
      const off = riders.find((r) => aboard.has(r) && here(r.to));
      const on = riders.find((r) => !aboard.has(r) && !done.has(r) && here(r.from));
      const landing = off?.to ?? on?.from;
      if (landing === undefined) break;
      await sail(at, callPoint(d, stops.get(landing)!), true);
      for (const r of riders) {
        if (!aboard.has(r) || r.to !== landing) continue;
        await stepOut(d, await r.walker, stops.get(landing)!);
        aboard.delete(r);
        done.add(r);
        r.landed.resolve();
      }
      for (const r of riders) {
        if (aboard.has(r) || done.has(r) || r.from !== landing) continue;
        await stepIn(d, boat, await r.ready.promise, stops.get(landing)!);
        aboard.add(r);
      }
    }
  }
  const jetty = findStruct(board, new Set(['jetty']))[0];
  const last = route.path.length - 1;
  const dock =
    route.ok && jetty !== undefined
      ? water(last).lerp(d.cellPosition(jetty, LEVEL.water), BOAT_DOCK_PULL)
      : undefined;
  await sail(last, dock, dock !== undefined);
  if (!route.ok) {
    await bump(d, boat);
    say(boat.position.clone().add(new THREE.Vector3(0, 0.6, 0)), '?');
  }
  return route.ok;
}

/** A rider sits this high above the water in Mario's boat (cells). */
const RIDE_SEAT = 0.07;
/** How far the boat pulls in from mid-stream toward a landing it calls at (cells). */
const BOAT_CALL_PULL = 0.16;
/** Where people step between the bank and the boat: the end of the landing's plank (cells from its centre). */
const PLANK_END = 0.42;
/** A boat moving across one bend (to the other bank) glides this long, keeping its heading. */
const BOAT_GLIDE_MS = 900;
/**
 * The boat leaves a landing and pulls in to one (or the jetty) slowly: it
 * speeds up and slows down over this much of the way (cells).
 */
const BOAT_EASE = { leaveCells: 0.6, arriveCells: 1.1 } as const;

/** Where the boat waits at a stop: in its water cell, pulled in toward the landing. */
function callPoint(d: Diorama, stop: BoatStop): THREE.Vector3 {
  const at = d.cellPosition(stop.water, LEVEL.water);
  return at.lerp(d.cellPosition(stop.cell, LEVEL.water), BOAT_CALL_PULL);
}

/** The end of a landing's plank, where people step on and off the boat. */
function plankEnd(d: Diorama, stop: BoatStop): THREE.Vector3 {
  const y = d.standY(stop.cell);
  return d.cellPosition(stop.cell, y).lerp(d.cellPosition(stop.water, y), PLANK_END);
}

/** Slides the boat to `to` keeping its heading (a short move across the river). */
async function glide(d: Diorama, boat: THREE.Object3D, to: THREE.Vector3): Promise<void> {
  const from = boat.position.clone();
  if (from.distanceTo(to) < 1e-3) return;
  await d.animateScaled(BOAT_GLIDE_MS, (t) => {
    boat.position.lerpVectors(from, to, easeInOut(t));
  });
}

/** The walker walks out along the plank and sits down in the boat. */
async function stepIn(
  d: Diorama,
  boat: THREE.Object3D,
  walker: THREE.Object3D,
  stop: BoatStop
): Promise<void> {
  const seat = boat.position.clone().add(new THREE.Vector3(0, RIDE_SEAT, 0));
  await travel(d, walker, [walker.position.clone(), plankEnd(d, stop), seat], MOTION.walkCellsPerSecond, 0.06, 0.5);
  boat.attach(walker);
}

/** The walker steps out onto the plank and walks onto the landing. */
async function stepOut(
  d: Diorama,
  walker: THREE.Object3D,
  stop: BoatStop
): Promise<void> {
  d.actors.attach(walker);
  const ashore = d.cellPosition(stop.cell, d.standY(stop.cell));
  await travel(d, walker, [walker.position.clone(), plankEnd(d, stop), ashore], MOTION.walkCellsPerSecond, 0.06, 0.5);
}

export async function walk(
  d: Diorama,
  board: Board,
  goal: Goal & { type: 'walk' },
  say: Say,
  rider?: Rider & { start: (walker: THREE.Object3D) => void }
): Promise<boolean> {
  const from = parseCell(goal.from, board.size);
  const to = parseCell(goal.to, board.size);
  const route = walkRoute(board, from, to, goal.lit === true);
  const who = board.cells[from]?.who ?? null;
  const walker = buildWalker(who);
  rider?.start(walker);
  walker.userData.actorKind = 'walker';
  const last = route.path.length - 1;
  const pointOf = (i: number, k: number) => {
    const p = d.cellPosition(i, d.standY(i));
    // Start at the door and stop at the destination's door, not inside.
    if (k === 0 || (route.ok && k === last)) {
      const other = d.cellPosition(route.path[k === 0 ? 1 : k - 1] ?? i);
      p.lerp(new THREE.Vector3(other.x, p.y, other.z), DOOR_OUT);
    }
    return p;
  };
  // Legs on foot, split where the route hops from landing to landing (a ride).
  const legs: { cells: number[]; ride: boolean }[] = [{ cells: [route.path[0]!], ride: false }];
  for (let k = 1; k < route.path.length; k++) {
    const a = route.path[k - 1]!;
    const b = route.path[k]!;
    if (!neighbors(board.size, a).includes(b)) {
      legs.push({ cells: [a, b], ride: true }, { cells: [b], ride: false });
    } else legs.at(-1)!.cells.push(b);
  }
  const start = pointOf(route.path[0]!, 0);
  walker.position.copy(start); // where placeIdle() left them waiting
  if (route.path.length > 1)
    walker.rotation.y = faceYaw(start, pointOf(route.path[1]!, 1));
  d.actors.add(walker);
  let k = 0;
  for (const leg of legs) {
    if (leg.ride) {
      // Wait on the landing for Mario's boat, ride, and walk on once ashore.
      if (rider) {
        rider.ready.resolve(walker);
        await rider.landed.promise;
      }
      k++;
      continue;
    }
    const points = leg.cells.map((i, j) => pointOf(i, k + j));
    k += leg.cells.length - 1;
    if (points.length > 1)
      await travel(
        d,
        walker,
        points,
        MOTION.walkCellsPerSecond,
        0.05,
        0.8,
        brushAlong(d, board, leg.cells)
      );
  }
  if (route.ok) await faceCamera(d, walker);
  else {
    await bump(d, walker);
    say(walker.position.clone().add(new THREE.Vector3(0, 0.55, 0)), '?');
  }
  return route.ok;
}

/**
 * A sheep's own way along a route: bends pushed a little to either side of
 * each straight stretch (SHEEP_WANDER). The ends stay put.
 */
function wander(points: THREE.Vector3[]): THREE.Vector3[] {
  const { side, bends } = SHEEP_WANDER;
  const out = [points[0]!];
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1]!;
    const b = points[k]!;
    const across = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x).normalize();
    for (let j = 1; j <= bends; j++) {
      const p = a.clone().lerp(b, j / (bends + 1));
      out.push(p.addScaledVector(across, (Math.random() * 2 - 1) * side));
    }
    out.push(b);
  }
  return out;
}

/**
 * Where a grazing sheep may go: its next cells from `cell`, a spot to stand
 * on in a cell, and the bends on the way from one cell to the next.
 */
type Pasture = {
  moves: (cell: number) => number[];
  spot: (cell: number) => THREE.Vector3;
  via: (from: number, to: number, at: THREE.Vector3) => THREE.Vector3[];
};

/**
 * A penned sheep grazes (SHEEP_ROAM): strolls from `cell` to itself or a
 * next cell of its pasture, kept apart from the rest of the flock. Stops once
 * the scene is reset.
 */
async function roam(
  d: Diorama,
  sheep: THREE.Object3D,
  cell: number,
  pasture: Pasture,
  offset: (typeof SHEEP_FLOCK)[number]
): Promise<void> {
  const R = SHEEP_ROAM;
  for (let n = 0; n < R.strolls; n++) {
    await d.animateScaled(R.pauseMs[0] + Math.random() * (R.pauseMs[1] - R.pauseMs[0]), () => {});
    if (sheep.parent !== d.actors) return;
    const options = [cell, ...pasture.moves(cell)];
    // Spots the rest of the flock stands on or heads for.
    const taken = d.actors.children
      .filter((o) => o !== sheep && o.userData.actorKind === 'sheep')
      .flatMap((o) => [o.position, o.userData.roamTo as THREE.Vector3 | undefined])
      .filter((p) => p !== undefined);
    const free = (at: THREE.Vector3) =>
      taken.every((p) => Math.hypot(p.x - at.x, p.z - at.z) >= R.apart);
    const pick = () => {
      const next = options[Math.floor(Math.random() * options.length)]!;
      return { next, at: pasture.spot(next) };
    };
    let choice = pick();
    for (let k = 1; k < R.tries && !free(choice.at); k++) choice = pick();
    // Nowhere free: stay put this time.
    if (!free(choice.at)) continue;
    sheep.userData.roamTo = choice.at;
    await travel(
      d,
      sheep,
      [sheep.position.clone(), ...pasture.via(cell, choice.next, sheep.position), choice.at],
      MOTION.walkCellsPerSecond * SHEEP_SPEED * offset.pace * R.pace,
      offset.hop * R.hop,
      offset.stride
    );
    cell = choice.next;
  }
}

/** A random point up to `r` cells off `p` along x and z. */
function jitter(p: THREE.Vector3, r: number): THREE.Vector3 {
  return p.add(new THREE.Vector3((Math.random() * 2 - 1) * r, 0, (Math.random() * 2 - 1) * r));
}

/**
 * The meadow a stopped flock reached: free meadow cells it may step between.
 * Each stroll stays inside two neighbouring cells, so it never cuts a corner.
 */
function meadowPasture(d: Diorama, board: Board): Pasture {
  const step = stepper(board, 'sheep');
  const grazes = (i: number) => {
    const c = board.cells[i];
    return c?.base === 'meadow' && c.struct === null;
  };
  return {
    moves: (i) => neighbors(board.size, i).filter((j) => grazes(j) && step(i, j)),
    spot: (i) => jitter(d.cellPosition(i, d.standY(i)), SHEEP_ROAM.spread),
    via: () => [],
  };
}

/**
 * The fold's pen: the fold and the fence plots joined to it. The sheep stay
 * inside it. In the fold they keep to its yard, the free strip in front of
 * the hut (+z); they reach the plots on the yard's sides (+z, +x, -x) by the
 * yard's edge, and never the plot behind the hut. A sheep that starts behind
 * the hut walks round its side first.
 */
function penPasture(d: Diorama, board: Board, fold: number, pen: ReadonlySet<number>): Pasture {
  const P = SHEEP_PEN_YARD;
  const n = board.size;
  const centre = d.cellPosition(fold, d.standY(fold));
  const local = (x: number, z: number) => centre.clone().add(new THREE.Vector3(x, 0, z));
  const behindHut = fold - n;
  const joined = (i: number) => (j: number) =>
    pen.has(j) && !((i === fold && j === behindHut) || (j === fold && i === behindHut));
  return {
    moves: (i) => neighbors(n, i).filter(joined(i)),
    spot: (i) =>
      i === fold
        ? local(P.x[0] + Math.random() * (P.x[1] - P.x[0]), P.z[0] + Math.random() * (P.z[1] - P.z[0]))
        : jitter(d.cellPosition(i, d.standY(i)), SHEEP_ROAM.spread),
    via: (from, to, at) => {
      const out: THREE.Vector3[] = [];
      if (from === fold && at.z - centre.z < P.z[0]) {
        // Behind or beside the hut: round its nearer side into the yard.
        const lane = at.x - centre.x > P.hutX ? P.lane[1] : P.lane[0];
        out.push(local(lane, at.z - centre.z), local(lane, P.edgeZ));
      }
      const side = (a: number, b: number) => (b === a + 1 ? P.lane[1] : b === a - 1 ? P.lane[0] : null);
      const x = from === fold ? side(fold, to) : to === fold ? side(fold, from) : null;
      if (x !== null) out.push(local(x, P.edgeZ));
      return out;
    },
  };
}

/**
 * The bends from the fold's yard out toward its neighbour `to`, round the
 * hut: by the yard's edge to the sides, and up the right lane to the back.
 */
function yardWay(d: Diorama, board: Board, fold: number, to: number): THREE.Vector3[] {
  const P = SHEEP_PEN_YARD;
  const centre = d.cellPosition(fold, d.standY(fold));
  const local = (x: number, z: number) => centre.clone().add(new THREE.Vector3(x, 0, z));
  if (to === fold + 1) return [local(P.lane[1], P.edgeZ)];
  if (to === fold - 1) return [local(P.lane[0], P.edgeZ)];
  if (to === fold - board.size) return [local(P.lane[1], P.edgeZ), local(P.lane[1], -P.edgeZ)];
  return [];
}

/** The fold and the fence plots joined to it, orthogonally. */
function penOf(board: Board, fold: number): Set<number> {
  const pen = new Set([fold]);
  const queue = [fold];
  while (queue.length > 0) {
    const i = queue.pop()!;
    for (const j of neighbors(board.size, i))
      if (!pen.has(j) && board.cells[j]?.struct === 'fence') {
        pen.add(j);
        queue.push(j);
      }
  }
  return pen;
}

/**
 * The sheep leave the fold toward the garden. Stopped by a fence or the
 * river, they graze where they stop (the goal holds) and then stroll round
 * their pen (roam); in the garden they munch the cabbages (it fails).
 */
export async function herd(
  d: Diorama,
  board: Board,
  goal: Goal & { type: 'sheep' },
  say: Say
): Promise<boolean> {
  const from = parseCell(goal.from, board.size);
  const to = parseCell(goal.to, board.size);
  const route = sheepRoute(board, from, to);
  const waiting = d.actors.children.filter((o) => o.userData.actorKind === 'sheep');
  waiting.forEach((o) => d.actors.remove(o));
  // Fenced in, the flock stays in its pen and grazes there: it never walks
  // out through a gap toward where it would be stopped.
  const pen = penOf(board, from);
  const penned = !route.ok && pen.size > 1;
  const cells = penned ? [] : route.path.slice(1, route.ok ? -1 : undefined);
  await Promise.all(
    SHEEP_FLOCK.map(async (offset, k) => {
      let sheep = waiting[k];
      if (!sheep) {
        sheep = buildSheep(k);
        sheep.position.copy(d.cellPosition(from, d.standY(from)));
      }
      sheep.userData.actorKind = 'sheep';
      d.actors.add(sheep);
      if (cells.length === 0) {
        // Penned or shut in: the goal holds, and the flock grazes its pen.
        if (!route.ok) {
          await d.animateScaled(offset.delayMs, () => {});
          void roam(d, sheep, from, penPasture(d, board, from, pen), offset);
        }
        return;
      }
      await d.animateScaled(offset.delayMs + Math.random() * SHEEP_WANDER.dawdleMs, () => {});
      const points = [
        sheep.position.clone(),
        ...yardWay(d, board, from, cells[0]!),
        ...cells.map((i) => d.cellPosition(i, d.standY(i))),
      ];
      // The second sheep stops a little behind the first.
      if (k > 0 && points.length > 2) points[points.length - 1]!.lerp(points.at(-2)!, 0.4);
      if (route.ok) {
        const garden = d.cellPosition(to, d.standY(to));
        points.push(points.at(-1)!.clone().lerp(garden, 0.45));
      }
      await travel(
        d,
        sheep,
        wander(points),
        MOTION.walkCellsPerSecond * SHEEP_SPEED * offset.pace,
        offset.hop,
        offset.stride
      );
      if (route.ok) await bump(d, sheep);
      // Penned: they graze on while the result shows (not awaited).
      else void roam(d, sheep, cells.at(-1)!, meadowPasture(d, board), offset);
    })
  );
  const lead = d.actors.children.find((o) => o.userData.actorKind === 'sheep');
  if (lead) say(lead.position.clone().add(new THREE.Vector3(0, 0.45, 0)), route.ok ? '!' : '♪');
  return !route.ok;
}

/** Runs the whole scene. Returns when every actor has finished. */
export async function bringToLife(
  d: Diorama,
  p: Puzzle,
  board: Board,
  say: Say
): Promise<void> {
  const sheep = d.actors.children.filter((o) => o.userData.actorKind === 'sheep');
  d.actors.clear();
  // The flock waits at the fold until it is let out.
  if (sheep.length > 0) d.actors.add(...sheep);
  d.setMillsRunning(true);
  d.markDirty();
  // The wheel turns first, then its gate rises: a chain the player can follow.
  await d.openGates();
  const goals = [p.main, ...p.stars];
  // One walker per distinct walk: a walk that shows as main and as a star
  // is the same person.
  const walks = goals.filter(
    (g, k): g is Goal & { type: 'walk' } =>
      g.type === 'walk' &&
      goals.findIndex((h) => h.type === 'walk' && h.from === g.from && h.to === g.to && h.lit === g.lit) === k
  );
  // One flock, even when the sheep goal shows twice.
  const flock = goals.find(
    (g): g is Goal & { type: 'sheep' } => g.type === 'sheep'
  );
  // Walkers who ride Mario's boat: it waits for them at their landing.
  const riders = walks.map((g) => {
    const route = walkRoute(board, parseCell(g.from, board.size), parseCell(g.to, board.size), g.lit === true);
    const ride = rideOf(board, route.path);
    if (!ride) return undefined;
    const walker = deferred<THREE.Object3D>();
    return {
      ...ride,
      walker: walker.promise,
      start: walker.resolve,
      ready: deferred<THREE.Object3D>(),
      landed: deferred<void>(),
    };
  });
  const rides = riders.filter((r) => r !== undefined);
  const herding = flock ? [herd(d, board, flock, say)] : [];
  if (rides.length === 0) {
    // Nobody rides: the boat sails first, then people walk (as before landings).
    if (hasBoat(p)) await sailBoat(d, board, say);
    await Promise.all([...walks.map((g) => walk(d, board, g, say)), ...herding]);
    return;
  }
  await Promise.all([
    sailBoat(d, board, say, rides),
    ...walks.map((g, k) => walk(d, board, g, say, riders[k])),
    ...herding,
  ]);
}

// Bring to life: the boat sails and the characters walk along the routes the
// engine finds. A failed route stops where it fails, so the player sees why.

import * as THREE from 'three';
import {
  boatRoute,
  canStep,
  findStruct,
  neighbors,
  parseCell,
  walkRoute,
  type Board,
  type Goal,
  type Puzzle,
} from '../../shared/engine.ts';
import { easeInOut, type Diorama } from './diorama.ts';
import { LEVEL, MOTION } from './look.ts';
import { buildBoat, buildWalker } from './props.ts';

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
  if (goals.some((g) => g.type === 'boat')) {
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
}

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

/** A reeds or bush cell on the route that rustles when passed. */
type Brush = { cell: number; at: THREE.Vector3 };

/**
 * How close (in cells) to the cell centre an actor must be to rustle reeds or
 * a bush. Keep it above ~0.15: a sharp turn cuts the corner that close.
 */
const BRUSH_RADIUS = 0.22;

/** The reeds and bushes along a route, in the order the route reaches them. */
function brushAlong(d: Diorama, board: Board, cells: number[]): Brush[] {
  return cells.flatMap((i) => {
    const c = board.cells[i];
    return c && (c.struct === 'bush' || c.ground === 'reeds')
      ? [{ cell: i, at: d.cellPosition(i) }]
      : [];
  });
}

/** Fraction of the distance covered at time fraction t: ease in, cruise, ease out. */
function trapezoid(t: number): number {
  const r = RAMP;
  const norm = 1 - r;
  if (t < r) return t ** 2 / (2 * r) / norm;
  if (t > 1 - r) return 1 - (1 - t) ** 2 / (2 * r) / norm;
  return (r / 2 + (t - r)) / norm;
}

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
  brush: Brush[] = []
): Promise<void> {
  const path = smoothPath(points);
  const length = path.getLength();
  if (length < 1e-4) return;
  const startYaw = actor.rotation.y;
  const headingAt = (u: number) => {
    const tan = path.getTangentAt(u);
    return Math.atan2(tan.x, tan.z) - Math.PI / 2;
  };
  let heading = startYaw + wrapAngle(headingAt(0) - startYaw);
  const ms = (length / cellsPerSecond / (1 - RAMP)) * 1000;
  await d.animateScaled(ms, (t) => {
    const u = trapezoid(t);
    const walked = u * length;
    actor.position.copy(path.getPointAt(u));
    // Reeds and bushes rustle once, when the actor first comes close.
    for (let k = brush.length - 1; k >= 0; k--) {
      const b = brush[k]!;
      if (Math.hypot(actor.position.x - b.at.x, actor.position.z - b.at.z) < BRUSH_RADIUS) {
        d.wiggle(b.cell);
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

export async function sailBoat(
  d: Diorama,
  board: Board,
  say: Say
): Promise<boolean> {
  const route = boatRoute(board);
  if (route.path.length === 0) return false;
  const boat = buildBoat();
  boat.userData.actorKind = 'boat';
  const points = route.path.map((i) => d.cellPosition(i, LEVEL.water));
  const jetty = findStruct(board, new Set(['jetty']))[0];
  if (route.ok && jetty !== undefined) {
    const last = points[points.length - 1]!;
    points.push(last.clone().lerp(d.cellPosition(jetty, LEVEL.water), BOAT_DOCK_PULL));
  }
  boat.position.copy(points[0]!); // where placeIdle() left it waiting
  // Start with the heading it waited with, so it never swings round first.
  boat.rotation.y = boatStartYaw(d, board, route.path) ?? 0;
  d.actors.add(boat);
  if (points.length > 1)
    await travel(
      d,
      boat,
      points,
      MOTION.boatCellsPerSecond,
      0.015,
      1.4,
      brushAlong(d, board, route.path)
    );
  if (!route.ok) {
    await bump(d, boat);
    say(boat.position.clone().add(new THREE.Vector3(0, 0.6, 0)), '?');
  }
  return route.ok;
}

export async function walk(
  d: Diorama,
  board: Board,
  goal: Goal & { type: 'walk' },
  say: Say
): Promise<boolean> {
  const from = parseCell(goal.from, board.size);
  const to = parseCell(goal.to, board.size);
  const route = walkRoute(board, from, to);
  const who = board.cells[from]?.who ?? null;
  const walker = buildWalker(who);
  walker.userData.actorKind = 'walker';
  const points = route.path.map((i, k) => {
    const p = d.cellPosition(i, d.standY(i));
    // Start at the door and stop at the destination's door, not inside.
    if (k === 0 || (route.ok && k === route.path.length - 1)) {
      const other = d.cellPosition(route.path[k === 0 ? 1 : k - 1] ?? i);
      p.lerp(new THREE.Vector3(other.x, p.y, other.z), DOOR_OUT);
    }
    return p;
  });
  walker.position.copy(points[0]!); // where placeIdle() left them waiting
  // Step out facing the way they walk, never sideways or backwards.
  if (points.length > 1)
    walker.rotation.y = faceYaw(points[0]!, points[1]!);
  d.actors.add(walker);
  if (points.length > 1)
    await travel(
      d,
      walker,
      points,
      MOTION.walkCellsPerSecond,
      0.05,
      0.8,
      brushAlong(d, board, route.path)
    );
  if (route.ok) await faceCamera(d, walker);
  else {
    await bump(d, walker);
    say(walker.position.clone().add(new THREE.Vector3(0, 0.55, 0)), '?');
  }
  return route.ok;
}

/** Runs the whole scene. Returns when every actor has finished. */
export async function bringToLife(
  d: Diorama,
  p: Puzzle,
  board: Board,
  say: Say
): Promise<void> {
  d.actors.clear();
  d.setMillsRunning(true);
  d.markDirty();
  const goals = [p.main, ...p.stars];
  if (goals.some((g) => g.type === 'boat')) await sailBoat(d, board, say);
  const walks = goals.filter(
    (g): g is Goal & { type: 'walk' } => g.type === 'walk'
  );
  await Promise.all(walks.map((g) => walk(d, board, g, say)));
}

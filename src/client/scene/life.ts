// Bring to life: the boat sails and the characters walk along the routes the
// engine finds. A failed route stops where it fails, so the player sees why.

import * as THREE from 'three';
import {
  boatRoute,
  findStruct,
  neighbors,
  parseCell,
  walkable,
  walkRoute,
  type Board,
  type Goal,
  type Puzzle,
} from '../../shared/engine.ts';
import { easeInOut, type Diorama } from './diorama.ts';
import { LEVEL, MOTION } from './look.ts';
import { buildBoat, buildWalker, whoColor } from './props.ts';

export type Say = (at: THREE.Vector3, text: string) => void;

/** The boat waits in the spring pool until Bring to life. */
const SPRING_BOAT_Y = 0.07;

/** Yaw that makes an actor at `a` face `b` (same convention as travel()). */
function faceYaw(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.atan2(b.x - a.x, b.z - a.z) - Math.PI / 2;
}

/**
 * Before Bring to life, the cast waits where its run starts: the boat in the
 * spring pool, each walker at their door facing the first step of the route.
 */
export function placeIdle(d: Diorama, p: Puzzle, board: Board): void {
  d.actors.clear();
  const goals = [p.main, ...p.stars];
  if (goals.some((g) => g.type === 'boat')) {
    const route = boatRoute(board);
    const spring = route.path[0];
    if (spring !== undefined) {
      const boat = buildBoat();
      boat.position.copy(d.cellPosition(spring, SPRING_BOAT_Y));
      const next = route.path[1];
      const jetty = findStruct(board, new Set(['jetty']))[0];
      const toward = next ?? jetty;
      if (toward !== undefined)
        boat.rotation.y = faceYaw(boat.position, d.cellPosition(toward));
      d.actors.add(boat);
    }
  }
  for (const g of goals) {
    if (g.type !== 'walk') continue;
    const from = parseCell(g.from, board.size);
    const to = parseCell(g.to, board.size);
    // Wait on the open side that faces the camera, so the player sees them.
    const open = neighbors(board.size, from).filter((n) => {
      const c = board.cells[n];
      return c !== undefined && walkable(c);
    });
    const front = (i: number) => d.toScreen(d.cellPosition(i)).y;
    const step =
      open.sort((a, b) => front(b) - front(a))[0] ??
      walkRoute(board, from, to).path[1] ??
      to;
    const walker = buildWalker(whoColor(board.cells[from]?.who ?? null));
    const home = d.cellPosition(from, d.standY(from));
    // Same spot walk() starts from: 0.38 cells out of the door.
    const out = d.cellPosition(step, home.y).sub(home).normalize();
    const door = home.clone().addScaledVector(out, 0.38);
    walker.position.copy(door);
    walker.rotation.y = faceYaw(home, door);
    d.actors.add(walker);
  }
}

async function travel(
  d: Diorama,
  actor: THREE.Object3D,
  points: THREE.Vector3[],
  cellsPerSecond: number,
  hop: number
): Promise<void> {
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1]!;
    const b = points[k]!;
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const startYaw = actor.rotation.y;
    let delta = heading - Math.PI / 2 - startYaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    await d.animate((a.distanceTo(b) / cellsPerSecond) * 1000, (t) => {
      const e = easeInOut(t);
      actor.position.lerpVectors(a, b, e);
      actor.position.y += Math.abs(Math.sin(t * Math.PI)) * hop;
      actor.rotation.y = startYaw + delta * Math.min(1, t * 3);
    });
  }
}

async function bump(d: Diorama, actor: THREE.Object3D): Promise<void> {
  const base = actor.position.clone();
  const fwd = new THREE.Vector3(
    Math.cos(actor.rotation.y),
    0,
    -Math.sin(actor.rotation.y)
  ).multiplyScalar(0.14);
  await d.animate(380, (t) => {
    actor.position.copy(base).addScaledVector(fwd, Math.sin(t * Math.PI));
  });
}

export async function sailBoat(
  d: Diorama,
  board: Board,
  say: Say
): Promise<boolean> {
  const route = boatRoute(board);
  if (route.path.length === 0) return false;
  const boat = buildBoat();
  const points = route.path.map((i, k) =>
    d.cellPosition(i, k === 0 ? SPRING_BOAT_Y : LEVEL.water)
  );
  const jetty = findStruct(board, new Set(['jetty']))[0];
  if (route.ok && jetty !== undefined) {
    const last = points[points.length - 1]!;
    points.push(last.clone().lerp(d.cellPosition(jetty, LEVEL.water), 0.32));
  }
  boat.position.copy(points[0]!);
  d.actors.add(boat);
  if (points.length > 1)
    await travel(d, boat, points, MOTION.boatCellsPerSecond, 0.015);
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
  const walker = buildWalker(whoColor(who));
  const points = route.path.map((i, k) => {
    const p = d.cellPosition(i, d.standY(i));
    // Start at the door and stop at the destination's door, not inside.
    if (k === 0 || (route.ok && k === route.path.length - 1)) {
      const other = d.cellPosition(route.path[k === 0 ? 1 : k - 1] ?? i);
      p.lerp(new THREE.Vector3(other.x, p.y, other.z), 0.38);
    }
    return p;
  });
  walker.position.copy(points[0]!); // where placeIdle() left them waiting
  d.actors.add(walker);
  if (points.length > 1)
    await travel(d, walker, points, MOTION.walkCellsPerSecond, 0.05);
  if (!route.ok) {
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
  const goals = [p.main, ...p.stars];
  if (goals.some((g) => g.type === 'boat')) await sailBoat(d, board, say);
  const walks = goals.filter(
    (g): g is Goal & { type: 'walk' } => g.type === 'walk'
  );
  await Promise.all(walks.map((g) => walk(d, board, g, say)));
}

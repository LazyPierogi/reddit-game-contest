import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  boxPolygon,
  centroid,
  convexHull,
  polygonBounds,
  scaleAbout,
} from './geometry.ts';

describe('spotlight geometry', () => {
  it('hulls a rotated cell footprint and drops interior points', () => {
    const diamond = [
      { x: 0, y: -10 },
      { x: 20, y: 0 },
      { x: 0, y: 10 },
      { x: -20, y: 0 },
    ];
    const hull = convexHull([...diamond, { x: 0, y: 0 }, { x: 3, y: 2 }]);
    assert.equal(hull.length, 4);
    for (const p of diamond) assert.ok(hull.some((h) => h.x === p.x && h.y === p.y));
  });

  it('keeps the tall silhouette of a lifted cell (footprint plus top)', () => {
    const foot = boxPolygon({ x: 0, y: 40, w: 30, h: 20 });
    const top = boxPolygon({ x: 0, y: 0, w: 30, h: 20 });
    const hull = convexHull([...foot, ...top]);
    const b = polygonBounds(hull);
    assert.deepEqual([b.x, b.y, b.w, b.h], [0, 0, 30, 60]);
  });

  it('handles degenerate input without throwing', () => {
    assert.deepEqual(convexHull([]), []);
    assert.equal(convexHull([{ x: 1, y: 1 }]).length, 1);
    assert.ok(convexHull([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }]).length <= 3);
  });

  it('scales about a point and finds the centroid', () => {
    const box = boxPolygon({ x: 10, y: 10, w: 20, h: 20 });
    const c = centroid(box);
    assert.deepEqual(c, { x: 20, y: 20 });
    const grown = scaleAbout(box, c, 1.5);
    const b = polygonBounds(grown);
    assert.deepEqual([b.x, b.y, b.w, b.h], [5, 5, 30, 30]);
  });
});

// The editor model: moving a fixed piece must not leave goals pointing at air.
// Mario, 2026-12-18: erase his home, place it elsewhere, and Barb stood at the
// old door, because the goals still named the old cell.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cellName, parseCell, type Goal, type Puzzle } from '../../shared/engine.ts';
import { PUZZLES } from '../../shared/puzzles.ts';
import { applyBrush, PALETTE_ITEMS, type Brush } from './model.ts';

const brush = (id: string): Brush => PALETTE_ITEMS.find((i) => i.id === id)!.brush;
const puzzle = (id: number): Puzzle => PUZZLES.find((p) => p.id === id)!;
const at = (p: Puzzle, ref: string) => parseCell(ref, p.size);
const erase = (p: Puzzle, ref: string) => applyBrush(p, at(p, ref), { type: 'clear' });
const put = (p: Puzzle, ref: string, id: string) => applyBrush(p, at(p, ref), brush(id));
const walkOf = (g: Goal) => (g.type === 'walk' ? g : null);

describe('editor model: fixed pieces and goals', () => {
  const p13 = puzzle(13); // Mario's home, one walk goal from it, a houses star
  const OLD = p13.anchors.find((a) => a.kind === 'home')!.cell; // read from the puzzle: Mario edits it
  const NEW = 'B1'; // a free meadow cell

  it('moves the goals with a home placed again after Eraser', () => {
    const moved = put(erase(p13, OLD), NEW, 'home-mario');
    assert.deepEqual(
      moved.anchors.find((a) => a.kind === 'home'),
      { kind: 'home', cell: NEW, who: 'Mario' }
    );
    const goals = [moved.main, ...moved.stars];
    assert.ok(goals.every((g) => g.type !== 'walk' || g.from === NEW));
    assert.ok(goals.every((g) => g.type !== 'houses' || g.home === NEW));
    assert.ok(!JSON.stringify(goals).includes(OLD), 'nothing still names the old cell');
  });

  it('still moves the goals when the home is placed straight onto a new cell', () => {
    const moved = put(p13, NEW, 'home-mario');
    assert.ok(!JSON.stringify([moved.main, ...moved.stars]).includes(OLD));
  });

  it('does not hand the goals to a different kind of piece', () => {
    const q = put(erase(p13, OLD), NEW, 'bakery');
    const walk = [q.main, ...q.stars].map(walkOf).find(Boolean);
    assert.equal(walk?.from, OLD, 'a bakery is not the home the walk starts from');
  });

  it('leaves the goals alone when two homes were erased and it is unclear which is which', () => {
    const p14 = puzzle(14); // Mario's home C1, Barb's home D2
    const both = erase(erase(p14, 'C1'), 'D2');
    const placed = put(both, 'B1', 'home-mario');
    assert.deepEqual([placed.main, ...placed.stars], [p14.main, ...p14.stars]);
    assert.equal(cellName(at(p14, 'B1'), p14.size), 'B1');
  });
});

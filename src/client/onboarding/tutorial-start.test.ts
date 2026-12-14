import assert from 'node:assert/strict';
import { it } from 'node:test';
import { demoCell, firstTool, focusCells } from './plan.ts';
import { evaluate, replay, startState } from '../../shared/engine.ts';
import { PUZZLES } from '../../shared/puzzles.ts';
import { eachSolution } from '../../shared/solver.ts';

// Keep the solver in tests only. A suggested first move must never cost a star.
for (const puzzle of PUZZLES) {
  it(`#${puzzle.id} can still earn three stars after any guided opening`, () => {
    const state = startState(puzzle);
    const tool = firstTool(puzzle, state.board);
    const pending = new Set(focusCells(puzzle, state, tool).spot);
    const demo = demoCell(puzzle, state, tool);
    assert.ok(demo !== null && pending.has(demo));
    eachSolution(puzzle, ({ actions }) => {
      for (const move of actions) {
        if (!pending.has(move.cell) || (move.t === 'strike' ? 'pickaxe' : move.tool) !== tool)
          continue;
        const run = replay(puzzle, [move, ...actions.filter((a) => a !== move)]);
        if (run.invalidAt !== null) continue;
        const result = evaluate(puzzle, run.state.board);
        if (result.main && result.stars.every(Boolean)) pending.delete(move.cell);
      }
      return pending.size === 0;
    });
    assert.deepEqual([...pending], []);
  });
}

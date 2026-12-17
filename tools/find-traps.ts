// Trap finder: lists every river (water, bridge, strikes) that meets a puzzle's
// main goal, shortest first, and for each one the houses, trees and mills
// layouts that score exactly two stars (which star they miss) or all three.
// Use it to find the obvious plan (the trap fixture in
// src/shared/puzzles.test.ts) after a start board changes, or to check that a
// new puzzle has a believable trap.
//
//   node --experimental-strip-types --no-warnings=ExperimentalWarning \
//     tools/find-traps.ts <puzzle id> [how many rivers, default 6]
//
// "miss0" is the first bonus star, "miss1" the second, "miss2" the third.
// Not part of the build; never imported by the client or the server.

import { PUZZLES } from '../src/shared/puzzles.ts';
import { connectedSets } from '../src/shared/solver.ts';
import { startState, apply, check, evaluate, findStruct, cellName, type Action, type Puzzle, type GameState } from '../src/shared/engine.ts';

const id = Number(process.argv[2]);
const p = PUZZLES.find(x => x.id === id)! as Puzzle;
const st0 = startState(p);
const n = st0.board.size;
const spring = findStruct(st0.board, new Set(['spring']))[0]!;
const W = p.set.water ?? 0;
const subsets = <T,>(a: T[], k: number): T[][] => k === 0 ? [[]] : a.length < k ? [] : [...subsets(a.slice(1), k - 1).map(s => [a[0]!, ...s]), ...subsets(a.slice(1), k)];
const run = (acts: Action[]): GameState | null => { let s = st0; for (const a of acts) { if (check(p, s, a)) return null; s = apply(p, s, a); } return s; };
const wallCells = st0.board.cells.map((c, i) => c.struct === 'wall' ? i : -1).filter(i => i >= 0);
const infra: { water: number[]; bridge: number[]; strikes: number[]; acts: Action[] }[] = [];
connectedSets(n, [spring], (i) => { const c = st0.board.cells[i]!; return c.base === 'meadow' && c.ground !== 'rock' && (c.struct === null || c.struct === 'wall'); }, W, (water) => {
  const wacts: Action[] = water.map(cell => ({ t: 'place', tool: 'water', cell }));
  const wet = run(wacts); if (!wet) return;
  const bridgeOpts: number[][] = [[]];
  if ((p.set.bridge ?? 0) > 0) for (const i of water) if (!check(p, wet, { t: 'place', tool: 'bridge', cell: i })) bridgeOpts.push([i]);
  for (const b of bridgeOpts) for (let k = 0; k <= (p.set.pickaxe ?? 0); k++) for (const sk of subsets(wallCells, k)) {
    const acts: Action[] = [...wacts, ...b.map(cell => ({ t: 'place', tool: 'bridge', cell } as Action)), ...sk.map(cell => ({ t: 'strike', cell } as Action))];
    const s = run(acts); if (!s) continue;
    if (evaluate(p, s.board).main) infra.push({ water: [...water], bridge: b, strikes: sk, acts });
  }
});
infra.sort((a, b) => (a.water.length + a.bridge.length + a.strikes.length) - (b.water.length + b.bridge.length + b.strikes.length));
console.log('infra configs meeting main:', infra.length);
const nm = (xs: number[]) => xs.map(i => cellName(i, n)).join(',');
const kinds = ['house', 'tree', 'mill'] as const;
const limit = Number(process.argv[3] ?? 6);
for (const inf of infra.slice(0, limit)) {
  const base = run(inf.acts)!;
  const free = base.board.cells.map((c, i) => (c.struct === null && c.base === 'meadow' && c.ground !== 'reeds') ? i : -1).filter(i => i >= 0);
  const out: Record<string, { n: number; ex: string }> = {};
  const rec = (ki: number, s: GameState, used: number[], desc: string[]) => {
    if (ki === kinds.length) {
      const r = evaluate(p, s.board); if (!r.main) return;
      const cnt = r.stars.filter(Boolean).length;
      if (cnt === 2) { const k = 'miss' + r.stars.findIndex(x => !x); (out[k] ??= { n: 0, ex: desc.join(' ') }).n++; }
      if (cnt === 3) { (out['three'] ??= { n: 0, ex: desc.join(' ') }).n++; }
      return;
    }
    const kind = kinds[ki]!; const cnt = p.set[kind] ?? 0;
    for (const combo of subsets(free.filter(i => !used.includes(i)), cnt)) {
      let s2: GameState | null = s;
      for (const cell of combo) { s2 = check(p, s2!, { t: 'place', tool: kind, cell }) ? null : apply(p, s2!, { t: 'place', tool: kind, cell }); if (!s2) break; }
      if (s2) rec(ki + 1, s2, [...used, ...combo], cnt ? [...desc, `${kind}:${nm(combo)}`] : desc);
    }
  };
  rec(0, base, [], []);
  console.log(`\nriver ${nm(inf.water)} | bridge ${nm(inf.bridge)} | strike ${nm(inf.strikes)}`);
  for (const [k, v] of Object.entries(out)) console.log('  ', k, v.n, v.ex);
}

---
name: puzzle-design
description: Design and tune Clayhaven daily puzzles and dioramas. Use when creating a new puzzle, refining an existing puzzle in src/shared/puzzles.ts, or interpreting solver openness and slack metrics during playtesting.
---

Living-experiment guide for crafting Clayhaven puzzles. Solver numbers are a **compass**, never a cage: hands-on playfeel in `npm run local` outranks pre-playtest bands.

## Core Design Principles

- **Serve both motivations.** Every puzzle pairs **Mastery (Strategy)** — a readable trick that takes real thought to earn 3★ — with **Creativity (Design & Construction)** — room to shape a charming, personal diorama worth sharing.
- **Breathing slack beats brittle locks.** Giving `+1` on a core shaping tool (such as `+1 water`) often raises `plans` well past 3 while keeping `layouts` bounded and the 3★ trick just as sharp. More river shapes mean higher fun and genuine alternative 3★ solutions without making the puzzle easy.
- **Flourish pieces reward construction.** Including an optional piece that no goal requires (such as `tree: 1`) lets players compose their village and personalize their share card. Because it still occupies a real cell, placement remains intentional.
- **Soft terrain over hard blockers.** Prefer `reeds` (water and walking allowed, building blocked) and `rock` (walking and building allowed, water blocked) to guide flow organically instead of walling off cells with extra `bush` or `boulder` blockers. The board reads more naturally and looks richer.

## Hard Invariants vs. Soft Guides

**Hard invariants (must hold for every puzzle):**
1. **Start board unmet:** `evaluate(p, startBoard(p)).main === false`.
2. **Solvable for 3★:** `solve(p)` finds a valid 3-star solution.
3. **The trick still holds:** the obvious plan (the trap fixture in `src/shared/puzzles.test.ts`) reaches the main goal with **2 stars**, never 3. Thinking is still required.
4. **Real choice:** **3 to 10** distinct 3★ plans (Mario, 2026-12-17), never a single brittle pixel-hunt answer and never a free-for-all. Week 1's #1, #4 and #5 (2 plans) are grandfathered in `PLANS_MIN_EXCEPTION`.

**Soft guides (compass for tuning, override when playtesting proves higher fun):**
- **Openness standard (rewritten 2026-12-17):** `3` to `10` plans and at least `10` layouts, no upper limit on layouts (`openness()` in `src/shared/solver.ts`). Mario's hand-made puzzles reached 5 to 8 plans (up to 679 layouts) and played better than the old 2 to 3 band; he then set 3 to 10 as the line and asked new puzzles to stay inside it for now. The tests search up to 5,000 layouts and fail at the cap.
- **Slack is welcome and untested:** `slack()` still reports tools that can drop by 1 and still allow 3★, shown in the editor for information. Keep breathing slack (e.g. `+1 water`), flourish pieces (e.g. `tree: 1`) and spare tools when they lift playfeel. The only guard is invariant 3: the obvious plan must still score 2★. If a spare tile makes a new obvious plan reach 3★, trim it.
- **Finding the trap:** `node --experimental-strip-types --no-warnings=ExperimentalWarning tools/find-traps.ts <id>` lists rivers that meet the main goal and which star each houses/trees/mills layout misses. Re-run it whenever a start board changes, then update the fixture in `puzzles.test.ts`.

## Workflow

1. **Pick the trick and scene.** Choose one rule trick (water arch, shared bridge, river through the village, straight crossing, gate/archway) and a varied main goal (`walk`, `mill`, `boat`, `riverside`).
   *Done when:* the trick, main goal, and 3 competing star goals are clear before placing tiles.
2. **Sculpt in the local editor.** Run `npm run local` (`http://127.0.0.1:5173/game.html?puzzle=N`) to place/replace anchors, start pieces, soft terrain (`reeds`, `rock`), and adjust `#tray` resource counts with `− / +`.
   *Done when:* the board reads cleanly at a glance with no dead empty corners.
3. **Read `Check resolver` as a compass.** Run `Check resolver` in the editor panel to inspect `plans`, `layouts`, `slack`, and `Preview 3★ solution`. Compare deltas after each edit rather than chasing an arbitrary band.
   *Done when:* all hard invariants hold and every item in `slack` is intentional.
4. **Playtest for fun and visual charm.** Switch to `Play mode` in the editor and play both the obvious 2★ trap and at least two distinct 3★ solutions, hitting `Bring to life` to check routes, silhouettes, and diorama composition.
   *Done when:* 3★ still feels earned, multiple solutions feel genuinely different, and the finished village looks good enough to share.
5. **Save and lock in proofs.** Click `Save map` (writes `src/shared/puzzles.ts`), update `src/shared/puzzles.test.ts` (the trap fixture; there are no openness or slack exceptions any more), run `npm run test:unit`, update the puzzle table in `docs/GAME_DESIGN.md`, and regenerate its inline still in `src/client/stills/` if the start board changed.
   *Done when:* `npm run test:unit` is green and docs match the saved puzzle.

## Operating Model: The Draft Loop (Haiku loop)

Works with any agent that can run a shell command: Claude, Codex or Gemini through their CLI.

Mario approved this on 2026-12-18, after a second round (week 2, puzzles 9 to 16) and his own edits showed it works consistently.

1. **Claude drafts** a board (anchors, start, set, goals) and a first trap, in a scratch gate script that reports plans, layouts, a 3★ solution, main goal unmet at start, and the trap's 2★. The scratch gate reads the draft, not the repo, so it is a fast filter and never proof.
2. **Another agent takes the long sweeps** (Haiku 5.5 High, Codex or Gemini; only when Mario asks). The sweep is a plain command any agent can run from a shell, so the loop never depends on one harness. Hand over a brief with one question, the exact command, the files it may read, and the numbers to return, and tell it to change no files. Ways to launch (run from the repo root):
   - Claude CLI: `claude -p --model haiku "<brief>"` (flags checked against `claude --help`)
   - Codex CLI: `codex exec -C . -s read-only --ephemeral -o <scratch dir>/sweep.txt "<brief>"` (the answer lands in the file; flags checked against `codex exec --help` on 2026-12-18, not yet run for a sweep)
   - Gemini CLI: `gemini -p "<brief>"` (flag from its documentation; not installed on Mario's machine on 2026-12-18, so unverified)
   - Inside Herdr, delegate with `/herdr-delegate` instead (see CLAUDE.md).
   Typical sweeps: exhaustive plan or layout counts, trap hunting (`tools/find-traps.ts <id>`), blast-radius checks after a rule change (for example "how many puzzles change if a mill beside the spring turns"). Keep the brief and the returned numbers in the scratchpad, not in the repo.
3. **Claude verifies.** Re-run the key numbers on the repo itself (`npm run test:unit`, `tools/find-traps.ts`), fix or redraw the draft, and repeat until the gate is green. Never pass another agent's numbers on unchecked.
4. **Mario plays and edits** in the local editor. His edits are final: a failing plans, layouts or trap test after his edit is reported in one line, then the fixture is re-found with `tools/find-traps.ts`. Do not tune his board back. Test fixtures must read cells from the puzzle (not hard-code a moved home).
5. **After adding a new kind of board element** (a new tool or start piece), save one puzzle in the editor and check the saved block still holds it. `src/shared/puzzles-serializer.test.ts` round-trips all puzzles, so extend `tools/puzzles-serializer.mjs` and `VALID_TOOLS` in `tools/local-editor-plugin.mjs` first.
6. **Close the round:** stills for the changed ids, a `mario-voice` pass on scene and hint, then docs and commit when Mario asks.

## Reference Case: Puzzle #2 ("Houses by the water", 2026-12-09)

- **Before:** `bushes('C1', 'E3')`, `reeds('D1')`, `rocks('E2')`, `set: { water: 7, bridge: 1, house: 2 }` → `3 plans, 18 layouts, slack: []`. Mathematically tight, visually sparse, felt cramped.
- **After:** replaced `E3` bush with `reeds('C5', 'D1', 'D2')`, added `+1 water` (breathing slack) and `tree: 1` (flourish piece) → `8 plans, 48 layouts, slack: ['water', 'tree']`. The obvious trap still scores 2★, 3★ still requires real thought, multiple creative 3★ solutions exist, and the diorama is richer both visually and in playfeel.

# HANDOFF_WEEK2_PUZZLES.md

Handoff for a fresh session that designs puzzles 9 to 16 (week 2). Written 2026-12-17.

**Order of work (Mario):** first IDEAS, he accepts or edits them, only then LAYOUT. Do not start laying out boards before he accepts the ideas.

## Read First

1. [../CLAUDE.md](../CLAUDE.md) and [../MARIO.md](../MARIO.md): project truth and Mario's feedback (read every entry; the puzzle ones matter most).
2. [GAME_DESIGN.md](GAME_DESIGN.md): "Week 2 Verbs" (rules of the four new verbs) and "Puzzle Design Rules" (rules 1 to 9) and the week 1 table under "Daily Content For Judging".
3. `.agents/skills/puzzle-design/SKILL.md`: the workflow (load it with the `puzzle-design` skill).
4. [PROJECT_MEMORY.md](PROJECT_MEMORY.md): the "Week 2 verbs" decisions and the 2026-12-17 openness entry.

## The Standard (Mario, 2026-12-17)

- **3 to 10 plans**, at least 10 layouts (no upper limit on layouts). Stay inside 3 to 10: 2 is too few, more than 10 is too loose. Week 1's #1, #4 and #5 have 2 plans and are grandfathered; do not copy them.
- A plan is a way to solve the structure (river, strikes, bridges, dams, and now landings, fences and lanterns, which `openness` counts as plan pieces). Houses, trees and mills do not count.
- **The trap is the guard.** The obvious plan reaches the main goal with exactly 2 stars. Slack (a spare water, a flourish tree, a spare tool) is welcome and untested, but it must not turn the obvious plan into 3 stars.
- Start board has the main goal unmet. 3 stars must be solvable (solver proves it).
- Mario's earlier rules still apply: every new mechanic must explain itself in the world (the object's shape shows what drives it and what it waits for, and the after-run hint names the real cause, never a tool the puzzle does not have). Ids are plain daily numbers (9, 10, ... 16). Soft terrain (reeds, rock) before hard blockers. The main goal types vary from day to day, and the week ramps Easy to Hard.
- Public text (scene, hint, star lines) is Mario's voice: use the `mario-voice` skill. Game copy is English.

## What Exists

**Four new verbs** (full rules in GAME_DESIGN.md "Week 2 Verbs"). Mario's rule: verbs come in one puzzle at a time; combinations come later. The first landing puzzle has no bridge.

| Verb | Rule in one line | Aha |
| --- | --- | --- |
| Mill gate (`millgate`, start piece) | A wooden lift gate on meadow. It opens while a mill right beside it turns (anchor mill or a placed one touching flowing water or the spring). Pickaxe does nothing to it. | Water opens the door. |
| Landing (`landing`, player piece or start piece) | People walk over it. Mario's boat is the ferry: from the spring toward the jetty it calls at landings, so a ride goes one way, downstream or across. One ride per walk, only when walking fails. | The river becomes a road. |
| Fence and sheep (`fence`, anchors `fold`, `garden`, goal `sheep`) | Sheep must not reach the garden. They walk like people, never pass a fence, never board the boat. People pass a fence through a wicket. Water, houses, trees, mills and walls stop sheep too. | Cut the map instead of connecting it; the river is the best fence. |
| Lantern (`lantern`, goal `walk` with `lit: true`) | A night walk keeps to lit cells. A lantern lights its cell and the four around it; every house, mill, home and the bakery lights the cells beside its windows. Open water needs no light. | A row of houses lights the street, so houses and lanterns compete for cells. |

**Four demo boards** in `src/shared/verb-demos.ts` (local editor `?puzzle=9` to `12`, not in the rotation). They teach one rule each and are seeds, not finished puzzles. Measured 2026-12-17:

| Demo | Main goal | Plans | Layouts | Set |
| --- | --- | --- | --- | --- |
| 9 mill gate | walk | 1 | 1 | water 1, mill 1, house 2 |
| 10 landing | boat | 1 | 99 | water 4, landing 2, house 2 |
| 11 sheep | sheep | 11 | 4121 | water 3, fence 2, house 2, mill 1 |
| 12 lantern night | walk (lit) | 2 | 11 | lantern 2, house 2, water 1, mill 1 |

None meets 3 to 10 plans, so the real puzzles cannot be the demos as they are. The demo ids 9 to 12 collide with the planned daily ids 9 to 12; settle that when the real #9 to #12 are laid out (the demos can be renumbered or moved).

**Week 1 for reference** (what players already saw; a good ramp and variety, see the full table in GAME_DESIGN.md): 1 mill (Easy, water arch), 2 riverside (Medium, river bends around the row), 3 walk (Medium, gate and bridge), 4 boat (Medium, shared bridge), 5 walk (Hard, river through the village), 6 mill (Medium, river passes the wall), 7 boat (Hard, one wall piece is the arch, one the gate), 8 walk (Hard, bridge at Barb's door). Main goal types: mill, riverside, walk, boat. New main goal types available: `sheep`, and `walk` with `lit: true`.

## Phase 1: Ideas (do this first)

Deliver one table of **8 ideas**, ids 9 to 16, for Mario to accept or edit. Per idea:

| Column | Content |
| --- | --- |
| Id and working title | Plain id 9 to 16 |
| Difficulty | Easy, Medium, Hard (the week ramps; week 2 may restart at Easy for the first new verb) |
| Verb(s) | One new verb per puzzle for its first appearance; say where a verb returns or combines with an older one (bridge, pickaxe, mill) |
| Main goal and 3 stars | Main goal type and the three bonus stars, varied across the week |
| The trick (the aha) | One sentence a player can find by reading the board |
| The trap | The obvious plan and the star it misses |
| Why 3 to 10 plans | Where the freedom comes from (the structure choices, spare water, soft terrain), as an expectation, not a measurement yet |
| Board | 5x5 or 6x6, anchors, the landscape idea |
| Quantic Foundry motivations | Mastery (Strategy) and Creativity (Design) at least, others as they apply |

Also state: how often each of the four verbs appears (suggestion: each verb gets a first, simple puzzle and a later, harder one; a combination only late in the week), and which ideas you would cut first if Mario wants fewer. Be direct about weak ideas. Ask Mario only about decisions that change the week's shape (for example whether verbs may combine this week).

Cheap evidence you may gather before pitching, without laying anything out: run `tools/find-traps.ts <id>` on a draft board to see whether a believable trap exists, and `openness` for plan counts. A rough board in the local editor is fine as a feasibility check, but present ideas first.

## Phase 2: Layout (only after Mario accepts the ideas)

For each accepted idea, `puzzle-design` skill workflow:

1. Draft the puzzle in `src/shared/puzzles.ts` (or sculpt it in `npm run local`, `?puzzle=N`, then Save map). Fields: id, title, difficulty, scene, size, anchors, start, ground, set, main, stars, hint.
2. Find the trap with `node --experimental-strip-types --no-warnings=ExperimentalWarning tools/find-traps.ts <id>`, add the fixture to `TRAPS` in `src/shared/puzzles.test.ts`.
3. Tune until `openness` gives 3 to 10 plans and at least 10 layouts, the start board is unmet, and the trap scores 2 stars. Use soft terrain and breathing slack, not extra hard blockers.
4. Play it (obvious trap plus two different 3-star plans) in the local editor; the board must read at a glance.
5. `npm run test:unit` and `npx tsc --build` green. Add the still (`src/client/stills/puzzle-N.webp`, `src/client/stills.ts`, procedure in CODEBASE_MAP.md "Inline Stills"). Add the row to the table in GAME_DESIGN.md.
6. Adding puzzles 9 to 16 to `PUZZLES` extends the rotation to 16 days (`src/shared/daily.ts` rotates by array order), so the pinned week in `src/shared/engine.test.ts` ("daily rotation") and the "repeats after" wording in the docs need updating. Mario owns the schedule and the clock; do not warn about dates.
7. End with the game open in his browser (`open http://127.0.0.1:<port>/game.html`, reuse a running server), per MARIO.md.

## Out Of Scope Here

Pushing, deploying, `devvit upload` and App Review (never publish), the Devpost text, and art changes. Ask before pushing.

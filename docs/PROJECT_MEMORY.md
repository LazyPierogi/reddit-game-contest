# PROJECT_MEMORY.md

## Current Truth

- Project: entry for Reddit's Daily Games Hackathon 2026, a Devvit Web daily game. Contest page: https://redditgameofday2026.devpost.com
- Dates: build 2026-11-11 to 2026-12-08 18:00 PT (submission close). Judging 2026-12-09 to 2026-12-16.
- Prizes: Best Daily Game $15,000; Best Ported Daily Game $6,000 (not entered: no owned IP); 10 Honorable Mentions $1,000; Devvit Helper $500 x6; Feedback $200 x5 (optional developer survey).
- Status 2026-11-13: concept chosen (Diorama Puzzle). Design spec in [GAME_DESIGN.md](GAME_DESIGN.md). Paper kit built and machine-checked, not yet played. Status 2026-12-04: technical spike done; 3D is GO after the iPhone playtest on Reddit (findings in [HANDOFF_TECH_SPIKE.md](HANDOFF_TECH_SPIKE.md#findings)). Mario's verdict on the spike build: technically solid, gameplay not fun yet. Gameplay design pass done 2026-12-04: direction **Trick of the Day** chosen (see Durable Decisions and [GAME_DESIGN.md](GAME_DESIGN.md#gameplay-direction-trick-of-the-day)). Implemented and committed 2026-12-04 (5b4e022): solver-checked 8 puzzles, first-run package, daily hint. Mario played it the same day; his logic notes led to four rule changes and a redesign of the week (not committed yet; see the decision below). Checked in the browser pane only; next is a phone playtest on Reddit, then Mario's visual notes.
- Toolchain: Node 24 is required (`.nvmrc` says 24.18.0; local Homebrew Node 24.5.0 at `/opt/homebrew/opt/node@24/bin` works with Devvit CLI 0.15.2). The default `node` on PATH is v22, so prefix commands with `PATH=/opt/homebrew/opt/node@24/bin:$PATH`.
- 2026-12-04: Devvit app registered as `clayhaven` (owner u/ImpishMario), uploaded v0.0.1 (private, no App Review). Playtest subreddit: https://www.reddit.com/r/clayhaven_dev. App page: https://developers.reddit.com/apps/clayhaven. The game title is still open; the app name is fixed once registered.

## Durable Decisions

### Project

- 2026-11-12: Repo is private under LazyPierogi. Security profile `public-demo`. Make the repo public only if Mario decides to (the public repo link is optional for the contest).
- 2026-11-12: Upload and playtest the app only. Do not publish to App Review before the contest ends (Reddit asks for this).
- 2026-11-13: Contest rules (Devpost rules page): submissions stay our IP; Reddit gets a non-exclusive license only to run and judge the hackathon. Reddit does not take over or operate the game. The demo post must run consistently until judging ends (2026-12-16), in a public subreddit with fewer than 200 members. Judges may score from description, images, and video alone, so the video and README matter.
- 2026-11-13: Judges play whatever day is live during judging, not day 1. Onboarding must be first-run hints that work on any puzzle; the judging week should start gentle.

### Design principles

- 2026-11-13: Fairness rule. Score comes only from the player's own decisions under readable, deterministic rules. Never reward luck or rarity of a choice. Community features shape conversation and comparison, not the score.
- 2026-11-13: Target motivations (Quantic Foundry): Creativity (Discovery, Design), Mastery (Strategy), light Immersion (cozy fantasy), Social (Community via organic sharing). Session length close to Wordle: more than 60 s, usually under 5 min.
- 2026-11-13: Rejected concepts: rarity scoring and crowd prediction (reward chance), player-built async trap maps (unclear rules), black-box "Daily Machine" deduction (too nerdy, not playful). Reserve: shadow-sculpture 3D puzzle (risk: spatial imagination).

### Diorama Puzzle (rules detail lives in GAME_DESIGN.md)

- 2026-11-13: Concept by Mario: daily micro diorama with a few starting pieces, a limited daily tile set, and a task. Inspirations (genre only, no copying): Townscaper, Dorfromantik, Tiny Glade.
- 2026-11-13: Core identity is **Bring to life**: the diorama runs (boat sails, people walk, mill turns) or visibly fails. Free and repeatable at any time; it is the Discovery test loop, not a submit button.
- 2026-11-13: Scoring: one required main goal plus 3 optional, visible, binary star goals that compete for the same tiles. A star says what to achieve, never how. No efficiency metric, so no optimality solver: the generator builds a 3-star solution first (solvable by construction) and the engine only checks conditions.
- 2026-11-13: The whole daily set is visible from the start. Undo and restart are free. Failed attempts are never scored.
- 2026-11-13: Decoration: an unlimited decor drawer that never touches the rules.
- 2026-11-13: Sharing: no automatic gallery. The player frames a screenshot and shares it (result card `Diorama #N · main goal · stars`).
- 2026-11-13: Pickaxe: a counted daily resource. It sculpts one opening in masonry (v0: stone wall, masonry block) and never removes an object; removal is undo. Anchors, wood, houses, trees, mills, and decor are immune. Masonry on water blocks the flow until carved.
- 2026-11-13: Live water flow is always visible; characters move only on Bring to life.
- 2026-11-13: One graph rules engine evaluates all goal types. Board is 2.5D (cells x levels).
- 2026-11-13: Grid: square logic, organic shapes through dual-grid rendering with rounded meshes (not an irregular Townscaper-style grid).
- 2026-11-13: Story: one-sentence daily micro-scene with a small recurring cast (Mario the fisherman, Barb the miller).
- 2026-11-13: Art direction (first bet): clay look, strict limited palette, lighting by time of day. Polish is mandatory; without it the game reads as AI slop. Avoid pixel art, kawaii, blocky low poly. Fallbacks: paper, yarn. Palette references: Townscaper, Neon White. Superseded 2026-12-07 by the approved render target.
- 2026-12-07: Render target approved (Mario): [`docs/art/render-target.png`](art/render-target.png). It redefines the art direction (cozy, charming, organic, warm and bright, full-cell bases under every object); the clay-look bet is no longer binding. Rejected on the way: too clean or synthetic, too dark and muted, too crowded with orange earth. Spec: [GAME_DESIGN.md](GAME_DESIGN.md#art-direction).
- 2026-12-07: Art pass toward the render target done in the browser pane (not committed, not checked on a phone): full-cell bases, warm palette and morning light, rebuilt props, procedural textures, 45 degree camera, thicker slab. Detail and comparison sheets: [GAME_DESIGN.md](GAME_DESIGN.md#art-direction). Inline stills in `src/client/stills/` still show the old look.
- 2026-12-08: Visual polish pass (Mario): per-pixel stylized turquoise water (`src/client/scene/water.ts`) with organic white meniscus, flow-aligned ribbons, glossy board-edge cross-section, mossy green riverbanks, boat/reed waterline rings, and water-conforming rounded cell bases + perimeter cobbles (`shapeBase` in `diorama.ts`) so every prop rounds smoothly into adjacent rivers; rebuilt bakery (`src/client/scene/bakery.ts`) with cushion-hipped thatch dome, extended hanging sign, and 3D rooftop bread loaf emblem (removing the `"Bakery"` DOM label in `src/client/game.ts`); warmer butter-cream plaster and unified chunky terracotta roof tiles across cottages and mills; rebuilt bright limestone dry-stone walls and carved archways (`src/client/scene/wall.ts`) on warmed packed earth; rebuilt sculpted clay flora (`src/client/scene/flora.ts`) — shingled fruit bushes with glossy berries on carved leaf-carpet bases, arching reeds with caramel stems and sculpted cream-peach plumes, and 3-bud meadow grass tufts; rebuilt boulders (`src/client/scene/boulder.ts`) as smooth warm dove-taupe clay domes with sculpted swirl relief, nested satellite stones, and green base buds over packed creamy gravel, and rebuilt trees/oaks (`src/client/scene/tree.ts`) with fluted chestnut trunks, 6–7 curved spreading roots on soft mossy litter, and broad plush multi-lobed cloud canopies. Detail: [GAME_DESIGN.md](GAME_DESIGN.md#art-direction).
- 2026-12-07: Occupancy reads from the art (Mario, from the gameplay session): every object stands on a distinct base that fills its whole cell, so players see whether a villager can pass. Detail: [GAME_DESIGN.md](GAME_DESIGN.md#art-direction).
- 2026-11-13: Stack (spike decision): official Devvit Web three.js template, vanilla three.js and a plain DOM UI (no React), Hono server, Redis. Reason: smallest bundle for the inline load budget. 3D direction: GO (2026-12-04, iPhone playtest).
- 2026-12-08: UI & camera controls (Mario): replaced text labels in the piece tray with custom illustrated SVG icons (`src/client/icons.ts`) matching the 3D diorama palette; replaced 90-degree step rotation buttons with free 360-degree horizontal turntable dragging (mouse/touch with gentle coasting inertia, rotation-invariant framing in `Diorama.fit()`, sun following the camera, ArrowLeft/ArrowRight keyboard fallback). Supersedes the 2026-11-13 90-degree orthographic spike note.
- 2026-11-13: Dual-grid look comes from one box-filtered heightfield ground, not from tile art. The rules stay on a square grid.
- 2026-11-13: Trust model: the client sends only its action list; the server replays it with the shared engine and computes the score. One rules engine in `src/shared/` serves client and server.
- 2026-11-13: Day model: day 1 is 2026-11-13 (UTC). A daily post pins its day in `postData`; a demo post with no day always shows today, so judges always play the live day. A scheduler task creates each day's post.
- 2026-11-13: The `launch` script (`devvit publish`, App Review) was removed from `package.json` so the app cannot be submitted for review by accident.
- 2026-11-13: Sequencing: technical spike first; paper and in-game playtests come after the spike, then gameplay polish for fun.
- 2026-12-04: Gameplay direction **Trick of the Day** (Mario). The missing experience is the "aha!" moment. Scope: puzzles and the first minutes. Each puzzle has exact tile counts and one trick from the rules; the obvious plan scores 2 stars, the trick earns the third. A checker in the tests proves each puzzle. 8 hand-made puzzles cover the judging days 2026-12-09 to 2026-12-16, one different puzzle per day, gentle start. First-run package: boat visible at the spring, named characters at their doors, bakery sign, goal chip highlights its cells, result panel never moves the board. Rejected: "tight board" packing puzzles alone (smaller aha, sudoku risk) and readability fixes alone (no aha, repeats stay). Rules and diagnosis: [GAME_DESIGN.md](GAME_DESIGN.md#gameplay-direction-trick-of-the-day).
- 2026-12-07: Openness standard (Mario). Every daily puzzle has 2 to 3 **plans** (ways to solve the structure: river, carved stone, bridges; houses, trees and mills ignored; plans one piece apart merge) and 10 to 50 **layouts** (all three-star dioramas). Measured by `openness` in `src/shared/solver.ts`, enforced by `puzzles.test.ts`. It replaced a first rule of 5 to 15 raw solutions, because raw counts hid how many different plans a puzzle has (puzzle 6: 14 layouts but 4 plans; puzzle 7: 8 layouts, 1 plan). Detail and per-puzzle status: [GAME_DESIGN.md](GAME_DESIGN.md#puzzle-design-rules) rule 8. Puzzles 1, 3, 4, 5, 6, 7 and 8 meet it; 2 is in `PENDING_REDESIGN` in the test; remove an id when its puzzle is rebuilt. Puzzle 7 was rebuilt with landscape (3319 layouts, then 8 layouts with 1 plan, now 2 plans and 36 layouts). Puzzle 8 was rebuilt with landscape (7 plans and 26 layouts to 2 plans and 18 layouts; two bushes in row C closed the other rivers). Puzzle 3 was rebuilt the same way (6 plans and 28 layouts to 3 plans and 18 layouts; two bushes, found by trying every pair and triple of bush cells with the solver). Puzzle 6 needed one bush (D1): 4 plans and 14 layouts to 3 plans and 12 layouts. Puzzle 5 was too rigid (1 plan, 3 layouts) because its geometry allowed one route; no change of tool counts helped, so a search over wall cells, jetty, oak, bakery and tool counts found a reshaped board (wall C2, C3, C5; jetty E4; oak D2; water 4): 2 plans, 12 layouts.
- 2026-12-07: Landscape pieces (Mario). Four fixed pieces shape the board before the puzzles are rewritten: **fruit bush** (walk yes, build no, water no), **boulder** (nothing), **rock** ground (walk and build, no water), **reeds** ground (walk and water, no build). Flowers and fences stay in the decor drawer so a rule piece never looks like decoration (that is why the bush replaced the flower bed). Engine, solver, 3D props and tests are in; no puzzle uses them yet. Next: loosen puzzle 2, which is too rigid (1 plan, 2 layouts), against the openness standard. Detail: [GAME_DESIGN.md](GAME_DESIGN.md#landscape-decided-2026-12-07).
- 2026-12-07: Spring look (Mario). The spring cell is drawn as plain water, like a placed tile (terrain channel, always full); rules are unchanged. The old stone-rimmed pool asset is kept as `pond()` in `src/client/scene/props.ts` for the decor drawer (no rules, not offered to players yet). It was first tried as a boulder-like start piece and removed again: a rule piece must never look like decoration.
- 2026-12-04: Rule changes after Mario's first play (all as recommended; detail in [GAME_DESIGN.md](GAME_DESIGN.md#rule-changes-after-the-first-play)). (1) Main goals vary over the week: 3 walks, 2 mills, 2 boats, 1 riverside; a main goal is never met on the start board. (2) Every house counts in house goals, homes included; the bakery does not. (3) A bridge only spans the river: land on both sides on one axis, river on the other; walkers use only its two ends. (4) Nobody walks on masonry: carved on meadow it is a passage, carved on water an arch for river and boat; only bridges cross water. The underpass trick is retired and the player's masonry block left the daily sets. Puzzles 2, 4, 5, 6 and 8 were redesigned and the whole week re-proved. (5) Neighbouring houses face one way. The paper kit (`docs/prototype/paper_kit.py`) still has the old masonry rule; it is no longer the reference.

## Third-Party Provenance

| Asset | Source | License | Where |
| --- | --- | --- | --- |
| Project scaffold (build config, tsconfig, eslint, server bootstrap) | `reddit/devvit-template-threejs`, Copyright (c) 2025 Reddit Inc. | BSD-3-Clause; keep its notice in `THIRD_PARTY_NOTICES.md` | Root config files, `tools/` |
| three.js and its `RoundedBoxGeometry` addon | npm `three` 0.187.0 | MIT | Bundled in the client |
| Fonts, textures, audio | None yet; the client uses system fonts and procedural geometry | n/a | n/a |

## Open Questions

- Spike questions (feasibility, sharing, performance, daily content): see [HANDOFF_TECH_SPIKE.md](HANDOFF_TECH_SPIKE.md).
- Playtest the Trick of the Day puzzles on a phone in Reddit (replaces the paper playtest). Watch: does each trick feel fair, and is puzzle 5 (2 layouts) too narrow?
- Game title (working title "Diorama").
- Subreddit name for the demo post.
- Reddit-native hooks to use: Devvit Journeys, flair, comments, streaks, snoovatars.

## Maintenance Notes

- Update when direction, durable constraints, canonical terms, or operating decisions change. Replace superseded decisions instead of appending revisions.

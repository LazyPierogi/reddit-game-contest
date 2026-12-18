# CODEBASE_MAP.md

## Quick Route

Devvit Web app from the three.js template. Three code roots, built by `vite build` with `@devvit/start/vite`:

- `src/shared/`: pure TypeScript used by client and server (rules engine, puzzles, day model, API types). No DOM, no Devvit imports.
- `src/client/`: two web views. `splash.*` is the inline feed view; `game.*` is the expanded game. `scene/` owns all three.js code.
- `src/server/`: Hono app on Devvit (`/api/*` for the client, `/internal/*` for menu, triggers, scheduler).
- `devvit.json`: entrypoints, permissions, menu, triggers, scheduler.

Commands need Node 24 on PATH (see [PROJECT_MEMORY.md](PROJECT_MEMORY.md)). `npm run test:unit`, `npm run test:types`, `npm run lint`, `npm run build`. `npm run dev` starts the Reddit playtest.

## Escalation Only

Open Reddit's Devvit docs (https://developers.reddit.com/docs) when touching Interactive Posts, Redis, Journeys, scheduler (daily content), or permissions in `devvit.json`.

## Ownership By Surface

| Surface | Owner | Proof |
| --- | --- | --- |
| Rules engine (placement, pickaxe, water, routes, goals, scoring) | `src/shared/engine.ts` | `npm run test:unit` (fixtures from the paper kit's solutions and traps) |
| Puzzle data (8 daily puzzles, "Trick of the Day") | `src/shared/puzzles.ts` | `npm run test:unit` (`puzzles.test.ts`: solver finds 3 stars, 3 to 10 plans and at least 10 layouts (week 1 exceptions: #1, #4, #5), the trap scores 2 stars; `tools/find-traps.ts` finds the obvious plan) |
| Puzzle checker (exhaustive search for main + 3 stars; tests and design only, never bundled) | `src/shared/solver.ts` | `npm run test:unit` (`solver.test.ts`: agrees with a brute-force count on landscape; `verbs.test.ts`: finds the extras each week 2 verb needs) |
| Week 2 verbs (landing, fence and sheep, lantern and night, mill gate): rules in the engine, props in `props.ts`, night light and gates in `diorama.ts`, rides and sheep in `life.ts` | `src/shared/engine.ts`, `src/client/scene/` | `verbs.test.ts`; browser check on puzzles 9 to 16 (`npm run local`, `?puzzle=9` to `16`) |
| Landscape (bush, boulder, rock, reeds): rules in the engine, 3D props in `src/client/scene/props.ts`, ground props in `diorama.ts` | `src/shared/engine.ts`, `src/client/scene/` | `engine.test.ts` (landscape rules), browser pane check |
| Paper-kit puzzles (retired from the rotation; engine rule fixtures) | `src/shared/paper-puzzles.ts` | `npm run test:unit` (`engine.test.ts`; the masonry and bridge rules of 2026-12-04 differ from `paper_kit.py`) |
| Day model (day number, puzzle for a date; `ROTATION_START` = 2026-12-09 shows puzzle 1) | `src/shared/daily.ts` | `npm run test:unit` |
| Client and server data shapes, action validation | `src/shared/api.ts` | `npm run test:types` |
| 3D scene (camera, terrain, water, props, bakery, wall, flora, boulder, tree, cast, studio pipeline, static batching, celebration, picking, capture) | `src/client/scene/` (`diorama.ts` owns the scene; `batch.ts` owns static board merging, instanced contact shadows & GPU disposal; `studio.ts` + `studio-shaders.ts` own procedural softbox IBL, cached static-backdrop + live 60 fps water overlay, warm clay GTAO, micro-cavity & tilt-shift composite; `celebration.ts` + `celebration-fx.ts` own victory choreography & pooled instanced FX; `terrain.ts`, `water.ts`, `props.ts`, `bakery.ts`, `wall.ts`, `flora.ts`, `boulder.ts`, `tree.ts`, `cast.ts`, `cast-mario.ts`, `cast-barb.ts`, `surfaces.ts`, `life.ts`; look values in `look.ts`) | Static build in the browser pane at 375x812; phone check in playtest |
| Expanded game UI and input (name tags, goal chips, icon tray, daily hint, floating result) | `src/client/game.html`, `game.css`, `game.ts`, `icons.ts`; tray tooltips (hover or focus on desktop, press and hold on touch; text is `toolTipText` in `onboarding/content.ts`) in `tray-tip.ts` | Browser pane at 375x812 and desktop; Reddit app in playtest |
| Onboarding: guidance lane, tool lessons, first-session tour, spotlight mask, hand cue (`plan.ts`, `content.ts`, `store.ts`, `geometry.ts`, `lane-model.ts` are pure and tested; `guide.ts`, `lane.ts`, `spotlight.ts`, `hand.ts` own the DOM) | `src/client/onboarding/`; markup in `game.html`, styles in `game.css`, wiring in `game.ts` | `npm run test:unit` (`*.test.ts` beside the modules, including a solver-backed check that guided openings keep three stars reachable); browser pane at 375x812, 375x667, 667x375 and 1280x800, fresh and with `localStorage` cleared |
| Local puzzle editor (`npm run local` only, never bundled in `vite build`): map element palette, editable resource counters on tray, live solver check (`/__editor/check`), and save to `puzzles.ts` (`/__editor/save`) | `src/client/editor/` (`model.ts`, `panel.ts`, `editor.css`), `tools/local-editor-plugin.mjs`, `tools/puzzles-serializer.mjs`, `vite.local.config.mjs` | `npm run local` in browser; `src/shared/puzzles-serializer.test.ts` (every puzzle survives a save); `npm run test:types`, `npm run lint`, `npm run build` |
| Puzzle design skill (living-experiment rules, breathing slack, flourish pieces, soft terrain, editor workflow) | `.agents/skills/puzzle-design/SKILL.md` | Used when creating or tuning puzzles in `src/shared/puzzles.ts` |
| Inline feed view | `src/client/splash.html`, `splash.css`, `splash.ts` (small entry; three.js loads by dynamic import) | Browser pane at 375x512; feed scroll and load time in playtest |
| Inline stills (pre-rendered start boards) | `src/client/stills/puzzle-N.webp`, mapped in `src/client/stills.ts`; made by `Diorama.capture('still')` | Regenerate after any visual or puzzle change (see below); compare still and live scene at 375x512 |
| Client networking and local fallback (local preview only: `?day=YYYY-MM-DD` picks the day) | `src/client/net.ts` | Browser pane (local fallback); Redis round trip in playtest |
| Spike perf readout | `src/client/perf.ts` (`SPIKE_HUD`) | Visible line in both views; remove or hide before submission |
| Day of a request, post creation | `src/server/core/daily.ts` | Playtest: menu items and install trigger create posts |
| Progress persistence and server scoring | `src/server/core/progress.ts` (Redis hash `progress:{dayKey}`) | Playtest: reopen the post, progress returns |
| HTTP API (`/api/init`, `/api/save`, `/api/share`) | `src/server/routes/api.ts` | `npm run test:types`; playtest |
| Menu, install trigger, daily scheduler | `src/server/routes/menu.ts`, `triggers.ts`, `scheduler.ts`; declared in `devvit.json` | Playtest; scheduler run at 00:05 UTC |
| `README.md` (contest requirement) | `README.md` at root | Manual read-through |
| Third-party notices | `THIRD_PARTY_NOTICES.md`; provenance table in `docs/PROJECT_MEMORY.md` | Read-through when a dependency or asset is added |
| Game design spec | `docs/GAME_DESIGN.md` | Read-through against decisions in `docs/PROJECT_MEMORY.md` |
| Art direction target | `docs/art/render-target.png` (generated with Codex, reference only, not shipped); decision in `docs/PROJECT_MEMORY.md` | Side-by-side screenshot of the game against the target |
| Reference rules engine and paper puzzles | `docs/prototype/paper_kit.py` (reference only; `src/shared/engine.ts` is the owner for the game) | `python3 docs/prototype/paper_kit.py` checks every solution and trap (old masonry rule: people walked over carved blocks; outdated since 2026-12-04) |

## Local Puzzle Editor

`npm run local` runs `vite --config vite.local.config.mjs` with `tools/local-editor-plugin.mjs`, which sets `import.meta.env.VITE_LOCAL_EDITOR = '1'` and mounts two dev-only endpoints:

- `POST /__editor/check`: runs `src/shared/solver.ts` (`openness`, `slack`, `solve`) on the draft puzzle in Node and returns rule-compliance results plus a sample 3-star action list.
- `POST /__editor/save`: validates the draft via `startBoard()` and replaces only that puzzle's entry in `src/shared/puzzles.ts` via `tools/puzzles-serializer.mjs`.

Use `?puzzle=N` to open a specific puzzle id directly, and `NO_OPEN=1 npm run local` to start the dev server without opening a browser tab. Production `vite build` (`vite.config.ts`) does not set `VITE_LOCAL_EDITOR`, so the editor and solver are tree-shaken out of the shipped bundle.

## Inline Stills

The inline view shows `src/client/stills/puzzle-N.webp` until three.js is ready. To regenerate after a look or puzzle change:

1. `npm run build`, start the `client-static` preview (`.claude/launch.json`), and run `node tools/still-sink.mjs`.
2. Open `http://127.0.0.1:5178/game.html` at a wide viewport (about 1200x1100). With `SPIKE_HUD` on, for each puzzle in `window.PUZZLES` run `diorama.sync(startBoard(p))`, `diorama.settleWater()`, `diorama.actors.clear()` (no waiting cast in the still), `diorama.relayout()`, wait about 1 s, then POST `{ name: 'puzzle-<id>.webp', url: diorama.capture('still') }` to `http://127.0.0.1:5179/`.
3. Add a new puzzle id to `src/client/stills.ts`. A day whose puzzle has no still shows text first and fades the live scene in.

A daily generator cannot use pre-rendered stills; it needs a still made at post creation or by the first client of the day.

## Shared Boundaries

- Client and server share one rules engine and one set of data shapes in `src/shared/`. The server never trusts a client score: it replays the action list.
- A rule change goes into `src/shared/engine.ts` first, with a test. Keep `docs/prototype/paper_kit.py` only as the paper reference; do not maintain two engines.
- Visual tuning values (palette, levels, motion, camera) live in `src/client/scene/look.ts`.

## Verification Routes

See [VERIFICATION_MATRIX.md](VERIFICATION_MATRIX.md) and [RENDERING_PERFORMANCE.md](RENDERING_PERFORMANCE.md) (for 3D scene, shader, geometry, and mobile performance budgets).

## Maintenance

- Update when ownership, a public interface, an integration boundary, or the best proof path changes.

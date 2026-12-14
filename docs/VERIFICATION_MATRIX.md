# VERIFICATION_MATRIX.md

## Proof Routes

| Surface or change | Nearest proof | Wider proof trigger | Manual or provider check |
| --- | --- | --- | --- |
| Game logic and daily content | Unit tests on stable invariants (fairness, solvability, determinism per date) | Change to content generation or scoring | Play several days of content |
| Client UI | Local dev server (`npm run local`, then http://127.0.0.1:5173/game.html) in a browser, check viewport fit, contrast, touch targets | Layout or control change | Check on mobile width and in Reddit |
| Onboarding (`src/client/onboarding/`, lane, mask, hand, `?` help) | `npm run test:unit` for the planning rules, then the static build (`npm run build`, serve `dist/client`) with `?day=2026-12-09` … `2026-12-16` and a cleared `localStorage`: goal, piece, place, run, outcome on goal types boat, mill, walk, riverside; inspect the mask visually in the build (only the Vite dev server exposes `#spotlight[data-key][data-cutouts]`); lane never overlaps the board at 375x667, 375x812, 667x375, 1280x800; reduced motion; no mask while Bring to life runs | Change to tour copy, mask strength, lane priorities or the tray/goal layout | Real phone: hand cue, mask softness and lane readability in the Reddit WebView |
| Guided moves | On #6, tap and drop Water on B2 before connecting to the spring. Check that the first lesson stays visible with six pieces and Undo disabled. Use A2 or B1, then place water on C3. Only C3 should accept the guided Pickaxe. | Changes to the tray, pointer handling or spotlights | Try touch and mouse, then skip the tutorial and confirm free placement |
| Local puzzle editor (`npm run local`) | Open `http://127.0.0.1:5173/game.html`, edit tiles and tray counts, run `Check resolver`, verify `Save map` writes `src/shared/puzzles.ts`, then run `npm run test:unit` and `npm run build` (confirm `dist/client/game.js` excludes editor/solver) | Change to `src/client/editor/`, `tools/local-editor-plugin.mjs`, `tools/puzzles-serializer.mjs`, or puzzle data | If a puzzle's start layout changed, update its trap in `puzzles.test.ts` if needed and regenerate its inline still in `src/client/stills/` |
| 3D scene, shaders, props & perf | Budgets and checks in [RENDERING_PERFORMANCE.md](RENDERING_PERFORMANCE.md) (`?hud`, geometry memory, visual parity, static-cache handoff) | Any change under `src/client/scene/` or HUD overlay tick | Real phone playtest in Reddit WebView (FPS, thermals, orbit, water fill) |
| Reddit integration | Devvit playtest on a real subreddit | Any `devvit.json`, post, Redis, or scheduler change | Open the demo post logged out and as a fresh user |
| README | Read against the actual game | Rule or flow change | Judge-view: can a stranger play in under a minute? |

## Shared Contract Changes

When the daily-content shape or Redis keys change, re-run unit tests and one full playtest, including an existing player's saved state.

## Release And Deploy Gates

- Before the Devpost submission: demo post is public and loads, app listing link works, `README.md` is complete, security gate in [SECURITY.md](SECURITY.md) passed.
- Submit before 2026-12-08 18:00 PT. Aim to finish at least one day earlier.

## Unobservable Effects

- Behavior inside Reddit (webview sizing, auth, scheduler runs, Redis persistence) is only provable in a Devvit playtest.
- The "new day" rollover needs a live check across a date boundary or a controlled clock.

## Maintenance

- Update when the best proof path or blast-radius trigger changes.

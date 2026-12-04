# HANDOFF_TECH_SPIKE.md

Handoff for a fresh session that starts the technical spike. Written 2026-11-13.

## Read First

1. [../CLAUDE.md](../CLAUDE.md): mission, deadline, delivery constraints.
2. [PROJECT_MEMORY.md](PROJECT_MEMORY.md): decisions and open questions.
3. [GAME_DESIGN.md](GAME_DESIGN.md): rules, tile catalog v0, pickaxe rules, first five minutes.
4. [prototype/paper_kit.py](prototype/paper_kit.py): the reference rules engine (Python) with 3 puzzles and checked solutions.

## Where We Are

- Concept settled: **Diorama Puzzle**. Build a small diorama with a limited daily set, then press **Bring to life** and watch it run or fail.
- Rules settled on paper and machine-checked. Not yet played by people. Playtests come after the spike.
- No game code, no Devvit scaffold, no subreddit yet.

## Spike Goal

Prove that the core of the game can run inside a Reddit post, on a real phone, at a quality that can reach polish. Keep it throwaway-friendly, but put the rules engine in its final shape.

## Questions The Spike Must Answer

| # | Question | Done when |
| --- | --- | --- |
| 1 | Which Devvit Web template and client stack? (three.js directly, or react-three-fiber) | A template is chosen from Reddit's current docs or template library, with the reason recorded |
| 2 | Does a 3D diorama run inside the post webview on iOS, Android, and desktop? | A 6×6 board with tiles renders and accepts taps in a Devvit playtest post |
| 3 | Performance and bundle size | Frame rate and load time measured on a mid-range phone; bundle size compared with Devvit limits |
| 4 | Input inside the Reddit app | Tap to place, rotate camera 90°, no conflict with feed scroll or Reddit gestures |
| 5 | Feed presence | What the post shows in the feed (inline vs expanded or splash), and whether a live diorama preview is possible |
| 6 | Sharing | Can the game capture the canvas and let the player post it as a comment image, or what is the closest supported option |
| 7 | Daily content and state | Puzzle selected from the date; per-user progress saved in Redis; how a new day appears (one post vs scheduled daily posts) |
| 8 | Visual direction risk | One clay material plus limited palette on a dual-grid rounded mesh for water and meadow edges; first look at whether it can avoid the AI-slop look |

## In Scope

- Scaffold the Devvit Web app from the chosen template.
- Port the rules engine from `paper_kit.py` to a shared TypeScript module (flow, walkability, goals) with unit tests. Use the 3 paper puzzles and their solutions and traps as test fixtures.
- Minimal client: board, a tray with counts, place, undo, pickaxe, live water flow, and a basic Bring to life (boat and one walker moving along the found path).
- One Redis key for today's progress.
- Measurements and findings for every question above.

## Out Of Scope

- Final art, animation polish, sound.
- Daily puzzle generator (use the 3 hand-made puzzles keyed by date).
- Decor drawer, photo mode, streaks, onboarding hints.
- App Review publishing (never before the contest ends).

## Manual Steps For Mario

1. Log in to the Devvit CLI when the agent asks (the agent opens the login and waits).
2. Create a private test subreddit for playtests. The public demo subreddit (under 200 members) comes later.
3. Open the playtest post on a real iOS or Android phone and report what you see, or send screenshots.

## Deliverables

- Running playtest post with the minimal client.
- Spike findings appended to this file under `## Findings`, one line per question.
- Stack decision recorded in [PROJECT_MEMORY.md](PROJECT_MEMORY.md); owners recorded in [CODEBASE_MAP.md](CODEBASE_MAP.md).
- Go or no-go recommendation for the 3D direction. If no-go, name the fallback (for example 2.5D sprites or SVG) and its cost.

## After The Spike

1. Paper playtest of the 3 puzzles, then in-game playtest.
2. Polish gameplay for fun (star tension, puzzle length, onboarding).
3. Art direction pass, then daily generator.

## Findings

Status 2026-12-04: Reddit playtest done on iPhone (Reddit app, app `clayhaven` v0.0.1, r/clayhaven_dev). Local evidence ran in a desktop browser (Apple M4 Pro). Still **pending**: Android, the scheduler run, Lighthouse.

1. **Template and stack:** official `reddit/devvit-template-threejs` (Devvit Web 0.15.2, Vite, Hono server), vanilla three.js 0.187 and a plain DOM UI, no React. Reason: smallest bundle for the inline load budget; react-three-fiber adds React with no need for it at this scale.
2. **3D on iOS, Android, desktop:** desktop and iPhone (Reddit app) render and play correctly: placing, pickaxe, rotation, Bring to life, result panel. Android: **pending**.
3. **Performance and bundle:** first load is 158 KB gzip JS (shared chunk 154 KB: three.js, scene, Devvit client; `game.js` 3.2 KB; splash 0.6 KB; CSS 2 KB). iPhone expanded view: 60 fps (display cap), p95 frame time 19 ms, 73 to 85 draw calls, 48k to 50k triangles at DPR 2.0, first frame 538 ms after the view opened. iPhone inline view: 60 fps, p95 19 ms at DPR 1.5. Desktop: 144 to 288 fps. **Problem found:** the inline diorama appeared about 2.5 s after the post showed (target about 1 s). **Fix (2026-12-04):** the inline entry no longer imports three.js. Text and a pre-rendered still of the day's start board (about 45 KB WebP) show at once; three.js (147 KB gzip) loads by dynamic import while `/api/init` runs, and the live scene fades in on the same spot (checked pixel-aligned at 375x512). Initial inline JS is now about 9 KB gzip instead of 158 KB. iPhone after the fix (v0.0.1.14): the board shows in under 1 s; live scene 60 fps, first frame 314 ms.
4. **Input:** a tap is less than 10 px of movement and less than 700 ms; a horizontal swipe over 60 px rotates 90 degrees; rotate buttons do the same. Taps on tall props resolve to the prop's own cell (raycast on props first, ground plane second). `touch-action: none` is on the expanded game canvas only; the inline canvas has `pointer-events: none` and the page keeps `pan-y`. iPhone: feed scroll over the post works, Play opens the full-screen view, swipe and rotate buttons work, no gesture conflicts seen.
5. **Feed presence:** the inline view renders a live, non-interactive 3D preview of the player's own saved diorama, the player's best stars, and one Play button (label "Keep building" after a result) that opens expanded mode with `requestExpandedMode`. Verified on iPhone. Load time is the open problem in item 3. Lighthouse: **pending**.
6. **Sharing:** `capture()` renders one frame onto a paper background and returns a JPEG. The server checks the data URL, calls `media.upload`, then `submitComment` with `runAs: 'USER'` and a richtext card `Diorama #N · ⛵ · ★★☆` plus the image. Verified on iPhone: the comment appeared under u/ImpishMario (app owner) with text and image. The first build sent a tall portrait image with the board small in the middle. **Fix (2026-12-04):** `capture('share')` crops to the board bounds and centres it in a 1080x1080 square on paper. Verified on iPhone: the comment shows a square image with the board filling it. Possible later polish: render the capture at a higher pixel ratio, because a DPR 2 phone upscales the board slightly. Limit: until App Review, `runAs: 'USER'` posts as the app account for every player except the owner. `showShareSheet` is a second option that needs no review.
7. **Daily content and state:** `puzzleForDay(dayKey)` rotates the 3 hand-made puzzles from day 1 = 2026-11-13 (UTC); 2026-12-04 showed "Diorama #22". A daily post pins its day in `postData.dayKey`; the demo post has no day and always shows today. A scheduler task (`5 0 * * *` UTC) creates the new day's post; a moderator menu can create either post by hand. Progress is one Redis hash per day (`progress:{dayKey}`, field = user id). The client sends only actions; the server replays them and computes the score. Verified on iPhone: the install trigger created the demo post, and progress and best stars came back after reopening the post. Scheduler run: **pending** (check r/clayhaven_dev for a new post after 00:05 UTC).
8. **Visual direction:** clay look from `MeshStandardMaterial` with vertex colors, a strict palette, ACES tone mapping, and soft shadows. The dual-grid rounding comes from one heightfield ground with a box filter over the cell grid (radius 0.34 cells): convex and concave channel corners round off with no tile art. Rounded island corners, side walls, and a contact shadow make it read as an object on a table. Live water fills outward cell by cell. Tuning note: at radius 0.34, L-shaped channels read as a pond; try 0.25 to 0.3 in the art pass.

**Recommendation: GO for 3D** (decided 2026-12-04 after the iPhone playtest). The iPhone holds 60 fps with headroom; rendering, input, sharing, and persistence work in the Reddit app. The inline load time is fixed (item 3). Remaining checks: Android, the scheduler run, Lighthouse.

Fallbacks if the phone test fails, cheapest first:

| Fallback | What changes | Cost estimate |
| --- | --- | --- |
| Lighter 3D | Lower DPR cap, fewer ground subdivisions, no shadow map (baked contact shadows) | About 1 day |
| Static inline preview | Inline view shows a pre-rendered image; three.js loads only after Play | About 1 day |
| 2.5D pre-rendered sprites | Same rules engine and server; isometric sprites for 4 rotations replace the live scene; water becomes sprite animation | About 1.5 to 2 weeks, mostly art pipeline |

### Playtest steps (manual, Mario)

1. `npx devvit login` (needs Mario's Reddit login in the browser).
2. `npm run dev` runs `devvit playtest`, which uploads the app (private, no App Review) and installs it on the auto-created test subreddit `r/clayhaven_dev`. The install trigger creates the always-today demo post; the subreddit menu "Diorama: post always-today demo" adds another one.
3. Open the post on an iPhone and on an Android phone in the Reddit app. Record: the perf line values, time until the inline view shows the diorama, whether feed scroll works over the post, and whether tap, swipe, and rotate work in expanded mode.
4. Solve puzzle 1, press Bring to life, then Share picture. Check that the comment with the image appears.
5. Reopen the post. Check that progress and best stars came back from Redis.

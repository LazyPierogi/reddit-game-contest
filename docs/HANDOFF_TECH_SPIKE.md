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

Not started.

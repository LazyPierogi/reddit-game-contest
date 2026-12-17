# CLAUDE.md

> The global contract owns collaboration, authorization, safety, evidence, and general quality behavior. This file records only project-specific truth.

## Mission

Build one original daily game for Reddit on Devvit Web and enter it in Reddit's Daily Games Hackathon 2026 (https://redditgameofday2026.devpost.com). Players get a short, fair, fresh challenge each day, with a clear result card and a reason to return.

Deadline: Tuesday 2026-12-08, 18:00 Pacific Time. Judging runs 2026-12-09 to 2026-12-16.

## Project Language

- **Daily Game**: bite-sized daily experience with a satisfying loop, fresh content each day, and replay value.
- **Devvit Web**: Reddit's developer platform for web-tech apps (React, Phaser, three.js, or an engine) shown in Interactive Posts.
- **Demo post**: public post in our own subreddit that runs the game. Judges score this post.
- **Upload vs publish**: we upload and playtest only. We do NOT submit the app for Reddit App Review before the contest ends.

## Cooperation

anytime Mario says ask/use/consult/send/delegate to Codex, Gemini or Claude you should use `/herdr-delegate`

## Architecture And Ownership

Concept: Diorama Puzzle (see `docs/GAME_DESIGN.md`). Stack: Devvit Web three.js template, vanilla three.js with a DOM UI, Hono server, Redis (decision in `docs/PROJECT_MEMORY.md`). One rules engine in `src/shared/` serves client and server; the server scores by replaying actions. Owners per surface are in `docs/CODEBASE_MAP.md`. Never run `devvit publish` (App Review) before the contest ends.

## Source Boundaries

- The game must run on Reddit through Devvit Web. A game that does not run on Reddit cannot place.
- Comply with Devvit Rules (https://developers.reddit.com/docs/devvit_rules) and Reddit Developer Terms.
- Use only assets (art, audio, fonts, code) we own or are licensed to use. Record provenance for third-party assets in `docs/PROJECT_MEMORY.md`.
- Never commit Reddit credentials, tokens, or Devvit auth files.

## Delivery Constraints

Submission needs: app listing link on developers.reddit.com, public demo post link, and a detailed root `README.md` describing the game and how to play. A public code repository link is optional. Do not request App Review publishing. The demo experience must be self-explanatory. Uploading the app, creating the subreddit and posts, and the Devpost submission are manual steps for Mario.

Judging criteria to design against: Delightful UX, Polish (close to publishable), Reddit-y (community, not Reddit as theme), Daily Content.

Avoid: AI-slop look, on-the-nose Reddit theming (karma, Snoo), common ideas (space shooters, clones, simple platformers, collaborative storytelling, trivia), UI that does not fit the viewport.

## Owned Docs And Routes

- [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md): current truth, decisions, open questions.
- [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md): game design spec (experience, rules, tile catalog, art direction, first five minutes).
- [docs/HANDOFF_TECH_SPIKE.md](docs/HANDOFF_TECH_SPIKE.md): next phase, technical spike brief and findings.
- [docs/HANDOFF_WEEK2_PUZZLES.md](docs/HANDOFF_WEEK2_PUZZLES.md): next phase, ideas then layout for puzzles 9 to 16.
- [docs/prototype/](docs/prototype/): paper prototype kit and the reference rules engine (`paper_kit.py`).
- [docs/STARTUP_CHECKLIST.md](docs/STARTUP_CHECKLIST.md): orientation and bootstrap integrity.
- [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md): ownership map.
- [docs/RENDERING_PERFORMANCE.md](docs/RENDERING_PERFORMANCE.md): mobile GPU/CPU budgets, TBDR studio pipeline, static batching, water/geometry rules, and visual-parity checks — read before changing 3D props, shaders, terrain/water, animations, or HUD overlays.
- [docs/VERIFICATION_MATRIX.md](docs/VERIFICATION_MATRIX.md): proof routes.
- [docs/SECURITY.md](docs/SECURITY.md): security profile and deploy gate.

## Verification Additions

Playtest in the Devvit playtest flow on a real subreddit. Build and unit tests cannot prove Reddit-hosted behavior. See the verification matrix.

## Deliberate Exceptions

None.

# Clayhaven

A small clay village, one new puzzle a day, and a little "aha!" waiting in each one.

Every day you get a hand-made diorama, a counted set of pieces and a problem to solve. Barb's mill has run dry. The boat can't reach the jetty. Mario the fisherman can't get to the bakery. You build, press **Bring to life**, and watch the river flow, the wheel turn and the villagers walk. Or you watch it fail, and you see exactly why (which, honestly, is half the fun).

This is my entry for [Reddit's Daily Games Hackathon 2026](https://redditgameofday2026.devpost.com). It runs inside a Reddit post on [Devvit Web](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview), on your phone and on desktop.

## Links

- App listing: https://developers.reddit.com/apps/clayhaven
- Demo post: https://www.reddit.com/r/clayhaven/comments/1yg98p9/clayhaven_todays_village/

## How to play

1. **Read the task.** The top of the screen says what the village needs today (for example "Barb's mill turns") and shows three optional star goals.
2. **Build.** Pick a piece from the tray and tap a cell: water, a house, a tree, a mill, a bridge, or a pickaxe strike on old stone. You see the whole day's set from the start, and every piece is counted.
3. **Bring to life.** The diorama runs. Meet the main goal and you've solved the day. Meet all three star goals for ★★★.

Undo, restart and Bring to life are free, as many times as you like. Only your best run counts, so trying things out never costs you anything. Drag the board to turn it and look from any side.

On your first visit, a spotlight shows the goal, a useful piece and where to try it on today's board. Choose **Next** to start or **Skip tutorial** to play on your own. Tap **?** to see how the selected piece works. With no piece selected, **?** brings back the tour.

## Why the third star matters

My first playable build was technically solid, and I'll be completely honest: it wasn't fun yet. Building a nice village was pleasant, but nothing clicked. What was missing was the moment when you suddenly see it.

So now every puzzle hides one small trick from the rules. The obvious plan gets you two stars. The third star needs the trick: water can run under the town wall through a carved arch, the old granary can be an archway for Mario or an arch for the river (never both), a bridge at the right door frees up the whole layout.

The star goals also fight over the same pieces. Three trees growing side by side, two houses on the riverbank and a clear walk for Barb can't all have the cell they want, so every board turns into a small negotiation.

Stuck after two tries? The game gives you the day's hint once and highlights the piece that matters.

## The rules on one screen

| Piece | What it does |
| --- | --- |
| Water | Flows from the spring through connected cells. The boat sails on it. People can't cross it. |
| Mill | Must touch the river. It turns when water flows past. |
| House, tree | Need dry ground. Star goals count groups of them. |
| Bridge | Spans a straight stretch of river, so people can cross. The boat passes under. |
| Pickaxe | One strike opens old stone. On meadow it becomes a gate for people, on water an arch for the river and the boat. |

The land shapes each day too: fruit bushes let people pass but you can't build on them, boulders block everything, rocky ground stays dry, and reeds take water but no buildings.

## What's new every day

- **One new village a day**, the same for everyone. I make each one by hand, and a solver checks it before it goes live. When I played my own first week, too many puzzles felt like they had one right answer, so now the solver counts the real plans: each puzzle must allow 2 to 3 different ways to solve it and still leave dozens of different three-star villages. There is a trick, but there's still room to make the village yours.
- **A daily post** appears in the subreddit just after midnight UTC. Each post keeps its own day, so you can go back and finish a village you missed.
- **Share your village.** When you solve the day, Share posts a picture of your diorama and your stars as a comment under the day's post. Everyone solves the same puzzle, so the comments show how differently people built it. This is the part I like most: you scroll through other villages, spot the trick someone else found, and go back for your third star.

## Made for Reddit, made for a phone

- It plays right in the feed with a fast first view, then opens full screen for building.
- Phone first: one-thumb controls, the board fills the screen, nothing scrolls.
- Your progress is saved per day. The server scores every run by replaying your moves with the same rules engine as the game, so stars can't be faked.

## How it's built

- **Client:** vanilla three.js with a plain DOM interface. Every model (houses, mill, boat, trees, water) is made in code, no downloaded art. A small "miniature studio" renderer gives the soft clay look and keeps a steady frame rate on phones.
- **Server:** Hono on Devvit Web, Redis for per-day progress.
- **Shared rules engine** (`src/shared/`): one engine for the game and the server, plus the solver that proves each puzzle and counts its plans.

Requires Node 24.

```bash
npm install
npm run test:unit    # rules engine, solver and puzzle checks
npm run test:types   # TypeScript
npm run build        # client and server into dist/
npm run dev          # Reddit playtest (needs `npx devvit login`)
```

Code map: [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md). Game design: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md). Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Credits

Design and development: Mario (u/ImpishMario). Built with three.js (MIT) on Reddit's Devvit Web template (BSD-3-Clause).

Thanks for playing, and if something feels off or unfair in a puzzle, tell me in the comments. I read them :)

## Project name

Clayhaven

## Elevator pitch (max 200 characters)

A tiny charming clay village and one puzzle a day. Build with a few counted pieces, press Bring to life, and find the small trick that earns the third star.

## About the project

### Inspiration

Clayhaven started from cozy builders, where a few blocks turn into a little world that feels yours (Townscaper, Dorfromantik and Tiny Glade are the genre I had in mind). They don't give you a reason to come back tomorrow, or a small problem to crack. So I wanted to mix the two: the pride of a tiny village you built yourself, and a daily puzzle you talk about with other people.

### What it does

Every day Clayhaven gives everyone the same hand-made diorama, a counted set of pieces and one problem. Barb's mill has run dry. The boat can't reach the jetty. Mario the fisherman can't walk to the bakery.

You place water, houses, trees, a mill, a bridge, or strike old stone with a pickaxe. Then you press **Bring to life** and the village runs: the river flows, the wheel turns, the boat sails, people walk. If it fails, you see exactly where (a wall lights up and tells you who it stopped).

- **Main goal** solves the day. **Three star goals** compete for the same pieces, so every board is a small negotiation.
- **One trick a day.** The obvious plan gets two stars. The third star needs one small idea from the rules, like running the river under the town wall through a carved arch.
- **Free to experiment.** Undo, restart and Bring to life are unlimited. Only your best run counts.
- **A hint, once.** After two runs without three stars, the game gives you the day's hint and highlights the piece that matters.
- **Share.** When you solve the day, Share posts a picture of your village and your stars as a comment under the day's post. Everyone solved the same puzzle, so the comments become a gallery of very different villages, and a quiet nudge to go back for that third star.

A new post appears in the subreddit every day just after midnight UTC, and every post keeps its own day, so you can go back and finish a village you missed.

### How I built it

- **Devvit Web** with a vanilla **three.js** client and a plain DOM interface, a **Hono** server and **Redis** for per-day progress.
- **One rules engine for the game and the server.** The server never trusts a score from the client: it replays your moves with the same engine, so stars can't be faked.
- **A solver** that proves every puzzle before it goes live and counts how many real ways there are to solve it.
- **Everything you see is made in code.** Houses, the mill, the boat, trees, water, the little figurines: no downloaded art, no textures from asset packs. A small "miniature studio" renderer gives the soft clay look.

### Challenges I ran into

- **It wasn't fun at first.** My first playable build was technically solid, and I'll be honest: building a nice village was pleasant, but nothing clicked. The missing piece was the "aha!" moment, so I redesigned the puzzles around one trick a day, where the obvious plan gets two stars and the trick gets the third.
- **One right answer is boring.** When I played my own first week, too many puzzles had one forced solution, even when the solver said there were many (moving a house one cell doesn't make a new idea). So I taught the solver to count real plans (how you solve the river, the stone and the bridges) and set a rule: every puzzle must have 2 to 3 plans and room for dozens of different three-star villages. Puzzles outside that range get rebuilt, not tweaked.
- **Rules that hold up.** My first play found places where the logic didn't hold up, so I changed four rules (for example, a bridge now only spans a real river, and nobody walks on top of stone walls) and rebuilt the week of puzzles around them.
- **A 3D diorama inside a Reddit feed, on a phone.** The clay look needs soft shadows, ambient light and animated water, and phones are not forgiving. I built a renderer that bakes the still parts of the scene and redraws only what moves. On one puzzle that took the scene from 181 draw calls to 2 while idle, and water updates from about 18 ms to 0.5 ms per frame.

### Accomplishments that I'm proud of

- Bring to life: the moment the river finds its way and the tiny wheel starts turning is the reward, not a score screen.
- Every puzzle is proven by the solver, so nobody hits a day that can't be solved.
- It plays right in the feed and fits a phone screen without scrolling.

### What I learned

- A daily game lives or dies on one small moment of insight, not on the amount of content.
- Count what the player feels, not what the computer counts. "50 solutions" meant nothing until I counted plans.
- Make the failure readable. When a run fails, the game shows which wall stopped Barb, so you learn the rule from your own village instead of from a tutorial.

### What's next for Clayhaven
- A bigger library of hand-made villages, characters, elements and decorations to give players even more creative freedom and accomplishment.
- Villages made by the community: players submit a puzzle, the solver checks it is fair and open, and the best ones become the puzzle of the day.
- Streaks and a weekly "village of the week" picked from the shared comments.

## Built with

devvit, devvit-web, three.js, typescript, hono, redis, vite, node.js

## Try it out

- App listing: https://developers.reddit.com/apps/clayhaven
- Demo post: https://www.reddit.com/r/clayhaven/comments/1yg98p9/clayhaven_todays_village/

## Judging criteria map (internal, do not paste)

- Delightful UX: Bring to life, readable failure, free undo, one-time hint, turntable board.
- Polish: hand-made clay look, tiny photo studio lighting kit, phone-first layout, mobile rendering budget.
- Reddit-y: same puzzle for everyone, Share as a comment, comments as a gallery of solutions.
- Daily content: one hand-made, solver-proven puzzle a day, daily post, past days stay playable.

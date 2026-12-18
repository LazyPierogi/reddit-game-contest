# MARIO.md

Project-specific collaboration feedback for the Reddit Daily Games Hackathon entry.

## 2026-12-09 - End every testable change with the game open in a browser

- When a change needs Mario to test it (a new game build, UI, gameplay), finish by making sure the local dev server runs and opening the game in his browser (`open http://127.0.0.1:<port>/game.html`). If a server for this repo already listens, reuse it; start one only when none runs, with `npm run local` in the background.
- Why: Mario could not test the drag and drop work until he set up the server and the tab himself.

## 2026-12-08 - Public text speaks in Mario's voice

- Everything players, the public or the jury read (README, Devpost text, post titles and bodies, in-game copy, share comments) is written in Mario's voice with the `mario-voice` skill, with `respect-client` structure where the text is a submission document. First person, warm, direct, honest, light humor in parentheses, no marketing superlatives.
- Why: the first README draft read like a neutral product page, not like Mario.

## 2026-11-13 - Tag every concept with Quantic Foundry motivations

- When proposing or comparing game concepts, name the Quantic Foundry Gamer Motivation Model motivations each one serves (Action, Social, Mastery, Achievement, Immersion, Creativity and their sub-motivations, for example Discovery, Design, Strategy, Community). Source: https://quanticfoundry.com/gamer-motivation-model/
- Design experience first, then mechanics, then aesthetics.

## 2026-12-07 - Mario owns the clock

- Do not warn Mario about the deadline or time left, and do not shrink a plan because of time. He tracks the schedule himself (the US deadline is Wednesday morning in Poland).
- Pick the approach that gives the best result. Do not force Blender for its own sake, and do not hold back from it (or other quality work) to save time.
- Why: a time warning during the render target work cut the scope before Mario asked for it.

## 2026-12-07 - Art iterations: keep the early charm in view

- When iterating on art, show the strongest early candidate next to the final one. Do not steer toward "restrained" or "clean" at the cost of cozy charm and organic softness.
- Why: in the render target work Mario preferred round 1 (cozy, charming shapes) over the polished round 4, which read as too clean and synthetic.
- In a live feedback round, Mario's reaction to the images outranks older art direction in the docs (for example "clay look"). Do not keep pulling the image back toward a documented style he is now redefining.
- Take relayed feedback at its word. Do not add interpretations that it does not state (the occupancy note asked only for a distinct full-cell base; "rock as a path" was invented).

## 2026-12-09 - Solver limits are a compass, not a cage (living experiment)

- Pre-playtest limits (`2–3` plans, `10–50` layouts, zero slack) are a baseline compass, not a hard rejection rule. Hands-on playtesting in `npm run local` outranks them.
- Intentional slack is welcome when it improves fun and visual charm without breaking the 2-star trap: **breathing slack** (e.g. `+1 water` for expressive river bends) and **flourish pieces** (e.g. `tree: 1` not required by any goal, serving Creativity → Design/Construction). Prefer soft terrain (`reeds`, `rock`) over extra hard blockers.
- Reference skill: `.agents/skills/puzzle-design/SKILL.md`.
- Why: Mario's hands-on edit of puzzle #2 (`+1 water`, `tree: 1`, reeds replacing a bush → 8 plans, 48 layouts) made the puzzle ~5× more fun and visually richer while 3 stars still required real thought.

## 2026-12-07 - Puzzles are measured in plans and layouts, not raw solutions

- When building or changing a daily puzzle, run `openness` from the solver and report both numbers with the puzzle. Standard: 2 to 3 plans and 10 to 50 layouts. A plan is a way to solve the structure (river, carved stone, bridges); houses, trees and mills do not count. Reject outside the standard and build a new puzzle instead of tuning a bad one.
- Why: Mario played the week and most puzzles felt like one answer. A first rule of "5 to 15 solutions" counted every moved house as a new solution, so it rejected a puzzle with one clear plan and accepted one with four. Mario then asked to count the real plans and set 2 to 3 (1 to 3 was too rigid).

## 2026-12-04 - Polish without calques from English

- Write Polish the way a Polish speaker says it. Do not translate English UI or dev phrases word for word ("kładzie element" for "places a piece" read as a calque). Prefer natural verbs, or keep the established English term when Polish has no natural one.

## 2026-12-10 - A failing plans, layouts or slack test after Mario's edit is accepted

- When Mario edits a puzzle and `puzzles.test.ts` then fails on plans, layouts or slack, that is a conscious choice. Do not tune the puzzle back or treat the failure as a defect. Mention it in one line at most; fix or loosen the test only when asked.
- Why: puzzle #3 edit gave 5 plans, 51 layouts and water slack; Mario said the counts are good and he edits precisely so that this is the result. Extends the 2026-12-09 "compass, not a cage" rule.

## 2026-12-17 - A rule must read in the world, and ids stay plain

- A new mechanic must explain itself diegetically: the object's shape shows what drives it and what it waits for, and the after-run hint names the real cause. Never a hint that names a tool the puzzle does not have.
- Puzzle ids follow the daily numbering (9, 10, 11...), never offsets like 901.
- Why: the first mill gate was a stone box that did not look openable, nothing showed it needs a mill beside it, and the blocked walk suggested the pickaxe in a puzzle without one.

## 2026-12-17 - Plans 3 to 10; update the rules, not Mario's puzzle

- Openness standard: 3 to 10 plans, at least 10 layouts (no upper limit), slack untested. Stay inside 3 to 10 when laying out new puzzles. 2 plans is too few, more than 10 is too loose.
- When Mario's hand-made puzzles exceed a documented limit, change the rule and the tests to match what he built. Do not tune his puzzle back.
- Why: #6, #7 and #8 had 5 to 8 plans (up to 679 layouts) and he called that better: most freedom and creativity for players, and the puzzles still take thought. The trap (obvious plan scores 2 stars) is the guard that matters. Week 1's #1, #4 and #5 (2 plans) stay by exception until he reworks them.

## 2026-12-18 - The draft loop is the way to lay out puzzles

- The host agent (Claude, Codex or Antigravity/Gemini) drafts a board and checks it in a scratch gate; Haiku 5.5 High, called through the Claude CLI (`claude -p`), does long sweeps only when Mario asks; the host agent verifies on the repo; Mario plays and edits, and his edits are final. Full steps are in the `puzzle-design` skill.
- After a new kind of board element is added, check that the editor save keeps it (serializer round-trip test).
- Why: Mario asked to record it only after a second round proved it works consistently. It did on puzzles 9 to 16, and he said to write it down.

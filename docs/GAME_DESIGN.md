# GAME_DESIGN.md

Working title: **Diorama** (placeholder). This file owns the game design spec. Decisions and their dates live in [PROJECT_MEMORY.md](PROJECT_MEMORY.md).

## Experience

> This game should make the player feel **pride in a small world of their own** through **solving a daily task with a limited set of blocks**.

Quantic Foundry motivations: Creativity › Discovery, Creativity › Design, Mastery › Strategy, Immersion › Fantasy (cozy), Social › Community (organic sharing).

Core identity: the **Bring to life** moment. The player builds, then presses Bring to life and the diorama runs: the boat sails, characters walk, the wheel turns. Or it visibly fails, and the player sees why.

## Rules Summary

- Square logic grid, 2.5D (cells x levels). Organic look through dual-grid rendering.
- The daily set (tiles plus pickaxe uses) is fully visible from the start.
- Undo, restart, and Bring to life are free and unlimited.
- Score: required main goal plus 3 optional, visible, binary star goals that compete for the same tiles. A star says what to achieve, never how.
- One rules engine evaluates all goals as graph properties (connectivity, cluster size, reachability).

## Tile Catalog v0 (to validate on paper)

Empty cells are **meadow** (walkable ground). The player places:

| Tile | Behaviour | Carvable |
| --- | --- | --- |
| Water | Joins water neighbours into a channel. The boat sails on it. Blocks walkers. | No |
| Stone wall | Thin masonry wall in a cell. Blocks water and walkers (a wall on water stops the flow). | Yes: becomes a gate or water arch |
| Masonry block | Stackable stone building block. Blocks water and walkers at its level. Its top is walkable. | Yes, lowest level only: becomes an underpass (arcade) |
| Bridge | Spans one water cell at level 1. Walkers cross, the boat passes under. | No |
| House | Needs ground. Counts for house clusters. | No |
| Tree | Needs ground. Counts for forest clusters. | No |
| Mill | Must touch water. Turns when the channel flows past it. | No |
| Pickaxe (use) | One strike on stone. See Pickaxe Rules. | n/a |

Fixed per puzzle: spring (water source), jetty or other destinations, character homes, landmarks (for example an old oak).

Emergent example: to cross the river, place a **bridge**, or place a **masonry block on the water and carve an underpass** with the pickaxe: the water flows under it and walkers cross on top. The water flows under the arch and the walker crosses on top. Two solutions, two different dioramas.

## Readability Rules (proposed)

- **Water is always live.** It visibly flows from the spring through placed water tiles at all times, so the player always sees where the channel stops.
- **Characters only move on Bring to life.** That keeps the payoff moment special.
- Carvable materials show a visible crack texture. Non-carvable ones never do.

## Pickaxe Rules

The tool is a **pickaxe**, not a hammer: it reads as "dig into stone", not "build".

1. **Material rule:** the pickaxe affects only masonry (v0: stone wall and masonry block). Wood, houses, trees, water, meadow, and decor are immune.
2. **Anchor rule:** fixed puzzle tiles (spring, jetty, character homes, landmarks) are never affected, whatever their material.
3. **Sculpt, never destroy:** one strike cuts one opening, and the object stays. The result depends on context: wall on meadow becomes a gate, wall on water becomes a water arch, masonry block becomes an underpass with its top still walkable. A carved object cannot be struck again. Removing an object is a different verb: undo.
4. **Resource:** uses come from the daily set (for example 0 to 3). Undo refunds them.
5. **Feedback:** selecting the pickaxe highlights strikable cells and dims the rest. A tap on an immune cell gives a "tink" bounce and consumes nothing.

These rules prevent brute-force clearing: the player cannot plough the diorama, only open passages in masonry.

Reference: in Tiny Glade, openings appear where a path meets a wall (door, wider path gives an arch, fence gives a gate). In Townscaper, arches emerge from block configuration. Both treat an opening as sculpting an existing structure, never as destruction. Our pickaxe keeps that meaning but makes openings a counted daily resource.

## First Five Minutes (example day)

**Daily scene:** "Bram the fisherman must get home before the storm."
**Main goal:** ⛵ the boat reaches the jetty.
**Stars:** ★ Bram walks from the jetty to his house with dry feet. ★ Three houses stand together. ★ The mill turns.
**Daily set:** Water ×8, Masonry block ×1, Bridge ×1, House ×2, Mill ×1, Pickaxe ×1.

Starting 5×5 board (S spring, J jetty, H Bram's house, O old oak, `.` meadow):

```
   1 2 3 4 5
A  S . . . H
B  . . . . .
C  . . O . .
D  . . . . .
E  . . . . J
```

| Time | Player sees and does | Design intent |
| --- | --- | --- |
| 0:00 | In the feed: the post preview is the live clay diorama in morning light. Title: "Diorama #N · Bram must get home before the storm". | The first frame sells the game with no text to read. |
| 0:05 | Tap. The camera eases in. The scene sentence appears, then the goal chip ⛵ and three star chips. | One sentence of stakes. Goals are visible before any action. |
| 0:10 | Tray at the bottom with counts. First-run hint: a ghost hand drags Water next to the spring. Water squishes in like clay and starts flowing. | Teaches the verb in one gesture. Instant tactile feedback. |
| 0:40 | The player extends the river. The flowing water shows where it stops. The oak sits on the short diagonal, so the river bends. | Discovery through constant visible state. |
| 1:00 | The player presses Bring to life early. The boat sails and bumps at the end of the channel with a small "?". | Teaches that Bring to life is a free test, not a submit button. |
| 1:30 | River done. Bring to life: the boat reaches the jetty. ⛵ ✓ with a soft celebration. Bram steps out, walks to the bank, and stops with a splash: the river is between him and his house. Star 1 stays empty and shows why. | The failure shows its cause. The player knows the next problem without being told. |
| 2:00 | The player places the bridge. Or places the masonry block on the river: the water stops. A hint pulses on the pickaxe. Strike once: an underpass opens, the water flows again, Bram can walk on top. | The pickaxe moment. The player finds the alternative solution. |
| 2:45 | Houses next to Bram's home, the mill on the bank. Bring to life: the boat sails, the wheel turns, Bram walks home, lights turn on. ★★★ | Full payoff. Every system moves at once. |
| 3:15 | Decorate: an unlimited decor drawer (flowers, fences, lanterns) that never touches the rules. | Design expression without breaking the puzzle. |
| 3:45 | Photo mode: rotate 90°, zoom, frame. Capture. Result card: `Diorama #N · ⛵ · ★★★` over the frame. Share as a comment in the post. | Organic sharing. The artifact is the share card. |
| 4:15 | Results: tomorrow's teaser ("Tomorrow: Mira's mill runs dry"), countdown, streak. The comments below show other players' dioramas. | Reason to return. The community sees many different solutions to the same day. |

## Findings From This Walkthrough

1. **Judges will not play day 1.** They play whatever day is live during 2026-12-09 to 2026-12-16. Onboarding must be first-run hints that work on any puzzle, not a tutorial level. Plan a weekly difficulty curve (easy early in the week) and make the judging week start gentle.
2. **Decor needs its own unlimited drawer.** Leftover puzzle tiles are too few to express style if the set is tight. Decor items never affect rules.
3. **Live water is the main readability tool.** Without it, the player guesses where the channel breaks.
4. **The pickaxe needs one taught moment.** Placing masonry on water and seeing the flow stop is the setup. The hint must be gentle and must not give the answer.
5. **Masonry on water blocks the flow until carved** (decided 2026-11-13).

## Gameplay Direction: Trick Of The Day

Chosen by Mario on 2026-12-04 after the iPhone playtest of the spike build ("technically solid, not fun yet"). Scope: puzzles and the first minutes only. The rules engine does not change.

### Diagnosis

Missing experience: the **"aha!" moment** (Mastery › Strategy). Causes found in play and in the engine:

1. **Unreadable start.** The boat is not visible, the spring does not read as a water source or as the boat's start, and nothing shows which house is Bram's and which is the bakery. The player guesses, so the result depends on luck. This breaks the fairness rule in practice.
2. **Bring to life adds no information.** Live water already shows whether the boat and the mill succeed; house clusters are visible. Only the walk goal is unknown before the run, so Bring to life confirms instead of testing.
3. **No star tension.** Puzzle 1 leaves 1 water, the masonry block, and the pickaxe unused; puzzle 2 leaves the masonry block. Stars never take tiles or cells from each other.
4. **Main goal is a straight line.** Puzzle 1 main goal took 5 taps and about 20 s; 3 stars took under 1 min (target: more than 60 s).
5. **The best trick is optional.** The masonry underpass is the most interesting move, but a bridge does the same job more simply.
6. **Repeats during judging.** Three puzzles rotate, so judges see the same puzzle every 3 days.
7. **UX:** the board shifts about 40 px when the result panel opens or closes, so the next tap lands on the wrong cell; the board uses less than half the screen height.

### Puzzle Design Rules

1. **One trick per puzzle**, taken from the existing rules. Trick catalog:
   - **Underpass:** masonry block on water, carved: water flows under it and walkers cross on top. Used when there is no bridge, or not enough bridges.
   - **Gate:** a carved wall on meadow lets walkers through a start wall.
   - **Water arch:** water laid under a start wall, then carved: the river passes through the wall (walkers still cannot).
   - **One crossing:** a single bridge forces the river route so that it crosses the walk path only once.
2. **Exact sets.** The 3-star solution uses every tile and every pickaxe use. No spare tiles.
3. **The obvious plan scores 2 stars.** The trick earns the third star. Stars compete for the same cells (the river, the house cluster, and the walk path want the same area).
4. **Main goal needs one real decision.** Start walls or landmarks block the straight route, and the water count allows only one or two routes. It stays a fast way into the game.
5. **Bring to life shows where the plan breaks.** The walk goal must be the star that the obvious plan fails, so the run reveals new information.
6. **Readable trick, never guesswork.** A player who reads the board and the tray can find the trick. Gentle hint: after the second Bring to life run below 3 stars in a session, the puzzle's hint tool pulses in the tray and one line states a rule that is possible (for example "Masonry can stand in the river."). The hint never shows a cell.
7. **Proof per puzzle.** `src/shared/puzzles.test.ts` proves with the solver (`src/shared/solver.ts`) that a 3-star solution exists and that one tile fewer of any kind makes 3 stars impossible (so the trick is required), and keeps a trap fixture (the obvious plan) at main goal plus 2 stars.

### Daily Content For Judging

8 hand-made puzzles in `src/shared/puzzles.ts`, one for each judging day; the rotation repeats after 2026-12-16. Layout counts are three-star layouts the solver finds (openness).

| Day | # | Title | Difficulty | Trick | Layouts |
| --- | --- | --- | --- | --- | --- |
| 2026-12-09 | 1 | Bram and the storm | Easy | Underpass: masonry in the river, carved (no bridge) | 600 |
| 2026-12-10 | 2 | Mira's mill runs dry | Easy | Water arch through the town wall, gate for Mira | 47 |
| 2026-12-11 | 3 | Houses by the water | Medium | The river bends around Bram's row, so his street is the riverbank | 12 |
| 2026-12-12 | 4 | The old granary | Medium | Water under the old granary, carved; Bram walks over it | 11 |
| 2026-12-13 | 5 | Two errands | Medium | Two crossings, one bridge: the second is an underpass | 2 |
| 2026-12-14 | 6 | The old gatehouse | Medium | Arch for the river; Mira walks over the gatehouse roof | 40 |
| 2026-12-15 | 7 | Behind the wall | Hard | Arch for the river, gate for Bram, and the one bridge | 3000+ |
| 2026-12-16 | 8 | Lantern night | Hard | Underpass, plus an arch or a gate in the wall | 653 |

The 3 spike puzzles left the rotation; they stay in `src/shared/paper-puzzles.ts` as engine fixtures. Puzzle 5 adds start pieces of kind tree (an orchard hedge); start pieces were only wall and masonry before. This is puzzle data, not a rule change.

### First-Run Package

Built 2026-12-04 (checked in the browser pane at 375x812; phone check pending):

1. The boat waits in the spring pool from the start, and sails out from there on Bring to life.
2. Characters wait at their own door, on the side that faces the camera. Walkers are 1.35x larger (`ACTOR.walkerScale` in `look.ts`).
3. Name tags over the fixed pieces: Bram and Mira (with their colour), Bakery, Spring, Jetty, the mill's owner, and the old oak when a goal names it. Tags are DOM, so share pictures stay clean.
4. A tap on a goal chip highlights its places (walk: start and end; boat: spring and jetty; houses: the home) and states the rule behind it (for example "Houses count when their sides touch.").
5. The result card and hints float above the tray and never move the board. The tray is one row.
6. First-run coach (once per device): "Tap Water, then the meadow next to the spring." with Water pulsing, then "Build freely. Bring to life tests your diorama, as often as you like." until the first run.

Not done: a more readable spring model (the name tag carries it for now), a larger board on phones (the board already fills the screen width).

## Paper Prototype

Kit: [prototype/paper-kit.html](prototype/paper-kit.html) (print on A4: rules card, 3 puzzles, cut-out tiles, facilitator solutions). Source of truth for the paper rules, puzzles, and solutions: [prototype/paper_kit.py](prototype/paper_kit.py). Run `python3 docs/prototype/paper_kit.py` after any change; it checks every listed solution and trap, then rebuilds the HTML.

Status: built and machine-checked, not yet played. Playtests run after the technical spike.

Paper rule added for consistency: water may be laid under a wall or block; it stays blocked there until carved.

## Unverified Platform Assumptions

- The post preview in the feed can show the live diorama (Devvit Web inline vs expanded mode).
- A player can post an image comment from the game.
- Three.js performance on mid-range phones inside the Reddit app.

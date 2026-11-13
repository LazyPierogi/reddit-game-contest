# PROJECT_MEMORY.md

## Current Truth

- Project: entry for Reddit's Daily Games Hackathon 2026, a Devvit Web daily game. Contest page: https://redditgameofday2026.devpost.com
- Dates: build 2026-11-11 to 2026-12-08 18:00 PT (submission close). Judging 2026-12-09 to 2026-12-16.
- Prizes: Best Daily Game $15,000; Best Ported Daily Game $6,000 (not entered: no owned IP); 10 Honorable Mentions $1,000; Devvit Helper $500 x6; Feedback $200 x5 (optional developer survey).
- Status 2026-11-13: concept chosen (Diorama Puzzle). Design spec in [GAME_DESIGN.md](GAME_DESIGN.md). Paper kit built and machine-checked, not yet played. No game code yet. Next phase: technical spike, see [HANDOFF_TECH_SPIKE.md](HANDOFF_TECH_SPIKE.md).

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
- 2026-11-13: Story: one-sentence daily micro-scene with a small recurring cast (Bram the fisherman, Mira the miller).
- 2026-11-13: Art direction (first bet): clay look, strict limited palette, lighting by time of day. Polish is mandatory; without it the game reads as AI slop. Avoid pixel art, kawaii, blocky low poly. Fallbacks: paper, yarn. Palette references: Townscaper, Neon White.
- 2026-11-13: Tech direction (preliminary, to prove in the spike): three.js or react-three-fiber on Devvit Web, fixed isometric camera with 90 degree rotation.
- 2026-11-13: Sequencing: technical spike first; paper and in-game playtests come after the spike, then gameplay polish for fun.

## Open Questions

- Spike questions (feasibility, sharing, performance, daily content): see [HANDOFF_TECH_SPIKE.md](HANDOFF_TECH_SPIKE.md).
- Playtest the 3 paper puzzles and record findings in [GAME_DESIGN.md](GAME_DESIGN.md). Suspicions: puzzle 1 too easy, puzzle 3 too long.
- Game title (working title "Diorama").
- Subreddit name for the demo post.
- Reddit-native hooks to use: Devvit Journeys, flair, comments, streaks, snoovatars.

## Maintenance Notes

- Update when direction, durable constraints, canonical terms, or operating decisions change. Replace superseded decisions instead of appending revisions.

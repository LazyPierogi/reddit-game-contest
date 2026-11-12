# CODEBASE_MAP.md

## Quick Route

No code yet. After scaffolding with the Devvit Web template, record here: the client (game UI), the server (Devvit endpoints, Redis state), the post-creation entry, and `devvit.json`.

## Escalation Only

Open Reddit's Devvit docs (https://developers.reddit.com/docs) when touching Interactive Posts, Redis, Journeys, scheduler (daily content), or permissions in `devvit.json`.

## Ownership By Surface

| Surface | Owner | Proof |
| --- | --- | --- |
| Game client | TBD | TBD |
| Daily content generation and schedule | TBD | TBD |
| Persistence (streaks, scores) | TBD | TBD |
| Reddit integration (posts, comments, flair, Journeys) | TBD | TBD |
| `README.md` (contest requirement) | `README.md` at root | Manual read-through |

## Shared Boundaries

- Client and server share the daily-content data shape. Define it once, in one place, when the stack is chosen.

## Verification Routes

See [VERIFICATION_MATRIX.md](VERIFICATION_MATRIX.md).

## Maintenance

- Update when ownership, a public interface, an integration boundary, or the best proof path changes.

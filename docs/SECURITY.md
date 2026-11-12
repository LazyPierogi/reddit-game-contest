# SECURITY.md

## Project Security Profile

- Profile: `public-demo`
- Public deploy: yes (public demo post on Reddit)
- Client/user data: unknown, depends on design. Expected: Reddit usernames, scores, streaks held in Devvit Redis.
- Real data handled: none planned beyond the above.
- Secrets/providers: none yet. Devvit CLI login token lives outside the repo.
- Deploy gate required: yes
- Required review: deploy gate below before the Devpost submission.

## Daily Routing

Run a security self-check when a change touches secrets or env, server endpoints, user-provided input, Redis writes, external fetch domains in `devvit.json`, logging of user data, or any paid/external API.

## Deploy Gate

Applicable controls before submission:

1. No committed secrets or auth files; `.gitignore` covers them.
2. Server validates every write (score, answer, streak). Client checks are UX only.
3. Players cannot read or alter another player's state.
4. Server errors do not leak internals to the client.
5. Any external fetch is declared in `devvit.json` and needed. Third-party assets and SDKs are licensed for this use.
6. Nearest build, typecheck, and tests pass.
7. Content follows Devvit Rules.

Not applicable unless introduced: auth/sessions (Reddit owns identity), paid APIs, webhooks, uploads.

## Manual Provider Checks

- Reddit/Devvit app permissions and subreddit settings: not verified.

## Report Shape

`Blockers`, `Fix soon`, `Manual checks`, `Verified`, `Residual risk`.

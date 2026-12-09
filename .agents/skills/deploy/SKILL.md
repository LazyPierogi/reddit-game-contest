---
name: deploy
description: Commit working tree, push to GitHub, upload the app and install it on r/clayhaven (no post). Only on explicit user request.
disable-model-invocation: true
allowed-tools: Bash(git:*), Bash(npm run build), Bash(node tools/still-sink.mjs), Bash(npm run deploy), Bash(npx devvit install:*), Bash(npx devvit list installs:*)
---
Run the deploy routine below. Run it only when the user explicitly asks for a deploy; that explicit request is the authorization to commit, push, upload and install. Never start it on your own. If the user gave extra notes with the request, follow them.

1. **Refresh stills.** Run `git status` and `git diff --stat`. If the changes touch puzzle or map data from the editor (`src/shared/puzzles.ts`) or the diorama look (`src/client/scene/`), regenerate the inline still (the preview image shown in the Reddit post feed, `src/client/stills/puzzle-N.webp`) for each changed puzzle id, following "Inline Stills" in `docs/CODEBASE_MAP.md`: `npm run build`, start the `client-static` preview, run `node tools/still-sink.mjs` in the background, capture the stills in the browser, then stop the helper processes. Check each new still visually against the board in the editor. If the change adds a new puzzle id, add it to `src/client/stills.ts`. If no puzzle data changed, say so and skip. If capture fails, stop and report; do not deploy a post preview that no longer matches the puzzle.
2. **Commit.** Run `git status` and `git diff`. Commit all working tree changes (including untracked files) with one clear message in the repo's style. Do not stage secrets (`.env`, Reddit or Devvit auth files); stop and tell Mario if any show up. If the tree is clean, say so and continue.
3. **Push.** `git push` the current branch to GitHub.
4. **Upload.** Run `npm run deploy` (types, lint, `devvit upload`). If types or lint fail, stop, report the output, and do not install.
5. **Install.** Run `npx devvit install clayhaven` so r/clayhaven runs the new version (upload alone does not change it). Verify with `npx devvit list installs clayhaven` and report the installed version.
6. **Do not** create or publish a post, and never run `devvit publish` (App Review).

Finish with a short report: stills regenerated (ids) or skipped, commit hash, push result, uploaded version, installed version on r/clayhaven. Label anything not verified.

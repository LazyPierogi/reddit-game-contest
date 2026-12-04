# Daily Game for Reddit (working title)

Entry for [Reddit's Daily Games Hackathon 2026](https://redditgameofday2026.devpost.com), built on [Devvit Web](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview).

> Status: bootstrap only. Concept and code are not started.

## The game

TBD: one-paragraph description.

## How to play

TBD: the three-step version a stranger can follow in under a minute.

## Daily loop

TBD: what is new each day, how results and streaks work.

## Links

- App listing: TBD
- Demo post: TBD

## Development

Devvit Web app (three.js client, Hono server, Redis). Requires Node 24.

```bash
npm install
npm run test:unit    # rules engine tests
npm run test:types   # TypeScript
npm run build        # client and server into dist/
npm run dev          # Reddit playtest (needs `npx devvit login`)
```

Code map: [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md). Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

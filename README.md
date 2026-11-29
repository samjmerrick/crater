# Crater

An idle asteroid-mining game. Tap rocks, build a fleet of 12 ship types across 8 asteroid classes, from the Main Belt out to interstellar objects. Trade ore on a moving market, fill delivery contracts, find relics and achievements, and warp for dark matter to spend in a permanent lab.

Live at **https://apps.samjmerrick.com/crater/**, on the bee apps platform. It also runs as a claude.ai artifact.

## How it's built

- `public/index.html` is the whole game: one page with inline CSS and JS and no dependencies besides Google Fonts. There's no compile step. `npm run build` copies `public/` to `dist/`.
- **Saves are local-first.** The game always saves in the browser. On bee you can sign in with Google (PocketBase on the same origin), and your save then syncs to the `crater_saves` collection, one record per person, with owner-only rules (`pocketbase/migrations/`). Whichever copy is newer wins when the page loads.
- `public/vendor/pocketbase.es.mjs` is the PocketBase JS SDK 0.29.0, vendored and loaded only on bee.
- **claude.ai artifact.** `npm run artifact` writes `artifact/crater.html`: the part of the page between the `game:start` and `game:end` markers. There, saves go to the artifact's own private storage instead.

## Commands

- `npm test`: checks the page parses, the artifact markers are intact, and the collection name matches the migration. Needs Node 22 and no install.
- `npm run build`: writes `dist/`, which is what the host serves.
- `npm run artifact`: writes the claude.ai artifact copy.

## Hosting

The bee apps platform (`~/apps` on bee) builds `main` with `npm run build` and serves `dist/` at `/crater/`, the same way it hosts Spellfall. It also copies `pocketbase/migrations/` into the shared PocketBase. Merging to `main` is the release.

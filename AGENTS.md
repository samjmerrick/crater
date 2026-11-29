# Crater

Idle space-mining game, hosted on bee at `https://apps.samjmerrick.com/crater/`. See `README.md`.

## Rules

- The game is one file, `public/index.html`. Keep it dependency-free apart from Google Fonts and the vendored PocketBase SDK in `public/vendor/` (third-party; don't edit it).
- The part between `<!-- game:start -->` and `<!-- game:end -->` is also the claude.ai artifact. Anything the game needs goes inside the markers. Only the standalone page's doctype, head and reset go outside.
- The app lives under `/crater/`: use relative URLs for its own files (`./vendor/...`). The only root-relative URLs are PocketBase's (`/api/...`), which is on the same origin.
- Saves are `{v, savedAt, state}`. When the state shape changes, bump `v` and extend `migrate()` in the page so old saves still load. The browser keys are `crater-v2`. `load()` still reads the old `belt-prospector-*` keys from before the rename.
- The collection name (`crater_saves`) and its fields are a contract between the page and `pocketbase/migrations/`. Change both together, in a new migration file, never by editing an applied one.
- Balance lives in the content tables at the top of the script (`SECTORS`, `P`, `GEN`, `LAB`, `RELICS`). Dark matter is `10 * cbrt(lifetime / 1e9)`. Keep prestige gain sublinear in lifetime earnings, or the game runs away again.
- `npm test` and `npm run build` must pass. Merging to `main` deploys: check with the owner before pushing there.

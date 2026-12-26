# Crater

Idle space-mining game: a static page that anyone can host, with optional cloud saves. See `README.md`.

## Rules

- The game is one file, `public/index.html`. Keep it dependency-free apart from Google Fonts and what is in `public/vendor/` (the PocketBase SDK and session's `browser.js`: third-party, don't edit them, only replace them with a newer version).
- The part between `<!-- game:start -->` and `<!-- game:end -->` is also the claude.ai artifact. Anything the game needs goes inside the markers. Only the standalone page's doctype, head and reset go outside.
- The game must work from any folder: use relative URLs for its own files (`./vendor/...`). The only root-relative URLs are `/api/` and `/auth/`, and only cloud saves may use them.
- Cloud saves are off by default. `CLOUD_SAVES=1 npm run build` changes the line `const CLOUD_SAVES=false;`. The default build must not show anything about accounts or ask for `/api`, `/auth` or `vendor/`.
- The page never holds a token. Create the PocketBase client with an empty `BaseAuthStore`, never the default store: that one sends tokens left in local storage by other apps on the origin.
- Saves are `{v, savedAt, state}`. When the state shape changes, bump `v` and extend `migrate()` in the page so old saves still load. The browser key is `crater-v2`. `load()` still reads the old `belt-prospector-*` keys from before the rename.
- Never lose progress. The rules for which copy wins are in the README; `attach()`, `mayWrite()` and `takeOver()` hold them, and `test/e2e/` tests them. Two traps: the running game stamps its save as new every few seconds, so compare with `played`, not `S.savedAt`; and the sign-in cookie can become someone else's at any time, so always ask for records by user id.
- The collection name (`crater_saves`) and its fields are a contract between the page and `pocketbase/migrations/`. Change both together, in a new migration file, never by editing an applied one.
- Balance lives in the content tables at the top of the script (`SECTORS`, `P`, `GEN`, `LAB`, `RELICS`). Dark matter is `10 * cbrt(lifetime / 1e9)`. Keep prestige gain sublinear in lifetime earnings, or the game runs away again.
- `npm test`, `npm run test:e2e` and both builds must pass. Merging to `main` can deploy: check with the owner before pushing there.
- The repository is public: no real hostnames, addresses or names in code, tests or commits.

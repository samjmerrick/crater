# Crater

An idle asteroid-mining game. Tap rocks, build a fleet of 12 ship types across 8 asteroid classes, from the Main Belt out to interstellar objects. Trade ore on a moving market, fill delivery contracts, find relics and achievements, and warp for dark matter to spend in a permanent lab.

It is one static page. Your progress stays in your browser, and there is nothing to sign in to unless you add [cloud saves](#cloud-saves).

## Host it

```sh
npm run build
```

Put what is in `dist/` in any folder on any web host. It needs Node 22 to build, nothing to install, and no server of its own. All its addresses are relative, so the folder can have any name; its address must end in a slash, which web servers see to. Each release also has the built files as a zip.

The page loads its fonts from Google Fonts, and works without them.

Progress belongs to the address it was made at. If you move the game to another one, browser-only progress does not follow.

## Cloud saves

Off by default. With them on, people can sign in and carry on from another device. Build with:

```sh
CLOUD_SAVES=1 npm run build
```

The page then expects these at the root of the same origin (`https://games.example.com/api/…` for a game at `https://games.example.com/crater/`):

- **`/api/`**: a [PocketBase](https://pocketbase.io) with the `crater_saves` collection, which `pocketbase/migrations/1_crater_saves.js` makes: put that file in PocketBase's migrations folder. It holds one record per person, for their eyes only, linked to PocketBase's own `users`.
- **`/auth/`**: a sign-in that keeps PocketBase's sign-in in an HttpOnly cookie, so the page never holds a token. Tested with PocketBase 0.40.6 and the `session` hooks, whose browser helper is in `public/vendor/session/`. The game uses:

| Address | |
|---|---|
| `GET /auth/me` | `{ id, email, … }` of the person signed in, or 401 |
| `GET /auth/sign-in?next=<path>` | A page that signs someone in and goes back to `<path>` |
| `POST /auth/sign-out` | Ends the sign-in in this browser |

`/api/` must take that cookie as the person's sign-in, and answer 401, not an empty list, when it has ended.

Without that server the game still plays and saves in the browser, and tries again every half minute.

### Which save wins

The game always saves in the browser first, and copies that to the account about twice a minute.

- **Opening the game:** the newer of the two copies.
- **Signing in with progress in a browser nobody had signed in to:** the copy that is further along, by lifetime earnings.
- **Someone else signing in:** they get their own save. The previous person's is put aside in that browser and comes back when they sign in there again.
- **Two tabs or devices at once:** the one being played. The other picks up from it.
- **Signed out or offline:** progress stays in the browser, says so, and goes to the account later.

A copy that loses but was further along is not deleted. There is no screen for these; they are in the browser's local storage, next to the save itself (`crater-v2`):

| Key | |
|---|---|
| `crater-v2:before-sign-in` | What the browser had when someone first signed in |
| `crater-v2:replaced:<user id>` | A copy a newer one replaced |
| `crater-v2:<user id>` | Put aside for that person |

## Development

`public/index.html` is the whole game: inline CSS and JS, no compile step. Open it through any static web server.

| | |
|---|---|
| `npm test` | Checks the page, both builds and the artifact. Nothing to install |
| `npm run test:e2e` | Both builds in a real browser. Run `npm ci` and `npx playwright-core install --only-shell chromium` first, or set `CHROME_BIN` |
| `npm run artifact` | Writes `artifact/crater.html`, a copy to publish as a claude.ai artifact, which saves to the artifact's own storage instead |

The browser tests use a small stand-in for the accounts server (`test/e2e/stub.js`). With `SESSION_DIR=<folder of the session hooks>` they download PocketBase and run against the real thing.

Pushing a tag such as `v1.2.3` tests it and attaches both builds to a GitHub release.

`public/vendor/` has the [PocketBase JS SDK](https://github.com/pocketbase/js-sdk) 0.29.0 and the session helper, both MIT, with their licences. Only the cloud-saves build includes them.

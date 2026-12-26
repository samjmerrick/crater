// The cloud-saves build in a real browser. SESSION_DIR=<the sign-in's folder> runs it against a real PocketBase.
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PASSWORD, accountsServer, build, closeBrowser, closePages, comeBack, device, message, person, root, saved, says, site, stored, tap, until, wait } from "./helper.js";

let files, accounts, web, n = 0;
before(async () => {
  files = build(true);
  accounts = await accountsServer();
  web = await site(files, "/crater/", accounts);
});
afterEach(closePages);
after(async () => { await closeBrowser(); web.close(); await accounts.close(); rmSync(files, { recursive: true, force: true }); });

const someone = () => person(accounts, web, `player${++n}@example.com`);
const signedIn = (page, who) => says(page, `Progress saves to your account (${who.email})`);
const warps = async (page) => (await stored(page))?.warps;
async function signIn(page, who) {
  await page.getByRole("tab", { name: "Log" }).click();
  await page.locator("#pbIn").click();
  await page.waitForURL((u) => u.pathname === "/auth/sign-in");
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(web.url);
}
async function signOut(page) {
  await page.getByRole("tab", { name: "Log" }).click();
  await page.locator("#pbOut").click();
  await says(page, "Sign in to keep it in your account");
}
/** What a browser holds once `who` has signed in there. */
const theirs = (who, state) => ({ "crater-v2": state, "crater-owner": who.id });

test("the sign-in helper is the one the accounts server comes with", { skip: !process.env.SESSION_DIR }, () => {
  assert.equal(readFileSync(join(root, "public/vendor/session/browser.js"), "utf8"), readFileSync(join(process.env.SESSION_DIR, "browser.js"), "utf8"));
});

test("signing in goes to /auth/sign-in and back, and takes the progress along", async () => {
  const me = await someone(), { open, errors } = await device(web, { storage: { "crater-v2": saved({ warps: 3, life: 900 }) } });
  const page = await open();
  await says(page, "Sign in to keep it in your account");
  const from = web.seen.length;
  await signIn(page, me);
  assert.ok(web.seen.slice(from).some((r) => r.path === "/auth/sign-in"));
  await signedIn(page, me);
  const record = await until("the save reaches the account", me.record);
  assert.equal(record.state.warps, 3);
  assert.equal(record.version, 2);
  assert.equal(record.savedAt, record.state.savedAt);
  // No token anywhere the page could read, and none sent.
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage) + document.cookie), /eyJ|games_session/);
  assert.ok(!web.seen.some((r) => r.headers.authorization));
  assert.deepEqual(errors, []);
});

test("a token left in the browser by an older version or another game is not used", async () => {
  const me = await someone();
  const token = `e30.${Buffer.from(JSON.stringify({ exp: 4e9, id: "other", type: "auth" })).toString("base64url")}.x`;
  const { open } = await device(web, { who: me, storage: { ...theirs(me, saved({ warps: 2, life: 10 })), pocketbase_auth: { token, record: { id: "other" } } } });
  await signedIn(await open(), me);
  await until("the save reaches the account", me.record);
  assert.ok(!web.seen.some((r) => r.headers.authorization));
});

test("on load the account's copy wins when it is newer, even if it comes late", async () => {
  const me = await someone();
  await me.put(saved({ warps: 9, life: 9000, ago: 60_000 }));
  const { open } = await device(web, { who: me, storage: theirs(me, saved({ warps: 4, life: 50, ago: 3_600_000 })) });
  web.delay = 700;
  try {
    const page = await open();
    await signedIn(page, me);
    assert.equal(await warps(page), 9);
    assert.equal((await me.record()).state.warps, 9);
  } finally { web.delay = 0; }
});

test("on load the browser's copy wins when it is newer, and goes to the account", async () => {
  const me = await someone();
  await me.put(saved({ warps: 9, life: 9000, ago: 3_600_000 }));
  const { open } = await device(web, { who: me, storage: theirs(me, saved({ warps: 4, life: 50, ago: 60_000 })) });
  const page = await open();
  await signedIn(page, me);
  await until("the account gets it", async () => (await me.record()).state.warps === 4);
  assert.equal(await warps(page), 4);
  // The older copy was further along, so it isn't thrown away.
  assert.equal((await stored(page, `crater-v2:replaced:${me.id}`)).warps, 9);
});

test("signing in with progress in both: the copy that is further along wins, and the other is kept", async () => {
  const me = await someone();
  await me.put(saved({ warps: 9, life: 9000, ago: 3_600_000 }));
  let { open } = await device(web, { storage: { "crater-v2": saved({ warps: 1, life: 100 }) } });
  let page = await open();
  await signIn(page, me);
  await signedIn(page, me);
  assert.equal(await warps(page), 9);
  assert.equal((await stored(page, "crater-v2:before-sign-in")).warps, 1);
  assert.equal((await me.record()).state.warps, 9);

  ({ open } = await device(web, { storage: { "crater-v2": saved({ warps: 12, life: 1e6, ago: 7_200_000 }) } }));
  page = await open();
  await signIn(page, me);
  await signedIn(page, me);
  await until("the account gets the browser's", async () => (await me.record()).state.warps === 12);
  assert.equal(await warps(page), 12);
  assert.equal((await stored(page, `crater-v2:replaced:${me.id}`)).warps, 9);
});

test("the sign-in ends while playing: it says so, keeps saving here, and catches up later", async () => {
  const me = await someone(), { open, errors } = await device(web, { who: me, storage: theirs(me, saved({ warps: 5, life: 100 })) });
  const page = await open();
  await signedIn(page, me);
  await until("a first save", me.record);
  accounts.endSignIns(me.email);
  await tap(page);
  await comeBack(page);
  await says(page, "You’ve been signed out. Sign in again");
  assert.ok(await page.locator("#pbIn").evaluate((b) => !b.hidden));
  await tap(page);
  await until("still saved in the browser", async () => (await stored(page)).lifeTaps === 2);
  assert.equal((await me.record().catch(() => null)), null, "the ended sign-in can read nothing");
  await signIn(page, me);
  await signedIn(page, me);
  const again = await device(web), other = await again.open();
  await signIn(other, me);
  await until("the play in between is in the account", async () => (await stored(other))?.lifeTaps === 2);
  assert.deepEqual(errors, []);
});

test("offline while playing, and when the page opens", async () => {
  const me = await someone(), { open, errors } = await device(web, { who: me, storage: theirs(me, saved({ warps: 5, life: 100 })) });
  const page = await open();
  await signedIn(page, me);
  await until("a first save", me.record);
  web.down = true;
  try {
    await tap(page);
    await comeBack(page);
    await says(page, "Couldn’t reach your account save");
    await until("saved in the browser", async () => (await stored(page)).lifeTaps === 1);
    await page.reload();
    await says(page, "progress is kept in this browser only");
    await tap(page);
    await until("saved in the browser", async () => (await stored(page)).lifeTaps === 2);
  } finally { web.down = false; }
  // It tries again by itself, every half minute.
  await until("connected again", async () => (await message(page)).includes(me.email), 45_000);
  await until("the account catches up", async () => (await me.record()).state.lifeTaps === 2);
  assert.deepEqual(errors, []);
});

test("two tabs, one account: neither overwrites the other", async () => {
  const me = await someone(), { open, errors } = await device(web, { who: me, storage: theirs(me, saved({ warps: 5, life: 100 })) });
  const a = await open();
  await signedIn(a, me);
  await tap(a);
  await a.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const b = await open();
  await signedIn(b, me);
  await says(a, "open in another tab");
  for (let i = 0; i < 4; i++) await tap(b);
  await comeBack(b);
  await until("the account has both tabs' play", async () => (await me.record()).state.lifeTaps === 5);
  await b.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await tap(a);
  await comeBack(a);
  await until("and what follows in the first", async () => (await me.record()).state.lifeTaps === 6);
  await says(b, "open in another tab");
  assert.deepEqual(errors, []);
});

test("two devices: a page left open picks up what was played elsewhere", async () => {
  const me = await someone();
  const one = await device(web, { who: me, storage: theirs(me, saved({ warps: 5, life: 100, ago: 60_000 })) });
  const page = await one.open();
  await signedIn(page, me);
  await until("a first save", me.record);
  await me.put(saved({ warps: 6, life: 5000 }));
  await comeBack(page);
  await until("the other device's save arrives", async () => (await warps(page)) === 6);
  await comeBack(page);
  await wait(500);
  assert.equal((await me.record()).state.warps, 6);
  // Playing here again takes over.
  await tap(page);
  await until("played here", async () => (await me.record()).state.lifeTaps === 1);
  assert.equal((await me.record()).state.warps, 6);
});

test("a different person on the same browser neither gets nor replaces the first one's save", async () => {
  const [first, second] = [await someone(), await someone()];
  const { open, errors } = await device(web);
  const page = await open();
  await page.evaluate((s) => localStorage.setItem("crater-v2", JSON.stringify(s)), saved({ warps: 7, life: 7000 }));
  await page.reload();
  await signIn(page, first);
  await signedIn(page, first);
  await until("the first save", async () => (await first.record())?.state.warps === 7);
  await signOut(page);
  await tap(page); // still the first person's, not in the account yet
  await until("saved in the browser", async () => (await stored(page)).lifeTaps === 1);

  await signIn(page, second);
  await signedIn(page, second);
  await until("the second starts anew", async () => (await second.record())?.state.warps === 0);
  assert.equal(await warps(page), 0);
  assert.equal((await stored(page, `crater-v2:${first.id}`)).warps, 7);
  for (let i = 0; i < 3; i++) await tap(page);
  await signOut(page);

  await signIn(page, first);
  await signedIn(page, first);
  assert.equal(await warps(page), 7);
  await until("the first gets everything back", async () => (await first.record()).state.lifeTaps === 1);
  assert.equal((await first.record()).state.warps, 7);
  assert.equal((await second.record()).state.lifeTaps, 3);
  assert.deepEqual(errors, []);
});

test("someone else signing in from another page of the site can't mix up two accounts", async () => {
  for (const hasSave of [true, false]) {
    const [first, second] = [await someone(), await someone()];
    await second.put(saved({ warps: 2, life: 20 }));
    if (hasSave) await first.put(saved({ warps: 8, life: 800, ago: 3_600_000 }));
    const { context, open } = await device(web, { who: first, storage: theirs(first, saved({ warps: 8, life: 801 })) });
    const page = await open();
    await signedIn(page, first);
    await until("the first save", async () => (await first.record())?.state.warps === 8);
    await context.addCookies(second.cookies);
    await tap(page);
    await comeBack(page);
    await signedIn(page, second);
    assert.equal(await warps(page), 2);
    assert.equal((await second.record()).state.warps, 2);
    assert.equal((await first.record()).state.warps, 8);
    assert.equal((await stored(page, `crater-v2:${first.id}`)).lifeTaps, 1);
  }
});

test("erasing the save while signed out can't erase an account's", async () => {
  const me = await someone(), { open } = await device(web, { who: me, storage: theirs(me, saved({ warps: 5, life: 100 })) });
  const page = await open();
  await signedIn(page, me);
  await until("a first save", me.record);
  await signOut(page);
  await page.locator('[data-act="reset"]').click();
  await page.locator('[data-act="reset"]').click();
  await until("erased here", async () => (await warps(page)) === 0);
  await signIn(page, me);
  await signedIn(page, me);
  assert.equal(await warps(page), 5);
  assert.equal((await me.record()).state.warps, 5);
});

test("without an accounts server the game still plays and saves", async () => {
  const alone = await site(files, "/crater/");
  try {
    const { open, errors } = await device(alone), page = await open();
    await says(page, "progress is kept in this browser only");
    await tap(page);
    await until("saved", async () => (await stored(page)).lifeTaps === 1);
    assert.deepEqual(errors, []);
  } finally { alone.close(); }
});

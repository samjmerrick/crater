// The default build, and the claude.ai artifact, in a real browser.
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, closeBrowser, closePages, device, root, saved, says, site, stored, tap, until, wait } from "./helper.js";

let files, web;
before(async () => { files = build(false); web = await site(files, "/~someone/my games (old)/cratère/"); });
afterEach(closePages);
after(async () => { await closeBrowser(); web.close(); rmSync(files, { recursive: true, force: true }); });

test("plays and saves from any folder, and asks the server for nothing but itself", async () => {
  const { open, asked, errors } = await device(web);
  const page = await open();
  await tap(page);
  await until("the tap is saved", async () => (await stored(page))?.lifeTaps === 1, 8000);
  await says(page, "Progress is kept in this browser.");
  await page.getByRole("tab", { name: "Log" }).click();
  await page.locator("#saveTxt").waitFor({ state: "visible" });
  assert.doesNotMatch(await page.locator("body").innerText(), /sign in|sign out|account|syncs/i);
  // Coming back to the page looks for a sign-in only in the other build.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await wait(500);
  await page.reload();
  assert.equal((await stored(page)).lifeTaps, 1);
  const own = asked.filter((u) => !/^https:\/\/fonts\.googleapis\.com\//.test(u));
  assert.deepEqual([...new Set(own)], [new URL(web.url).href]);
  assert.deepEqual([...new Set(web.seen.map((r) => r.path))].filter((p) => p !== "/favicon.ico"), [new URL(web.url).pathname]);
  assert.deepEqual(errors, []);
});

test("saves under every earlier key still load", async () => {
  for (const [key, state, check] of [
    ["crater-v2", saved({ warps: 7, life: 1e6 }), (s) => s.warps === 7 && s.life >= 1e6],
    ["belt-prospector-v2", saved({ warps: 8, life: 1e6 }), (s) => s.warps === 8],
    ["belt-prospector-v1", { life: 1e12, warps: 3, savedAt: 1, last: Date.now() }, (s) => s.v === 2 && s.dmTotal === 100 && s.warps === 3],
  ]) {
    const { open, errors } = await device(web, { storage: { [key]: state } });
    const page = await open();
    const now = await until(`${key} loads`, () => stored(page));
    assert.ok(check(now), `${key}: ${JSON.stringify(now)}`);
    assert.deepEqual(errors, []);
  }
});

test("two tabs: the one in use keeps the save, and the other carries on from it", async () => {
  const { open, errors } = await device(web);
  const a = await open();
  await tap(a);
  await a.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const b = await open();
  await says(a, "open in another tab");
  for (let i = 0; i < 5; i++) await tap(b);
  await wait(6000); // longer than the time between saves
  assert.equal((await stored(b)).lifeTaps, 6);
  await b.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await tap(a);
  await says(b, "open in another tab");
  await a.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  assert.equal((await stored(a)).lifeTaps, 7);
  await says(a, "Progress is kept in this browser.");
  assert.deepEqual(errors, []);
});

// The artifact viewer's own database, imitated: `doc` is what the account holds.
async function artifact(t, doc, storage) {
  const dir = mkdtempSync(join(tmpdir(), "crater-dev-artifact-"));
  execFileSync(process.execPath, [join(root, "scripts/artifact.mjs")]);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><script>
    window.doc = ${JSON.stringify(doc)}; const later = (f) => new Promise((r) => setTimeout(() => r(f()), 600));
    window.claude = { use: async (what) => what === 'user' ? { id: async () => 'someone' } : { doc: () => ({
      get: () => later(() => ({ exists: !!window.doc, data: () => window.doc })), set: async (d) => { window.doc = d; } }) } };
  </script></head><body>${readFileSync(join(root, "artifact/crater.html"), "utf8")}</body></html>`);
  const at = await site(dir, "/");
  t.after(() => { at.close(); rmSync(dir, { recursive: true, force: true }); });
  const d = await device(at, { storage });
  const page = await d.open();
  await says(page, "your Claude account");
  return { ...d, at, page, doc: () => page.evaluate(() => window.doc) };
}

test("the artifact saves to the Claude account, and asks for no other", async (t) => {
  const a = await artifact(t, null, { "crater-v2": saved({ warps: 4, life: 5000 }) });
  const doc = await until("the save reaches the account", a.doc);
  assert.equal(doc.v, 2);
  assert.equal(doc.state.warps, 4);
  assert.ok(!a.at.seen.some((r) => /^\/(api|auth|vendor)/.test(r.path)));
  assert.deepEqual(a.errors, []);
});

test("the artifact loads a newer account save, however slowly it arrives", async (t) => {
  const state = saved({ warps: 9, life: 9000, ago: 60_000 });
  const a = await artifact(t, { v: 2, savedAt: state.savedAt, state }, { "crater-v2": saved({ warps: 4, life: 50, ago: 3_600_000 }) });
  assert.equal((await stored(a.page)).warps, 9);
  assert.equal((await a.doc()).state.warps, 9);
});

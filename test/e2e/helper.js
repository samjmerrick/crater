// A browser, a web server for a build in any folder, and an accounts server behind it.
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { homedir, tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { stub } from "./stub.js";

export const root = join(import.meta.dirname, "../..");
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, check, ms = 10_000) {
  for (const end = Date.now() + ms; ;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await wait(50);
  }
}

/** Build into a folder of its own, so that tests can hold both builds. */
export function build(cloud) {
  execFileSync(process.execPath, ["scripts/build.mjs"], { cwd: root, env: { ...process.env, CLOUD_SAVES: cloud ? "1" : "" } });
  const out = mkdtempSync(join(tmpdir(), "crater-dev-build-"));
  cpSync(join(root, "dist"), out, { recursive: true });
  return out;
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript" };
/** Serves `files` under `folder`, and /api and /auth from the accounts server's port. `down` and `delay` disturb those two. */
export async function site(files, folder, accounts) {
  const seen = [];
  const web = { seen, down: false, delay: 0 };
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://x");
    seen.push({ method: req.method, path: pathname, headers: req.headers });
    if (/^\/(api|auth)\//.test(pathname) && accounts) {
      if (web.delay) await wait(web.delay);
      if (web.down) return req.socket.destroy();
      const to = request({ port: accounts.port, host: "127.0.0.1", path: req.url, method: req.method, headers: req.headers }, (from) => {
        res.writeHead(from.statusCode, from.headers);
        from.pipe(res);
      });
      to.on("error", () => res.destroy());
      return req.pipe(to);
    }
    const path = decodeURIComponent(pathname);
    const file = path.startsWith(folder) && join(files, normalize(`/${path.slice(folder.length) || "index.html"}`));
    if (!file || !existsSync(file)) return res.writeHead(404).end("not found");
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(accounts?.sitePort ?? 0, "127.0.0.1", r));
  const origin = `http://localhost:${server.address().port}`;
  return Object.assign(web, { origin, url: origin + encodeURI(folder), close: () => { server.closeAllConnections(); server.close(); } });
}

export const PASSWORD = "an invented password";
const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

/** A real PocketBase with this repository's migration and the sign-in in SESSION_DIR. */
async function pocketbase(session) {
  const { getPocketBase } = await import(pathToFileURL(join(session, "pocketbase.mjs")));
  const program = process.env.PB_BIN ?? await getPocketBase(join(tmpdir(), "crater-dev-pocketbase"));
  const dir = mkdtempSync(join(tmpdir(), "crater-dev-pb-"));
  cpSync(session, join(dir, "hooks/session"), { recursive: true, filter: (f) => !f.startsWith(join(session, "test")) });
  writeFileSync(join(dir, "hooks/main.pb.js"), "require(`${__hooks}/session/hook.js`);\n");
  // The tests sign in more often than the sign-in limits allow. PocketBase's own rate limits stay on.
  writeFileSync(join(dir, "hooks/session.config.js"), "module.exports = { appName: 'Games', cookieName: 'games_session', limits: { perAccount: 1000, perAddress: 1000, windowSeconds: 900 } };\n");
  const [port, sitePort] = [await freePort(), await freePort()];
  const flags = [`--dir=${dir}/data`, `--hooksDir=${dir}/hooks`, `--migrationsDir=${root}/pocketbase/migrations`, "--hooksWatch=false", "--automigrate=false", "--dev=false"];
  const env = { ...process.env, PUBLIC_URL: `http://localhost:${sitePort}` };
  const child = spawn(program, ["serve", `--http=127.0.0.1:${port}`, ...flags], { env });
  let log = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => { log += d; });
  const people = (...args) => execFileSync(program, ["people", ...args, ...flags], { env, encoding: "utf8" });
  await until("PocketBase starts", async () => {
    if (child.exitCode !== null) throw new Error(log);
    return (await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => null))?.ok;
  });
  return {
    port, sitePort,
    async add(email) {
      const token = /set-password\?token=([A-Za-z0-9]+)/.exec(people("add", email))[1];
      const res = await fetch(`http://127.0.0.1:${port}/auth/set-password`, {
        method: "POST", redirect: "manual", headers: { origin: env.PUBLIC_URL }, body: new URLSearchParams({ token, "new-password": PASSWORD }),
      });
      if (res.status !== 303) throw new Error(await res.text());
    },
    endSignIns: (email) => people("sign-out", email),
    async close() { child.kill(); await new Promise((r) => child.on("exit", r)); rmSync(dir, { recursive: true, force: true }); },
  };
}

/** The accounts server: the real one when SESSION_DIR is the sign-in's folder, or else a stand-in with the same answers. */
export const accountsServer = () => (process.env.SESSION_DIR ? pocketbase(process.env.SESSION_DIR) : stub(PASSWORD));

/** Someone's account, used directly rather than through the game. */
export async function person(accounts, web, email) {
  await accounts.add(email);
  const at = `http://127.0.0.1:${accounts.port}`;
  const signIn = await fetch(`${at}/auth/sign-in`, { method: "POST", redirect: "manual", headers: { origin: web.origin }, body: new URLSearchParams({ email, password: PASSWORD, next: "/" }) });
  const cookie = signIn.headers.getSetCookie()[0].split(";")[0];
  const go = async (path, method = "GET", json) => {
    const res = await fetch(at + path, { method, headers: { cookie, origin: web.origin, "content-type": "application/json" }, body: json && JSON.stringify(json) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.json();
  };
  const { id } = await go("/auth/me");
  const records = "/api/collections/crater_saves/records";
  const record = async () => (await go(records)).items[0] ?? null;
  return {
    email, id, record,
    cookies: [{ name: cookie.split("=")[0], value: cookie.split("=")[1], url: web.origin, httpOnly: true, sameSite: "Lax" }],
    /** Save a state as another device would. */
    async put(state) {
      const old = await record(), body = { savedAt: state.savedAt, version: 2, state };
      return old ? go(`${records}/${old.id}`, "PATCH", body) : go(records, "POST", { user: id, ...body });
    },
  };
}

/** An invented save. `life` is how far along it is; `warps` marks whose it is, since playing doesn't change it. */
export const saved = ({ life = 0, warps = 0, ago = 0, ...rest } = {}) => ({ v: 2, life, warps, cr: 5, unlocked: { c: 1 }, last: Date.now() - 1000, savedAt: Date.now() - ago, ...rest });

let shared;
const contexts = new Set();
/** Open pages keep drawing the game, so close them after every test. */
export const closePages = async () => { for (const c of contexts) await c.close(); contexts.clear(); };
export async function browser() {
  if (shared) return shared;
  const cache = join(homedir(), ".cache/ms-playwright");
  const executablePath = process.env.CHROME_BIN
    ?? join(cache, readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell")).sort().at(-1), "chrome-headless-shell-linux64/chrome-headless-shell");
  shared = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  return shared;
}
export const closeBrowser = async () => { await shared?.close(); shared = null; };

/** A browser of its own, perhaps with saves in it and someone signed in. */
export async function device(web, { storage = {}, who } = {}) {
  const context = await (await browser()).newContext({
    viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [{ origin: web.origin, localStorage: Object.entries(storage).map(([name, value]) => ({ name, value: typeof value === "string" ? value : JSON.stringify(value) })) }] },
  });
  contexts.add(context);
  if (who) await context.addCookies(who.cookies);
  const asked = [], errors = [];
  context.on("request", (r) => asked.push(r.url()));
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  async function open(url = web.url) {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    return page;
  }
  return { context, asked, errors, open };
}

export const stored = (page, key = "crater-v2") => page.evaluate((k) => { const t = localStorage.getItem(k); try { return JSON.parse(t); } catch { return t; } }, key);
export const message = (page) => page.locator("#saveTxt").textContent();
export const says = (page, text) => until(`the save line says “${text}”`, async () => (await message(page)).includes(text));
/** What the browser does when someone comes back to a tab. Headless pages always count as visible, so it is imitated. */
export const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
export const tap = (page) => page.locator("#field").click({ position: { x: 150, y: 150 } });

// What the build commands write.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const files = () => readdirSync(new URL("dist/", root), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort();
const run = (script, CLOUD_SAVES = "") => execFileSync(process.execPath, [`scripts/${script}.mjs`], { cwd: root, env: { ...process.env, CLOUD_SAVES }, stdio: "pipe" });

test("the default build is the page alone, unchanged", () => {
  run("build");
  assert.deepEqual(files(), ["index.html"]);
  assert.equal(read("dist/index.html"), read("public/index.html"));
});

test("CLOUD_SAVES=1 changes one line and adds the modules with their licences", () => {
  run("build", "1");
  assert.deepEqual(files(), ["LICENSE", "browser.js", "index.html", "pocketbase.LICENSE.md", "pocketbase.es.mjs"]);
  assert.equal(read("dist/index.html").replace("const CLOUD_SAVES=true;", "const CLOUD_SAVES=false;"), read("public/index.html"));
});

test("an unclear setting stops the build", () => {
  assert.throws(() => run("build", "on please"));
  run("build");
});

test("the artifact is the part between the markers, with cloud saves off", () => {
  run("artifact");
  const artifact = read("artifact/crater.html");
  assert.ok(read("public/index.html").includes(`<!-- game:start -->\n${artifact}<!-- game:end -->`));
  assert.ok(artifact.includes("const CLOUD_SAVES=false;"));
});

// Checks that need no browser: the page parses, keeps the artifact markers, and the PocketBase pieces line up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

test("the page's script parses", () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  // Dynamic import() is valid in a classic script; vm parses without running.
  assert.doesNotThrow(() => new vm.Script(scripts[0], { importModuleDynamically: () => {} }));
});

test("artifact markers wrap the whole game", () => {
  const m = html.match(/<!-- game:start -->\n([\s\S]*)\n<!-- game:end -->/);
  assert.ok(m, "markers present");
  assert.match(m[1], /^<title>Crater<\/title>/);
  assert.match(m[1], /<\/script>$/);
});

test("uses relative URLs for its own files", () => {
  const imports = [...html.matchAll(/import\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(imports.length);
  for (const path of imports) {
    assert.match(path, /^\.\//);
    assert.ok(existsSync(new URL(`../public/${path}`, import.meta.url)), path);
  }
  assert.ok(!/(src|href)="\/(?!\/)/.test(html), "no root-relative src/href: the game may be in any folder");
});

test("cloud saves are off in the page as it stands", () => {
  assert.equal(html.split("const CLOUD_SAVES=false;").length, 2);
});

test("the collection name matches the migration", () => {
  const mig = readFileSync(new URL("../pocketbase/migrations/1_crater_saves.js", import.meta.url), "utf8");
  assert.ok(mig.includes("name: 'crater_saves'"));
  assert.ok(html.includes("collection('crater_saves')"));
  for (const field of ["savedAt", "version", "state"]) assert.ok(mig.includes(`name: '${field}'`), field);
});

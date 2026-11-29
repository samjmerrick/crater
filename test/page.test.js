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

test("uses relative URLs for its own files and same-origin PocketBase", () => {
  assert.ok(html.includes("import('./vendor/pocketbase.es.mjs')"));
  assert.ok(existsSync(new URL("../public/vendor/pocketbase.es.mjs", import.meta.url)));
  assert.ok(!/(src|href)="\/(?!\/)/.test(html), "no root-relative src/href: the app lives under /crater/");
});

test("the collection name matches the migration", () => {
  const mig = readFileSync(new URL("../pocketbase/migrations/1_crater_saves.js", import.meta.url), "utf8");
  assert.ok(mig.includes("name: 'crater_saves'"));
  assert.ok(html.includes("collection('crater_saves')"));
  for (const field of ["savedAt", "version", "state"]) assert.ok(mig.includes(`name: '${field}'`), field);
});

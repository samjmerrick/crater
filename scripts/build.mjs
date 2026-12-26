// Writes dist/, the files to host. There is no compile step: by default it is public/ without the vendored modules, which
// only cloud saves use. CLOUD_SAVES=1 keeps them and turns cloud saves on in the page.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const setting = (process.env.CLOUD_SAVES ?? "").trim().toLowerCase();
if (!["", "0", "1", "false", "true"].includes(setting)) throw new Error(`CLOUD_SAVES must be 1 or 0, not "${process.env.CLOUD_SAVES}"`);
const cloud = setting === "1" || setting === "true";

const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);
rmSync(dist, { recursive: true, force: true });
cpSync(new URL("public/", root), dist, { recursive: true });
if (cloud) {
  const page = new URL("index.html", dist);
  const off = readFileSync(page, "utf8");
  const on = off.replace("const CLOUD_SAVES=false;", "const CLOUD_SAVES=true;");
  if (on === off) throw new Error("the CLOUD_SAVES line is missing from public/index.html");
  writeFileSync(page, on);
} else rmSync(new URL("vendor/", dist), { recursive: true });
console.log(`built dist/ ${cloud ? "with" : "without"} cloud saves`);

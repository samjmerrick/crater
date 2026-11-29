// Builds the claude.ai artifact copy: the page between the game markers, without the document head (the artifact
// viewer wraps the page in its own skeleton). Output: artifact/crater.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const m = html.match(/<!-- game:start -->\n([\s\S]*)\n<!-- game:end -->/);
if (!m) throw new Error("game markers not found in public/index.html");
mkdirSync(new URL("../artifact/", import.meta.url), { recursive: true });
writeFileSync(new URL("../artifact/crater.html", import.meta.url), m[1] + "\n");
console.log("wrote artifact/crater.html");

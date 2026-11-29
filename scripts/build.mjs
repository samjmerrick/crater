// Production build: copies public/ to dist/ unchanged. The game has no compile step; this exists so the apps
// platform can build Crater the same way as its other apps (`npm run build`, serve dist/).
import { cpSync, rmSync } from "node:fs";
const root = new URL("../", import.meta.url);
rmSync(new URL("dist/", root), { recursive: true, force: true });
cpSync(new URL("public/", root), new URL("dist/", root), { recursive: true });
console.log("built dist/");

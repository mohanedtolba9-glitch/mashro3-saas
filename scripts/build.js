import { mkdir, cp, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "style.css", "_routes.json", "admin-app-update.json"]) await cp(`src/${file}`, `public/${file}`);
await cp("assets/khofash-admin-icon.png", "public/khofash-admin-icon.png");
await cp("src/baynzo-mark.svg", "public/baynzo-mark.svg");
await sharp("src/baynzo-mark.svg").resize(512, 512).png().toFile("public/baynzo-mark.png");
await cp("public/baynzo-mark.png", "public/favicon.png");
await cp("public/baynzo-mark.png", "public/apple-touch-icon.png");
await cp("src/manifest.webmanifest", "public/manifest.webmanifest");
const release = {
  version: (process.env.GITHUB_SHA || "local-" + Date.now()).slice(0, 12),
  build: process.env.GITHUB_RUN_NUMBER || "local",
  publishedAt: new Date().toISOString()
};
await writeFile("public/release.json", JSON.stringify(release, null, 2));
console.log("Static assets and release manifest built with BAYNZO brand icons; legacy KHOFASH icon retained for compatibility.");

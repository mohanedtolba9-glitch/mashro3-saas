import { mkdir, cp, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "style.css", "_routes.json"]) await cp(`src/${file}`, `public/${file}`);
const officialIcon = await sharp("assets/khofash-admin-icon.svg").resize(512,512).png().toBuffer();
await writeFile("public/khofash-admin-icon.png", officialIcon);
await writeFile("public/favicon.png", await sharp(officialIcon).resize(128,128).png().toBuffer());
await cp("src/manifest.webmanifest", "public/manifest.webmanifest");
const release = {
  version: (process.env.GITHUB_SHA || "local-" + Date.now()).slice(0, 12),
  build: process.env.GITHUB_RUN_NUMBER || "local",
  publishedAt: new Date().toISOString()
};
await writeFile("public/release.json", JSON.stringify(release, null, 2));
console.log("Static assets and release manifest built with the official KHOFASH icon; Pages Functions are in /functions.");

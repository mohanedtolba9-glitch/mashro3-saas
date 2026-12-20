import { mkdir, cp, rm, writeFile } from "node:fs/promises";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "style.css", "_routes.json"]) await cp(`src/${file}`, `public/${file}`);
const release = {
  version: (process.env.GITHUB_SHA || "local-" + Date.now()).slice(0, 12),
  build: process.env.GITHUB_RUN_NUMBER || "local",
  publishedAt: new Date().toISOString()
};
await writeFile("public/release.json", JSON.stringify(release, null, 2) + "\\n");
console.log("Static assets and release manifest built; Pages Functions are in /functions.");

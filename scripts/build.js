import { mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "style.css", "_routes.json", "_headers", "admin-app-update.json"]) await cp(`src/${file}`, `public/${file}`);
await cp("assets/khofash-admin-icon.png", "public/khofash-admin-icon.png");
await cp("src/baynzo-mark.svg", "public/baynzo-mark.svg");
await writeFile("public/baynzo-mark.png", Buffer.from((await readFile("src/baynzo-mark.png.b64", "utf8")).trim(), "base64"));
await cp("public/baynzo-mark.png", "public/favicon.png");
await cp("public/baynzo-mark.png", "public/apple-touch-icon.png");
await cp("src/manifest.webmanifest", "public/manifest.webmanifest");
await cp("src/seasonal-themes.json", "public/seasonal-themes.json");
const seasonalCatalog = JSON.parse(await readFile("src/seasonal-themes.json", "utf8"));
await writeFile("functions/api/_seasonal-catalog.js", "export const seasonalThemeCatalog = " + JSON.stringify(seasonalCatalog, null, 2) + ";\\n");
const release = {
  version: (process.env.GITHUB_SHA || "local-" + Date.now()).slice(0, 12),
  build: process.env.GITHUB_RUN_NUMBER || "local",
  publishedAt: new Date().toISOString()
};
await writeFile("public/release.json", JSON.stringify(release, null, 2));
console.log("Static assets and release manifest built with BAYNZO brand icons; legacy KHOFASH icon retained for compatibility.");

import { mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "pricing-page.js", "share.js", "ui-translate.js", "owner-recovery.js", "style.css", "_routes.json", "_headers", "admin-app-update.json"]) await cp(`src/${file}`, `public/${file}`);
await cp("assets/khofash-admin-icon.png", "public/khofash-admin-icon.png");
await cp("src/baynzo-mark.svg", "public/baynzo-mark.svg");
await writeFile("public/baynzo-mark.png", Buffer.from((await readFile("src/baynzo-mark.png.b64", "utf8")).trim(), "base64"));
await cp("public/baynzo-mark.png", "public/favicon.png");
await cp("public/baynzo-mark.png", "public/apple-touch-icon.png");
await cp("src/manifest.webmanifest", "public/manifest.webmanifest");
await mkdir("public/fonts", { recursive: true });
for (const weight of [400, 700]) await cp(`src/fonts/noto-sans-arabic-${weight}.woff2`, `public/fonts/noto-sans-arabic-${weight}.woff2`);
await cp("src/fonts/Noto-Sans-Arabic-OFL.txt", "public/fonts/OFL.txt");
await cp("src/seasonal-themes.json", "public/seasonal-themes.json");
const seasonalCatalog = JSON.parse(await readFile("src/seasonal-themes.json", "utf8"));
await cp("src/seasonal-artwork", "public/seasonal-artwork", { recursive: true });
const paletteCss = seasonalCatalog.themes.map(theme => {
  const { B, S, G, A, D } = theme.colors;
  return `#publicSite[data-site-theme="${theme.id}"]{--bg:${B};--panel:${S};--line:#8F887C;--gold:${A};--muted:#C9C1B3;--text:#F8F5EF;--site-accent:${A};--site-surface:${S};--site-glow:${G};--site-decoration:${D};--site-border:#8F887C;background:radial-gradient(ellipse at var(--site-glow-position,80% 15%),${G} 0%,${B} 65%);color:#F8F5EF}`;
}).join("\n");
await writeFile("public/seasonal-theme-palette.css", paletteCss + "\n");
await writeFile("functions/api/_seasonal-catalog.js", "export const seasonalThemeCatalog = " + JSON.stringify(seasonalCatalog, null, 2) + ";\n");
const release = {
  version: (process.env.GITHUB_SHA || "local-" + Date.now()).slice(0, 12),
  build: process.env.GITHUB_RUN_NUMBER || "local",
  publishedAt: new Date().toISOString()
};
await writeFile("public/release.json", JSON.stringify(release, null, 2));
console.log("Static assets and release manifest built with BAYNZO brand icons; legacy KHOFASH icon retained for compatibility.");

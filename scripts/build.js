import { mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
import { seasonalAccentCss } from "../src/seasonal-palette.js";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "pricing-page.js", "share.js", "ui-translate.js", "ui-strings.js", "owner-recovery.js", "seasonal-palette.js", "style.css", "_routes.json", "_headers", "admin-app-update.json"]) await cp(`src/${file}`, `public/${file}`);
await cp("assets/khofash-admin-icon.png", "public/khofash-admin-icon.png");
await cp("assets/khofash-city-bg.webp", "public/khofash-city-bg.webp");
await mkdir("public/demo", { recursive: true });
await cp("assets/demo-tshirt.png", "public/demo/tshirt.png");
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
// The brand palette is the default and seasonal themes only add an opt-in accent.
await writeFile("public/seasonal-theme-palette.css", seasonalAccentCss(seasonalCatalog));
await writeFile("functions/api/_seasonal-catalog.js", "export const seasonalThemeCatalog = " + JSON.stringify(seasonalCatalog, null, 2) + ";\n");
const release = {
  version: (process.env.GITHUB_SHA || "local-" + Date.now()).slice(0, 12),
  build: process.env.GITHUB_RUN_NUMBER || "local",
  publishedAt: new Date().toISOString()
};
await writeFile("public/release.json", JSON.stringify(release, null, 2));
console.log("Static assets and release manifest built with BAYNZO brand icons; legacy KHOFASH icon retained for compatibility.");

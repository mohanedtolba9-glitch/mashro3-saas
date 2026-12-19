import { mkdir, cp, rm } from "node:fs/promises";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });
for (const file of ["index.html", "app.js", "style.css", "_routes.json"]) await cp(`src/${file}`, `public/${file}`);
console.log("Static assets built; Pages Functions are in /functions.");

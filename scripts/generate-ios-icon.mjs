import { readFile, mkdir } from "node:fs/promises";
import sharp from "sharp";
const svg=await readFile("assets/khofash-admin-icon.svg");
await mkdir("assets",{recursive:true});
await sharp(svg,{density:300}).resize(1024,1024).png().toFile("assets/icon.png");
console.log("Generated KHOFASH ADMIN app icon (1024x1024).");

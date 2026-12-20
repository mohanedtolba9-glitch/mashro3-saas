import { readFile, mkdir } from "node:fs/promises";
import sharp from "sharp";
const png=await readFile("assets/khofash-admin-icon.png");
await mkdir("assets",{recursive:true});
await sharp(png).resize(1024,1024).png().toFile("assets/icon.png");
console.log("Generated KHOFASH ADMIN app icon (1024x1024).");

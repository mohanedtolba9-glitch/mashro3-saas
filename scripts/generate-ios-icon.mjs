import { mkdir } from "node:fs/promises";
import sharp from "sharp";
await mkdir("assets",{recursive:true});
await sharp("assets/khofash-admin-icon.svg").resize(1024,1024).png().toFile("assets/icon.png");
console.log("Generated KHOFASH ADMIN app icon (1024x1024) from the exact original crowned-bat artwork.");

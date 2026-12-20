import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";
const originalArtwork = await readFile("assets/khofash-admin-icon.png");
if (originalArtwork.length < 1000 || originalArtwork[0] !== 0x89 || originalArtwork[1] !== 0x50 || originalArtwork[2] !== 0x4e || originalArtwork[3] !== 0x47) {
  throw new Error("The official KHOFASH crowned-bat PNG source is missing or invalid.");
}
await mkdir("assets", { recursive: true });
await sharp(originalArtwork).resize(1024, 1024, { fit: "cover" }).png().toFile("assets/icon.png");
console.log("Generated KHOFASH ADMIN app icon (1024x1024) from the original crowned-bat artwork.");

import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";
const encoded = (await readFile("assets/khofash-icon-source.b64", "utf8")).trim();
const originalArtwork = Buffer.from(encoded, "base64");
if (originalArtwork.length < 5000 || originalArtwork[0] !== 0xff || originalArtwork[1] !== 0xd8) {
  throw new Error("The official KHOFASH icon source is missing or invalid.");
}
await mkdir("assets", { recursive: true });
await sharp(originalArtwork).resize(1024, 1024, { fit: "cover" }).png().toFile("assets/icon.png");
console.log("Generated verified KHOFASH ADMIN app icon (1024x1024) directly from the original crowned-bat artwork.");

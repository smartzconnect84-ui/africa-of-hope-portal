// Build the built-in public prospectus PDF: public/prospectus-2027-2028.pdf
//
//   node scripts/build-prospectus.mjs
//
// The public pages use this file until an admin publishes the brochure from
// the admin panel (Website CMS → Prospectus / brochure). Both this script and
// the admin panel use the same layout in src/aoh/lib/brochurePdf.ts and the
// same default content in src/aoh/data/brochureContent.ts.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_BROCHURE } from "../src/aoh/data/brochureContent.ts";
import { renderBrochurePdf } from "../src/aoh/lib/brochurePdf.ts";
import { CATALOG_2026 } from "../src/aoh/data/programCatalog2026.ts";

const root = process.cwd();
const outFile = path.join(root, "public", "prospectus-2027-2028.pdf");
const logoFile = path.join(root, "public", "logo", "aoh-logo.png");
const photoFile = path.join(root, "public", "about", "hero-community.webp");

const tmpDir = await mkdtemp(path.join(os.tmpdir(), "aoh-prospectus-"));
const images = { logo: null, photo: null };
try {
  // jsPDF embeds PNG/JPEG. Convert the webp photo (centre-cropped to the cover
  // frame) and normalise the logo first.
  const python = `
from PIL import Image
logo = Image.open(${JSON.stringify(logoFile)}).convert("RGBA")
logo.save(${JSON.stringify(path.join(tmpDir, "logo.png"))})
photo = Image.open(${JSON.stringify(photoFile)}).convert("RGB")
w, h = photo.size
target = 178 / 82
if w / h < target:
    nh = int(w / target)
    photo = photo.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
else:
    nw = int(h * target)
    photo = photo.crop(((w - nw) // 2, 0, (w + nw) // 2, h))
photo.save(${JSON.stringify(path.join(tmpDir, "cover.jpg"))}, quality=88)
`;
  execFileSync("python3", ["-c", python], { stdio: "inherit" });
  images.logo = `data:image/png;base64,${(await readFile(path.join(tmpDir, "logo.png"))).toString("base64")}`;
  images.photo = `data:image/jpeg;base64,${(await readFile(path.join(tmpDir, "cover.jpg"))).toString("base64")}`;
} catch (error) {
  console.warn("[prospectus] Image conversion skipped:", error.message);
}

const { bytes, pages } = renderBrochurePdf(DEFAULT_BROCHURE, images, CATALOG_2026);
await writeFile(outFile, Buffer.from(bytes));
await rm(tmpDir, { recursive: true, force: true });
console.log(`[prospectus] ${path.relative(root, outFile)} (${(bytes.byteLength / 1024).toFixed(0)} kB, ${pages} pages)`);

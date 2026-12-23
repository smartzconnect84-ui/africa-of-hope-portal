// Browser helpers that turn the brochure's logo and cover photo URLs into
// data URLs the PDF builder can embed. Photos are centre-cropped to the cover
// frame so they are never stretched.

import type { BrochureContent } from "@/aoh/data/brochureContent";
import type { BrochureImages } from "./brochurePdf";

const COVER_ASPECT = 178 / 82;

async function fetchDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function loadImage(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = dataUrl;
  });
}

async function prepare(
  raw: string | null,
  options: { mime: "image/png" | "image/jpeg"; quality?: number; cropAspect?: number; maxWidth: number },
): Promise<string | null> {
  if (!raw) return null;
  const image = await loadImage(raw);
  if (!image || !image.naturalWidth || !image.naturalHeight) return null;
  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  if (options.cropAspect) {
    if (sw / sh < options.cropAspect) {
      sh = Math.round(sw / options.cropAspect);
      sy = Math.round((image.naturalHeight - sh) / 2);
    } else {
      sw = Math.round(sh * options.cropAspect);
      sx = Math.round((image.naturalWidth - sw) / 2);
    }
  }
  const scale = Math.min(1, options.maxWidth / sw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  if (options.mime === "image/jpeg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL(options.mime, options.quality);
  } catch {
    return null;
  }
}

/** Loads the logo and cover photo from URLs. Missing or blocked images are skipped. */
export async function prepareBrochureImages(content: BrochureContent): Promise<BrochureImages> {
  const [logoRaw, photoRaw] = await Promise.all([
    fetchDataUrl(content.cover.logoUrl),
    fetchDataUrl(content.cover.imageUrl),
  ]);
  const [logo, photo] = await Promise.all([
    prepare(logoRaw, { mime: "image/png", maxWidth: 1000 }),
    prepare(photoRaw, { mime: "image/jpeg", quality: 0.88, cropAspect: COVER_ASPECT, maxWidth: 1400 }),
  ]);
  return { logo, photo };
}

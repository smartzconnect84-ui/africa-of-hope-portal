/** Browser helpers that turn profile image URLs into embedded PNG/JPEG data for
 * PDF, DOCX and print output. All work happens locally; no paid service is used. */

export interface LoadedProfileImage {
  dataUrl: string;
  width: number;
  height: number;
  mime: "image/png" | "image/jpeg";
  bytes: Uint8Array;
}

const cache = new Map<string, Promise<LoadedProfileImage | null>>();

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be loaded."));
    img.src = url;
  });
}

export function loadProfileImage(url: string): Promise<LoadedProfileImage | null> {
  const src = (url || "").trim();
  if (!src) return Promise.resolve(null);
  const existing = cache.get(src);
  if (existing) return existing;
  const task = (async () => {
    try {
      let blob: Blob;
      if (src.startsWith("data:")) {
        blob = await (await fetch(src)).blob();
      } else {
        const response = await fetch(src, { mode: "cors" });
        if (!response.ok) return null;
        blob = await response.blob();
      }
      if (!blob.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(src)) return null;
      const objectUrl = URL.createObjectURL(blob);
      let img: HTMLImageElement;
      try {
        img = await loadHtmlImage(objectUrl);
      } finally {
        // Keep the object URL alive until drawing finishes below; revoked later.
      }
      const naturalW = img.naturalWidth || 1200;
      const naturalH = img.naturalHeight || 800;
      const maxSide = 1800;
      const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
      const w = Math.max(1, Math.round(naturalW * scale));
      const h = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        return null;
      }
      const keepAlpha = /png|svg|webp|gif/i.test(blob.type || src);
      if (!keepAlpha) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(objectUrl);
      const mime: "image/png" | "image/jpeg" = keepAlpha ? "image/png" : "image/jpeg";
      const dataUrl = canvas.toDataURL(mime, 0.9);
      return { dataUrl, width: naturalW, height: naturalH, mime, bytes: dataUrlToBytes(dataUrl) } satisfies LoadedProfileImage;
    } catch {
      return null;
    }
  })();
  cache.set(src, task);
  return task;
}

/** Crops/fits an image to a target aspect ratio using the focal point and zoom. */
export async function croppedProfileImage(
  image: LoadedProfileImage,
  aspect: number,
  focalX = 50,
  focalY = 50,
  zoom = 100,
): Promise<LoadedProfileImage> {
  const safeAspect = aspect > 0 ? aspect : 1;
  const zoomFactor = Math.max(1, Math.min(3, (zoom || 100) / 100));
  const srcW = image.width || 1200;
  const srcH = image.height || 800;
  const srcAspect = srcW / srcH;
  let cropW = srcW;
  let cropH = srcH;
  if (srcAspect > safeAspect) {
    cropW = srcH * safeAspect;
    cropH = srcH;
  } else {
    cropW = srcW;
    cropH = srcW / safeAspect;
  }
  cropW /= zoomFactor;
  cropH /= zoomFactor;
  const cx = (Math.max(0, Math.min(100, focalX)) / 100) * srcW;
  const cy = (Math.max(0, Math.min(100, focalY)) / 100) * srcH;
  const sx = Math.max(0, Math.min(srcW - cropW, cx - cropW / 2));
  const sy = Math.max(0, Math.min(srcH - cropH, cy - cropH / 2));
  const img = await loadHtmlImage(image.dataUrl);
  const outW = Math.min(1400, Math.max(320, Math.round(cropW)));
  const outH = Math.max(1, Math.round(outW / safeAspect));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  if (image.mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);
  const dataUrl = canvas.toDataURL(image.mime, 0.9);
  return { ...image, dataUrl, bytes: dataUrlToBytes(dataUrl), width: outW, height: outH };
}

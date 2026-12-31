import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { toPng } from "html-to-image";
import CertificateTemplate from "@/aoh/components/certificate/CertificateTemplate";
import { imageAsDataUrl, type CertificateView } from "./certificateBrand";
import { tryCertificateQrDataUrl } from "./certificateQr";

/** A4 landscape in CSS pixels (96 dpi). */
const A4_WIDTH_PX = (297 / 25.4) * 96;
const A4_HEIGHT_PX = (210 / 25.4) * 96;
/** ~288 dpi output: crisp text while staying within browser canvas limits. */
const CAPTURE_PIXEL_RATIO = 3;
const HOST_ID = "aoh-certificate-render-host";

const imageCache = new Map<string, Promise<string | null>>();

function cachedImageAsDataUrl(url: string): Promise<string | null> {
  const key = url.trim();
  if (!key) return Promise.resolve(null);
  if (key.startsWith("data:")) return Promise.resolve(key);
  const existing = imageCache.get(key);
  if (existing) return existing;
  const request = imageAsDataUrl(key).then((value) => {
    if (!value) imageCache.delete(key);
    return value;
  }).catch(() => {
    imageCache.delete(key);
    return null;
  });
  imageCache.set(key, request);
  return request;
}

/**
 * Preloads every image used by the template as a data URL. This keeps the
 * rasterized certificate identical to the on-screen preview and avoids CORS
 * or offline gaps for the logo, watermark, signatures and QR code.
 */
async function prepareRenderView(view: CertificateView): Promise<{ view: CertificateView; qrDataUrl: string | null }> {
  const watermarkUrl = (view.branding.watermarkUrl ?? "").trim();
  const [qrDataUrl, logo, watermark, signatures] = await Promise.all([
    tryCertificateQrDataUrl(view.verificationUrl).catch(() => null),
    cachedImageAsDataUrl(view.logoUrl),
    watermarkUrl ? cachedImageAsDataUrl(watermarkUrl) : Promise.resolve(null),
    Promise.all(
      view.branding.signatories.map((signatory) =>
        signatory.signatureUrl.trim() ? cachedImageAsDataUrl(signatory.signatureUrl) : Promise.resolve(null),
      ),
    ),
  ]);

  return {
    view: {
      ...view,
      logoUrl: logo || view.logoUrl,
      branding: {
        ...view.branding,
        watermarkUrl: watermarkUrl ? (watermark || watermarkUrl) : "",
        signatories: view.branding.signatories.map((signatory, index) => ({
          ...signatory,
          signatureUrl: signatures[index] || signatory.signatureUrl,
        })),
      },
    },
    qrDataUrl,
  };
}

async function ensureCertificateFonts(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('700 48px "UnifrakturCook"', "Certificate Holder"),
      document.fonts.load('400 48px "Great Vibes"', "Authorised Signatory"),
    ]);
    await document.fonts.ready;
  } catch {
    // Fallback fonts are used if a browser blocks font loading.
  }
}

function waitForElement(root: HTMLElement, selector: string): Promise<HTMLElement> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      const element = root.querySelector<HTMLElement>(selector);
      if (element) {
        resolve(element);
        return;
      }
      if (Date.now() - started > 5000) {
        reject(new Error("The certificate template did not render."));
        return;
      }
      window.requestAnimationFrame(check);
    };
    check();
  });
}

async function waitForImages(element: HTMLElement): Promise<void> {
  const images = Array.from(element.querySelectorAll("img"));
  await Promise.all(
    images.map(async (image) => {
      if (image.complete && image.naturalWidth > 0) {
        try {
          await image.decode?.();
        } catch {
          // The image is still usable even if decode() rejects.
        }
        return;
      }
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        image.addEventListener("load", finish, { once: true });
        image.addEventListener("error", finish, { once: true });
        window.setTimeout(finish, 5000);
      });
    }),
  );
}

/**
 * Renders the exact on-screen CertificateTemplate to a high-resolution PNG.
 * The downloaded PDF and the studio preview therefore share the same text,
 * fonts, colours, borders and alignment.
 */
export async function renderCertificatePng(view: CertificateView): Promise<string> {
  if (typeof document === "undefined") throw new Error("Certificate rendering requires a browser.");

  const prepared = await prepareRenderView(view);
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = [
    "position:fixed",
    "left:-20000px",
    "top:0",
    `width:${A4_WIDTH_PX}px`,
    `height:${A4_HEIGHT_PX}px`,
    "background:#ffffff",
    "pointer-events:none",
    "z-index:-1",
    "overflow:hidden",
  ].join(";");
  document.body.appendChild(host);

  const root = createRoot(host);
  try {
    root.render(createElement(CertificateTemplate, { view: prepared.view, qrDataUrl: prepared.qrDataUrl }));
    const certificate = await waitForElement(host, ".aoh-cert");
    await ensureCertificateFonts();
    await waitForImages(certificate);
    await ensureCertificateFonts();
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    });

    return await toPng(certificate, {
      width: A4_WIDTH_PX,
      height: A4_HEIGHT_PX,
      pixelRatio: CAPTURE_PIXEL_RATIO,
      backgroundColor: "#ffffff",
      cacheBust: false,
      style: {
        width: `${A4_WIDTH_PX}px`,
        height: `${A4_HEIGHT_PX}px`,
        aspectRatio: "auto",
        margin: "0",
        borderRadius: "0",
        boxShadow: "none",
      },
    });
  } finally {
    root.unmount();
    host.remove();
  }
}

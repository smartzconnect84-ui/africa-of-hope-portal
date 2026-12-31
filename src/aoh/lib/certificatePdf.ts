import jsPDF from "jspdf";
import { certificateViewFor, type CertificateView } from "./certificateBrand";
import { renderCertificatePng } from "./certificateRaster";
import type { Certificate, Program, User, WebsiteSettings } from "@/aoh/types";

const PAGE_W = 297;
const PAGE_H = 210;

const fileSafe = (value: string) =>
  value.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "certificate";

function createPdf(view: CertificateView): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: `${view.certificateTitle} — ${view.holderName}`,
    subject: `${view.awardTitle} (${view.serial})`,
    author: view.branding.institutionName,
    creator: view.branding.institutionName,
  });
  return doc;
}

function addCertificateImage(doc: jsPDF, pngDataUrl: string): void {
  const imageType = /^data:image\/jpe?g/i.test(pngDataUrl) ? "JPEG" : "PNG";
  doc.addImage(pngDataUrl, imageType, 0, 0, PAGE_W, PAGE_H, undefined, "FAST");
}

/**
 * Builds each A4 landscape certificate PDF page from the same HTML template
 * used by the studio preview. This keeps every certificate type identical
 * between preview, issued view, print and download.
 */
export async function buildCertificatePdf(
  view: CertificateView,
  preRenderedPng?: string,
): Promise<jsPDF> {
  const png = preRenderedPng ?? await renderCertificatePng(view);
  const doc = createPdf(view);
  addCertificateImage(doc, png);
  return doc;
}

/** Fetches the certificate assets and rasterizes the exact preview template. */
export async function certificatePdfFor(view: CertificateView): Promise<jsPDF> {
  const png = await renderCertificatePng(view);
  return buildCertificatePdf(view, png);
}

/** Downloads one certificate as a print-ready A4 landscape PDF. */
export async function downloadCertificatePdf(view: CertificateView): Promise<void> {
  const doc = await certificatePdfFor(view);
  doc.save(`certificate-${fileSafe(view.serial)}.pdf`);
}

/** Batch download for authorised administrators; returns how many pages were written. */
export async function downloadCertificatesPdfBatch(views: CertificateView[], filename?: string): Promise<number> {
  if (!views.length) return 0;
  const doc = createPdf(views[0]);
  for (let index = 0; index < views.length; index += 1) {
    const view = views[index];
    if (index > 0) doc.addPage("a4", "landscape");
    const png = await renderCertificatePng(view);
    addCertificateImage(doc, png);
  }
  doc.save(filename ?? `aoh-certificates-${new Date().toISOString().slice(0, 10)}.pdf`);
  return views.length;
}

/** Convenience: build a view model from app records. */
export function viewFor(
  cert: Pick<Certificate, "serial" | "issueDate" | "honors" | "grade" | "status" | "certificateType" | "completionDate" | "overrides">,
  holder: Pick<User, "name" | "accountNumber"> | undefined,
  program: Pick<Program, "title" | "certification" | "durationWeeks" | "courseNumber"> | undefined,
  settings: WebsiteSettings | undefined | null,
): CertificateView {
  return certificateViewFor(cert, holder, program, settings);
}

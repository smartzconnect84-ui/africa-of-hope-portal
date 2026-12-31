import jsPDF from "jspdf";
import {
  CERT_GOLD,
  CERT_GOLD_DEEP,
  CERT_GREEN,
  CERT_GREEN_DEEP,
  CERT_INK,
  CERT_MUTED,
  certificateViewFor,
  imageAsDataUrl,
  type CertificateView,
} from "./certificateBrand";
import { tryCertificateQrDataUrl } from "./certificateQr";
import type { Certificate, Program, User, WebsiteSettings } from "@/aoh/types";

const G = (hex: string): [number, number, number] => {
  const v = hex.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};
const GREEN = G(CERT_GREEN);
const GREEN_DEEP = G(CERT_GREEN_DEEP);
const GOLD = G(CERT_GOLD);
const GOLD_DEEP = G(CERT_GOLD_DEEP);
const INK = G(CERT_INK);
const MUTED = G(CERT_MUTED);

const PAGE_W = 297;
const PAGE_H = 210;

type FontStyle = "normal" | "bold" | "italic" | "bolditalic";

function setFont(doc: jsPDF, family: "helvetica" | "times" | "courier", style: FontStyle, size: number, color: [number, number, number]) {
  doc.setFont(family, style);
  doc.setFontSize(size);
  doc.setTextColor(color[0], color[1], color[2]);
}

/** Shrinks the font until the string fits the given width, then wraps it. */
function fitLines(doc: jsPDF, text: string, maxWidth: number, maxLines = 1): string[] {
  let size = doc.getFontSize();
  let lines = doc.splitTextToSize(text, maxWidth) as string[];
  while (lines.length > maxLines && size > 6) {
    size -= 0.4;
    doc.setFontSize(size);
    lines = doc.splitTextToSize(text, maxWidth) as string[];
  }
  return lines;
}

function imageFormat(dataUrl: string): "PNG" | "JPEG" {
  return dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg") ? "JPEG" : "PNG";
}

/** Draws an image inside a box without distorting it. Returns false when the image cannot be read. */
function drawImageBox(doc: jsPDF, dataUrl: string | null, x: number, y: number, w: number, h: number): boolean {
  if (!dataUrl) return false;
  try {
    const props = doc.getImageProperties(dataUrl);
    const ratio = Math.min(w / props.width, h / props.height);
    const dw = props.width * ratio;
    const dh = props.height * ratio;
    doc.addImage(dataUrl, imageFormat(dataUrl), x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    return true;
  } catch {
    return false;
  }
}

type GStateDoc = { GState?: new (o: { opacity: number }) => unknown; setGState?: (s: unknown) => void };

function withOpacity(doc: jsPDF, opacity: number, run: () => void) {
  const d = doc as unknown as GStateDoc;
  try {
    if (!d.GState || !d.setGState) { run(); return; }
    doc.saveGraphicsState();
    d.setGState(new d.GState({ opacity }));
    run();
    doc.restoreGraphicsState();
  } catch {
    run();
  }
}

function cornerWedges(doc: jsPDF, logo: string | null) {
  // Green corner wedges with gold edge, mirrored bottom-right, with a small logo.
  doc.setFillColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.triangle(0, 0, 32, 0, 0, 29, "F");
  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(1.0);
  doc.line(32, 0, 0, 29);
  doc.setFillColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.triangle(297, 210, 265, 210, 297, 181, "F");
  doc.line(265, 210, 297, 181);
  if (logo) {
    drawImageBox(doc, logo, 4, 3.4, 10, 10);
    drawImageBox(doc, logo, 283, 196.6, 10, 10);
  }
}

function header(doc: jsPDF, view: CertificateView, logo: string | null, qr: string | null) {
  const b = view.branding;
  // Placed clear of the top-left corner wedge so the whole logo stays visible.
  drawImageBox(doc, logo, 18, 13.2, 30, 23);
  const centre = PAGE_W / 2;
  const textWidth = 172;
  setFont(doc, "helvetica", "bold", 21, GREEN);
  doc.text(fitLines(doc, b.parentName.toUpperCase(), textWidth, 1), centre, 20.4, { align: "center" });
  const school = b.descriptor.trim() || b.institutionName.replace(b.parentName, "").trim() || "SCHOOL OF PROFESSIONAL STUDIES";
  setFont(doc, "helvetica", "bold", 8.6, GREEN);
  doc.text(fitLines(doc, school.toUpperCase(), textWidth, 1), centre, 27, { align: "center", charSpace: 0.6 });
  if (b.contactAddress.trim()) {
    setFont(doc, "helvetica", "bold", 7.6, GREEN_DEEP);
    doc.text(fitLines(doc, b.contactAddress.trim(), textWidth, 1), centre, 32.2, { align: "center" });
  }

  // Verification QR at top right with the certificate ID beneath it, as on the sample.
  if (qr && drawImageBox(doc, qr, 255, 10.5, 26, 26)) {
    // drawn
  } else {
    doc.setDrawColor(200, 207, 203);
    doc.setLineWidth(0.3);
    doc.rect(255, 10.5, 26, 26);
  }
  setFont(doc, "helvetica", "bold", 5.8, INK);
  doc.text(view.serial, 268, 40.4, { align: "center" });
}

function titleBlock(doc: jsPDF, view: CertificateView): number {
  const centre = PAGE_W / 2;
  const title = view.certificateTitle.toUpperCase();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(27);
  const titleLines = fitLines(doc, title, 235, 1);
  doc.setTextColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.text(titleLines, centre, 47.8, { align: "center", charSpace: 1.2 });

  setFont(doc, "helvetica", "bold", 7.2, GREEN_DEEP);
  doc.text(view.branding.presentationLine.toUpperCase(), centre, 55, { align: "center", charSpace: 1.3 });

  setFont(doc, "times", "bolditalic", 33, [12, 12, 12]);
  const nameLines = fitLines(doc, view.holderName, 235, 1);
  doc.text(nameLines, centre, 68, { align: "center" });

  setFont(doc, "times", "normal", 10.0, INK);
  const completionLines = fitLines(doc, view.completionWording, 218, 2);
  completionLines.forEach((line, i) => doc.text(line, centre, 76.4 + i * 4.8, { align: "center" }));

  const awardY = 76.4 + (completionLines.length - 1) * 4.8 + 10.2;
  setFont(doc, "helvetica", "bold", 16.0, [18, 39, 26]);
  const awardLines = fitLines(doc, view.awardTitle.toUpperCase(), 220, 1);
  const awardText = awardLines[0] ?? "";
  doc.text(awardText, centre, awardY, { align: "center", charSpace: 0.35 });
  const awardWidth = Math.min(220, doc.getTextWidth(awardText) + Math.max(0, awardText.length - 1) * 0.35 * 0.3528);
  doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.setLineWidth(0.45);
  doc.line(centre - awardWidth / 2 - 2, awardY + 2.0, centre + awardWidth / 2 + 2, awardY + 2.0);
  return awardY + 2.0;
}

function metaRow(doc: jsPDF, view: CertificateView, top: number) {
  const labels = view.branding;
  const entries = [
    ...(view.completionDate ? [{ key: "date", label: (labels.dateLabel || "Date of completion").toUpperCase(), value: view.completionDate }] : []),
    ...(view.award ? [{ key: "award", label: (labels.awardLabel || "Award classification").toUpperCase(), value: view.award }] : []),
    ...(view.durationDisplay ? [{ key: "duration", label: (labels.durationLabel || "Course duration").toUpperCase(), value: view.durationDisplay }] : []),
  ];
  const centres = entries.length === 1 ? [PAGE_W / 2] : entries.length === 2 ? [90, 207] : [66, 148.5, 231];
  entries.forEach((entry, index) => {
    const x = centres[index];
    setFont(doc, "helvetica", "bold", 6.5, GREEN);
    doc.text(entry.label, x, top, { align: "center", charSpace: 0.3 });
    setFont(doc, "times", "normal", 9.4, INK);
    const lines = fitLines(doc, entry.value, 70, 2);
    lines.forEach((line, i) => doc.text(line, x, top + 4.6 + i * 3.7, { align: "center" }));
  });
}

function signatures(doc: jsPDF, view: CertificateView) {
  const configured = view.branding.signatories.filter((s) => s.name.trim() || s.title.trim() || s.signatureUrl.trim());
  const list = configured.length > 0 ? configured : [{ id: "blank", name: "", title: "Authorised signatory", signatureUrl: "" }];
  const shown = list.slice(0, 3);
  const centres = shown.length === 1 ? [PAGE_W / 2] : shown.length === 2 ? [84, 213] : [57, 148.5, 240];
  const baseline = 164;
  shown.forEach((signatory, index) => {
    const x = centres[index];
    // A signature image sits directly on the line; the name and title go below it.
    const hasImage = Boolean(signatory.signatureUrl.trim()) && drawImageBox(doc, signatory.signatureUrl, x - 24, baseline - 11.5, 48, 11.5);
    if (!hasImage && signatory.name) {
      setFont(doc, "times", "italic", 12.5, INK);
      doc.text(fitLines(doc, signatory.name, 66, 1), x, baseline - 1.5, { align: "center" });
    }
    doc.setDrawColor(107, 122, 98);
    doc.setLineWidth(0.28);
    doc.line(x - 32, baseline, x + 32, baseline);
    if (hasImage && signatory.name) {
      setFont(doc, "times", "italic", 9.6, INK);
      doc.text(fitLines(doc, signatory.name, 66, 1), x, baseline + 4.6, { align: "center" });
    }
    const titleY = baseline + (hasImage ? 9.0 : 4.3);
    setFont(doc, "helvetica", "normal", 8.2, INK);
    const titleLines = fitLines(doc, signatory.title || "Authorised signatory", 66, 1);
    doc.text(titleLines, x, titleY, { align: "center" });
    setFont(doc, "helvetica", "bold", 6.6, GREEN);
    doc.text(view.branding.parentName.toUpperCase(), x, titleY + 4.2, { align: "center", charSpace: 0.3 });
  });
}

function footer(doc: jsPDF, view: CertificateView) {
  const centre = PAGE_W / 2;
  if (view.branding.motto.trim()) {
    setFont(doc, "times", "italic", 9.4, GREEN);
    doc.text(fitLines(doc, view.branding.motto.trim(), 230, 1), centre, 183.2, { align: "center" });
  }
  doc.setDrawColor(120, 132, 114);
  doc.setLineWidth(0.2);
  doc.line(22, 186.2, 275, 186.2);
  if (view.reportNotice) {
    setFont(doc, "helvetica", "normal", 6.2, MUTED);
    const noticeLines = fitLines(doc, view.reportNotice, 250, 2);
    const lineH = 2.9;
    const start = 190 + ((2 - noticeLines.length) * lineH) / 2;
    noticeLines.forEach((line, i) => doc.text(line, centre, start + i * lineH, { align: "center" }));
  }
}

function watermark(doc: jsPDF, view: CertificateView, logo: string | null, custom: string | null) {
  withOpacity(doc, 0.12, () => {
    if (custom) {
      drawImageBox(doc, custom, 78, 45, 141, 115);
      return;
    }
    if (logo) drawImageBox(doc, logo, 98, 52, 101, 82);
    doc.setTextColor(60, 60, 60);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(36);
    doc.text(view.branding.parentName, PAGE_W / 2, 145, { align: "center" });
  });
  doc.setTextColor(INK[0], INK[1], INK[2]);
}

function revokedMark(doc: jsPDF, view: CertificateView) {
  if (view.status === "Valid") return;
  withOpacity(doc, 0.14, () => {
    doc.setTextColor(169, 68, 66);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(64);
    doc.text("REVOKED", PAGE_W / 2, PAGE_H / 2 + 18, { align: "center", angle: 18, charSpace: 6 });
  });
}

export interface CertificatePdfAssets {
  qr?: string | null;
  logo?: string | null;
  watermark?: string | null;
}

/** Draws one certificate onto the current page of an existing document. */
function drawCertificatePage(doc: jsPDF, view: CertificateView, assets: CertificatePdfAssets) {
  doc.setProperties({
    title: `${view.certificateTitle} — ${view.holderName}`,
    subject: `${view.awardTitle} (${view.serial})`,
    author: view.branding.institutionName,
    creator: view.branding.institutionName,
  });

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.setLineWidth(0.5);
  doc.rect(3.6, 3.6, PAGE_W - 7.2, PAGE_H - 7.2);
  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(1.15);
  doc.rect(5.4, 5.4, PAGE_W - 10.8, PAGE_H - 10.8);
  doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.setLineWidth(0.22);
  doc.rect(7.1, 7.1, PAGE_W - 14.2, PAGE_H - 14.2);

  const logo = assets.logo ?? null;
  watermark(doc, view, logo, assets.watermark ?? null);
  cornerWedges(doc, logo);
  header(doc, view, logo, assets.qr ?? null);
  const awardBottom = titleBlock(doc, view);
  metaRow(doc, view, awardBottom + 11.4);
  signatures(doc, view);
  footer(doc, view);
  revokedMark(doc, view);
}

/** Builds the A4 landscape certificate PDF from the same view model as the on-screen template. */
export function buildCertificatePdf(view: CertificateView, assets: CertificatePdfAssets = {}): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  drawCertificatePage(doc, view, assets);
  return doc;
}

const fileSafe = (value: string) =>
  value.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "certificate";

/** Fetches the logo and QR once, then renders the PDF with real institutional assets. */
export async function certificatePdfFor(view: CertificateView): Promise<jsPDF> {
  const watermarkUrl = (view.branding.watermarkUrl ?? "").trim();
  const [qr, logo, watermark] = await Promise.all([
    tryCertificateQrDataUrl(view.verificationUrl),
    view.logoUrl ? imageAsDataUrl(view.logoUrl) : Promise.resolve(null),
    watermarkUrl ? imageAsDataUrl(watermarkUrl) : Promise.resolve(null),
  ]);
  return buildCertificatePdf(view, { qr, logo, watermark });
}

/** Downloads one certificate as a print-ready A4 landscape PDF. */
export async function downloadCertificatePdf(view: CertificateView): Promise<void> {
  const doc = await certificatePdfFor(view);
  doc.save(`certificate-${fileSafe(view.serial)}.pdf`);
}

/** Batch download for authorised administrators; returns how many pages were written. */
export async function downloadCertificatesPdfBatch(views: CertificateView[], filename?: string): Promise<number> {
  if (!views.length) return 0;
  const logo = views[0]?.logoUrl ? await imageAsDataUrl(views[0].logoUrl) : null;
  const watermarkUrl = (views[0]?.branding.watermarkUrl ?? "").trim();
  const watermarkAsset = watermarkUrl ? await imageAsDataUrl(watermarkUrl) : null;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  for (let index = 0; index < views.length; index += 1) {
    const view = views[index];
    if (index > 0) doc.addPage("a4", "landscape");
    const qr = await tryCertificateQrDataUrl(view.verificationUrl);
    drawCertificatePage(doc, view, { qr, logo, watermark: watermarkAsset });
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

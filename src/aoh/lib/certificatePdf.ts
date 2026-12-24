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

function cornerWedges(doc: jsPDF) {
  // Restrained green/gold corner accents, mirrored at the opposite corner.
  doc.setFillColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.triangle(6, 6, 42, 6, 6, 42, "F");
  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(1.1);
  doc.line(42, 6, 6, 42);
  doc.setFillColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.triangle(291, 204, 255, 204, 291, 168, "F");
  doc.line(255, 204, 291, 168);
}

function header(doc: jsPDF, view: CertificateView, logo: string | null) {
  const b = view.branding;
  drawImageBox(doc, logo, 20, 12, 26, 20);
  const textX = logo ? 49 : 21;
  setFont(doc, "helvetica", "bold", 19, GREEN);
  const parentLines = fitLines(doc, b.parentName.toUpperCase(), 228 - textX);
  doc.text(parentLines, textX, 22);
  const school = b.descriptor.trim() || b.institutionName.replace(b.parentName, "").trim() || "SCHOOL OF PROFESSIONAL STUDIES";
  setFont(doc, "helvetica", "bold", 8.4, GREEN_DEEP);
  doc.text(fitLines(doc, school.toUpperCase(), 228 - textX, 2), textX, 28.6, { charSpace: 0.9 });
  if (b.motto.trim()) {
    setFont(doc, "times", "italic", 8.2, GREEN_DEEP);
    doc.text(fitLines(doc, b.motto.trim(), 228 - textX, 1), textX, 35);
  }
}

function titleBlock(doc: jsPDF, view: CertificateView): number {
  const centre = PAGE_W / 2;
  const title = view.certificateTitle.toUpperCase();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(28);
  const titleLines = fitLines(doc, title, 235, 1);
  doc.setTextColor(GREEN_DEEP[0], GREEN_DEEP[1], GREEN_DEEP[2]);
  doc.text(titleLines, centre, 55, { align: "center", charSpace: 1.5 });

  const presentedY = 64.5;
  const presented = view.branding.presentationLine.toUpperCase();
  setFont(doc, "helvetica", "normal", 7.4, MUTED);
  doc.text(presented, centre, presentedY, { align: "center", charSpace: 2 });
  // getTextWidth ignores charSpace, so add it back (2pt tracking, mm units).
  const textWidth = doc.getTextWidth(presented) + Math.max(0, presented.length - 1) * 2 * 0.3528;
  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(0.35);
  doc.line(centre - textWidth / 2 - 24, presentedY - 1.2, centre - textWidth / 2 - 6, presentedY - 1.2);
  doc.line(centre + textWidth / 2 + 6, presentedY - 1.2, centre + textWidth / 2 + 24, presentedY - 1.2);

  setFont(doc, "times", "italic", 34, INK);
  const nameLines = fitLines(doc, view.holderName, 235, 2);
  const nameY = 78;
  nameLines.forEach((line, i) => doc.text(line, centre, nameY + i * 12, { align: "center" }));

  const cursor = nameY + (nameLines.length - 1) * 12;
  setFont(doc, "times", "normal", 9.2, MUTED);
  const completionLines = fitLines(doc, view.completionWording, 218, 2);
  completionLines.forEach((line, i) => doc.text(line, centre, cursor + 8.6 + i * 4.6, { align: "center" }));

  const awardY = cursor + 8.6 + (completionLines.length - 1) * 4.6 + 10;
  setFont(doc, "helvetica", "bold", 17, GREEN);
  const awardLines = fitLines(doc, view.awardTitle.toUpperCase(), 225, 2);
  awardLines.forEach((line, i) => doc.text(line, centre, awardY + i * 7.4, { align: "center", charSpace: 0.6 }));

  return awardY + (awardLines.length - 1) * 7.4;
}

function metaRow(doc: jsPDF, view: CertificateView, top: number) {
  const labels = view.branding;
  const entries = [
    ...(view.completionDate ? [{ key: "date", label: (labels.dateLabel || "Date of completion").toUpperCase(), value: view.completionDate }] : []),
    { key: "serial", label: (labels.serialLabel || "Certificate ID").toUpperCase(), value: view.serial },
    ...(view.durationDisplay ? [{ key: "duration", label: (labels.durationLabel || "Course duration").toUpperCase(), value: view.durationDisplay }] : []),
    ...(view.award ? [{ key: "award", label: (labels.awardLabel || "Award classification").toUpperCase(), value: view.award }] : []),
  ];
  const left = 26;
  const right = 271;
  const step = (right - left) / Math.max(entries.length, 1);
  entries.forEach((entry, index) => {
    const x = left + step * index + step / 2;
    setFont(doc, "helvetica", "bold", 6.2, GOLD_DEEP);
    doc.text(entry.label, x, top, { align: "center", charSpace: 0.5 });
    const isSerial = entry.key === "serial";
    setFont(doc, isSerial ? "courier" : "helvetica", isSerial ? "normal" : "bold", isSerial ? 7.4 : 8.2, INK);
    const lines = fitLines(doc, entry.value, step - 8, 2);
    lines.forEach((line, i) => doc.text(line, x, top + 4.4 + i * 3.6, { align: "center" }));
    doc.setDrawColor(231, 217, 173);
    doc.setLineWidth(0.3);
    doc.line(x - step / 2 + 7, top + 5.2 + (lines.length - 1) * 3.6, x + step / 2 - 7, top + 5.2 + (lines.length - 1) * 3.6);
  });
}

function signatures(doc: jsPDF, view: CertificateView) {
  const configured = view.branding.signatories.filter((s) => s.name.trim() || s.title.trim() || s.signatureUrl.trim());
  const list = configured.length > 0 ? configured : [{ id: "blank", name: "", title: "Authorised signatory", signatureUrl: "" }];
  const shown = list.slice(0, 3);
  const centres = shown.length === 1 ? [PAGE_W / 2] : shown.length === 2 ? [84, 213] : [55, 148.5, 242];
  const baseline = 164;
  shown.forEach((signatory, index) => {
    const x = centres[index];
    const hasImage = Boolean(signatory.signatureUrl) && drawImageBox(doc, signatory.signatureUrl, x - 26, baseline - 17, 52, 10.6);
    if (signatory.name) {
      setFont(doc, "times", "italic", hasImage ? 9.6 : 11, INK);
      doc.text(fitLines(doc, signatory.name, 62, 1), x, baseline - 1.9, { align: "center" });
    }
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.line(x - 28, baseline, x + 28, baseline);
    setFont(doc, "helvetica", "normal", 7.4, INK);
    doc.text(fitLines(doc, signatory.title || "Authorised signatory", 66, 2), x, baseline + 4.4, { align: "center" });
    setFont(doc, "helvetica", "bold", 6, GREEN);
    doc.text(view.branding.parentName.toUpperCase(), x, baseline + 9.6, { align: "center", charSpace: 0.4 });
  });
}

function footer(doc: jsPDF, view: CertificateView, qr: string | null) {
  const b = view.branding;
  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(0.25);
  doc.line(24, 180.6, 273, 180.6);

  // Verification QR at the lower left.
  if (qr && drawImageBox(doc, qr, 16, 183, 15, 15)) {
    // drawn
  } else {
    doc.setDrawColor(200, 207, 203);
    doc.setLineWidth(0.3);
    doc.rect(16, 183, 15, 15);
  }

  const centre = PAGE_W / 2;
  if (view.reportNotice) {
    setFont(doc, "helvetica", "normal", 6.2, MUTED);
    const noticeLines = fitLines(doc, view.reportNotice, 205, 2);
    const lineH = 3.3;
    const start = 186.4 + ((2 - noticeLines.length) * lineH) / 2;
    noticeLines.forEach((line, i) => doc.text(line, centre, start + i * lineH, { align: "center" }));
  }
  if (b.contactAddress.trim()) {
    setFont(doc, "helvetica", "bold", 6.4, GREEN_DEEP);
    doc.text(b.contactAddress.toUpperCase(), centre, 195.6, { align: "center", charSpace: 0.7 });
  }
}

function revokedMark(doc: jsPDF, view: CertificateView) {
  if (view.status === "Valid") return;
  doc.saveGraphicsState();
  doc.setGState(new (doc as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: 0.12 }));
  doc.setTextColor(169, 68, 66);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(64);
  doc.text("REVOKED", PAGE_W / 2, PAGE_H / 2 + 18, { align: "center", angle: 18, charSpace: 6 });
  doc.restoreGraphicsState();
}

export interface CertificatePdfAssets {
  qr?: string | null;
  logo?: string | null;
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
  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(1.5);
  doc.rect(6, 6, PAGE_W - 12, PAGE_H - 12);
  doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.setLineWidth(0.25);
  doc.rect(8.6, 8.6, PAGE_W - 17.2, PAGE_H - 17.2);
  cornerWedges(doc);

  header(doc, view, assets.logo ?? null);
  const awardBottom = titleBlock(doc, view);
  metaRow(doc, view, awardBottom + 11);
  signatures(doc, view);
  footer(doc, view, assets.qr ?? null);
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
  const [qr, logo] = await Promise.all([
    tryCertificateQrDataUrl(view.verificationUrl),
    view.logoUrl ? imageAsDataUrl(view.logoUrl) : Promise.resolve(null),
  ]);
  return buildCertificatePdf(view, { qr, logo });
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
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  for (let index = 0; index < views.length; index += 1) {
    const view = views[index];
    if (index > 0) doc.addPage("a4", "landscape");
    const qr = await tryCertificateQrDataUrl(view.verificationUrl);
    drawCertificatePage(doc, view, { qr, logo });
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

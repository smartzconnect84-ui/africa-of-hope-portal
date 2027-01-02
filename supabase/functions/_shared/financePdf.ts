// AFRICA OF HOPE — server-side PDF builder for invoices and official receipts.
// Shared by the finance-documents Edge Function (view/download/print) and the
// send-email Edge Function (PDF attachment). It draws the PDF directly with
// pdf-lib; it never uses browser screenshots.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "https://esm.sh/pdf-lib@1.17.1";

export type FinanceDocType = "invoice" | "receipt";
export type FinancePdfFormat = "a4" | "a5" | "thermal";

interface SchoolInfo {
  institutionName?: string;
  parentName?: string;
  motto?: string;
  address?: string;
  email?: string;
  phone?: string;
  website?: string;
}

export interface FinanceDocumentData {
  type: FinanceDocType;
  id: string;
  number: string;
  currency: string;
  issueDate?: string;
  dueDate?: string;
  paidOn?: string;
  sessionLabel?: string;
  studentId?: string;
  studentName?: string;
  studentNumber?: string;
  studentEmail?: string;
  programmeNames?: string;
  items?: Array<{ description?: string; quantity?: number; unit_amount?: number; amount?: number }>;
  subtotal?: number;
  discount?: number;
  total?: number;
  paid?: number;
  balance?: number;
  status?: string;
  notes?: string;
  cancelledAt?: string | null;
  cancelReason?: string;
  category?: string;
  paymentStage?: string;
  obligationNumber?: string;
  activity?: string;
  method?: string;
  reference?: string;
  amount?: number;
  amountUsd?: number;
  totalFees?: number;
  previousPayments?: number;
  paidToDate?: number;
  school?: SchoolInfo;
}

const COLORS = {
  green: rgb(22 / 255, 128 / 255, 60 / 255),
  greenDark: rgb(15 / 255, 81 / 255, 50 / 255),
  gold: rgb(212 / 255, 175 / 255, 55 / 255),
  goldDark: rgb(143 / 255, 106 / 255, 10 / 255),
  black: rgb(17 / 255, 24 / 255, 18 / 255),
  muted: rgb(90 / 255, 100 / 255, 95 / 255),
  border: rgb(222 / 255, 230 / 255, 225 / 255),
  paleGreen: rgb(236 / 255, 247 / 255, 241 / 255),
  paleGold: rgb(253 / 255, 246 / 255, 227 / 255),
  paleRed: rgb(254 / 255, 235 / 255, 235 / 255),
  red: rgb(174 / 255, 36 / 255, 36 / 255),
  white: rgb(1, 1, 1),
};

const PAGE_SPECS: Record<FinancePdfFormat, { width: number; height: number; margin: number; scale: number }> = {
  a4: { width: 595.28, height: 841.89, margin: 36, scale: 1 },
  a5: { width: 419.53, height: 595.28, margin: 24, scale: 0.88 },
  thermal: { width: 226.77, height: 760, margin: 14, scale: 0.8 },
};

const LOGO_NAME = "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES";

/** Standard PDF fonts use WinAnsi; replace unsupported typography safely. */
function clean(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .split("")
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code === 10 || code === 13) return " ";
      return code <= 255 ? ch : "?";
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function money(value: unknown, currency: string): string {
  const amount = Number(value);
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${String(currency || "USD").toUpperCase()} ${formatted}`;
}

function dateLabel(value: unknown): string {
  if (!value) return "-";
  const raw = String(value);
  const date = /^\d{4}-\d{2}-\d{2}/.test(raw) ? new Date(`${raw.slice(0, 10)}T00:00:00Z`) : new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getUTCMonth()];
  return `${day} ${month} ${date.getUTCFullYear()}`;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const cleanText = clean(text);
  if (!cleanText) return [""];
  const words = cleanText.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  const pushWord = (word: string) => {
    if (!current) {
      current = word;
      return;
    }
    const candidate = `${current} ${word}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  };
  for (const word of words) {
    if (font.widthOfTextAtSize(word, size) > maxWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      let piece = "";
      for (const ch of word) {
        if (font.widthOfTextAtSize(piece + ch, size) > maxWidth && piece) {
          lines.push(piece);
          piece = ch;
        } else {
          piece += ch;
        }
      }
      current = piece;
    } else {
      pushWord(word);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

async function loadLogoBytes(): Promise<Uint8Array | null> {
  const rawBase = (Deno.env.get("PUBLIC_SITE_URL") || Deno.env.get("APP_URL") || "https://www.africaofhopelr.org").replace(/\/+$/, "");
  const candidates = [
    `${rawBase}/logo/aoh-logo.png`,
    "https://www.africaofhopelr.org/logo/aoh-logo.png",
    "https://africa.freebuff.site/logo/aoh-logo.png",
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > 100) return bytes;
    } catch {
      /* try the next official source */
    }
  }
  return null;
}

function statusTone(status: string): { bg: ReturnType<typeof rgb>; fg: ReturnType<typeof rgb> } {
  const s = status.toUpperCase();
  if (/COMPLETED|^PAID$|^FULL/.test(s)) return { bg: COLORS.paleGreen, fg: COLORS.greenDark };
  if (/OVERDUE|CANCEL/.test(s)) return { bg: COLORS.paleRed, fg: COLORS.red };
  if (/PARTIAL|RECEIVED/.test(s)) return { bg: COLORS.paleGold, fg: COLORS.goldDark };
  return { bg: rgb(241 / 255, 245 / 255, 249 / 255), fg: COLORS.black };
}

/** Build a compact A4, A5 or thermal PDF for one invoice or receipt. */
export async function renderFinancePdf(
  data: FinanceDocumentData,
  options: { format?: FinancePdfFormat; logoBytes?: Uint8Array | null } = {},
): Promise<Uint8Array> {
  const format: FinancePdfFormat = options.format && options.format in PAGE_SPECS ? options.format : "a4";
  const spec = PAGE_SPECS[format];
  const margin = spec.margin;
  const scale = spec.scale;
  const width = spec.width;
  const height = spec.height;
  const contentWidth = width - margin * 2;
  const narrow = contentWidth < 300;

  const doc = await PDFDocument.create();
  doc.setTitle(`${data.type === "invoice" ? "Invoice" : "Official Payment Receipt"} ${data.number}`);
  doc.setAuthor(LOGO_NAME);
  doc.setSubject("AFRICA OF HOPE School of Professional Studies");
  doc.setCreator("AFRICA OF HOPE");

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = doc.addPage([width, height]);
  let y = height - margin;

  const ensure = (needed: number) => {
    if (y - needed < margin + 18) {
      page = doc.addPage([width, height]);
      y = height - margin;
    }
  };

  const text = (
    value: string,
    x: number,
    top: number,
    size: number,
    font: PDFFont = regular,
    color = COLORS.black,
    align: "left" | "right" | "center" = "left",
    maxWidth?: number,
  ) => {
    const safe = clean(value);
    let drawX = x;
    if (align !== "left" && maxWidth) {
      const w = font.widthOfTextAtSize(safe, size);
      drawX = align === "right" ? x + maxWidth - w : x + (maxWidth - w) / 2;
    }
    page.drawText(safe || " ", { x: drawX, y: top, size, font, color });
  };

  const logoBytes = options.logoBytes !== undefined ? options.logoBytes : await loadLogoBytes();
  let logoImage: Awaited<ReturnType<PDFDocument["embedPng"]>> | null = null;
  if (logoBytes && logoBytes.length > 8) {
    try {
      if (logoBytes[0] === 0x89 && logoBytes[1] === 0x50) logoImage = await doc.embedPng(logoBytes);
      else if (logoBytes[0] === 0xff && logoBytes[1] === 0xd8) logoImage = await doc.embedJpg(logoBytes);
    } catch {
      logoImage = null;
    }
  }

  // ── Header (compact) ──────────────────────────────────────────────────────
  const school = data.school ?? {};
  const institution = school.institutionName || LOGO_NAME;
  const parent = school.parentName || "AFRICA OF HOPE, INC.";
  const logoSize = (narrow ? 28 : 34) * scale;
  const headerTop = y;
  if (logoImage) {
    const ratio = Math.min(logoSize / logoImage.width, logoSize / logoImage.height);
    const w = logoImage.width * ratio;
    const h = logoImage.height * ratio;
    page.drawImage(logoImage, { x: margin, y: headerTop - h, width: w, height: h });
  } else {
    page.drawRectangle({ x: margin, y: headerTop - logoSize, width: logoSize, height: logoSize, color: COLORS.green });
    text("AOH", margin, headerTop - logoSize * 0.66, 10 * scale, bold, COLORS.gold, "center", logoSize);
  }
  const nameX = margin + logoSize + 8;
  const nameWidth = narrow ? contentWidth - logoSize - 8 : contentWidth * 0.62 - logoSize - 8;
  const nameLines = wrapText(institution, bold, 10.5 * scale, Math.max(80, nameWidth)).slice(0, 2);
  let hy = headerTop - 9 * scale;
  for (const line of nameLines) {
    page.drawText(line, { x: nameX, y: hy, size: 10.5 * scale, font: bold, color: COLORS.greenDark });
    hy -= 11.5 * scale;
  }
  page.drawText(clean(parent), { x: nameX, y: hy, size: 7.2 * scale, font: regular, color: COLORS.muted });
  hy -= 9.5 * scale;
  const motto = clean(school.motto || "We are here to Heal, Educate and Empower.");
  page.drawText(motto, { x: nameX, y: hy, size: 7 * scale, font: bold, color: COLORS.goldDark });
  hy -= 9.5 * scale;
  const contactLine = [school.address, school.phone, school.email, school.website].filter(Boolean).map(clean).join("  ·  ");
  const contactLines = wrapText(contactLine, regular, 7 * scale, Math.max(80, contentWidth - logoSize - 8)).slice(0, 2);
  for (const line of contactLines) {
    page.drawText(line, { x: nameX, y: hy, size: 7 * scale, font: regular, color: COLORS.muted });
    hy -= 8.5 * scale;
  }

  const docTitle = data.type === "invoice" ? "INVOICE" : "OFFICIAL PAYMENT RECEIPT";
  if (!narrow) {
    const rightW = contentWidth * 0.36;
    const rightX = margin + contentWidth - rightW;
    page.drawText(docTitle, {
      x: rightX + rightW - bold.widthOfTextAtSize(docTitle, 14 * scale),
      y: headerTop - 14 * scale,
      size: 14 * scale,
      font: bold,
      color: COLORS.greenDark,
    });
    const meta = data.type === "invoice"
      ? [`No. ${data.number}`, `Issued: ${dateLabel(data.issueDate)}`, `Due: ${dateLabel(data.dueDate)}`]
      : [`No. ${data.number}`, `Issued: ${dateLabel(data.issueDate)}`, `Paid: ${dateLabel(data.paidOn)}`];
    let my = headerTop - 27 * scale;
    for (const line of meta) {
      const safe = clean(line);
      page.drawText(safe, {
        x: rightX + rightW - regular.widthOfTextAtSize(safe, 8.2 * scale),
        y: my,
        size: 8.2 * scale,
        font: line.startsWith("No.") ? bold : regular,
        color: line.startsWith("No.") ? COLORS.black : COLORS.muted,
      });
      my -= 10 * scale;
    }
  }

  y = Math.min(hy, headerTop - logoSize) - 8;
  page.drawRectangle({ x: margin, y, width: contentWidth, height: 1.2, color: COLORS.green });
  page.drawRectangle({ x: margin, y: y - 2.2, width: contentWidth * 0.28, height: 1.2, color: COLORS.gold });
  y -= 14;

  if (narrow) {
    text(docTitle, margin, y, 13 * scale, bold, COLORS.greenDark);
    y -= 12 * scale;
    const meta = data.type === "invoice"
      ? `No. ${data.number}  ·  Issued ${dateLabel(data.issueDate)}  ·  Due ${dateLabel(data.dueDate)}`
      : `No. ${data.number}  ·  Paid ${dateLabel(data.paidOn)}`;
    for (const line of wrapText(meta, bold, 7.8 * scale, contentWidth)) {
      text(line, margin, y, 7.8 * scale, bold, COLORS.black);
      y -= 9.5 * scale;
    }
    y -= 3;
  }

  // ── Student and document information ─────────────────────────────────────
  const infoRows: Array<[string, string]> = [
    [data.type === "invoice" ? "Billed to" : "Received from", data.studentName || "-"],
    ["Student ID", data.studentNumber || "-"],
    ["Registered email", data.studentEmail || "-"],
    ["Programme / course", data.programmeNames || "-"],
  ];
  if (data.type === "invoice") {
    if (data.sessionLabel) infoRows.push(["Academic / training session", data.sessionLabel]);
  } else {
    infoRows.push(["Fee / contribution", data.category || "Fee payment"]);
    if (data.obligationNumber) infoRows.push(["Obligation number", data.obligationNumber]);
    infoRows.push(["Payment stage", data.paymentStage || "-"]);
    if (data.activity) infoRows.push(["Activity / purpose", data.activity]);
    infoRows.push(["Payment method", data.method || "-"]);
    infoRows.push(["Transaction reference", data.reference || "-"]);
    infoRows.push(["Date paid", dateLabel(data.paidOn)]);
  }

  const columns = narrow ? 1 : 2;
  const colGap = 12;
  const colWidth = columns === 1 ? contentWidth : (contentWidth - colGap) / 2;
  const labelSize = 6.7 * scale;
  const valueSize = 8.5 * scale;
  let colIndex = 0;
  let rowStartY = y;
  for (const [label, value] of infoRows) {
    const lines = wrapText(value, bold, valueSize, colWidth);
    const blockHeight = 8 * scale + lines.length * (10.5 * scale) + 3;
    if (colIndex === 0) {
      ensure(blockHeight);
      rowStartY = y;
    }
    const x = margin + colIndex * (colWidth + colGap);
    text(label.toUpperCase(), x, rowStartY, labelSize, bold, COLORS.muted);
    let vy = rowStartY - 10 * scale;
    for (const line of lines) {
      text(line, x, vy, valueSize, bold, COLORS.black);
      vy -= 10.5 * scale;
    }
    colIndex += 1;
    if (colIndex >= columns) {
      colIndex = 0;
      y = vy - 5;
    }
  }
  if (colIndex !== 0) y = rowStartY - 26 * scale;

  // ── Invoice line items ───────────────────────────────────────────────────
  if (data.type === "invoice") {
    y -= 3;
    const descW = narrow ? contentWidth - 62 * scale : contentWidth - 34 * scale - 80 * scale;
    const qtyW = narrow ? 22 * scale : 34 * scale;
    const amtW = narrow ? 40 * scale : 80 * scale;
    ensure(24 * scale);
    page.drawRectangle({ x: margin, y: y - 15 * scale, width: contentWidth, height: 17 * scale, color: COLORS.greenDark });
    text("DESCRIPTION", margin + 5, y - 10 * scale, 7 * scale, bold, COLORS.white);
    text("QTY", margin + 5 + descW, y - 10 * scale, 7 * scale, bold, COLORS.white, "center", qtyW);
    text("AMOUNT", margin + contentWidth - amtW - 5, y - 10 * scale, 7 * scale, bold, COLORS.white, "right", amtW);
    y -= 20 * scale;

    const items = Array.isArray(data.items) ? data.items : [];
    for (const item of items) {
      const descLines = wrapText(item.description || "Fee", regular, 8.3 * scale, descW - 6);
      const rowH = Math.max(15 * scale, descLines.length * 10 * scale + 6 * scale);
      ensure(rowH + 4);
      let ly = y - 9.5 * scale;
      for (const line of descLines) {
        text(line, margin + 5, ly, 8.3 * scale, regular, COLORS.black);
        ly -= 10 * scale;
      }
      text(String(item.quantity ?? 1), margin + 5 + descW, y - 9.5 * scale, 8.3 * scale, regular, COLORS.black, "center", qtyW);
      text(money(item.amount ?? 0, data.currency), margin, y - 9.5 * scale, 8.3 * scale, bold, COLORS.black, "right", contentWidth - 5);
      y -= rowH;
      page.drawLine({
        start: { x: margin, y: y + 2 },
        end: { x: margin + contentWidth, y: y + 2 },
        thickness: 0.4,
        color: COLORS.border,
      });
    }
  }

  // ── Financial summary ────────────────────────────────────────────────────
  y -= 10;
  const summaryRows: Array<[string, string, boolean?]> = data.type === "invoice"
    ? [
        ["Original fee amount", money(data.subtotal ?? data.total ?? 0, data.currency)],
        ...(Number(data.discount || 0) > 0 ? [["Discount", `- ${money(data.discount, data.currency)}`] as [string, string]] : []),
        ["TOTAL FEES & CONTRIBUTIONS", money(data.total ?? 0, data.currency)],
        ["Amount already paid", money(data.paid ?? 0, data.currency)],
        ["OUTSTANDING BALANCE", money(data.balance ?? 0, data.currency), true],
      ]
    : [
        ["Total fees for this obligation", money(data.totalFees ?? 0, data.currency)],
        ["Previous payments", money(data.previousPayments ?? 0, data.currency)],
        ["Amount received in this transaction", money(data.amount ?? 0, data.currency)],
        ...(data.currency === "LRD" && data.amountUsd != null
          ? [["Credited to fee account", money(data.amountUsd, "USD")] as [string, string]]
          : []),
        ["Total amount paid to date", money(data.paidToDate ?? 0, data.currency)],
        ["REMAINING BALANCE", money(data.balance ?? 0, data.currency), true],
      ];

  const summaryW = narrow ? contentWidth : Math.min(contentWidth, 260 * scale);
  const summaryX = margin + contentWidth - summaryW;
  for (const [label, value, strong] of summaryRows) {
    const labelLines = wrapText(label, strong ? bold : regular, (strong ? 8.8 : 8.2) * scale, summaryW - 90 * scale);
    const rowH = Math.max(14 * scale, labelLines.length * 9.5 * scale + 4);
    ensure(rowH + (strong ? 8 : 0));
    if (strong) {
      page.drawLine({
        start: { x: summaryX, y: y - 1 },
        end: { x: margin + contentWidth, y: y - 1 },
        thickness: 0.8,
        color: COLORS.greenDark,
      });
      y -= 4;
    }
    let ly = y - 8 * scale;
    for (const line of labelLines) {
      text(line, summaryX, ly, (strong ? 8.8 : 8.2) * scale, strong ? bold : regular, strong ? COLORS.greenDark : COLORS.muted);
      ly -= 9.5 * scale;
    }
    text(value, summaryX, y - 8 * scale, (strong ? 10 : 8.5) * scale, bold, strong ? COLORS.greenDark : COLORS.black, "right", summaryW);
    y -= rowH;
  }

  // ── Payment status ───────────────────────────────────────────────────────
  y -= 12;
  const status = clean(data.status || (data.type === "invoice" ? "UNPAID" : "PAYMENT RECEIVED")).toUpperCase();
  const tone = statusTone(status);
  const badgeSize = 8 * scale;
  const badgeW = Math.min(contentWidth, bold.widthOfTextAtSize(`PAYMENT STATUS: ${status}`, badgeSize) + 18);
  ensure(22 * scale);
  page.drawRectangle({ x: margin, y: y - 17 * scale, width: badgeW, height: 18 * scale, color: tone.bg });
  text(`PAYMENT STATUS: ${status}`, margin + 8, y - 11.5 * scale, badgeSize, bold, tone.fg);
  y -= 28 * scale;

  if (data.type === "receipt") {
    const totalFees = Number(data.totalFees || 0);
    const paidToDate = Number(data.paidToDate || 0);
    const balance = Number(data.balance || 0);
    const full = totalFees > 0 && balance <= 0 && paidToDate >= totalFees;
    const partial = totalFees > 0 && paidToDate < totalFees && paidToDate > 0;
    const note = full
      ? "This receipt confirms full payment of this fee obligation."
      : partial
        ? "This receipt confirms a partial payment towards this fee obligation."
        : "This receipt confirms payment received and recorded by the finance office.";
    for (const line of wrapText(note, regular, 7.8 * scale, contentWidth)) {
      ensure(11);
      text(line, margin, y, 7.8 * scale, regular, COLORS.muted);
      y -= 10 * scale;
    }
    y -= 3;
  }

  if (data.type === "invoice" && data.notes) {
    const noteLines = wrapText(data.notes, regular, 7.8 * scale, contentWidth - 12);
    ensure(noteLines.length * 10 + 14);
    page.drawRectangle({ x: margin, y: y - noteLines.length * 10 - 8, width: contentWidth, height: noteLines.length * 10 + 10, color: COLORS.paleGold });
    let ny = y - 9;
    for (const line of noteLines) {
      text(line, margin + 6, ny, 7.8 * scale, regular, COLORS.black);
      ny -= 10;
    }
    y -= noteLines.length * 10 + 16;
  }
  if (data.type === "invoice" && data.cancelledAt) {
    for (const line of wrapText(`This invoice was cancelled${data.cancelReason ? `: ${data.cancelReason}` : "."}`, bold, 8 * scale, contentWidth)) {
      ensure(11);
      text(line, margin, y, 8 * scale, bold, COLORS.red);
      y -= 10 * scale;
    }
    y -= 4;
  }

  // ── Institutional acknowledgment / terms ─────────────────────────────────
  const footer: string[] = data.type === "receipt"
    ? [
        "Thank you for supporting your education with AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES.",
        "We are here to Heal, Educate and Empower. Tuition is free; this receipt covers fees and contributions only.",
        "This is an official receipt for a verified payment. System generated; no signature required.",
      ]
    : [
        "Please pay through the school's approved payment channels and quote the invoice number on every payment.",
        "We are here to Heal, Educate and Empower. Tuition is free; this invoice covers approved fees and contributions only.",
        "This invoice is system generated. Only pay through official school channels.",
      ];
  const paragraphs = footer.map((p) => wrapText(p, regular, 7.4 * scale, contentWidth)).flat();
  ensure(paragraphs.length * 9.5 + 8);
  for (const line of paragraphs) {
    text(line, margin, y, 7.4 * scale, regular, COLORS.muted);
    y -= 9.5 * scale;
  }

  // Page footer on every page.
  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i += 1) {
    const p = pages[i];
    const footY = margin - 12;
    p.drawLine({
      start: { x: margin, y: footY + 8 },
      end: { x: width - margin, y: footY + 8 },
      thickness: 0.4,
      color: COLORS.border,
    });
    p.drawText(
      clean(`${institution} · ${data.number} · Page ${i + 1} of ${pages.length}`),
      { x: margin, y: footY, size: 6.5 * scale, font: regular, color: COLORS.muted },
    );
  }

  return await doc.save();
}

export function financePdfFilename(data: Pick<FinanceDocumentData, "type" | "number">): string {
  const number = clean(data.number || data.type).replace(/[^A-Za-z0-9-]/g, "-");
  return `${number || (data.type === "invoice" ? "AOH-INVOICE" : "AOH-RECEIPT")}.pdf`;
}

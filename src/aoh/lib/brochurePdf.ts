// Shared A4 prospectus PDF builder. Runs in the browser (admin panel) and in
// Node (scripts/build-prospectus.mjs), so the admin-published PDF and the
// built-in fallback file use the same layout.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { BrochureBlock, BrochureContent } from "../data/brochureContent";
import type { Program } from "../types";

export interface BrochureImages {
  /** Logo as a PNG or JPEG data URL. */
  logo?: string | null;
  /** Cover photo as a JPEG data URL, already cropped near 178:82. */
  photo?: string | null;
}

export interface BrochureRenderResult {
  bytes: Uint8Array;
  pages: number;
}

const PAGE_W = 210;
const PAGE_H = 297;
const M = 16;
const CW = PAGE_W - M * 2;
const TOP = 25;
const BOTTOM = PAGE_H - 21;
const PHOTO_W = CW;
const PHOTO_H = 82;

const rgb = (hex: string): [number, number, number] => {
  const v = hex.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};
const GREEN_DARK = rgb("#022c22");
const GREEN = rgb("#065f46");
const GOLD = rgb("#d9a441");
const AMBER = rgb("#b45309");
const INK = rgb("#0f172a");
const SLATE = rgb("#475569");
const MUTED = rgb("#64748b");
const LINE = rgb("#e2e8f0");
const SOFT = rgb("#f7f5ee");
const WHITE: [number, number, number] = [255, 255, 255];
const CREAM: [number, number, number] = [244, 235, 214];

type RGB = [number, number, number];

function imageFormat(dataUrl: string): "PNG" | "JPEG" {
  return /^data:image\/jpe?g/i.test(dataUrl) ? "JPEG" : "PNG";
}

function fitBox(boxW: number, boxH: number, imgW: number, imgH: number) {
  const aspect = imgW > 0 && imgH > 0 ? imgW / imgH : 1;
  if (aspect > boxW / boxH) return { w: boxW, h: boxW / aspect };
  return { w: boxH * aspect, h: boxH };
}

export function renderBrochurePdf(content: BrochureContent, images: BrochureImages = {}, programs: Program[] = []): BrochureRenderResult {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: `${content.cover.institution} ${content.cover.school} — ${content.cover.eyebrow}`,
    subject: `${content.cover.eyebrow}: programmes, fees, admissions and student portal`,
    author: `${content.cover.institution} — ${content.cover.school}`,
    creator: `${content.cover.institution} ${content.cover.school}`,
    keywords: `${content.cover.institution}, prospectus, brochure, Liberia, admissions, certificate courses`,
  });

  let y = TOP;

  // ── Text helpers ──────────────────────────────────────────────────────────

  const setFont = (size: number, style = "normal", color: RGB = SLATE, family = "helvetica") => {
    doc.setFont(family, style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
  };

  /** Shrinks a single-line heading until it fits maxW. Returns the final size. */
  const fitSize = (text: string, maxW: number, base: number, style: string) => {
    let size = base;
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    while (size > 6 && doc.getTextWidth(text) > maxW) {
      size -= 0.4;
      doc.setFontSize(size);
    }
    return size;
  };

  /** Splits Markdown-style **bold** and *italic* into styled runs. */
  function inlineRuns(md: string) {
    const parts = String(md).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
    return parts.map((part) => {
      if (part.startsWith("**") && part.endsWith("**")) return { text: part.slice(2, -2), bold: true, italic: false };
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return { text: part.slice(1, -1), bold: false, italic: true };
      return { text: part, bold: false, italic: false };
    });
  }

  const styleOf = (run: { bold: boolean; italic: boolean }) =>
    run.bold ? (run.italic ? "bolditalic" : "bold") : run.italic ? "italic" : "normal";

  interface Piece { text: string; bold: boolean; italic: boolean }
  interface Word { pieces: Piece[]; x: number }
  interface Line { words: Word[]; indent: number }

  function wordWidth(word: { pieces: Piece[] }, size: number) {
    let width = 0;
    for (const piece of word.pieces) {
      doc.setFont("helvetica", styleOf(piece));
      doc.setFontSize(size);
      width += doc.getTextWidth(piece.text);
    }
    return width;
  }

  /** Lays out rich text into lines of positioned words (x is relative to the line start). */
  function layoutRich(md: string, width: number, size: number, firstIndent = 0): Line[] {
    const runs = inlineRuns(md);
    const rawWords: { pieces: Piece[] }[] = [];
    let current: { pieces: Piece[] } | null = null;
    for (const run of runs) {
      for (const ch of run.text) {
        if (/\s/.test(ch)) {
          if (current) {
            rawWords.push(current);
            current = null;
          }
          continue;
        }
        if (!current) current = { pieces: [] };
        const last = current.pieces[current.pieces.length - 1];
        if (last && last.bold === run.bold && last.italic === run.italic) last.text += ch;
        else current.pieces.push({ text: ch, bold: run.bold, italic: run.italic });
      }
    }
    if (current) rawWords.push(current);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    const spaceW = doc.getTextWidth(" ");
    const lines: Line[] = [];
    let line: Word[] = [];
    let x = 0;
    let maxW = width - firstIndent;
    for (const word of rawWords) {
      const w = wordWidth(word, size);
      const gap = line.length ? spaceW : 0;
      if (line.length && x + gap + w > maxW) {
        lines.push({ words: line, indent: lines.length === 0 ? firstIndent : 0 });
        line = [];
        x = 0;
        maxW = width;
      }
      const nextGap = line.length ? spaceW : 0;
      line.push({ ...word, x: x + nextGap });
      x += nextGap + w;
    }
    if (line.length) lines.push({ words: line, indent: lines.length === 0 ? firstIndent : 0 });
    return lines;
  }

  function lineWidth(line: Line, size: number) {
    let max = 0;
    for (const word of line.words) max = Math.max(max, word.x + wordWidth(word, size));
    return max;
  }

  function drawRichLines(
    lines: Line[],
    { x, top, size, color = SLATE, boldColor = INK, lineH, align = "left", width = 0 }: {
      x: number; top: number; size: number; color?: RGB; boldColor?: RGB; lineH: number; align?: "left" | "center"; width?: number;
    },
  ) {
    for (const line of lines) {
      if (top + lineH > BOTTOM) {
        doc.addPage();
        top = TOP;
      }
      const offset = align === "center" ? Math.max(0, (width - lineWidth(line, size)) / 2) : 0;
      for (const word of line.words) {
        let wx = x + offset + line.indent + word.x;
        for (const piece of word.pieces) {
          setFont(size, styleOf(piece), piece.bold ? boldColor : color);
          doc.text(piece.text, wx, top + size * 0.3528 * 0.92);
          wx += doc.getTextWidth(piece.text);
        }
      }
      top += lineH;
    }
    return top;
  }

  /** Draws Markdown-ish rich text at the current y and advances it. */
  function rich(
    md: string,
    { x = M, width = CW, size = 9.7, color = SLATE, boldColor = INK, lineH = 4.9, gap = 3, align = "left", firstIndent = 0 }: {
      x?: number; width?: number; size?: number; color?: RGB; boldColor?: RGB; lineH?: number; gap?: number; align?: "left" | "center"; firstIndent?: number;
    } = {},
  ) {
    const lines = layoutRich(md, width, size, firstIndent);
    y = drawRichLines(lines, { x, top: y, size, color, boldColor, lineH, align, width });
    y += gap;
  }

  function ensureSpace(height: number) {
    if (y + height > BOTTOM) {
      doc.addPage();
      y = TOP;
    }
  }

  function bullet(md: string, { indent = 0, size = 9.7, gap = 1.6 }: { indent?: number; size?: number; gap?: number } = {}) {
    const lineH = 4.9;
    if (y + lineH > BOTTOM) {
      doc.addPage();
      y = TOP;
    }
    const x = M + indent;
    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.circle(x + 1.1, y + 1.55, 0.72, "F");
    const lines = layoutRich(md, CW - indent - 5.2, size);
    y = drawRichLines(lines, { x: x + 5.2, top: y, size, lineH });
    y += gap;
  }

  function numbered(index: number, md: string, { size = 9.7, gap = 2.2 }: { size?: number; gap?: number } = {}) {
    const lineH = 4.9;
    if (y + lineH > BOTTOM) {
      doc.addPage();
      y = TOP;
    }
    doc.setFillColor(AMBER[0], AMBER[1], AMBER[2]);
    doc.circle(M + 2.1, y + 1.65, 2.1, "F");
    setFont(7.6, "bold", WHITE);
    doc.text(String(index), M + 2.1, y + 2.55, { align: "center" });
    const lines = layoutRich(md, CW - 7.5, size);
    y = drawRichLines(lines, { x: M + 7.5, top: y, size, lineH });
    y += gap;
  }

  function h2(number: number, title: string) {
    ensureSpace(52);
    setFont(7.8, "bold", AMBER);
    doc.text(`SECTION ${String(number).padStart(2, "0")}`, M, y + 2.6, { charSpace: 1.7 });
    const size = fitSize(title, CW, 18, "bold");
    setFont(size, "bold", GREEN_DARK);
    doc.text(title, M, y + 10.6);
    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.rect(M, y + 13.4, 24, 1.1, "F");
    y += 20;
  }

  function h3(title: string) {
    ensureSpace(17);
    const size = fitSize(title, CW, 11.2, "bold");
    setFont(size, "bold", GREEN);
    doc.text(title, M, y + 4);
    y += 8.6;
  }

  /** Soft callout with a gold side bar. */
  function callout(title: string, md: string) {
    const size = 9.3;
    const lineH = 4.6;
    const padX = 5;
    const padY = 4.2;
    const lines = layoutRich(md, CW - padX * 2, size);
    const titleH = title ? 5.4 : 0;
    const height = padY * 2 + titleH + lines.length * lineH;
    ensureSpace(height + 2);
    doc.setFillColor(SOFT[0], SOFT[1], SOFT[2]);
    doc.roundedRect(M, y, CW, height, 2.4, 2.4, "F");
    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.roundedRect(M, y, 1.5, height, 0.7, 0.7, "F");
    let top = y + padY;
    if (title) {
      setFont(7.2, "bold", AMBER);
      doc.text(title.toUpperCase(), M + padX, top + 2.3, { charSpace: 1 });
      top += titleH;
    }
    drawRichLines(lines, { x: M + padX, top, size, color: rgb("#3f4a3f"), boldColor: INK, lineH });
    y += height + 5;
  }

  function table(head: string[], rows: string[][], { size = 8.5 }: { size?: number } = {}) {
    const cleanHead = head.map((cell) => String(cell ?? ""));
    if (!cleanHead.some((cell) => cell.trim())) return;
    const cleanRows = (rows ?? [])
      .map((row) => cleanHead.map((_, i) => String(row?.[i] ?? "")))
      .filter((row) => row.some((cell) => cell.trim()));
    const cols = cleanHead.length;
    const auto = cols <= 2 ? [cols === 2 ? 58 : 120] : cols === 3 ? [32, 82, 64] : undefined;
    ensureSpace(34);
    autoTable(doc, {
      startY: y,
      head: [cleanHead],
      body: cleanRows,
      theme: "grid",
      tableWidth: CW,
      margin: { left: M, right: M, top: TOP - 2, bottom: PAGE_H - BOTTOM + 3 },
      styles: {
        font: "helvetica",
        fontSize: size,
        cellPadding: { top: 2.2, right: 2.4, bottom: 2.2, left: 2.4 },
        textColor: SLATE,
        lineColor: LINE,
        lineWidth: 0.15,
        overflow: "linebreak",
        valign: "top",
      },
      headStyles: {
        fillColor: GREEN_DARK,
        textColor: WHITE,
        fontStyle: "bold",
        fontSize: size,
        lineWidth: 0,
        cellPadding: { top: 2.4, right: 2.4, bottom: 2.4, left: 2.4 },
      },
      alternateRowStyles: { fillColor: rgb("#f5f8f6") },
      columnStyles: auto
        ? Object.fromEntries(auto.map((w, i) => [i, { cellWidth: w }]))
        : undefined,
    });
    const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    y = (last?.finalY ?? y) + 6;
  }

  function block(entry: BrochureBlock) {
    switch (entry.type) {
      case "text":
        if (entry.text?.trim()) rich(entry.text);
        break;
      case "subheading":
        if (entry.text?.trim()) h3(entry.text.trim());
        break;
      case "bullets":
        (entry.items ?? []).filter((item) => item.trim()).forEach((item) => bullet(item));
        y += 2.5;
        break;
      case "steps":
        (entry.items ?? []).filter((item) => item.trim()).forEach((item, i) => numbered(i + 1, item));
        y += 2;
        break;
      case "callout":
        callout(entry.title?.trim() ?? "", entry.text ?? "");
        break;
      case "table":
        table(entry.head ?? [], entry.rows ?? []);
        break;
    }
  }

  // ── Cover ─────────────────────────────────────────────────────────────────

  {
    const cover = content.cover;
    doc.setFillColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");

    // Decorative colour fields.
    doc.setFillColor(6, 68, 51);
    doc.circle(196, 8, 46, "F");
    doc.setFillColor(4, 55, 42);
    doc.circle(6, 292, 40, "F");

    // Logo plate.
    if (images.logo) {
      try {
        const props = doc.getImageProperties(images.logo);
        doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
        doc.roundedRect(M, 15, 47, 33, 3.2, 3.2, "F");
        const box = fitBox(39, 27, props.width, props.height);
        doc.addImage(images.logo, imageFormat(images.logo), M + (47 - box.w) / 2, 15 + (33 - box.h) / 2, box.w, box.h);
      } catch {
        /* fall back to the text mark below */
      }
    }
    if (!images.logo) {
      setFont(20, "bold", WHITE);
      doc.text(cover.institution || "AFRICA OF HOPE", M, 34);
    }

    setFont(8.4, "bold", GOLD);
    doc.text(cover.eyebrow, PAGE_W - M, 26, { align: "right" });
    setFont(8, "normal", [173, 200, 188]);
    doc.text(cover.school, PAGE_W - M, 32.4, { align: "right" });

    const instSize = fitSize(cover.institution, CW, 35, "bold");
    setFont(instSize, "bold", WHITE);
    doc.text(cover.institution, M, 67);
    const schoolSize = fitSize(cover.school, CW, 10.4, "bold");
    setFont(schoolSize, "bold", GOLD);
    doc.text(cover.school, M, 77, { charSpace: schoolSize > 9 ? 1.9 : 0.8 });
    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.rect(M, 83, 34, 1.2, "F");

    const titleSize = fitSize(cover.title, CW, 31, "bold");
    setFont(titleSize, "bold", WHITE);
    doc.text(cover.title, M, 101);
    const tagSize = fitSize(cover.tagline, CW, 12, "italic");
    setFont(tagSize, "italic", CREAM);
    doc.text(cover.tagline, M, 111);

    // Cover photo.
    const photoTop = 120;
    if (images.photo) {
      try {
        doc.addImage(images.photo, imageFormat(images.photo), M, photoTop, PHOTO_W, PHOTO_H);
        doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
        doc.setLineWidth(0.5);
        doc.rect(M, photoTop, PHOTO_W, PHOTO_H);
      } catch {
        doc.setFillColor(6, 78, 59);
        doc.rect(M, photoTop, PHOTO_W, PHOTO_H, "F");
      }
    } else {
      doc.setFillColor(6, 78, 59);
      doc.rect(M, photoTop, PHOTO_W, PHOTO_H, "F");
    }

    // At a glance.
    const gsOpacity = (opacity: number) =>
      new (doc as unknown as { GState: new (opts: { opacity: number }) => Parameters<typeof doc.setGState>[0] }).GState({ opacity });
    let fy = 212;
    for (const fact of content.facts) {
      if (!fact.label.trim() && !fact.value.trim()) continue;
      const label = fact.label.toUpperCase();
      setFont(8.3, "bold", [143, 178, 162]);
      doc.text(label, M, fy, { charSpace: 0.8 });
      let valueSize = 9.1;
      setFont(valueSize, "normal", WHITE);
      while (valueSize > 6.2 && doc.getTextWidth(fact.value) > CW - 41) {
        valueSize -= 0.3;
        setFont(valueSize, "normal", WHITE);
      }
      doc.text(fact.value, M + 41, fy);
      doc.setDrawColor(255, 255, 255);
      doc.setGState(gsOpacity(0.14));
      doc.setLineWidth(0.15);
      doc.line(M, fy + 2.4, PAGE_W - M, fy + 2.4);
      doc.setGState(gsOpacity(1));
      fy += 7.4;
    }

    // Apply bar.
    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.roundedRect(M, 268, CW, 12.5, 3, 3, "F");
    const applyLabel = cover.applyLabel.trim();
    const applyText = cover.applyText.trim();
    const applyUrl = /^https:\/\//.test(cover.applyUrl) ? cover.applyUrl : "https://www.africaofhopelr.org/admissions";
    setFont(10.6, "bold", GREEN_DARK);
    const labelW = applyLabel ? doc.getTextWidth(applyLabel) + 2.5 : 0;
    if (applyLabel) doc.text(applyLabel, M + 7, 276.2);
    if (applyText) {
      const linkX = M + 7 + labelW;
      const maxLinkW = CW - 7 - labelW - 5;
      let linkSize = 10.6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(linkSize);
      while (linkSize > 6 && doc.getTextWidth(applyText) > maxLinkW) {
        linkSize -= 0.3;
        doc.setFontSize(linkSize);
      }
      doc.setTextColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
      doc.textWithLink(applyText, linkX, 276.2, { url: applyUrl });
      doc.setDrawColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
      doc.setLineWidth(0.35);
      doc.line(linkX, 277.3, linkX + doc.getTextWidth(applyText), 277.3);
    }

    if (cover.motto.trim()) {
      setFont(7.8, "normal", [158, 190, 176]);
      doc.text(cover.motto, PAGE_W / 2, 289, { align: "center" });
    }
  }

  // ── Page 2+: Prospectus body ──────────────────────────────────────────────

  doc.addPage();
  y = TOP;

  content.sections.forEach((section, index) => {
    h2(index + 1, section.title);
    (section.blocks ?? []).forEach((entry) => block(entry));
    if (index < content.sections.length - 1) y += 2;
  });

  // ── Database-driven programme catalogue ────────────────────────────────────
  const publishedPrograms = (programs ?? []).filter((p) => p.published !== false);
  if (publishedPrograms.length) {
    const sectionNumber = content.sections.length + 1;
    h2(sectionNumber, "Complete current programme catalogue");
    rich("Every programme below is taken directly from the school's live database. Names, durations, registration packages, learning arrangements and entry requirements reflect the latest approved information.", { size: 9, color: SLATE, gap: 4 });
    const groups = new Map<string, Program[]>();
    publishedPrograms.forEach((p) => {
      const key = p.programmeCategory || p.category || "General";
      groups.set(key, [...(groups.get(key) ?? []), p]);
    });
    Array.from(groups.entries()).forEach(([groupName, items]) => {
      h3(groupName);
      items.forEach((p) => {
        ensureSpace(24);
        setFont(10.2, "bold", GREEN_DARK);
        doc.text(p.title, M, y + 3.6);
        y += 5.2;
        const duration = p.durationDays ? `${p.durationDays} days` : `${p.durationWeeks} weeks`;
        const modes = [
          ...(p.deliveryModes ?? []).map((m) =>
            m === "online" ? "Cohort-Based Learning (Online)" : m === "onsite" ? "Physical On-Site Training" : "Cohort-Based Learning (Blended)",
          ),
          ...(p.selfPacedEnabled ? ["Self-Paced Learning"] : []),
        ].join(", ");
        rich(`**Duration:** ${duration}  ·  **Registration:** US$${p.registrationFee ?? p.tuition ?? 0}  ·  **Award:** ${p.certification || "Certificate on completion"}${modes ? `  ·  **Learning modes:** ${modes}` : ""}`, { size: 8.8, color: SLATE, gap: 1.6 });
        if (p.description?.trim()) rich(p.description, { size: 8.8, color: SLATE, gap: 1.6 });
        if (p.entryRequirements?.trim()) rich(`**Entry requirements:** ${p.entryRequirements}`, { size: 8.4, color: MUTED, gap: 2.4 });
      });
    });
  }

  // Final call to action panel.
  const closing = content.closing;
  if (closing.title.trim() || closing.text.trim() || closing.linkText.trim()) {
    const ctaH = 46;
    ensureSpace(ctaH + 6);
    const ctaTop = y;
    doc.setFillColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
    doc.roundedRect(M, ctaTop, CW, ctaH, 3.4, 3.4, "F");
    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.rect(M, ctaTop, 1.8, ctaH, "F");
    if (closing.title.trim()) {
      const size = fitSize(closing.title, CW - 16, 15.5, "bold");
      setFont(size, "bold", WHITE);
      doc.text(closing.title, M + 8, ctaTop + 11.5);
    }
    if (closing.text.trim()) {
      const size = fitSize(closing.text, CW - 16, 9.4, "normal");
      setFont(size, "normal", CREAM);
      doc.text(closing.text, M + 8, ctaTop + 18.5);
    }
    if (closing.linkText.trim()) {
      const url = /^https:\/\//.test(closing.linkUrl) ? closing.linkUrl : applyUrlSafe(content);
      let size = 10.4;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(size);
      while (size > 6 && doc.getTextWidth(closing.linkText) > CW - 16) {
        size -= 0.3;
        doc.setFontSize(size);
      }
      setFont(size, "bold", GOLD);
      doc.textWithLink(closing.linkText, M + 8, ctaTop + 26.5, { url });
    }
    if (closing.contact.trim()) {
      const size = fitSize(closing.contact, CW - 16, 8.8, "normal");
      setFont(size, "normal", [198, 216, 206]);
      doc.text(closing.contact, M + 8, ctaTop + 33.5);
    }
    if (closing.note.trim()) {
      const size = fitSize(closing.note, CW - 16, 8.8, "normal");
      setFont(size, "normal", [198, 216, 206]);
      doc.text(closing.note, M + 8, ctaTop + 39.5);
    }
    y = ctaTop + ctaH + 6;
  }

  if (content.disclaimer.trim()) {
    rich(content.disclaimer, { size: 7.9, color: MUTED, lineH: 4.1, gap: 0 });
  }

  // ── Header and footer on every content page ──────────────────────────────

  const totalPages = doc.getNumberOfPages();
  for (let page = 2; page <= totalPages; page += 1) {
    doc.setPage(page);

    doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.rect(M, 10.2, 2.4, 2.4, "F");
    setFont(7.6, "bold", GREEN_DARK);
    const brandLabel = content.pageHeader.brand;
    doc.text(brandLabel, M + 4.4, 12.3, { charSpace: 0.5 });
    const brandEnd = M + 4.4 + doc.getTextWidth(brandLabel) + 0.5 * brandLabel.length + 2.4;
    setFont(7.6, "normal", MUTED);
    doc.text(content.pageHeader.school, brandEnd, 12.3);
    setFont(7.6, "bold", AMBER);
    doc.text(content.pageHeader.label, PAGE_W - M, 12.3, { align: "right" });
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.25);
    doc.line(M, 15.4, PAGE_W - M, 15.4);

    doc.line(M, PAGE_H - 15, PAGE_W - M, PAGE_H - 15);
    setFont(7.2, "normal", MUTED);
    doc.text(content.pageFooter, M, PAGE_H - 10.2);
    doc.text(`Page ${page} of ${totalPages}`, PAGE_W - M, PAGE_H - 10.2, { align: "right" });
  }

  const bytes = new Uint8Array(doc.output("arraybuffer"));
  return { bytes, pages: totalPages };
}

function applyUrlSafe(content: BrochureContent): string {
  const url = content.cover.applyUrl;
  return /^https:\/\//.test(url) ? url : "https://www.africaofhopelr.org/admissions";
}

import { jsPDF } from "jspdf";
import type {
  ProfileBlock,
  ProfileChartBlock,
  ProfileDesign,
  ProfileDocument,
  ProfileExportSettings,
  ProfileGalleryBlock,
  ProfileImageBlock,
  ProfileOrgChartBlock,
  ProfilePage,
  ProfileSection,
  ProfileTableBlock,
} from "./institutionalProfileTypes";
import { croppedProfileImage, loadProfileImage, type LoadedProfileImage } from "./institutionalProfileMedia";
import type { ProfileDataBundle } from "./institutionalProfileTypes";

type RGB = [number, number, number];
const hex = (value: string, fallback = "#16803C"): RGB => {
  const raw = /^#?[0-9a-f]{3,8}$/i.test((value || "").trim()) ? value.trim().replace("#", "") : fallback.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [22, 128, 60];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const WHITE: RGB = [255, 255, 255];
const PALETTE = ["#16803C", "#D4AF37", "#2D6A4F", "#8A6D3B", "#4C956C", "#B08968", "#6B9080"];

const pdfFamily = (font: string) => (/georgia|times|garamond/i.test(font) ? "times" : "helvetica");

interface Seg { text: string; bold: boolean; italic: boolean; link?: string; br?: boolean }

function parseInline(text: string): Seg[] {
  const value = String(text ?? "");
  const out: Seg[] = [];
  const linkRe = /\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:|\/)[^\s)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const addPlain = (chunk: string) => {
    const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
    let p = 0;
    let mm: RegExpExecArray | null;
    const push = (t: string, bold = false, italic = false) => {
      const lines = t.split("\n");
      lines.forEach((line, i) => {
        if (i > 0) out.push({ text: "", bold: false, italic: false, br: true });
        if (line) out.push({ text: line, bold, italic });
      });
    };
    while ((mm = re.exec(chunk))) {
      if (mm.index > p) push(chunk.slice(p, mm.index));
      if (mm[1] !== undefined) push(mm[1], true, false);
      else if (mm[2] !== undefined) push(mm[2], false, true);
      p = mm.index + mm[0].length;
    }
    if (p < chunk.length) push(chunk.slice(p));
  };
  while ((m = linkRe.exec(value))) {
    if (m.index > last) addPlain(value.slice(last, m.index));
    const label = m[1];
    const lines = label.split("\n");
    lines.forEach((line, i) => {
      if (i > 0) out.push({ text: "", bold: false, italic: false, br: true });
      out.push({ text: line, bold: true, italic: false, link: m![2] });
    });
    last = m.index + m[0].length;
  }
  if (last < value.length) addPlain(value.slice(last));
  return out;
}

function plainText(text: string): string {
  return String(text ?? "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");
}

function wrapLines(doc: jsPDF, text: string, width: number, size: number, family: string, style: "normal" | "bold" | "italic" | "bolditalic"): string[] {
  doc.setFont(family, style);
  doc.setFontSize(size);
  return doc.splitTextToSize(plainText(text || ""), width) as string[];
}

export interface ProfilePdfResult {
  bytes: Uint8Array;
  fileName: string;
  pageCount: number;
}

export async function generateInstitutionalProfilePdf(bundle: ProfileDataBundle): Promise<ProfilePdfResult> {
  const { document: profile, design, settings } = bundle;
  // Widescreen 16:9 slide deck: 320 mm × 180 mm.
  const PAGE_W = 320;
  const PAGE_H = 180;
  const margins = {
    top: Math.max(10, Math.min(45, design.margins?.top ?? 18)),
    right: Math.max(10, Math.min(35, design.margins?.right ?? 16)),
    bottom: Math.max(10, Math.min(45, design.margins?.bottom ?? 18)),
    left: Math.max(10, Math.min(35, design.margins?.left ?? 16)),
  };
  const contentW = PAGE_W - margins.left - margins.right;
  // Active block column. Split slides narrow this while text runs on the left.
  let colX = margins.left;
  let colW = contentW;
  const primary = hex(design.colors.primary);
  const accent = hex(design.colors.accent);
  const dark = hex(design.colors.dark, "#0B2417");
  const ink = hex(design.colors.ink, "#1F2937");
  const muted = hex(design.colors.muted, "#5B6B62");
  const paper = hex(design.colors.paper, "#FFFFFF");
  const headingFam = pdfFamily(design.headingFont);
  const bodyFam = pdfFamily(design.bodyFont);
  const bodySize = Math.max(8, Math.min(15, design.bodyFontSize || 10.5));
  const hScale = Math.max(0.8, Math.min(1.4, design.headingScale || 1));
  const palette = PALETTE.map((c) => hex(c));

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [320, 180], compress: true });
  doc.setProperties({
    title: bundle.title || profile.meta.title,
    subject: `${profile.meta.institutionName} — ${profile.meta.title}`,
    author: profile.meta.institutionName,
    creator: profile.meta.institutionName,
    keywords: `${profile.meta.institutionName}, institutional profile, ${profile.meta.title}`,
  });

  const logo = design.logoUrl ? await loadProfileImage(design.logoUrl) : null;
  const bodyFont = (style: "normal" | "bold" | "italic" | "bolditalic", size: number, color: RGB = ink, family = bodyFam) => {
    doc.setFont(family, style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
  };
  const setOpacity = (opacity: number) => {
    try {
      const anyDoc = doc as unknown as { GState?: new (o: { opacity: number }) => unknown; setGState?: (s: unknown) => void };
      if (anyDoc.GState && anyDoc.setGState) anyDoc.setGState(new anyDoc.GState({ opacity }));
    } catch {
      /* opacity is optional */
    }
  };

  const contentPages: { page: ProfilePage; title: string; pageNumber: number }[] = [];
  const numberedPageIndexes: number[] = [];
  let showHeader = design.showHeader && settings.includeHeaderFooter;
  let showFooter = design.showFooter && settings.includeHeaderFooter;
  let showPageNumbers = design.showPageNumbers && settings.includePageNumbers;
  let contentTop = margins.top;
  let contentBottom = PAGE_H - margins.bottom;
  let y = contentTop;
  let currentPage: ProfilePage | null = null;

  const drawChrome = () => {
    if (showHeader) {
      if (logo) {
        const fmt = logo.mime === "image/jpeg" ? "JPEG" : "PNG";
        const h = Math.min(7, margins.top - 3);
        const w = Math.min(18, h * (logo.width / Math.max(1, logo.height)));
        try { doc.addImage(logo.dataUrl, fmt, margins.left, Math.max(2, (margins.top - h) / 2), w, h); } catch { /* ignore */ }
      }
      bodyFont("bold", 6.8, muted);
      const textX = logo ? margins.left + 20 : margins.left;
      doc.text(plainText(design.headerText || profile.meta.institutionName).toUpperCase(), textX, Math.max(7, margins.top - 5), { maxWidth: contentW - (textX - margins.left) });
      doc.setDrawColor(mix(primary, WHITE, 0.75)[0], mix(primary, WHITE, 0.75)[1], mix(primary, WHITE, 0.75)[2]);
      doc.setLineWidth(0.25);
      doc.line(margins.left, Math.max(9, margins.top - 2), PAGE_W - margins.right, Math.max(9, margins.top - 2));
      contentTop = Math.max(margins.top + 2, 15);
    } else {
      contentTop = margins.top;
    }
    if (showFooter) {
      const lineY = PAGE_H - Math.max(11, margins.bottom - 4);
      doc.setDrawColor(mix(primary, WHITE, 0.75)[0], mix(primary, WHITE, 0.75)[1], mix(primary, WHITE, 0.75)[2]);
      doc.setLineWidth(0.25);
      doc.line(margins.left, lineY, PAGE_W - margins.right, lineY);
      bodyFont("normal", 6.6, muted);
      doc.text(plainText(design.footerText || profile.meta.institutionName), margins.left, Math.min(PAGE_H - 5, lineY + 3.6), { maxWidth: contentW * 0.82 });
      contentBottom = lineY - 3;
    } else {
      contentBottom = PAGE_H - margins.bottom;
    }
    y = contentTop;
  };

  const paintPageBackground = async (page: ProfilePage | null) => {
    const bg = hex(page?.background || design.pageBackground || "#FFFFFF", "#FFFFFF");
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
    const bgUrl = page?.backgroundImage || "";
    if (bgUrl) {
      const img = await loadProfileImage(bgUrl);
      if (img) {
        const cropped = await croppedProfileImage(img, PAGE_W / PAGE_H, 50, 50, 100);
        setOpacity(0.16);
        try { doc.addImage(cropped.dataUrl, cropped.mime === "image/jpeg" ? "JPEG" : "PNG", 0, 0, PAGE_W, PAGE_H); } catch { /* ignore */ }
        setOpacity(1);
        doc.setFillColor(bg[0], bg[1], bg[2]);
      }
    }
  };

  const beginPage = async (page: ProfilePage) => {
    currentPage = page;
    showHeader = (design.showHeader && settings.includeHeaderFooter) && page.showHeader !== false;
    showFooter = (design.showFooter && settings.includeHeaderFooter) && page.showFooter !== false;
    await paintPageBackground(page);
    drawChrome();
    numberedPageIndexes.push(doc.getNumberOfPages());
  };

  const newContentPage = async (page: ProfilePage, first = false) => {
    if (!first) doc.addPage();
    await beginPage(page);
  };

  const ensureSpace = async (needed: number) => {
    if (y + needed <= contentBottom) return;
    if (!currentPage) return;
    await newContentPage(currentPage, false);
  };

  // ── Cover page ────────────────────────────────────────────────────────────────
  const coverPage = profile.pages.find((p) => p.layout === "cover");
  const useCover = settings.includeCover !== false && Boolean(coverPage) && !coverPage?.hidden;
  if (useCover) {
    doc.setFillColor(dark[0], dark[1], dark[2]);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
    const coverImgUrl = design.cover.backgroundImage || profile.meta.coverImage;
    if (coverImgUrl) {
      const img = await loadProfileImage(coverImgUrl);
      if (img) {
        const cropped = await croppedProfileImage(img, PAGE_W / PAGE_H, 50, 50, 100);
        try { doc.addImage(cropped.dataUrl, cropped.mime === "image/jpeg" ? "JPEG" : "PNG", 0, 0, PAGE_W, PAGE_H); } catch { /* ignore */ }
      }
    }
    setOpacity(Math.min(0.96, Math.max(0.35, (design.cover.overlay ?? 76) / 100)));
    doc.setFillColor(dark[0], dark[1], dark[2]);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
    setOpacity(1);
    // Ambassador portrait on the cover (name + role caption below the photo).
    const ambassadorUrl = profile.meta.ambassadorImage?.trim() || "";
    const ambassadorImg = ambassadorUrl ? await loadProfileImage(ambassadorUrl) : null;
    const hasAmbassador = Boolean(ambassadorImg || profile.meta.ambassadorName);
    if (ambassadorImg) {
      const ampW = 38;
      const ampH = ampW * 4 / 3;
      const ax = PAGE_W - margins.right - ampW - 2;
      const ay = PAGE_H - 46 - ampH;
      const cropped = await croppedProfileImage(ambassadorImg, 3 / 4, 50, 18, 100);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(ax - 1.4, ay - 1.4, ampW + 2.8, ampH + 2.8, 2, 2, "F");
      try { doc.addImage(cropped.dataUrl, cropped.mime === "image/jpeg" ? "JPEG" : "PNG", ax, ay, ampW, ampH); } catch { /* ignore */ }
      doc.setFillColor(accent[0], accent[1], accent[2]);
      doc.roundedRect(ax - 1.4, ay - 1.4, ampW + 2.8, ampH + 2.8, 2, 2, "D");
    }
    if (profile.meta.ambassadorName) {
      const ampW = 38;
      const ampH = ampW * 4 / 3;
      const ax = PAGE_W - margins.right - ampW - 2;
      const ay = PAGE_H - 46 - ampH;
      doc.setTextColor(255, 255, 255);
      doc.setFont(headingFam, "bold");
      doc.setFontSize(6.6);
      const ambName = doc.splitTextToSize(profile.meta.ambassadorName, ampW + 8) as string[];
      doc.text(ambName, ax + ampW / 2, ay + ampH + 5.2, { align: "center" });
      if (profile.meta.ambassadorTitle) {
        doc.setFont(bodyFam, "normal");
        doc.setFontSize(4.6);
        const ambTitle = doc.splitTextToSize(profile.meta.ambassadorTitle.toUpperCase(), ampW + 8) as string[];
        doc.setTextColor(accent[0], accent[1], accent[2]);
        doc.text(ambTitle, ax + ampW / 2, ay + ampH + 5.2 + ambName.length * 2.6 + 1.2, { align: "center" });
      }
    }
    const textCx = hasAmbassador ? PAGE_W * 0.39 : PAGE_W / 2;
    const textMaxW = hasAmbassador ? contentW * 0.6 : contentW;
    // Decorative primary band + gold rule
    doc.setFillColor(primary[0], primary[1], primary[2]);
    doc.triangle(0, PAGE_H, 0, PAGE_H - 52, 86, PAGE_H, "F");
    setOpacity(0.75);
    doc.triangle(0, PAGE_H, 0, PAGE_H - 52, 86, PAGE_H, "F");
    setOpacity(1);
    if (design.cover.style === "framed") {
      doc.setDrawColor(accent[0], accent[1], accent[2]);
      doc.setLineWidth(0.5);
      doc.rect(9, 9, PAGE_W - 18, PAGE_H - 18);
    }
    let coverY = 20;
    if (logo) {
      const card = 30;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(18, coverY, card, card, 3, 3, "F");
      const fmt = logo.mime === "image/jpeg" ? "JPEG" : "PNG";
      const ratio = Math.min((card - 6) / logo.width, (card - 6) / logo.height);
      const w = logo.width * ratio;
      const h = logo.height * ratio;
      try { doc.addImage(logo.dataUrl, fmt, 18 + (card - w) / 2, coverY + (card - h) / 2, w, h); } catch { /* ignore */ }
      coverY += card + 7;
    }
    doc.setTextColor(255, 255, 255);
    doc.setFont(bodyFam, "bold");
    doc.setFontSize(11.5);
    const instLines = doc.splitTextToSize(profile.meta.institutionName.toUpperCase(), textMaxW) as string[];
    doc.text(instLines, textCx, coverY + 4, { align: "center", charSpace: 0.6 });
    coverY += instLines.length * 5 + 3;
    if (profile.meta.tagline) {
      bodyFont("italic", 9.5, hex("#F5E6B8", "#F5E6B8"), headingFam);
      const tagline = doc.splitTextToSize(profile.meta.tagline, textMaxW * 0.9) as string[];
      doc.text(tagline, textCx, coverY + 3, { align: "center" });
      coverY += tagline.length * 4.2 + 3;
    }
    // Main title block
    let titleSize = 34;
    doc.setFont(headingFam, "bold");
    const maxTitleW = textMaxW * 0.9;
    while (titleSize > 18) {
      doc.setFontSize(titleSize);
      if (doc.getTextWidth(profile.meta.title) <= maxTitleW) break;
      titleSize -= 2;
    }
    const titleY = Math.max(coverY + 25, PAGE_H * 0.42);
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(textCx - 12, titleY - 16, 24, 1.4, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont(headingFam, "bold");
    doc.setFontSize(titleSize);
    const titleLines = doc.splitTextToSize(profile.meta.title, maxTitleW) as string[];
    doc.text(titleLines, textCx, titleY, { align: "center" });
    let afterTitle = titleY + titleLines.length * (titleSize * 0.42) + 2;
    if (profile.meta.subtitle) {
      bodyFont("italic", 13, hex("#F5E6B8", "#F5E6B8"), headingFam);
      const sub = doc.splitTextToSize(profile.meta.subtitle, textMaxW * 0.86) as string[];
      doc.text(sub, textCx, afterTitle + 4, { align: "center" });
      afterTitle += sub.length * 6 + 3;
    }
    if (profile.meta.intro) {
      bodyFont("normal", 9.2, hex("#E8F0EA", "#E8F0EA"));
      const intro = doc.splitTextToSize(profile.meta.intro, textMaxW * 0.8) as string[];
      doc.text(intro, textCx, afterTitle + 8, { align: "center" });
    }
    // Bottom line
    const bottomY = PAGE_H - 22;
    doc.setDrawColor(accent[0], accent[1], accent[2]);
    doc.setLineWidth(0.4);
    doc.line(22, bottomY - 6, PAGE_W - 22, bottomY - 6);
    bodyFont("normal", 7.6, hex("#E8F0EA", "#E8F0EA"));
    const bottomParts = [profile.meta.edition, profile.meta.website].filter(Boolean);
    doc.text(bottomParts.join("  ·  "), PAGE_W / 2, bottomY, { align: "center" });
    const addr = doc.splitTextToSize(profile.meta.address || "", contentW * 0.8) as string[];
    if (addr.length) doc.text(addr, PAGE_W / 2, bottomY + 5, { align: "center" });
  }

  // ── Content renderer helpers ──────────────────────────────────────────────────
  const drawRich = async (
    text: string,
    opts: {
      size?: number;
      color?: RGB;
      bold?: boolean;
      italic?: boolean;
      family?: string;
      align?: "left" | "center" | "right" | "justify";
      width?: number;
      x?: number;
      lineFactor?: number;
    } = {},
  ) => {
    const size = opts.size ?? bodySize;
    const family = opts.family ?? bodyFam;
    const color = opts.color ?? ink;
    const align = opts.align ?? "left";
    const maxW = opts.width ?? colW;
    const x0 = opts.x ?? colX;
    const lineH = size * 0.3528 * (opts.lineFactor ?? 1.38);
    const segs = parseInline(text || "");
    interface Word { text: string; bold: boolean; italic: boolean; link?: string }
    const words: (Word | "br")[] = [];
    for (const seg of segs) {
      if (seg.br) { words.push("br"); continue; }
      const parts = seg.text.split(/(\s+)/).filter((s) => s.length > 0);
      for (const part of parts) {
        if (/^\s+$/.test(part)) continue;
        words.push({ text: part, bold: seg.bold || Boolean(opts.bold), italic: seg.italic || Boolean(opts.italic), link: seg.link });
      }
    }
    const styleFor = (w: Word) => (w.bold && w.italic ? "bolditalic" : w.bold ? "bold" : w.italic ? "italic" : "normal");
    const space = (() => {
      doc.setFont(family, opts.bold ? "bold" : "normal");
      doc.setFontSize(size);
      return doc.getTextWidth(" ");
    })();
    const measure = (w: Word) => {
      doc.setFont(family, styleFor(w));
      doc.setFontSize(size);
      return doc.getTextWidth(w.text);
    };
    const lines: { words: Word[]; width: number }[] = [];
    let line: Word[] = [];
    let lineW = 0;
    const pushLine = () => {
      if (line.length) lines.push({ words: line, width: lineW });
      line = [];
      lineW = 0;
    };
    for (const token of words) {
      if (token === "br") { pushLine(); continue; }
      const w = measure(token);
      const nextW = line.length ? lineW + space + w : w;
      if (line.length && nextW > maxW) {
        pushLine();
        line = [token];
        lineW = w;
      } else {
        line.push(token);
        lineW = nextW;
      }
    }
    pushLine();
    if (!lines.length) return;
    for (const current of lines) {
      await ensureSpace(lineH);
      let cursor = x0;
      if (align === "center") cursor = x0 + (maxW - current.width) / 2;
      else if (align === "right") cursor = x0 + maxW - current.width;
      const baseline = y + size * 0.3528 * 0.86;
      for (let i = 0; i < current.words.length; i += 1) {
        const word = current.words[i];
        if (i > 0) cursor += space;
        const style = styleFor(word);
        doc.setFont(family, style);
        doc.setFontSize(size);
        doc.setTextColor(color[0], color[1], color[2]);
        doc.text(word.text, cursor, baseline);
        if (word.link) {
          try { doc.link(cursor - 0.4, baseline - size * 0.3, measure(word) + 0.8, size * 0.42, { url: word.link }); } catch { /* ignore */ }
        }
        cursor += measure(word);
      }
      y += lineH;
    }
  };

  const bandTitle = async (page: ProfilePage, pageIndex: number) => {
    const visible = page.sections.filter((s) => s.visible);
    const first = visible[0];
    if (!first || first.key === "cover") return;
    bodyFont("bold", bodySize * 0.76, accent, bodyFam);
    await ensureSpace(12);
    doc.text(String(pageIndex + 1).padStart(2, "0"), margins.left, y + 2.2, { charSpace: 0.4 });
    doc.setDrawColor(accent[0], accent[1], accent[2]);
    doc.setLineWidth(0.4);
    doc.line(margins.left, y + 3.6, margins.left + 9, y + 3.6);
    y += 6;
    await drawRich(first.title, { size: 21 * hScale, color: primary, bold: true, family: headingFam, lineFactor: 1.12 });
    if (first.subtitle) await drawRich(first.subtitle, { size: bodySize * 0.95, color: muted, italic: true, lineFactor: 1.3 });
    y += 3;
  };

  const drawList = async (block: Extract<ProfileBlock, { type: "list" }>) => {
    for (let i = 0; i < block.items.length; i += 1) {
      const marker = block.ordered ? `${i + 1}.` : "•";
      bodyFont("bold", bodySize, primary);
      await ensureSpace(bodySize * 0.5);
      doc.text(marker, colX, y + bodySize * 0.3528 * 0.86);
      await drawRich(block.items[i], { x: colX + 6, width: colW - 6, lineFactor: 1.35 });
      y += 1.2;
    }
  };

  const drawImageBlock = async (block: ProfileImageBlock, opts: { maxH?: number } = {}) => {
    if (!block.url) return;
    const img = await loadProfileImage(block.url);
    if (!img) return;
    const widthPct = Math.max(15, Math.min(100, block.widthPercent || 100));
    const boxW = (colW * widthPct) / 100;
    const maxH = opts.maxH ?? Math.min(115, Math.max(45, (contentBottom - contentTop) * 0.55));
    const align = block.align || "center";
    const x = align === "center" ? colX + (colW - boxW) / 2 : align === "right" ? colX + colW - boxW : colX;
    let drawW = boxW;
    let drawH = 0;
    let source = img;
    if (block.fit === "contain") {
      drawH = Math.min(maxH, Math.max(45, boxW * 0.68));
      const ratio = Math.min(boxW / img.width, drawH / img.height);
      drawW = img.width * ratio;
      drawH = img.height * ratio;
    } else {
      drawH = Math.min(maxH, Math.max(35, boxW * 0.68));
      source = await croppedProfileImage(img, boxW / drawH, block.positionX ?? 50, block.positionY ?? 50, block.zoom ?? 100);
    }
    const captionH = block.caption ? 7 : 0;
    await ensureSpace(drawH + captionH + 3);
    try {
      doc.addImage(source.dataUrl, source.mime === "image/jpeg" ? "JPEG" : "PNG", x, y, drawW, drawH);
    } catch { /* ignore bad image */ }
    y += drawH + 2;
    if (block.caption) {
      await drawRich(block.caption, { size: bodySize * 0.76, color: muted, align: "center", width: colW });
    }
    y += 2;
  };

  const drawGallery = async (block: ProfileGalleryBlock) => {
    const images = block.images.filter((im) => im.url);
    if (!images.length) return;
    const cols = block.columns === 3 ? 3 : 2;
    const gap = 3.5;
    const cellW = (colW - gap * (cols - 1)) / cols;
    const cellH = Math.min(58, cellW * 0.68);
    for (let i = 0; i < images.length; i += cols) {
      const row = images.slice(i, i + cols);
      const rowH = cellH + (row.some((im) => im.caption) ? 8 : 0);
      await ensureSpace(rowH + gap);
      for (let c = 0; c < row.length; c += 1) {
        const asset = row[c];
        const img = await loadProfileImage(asset.url);
        if (!img) continue;
        const cropped = await croppedProfileImage(img, cellW / cellH, asset.positionX ?? 50, asset.positionY ?? 50, asset.zoom ?? 100);
        const x = colX + c * (cellW + gap);
        try { doc.addImage(cropped.dataUrl, cropped.mime === "image/jpeg" ? "JPEG" : "PNG", x, y, cellW, cellH); } catch { /* ignore */ }
        if (asset.caption) {
          bodyFont("normal", bodySize * 0.72, muted);
          const cap = doc.splitTextToSize(plainText(asset.caption), cellW) as string[];
          doc.text(cap.slice(0, 2), x + cellW / 2, y + cellH + 3.4, { align: "center" });
        }
      }
      y += rowH + gap;
    }
    if (block.caption) await drawRich(block.caption, { size: bodySize * 0.76, color: muted });
    y += 1.5;
  };

  const drawTable = async (block: ProfileTableBlock) => {
    const headers = block.headers.length ? block.headers : [""];
    const colCount = headers.length;
    const widths = colCount === 2 ? [colW * 0.32, colW * 0.68] : Array.from({ length: colCount }, () => colW / colCount);
    const size = Math.max(7, bodySize * 0.82);
    const lineH = size * 0.3528 * 1.28;
    const pad = 2;
    const drawRow = (cells: string[], isHeader: boolean, striped: boolean) => {
      const wrapped = cells.map((cell, c) => wrapLines(doc, cell, widths[c] - pad * 2, size, bodyFam, isHeader ? "bold" : "normal"));
      const maxLines = Math.max(1, ...wrapped.map((l) => l.length));
      const rowH = maxLines * lineH + pad * 2;
      if (y + rowH > contentBottom) return rowH + 1;
      doc.setFillColor(isHeader ? primary[0] : striped ? mix(primary, WHITE, 0.93)[0] : WHITE[0], isHeader ? primary[1] : striped ? mix(primary, WHITE, 0.93)[1] : WHITE[1], isHeader ? primary[2] : striped ? mix(primary, WHITE, 0.93)[2] : WHITE[2]);
      doc.rect(colX, y, colW, rowH, "F");
      doc.setDrawColor(mix(primary, WHITE, 0.72)[0], mix(primary, WHITE, 0.72)[1], mix(primary, WHITE, 0.72)[2]);
      doc.setLineWidth(0.15);
      doc.rect(colX, y, colW, rowH);
      let x = colX;
      for (let c = 0; c < colCount; c += 1) {
        if (c > 0) doc.line(x, y, x, y + rowH);
        bodyFont(isHeader ? "bold" : "normal", size, isHeader ? WHITE : ink);
        const lines = wrapped[c] || [""];
        lines.forEach((line, li) => doc.text(line, x + pad, y + pad + size * 0.3528 * 0.85 + li * lineH));
        x += widths[c];
      }
      return rowH;
    };
    await ensureSpace(18);
    let rowH = drawRow(headers, true, false);
    if (y + rowH > contentBottom) { /* header too tall: still draw */ }
    y += rowH;
    for (let r = 0; r < block.rows.length; r += 1) {
      const row = block.rows[r];
      let h = drawRow(headers.map((_, c) => row[c] ?? ""), false, Boolean(block.striped) && r % 2 === 1);
      if (y + h > contentBottom) {
        await newContentPage(currentPage!, false);
        h = drawRow(headers, true, false);
        y = contentTop;
        // Redraw current row on the fresh page
        h = drawRow(headers.map((_, c) => row[c] ?? ""), false, Boolean(block.striped) && r % 2 === 1);
      }
      y += h;
    }
    y += 2;
    if (block.caption) await drawRich(block.caption, { size: bodySize * 0.74, color: muted });
    y += 2;
  };

  const drawChart = async (block: ProfileChartBlock) => {
    const values = block.values.map((v) => (Number.isFinite(v) ? v : 0));
    const max = Math.max(1, ...values);
    const total = values.reduce((sum, v) => sum + Math.max(0, v), 0) || 1;
    const chartH = 46;
    await ensureSpace(chartH + 16);
    if (block.title) {
      await drawRich(block.title, { size: bodySize * 0.94, color: dark, bold: true });
      y += 1;
    }
    const startY = y;
    if (block.chartType === "pie" || block.chartType === "donut") {
      const cx = colX + 25;
      const cy = startY + chartH / 2;
      const radius = 19;
      let angle = -Math.PI / 2;
      values.forEach((v, i) => {
        const sweep = (Math.max(0, v) / total) * Math.PI * 2;
        if (sweep <= 0.0001) return;
        const steps = Math.max(4, Math.ceil((sweep / (Math.PI * 2)) * 48));
        const rel: [number, number][] = [[0, 0]];
        for (let s = 0; s <= steps; s += 1) {
          const a = angle + (sweep * s) / steps;
          rel.push([Math.cos(a) * radius, Math.sin(a) * radius]);
        }
        const color = palette[i % palette.length];
        doc.setFillColor(color[0], color[1], color[2]);
        try { doc.lines(rel, cx, cy, [1, 1], "F", true); } catch { /* ignore */ }
        angle += sweep;
      });
      if (block.chartType === "donut") {
        doc.setFillColor(paper[0], paper[1], paper[2]);
        doc.circle(cx, cy, 10, "F");
      }
      let ly = startY + 7;
      const legendX = colX + 56;
      block.labels.forEach((label, i) => {
        if (ly > contentBottom - 4) return;
        const color = palette[i % palette.length];
        doc.setFillColor(color[0], color[1], color[2]);
        doc.rect(legendX, ly - 2.4, 3, 3, "F");
        bodyFont("normal", bodySize * 0.78, ink);
        doc.text(`${plainText(label)} — ${values[i] ?? 0} (${Math.round(((values[i] ?? 0) / total) * 100)}%)`, legendX + 5, ly);
        ly += 4.4;
      });
      y = startY + chartH + 3;
    } else if (block.chartType === "line") {
      const plotX = colX + 7;
      const plotY = startY + 3;
      const plotW = colW - 10;
      const plotH = chartH - 10;
      doc.setDrawColor(mix(muted, WHITE, 0.5)[0], mix(muted, WHITE, 0.5)[1], mix(muted, WHITE, 0.5)[2]);
      doc.setLineWidth(0.2);
      doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);
      doc.line(plotX, plotY, plotX, plotY + plotH);
      const points = values.map((v, i) => ({
        x: plotX + (values.length > 1 ? (i / (values.length - 1)) * plotW : plotW / 2),
        y: plotY + plotH - (Math.max(0, v) / max) * plotH,
      }));
      doc.setDrawColor(primary[0], primary[1], primary[2]);
      doc.setLineWidth(0.6);
      for (let i = 1; i < points.length; i += 1) doc.line(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
      points.forEach((p, i) => {
        doc.setFillColor(accent[0], accent[1], accent[2]);
        doc.circle(p.x, p.y, 1.1, "F");
        bodyFont("normal", Math.max(5.8, bodySize * 0.66), muted);
        doc.text(plainText(block.labels[i] ?? "").slice(0, 12), p.x, plotY + plotH + 4.2, { align: "center" });
      });
      y = startY + chartH + 3;
    } else {
      const chartX = colX + 4;
      const chartW = colW - 8;
      const baseY = startY + chartH - 6;
      const topY = startY + 4;
      doc.setDrawColor(mix(muted, WHITE, 0.45)[0], mix(muted, WHITE, 0.45)[1], mix(muted, WHITE, 0.45)[2]);
      doc.setLineWidth(0.2);
      doc.line(chartX, baseY, chartX + chartW, baseY);
      const count = Math.max(1, values.length);
      const slot = chartW / count;
      const barW = Math.min(16, slot * 0.56);
      values.forEach((v, i) => {
        const h = (Math.max(0, v) / max) * (baseY - topY);
        const bx = chartX + i * slot + (slot - barW) / 2;
        const color = palette[i % palette.length];
        doc.setFillColor(color[0], color[1], color[2]);
        doc.rect(bx, baseY - h, barW, h, "F");
        bodyFont("bold", Math.max(5.8, bodySize * 0.68), dark);
        doc.text(String(v), bx + barW / 2, baseY - h - 1.4, { align: "center" });
        bodyFont("normal", Math.max(5.6, bodySize * 0.66), muted);
        doc.text(plainText(block.labels[i] ?? "").slice(0, 14), bx + barW / 2, baseY + 4, { align: "center" });
      });
      y = startY + chartH + 4;
    }
    if (block.caption) await drawRich(block.caption, { size: bodySize * 0.74, color: muted });
    y += 2;
  };

  const drawOrgChart = async (block: ProfileOrgChartBlock) => {
    const nodes = block.nodes || [];
    if (!nodes.length) return;
    const parentOf = (node: ProfileOrgChartBlock["nodes"][number], index: number) => {
      if (typeof node.parentIndex === "number") return node.parentIndex;
      if (node.parentId) return nodes.findIndex((n) => n.id === node.parentId);
      return index === 0 ? -1 : 0;
    };
    const depthOf = (index: number, guard = 0): number => {
      if (index < 0 || guard > 10) return 0;
      const p = parentOf(nodes[index], index);
      return p >= 0 && p !== index ? depthOf(p, guard + 1) + 1 : 0;
    };
    const levels: { label: string; role: string }[][] = [];
    nodes.forEach((node, i) => {
      const depth = depthOf(i);
      (levels[depth] ||= []).push({ label: node.label, role: node.role });
    });
    if (block.title) {
      await drawRich(block.title, { size: bodySize * 0.94, color: dark, bold: true });
      y += 1.5;
    }
    for (let li = 0; li < levels.length; li += 1) {
      const level = levels[li];
      const gap = 3;
      const boxW = Math.min(48, (colW - gap * (level.length - 1)) / level.length);
      const labelSize = Math.max(6.4, bodySize * 0.76);
      const roleSize = Math.max(5.8, bodySize * 0.66);
      const wrapped = level.map((node) => ({
        label: wrapLines(doc, node.label, boxW - 4, labelSize, bodyFam, "bold"),
        role: wrapLines(doc, node.role, boxW - 4, roleSize, bodyFam, "normal"),
      }));
      const linesCount = Math.max(...wrapped.map((w) => w.label.length + w.role.length));
      const boxH = Math.max(15, linesCount * 3.3 + 7);
      await ensureSpace(boxH + 5);
      const totalW = level.length * boxW + (level.length - 1) * gap;
      const startX = colX + (colW - totalW) / 2;
      if (li > 0) {
        doc.setDrawColor(mix(primary, WHITE, 0.45)[0], mix(primary, WHITE, 0.45)[1], mix(primary, WHITE, 0.45)[2]);
        doc.setLineWidth(0.25);
        doc.line(colX + colW / 2, y, colX + colW / 2, y + 3.5);
        y += 3.5;
      }
      level.forEach((_, i) => {
        const x = startX + i * (boxW + gap);
        const light = mix(primary, WHITE, 0.93);
        doc.setFillColor(light[0], light[1], light[2]);
        doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, "F");
        doc.setDrawColor(mix(primary, WHITE, 0.65)[0], mix(primary, WHITE, 0.65)[1], mix(primary, WHITE, 0.65)[2]);
        doc.setLineWidth(0.2);
        doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, "S");
        doc.setFillColor(primary[0], primary[1], primary[2]);
        doc.rect(x, y, boxW, 1.1, "F");
        let ty = y + 4.5;
        bodyFont("bold", labelSize, dark);
        wrapped[i].label.forEach((line) => { doc.text(line, x + boxW / 2, ty, { align: "center" }); ty += 3.3; });
        bodyFont("normal", roleSize, muted);
        wrapped[i].role.forEach((line) => { doc.text(line, x + boxW / 2, ty, { align: "center" }); ty += 3.1; });
      });
      y += boxH + 2;
    }
    if (block.caption) await drawRich(block.caption, { size: bodySize * 0.74, color: muted });
    y += 2;
  };

  const drawStats = async (block: Extract<ProfileBlock, { type: "stats" }>) => {
    const cols = Math.min(4, Math.max(1, block.items.length));
    const gap = 3;
    const boxW = (colW - gap * (cols - 1)) / cols;
    const boxH = 22;
    for (let i = 0; i < block.items.length; i += cols) {
      const row = block.items.slice(i, i + cols);
      await ensureSpace(boxH + gap);
      row.forEach((item, c) => {
        const x = colX + c * (boxW + gap);
        const light = mix(primary, WHITE, 0.92);
        doc.setFillColor(light[0], light[1], light[2]);
        doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, "F");
        doc.setDrawColor(mix(primary, WHITE, 0.7)[0], mix(primary, WHITE, 0.7)[1], mix(primary, WHITE, 0.7)[2]);
        doc.setLineWidth(0.2);
        doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, "S");
        let valueSize = 15;
        doc.setFont(headingFam, "bold");
        while (valueSize > 8) {
          doc.setFontSize(valueSize);
          if (doc.getTextWidth(plainText(item.value)) <= boxW - 4) break;
          valueSize -= 1;
        }
        bodyFont("bold", valueSize, primary, headingFam);
        doc.text(plainText(item.value), x + boxW / 2, y + 9, { align: "center" });
        bodyFont("normal", Math.max(6, bodySize * 0.68), muted);
        const label = doc.splitTextToSize(plainText(item.label), boxW - 4) as string[];
        doc.text(label.slice(0, 2), x + boxW / 2, y + 14, { align: "center" });
      });
      y += boxH + gap;
    }
    if (block.caption) await drawRich(block.caption, { size: bodySize * 0.74, color: muted });
    y += 1.5;
  };

  const drawContact = async (block: Extract<ProfileBlock, { type: "contact" }>) => {
    for (const item of block.items) {
      const lines = wrapLines(doc, item.value, colW - 48, bodySize, bodyFam, "normal");
      const h = Math.max(1, lines.length) * bodySize * 0.3528 * 1.35 + 3;
      await ensureSpace(h);
      bodyFont("bold", bodySize * 0.78, primary);
      doc.text(plainText(item.label).toUpperCase(), colX, y + 3.2);
      bodyFont("normal", bodySize, ink);
      lines.forEach((line, i) => doc.text(line, colX + 44, y + 3.2 + i * bodySize * 0.3528 * 1.35));
      doc.setDrawColor(mix(primary, WHITE, 0.82)[0], mix(primary, WHITE, 0.82)[1], mix(primary, WHITE, 0.82)[2]);
      doc.setLineWidth(0.15);
      doc.line(colX, y + h - 1, colX + colW, y + h - 1);
      y += h;
    }
    y += 2;
  };

  const drawQuote = async (block: Extract<ProfileBlock, { type: "quote" }>) => {
    const lines = (doc.splitTextToSize(plainText(block.text), colW - 16) || []) as string[];
    const lineH = bodySize * 1.12 * 0.3528 * 1.4;
    const citeH = block.cite ? 6 : 0;
    const boxH = lines.length * lineH + 10 + citeH;
    await ensureSpace(boxH + 3);
    const light = mix(primary, WHITE, 0.92);
    doc.setFillColor(light[0], light[1], light[2]);
    doc.rect(colX, y, colW, boxH, "F");
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(colX, y, 1.4, boxH, "F");
    let ty = y + 8;
    bodyFont("italic", bodySize * 1.1, dark, headingFam);
    lines.forEach((line) => { doc.text(line, colX + 7, ty); ty += lineH; });
    if (block.cite) {
      bodyFont("bold", bodySize * 0.74, primary);
      doc.text(plainText(block.cite).toUpperCase(), colX + 7, ty + 1.5, { charSpace: 0.3 });
    }
    y += boxH + 3;
  };

  const drawBlock = async (block: ProfileBlock) => {
    switch (block.type) {
      case "heading": {
        const sizes = { 1: 18, 2: 14.5, 3: 12 } as const;
        await ensureSpace(10);
        y += 1.5;
        await drawRich(block.text, {
          size: sizes[block.level] * hScale,
          color: block.color ? hex(block.color, design.colors.primary) : primary,
          bold: true,
          family: headingFam,
          align: block.align || "left",
          lineFactor: 1.2,
        });
        y += 0.8;
        break;
      }
      case "paragraph":
        await drawRich(block.text, {
          size: bodySize * (block.size === "small" ? 0.86 : block.size === "large" ? 1.13 : 1),
          color: block.color ? hex(block.color, design.colors.ink) : ink,
          bold: block.bold,
          italic: block.italic,
          align: block.align || "left",
        });
        y += 1.2;
        break;
      case "list":
        await drawList(block);
        break;
      case "quote":
        await drawQuote(block);
        break;
      case "image":
        await drawImageBlock(block);
        break;
      case "gallery":
        await drawGallery(block);
        break;
      case "table":
        await drawTable(block);
        break;
      case "chart":
        await drawChart(block);
        break;
      case "orgchart":
        await drawOrgChart(block);
        break;
      case "stats":
        await drawStats(block);
        break;
      case "contact":
        await drawContact(block);
        break;
      case "divider":
        await ensureSpace(4);
        doc.setDrawColor(accent[0], accent[1], accent[2]);
        doc.setLineWidth(0.35);
        doc.line(colX, y + 1.5, colX + colW, y + 1.5);
        y += 4;
        break;
      case "spacer":
        y += Math.max(2, Math.min(40, (block.height || 24) * 0.2646));
        break;
      default:
        break;
    }
  };

  // ── Reserve Table of Contents pages before content ────────────────────────────
  const visiblePages = profile.pages.filter((p) => !p.hidden && p.layout !== "cover" && p.sections.some((s) => s.visible));
  const includeToc = settings.includeToc !== false && visiblePages.length > 0;
  const tocPageCount = includeToc ? Math.max(1, Math.ceil((visiblePages.length + 4) / 24)) : 0;
  const tocStartPage = includeToc ? 2 : 0;
  let pageUsed = useCover;
  if (includeToc) {
    for (let i = 0; i < tocPageCount; i += 1) doc.addPage();
    pageUsed = true;
  }

  // ── Render content pages ──────────────────────────────────────────────────────
  for (let pi = 0; pi < visiblePages.length; pi += 1) {
    const page = visiblePages[pi];
    if (pageUsed) doc.addPage();
    pageUsed = true;
    await beginPage(page);
    numberedPageIndexes.push(doc.getNumberOfPages());
    const pageNumber = doc.getNumberOfPages();
    const titles = page.sections.filter((s) => s.visible).map((s) => s.title).filter(Boolean);
    contentPages.push({ page, title: titles.join(" · ") || page.title, pageNumber });

    let sectionIndex = 0;
    for (const section of page.sections) {
      if (!section.visible) continue;
      if (sectionIndex === 0) await bandTitle(page, pi);
      else if (section.title) {
        await ensureSpace(12);
        y += 3;
        await drawRich(section.title, { size: 15 * hScale, color: primary, bold: true, family: headingFam, lineFactor: 1.2 });
        y += 1.5;
      }
      if (section.subtitle && sectionIndex > 0) await drawRich(section.subtitle, { size: bodySize * 0.9, color: muted, italic: true });
      const splitImage = page.layout === "split"
        ? section.blocks.find((block): block is ProfileImageBlock => block.type === "image" && Boolean(block.url))
        : undefined;
      if (splitImage) {
        const fullX = margins.left;
        const fullW = contentW;
        const gap = fullW * 0.038;
        const leftW = fullW * 0.58;
        const rightX = fullX + leftW + gap;
        const rightW = fullW - leftW - gap;
        const startY = y;
        colX = fullX;
        colW = leftW;
        for (const block of section.blocks) {
          if (block.id === splitImage.id) continue;
          await drawBlock(block);
        }
        const leftEndY = y;
        colX = rightX;
        colW = rightW;
        y = startY;
        await drawImageBlock(splitImage, { maxH: Math.min(96, Math.max(55, (contentBottom - startY) * 0.68)) });
        const rightEndY = y;
        colX = fullX;
        colW = fullW;
        y = Math.max(leftEndY, rightEndY);
      } else {
        colX = margins.left;
        colW = contentW;
        for (const block of section.blocks) {
          await drawBlock(block);
        }
      }
      sectionIndex += 1;
    }
  }

  // If there were no content pages, draw an empty placeholder on the reserved page.
  if (!visiblePages.length) {
    if (pageUsed) doc.addPage();
    pageUsed = true;
    bodyFont("normal", bodySize, ink);
    doc.text("No profile content has been made visible.", PAGE_W / 2, PAGE_H / 2, { align: "center" });
  }

  // ── Draw Table of Contents on the reserved pages ──────────────────────────────
  if (includeToc) {
    let entryY = 0;
    let tocPageIndex = 0;
    const initTocPage = () => {
      const pn = tocStartPage + tocPageIndex;
      doc.setPage(pn);
      doc.setFillColor(paper[0], paper[1], paper[2]);
      doc.rect(0, 0, PAGE_W, PAGE_H, "F");
      if (design.showHeader && settings.includeHeaderFooter) {
        if (logo) {
          const h = Math.min(7, margins.top - 3);
          const w = Math.min(18, h * (logo.width / Math.max(1, logo.height)));
          try { doc.addImage(logo.dataUrl, logo.mime === "image/jpeg" ? "JPEG" : "PNG", margins.left, Math.max(2, (margins.top - h) / 2), w, h); } catch { /* ignore */ }
        }
        bodyFont("bold", 6.8, muted);
        doc.text((design.headerText || profile.meta.institutionName).toUpperCase(), logo ? margins.left + 20 : margins.left, Math.max(7, margins.top - 5));
        doc.setDrawColor(mix(primary, WHITE, 0.75)[0], mix(primary, WHITE, 0.75)[1], mix(primary, WHITE, 0.75)[2]);
        doc.setLineWidth(0.25);
        doc.line(margins.left, Math.max(9, margins.top - 2), PAGE_W - margins.right, Math.max(9, margins.top - 2));
      }
      bodyFont("bold", 22 * hScale, primary, headingFam);
      doc.text("Table of Contents", margins.left, margins.top + 12);
      doc.setFillColor(accent[0], accent[1], accent[2]);
      doc.rect(margins.left, margins.top + 16, 22, 1.1, "F");
      entryY = margins.top + 22;
    };
    initTocPage();
    for (let i = 0; i < contentPages.length; i += 1) {
      const entry = contentPages[i];
      const lineLimit = PAGE_H - margins.bottom - 4;
      if (entryY > lineLimit && tocPageIndex + 1 < tocPageCount) {
        tocPageIndex += 1;
        initTocPage();
      }
      const title = plainText(entry.title || entry.page.title);
      bodyFont("bold", 8.2, accent);
      doc.text(String(i + 1).padStart(2, "0"), margins.left, entryY);
      bodyFont("normal", bodySize, ink);
      const titleLines = doc.splitTextToSize(title, contentW - 26) as string[];
      titleLines.forEach((line, li) => doc.text(line, margins.left + 11, entryY + li * 4.4));
      const lineHeight = Math.max(1, titleLines.length) * 4.4;
      bodyFont("bold", bodySize * 0.95, primary);
      doc.text(String(entry.pageNumber), PAGE_W - margins.right, entryY, { align: "right" });
      try {
        doc.link(margins.left, entryY - 4, contentW, Math.max(6, lineHeight), { pageNumber: entry.pageNumber });
      } catch { /* ignore */ }
      entryY += lineHeight + 2.2;
    }
  }

  // Page numbers on content pages only (cover and TOC pages are unnumbered).
  const totalPages = doc.getNumberOfPages();
  if (showPageNumbers) {
    const tocPages = new Set<number>();
    if (includeToc) for (let i = 0; i < tocPageCount; i += 1) tocPages.add(tocStartPage + i);
    for (let p = 1; p <= totalPages; p += 1) {
      if (useCover && p === 1) continue;
      if (tocPages.has(p)) continue;
      doc.setPage(p);
      bodyFont("normal", 7.4, muted);
      doc.text(`${p} / ${totalPages}`, PAGE_W - margins.right, PAGE_H - 4.6, { align: "right" });
    }
  }

  const fileName = `${(bundle.settings.fileName || "institutional-profile").replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf`;
  const buffer = doc.output("arraybuffer") as ArrayBuffer;
  return { bytes: new Uint8Array(buffer), fileName, pageCount: doc.getNumberOfPages() };
}

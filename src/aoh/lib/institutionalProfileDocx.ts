import JSZip from "jszip";
import type {
  ProfileBlock,
  ProfileDesign,
  ProfileDocument,
  ProfileExportSettings,
  ProfileFontId,
  ProfileImageAsset,
  ProfilePage,
  ProfileSection,
  ProfileTableBlock,
} from "./institutionalProfileTypes";
import type { ProfileDataBundle } from "./institutionalProfileTypes";
import { croppedProfileImage, loadProfileImage, type LoadedProfileImage } from "./institutionalProfileMedia";

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const EMU_PER_PX = 9525;
const EMU_PER_MM = 36000;
const hex = (value: string, fallback: string) => {
  const clean = (value || "").replace("#", "").trim();
  return /^[0-9a-f]{3,6}$/i.test(clean) ? (clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean).toUpperCase() : fallback;
};

const WORD_FONT: Record<ProfileFontId, string> = {
  georgia: "Georgia",
  times: "Times New Roman",
  garamond: "Garamond",
  helvetica: "Arial",
  trebuchet: "Trebuchet MS",
};

interface MediaRel { id: string; file: string; ext: string; bytes: Uint8Array; width: number; height: number }
interface DocxContext {
  media: MediaRel[];
  imageRels: Map<string, MediaRel>;
  hyperlinks: { id: string; url: string }[];
  hyperlinkByUrl: Map<string, string>;
  nextRel: number;
  drawingId: number;
  bookmarkId: number;
  tocAnchors: { anchor: string; title: string; level: number }[];
}

function dataUrlBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const LINK_RE = /\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:|\/)[^\s)]+)\)/g;

interface RunStyle { bold?: boolean; italic?: boolean; color?: string; size?: number; font?: string; underline?: boolean }

function run(text: string, style: RunStyle = {}): string {
  if (!text) return "";
  const props: string[] = [];
  if (style.font) props.push(`<w:rFonts w:ascii="${esc(style.font)}" w:hAnsi="${esc(style.font)}" w:cs="${esc(style.font)}"/>`);
  if (style.bold) props.push("<w:b/>");
  if (style.italic) props.push("<w:i/>");
  if (style.underline) props.push('<w:u w:val="single"/>');
  if (style.color) props.push(`<w:color w:val="${esc(style.color)}"/>`);
  if (style.size) props.push(`<w:sz w:val="${Math.round(style.size)}"/><w:szCs w:val="${Math.round(style.size)}"/>`);
  const textLines = String(text).replace(/\r/g, "").split("\n");
  return textLines.map((line, i) => `${i > 0 ? "<w:r><w:br/></w:r>" : ""}<w:r>${props.length ? `<w:rPr>${props.join("")}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`).join("");
}

function hyperlinkRel(url: string, ctx: DocxContext): string {
  const existing = ctx.hyperlinkByUrl.get(url);
  if (existing) return existing;
  const id = `rIdLink${ctx.hyperlinks.length + 1}`;
  ctx.hyperlinks.push({ id, url });
  ctx.hyperlinkByUrl.set(url, id);
  return id;
}

function inlineRuns(text: string, ctx: DocxContext, base: RunStyle = {}): string {
  const value = String(text ?? "");
  const out: string[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  const plain = (chunk: string) => {
    const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
    let p = 0;
    let mm: RegExpExecArray | null;
    const push = (t: string, bold = false, italic = false) => {
      if (t) out.push(run(t, { ...base, bold: base.bold || bold, italic: base.italic || italic }));
    };
    while ((mm = re.exec(chunk))) {
      if (mm.index > p) push(chunk.slice(p, mm.index));
      if (mm[1] !== undefined) push(mm[1], true, false);
      else if (mm[2] !== undefined) push(mm[2], false, true);
      p = mm.index + mm[0].length;
    }
    if (p < chunk.length) push(chunk.slice(p));
  };
  LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(value))) {
    if (m.index > last) plain(value.slice(last, m.index));
    const label = m[1];
    const url = m[2];
    const inner = run(label, { ...base, bold: true, color: "0563C1", underline: true });
    out.push(`<w:hyperlink r:id="${hyperlinkRel(url, ctx)}" w:history="1">${inner}</w:hyperlink>`);
    last = m.index + m[0].length;
  }
  if (last < value.length) plain(value.slice(last));
  return out.join("");
}

function para(content: string, opts: {
  style?: string;
  align?: "left" | "center" | "right" | "both";
  spacingBefore?: number;
  spacingAfter?: number;
  indent?: number;
  keepNext?: boolean;
  bookmark?: string;
  ctx?: DocxContext;
  borderBottom?: string;
  borderLeft?: string;
  shading?: string;
  line?: number;
} = {}): string {
  const props: string[] = [];
  if (opts.style) props.push(`<w:pStyle w:val="${opts.style}"/>`);
  if (opts.keepNext) props.push("<w:keepNext/>");
  if (opts.align) props.push(`<w:jc w:val="${opts.align}"/>`);
  if (opts.spacingBefore !== undefined || opts.spacingAfter !== undefined || opts.line) {
    const attrs = [
      opts.spacingBefore !== undefined ? `w:before="${Math.round(opts.spacingBefore)}"` : "",
      opts.spacingAfter !== undefined ? `w:after="${Math.round(opts.spacingAfter)}"` : "",
      opts.line ? `w:line="${Math.round(opts.line)}" w:lineRule="auto"` : "",
    ].filter(Boolean).join(" ");
    props.push(`<w:spacing ${attrs}/>`);
  }
  if (opts.indent) props.push(`<w:ind w:left="${Math.round(opts.indent)}"/>`);
  if (opts.shading) props.push(`<w:shd w:val="clear" w:color="auto" w:fill="${esc(opts.shading)}"/>`);
  if (opts.borderBottom || opts.borderLeft) {
    const b = [
      opts.borderBottom ? `<w:bottom w:val="single" w:sz="12" w:space="4" w:color="${esc(opts.borderBottom)}"/>` : "",
      opts.borderLeft ? `<w:left w:val="single" w:sz="24" w:space="8" w:color="${esc(opts.borderLeft)}"/>` : "",
    ].join("");
    props.push(`<w:pBdr>${b}</w:pBdr>`);
  }
  let bookmarkXml = "";
  if (opts.bookmark && opts.ctx) {
    const id = ++opts.ctx.bookmarkId;
    bookmarkXml = `<w:bookmarkStart w:id="${id}" w:name="${esc(opts.bookmark)}"/><w:bookmarkEnd w:id="${id}"/>`;
  }
  return `<w:p>${props.length ? `<w:pPr>${props.join("")}</w:pPr>` : ""}${bookmarkXml}${content}</w:p>`;
}

function pageBreak(): string {
  return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
}

function imageXml(media: MediaRel, maxWidthEmu: number, maxHeightEmu: number, align: "left" | "center" | "right" = "center"): string {
  let cx = media.width * EMU_PER_PX;
  let cy = media.height * EMU_PER_PX;
  if (cx > maxWidthEmu) {
    cy = Math.round(cy * (maxWidthEmu / cx));
    cx = maxWidthEmu;
  }
  if (cy > maxHeightEmu) {
    cx = Math.round(cx * (maxHeightEmu / cy));
    cy = maxHeightEmu;
  }
  const drawing = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${media.id.replace(/\D/g, "") || 1}" name="Picture ${media.id}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${media.id.replace(/\D/g, "") || 1}" name="${esc(media.file)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${media.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  return para(drawing, { align });
}

async function registerImage(url: string, ctx: DocxContext, opts: { cropAspect?: number; focalX?: number; focalY?: number; zoom?: number } = {}): Promise<MediaRel | null> {
  const src = (url || "").trim();
  if (!src) return null;
  const key = opts.cropAspect ? `${src}|${opts.cropAspect.toFixed(3)}|${opts.focalX ?? 50}|${opts.focalY ?? 50}|${opts.zoom ?? 100}` : src;
  const cached = ctx.imageRels.get(key);
  if (cached) return cached;
  const loaded: LoadedProfileImage | null = await loadProfileImage(src);
  if (!loaded) return null;
  const finalImage = opts.cropAspect
    ? await croppedProfileImage(loaded, opts.cropAspect, opts.focalX ?? 50, opts.focalY ?? 50, opts.zoom ?? 100)
    : loaded;
  const ext = finalImage.mime === "image/jpeg" ? "jpg" : "png";
  const rel: MediaRel = {
    id: `rIdImg${ctx.media.length + 1}`,
    file: `image${ctx.media.length + 1}.${ext}`,
    ext,
    bytes: finalImage.bytes || dataUrlBytes(finalImage.dataUrl),
    width: finalImage.width,
    height: finalImage.height,
  };
  ctx.media.push(rel);
  ctx.imageRels.set(key, rel);
  return rel;
}

function tableXml(headers: string[], rows: string[][], ctx: DocxContext, opts: { headerFill: string; borderColor: string; colWidths?: number[]; fontHalfPoints: number }): string {
  const cols = Math.max(headers.length, ...rows.map((r) => r.length), 1);
  const widths = opts.colWidths && opts.colWidths.length === cols ? opts.colWidths : Array.from({ length: cols }, () => 1 / cols);
  const grid = widths.map((w) => `<w:gridCol w:w="${Math.round(w * 9000)}"/>`).join("");
  const cell = (text: string, isHeader: boolean, width: number) => {
    const content = inlineRuns(text || "", ctx, {
      bold: isHeader,
      color: isHeader ? "FFFFFF" : undefined,
      size: opts.fontHalfPoints,
    });
    return `<w:tc><w:tcPr><w:tcW w:w="${Math.round(width * 9000)}" w:type="dxa"/>` +
      (isHeader ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.headerFill}"/>` : "") +
      `<w:tcMar><w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar></w:tcPr>` +
      `${para(content, { spacingAfter: 0, line: 264 })}</w:tc>`;
  };
  const borders = `<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="${opts.borderColor}"/><w:left w:val="single" w:sz="4" w:space="0" w:color="${opts.borderColor}"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="${opts.borderColor}"/><w:right w:val="single" w:sz="4" w:space="0" w:color="${opts.borderColor}"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="${opts.borderColor}"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="${opts.borderColor}"/></w:tblBorders>`;
  const headerRow = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers.map((h, i) => cell(h, true, widths[i] ?? widths[0])).join("")}</w:tr>`;
  const bodyRows = rows.map((r) => `<w:tr>${Array.from({ length: cols }, (_, i) => cell(r[i] ?? "", false, widths[i] ?? widths[0])).join("")}</w:tr>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${borders}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${headerRow}${bodyRows}</w:tbl>` + para("", { spacingAfter: 60 });
}

function getCoverMeta(profile: ProfileDocument): { title: string; subtitle: string; intro: string } {
  return { title: profile.meta.title, subtitle: profile.meta.subtitle, intro: profile.meta.intro };
}

export async function generateInstitutionalProfileDocx(bundle: ProfileDataBundle): Promise<{ bytes: Uint8Array; fileName: string }> {
  const { document: profile, design, settings } = bundle;
  const landscape = design.orientation === "landscape";
  const pageW = landscape ? 16838 : 11906;
  const pageH = landscape ? 11906 : 16838;
  const mmTwips = (mm: number) => Math.round(Math.max(8, Math.min(45, mm)) * 56.6929);
  const margins = {
    top: mmTwips(design.margins?.top ?? 18),
    right: mmTwips(design.margins?.right ?? 16),
    bottom: mmTwips(design.margins?.bottom ?? 18),
    left: mmTwips(design.margins?.left ?? 16),
  };
  const contentWidthTwips = pageW - margins.left - margins.right;
  const contentWidthMm = contentWidthTwips / 56.6929;
  const maxImageWidthEmu = Math.round(contentWidthMm * EMU_PER_MM);
  const maxImageHeightEmu = Math.round(95 * EMU_PER_MM);
  const primary = hex(design.colors.primary, "16803C");
  const accent = hex(design.colors.accent, "D4AF37");
  const dark = hex(design.colors.dark, "0B2417");
  const ink = hex(design.colors.ink, "1F2937");
  const muted = hex(design.colors.muted, "5B6B62");
  const paper = hex(design.colors.paper, "FFFFFF");
  const headingFont = WORD_FONT[design.headingFont] || "Georgia";
  const bodyFont = WORD_FONT[design.bodyFont] || "Arial";
  const bodyHalf = Math.round((design.bodyFontSize || 10.5) * 2);
  const hScale = Math.max(0.8, Math.min(1.4, design.headingScale || 1));
  const ctx: DocxContext = {
    media: [],
    imageRels: new Map(),
    hyperlinks: [],
    hyperlinkByUrl: new Map(),
    nextRel: 1,
    drawingId: 0,
    bookmarkId: 0,
    tocAnchors: [],
  };

  const body: string[] = [];
  const baseRunStyle: RunStyle = { font: bodyFont, size: bodyHalf, color: ink };

  // ── Cover page ────────────────────────────────────────────────────────────────
  const coverPage = profile.pages.find((p) => p.layout === "cover");
  const useCover = settings.includeCover !== false && Boolean(coverPage) && !coverPage?.hidden;
  if (useCover) {
    body.push(para("", { spacingBefore: 900 }));
    if (design.logoUrl) {
      const logo = await registerImage(design.logoUrl, ctx);
      if (logo) body.push(imageXml(logo, Math.round(42 * EMU_PER_MM), Math.round(36 * EMU_PER_MM), "center"));
    }
    body.push(para("", { spacingBefore: 500 }));
    body.push(para(inlineRuns(profile.meta.institutionName.toUpperCase(), ctx, { bold: true, color: primary, size: 26, font: bodyFont }), { align: "center", spacingAfter: 80 }));
    if (profile.meta.tagline) {
      body.push(para(inlineRuns(profile.meta.tagline, ctx, { italic: true, color: accent, size: 22, font: headingFont }), { align: "center", spacingAfter: 120 }));
    }
    body.push(para("", { borderBottom: accent, align: "center", spacingBefore: 260, spacingAfter: 260 }));
    body.push(para(inlineRuns(getCoverMeta(profile).title, ctx, { bold: true, color: dark, size: Math.round(56 * hScale), font: headingFont }), { style: "CoverTitle", align: "center", spacingBefore: 420, spacingAfter: 160 }));
    if (profile.meta.subtitle) {
      body.push(para(inlineRuns(profile.meta.subtitle, ctx, { italic: true, color: primary, size: 28, font: headingFont }), { align: "center", spacingAfter: 240 }));
    }
    if (profile.meta.intro) {
      body.push(para(inlineRuns(profile.meta.intro, ctx, { color: ink, size: 21, font: bodyFont }), { align: "center", spacingAfter: 400, indent: 700 }));
    }
    const ambassadorUrl = profile.meta.ambassadorImage?.trim();
    if (ambassadorUrl) {
      const ambassador = await registerImage(ambassadorUrl, ctx, { cropAspect: 3 / 4, focalX: 50, focalY: 18, zoom: 100 });
      if (ambassador) {
        body.push(imageXml(ambassador, Math.round(50 * EMU_PER_MM), Math.round(66 * EMU_PER_MM), "center"));
      }
    }
    if (profile.meta.ambassadorName) {
      body.push(para(inlineRuns(profile.meta.ambassadorName, ctx, { bold: true, color: primary, size: 24, font: headingFont }), { align: "center", spacingBefore: 180, spacingAfter: 50 }));
      if (profile.meta.ambassadorTitle) {
        body.push(para(inlineRuns(profile.meta.ambassadorTitle, ctx, { italic: true, color: accent, size: 18, font: bodyFont }), { align: "center", spacingAfter: 160 }));
      }
    }
    body.push(para("", { spacingBefore: 800 }));
    const bottom = [profile.meta.edition, profile.meta.website].filter(Boolean).join("  ·  ");
    if (bottom) body.push(para(inlineRuns(bottom, ctx, { bold: true, color: primary, size: 17, font: bodyFont }), { align: "center", spacingAfter: 70 }));
    if (profile.meta.address) body.push(para(inlineRuns(profile.meta.address, ctx, { color: muted, size: 17, font: bodyFont }), { align: "center" }));
    body.push(pageBreak());
  }

  const visiblePages = profile.pages.filter((p) => !p.hidden && p.layout !== "cover" && p.sections.some((s) => s.visible));

  // ── Table of contents ─────────────────────────────────────────────────────────
  if (settings.includeToc !== false && visiblePages.length) {
    body.push(para(inlineRuns("Table of Contents", ctx, { bold: true, color: primary, size: Math.round(40 * hScale), font: headingFont }), {
      borderBottom: accent,
      spacingAfter: 260,
    }));
    visiblePages.forEach((page, index) => {
      const title = page.sections.filter((s) => s.visible).map((s) => s.title).filter(Boolean).join(" · ") || page.title;
      const anchor = `profile_page_${index + 1}`;
      ctx.tocAnchors.push({ anchor, title, level: 1 });
      body.push(para(
        `<w:hyperlink w:anchor="${anchor}" w:history="1">${run(`${String(index + 1).padStart(2, "0")}   ${title}`, { color: primary, size: bodyHalf + 1, font: bodyFont })}</w:hyperlink>`,
        { spacingAfter: 120, line: 300 },
      ));
    });
    body.push(pageBreak());
  }

  // ── Helpers for content blocks ────────────────────────────────────────────────
  const listNumbers: { numId: number; ordered: boolean }[] = [];
  const addList = (items: string[], ordered: boolean) => {
    const abstractId = ordered ? 1 : 0;
    const numId = listNumbers.length + 1;
    listNumbers.push({ numId, ordered });
    for (const item of items) {
      body.push(`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr><w:spacing w:after="70" w:line="290" w:lineRule="auto"/></w:pPr>${inlineRuns(item, ctx, baseRunStyle)}</w:p>`);
    }
    return abstractId;
  };

  const addImage = async (asset: ProfileImageAsset, opts: { align?: "left" | "center" | "right"; widthPercent?: number; cropAspect?: number } = {}) => {
    if (!asset.url) return;
    const rel = await registerImage(asset.url, ctx, {
      cropAspect: opts.cropAspect,
      focalX: asset.positionX ?? 50,
      focalY: asset.positionY ?? 50,
      zoom: asset.zoom ?? 100,
    });
    if (!rel) return;
    const maxW = Math.round(maxImageWidthEmu * Math.max(0.2, Math.min(1, (opts.widthPercent ?? 100) / 100)));
    body.push(imageXml(rel, maxW, maxImageHeightEmu, opts.align || "center"));
    if (asset.caption) {
      body.push(para(inlineRuns(asset.caption, ctx, { italic: true, color: muted, size: Math.max(14, bodyHalf - 3), font: bodyFont }), { align: "center", spacingAfter: 140 }));
    }
  };

  const addTable = (block: ProfileTableBlock) => {
    const headers = block.headers.length ? block.headers : [""];
    const widths = headers.length === 2 ? [0.32, 0.68] : Array.from({ length: headers.length }, () => 1 / headers.length);
    body.push(tableXml(headers, block.rows, ctx, {
      headerFill: primary,
      borderColor: "D6E2D9",
      colWidths: widths,
      fontHalfPoints: Math.max(15, bodyHalf - 1),
    }));
    if (block.caption) body.push(para(inlineRuns(block.caption, ctx, { italic: true, color: muted, size: 15, font: bodyFont }), { spacingAfter: 120 }));
  };

  const addBlock = async (block: ProfileBlock) => {
    switch (block.type) {
      case "heading": {
        const style = block.level === 1 ? "Heading2" : block.level === 2 ? "Heading2" : "Heading3";
        const size = (block.level === 1 ? 30 : block.level === 2 ? 26 : 23) * hScale;
        body.push(para(inlineRuns(block.text, ctx, { bold: true, color: block.color ? hex(block.color, primary) : primary, size, font: headingFont }), {
          style,
          align: block.align === "center" ? "center" : block.align === "right" ? "right" : undefined,
          spacingBefore: 180,
          spacingAfter: 80,
          keepNext: true,
        }));
        break;
      }
      case "paragraph": {
        const size = Math.round(bodyHalf * (block.size === "small" ? 0.86 : block.size === "large" ? 1.13 : 1));
        body.push(para(
          inlineRuns(block.text, ctx, { ...baseRunStyle, size, color: block.color ? hex(block.color, ink) : ink, bold: block.bold, italic: block.italic }),
          {
            align: block.align === "center" ? "center" : block.align === "right" ? "right" : block.align === "justify" ? "both" : undefined,
            spacingAfter: 130,
            line: 300,
          },
        ));
        break;
      }
      case "list":
        addList(block.items, block.ordered);
        body.push(para("", { spacingAfter: 60 }));
        break;
      case "quote": {
        body.push(para(inlineRuns(block.text, ctx, { italic: true, color: dark, size: bodyHalf + 2, font: headingFont }), {
          borderLeft: accent,
          shading: "F4F8F5",
          indent: 240,
          spacingBefore: 100,
          spacingAfter: 60,
          line: 300,
        }));
        if (block.cite) body.push(para(inlineRuns(block.cite.toUpperCase(), ctx, { bold: true, color: primary, size: Math.max(15, bodyHalf - 2), font: bodyFont }), { indent: 240, spacingAfter: 140 }));
        break;
      }
      case "image":
        await addImage(block, { align: block.align || "center", widthPercent: block.widthPercent || 100, cropAspect: block.fit === "cover" ? 1.5 : undefined });
        break;
      case "gallery": {
        const images = block.images.filter((im) => im.url);
        for (let i = 0; i < images.length; i += 1) {
          await addImage(images[i], { align: "center", widthPercent: block.columns === 3 ? 66 : 82, cropAspect: 1.4 });
        }
        if (block.caption) body.push(para(inlineRuns(block.caption, ctx, { italic: true, color: muted, size: 15, font: bodyFont }), { align: "center", spacingAfter: 120 }));
        break;
      }
      case "table":
        addTable(block);
        break;
      case "chart": {
        if (block.title) body.push(para(inlineRuns(block.title, ctx, { bold: true, color: dark, size: bodyHalf + 1, font: bodyFont }), { spacingBefore: 100, spacingAfter: 60, keepNext: true }));
        body.push(tableXml(["Label", "Value"], block.labels.map((label, i) => [label, String(block.values[i] ?? 0)]), ctx, {
          headerFill: primary,
          borderColor: "D6E2D9",
          colWidths: [0.7, 0.3],
          fontHalfPoints: Math.max(15, bodyHalf - 1),
        }));
        if (block.caption) body.push(para(inlineRuns(block.caption, ctx, { italic: true, color: muted, size: 15, font: bodyFont }), { spacingAfter: 120 }));
        break;
      }
      case "orgchart": {
        if (block.title) body.push(para(inlineRuns(block.title, ctx, { bold: true, color: dark, size: bodyHalf + 1, font: bodyFont }), { spacingBefore: 100, spacingAfter: 60, keepNext: true }));
        const nodes = block.nodes || [];
        const depthOf = (index: number, guard = 0): number => {
          if (index < 0 || guard > 10) return 0;
          const node = nodes[index];
          let p = -1;
          if (typeof node.parentIndex === "number") p = node.parentIndex;
          else if (node.parentId) p = nodes.findIndex((n) => n.id === node.parentId);
          else p = index === 0 ? -1 : 0;
          return p >= 0 && p !== index ? depthOf(p, guard + 1) + 1 : 0;
        };
        body.push(tableXml(["Role / Unit", "Responsibility"], nodes.map((node, i) => [`${"\u00a0\u00a0\u00a0".repeat(depthOf(i))}${node.label}`, node.role]), ctx, {
          headerFill: primary,
          borderColor: "D6E2D9",
          colWidths: [0.42, 0.58],
          fontHalfPoints: Math.max(15, bodyHalf - 1),
        }));
        if (block.caption) body.push(para(inlineRuns(block.caption, ctx, { italic: true, color: muted, size: 15, font: bodyFont }), { spacingAfter: 120 }));
        break;
      }
      case "stats": {
        body.push(tableXml(["Value", "Detail"], block.items.map((item) => [item.value, item.label]), ctx, {
          headerFill: primary,
          borderColor: "D6E2D9",
          colWidths: [0.34, 0.66],
          fontHalfPoints: Math.max(15, bodyHalf - 1),
        }));
        if (block.caption) body.push(para(inlineRuns(block.caption, ctx, { italic: true, color: muted, size: 15, font: bodyFont }), { spacingAfter: 120 }));
        break;
      }
      case "contact": {
        body.push(tableXml(["Contact", "Details"], block.items.map((item) => [item.label, item.value]), ctx, {
          headerFill: primary,
          borderColor: "D6E2D9",
          colWidths: [0.32, 0.68],
          fontHalfPoints: Math.max(15, bodyHalf - 1),
        }));
        break;
      }
      case "divider":
        body.push(para("", { borderBottom: accent, spacingBefore: 100, spacingAfter: 120 }));
        break;
      case "spacer":
        body.push(para("", { spacingAfter: Math.max(80, Math.min(600, (block.height || 24) * 15)) }));
        break;
      default:
        break;
    }
  };

  // ── Render content pages ──────────────────────────────────────────────────────
  for (let pi = 0; pi < visiblePages.length; pi += 1) {
    const page = visiblePages[pi];
    const titles = page.sections.filter((s) => s.visible).map((s) => s.title).filter(Boolean);
    const pageTitle = titles.join(" · ") || page.title;
    body.push(para(
      inlineRuns(pageTitle, ctx, { bold: true, color: primary, size: Math.round(38 * hScale), font: headingFont }),
      { style: "Heading1", bookmark: `profile_page_${pi + 1}`, ctx, spacingBefore: pi === 0 ? 0 : 260, spacingAfter: 60, borderBottom: accent, keepNext: true },
    ));
    // Sub-number and subtitle
    body.push(para(inlineRuns(`${String(pi + 1).padStart(2, "0")}  ·  ${profile.meta.institutionName}`, ctx, { bold: true, color: muted, size: 15, font: bodyFont }), { spacingAfter: 160 }));
    let sectionIndex = 0;
    for (const section of page.sections) {
      if (!section.visible) continue;
      if (sectionIndex > 0 && section.title) {
        body.push(para(inlineRuns(section.title, ctx, { bold: true, color: primary, size: Math.round(28 * hScale), font: headingFont }), {
          style: "Heading2",
          spacingBefore: 200,
          spacingAfter: 80,
          keepNext: true,
        }));
      }
      if (section.subtitle && sectionIndex > 0) {
        body.push(para(inlineRuns(section.subtitle, ctx, { italic: true, color: muted, size: bodyHalf, font: bodyFont }), { spacingAfter: 100 }));
      }
      for (const block of section.blocks) await addBlock(block);
      sectionIndex += 1;
    }
    if (pi < visiblePages.length - 1) body.push(pageBreak());
  }

  // ── Package OOXML ─────────────────────────────────────────────────────────────
  const headerVisible = design.showHeader && settings.includeHeaderFooter;
  const footerVisible = design.showFooter && settings.includeHeaderFooter;
  const numbersVisible = design.showPageNumbers && settings.includePageNumbers;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    para(
      headerVisible ? run((design.headerText || profile.meta.institutionName).toUpperCase(), { bold: true, color: muted, size: 14, font: bodyFont }) : "",
      { borderBottom: headerVisible ? "C9D8CE" : undefined, spacingAfter: 0 },
    ) + `</w:hdr>`;

  const footerRuns = [];
  if (footerVisible) footerRuns.push(run(design.footerText || profile.meta.institutionName, { color: muted, size: 14, font: bodyFont }));
  if (numbersVisible) {
    if (footerRuns.length) footerRuns.push(`<w:r><w:tab/></w:r>`);
    footerRuns.push(
      `<w:r><w:fldChar w:fldCharType="begin"/></w:r>` +
      `<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>` +
      `<w:r><w:fldChar w:fldCharType="separate"/></w:r>` +
      `<w:r><w:rPr><w:color w:val="${muted}"/><w:sz w:val="14"/><w:szCs w:val="14"/></w:rPr><w:t>1</w:t></w:r>` +
      `<w:r><w:fldChar w:fldCharType="end"/></w:r>` +
      `<w:r><w:t xml:space="preserve"> / </w:t></w:r>` +
      `<w:r><w:fldChar w:fldCharType="begin"/></w:r>` +
      `<w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>` +
      `<w:r><w:fldChar w:fldCharType="separate"/></w:r>` +
      `<w:r><w:rPr><w:color w:val="${muted}"/><w:sz w:val="14"/><w:szCs w:val="14"/></w:rPr><w:t>1</w:t></w:r>` +
      `<w:r><w:fldChar w:fldCharType="end"/></w:r>`,
    );
  }
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    para(footerRuns.join(""), { borderBottom: undefined, spacingBefore: 40 }) + `</w:ftr>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(bodyFont)}" w:hAnsi="${esc(bodyFont)}" w:cs="${esc(bodyFont)}"/><w:sz w:val="${bodyHalf}"/><w:szCs w:val="${bodyHalf}"/><w:color w:val="${ink}"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="CoverTitle"><w:name w:val="Cover Title"/><w:basedOn w:val="Normal"/><w:qFormat/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${primary}"/><w:sz w:val="${Math.round(38 * hScale)}"/><w:szCs w:val="${Math.round(38 * hScale)}"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="${primary}"/><w:sz w:val="${Math.round(28 * hScale)}"/><w:szCs w:val="${Math.round(28 * hScale)}"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="${primary}"/><w:sz w:val="${Math.round(23 * hScale)}"/><w:szCs w:val="${Math.round(23 * hScale)}"/></w:rPr></w:style>` +
    `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>` +
    `</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="620" w:hanging="300"/></w:pPr><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/><w:color w:val="${primary}"/></w:rPr></w:lvl></w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="620" w:hanging="300"/></w:pPr><w:rPr><w:color w:val="${primary}"/><w:b/></w:rPr></w:lvl></w:abstractNum>` +
    listNumbers.map((entry) => `<w:num w:numId="${entry.numId}"><w:abstractNumId w:val="${entry.ordered ? 1 : 0}"/>${entry.ordered ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ""}</w:num>`).join("") +
    `</w:numbering>`;

  const sectPr = `<w:sectPr>` +
    `<w:headerReference w:type="default" r:id="rIdHeader"/>` +
    `<w:footerReference w:type="default" r:id="rIdFooter"/>` +
    `<w:pgSz w:w="${pageW}" w:h="${pageH}"${landscape ? ' w:orient="landscape"' : ""}/>` +
    `<w:pgMar w:top="${margins.top}" w:right="${margins.right}" w:bottom="${margins.bottom}" w:left="${margins.left}" w:header="720" w:footer="720" w:gutter="0"/>` +
    (useCover ? "<w:titlePg/>" : "") +
    `</w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<w:body>${body.join("")}${sectPr}</w:body></w:document>`;

  const mediaTypes = Array.from(new Set(ctx.media.map((m) => m.ext)));
  const defaultTypes = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    ...mediaTypes.map((ext) => `<Default Extension="${ext}" ContentType="${ext === "jpg" ? "image/jpeg" : "image/png"}"/>`),
  ].join("");
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaultTypes}` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
    `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>` +
    `<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    `</Relationships>`;

  const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>` +
    `<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>` +
    `<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>` +
    ctx.media.map((m) => `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.file}"/>`).join("") +
    ctx.hyperlinks.map((h) => `<Relationship Id="${h.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(h.url)}" TargetMode="External"/>`).join("") +
    `</Relationships>`;

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${esc(bundle.title || profile.meta.title)}</dc:title><dc:creator>${esc(profile.meta.institutionName)}</dc:creator>` +
    `<cp:lastModifiedBy>${esc(profile.meta.institutionName)}</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>AFRICA OF HOPE Portal</Application><Company>${esc(profile.meta.institutionName)}</Company></Properties>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", contentTypes);
  zip.folder("_rels")?.file(".rels", rootRels);
  zip.folder("docProps")?.file("core.xml", coreXml);
  zip.folder("docProps")?.file("app.xml", appXml);
  const word = zip.folder("word");
  word?.file("document.xml", documentXml);
  word?.file("styles.xml", stylesXml);
  word?.file("numbering.xml", numberingXml);
  word?.file("header1.xml", headerXml);
  word?.file("footer1.xml", footerXml);
  word?.folder("_rels")?.file("document.xml.rels", documentRels);
  for (const m of ctx.media) word?.folder("media")?.file(m.file, m.bytes);
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  const fileName = `${(bundle.settings.fileName || "institutional-profile").replace(/[^A-Za-z0-9._-]+/g, "-")}.docx`;
  return { bytes, fileName };
}

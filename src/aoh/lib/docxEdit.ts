import JSZip from "jszip";

const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const EMU_PER_PX = 9525;
const MAX_IMAGE_EMU = 5_486_400; // 6 inches

interface MediaFile {
  id: number;
  ext: string;
  mime: string;
  bytes: Uint8Array;
}

interface BuildContext {
  media: MediaFile[];
  imageRelBySrc: Map<string, { relId: string; width: number; height: number; mediaId: number }>;
  hyperlinks: { relId: string; url: string }[];
  hyperlinkByUrl: Map<string, string>;
  numbering: { numId: number; abstractId: number }[];
  nextRel: number;
  nextNumId: number;
  nextDrawingId: number;
}

function dataUriBytes(src: string): { mime: string; ext: string; bytes: Uint8Array } | null {
  const match = /^data:image\/(png|jpe?g|gif|webp);base64,([\s\S]+)$/i.exec(src.trim());
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mime = rawMime === "jpg" ? "image/jpeg" : `image/${rawMime}`;
  const ext = rawMime === "jpeg" ? "jpg" : rawMime;
  try {
    const binary = atob(match[2].replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { mime, ext, bytes };
  } catch {
    return null;
  }
}

async function measureImages(doc: Document): Promise<Map<string, { width: number; height: number }>> {
  const sizes = new Map<string, { width: number; height: number }>();
  const sources = Array.from(new Set(Array.from(doc.querySelectorAll("img")).map((img) => img.getAttribute("src") || "").filter(Boolean)));
  await Promise.all(sources.map((src) => new Promise<void>((resolve) => {
    if (!dataUriBytes(src)) { resolve(); return; }
    const image = new Image();
    image.onload = () => {
      sizes.set(src, { width: image.naturalWidth || 480, height: image.naturalHeight || 320 });
      resolve();
    };
    image.onerror = () => resolve();
    image.src = src;
  })));
  return sizes;
}

function runProps(flags: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; code?: boolean; size?: number; color?: string }): string {
  const pieces: string[] = [];
  if (flags.code) pieces.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>');
  if (flags.bold) pieces.push("<w:b/>");
  if (flags.italic) pieces.push("<w:i/>");
  if (flags.underline) pieces.push('<w:u w:val="single"/>');
  if (flags.strike) pieces.push("<w:strike/>");
  if (flags.color) pieces.push(`<w:color w:val="${flags.color}"/>`);
  if (flags.size) pieces.push(`<w:sz w:val="${flags.size}"/><w:szCs w:val="${flags.size}"/>`);
  return pieces.length ? `<w:rPr>${pieces.join("")}</w:rPr>` : "";
}

function textRun(text: string, flags: Parameters<typeof runProps>[0]): string {
  if (!text) return "";
  const lines = text.replace(/\r/g, "").split("\n");
  return lines.map((line, index) => `${index ? "<w:r><w:br/></w:r>" : ""}<w:r>${runProps(flags)}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`).join("");
}

function imageRun(src: string, ctx: BuildContext): string {
  const cached = ctx.imageRelBySrc.get(src);
  if (!cached) return "";
  let cx = cached.width * EMU_PER_PX;
  let cy = cached.height * EMU_PER_PX;
  if (cx > MAX_IMAGE_EMU) {
    cy = Math.round(cy * (MAX_IMAGE_EMU / cx));
    cx = MAX_IMAGE_EMU;
  }
  const id = ++ctx.nextDrawingId;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${id}" name="image-${cached.mediaId}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${cached.relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function hyperlinkRel(url: string, ctx: BuildContext): string {
  const existing = ctx.hyperlinkByUrl.get(url);
  if (existing) return existing;
  const relId = `rIdLink${ctx.hyperlinks.length + 1}`;
  ctx.hyperlinks.push({ relId, url });
  ctx.hyperlinkByUrl.set(url, relId);
  return relId;
}

interface RunFlags {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  size?: number;
  color?: string;
}

function inlineXml(node: Node, ctx: BuildContext, flags: RunFlags = {}): string {
  if (node.nodeType === Node.TEXT_NODE) return textRun(node.textContent || "", flags);
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return "<w:r><w:br/></w:r>";
  if (tag === "img") {
    const src = el.getAttribute("src") || "";
    return imageRun(src, ctx);
  }
  if (tag === "a") {
    const href = (el.getAttribute("href") || "").trim();
    const inner = Array.from(el.childNodes).map((child) => inlineXml(child, ctx, { ...flags, color: "0563C1", underline: true })).join("");
    if (!href || !/^(https?:|mailto:|tel:)/i.test(href)) return inner;
    return `<w:hyperlink r:id="${hyperlinkRel(href, ctx)}">${inner}</w:hyperlink>`;
  }
  const next: RunFlags = { ...flags };
  if (tag === "strong" || tag === "b") next.bold = true;
  if (tag === "em" || tag === "i") next.italic = true;
  if (tag === "u") next.underline = true;
  if (tag === "s" || tag === "strike" || tag === "del") next.strike = true;
  if (tag === "code" || tag === "pre") next.code = true;
  return Array.from(el.childNodes).map((child) => inlineXml(child, ctx, next)).join("");
}

function paragraph(content: string, opts: { heading?: number; list?: { numId: number }; indent?: number; code?: boolean; align?: string } = {}): string {
  const pPr: string[] = [];
  if (opts.heading) pPr.push(`<w:pStyle w:val="Heading${opts.heading}"/>`);
  if (opts.list) pPr.push(`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${opts.list.numId}"/></w:numPr>`);
  if (opts.indent) pPr.push(`<w:ind w:left="${opts.indent}"/>`);
  if (opts.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  if (opts.code) pPr.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
  return `<w:p>${pPr.length ? `<w:pPr>${pPr.join("")}</w:pPr>` : ""}${content}</w:p>`;
}

const BLOCK_TAGS = new Set(["p", "div", "section", "article", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "table", "hr", "figure"]);

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((child) => BLOCK_TAGS.has(child.tagName.toLowerCase()));
}

function blocksXml(parent: Node, ctx: BuildContext): string {
  const out: string[] = [];
  let inlineBuffer: Node[] = [];
  const flush = () => {
    if (!inlineBuffer.length) return;
    const content = inlineBuffer.map((node) => inlineXml(node, ctx)).join("");
    if (content.replace(/<[^>]+>/g, "").trim() || content.includes("<w:drawing")) out.push(paragraph(content));
    inlineBuffer = [];
  };

  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent || "").trim()) inlineBuffer.push(node);
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (!BLOCK_TAGS.has(tag)) {
      inlineBuffer.push(node);
      continue;
    }
    flush();
    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
      const level = Number(tag[1]);
      const sizes = [36, 30, 26, 24, 22, 22];
      const content = Array.from(el.childNodes).map((child) => inlineXml(child, ctx, { bold: true, size: sizes[level - 1] || 24 })).join("");
      out.push(`<w:p><w:pPr><w:pStyle w:val="Heading${level}"/></w:pPr>${content}</w:p>`);
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      const abstractId = tag === "ol" ? 1 : 0;
      const numId = ++ctx.nextNumId;
      ctx.numbering.push({ numId, abstractId });
      const walkItems = (list: Element, depth: number) => {
        for (const li of Array.from(list.children)) {
          if (li.tagName.toLowerCase() !== "li") continue;
          let itemContent = "";
          const nested: Element[] = [];
          for (const child of Array.from(li.childNodes)) {
            if (child.nodeType === Node.ELEMENT_NODE && ["ul", "ol"].includes((child as HTMLElement).tagName.toLowerCase())) nested.push(child as Element);
            else itemContent += inlineXml(child, ctx);
          }
          out.push(paragraph(itemContent, { list: { numId }, indent: depth ? 720 + depth * 360 : undefined }));
          for (const sub of nested) walkItems(sub, depth + 1);
        }
      };
      walkItems(el, 0);
      continue;
    }
    if (tag === "table") {
      const rows = Array.from(el.querySelectorAll("tr"));
      if (rows.length) {
        const tableXml = rows.map((tr) => {
          const cells = Array.from(tr.children).filter((cell) => ["td", "th"].includes(cell.tagName.toLowerCase()));
          const cellXml = cells.map((cell) => {
            const isHeader = cell.tagName.toLowerCase() === "th";
            const inner = hasBlockChild(cell)
              ? blocksXml(cell, ctx)
              : paragraph(Array.from(cell.childNodes).map((child) => inlineXml(child, ctx, { bold: isHeader })).join(""));
            return `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>${isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E8F3EC"/>' : ""}</w:tcPr>${inner || paragraph("")}</w:tc>`;
          }).join("");
          return `<w:tr>${cellXml}</w:tr>`;
        }).join("");
        out.push(`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders></w:tblPr>${tableXml}</w:tbl>`);
      }
      continue;
    }
    if (tag === "hr") {
      out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="94A3B8"/></w:pBdr></w:pPr></w:p>');
      continue;
    }
    if (tag === "pre") {
      const content = Array.from(el.childNodes).map((child) => inlineXml(child, ctx, { code: true })).join("");
      out.push(paragraph(content, { code: true }));
      continue;
    }
    if (tag === "blockquote") {
      const inner = hasBlockChild(el)
        ? blocksXml(el, ctx)
        : paragraph(Array.from(el.childNodes).map((child) => inlineXml(child, ctx, { italic: true })).join(""), { indent: 720 });
      out.push(inner);
      continue;
    }
    if (tag === "figure") {
      const img = el.querySelector("img");
      if (img) out.push(paragraph(imageRun(img.getAttribute("src") || "", ctx), { align: "center" }));
      const caption = el.querySelector("figcaption");
      if (caption) out.push(paragraph(Array.from(caption.childNodes).map((child) => inlineXml(child, ctx, { italic: true })).join(""), { align: "center" }));
      continue;
    }
    if (hasBlockChild(el)) {
      out.push(blocksXml(el, ctx));
      continue;
    }
    if (tag === "p") {
      const align = (el.style.textAlign || el.getAttribute("align") || "").toLowerCase();
      const alignVal = align === "center" ? "center" : align === "right" ? "right" : align === "justify" ? "both" : undefined;
      const content = Array.from(el.childNodes).map((child) => inlineXml(child, ctx)).join("");
      if (content.replace(/<[^>]+>/g, "").trim() || content.includes("<w:drawing")) out.push(paragraph(content, { align: alignVal }));
      continue;
    }
    // div/section/article without nested blocks
    const content = Array.from(el.childNodes).map((child) => inlineXml(child, ctx)).join("");
    if (content.replace(/<[^>]+>/g, "").trim() || content.includes("<w:drawing")) out.push(paragraph(content));
  }
  flush();
  return out.join("");
}

/**
 * Converts sanitized Word-viewer HTML into a real .docx package.
 * Preserves headings, paragraphs, lists, tables, links, basic emphasis and
 * embedded images. Complex original Word layout is intentionally simplified.
 */
export async function buildDocxFromHtml(html: string): Promise<Uint8Array> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="docx-root">${html}</div>`, "text/html");
  const root = doc.getElementById("docx-root");
  if (!root) throw new Error("Could not read the edited Word content.");
  const sizes = await measureImages(doc);
  const ctx: BuildContext = {
    media: [],
    imageRelBySrc: new Map(),
    hyperlinks: [],
    hyperlinkByUrl: new Map(),
    numbering: [],
    nextRel: 1,
    nextNumId: 0,
    nextDrawingId: 0,
  };
  for (const [src, size] of sizes) {
    const parsed = dataUriBytes(src);
    if (!parsed) continue;
    const id = ctx.media.length + 1;
    ctx.media.push({ id, ext: parsed.ext, mime: parsed.mime, bytes: parsed.bytes });
    const relId = `rIdImg${id}`;
    ctx.imageRelBySrc.set(src, { relId, width: size.width, height: size.height, mediaId: id });
  }

  const body = blocksXml(root, ctx) || paragraph("");
  const mediaTypes = Array.from(new Set(ctx.media.map((item) => item.ext)));
  const defaultTypes = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    ...mediaTypes.map((ext) => {
      const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
      return `<Default Extension="${ext}" ContentType="${mime}"/>`;
    }),
  ].join("");
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaultTypes}` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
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
    ctx.media.map((item) => `<Relationship Id="rIdImg${item.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${item.id}.${item.ext}"/>`).join("") +
    ctx.hyperlinks.map((link) => `<Relationship Id="${link.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(link.url)}" TargetMode="External"/>`).join("") +
    `</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
    [1, 2, 3, 4, 5, 6].map((level) => `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${level <= 2 ? 280 : 200}" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[36, 30, 26, 24, 22, 22][level - 1]}"/><w:szCs w:val="${[36, 30, 26, 24, 22, 22][level - 1]}"/></w:rPr></w:style>`).join("") +
    `</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr></w:lvl></w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>` +
    ctx.numbering.map((entry) => `<w:num w:numId="${entry.numId}"><w:abstractNumId w:val="${entry.abstractId}"/>${entry.abstractId === 1 ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ""}</w:num>`).join("") +
    `</w:numbering>`;

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>Edited Word document</dc:title><dc:creator>Africa of Hope Portal</dc:creator><cp:lastModifiedBy>Africa of Hope Portal</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Africa of Hope Portal</Application></Properties>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", contentTypes);
  zip.folder("_rels")?.file(".rels", rootRels);
  zip.folder("docProps")?.file("core.xml", coreXml);
  zip.folder("docProps")?.file("app.xml", appXml);
  const word = zip.folder("word");
  word?.file("document.xml", documentXml);
  word?.file("styles.xml", stylesXml);
  word?.file("numbering.xml", numberingXml);
  word?.folder("_rels")?.file("document.xml.rels", documentRels);
  for (const item of ctx.media) word?.folder("media")?.file(`image${item.id}.${item.ext}`, item.bytes);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

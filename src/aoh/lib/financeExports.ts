import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import JSZip from "jszip";

export const OFFICIAL_SCHOOL_NAME = "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES";
export const OFFICIAL_PARENT_NAME = "AFRICA OF HOPE, INC.";
export const OFFICIAL_MOTTO = "We are here to Heal, Educate and Empower.";
export const OFFICIAL_CONTACT = "Boystown Junction, Lower Margibi County, Liberia · +231 77 667 9963 · info@africaofhopelr.org";
const BRAND_GREEN = "16803C";
const BRAND_GREEN_DARK = "0F5132";
const BRAND_GOLD = "AA7A0A";

export interface ExportColumn {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
}

export type ExportCell = string | number | null | undefined;

export interface ExportBlock {
  title?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, ExportCell> | ExportCell[]>;
  totals?: Record<string, ExportCell>;
  note?: string;
}

export interface FinanceExportInput {
  title: string;
  subtitle?: string;
  meta?: string[];
  blocks: ExportBlock[];
  filename: string;
  sheetName?: string;
  orientation?: "portrait" | "landscape";
}

function cellValue(row: Record<string, ExportCell> | ExportCell[], column: ExportColumn, index: number): ExportCell {
  if (Array.isArray(row)) return row[index];
  return row[column.key];
}

function cellText(value: ExportCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(value);
}

function safeFilename(name: string, ext: string): string {
  const base = name.replace(/\.(pdf|xlsx)$/i, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "africa-of-hope-report";
  return `${base}.${ext}`;
}

function todayLabel(): string {
  return new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/logo/aoh-logo.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("logo read failed"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/* ── Excel (.xlsx) built with JSZip; no extra dependency ─────────────────── */

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let n = index + 1;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function sheetXml(input: FinanceExportInput, block: ExportBlock): { xml: string; widths: number[] } {
  const rows: string[] = [];
  const allColumns = block.columns;
  const widths = allColumns.map((column) => {
    let width = column.header.length + 2;
    for (const row of block.rows.slice(0, 300)) {
      width = Math.max(width, cellText(cellValue(row, column, allColumns.indexOf(column))).length + 2);
    }
    return Math.min(Math.max(width, 10), 46);
  });

  const addRow = (cells: Array<{ value: ExportCell; style: number }>) => {
    const rowNumber = rows.length + 1;
    const xml = cells.map((cell, idx) => {
      const ref = `${columnName(idx)}${rowNumber}`;
      const value = cell.value;
      if (typeof value === "number" && Number.isFinite(value)) {
        return `<c r="${ref}" s="${cell.style}"><v>${value}</v></c>`;
      }
      return `<c r="${ref}" s="${cell.style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cellText(value))}</t></is></c>`;
    }).join("");
    rows.push(`<row r="${rowNumber}">${xml}</row>`);
  };

  const span = Math.max(allColumns.length, 1);
  const title = OFFICIAL_SCHOOL_NAME;
  addRow([{ value: title, style: 1 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 1 }))]);
  addRow([{ value: `${OFFICIAL_PARENT_NAME} · ${OFFICIAL_MOTTO}`, style: 2 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 2 }))]);
  addRow([{ value: input.title, style: 4 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 4 }))]);
  if (input.subtitle) addRow([{ value: input.subtitle, style: 5 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 5 }))]);
  const metaParts = [...(input.meta ?? []), `Generated: ${todayLabel()}`];
  addRow([{ value: metaParts.join(" · "), style: 5 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 5 }))]);
  addRow(Array.from({ length: span }, () => ({ value: "", style: 0 })));

  if (block.title) {
    addRow([{ value: block.title, style: 4 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 4 }))]);
  }
  addRow(allColumns.map((column) => ({ value: column.header, style: 3 })));
  for (const row of block.rows) {
    addRow(allColumns.map((column, idx) => {
      const value = cellValue(row, column, idx);
      return { value, style: typeof value === "number" && Number.isFinite(value) ? 6 : 4 };
    }));
  }
  if (block.totals) {
    addRow(allColumns.map((column) => {
      const value = block.totals?.[column.key] ?? "";
      return { value, style: typeof value === "number" && Number.isFinite(value) ? 8 : 7 };
    }));
  }
  if (block.note) {
    addRow([{ value: block.note, style: 5 }, ...Array.from({ length: span - 1 }, () => ({ value: "", style: 5 }))]);
  }
  void input;

  const cols = widths.map((width, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${rows.join("")}</sheetData></worksheet>`;
  return { xml, widths };
}

function safeSheetName(name: string, used: Set<string>): string {
  const base = (name || "Report").replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Report";
  let candidate = base;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${i})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    i += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

const XLSX_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
<fonts count="6">
<font><sz val="11"/><name val="Calibri"/><color rgb="FF111812"/></font>
<font><b/><sz val="14"/><name val="Calibri"/><color rgb="FF${BRAND_GREEN_DARK}"/></font>
<font><i/><sz val="9"/><name val="Calibri"/><color rgb="FF6B7280"/></font>
<font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF${BRAND_GREEN_DARK}"/></font>
<font><sz val="9"/><name val="Calibri"/><color rgb="FF6B7280"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_GREEN}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEAF7EF"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFD5E3D9"/></left><right style="thin"><color rgb="FFD5E3D9"/></right><top style="thin"><color rgb="FFD5E3D9"/></top><bottom style="thin"><color rgb="FFD5E3D9"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export async function exportFinanceXlsx(input: FinanceExportInput): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const blocks = input.blocks.length ? input.blocks : [{ columns: [], rows: [] }];
  const sheets = blocks.map((block, idx) => {
    const name = safeSheetName(blocks.length === 1 ? (input.sheetName || input.title) : (block.title || input.sheetName || `Report ${idx + 1}`), usedNames);
    const { xml } = sheetXml(input, block);
    zip.file(`xl/worksheets/sheet${idx + 1}.xml`, xml);
    return { name, id: idx + 1 };
  });
  const sheetList = sheets.map((s) => `<sheet name="${xmlEscape(s.name)}" sheetId="${s.id}" r:id="rId${s.id}"/>`).join("");
  const sheetRels = sheets.map((s) => `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`).join("");
  const contentOverrides = sheets.map((s) => `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");

  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${contentOverrides}
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheetList}</sheets>
</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  zip.file("xl/styles.xml", XLSX_STYLES);

  const blob = await zip.generateAsync({ mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", type: "blob" });
  triggerDownload(blob, safeFilename(input.filename, "xlsx"));
}

/* ── PDF report builder with the official logo, motto and branding ───────── */

const PAGE_MARGIN = 12;
const HEADER_LIMIT = 30;

function drawBrandHeader(doc: jsPDF, logo: string | null, compact = false): void {
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, compact ? 26 : 34, "F");
  if (logo) {
    try {
      doc.addImage(logo, "PNG", PAGE_MARGIN, compact ? 4 : 6, compact ? 14 : 18, compact ? 14 : 18);
    } catch {
      /* logo optional */
    }
  } else {
    doc.setFillColor(22, 128, 60);
    doc.roundedRect(PAGE_MARGIN, compact ? 4 : 6, compact ? 14 : 18, compact ? 14 : 18, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(compact ? 8 : 9);
    doc.text("AOH", PAGE_MARGIN + (compact ? 7 : 9), compact ? 13 : 17, { align: "center" });
  }
  const textX = PAGE_MARGIN + (compact ? 18 : 23);
  doc.setTextColor(15, 81, 50);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 9.5 : 12.5);
  doc.text(OFFICIAL_SCHOOL_NAME, textX, compact ? 8 : 11);
  doc.setTextColor(70, 82, 75);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6.5 : 7.5);
  doc.text(OFFICIAL_PARENT_NAME, textX, compact ? 12.5 : 16.5);
  doc.setTextColor(170, 122, 10);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 7 : 8);
  doc.text(OFFICIAL_MOTTO, textX, compact ? 16.5 : 21);
  if (!compact) {
    doc.setTextColor(90, 100, 95);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(OFFICIAL_CONTACT, textX, 25.5);
  }
  const rightText = compact ? "FINANCE REPORT" : "OFFICIAL FINANCE REPORT";
  doc.setTextColor(22, 128, 60);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 7 : 8);
  doc.text(rightText, pageW - PAGE_MARGIN, compact ? 8 : 11, { align: "right" });
  doc.setTextColor(90, 100, 95);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6 : 7);
  doc.text(`Generated: ${todayLabel()}`, pageW - PAGE_MARGIN, compact ? 12.5 : 16.5, { align: "right" });
  const lineY = compact ? 20 : 29;
  doc.setDrawColor(22, 128, 60);
  doc.setLineWidth(0.7);
  doc.line(PAGE_MARGIN, lineY, pageW - PAGE_MARGIN, lineY);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.5);
  doc.line(PAGE_MARGIN, lineY + 1.3, PAGE_MARGIN + 48, lineY + 1.3);
}

function drawPageFooter(doc: jsPDF, logo: string | null): void {
  const total = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(213, 227, 217);
    doc.setLineWidth(0.2);
    doc.line(PAGE_MARGIN, pageH - 10, pageW - PAGE_MARGIN, pageH - 10);
    doc.setTextColor(90, 100, 95);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.3);
    doc.text(`${OFFICIAL_SCHOOL_NAME} · ${OFFICIAL_MOTTO}`, PAGE_MARGIN, pageH - 6.2);
    doc.text(`Page ${i} of ${total}`, pageW - PAGE_MARGIN, pageH - 6.2, { align: "right" });
  }
  void logo;
}

export async function exportFinancePdf(input: FinanceExportInput): Promise<void> {
  const logo = await loadLogoDataUrl();
  const orientation = input.orientation ?? "landscape";
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  drawBrandHeader(doc, logo, false);

  doc.setTextColor(17, 24, 18);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(input.title, PAGE_MARGIN, 38);
  let y = 43;
  if (input.subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(90, 100, 95);
    const lines = doc.splitTextToSize(input.subtitle, pageW - PAGE_MARGIN * 2).slice(0, 2);
    doc.text(lines, PAGE_MARGIN, y);
    y += lines.length * 3.5;
  }
  if (input.meta?.length) {
    doc.setFontSize(7);
    doc.setTextColor(90, 100, 95);
    doc.text(input.meta.join("  ·  "), PAGE_MARGIN, y);
    y += 3.5;
  }
  y += 3;

  const blocks = input.blocks.length ? input.blocks : [{ columns: [], rows: [] }];
  for (const block of blocks) {
    if (block.title) {
      if (y > pageH - 30) {
        doc.addPage();
        drawBrandHeader(doc, logo, true);
        y = 26;
      }
      doc.setTextColor(15, 81, 50);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(block.title, PAGE_MARGIN, y);
      y += 2;
    }
    const head = [block.columns.map((c) => c.header)];
    const body = block.rows.map((row) => block.columns.map((column, idx) => cellText(cellValue(row, column, idx))));
    if (block.totals) {
      body.push(block.columns.map((column) => cellText(block.totals?.[column.key] ?? "")));
    }
    autoTable(doc, {
      head,
      body,
      startY: y,
      margin: { top: 34, left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 14 },
      theme: "grid",
      styles: { font: "helvetica", fontSize: 7, cellPadding: 1.5, overflow: "linebreak", lineColor: [213, 227, 217], lineWidth: 0.1, textColor: [17, 24, 18], valign: "top" },
      headStyles: { fillColor: [22, 128, 60], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.2, halign: "left" },
      alternateRowStyles: { fillColor: [246, 250, 247] },
      columnStyles: Object.fromEntries(block.columns.map((column, idx) => [idx, { halign: column.align ?? (column.header.toLowerCase().includes("amount") || column.header.toLowerCase().includes("balance") || column.header.toLowerCase().includes("paid") || column.header.toLowerCase().includes("fees") || column.header.toLowerCase().includes("total") || column.header.toLowerCase().includes("count") ? "right" : "left") }])),
      didParseCell: (data) => {
        if (block.totals && data.section === "body" && data.row.index === body.length - 1) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [234, 247, 239];
          data.cell.styles.textColor = [15, 81, 50];
        }
      },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) drawBrandHeader(doc, logo, true);
      },
    });
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
    y = finalY + 4;
    if (block.note) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7);
      doc.setTextColor(90, 100, 95);
      const noteLines = doc.splitTextToSize(block.note, pageW - PAGE_MARGIN * 2);
      if (y + noteLines.length * 3.2 > pageH - 16) {
        doc.addPage();
        drawBrandHeader(doc, logo, true);
        y = 26;
      }
      doc.text(noteLines, PAGE_MARGIN, y);
      y += noteLines.length * 3.2;
    }
    y += 4;
  }

  drawPageFooter(doc, logo);
  triggerDownload(doc.output("blob"), safeFilename(input.filename, "pdf"));
}

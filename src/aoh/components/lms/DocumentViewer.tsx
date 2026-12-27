import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileType2,
  Loader2,
  Presentation,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { extensionOf, formatBytesLabel } from "@/aoh/lib/multimedia";

export interface DocumentViewerProps {
  src: string;
  title: string;
  mime?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  downloadUrl?: string | null;
  onOpenFlipbook?: () => void;
  className?: string;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
    if (rows.length >= 500) break;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim().length));
}

/** PDF, Office (DOC/XLS/PPT), TXT and CSV reader with open/download fallback. */
export default function DocumentViewer({ src, title, mime, fileName, fileSize, downloadUrl, onOpenFlipbook, className }: DocumentViewerProps) {
  const resolvedName = fileName || title;
  const ext = extensionOf(resolvedName) || extensionOf(src);
  const lowerMime = (mime ?? "").toLowerCase();
  const isPdf = lowerMime === "application/pdf" || ext === "pdf";
  const isCsv = lowerMime === "text/csv" || ext === "csv";
  const isText = !isPdf && !isCsv && (lowerMime.startsWith("text/") || ["txt", "md", "vtt", "json", "log"].includes(ext));
  const [text, setText] = useState("");
  const [textError, setTextError] = useState("");
  const [textLoading, setTextLoading] = useState(false);

  useEffect(() => {
    if (!isText && !isCsv) { setText(""); setTextError(""); setTextLoading(false); return; }
    let active = true;
    setTextLoading(true);
    setTextError("");
    setText("");
    fetch(src)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Could not read this file (${res.status}).`);
        return res.text();
      })
      .then((body) => { if (active) setText(body.slice(0, 400_000)); })
      .catch((err) => { if (active) setTextError(err instanceof Error ? err.message : "Could not read this file."); })
      .finally(() => { if (active) setTextLoading(false); });
    return () => { active = false; };
  }, [src, isText, isCsv]);

  const csvRows = useMemo(() => (isCsv && text ? parseCsv(text) : []), [isCsv, text]);

  const office = !isPdf && !isText && !isCsv;
  const officeMeta = ext === "xls" || ext === "xlsx" || lowerMime.includes("excel") || lowerMime.includes("spreadsheet")
    ? { icon: FileSpreadsheet, label: "Spreadsheet", color: "from-emerald-600 to-emerald-800", hint: "This spreadsheet can be opened in Excel, LibreOffice Calc or Google Sheets, or downloaded for offline use." }
    : ext === "ppt" || ext === "pptx" || lowerMime.includes("powerpoint") || lowerMime.includes("presentation")
      ? { icon: Presentation, label: "Presentation", color: "from-orange-500 to-rose-700", hint: "This presentation can be opened in PowerPoint, LibreOffice Impress or Google Slides, or downloaded for offline use." }
      : ext === "doc" || ext === "docx" || lowerMime.includes("word")
        ? { icon: FileText, label: "Word document", color: "from-sky-600 to-blue-800", hint: "This document can be opened in Word, LibreOffice Writer or Google Docs, or downloaded for offline use." }
        : { icon: FileType2, label: ext ? `${ext.toUpperCase()} file` : "File", color: "from-slate-600 to-slate-800", hint: "Open or download this file to view it." };
  const OfficeIcon = officeMeta.icon;

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-white text-slate-900 shadow-sm", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="truncate text-sm font-semibold">{resolvedName}</span>
          {fileSize ? <span className="shrink-0 text-[11px] text-slate-500">{formatBytesLabel(fileSize)}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isPdf && onOpenFlipbook && (
            <button type="button" onClick={onOpenFlipbook} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800">
              <BookOpen className="h-3.5 w-3.5" /> Flipbook mode
            </button>
          )}
          <a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800">
            <ExternalLink className="h-3.5 w-3.5" /> Open
          </a>
          <a href={downloadUrl || src} download={resolvedName} target={downloadUrl ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800">
            <Download className="h-3.5 w-3.5" /> Download
          </a>
        </div>
      </div>

      {isPdf && (
        <div>
          {onOpenFlipbook && (
            <p className="border-b border-emerald-100 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
              Reading a manual or textbook? Switch to <strong>Flipbook mode</strong> for page turning, chapters, bookmarks and reading progress.
            </p>
          )}
          <iframe title={title} src={`${src}#view=FitH&navpanes=0`} className="h-[65vh] min-h-[420px] w-full bg-slate-100" />
        </div>
      )}

      {(isText || isCsv) && (
        <div className="max-h-[65vh] min-h-[220px] overflow-auto bg-white p-3 sm:p-4">
          {textLoading && <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading document…</div>}
          {textError && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {textError} Use Open or Download above.
            </div>
          )}
          {!textLoading && !textError && isCsv && csvRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead>
                  <tr>
                    {csvRows[0].map((cell, i) => (
                      <th key={i} className="sticky top-0 border border-slate-200 bg-emerald-50 px-2.5 py-2 font-bold text-emerald-900">{cell || `Column ${i + 1}`}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {csvRows.slice(1).map((r, ri) => (
                    <tr key={ri} className={ri % 2 ? "bg-slate-50/60" : "bg-white"}>
                      {r.map((cell, ci) => <td key={ci} className="border border-slate-200 px-2.5 py-1.5 align-top text-slate-700">{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-slate-400">Showing up to {csvRows.length} rows. Download the file for the complete sheet.</p>
            </div>
          )}
          {!textLoading && !textError && isCsv && csvRows.length === 0 && text.trim().length > 0 && (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6 text-slate-700">{text}</pre>
          )}
          {!textLoading && !textError && !isCsv && (
            <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-800">{text || "This document is empty."}</pre>
          )}
        </div>
      )}

      {office && (
        <div className="flex flex-col items-center px-5 py-10 text-center">
          <div className={cn("flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg", officeMeta.color)}>
            <OfficeIcon className="h-8 w-8" />
          </div>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">{officeMeta.label} · {ext?.toUpperCase() || "FILE"}</p>
          <h3 className="mt-1 max-w-md break-words text-base font-bold text-slate-900">{title}</h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">{officeMeta.hint}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800">
              <ExternalLink className="h-4 w-4" /> Open file
            </a>
            <a href={downloadUrl || src} download={resolvedName} target={downloadUrl ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50">
              <Download className="h-4 w-4" /> Download
            </a>
          </div>
          <p className="mt-3 text-[11px] text-slate-400">Files open securely through a short-lived private link.</p>
        </div>
      )}
    </div>
  );
}

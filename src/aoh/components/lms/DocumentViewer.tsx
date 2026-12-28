import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileType2,
  Loader2,
  Presentation,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { documentFormat, extensionOf, formatBytesLabel, type DocumentFormat, type ViewerState } from "@/aoh/lib/multimedia";

const FlipbookViewer = lazy(() => import("./FlipbookViewer"));
const EpubViewer = lazy(() => import("./EpubViewer"));
const PptxViewer = lazy(() => import("./PptxViewer"));
const WordViewer = lazy(() => import("./WordViewer"));

export interface DocumentViewerProps {
  src: string;
  title: string;
  mime?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  downloadUrl?: string | null;
  initialPage?: number;
  bookmarks?: number[];
  initialCfi?: string;
  initialSlide?: number;
  onViewerStateChange?: (patch: Partial<ViewerState>) => void;
  onRefreshUrl?: () => Promise<string>;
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

const FORMAT_META: Record<Exclude<DocumentFormat, "pdf" | "epub" | "pptx" | "docx" | "csv" | "text">, { icon: typeof FileText; label: string; message: string }> = {
  spreadsheet: {
    icon: FileSpreadsheet,
    label: "Spreadsheet",
    message: "Spreadsheets (.xls/.xlsx) cannot be displayed in the built-in reader. Download the file to open it in Excel, LibreOffice Calc or Google Sheets.",
  },
  "legacy-office": {
    icon: FileText,
    label: "Legacy Office document",
    message: "Older binary Office formats (.doc/.ppt) cannot be rendered in the built-in reader. Download the file, or ask your instructor to upload a DOCX or PPTX version.",
  },
  unsupported: {
    icon: FileType2,
    label: "Unsupported format",
    message: "This file format is not supported by the built-in reader. Download the file to open it with a compatible application.",
  },
};

/**
 * Unified document renderer. Identifies the uploaded file from its MIME type,
 * extension and name and opens the correct embedded reader:
 * PDF.js (PDF), EPUB.js (EPUB), PPTXjs (PPTX), Mammoth.js (DOCX), plus the
 * built-in text/CSV readers. Unsupported and legacy formats get a clear message
 * and an authorised download option instead of a broken frame.
 */
export default function DocumentViewer({
  src,
  title,
  mime,
  fileName,
  fileSize,
  downloadUrl,
  initialPage = 0,
  bookmarks = [],
  initialCfi,
  initialSlide = 0,
  onViewerStateChange,
  onRefreshUrl,
  className,
}: DocumentViewerProps) {
  const resolvedName = fileName || title || "Document";
  const ext = extensionOf(resolvedName) || extensionOf(src);
  const format = documentFormat(mime, resolvedName, src);
  const isTextLike = format === "text" || format === "csv";
  const [activeSrc, setActiveSrc] = useState(src);
  useEffect(() => { setActiveSrc(src); }, [src]);
  const [text, setText] = useState("");
  const [textError, setTextError] = useState("");
  const [textLoading, setTextLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!isTextLike) { setText(""); setTextError(""); setTextLoading(false); return; }
    let active = true;
    setTextLoading(true);
    setTextError("");
    setText("");
    (async () => {
      try {
        const res = await fetch(activeSrc);
        if (!res.ok) throw new Error(`Could not read this file (${res.status}). The secure link may have expired.`);
        const body = await res.text();
        if (active) setText(body.slice(0, 400_000));
      } catch (err) {
        if (active) setTextError(err instanceof Error ? err.message : "Could not read this file.");
      } finally {
        if (active) setTextLoading(false);
      }
    })();
    return () => { active = false; };
  }, [activeSrc, isTextLike, refreshKey]);

  const csvRows = useMemo(() => (format === "csv" && text ? parseCsv(text) : []), [format, text]);

  const refreshLink = async () => {
    setRefreshing(true);
    setTextError("");
    try {
      if (onRefreshUrl) {
        const next = await onRefreshUrl();
        if (next) setActiveSrc(next);
      }
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setTextError(err instanceof Error ? err.message : "Could not refresh the secure document link.");
    } finally {
      setRefreshing(false);
    }
  };

  const download = downloadUrl || activeSrc;
  const fallback = () => (
    <Suspense fallback={<ViewerLoading title={title} />}>
      {format === "pdf" && (
        <FlipbookViewer
          src={activeSrc}
          title={title}
          initialPage={initialPage}
          bookmarks={bookmarks}
          onPageChange={(page) => onViewerStateChange?.({ currentPage: page })}
          onBookmarksChange={(next) => onViewerStateChange?.({ bookmarks: next })}
          onRefreshUrl={onRefreshUrl}
        />
      )}
      {format === "epub" && (
        <EpubViewer
          src={activeSrc}
          title={title}
          initialCfi={initialCfi}
          onLocationChange={(loc) => onViewerStateChange?.({ epubCfi: loc.cfi, epubProgress: Math.round(loc.percent * 100) })}
          onRefreshUrl={onRefreshUrl}
        />
      )}
      {format === "pptx" && (
        <PptxViewer
          src={activeSrc}
          title={title}
          initialSlide={initialSlide}
          onSlideChange={(index) => onViewerStateChange?.({ slideIndex: index })}
          onRefreshUrl={onRefreshUrl}
        />
      )}
      {format === "docx" && (
        <WordViewer src={activeSrc} title={title} fileName={resolvedName} downloadUrl={downloadUrl || undefined} onRefreshUrl={onRefreshUrl} />
      )}
    </Suspense>
  );

  if (format === "pdf" || format === "epub" || format === "pptx" || format === "docx") {
    return <div className={cn("min-w-0", className)}>{fallback()}</div>;
  }

  if (isTextLike) {
    return (
      <div className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-white text-slate-900 shadow-sm", className)}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-emerald-50/60 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-emerald-700" />
            <span className="truncate text-sm font-semibold">{resolvedName}</span>
            {fileSize ? <span className="shrink-0 text-[11px] text-slate-500">{formatBytesLabel(fileSize)}</span> : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <a href={activeSrc} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800">
              <ExternalLink className="h-3.5 w-3.5" /> Open
            </a>
            <a href={download} download={resolvedName} target={downloadUrl ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800">
              <Download className="h-3.5 w-3.5" /> Download
            </a>
          </div>
        </div>
        <div className="max-h-[65vh] min-h-[240px] overflow-auto bg-white p-3 sm:p-5">
          {textLoading && <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading document…</div>}
          {textError && (
            <div role="alert" className="flex flex-wrap items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span className="min-w-0 flex-1">{textError}</span>
              <button type="button" onClick={() => void refreshLink()} disabled={refreshing} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60">
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh access
              </button>
            </div>
          )}
          {!textLoading && !textError && format === "csv" && csvRows.length > 0 && (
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
          {!textLoading && !textError && format === "csv" && csvRows.length === 0 && text.trim().length > 0 && (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6 text-slate-700">{text}</pre>
          )}
          {!textLoading && !textError && format === "text" && (
            <div className="mx-auto max-w-3xl rounded-xl bg-[#fffdf8] px-4 py-6 font-serif text-[15px] leading-8 text-slate-800 ring-1 ring-amber-900/10 sm:px-8">
              <pre className="whitespace-pre-wrap break-words font-serif">{text || "This document is empty."}</pre>
            </div>
          )}
        </div>
      </div>
    );
  }

  const meta = FORMAT_META[format as keyof typeof FORMAT_META] ?? FORMAT_META.unsupported;
  const Icon = meta.icon;
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-amber-900/10 bg-white text-slate-900 shadow-sm", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-emerald-50/60 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="truncate text-sm font-semibold">{resolvedName}</span>
          {fileSize ? <span className="shrink-0 text-[11px] text-slate-500">{formatBytesLabel(fileSize)}</span> : null}
        </div>
        <a href={download} download={resolvedName} target={downloadUrl ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800">
          <Download className="h-3.5 w-3.5" /> Download
        </a>
      </div>
      <div className="flex flex-col items-center px-5 py-10 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-700 to-emerald-950 text-white shadow-lg">
          <Icon className="h-8 w-8" />
        </div>
        <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">{meta.label} · {ext?.toUpperCase() || "FILE"}</p>
        <h3 className="mt-1 max-w-md break-words text-base font-bold text-slate-900">{title}</h3>
        <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">{meta.message}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <a href={download} download={resolvedName} target={downloadUrl ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800">
            <Download className="h-4 w-4" /> Download file
          </a>
          <a href={activeSrc} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50">
            <ExternalLink className="h-4 w-4" /> Open in new tab
          </a>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">Private files open through a short-lived authorised link.</p>
      </div>
    </div>
  );
}

function ViewerLoading({ title }: { title: string }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-900/10 bg-emerald-50/40 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
      <p className="text-xs font-semibold">Loading reader for {title}…</p>
    </div>
  );
}

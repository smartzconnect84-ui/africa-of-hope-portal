import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileType2,
  Loader2,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Save,
  X,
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
  /** When provided, CSV and text files can be edited and saved in place. */
  onSaveText?: (text: string) => Promise<void>;
  /** When provided, Word .docx files can be edited and saved in place. */
  onSaveDocx?: (bytes: Uint8Array) => Promise<void>;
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

function rowsToCsv(rows: string[][]): string {
  return rows.map((row) => row.map((cell) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(",")).join("\n");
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
  onSaveText,
  onSaveDocx,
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
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [draftRows, setDraftRows] = useState<string[][]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setEditing(false);
    setDraftText("");
    setDraftRows([]);
    setSaveError("");
  }, [activeSrc]);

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
  const editable = Boolean(onSaveText) && isTextLike;
  const editColumns = draftRows.reduce((max, row) => Math.max(max, row.length), 0);

  const startEdit = () => {
    if (format === "csv") setDraftRows(parseCsv(text).map((row) => [...row]));
    else setDraftText(text);
    setSaveError("");
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setSaveError("");
  };
  const saveEdit = async () => {
    if (!onSaveText) return;
    const next = format === "csv" ? rowsToCsv(draftRows) : draftText;
    setSaving(true);
    setSaveError("");
    try {
      await onSaveText(next);
      setText(next);
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save this document.");
    } finally {
      setSaving(false);
    }
  };
  const updateCell = (rowIndex: number, colIndex: number, value: string) => {
    setDraftRows((rows) => {
      const next = rows.map((row) => [...row]);
      while (next.length <= rowIndex) next.push([]);
      while (next[rowIndex].length <= colIndex) next[rowIndex].push("");
      next[rowIndex][colIndex] = value;
      return next;
    });
  };
  const addRow = () => setDraftRows((rows) => {
    const cols = Math.max(1, ...rows.map((row) => row.length));
    return [...rows, Array(cols).fill("")];
  });
  const addColumn = () => setDraftRows((rows) => (rows.length ? rows.map((row) => [...row, ""]) : [["Column 1", "Column 2"]]));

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
        <WordViewer src={activeSrc} title={title} fileName={resolvedName} downloadUrl={downloadUrl || undefined} onRefreshUrl={onRefreshUrl} onSaveDocx={onSaveDocx} />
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
            {editable && !editing && (
              <button type="button" onClick={startEdit} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800">
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            )}
            {editable && editing && (
              <>
                <button type="button" onClick={() => void saveEdit()} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save changes
                </button>
                <button type="button" onClick={cancelEdit} disabled={saving} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 disabled:opacity-60">
                  <X className="h-3.5 w-3.5" /> Cancel
                </button>
              </>
            )}
            {!editing && (
              <>
                <a href={activeSrc} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800">
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
                <a href={download} download={resolvedName} target={downloadUrl ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800">
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              </>
            )}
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
          {!textLoading && !textError && editing && format === "csv" && (
            <div>
              {saveError && <p role="alert" className="mb-2 rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-700">{saveError}</p>}
              <div className="mb-2 flex flex-wrap gap-2">
                <button type="button" onClick={addRow} className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"><Plus className="h-3.5 w-3.5" /> Add row</button>
                <button type="button" onClick={addColumn} className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"><Plus className="h-3.5 w-3.5" /> Add column</button>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr>
                      {Array.from({ length: Math.max(1, editColumns) }, (_, ci) => (
                        <th key={ci} className="border border-slate-200 bg-emerald-50 p-1">
                          <input aria-label={`Column ${ci + 1} heading`} value={draftRows[0]?.[ci] ?? ""} onChange={(e) => updateCell(0, ci, e.target.value)} className="w-full min-w-24 rounded border border-transparent bg-transparent px-1.5 py-1 font-bold text-emerald-900 outline-none focus:border-emerald-500 focus:bg-white" />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {draftRows.slice(1).map((row, ri) => (
                      <tr key={ri}>
                        {Array.from({ length: Math.max(1, editColumns) }, (_, ci) => (
                          <td key={ci} className="border border-slate-200 p-1 align-top">
                            <input aria-label={`Row ${ri + 2}, column ${ci + 1}`} value={row[ci] ?? ""} onChange={(e) => updateCell(ri + 1, ci, e.target.value)} className="w-full min-w-24 rounded border border-transparent bg-transparent px-1.5 py-1 text-slate-700 outline-none focus:border-emerald-500" />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {draftRows.length === 0 && <p className="mt-2 text-xs text-slate-500">Add a row to start writing this table.</p>}
              <p className="mt-2 text-[11px] text-slate-400">Edit any cell. Save changes writes the updated CSV to this private file.</p>
            </div>
          )}
          {!textLoading && !textError && editing && format === "text" && (
            <div>
              {saveError && <p role="alert" className="mb-2 rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-700">{saveError}</p>}
              <textarea aria-label="Edit document text" value={draftText} onChange={(e) => setDraftText(e.target.value)} rows={16} className="w-full resize-y rounded-xl border border-slate-200 bg-[#fffdf8] p-4 font-serif text-[15px] leading-8 text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
              <p className="mt-2 text-[11px] text-slate-400">Save changes writes the updated text to this private file.</p>
            </div>
          )}
          {!textLoading && !textError && !editing && format === "csv" && csvRows.length > 0 && (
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
          {!textLoading && !textError && !editing && format === "csv" && csvRows.length === 0 && text.trim().length > 0 && (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6 text-slate-700">{text}</pre>
          )}
          {!textLoading && !textError && !editing && format === "text" && (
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

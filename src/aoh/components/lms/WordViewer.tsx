import { useCallback, useEffect, useRef, useState } from "react";
import mammoth from "mammoth";
import DOMPurify from "dompurify";
import {
  AlertTriangle,
  BookOpen,
  Download,
  FileText,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { buildDocxFromHtml } from "@/aoh/lib/docxEdit";

export interface WordViewerProps {
  src: string;
  title: string;
  fileName?: string | null;
  downloadUrl?: string | null;
  onRefreshUrl?: () => Promise<string>;
  /** When provided, staff can edit the document and save an updated DOCX. */
  onSaveDocx?: (bytes: Uint8Array) => Promise<void>;
  className?: string;
}

const WORD_ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "strong", "b", "em", "i", "u", "s",
  "ul", "ol", "li", "blockquote", "pre", "code", "a", "img", "span", "div", "sub", "sup",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col", "mark", "del",
];
const WORD_ALLOWED_ATTR = ["href", "src", "alt", "title", "colspan", "rowspan", "width", "height", "align", "start"];

/** DOCX content is untrusted; strip scripts, event handlers, styles and embedded frames. */
export function sanitizeWordHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: WORD_ALLOWED_TAGS,
    ALLOWED_ATTR: WORD_ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button", "link", "meta", "base", "video", "audio"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "style", "srcset", "formaction"],
  });
}

/**
 * Mammoth.js DOCX reader. Converts the real Word package to semantic HTML
 * (headings, paragraphs, lists, supported tables, embedded images), sanitises
 * it, and shows it in a clean book-like page. Complex Word layout, columns,
 * floating shapes and exact typography are simplified — this is a reading view,
 * not a pixel-perfect page proof.
 */
export default function WordViewer({
  src,
  title,
  fileName,
  downloadUrl,
  onRefreshUrl,
  onSaveDocx,
  className,
}: WordViewerProps) {
  const articleRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [activeSrc, setActiveSrc] = useState(src);
  useEffect(() => { setActiveSrc(src); }, [src]);
  useEffect(() => { setEditing(false); setSaveError(""); }, [activeSrc]);
  const [html, setHtml] = useState("");
  const [warnings, setWarnings] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [fontSize, setFontSize] = useState(100);
  const [theme, setTheme] = useState<"paper" | "white">("paper");
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const editable = Boolean(onSaveDocx);

  const refresh = useCallback(async () => {
    if (!onRefreshUrl) return;
    setRefreshing(true);
    setError("");
    try {
      const next = await onRefreshUrl();
      if (next) setActiveSrc(next);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh the secure document link.");
    } finally {
      setRefreshing(false);
    }
  }, [onRefreshUrl]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setHtml("");
    setWarnings(0);
    (async () => {
      try {
        const response = await fetch(activeSrc);
        if (!response.ok) throw new Error(`The Word document could not be downloaded (error ${response.status}).`);
        const buffer = await response.arrayBuffer();
        if (active) {
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (!active) return;
          setHtml(sanitizeWordHtml(result.value || ""));
          setWarnings((result.messages ?? []).filter((message) => message.type === "warning").length);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "This Word document could not be opened. The file may be damaged or the secure link expired.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [activeSrc, reloadKey]);

  // Open links safely in a new tab; never let document content navigate the reader page.
  const handleArticleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest("a");
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href") || "";
    if (/^https?:\/\//i.test(href) || href.startsWith("mailto:") || href.startsWith("tel:")) {
      window.open(href, "_blank", "noopener,noreferrer");
    }
  };

  const saveDocx = async () => {
    if (!onSaveDocx || !editorRef.current) return;
    setSaving(true);
    setSaveError("");
    try {
      const clean = sanitizeWordHtml(editorRef.current.innerHTML || "");
      const bytes = await buildDocxFromHtml(clean);
      await onSaveDocx(bytes);
      setHtml(clean);
      setWarnings(0);
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save this Word document.");
    } finally {
      setSaving(false);
    }
  };

  const download = downloadUrl || activeSrc;
  const articleClass = cn(
    "mx-auto w-full max-w-3xl break-words rounded-xl px-4 py-6 font-serif text-[16px] leading-8 text-slate-800 shadow-[0_18px_45px_-22px_rgba(55,38,10,0.4)] ring-1 ring-amber-900/10 sm:px-10 sm:py-12",
    theme === "white" ? "bg-white" : "bg-[#fffdf8]",
    "[&_a]:font-semibold [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2",
    "[&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-400 [&_blockquote]:bg-amber-50/60 [&_blockquote]:py-1 [&_blockquote]:pl-4 [&_blockquote]:text-slate-700",
    "[&_h1]:mb-4 [&_h1]:mt-0 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:leading-tight [&_h1]:text-emerald-950 [&_h2]:mb-3 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-tight [&_h2]:text-emerald-950 [&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:leading-tight [&_h3]:text-emerald-900 [&_h4]:mb-2 [&_h4]:mt-4 [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-emerald-900",
    "[&_img]:my-4 [&_img]:mx-auto [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg [&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_p]:whitespace-pre-wrap [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-slate-950 [&_pre]:p-4 [&_pre]:font-sans [&_pre]:text-xs [&_pre]:text-slate-100",
    "[&_table]:my-4 [&_table]:block [&_table]:w-full [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-top [&_td]:text-sm [&_th]:border [&_th]:border-slate-300 [&_th]:bg-emerald-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-sm [&_th]:font-semibold [&_th]:text-emerald-950 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6",
  );

  if (error) {
    return (
      <div className={cn("overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/70 text-slate-900", className)}>
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertTriangle className="h-8 w-8 text-amber-600" />
          <p className="max-w-md text-sm font-semibold text-amber-950">{error}</p>
          <p className="max-w-md text-xs leading-5 text-amber-900/75">This document is private and opens through a short-lived secure link.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {onRefreshUrl && (
              <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh secure link
              </button>
            )}
            <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-950 transition hover:bg-amber-100">
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-[#f7f3ea] text-slate-900 shadow-sm", className)} data-aoh-word-reader>
      <div className="flex flex-wrap items-center gap-2 border-b border-amber-900/10 bg-gradient-to-r from-emerald-950 to-emerald-900 px-3 py-2 text-white">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-emerald-950"><FileText className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{title}</p>
            <p className="truncate text-[11px] text-emerald-100/75">Word document · {fileName || "DOCX"}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {editable && !editing && (
            <button type="button" onClick={() => { setEditing(true); setSaveError(""); }} className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-amber-300">
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          )}
          {editable && editing && (
            <>
              <button type="button" onClick={() => void saveDocx()} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-amber-300 disabled:opacity-60">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save changes
              </button>
              <button type="button" onClick={() => { setEditing(false); setSaveError(""); }} disabled={saving} className="inline-flex items-center gap-1 rounded-lg border border-white/25 px-2.5 py-1.5 text-xs font-semibold text-white/90 transition hover:bg-white/10 disabled:opacity-60">
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
            </>
          )}
          <button type="button" onClick={() => setFontSize((s) => Math.max(85, s - 10))} aria-label="Smaller text" title="Smaller text" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><Minus className="h-3.5 w-3.5" /></button>
          <span className="w-9 text-center font-mono text-[11px] text-white/80">{fontSize}%</span>
          <button type="button" onClick={() => setFontSize((s) => Math.min(140, s + 10))} aria-label="Larger text" title="Larger text" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><Plus className="h-3.5 w-3.5" /></button>
          <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />
          <select
            aria-label="Reading theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as "paper" | "white")}
            className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-[11px] font-semibold text-white outline-none"
          >
            <option value="paper" className="text-slate-900">Paper</option>
            <option value="white" className="text-slate-900">White</option>
          </select>
          <a href={download} target="_blank" rel="noopener noreferrer" download={fileName || title} title="Download original DOCX" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/10">
            <Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Download</span>
          </a>
        </div>
      </div>

      <div className={cn("max-h-[min(76vh,760px)] overflow-y-auto overflow-x-hidden px-2 py-4 sm:px-6 sm:py-8", theme === "white" ? "bg-slate-100" : "bg-[radial-gradient(circle_at_top,#fffdf8,#e9e1d0)]")}>
        {editing ? (
          <div>
            {saveError && <p role="alert" className="mx-auto mb-3 max-w-3xl rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-700">{saveError}</p>}
            <p className="mx-auto mb-3 max-w-3xl text-center font-sans text-xs text-slate-500">Edit the text directly in the page. Save changes rebuilds the Word file with headings, paragraphs, lists, tables, links and images.</p>
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              spellCheck
              onClick={handleArticleClick}
              style={{ fontSize: `${fontSize}%` }}
              className={cn(articleClass, "min-h-[240px] outline-none ring-2 ring-emerald-500/60")}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
        ) : loading ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 text-emerald-900">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-xs font-semibold">Converting Word document for reading…</p>
          </div>
        ) : (
          <article
            ref={articleRef}
            onClick={handleArticleClick}
            style={{ fontSize: `${fontSize}%` }}
            className={cn(
              "mx-auto w-full max-w-3xl break-words rounded-xl px-4 py-6 font-serif text-[16px] leading-8 text-slate-800 shadow-[0_18px_45px_-22px_rgba(55,38,10,0.4)] ring-1 ring-amber-900/10 sm:px-10 sm:py-12",
              theme === "white" ? "bg-white" : "bg-[#fffdf8]",
              "[&_a]:font-semibold [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2",
              "[&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-400 [&_blockquote]:bg-amber-50/60 [&_blockquote]:py-1 [&_blockquote]:pl-4 [&_blockquote]:text-slate-700",
              "[&_h1]:mb-4 [&_h1]:mt-0 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:leading-tight [&_h1]:text-emerald-950 [&_h2]:mb-3 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-tight [&_h2]:text-emerald-950 [&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-emerald-900 [&_h4]:mb-2 [&_h4]:mt-4 [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-emerald-900",
              "[&_img]:my-4 [&_img]:mx-auto [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg [&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_p]:whitespace-pre-wrap [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-slate-950 [&_pre]:p-4 [&_pre]:font-sans [&_pre]:text-xs [&_pre]:text-slate-100",
              "[&_table]:my-4 [&_table]:block [&_table]:w-full [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-top [&_td]:text-sm [&_th]:border [&_th]:border-slate-300 [&_th]:bg-emerald-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-sm [&_th]:font-semibold [&_th]:text-emerald-950 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6",
            )}
          >
            {html ? (
              <div dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <p className="flex items-center justify-center gap-2 text-center font-sans text-sm text-slate-500"><BookOpen className="h-4 w-4" /> This document has no readable text.</p>
            )}
          </article>
        )}
      </div>

      <div className="border-t border-amber-900/10 bg-[#fffdf8] px-3 py-2 text-[11px] leading-4 text-slate-500">
        Converted from DOCX for on-screen reading. Headings, paragraphs, lists, supported tables and images are preserved, but complex Word layouts and exact typography may differ from the original file. Saved edits are rebuilt from this simplified content.
        {warnings > 0 ? ` ${warnings} formatting item${warnings === 1 ? " was" : "s were"} simplified.` : ""}
      </div>
    </div>
  );
}

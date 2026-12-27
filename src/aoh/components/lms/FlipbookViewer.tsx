import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Images,
  ListTree,
  Loader2,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";

interface OutlineEntry {
  title: string;
  page: number;
  depth: number;
}

interface RawOutlineItem {
  title?: string;
  dest?: string | unknown[] | null;
  items?: RawOutlineItem[];
}

export interface FlipbookViewerProps {
  src: string;
  title: string;
  initialPage?: number;
  bookmarks?: number[];
  onPageChange?: (pageIndex: number) => void;
  onBookmarksChange?: (bookmarks: number[]) => void;
  onComplete?: () => void;
  className?: string;
}

/**
 * Digital textbook/manual reader. The original PDF stays untouched: pages are
 * rendered with PDF.js, with turn animation, thumbnails, TOC, zoom, bookmarks,
 * touch navigation and full-screen reading.
 */
export default function FlipbookViewer({
  src,
  title,
  initialPage = 0,
  bookmarks = [],
  onPageChange,
  onBookmarksChange,
  onComplete,
  className,
}: FlipbookViewerProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const completedRef = useRef(false);
  const maxVisitedRef = useRef(0);

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rendering, setRendering] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [stageWidth, setStageWidth] = useState(720);
  const [panel, setPanel] = useState<"none" | "toc" | "thumbs">("none");
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [maxVisited, setMaxVisited] = useState(0);
  const [direction, setDirection] = useState<"next" | "prev" | "none">("none");
  const [turnKey, setTurnKey] = useState(0);
  const [resumeNotice, setResumeNotice] = useState("");
  const [pageInput, setPageInput] = useState("1");
  const initialPageRef = useRef(initialPage);
  initialPageRef.current = initialPage;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  // Track the reader width so pages fit the screen like a real book.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStageWidth(Math.max(240, el.clientWidth - 28));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [doc, panel]);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Load the PDF document and its table of contents.
  useEffect(() => {
    let active = true;
    let loadingTask: { destroy?: () => void } | null = null;
    setDoc(null);
    setNumPages(0);
    setError("");
    setLoading(true);
    setOutline([]);
    setZoom(1);
    setPanel("none");
    setResumeNotice("");
    completedRef.current = false;
    maxVisitedRef.current = 0;
    setMaxVisited(0);

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const task = pdfjs.getDocument({ url: src });
        loadingTask = task as unknown as { destroy?: () => void };
        const loaded = await task.promise;
        if (!active) return;
        setDoc(loaded);
        setNumPages(loaded.numPages);

        const start = Math.max(0, Math.min(loaded.numPages - 1, initialPageRef.current));
        if (start > 0) {
          setResumeNotice(`Resumed at page ${start + 1}`);
          window.setTimeout(() => setResumeNotice(""), 4500);
        }
        maxVisitedRef.current = start;
        setMaxVisited(start);
        setPage(start);
        setPageInput(String(start + 1));

        // Resolve outline destinations to page numbers.
        try {
          const raw = (await loaded.getOutline()) as RawOutlineItem[] | null;
          const resolved: OutlineEntry[] = [];
          const resolveDest = async (dest: string | unknown[] | null | undefined): Promise<number | null> => {
            let explicit: unknown = dest;
            if (typeof dest === "string") explicit = await loaded.getDestination(dest);
            if (!Array.isArray(explicit) || explicit.length === 0) return null;
            const first = explicit[0];
            if (typeof first === "number") return first;
            if (first && typeof first === "object") {
              try { return await loaded.getPageIndex(first as Parameters<PDFDocumentProxy["getPageIndex"]>[0]); } catch { return null; }
            }
            return null;
          };
          const walk = async (items: RawOutlineItem[], depth: number) => {
            for (const item of items) {
              if (!item?.title) continue;
              const target = await resolveDest(item.dest);
              if (target !== null && target >= 0 && target < loaded.numPages) {
                resolved.push({ title: item.title, page: target, depth });
              }
              if (item.items?.length && depth < 2) await walk(item.items, depth + 1);
            }
          };
          if (raw?.length) await walk(raw, 0);
          if (active) setOutline(resolved);
        } catch {
          if (active) setOutline([]);
        }
      } catch (err) {
        if (!active) return;
        const name = err instanceof Error ? err.name : "";
        if (name === "AbortException") return;
        setError("The digital manual could not be opened in flipbook mode. Use Open PDF below, or check your connection.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      renderTaskRef.current?.cancel();
      try { loadingTask?.destroy?.(); } catch { /* ignore */ }
    };
  }, [src]);

  // Render the current page.
  useEffect(() => {
    if (!doc || !numPages) return;
    let cancelled = false;
    setRendering(true);
    const targetPage = Math.max(0, Math.min(numPages - 1, page));
    (async () => {
      try {
        const pdfPage = await doc.getPage(targetPage + 1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const fitScale = stageWidth / base.width;
        const cssScale = Math.max(0.1, fitScale * zoom);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: cssScale * dpr });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
        const context = canvas.getContext("2d");
        if (!context) return;
        renderTaskRef.current?.cancel();
        const task = pdfPage.render({ canvasContext: context, viewport });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) setRendering(false);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        if (name !== "RenderingCancelledException" && name !== "AbortException") {
          setError("This page could not be drawn. Try zooming out or open the PDF directly.");
        }
        setRendering(false);
      }
    })();
    return () => { cancelled = true; };
  }, [doc, numPages, page, zoom, stageWidth]);

  useEffect(() => {
    setPageInput(String(page + 1));
  }, [page]);

  const completeIfNeeded = useCallback((index: number) => {
    if (index === numPages - 1 && !completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  }, [numPages]);

  const goToPage = useCallback((next: number, dir?: "next" | "prev") => {
    if (!numPages) return;
    const clamped = Math.max(0, Math.min(numPages - 1, next));
    if (clamped === page) return;
    setDirection(dir ?? (clamped > page ? "next" : "prev"));
    setTurnKey((k) => k + 1);
    setPage(clamped);
    onPageChangeRef.current?.(clamped);
    if (clamped > maxVisitedRef.current) {
      maxVisitedRef.current = clamped;
      setMaxVisited(clamped);
    }
    completeIfNeeded(clamped);
  }, [completeIfNeeded, numPages, page]);

  // Keyboard navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); goToPage(page + 1, "next"); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); goToPage(page - 1, "prev"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goToPage, page]);

  const readingPercent = numPages ? Math.round(((maxVisited + 1) / numPages) * 100) : 0;
  const bookmarked = bookmarks.includes(page);
  const toggleBookmark = () => {
    const next = bookmarked ? bookmarks.filter((b) => b !== page) : [...bookmarks, page].sort((a, b) => a - b);
    onBookmarksChange?.(next);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      setError("Full-screen is not available in this browser.");
    }
  };

  const chapters = useMemo<OutlineEntry[]>(() => {
    if (outline.length) return outline;
    if (!numPages) return [];
    const size = numPages > 60 ? Math.ceil(numPages / 10) : Math.max(5, Math.ceil(numPages / 4));
    const generated: OutlineEntry[] = [];
    for (let start = 0; start < numPages; start += size) {
      const end = Math.min(numPages, start + size);
      generated.push({ title: `Pages ${start + 1}–${end}`, page: start, depth: 0 });
    }
    return generated;
  }, [outline, numPages]);

  if (error && !doc) {
    return (
      <div className={cn("rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center", className)}>
        <BookOpen className="mx-auto h-8 w-8 text-amber-700" />
        <p className="mt-2 text-sm font-semibold text-amber-950">{error}</p>
        <a href={src} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">
          <ExternalLink className="h-4 w-4" /> Open PDF
        </a>
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className={cn("aoh-flipbook overflow-hidden rounded-2xl border border-amber-900/15 bg-[#f7f3ea] text-slate-900 shadow-xl", fullscreen && "flex h-screen flex-col rounded-none", className)}
      data-aoh-flipbook
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-amber-900/10 bg-gradient-to-r from-emerald-950 to-emerald-900 px-3 py-2 text-white">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-emerald-950"><BookOpen className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{title}</p>
            <p className="text-[11px] text-emerald-100/75">Digital manual · Page {numPages ? page + 1 : 0} of {numPages || "…"}</p>
          </div>
        </div>
        <button type="button" onClick={() => setPanel((p) => (p === "toc" ? "none" : "toc"))} aria-pressed={panel === "toc"} title="Contents" aria-label="Table of contents" className={cn("rounded-lg p-2 transition hover:bg-white/10", panel === "toc" ? "bg-amber-400 text-emerald-950" : "text-white/85")}>
          <ListTree className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => setPanel((p) => (p === "thumbs" ? "none" : "thumbs"))} aria-pressed={panel === "thumbs"} title="Page thumbnails" aria-label="Page thumbnails" className={cn("rounded-lg p-2 transition hover:bg-white/10", panel === "thumbs" ? "bg-amber-400 text-emerald-950" : "text-white/85")}>
          <Images className="h-4 w-4" />
        </button>
        <button type="button" onClick={toggleBookmark} aria-pressed={bookmarked} title={bookmarked ? "Remove bookmark" : "Bookmark this page"} aria-label={bookmarked ? "Remove bookmark" : "Bookmark this page"} className={cn("rounded-lg p-2 transition hover:bg-white/10", bookmarked ? "text-amber-300" : "text-white/85")}>
          {bookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        </button>
        <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />
        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Zoom out" title="Zoom out" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><ZoomOut className="h-4 w-4" /></button>
        <span className="w-11 text-center font-mono text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} aria-label="Zoom in" title="Zoom in" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><ZoomIn className="h-4 w-4" /></button>
        <button type="button" onClick={() => setZoom(1)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-white/85 transition hover:bg-white/10">Fit</button>
        <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Exit full-screen" : "Full-screen"} title={fullscreen ? "Exit full-screen" : "Full-screen"} className="rounded-lg p-2 text-white/85 transition hover:bg-white/10">
          {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </button>
      </div>

      {/* Reading progress */}
      <div className="h-1.5 w-full bg-amber-900/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={readingPercent} aria-label="Reading progress">
        <div className="h-full rounded-r-full bg-gradient-to-r from-emerald-600 to-amber-400 transition-all duration-500" style={{ width: `${readingPercent}%` }} />
      </div>

      <div className="relative flex min-h-0 flex-1 bg-[radial-gradient(circle_at_top,#fffdf8,#e9e1d0)]">
        {panel === "toc" && (
          <aside className="absolute inset-y-0 left-0 z-20 w-64 overflow-y-auto border-r border-amber-900/10 bg-[#fffdf8]/95 p-3 shadow-xl backdrop-blur md:static md:shadow-none" aria-label="Table of contents">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-900">Contents</p>
              <button type="button" onClick={() => setPanel("none")} className="text-xs font-semibold text-slate-500 hover:text-slate-800 md:hidden">Close</button>
            </div>
            <nav className="space-y-0.5">
              {chapters.map((item, i) => {
                const activeChapter = page >= item.page && (i === chapters.length - 1 || page < chapters[i + 1].page);
                return (
                  <button
                    key={`${item.title}-${item.page}-${i}`}
                    type="button"
                    onClick={() => goToPage(item.page)}
                    className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-xs leading-5 transition hover:bg-emerald-50", activeChapter ? "bg-emerald-100/80 font-bold text-emerald-900" : "text-slate-700")}
                    style={{ paddingLeft: `${8 + item.depth * 12}px` }}
                  >
                    <span className="mt-0.5 shrink-0 font-mono text-[10px] text-slate-400">{item.page + 1}</span>
                    <span className="min-w-0">{item.title}</span>
                  </button>
                );
              })}
              {chapters.length === 0 && <p className="p-2 text-xs text-slate-500">No contents available.</p>}
            </nav>
            {bookmarks.length > 0 && (
              <div className="mt-4 border-t border-amber-900/10 pt-3">
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-amber-800">Bookmarks</p>
                <div className="flex flex-wrap gap-1.5">
                  {bookmarks.map((b) => (
                    <button key={b} type="button" onClick={() => goToPage(b)} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold transition", b === page ? "border-amber-500 bg-amber-100 text-amber-950" : "border-amber-900/15 bg-white text-slate-700 hover:border-amber-400")}>
                      Page {Math.min(numPages, b + 1)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}

        <div
          ref={stageRef}
          className="relative flex min-h-[320px] min-w-0 flex-1 items-start justify-center overflow-auto p-3 sm:p-5"
          style={{ touchAction: "pan-y" }}
          onTouchStart={(e) => { const t = e.touches[0]; touchStart.current = { x: t.clientX, y: t.clientY }; }}
          onTouchEnd={(e) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) goToPage(page + (dx < 0 ? 1 : -1), dx < 0 ? "next" : "prev");
          }}
        >
          {(loading || !doc) && (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 text-emerald-900">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-xs font-semibold">Opening digital manual…</p>
            </div>
          )}

          {doc && (
            <div className="relative flex w-full justify-center">
              <button type="button" onClick={() => goToPage(page - 1, "prev")} disabled={page <= 0} aria-label="Previous page" className="absolute left-0 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-emerald-900 shadow-lg ring-1 ring-amber-900/10 transition hover:bg-emerald-700 hover:text-white disabled:pointer-events-none disabled:opacity-30 sm:-left-1">
                <ChevronLeft className="h-5 w-5" />
              </button>

              <div
                key={`${page}-${turnKey}`}
                className={cn(
                  "aoh-flip-page relative origin-center rounded-sm bg-white shadow-[0_18px_45px_-12px_rgba(55,38,10,0.45)] ring-1 ring-amber-900/10",
                  direction === "next" && "aoh-flip-next",
                  direction === "prev" && "aoh-flip-prev",
                )}
                style={{ transformOrigin: direction === "prev" ? "right center" : "left center" }}
              >
                <canvas ref={canvasRef} aria-label={`${title} — page ${page + 1}`} className="block max-w-none rounded-sm" />
                {rendering && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/55">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
                  </div>
                )}
                <span className="pointer-events-none absolute bottom-2 right-3 rounded-full bg-black/45 px-2 py-0.5 font-mono text-[10px] text-white">{page + 1}</span>
                {/* Page-edge shading for the paper feel */}
                <span className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/10 to-transparent" aria-hidden="true" />
                <span className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-gradient-to-l from-black/10 to-transparent" aria-hidden="true" />
              </div>

              <button type="button" onClick={() => goToPage(page + 1, "next")} disabled={page >= numPages - 1} aria-label="Next page" className="absolute right-0 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-emerald-900 shadow-lg ring-1 ring-amber-900/10 transition hover:bg-emerald-700 hover:text-white disabled:pointer-events-none disabled:opacity-30 sm:-right-1">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}

          {resumeNotice && (
            <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-emerald-900 px-3 py-1 text-xs font-semibold text-amber-200 shadow-lg">{resumeNotice}</span>
          )}
          {error && doc && (
            <p role="alert" className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-xl bg-rose-900/90 px-3 py-1.5 text-xs text-white">{error}</p>
          )}
        </div>

        {panel === "thumbs" && doc && (
          <aside className="absolute inset-y-0 right-0 z-20 w-28 overflow-y-auto border-l border-amber-900/10 bg-[#fffdf8]/95 p-2 shadow-xl backdrop-blur md:static md:shadow-none" aria-label="Page thumbnails">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-900">Pages</p>
              <button type="button" onClick={() => setPanel("none")} className="text-[10px] font-semibold text-slate-500 md:hidden">✕</button>
            </div>
            <div className="space-y-2">
              {Array.from({ length: numPages }, (_, i) => (
                <PageThumbnail key={i} doc={doc} pageIndex={i} active={i === page} nearby={Math.abs(i - page) <= 14 || bookmarks.includes(i)} onSelect={() => goToPage(i)} />
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-900/10 bg-[#fffdf8] px-3 py-2">
        <button type="button" onClick={() => goToPage(page - 1, "prev")} disabled={page <= 0 || !doc} className="inline-flex items-center gap-1 rounded-xl border border-amber-900/15 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 transition hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-40">
          <ChevronLeft className="h-4 w-4" /> Previous page
        </button>
        <form
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number.parseInt(pageInput, 10);
            if (Number.isFinite(n)) goToPage(n - 1);
            else setPageInput(String(page + 1));
          }}
        >
          Page
          <input
            aria-label="Go to page"
            inputMode="numeric"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={() => {
              const n = Number.parseInt(pageInput, 10);
              if (Number.isFinite(n)) goToPage(n - 1);
              else setPageInput(String(page + 1));
            }}
            className="h-8 w-12 rounded-lg border border-amber-900/15 bg-white text-center font-mono text-xs text-slate-900 outline-none focus:border-emerald-500"
          />
          of {numPages || "…"} · {readingPercent}% read
        </form>
        <div className="flex items-center gap-2">
          <a href={src} target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 sm:inline-flex" title="Open original PDF">
            <ExternalLink className="h-3.5 w-3.5" /> Open PDF
          </a>
          <button type="button" onClick={() => goToPage(page + 1, "next")} disabled={page >= numPages - 1 || !doc} className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-40">
            Next page <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function PageThumbnail({ doc, pageIndex, active, nearby, onSelect }: { doc: PDFDocumentProxy; pageIndex: number; active: boolean; nearby: boolean; onSelect: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!nearby) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      try {
        const page = await doc.getPage(pageIndex + 1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const viewport = page.getViewport({ scale: 0.26 });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
      } catch { /* cancelled thumbnails are fine */ }
    })();
    return () => { cancelled = true; try { task?.cancel(); } catch { /* ignore */ } };
  }, [doc, pageIndex, nearby]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`Go to page ${pageIndex + 1}`}
      aria-current={active ? "page" : undefined}
      className={cn("group block w-full rounded-lg border-2 bg-white p-1 text-center transition", active ? "border-emerald-600 shadow-md" : "border-transparent hover:border-amber-300")}
    >
      <span className="flex min-h-[88px] items-center justify-center overflow-hidden rounded bg-slate-100">
        {nearby ? <canvas ref={canvasRef} className="max-h-32 w-auto" /> : <span className="text-[10px] text-slate-400">…</span>}
      </span>
      <span className={cn("mt-1 block text-[10px] font-bold", active ? "text-emerald-700" : "text-slate-500")}>{pageIndex + 1}</span>
    </button>
  );
}

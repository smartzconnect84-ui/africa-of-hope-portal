import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Images,
  ListTree,
  Loader2,
  Maximize,
  Minimize,
  RefreshCw,
  Search,
  X,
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

interface SearchHit {
  page: number;
  snippet: string;
  count: number;
}

export interface FlipbookViewerProps {
  src: string;
  title: string;
  initialPage?: number;
  bookmarks?: number[];
  onPageChange?: (pageIndex: number) => void;
  onBookmarksChange?: (bookmarks: number[]) => void;
  onRefreshUrl?: () => Promise<string>;
  className?: string;
}

/**
 * PDF reader powered by Mozilla PDF.js. Pages are drawn inside the app with
 * page navigation, thumbnails, PDF outline, in-document text search, zoom,
 * fit-width/fit-page, bookmarks, touch controls, full-screen reading and
 * persisted reading position. Only the current page and nearby thumbnails are
 * rendered, so large documents load progressively.
 */
export default function FlipbookViewer({
  src,
  title,
  initialPage = 0,
  bookmarks = [],
  onPageChange,
  onBookmarksChange,
  onRefreshUrl,
  className,
}: FlipbookViewerProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const pageRef = useRef(Math.max(0, initialPage));
  const maxVisitedRef = useRef(0);
  const textCacheRef = useRef<Map<number, string>>(new Map());
  const searchTokenRef = useRef(0);

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(Math.max(0, initialPage));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pageError, setPageError] = useState("");
  const [rendering, setRendering] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState<"width" | "page">("width");
  const [stageWidth, setStageWidth] = useState(720);
  const [stageHeight, setStageHeight] = useState(640);
  const [panel, setPanel] = useState<"none" | "toc" | "thumbs">("none");
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [maxVisited, setMaxVisited] = useState(0);
  const [direction, setDirection] = useState<"next" | "prev" | "none">("none");
  const [turnKey, setTurnKey] = useState(0);
  const [resumeNotice, setResumeNotice] = useState("");
  const [pageInput, setPageInput] = useState(String(Math.max(0, initialPage) + 1));
  const [retrySrc, setRetrySrc] = useState<string | null>(null);
  const [loadNonce, setLoadNonce] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
  const [searchIndex, setSearchIndex] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState(0);

  const initialPageRef = useRef(initialPage);
  initialPageRef.current = Math.max(0, initialPage);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  // Track the reader width/height so pages fit the screen like a real book.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      setStageWidth(Math.max(240, el.clientWidth - 28));
      setStageHeight(Math.max(260, el.clientHeight - 24));
    };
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
    const activeSrc = retrySrc ?? src;
    const isRetry = Boolean(retrySrc) || loadNonce > 0;
    const requestedStart = isRetry ? pageRef.current : initialPageRef.current;

    searchTokenRef.current += 1;
    setDoc(null);
    setNumPages(0);
    setError("");
    setPageError("");
    setLoading(true);
    setOutline([]);
    setZoom(1);
    setFitMode("width");
    setPanel("none");
    setResumeNotice("");
    setSearching(false);
    setSearchResults([]);
    setSubmittedQuery("");
    setSearchIndex(0);
    setSearchOpen(false);
    textCacheRef.current = new Map();
    setMaxVisited(0);

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const task = pdfjs.getDocument({ url: activeSrc });
        loadingTask = task as unknown as { destroy?: () => void };
        const loaded = await task.promise;
        if (!active) return;
        setDoc(loaded);
        setNumPages(loaded.numPages);

        const start = Math.max(0, Math.min(loaded.numPages - 1, requestedStart));
        pageRef.current = start;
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
        setError("This PDF could not be opened. The file may be damaged or the secure link may have expired.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      renderTaskRef.current?.cancel();
      try { loadingTask?.destroy?.(); } catch { /* ignore */ }
    };
  }, [src, retrySrc, loadNonce]);

  // Render the current page.
  useEffect(() => {
    if (!doc || !numPages) return;
    let cancelled = false;
    setRendering(true);
    setPageError("");
    const targetPage = Math.max(0, Math.min(numPages - 1, page));
    (async () => {
      try {
        const pdfPage = await doc.getPage(targetPage + 1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const widthScale = stageWidth / base.width;
        const fitScale = fitMode === "page" ? Math.min(widthScale, stageHeight / base.height) : widthScale;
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
          setPageError("This page could not be drawn. Try refreshing access, zooming out or downloading the PDF.");
        }
        setRendering(false);
      }
    })();
    return () => { cancelled = true; };
  }, [doc, numPages, page, zoom, fitMode, stageWidth, stageHeight]);

  useEffect(() => {
    setPageInput(String(page + 1));
  }, [page]);

  const goToPage = useCallback((next: number, dir?: "next" | "prev") => {
    if (!numPages) return;
    const clamped = Math.max(0, Math.min(numPages - 1, next));
    if (clamped === pageRef.current) return;
    setDirection(dir ?? (clamped > pageRef.current ? "next" : "prev"));
    setTurnKey((k) => k + 1);
    pageRef.current = clamped;
    setPage(clamped);
    onPageChangeRef.current?.(clamped);
    if (clamped > maxVisitedRef.current) {
      maxVisitedRef.current = clamped;
      setMaxVisited(clamped);
    }
  }, [numPages]);

  // Keyboard navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); goToPage(pageRef.current + 1, "next"); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); goToPage(pageRef.current - 1, "prev"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goToPage]);

  const cancelSearch = useCallback(() => {
    searchTokenRef.current += 1;
    setSearching(false);
  }, []);

  const runSearch = useCallback(async (raw: string) => {
    const query = raw.trim();
    setSubmittedQuery(query);
    searchTokenRef.current += 1;
    const token = searchTokenRef.current;
    if (!query) {
      setSearchResults([]);
      setSearchIndex(0);
      setSearching(false);
      return;
    }
    if (!doc || !numPages) return;
    setSearching(true);
    setSearchResults([]);
    setSearchIndex(0);
    setSearchProgress(0);
    const needle = query.toLowerCase();
    const found: SearchHit[] = [];
    try {
      for (let i = 0; i < numPages; i++) {
        if (token !== searchTokenRef.current) return;
        let text = textCacheRef.current.get(i);
        if (text === undefined) {
          const pdfPage = await doc.getPage(i + 1);
          const content = await pdfPage.getTextContent();
          text = content.items
            .map((item) => ("str" in item ? item.str : ""))
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
          textCacheRef.current.set(i, text);
        }
        const haystack = text.toLowerCase();
        let index = haystack.indexOf(needle);
        if (index !== -1) {
          let matches = 0;
          let snippet = "";
          while (index !== -1 && matches < 20) {
            if (!snippet) {
              const from = Math.max(0, index - 45);
              const to = Math.min(text.length, index + query.length + 75);
              snippet = `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
            }
            matches += 1;
            index = haystack.indexOf(needle, index + Math.max(1, needle.length));
          }
          found.push({ page: i, snippet, count: matches });
          if (token === searchTokenRef.current) setSearchResults([...found]);
        }
        if (token === searchTokenRef.current) setSearchProgress(i + 1);
        if (i % 4 === 3) await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      if (token !== searchTokenRef.current) return;
      setSearchResults(found);
      if (found.length) {
        const atOrAfter = found.findIndex((hit) => hit.page >= pageRef.current);
        const target = atOrAfter >= 0 ? atOrAfter : 0;
        setSearchIndex(target);
        goToPage(found[target].page, found[target].page > pageRef.current ? "next" : "prev");
      }
    } catch {
      if (token === searchTokenRef.current) setSearchResults([]);
    } finally {
      if (token === searchTokenRef.current) setSearching(false);
    }
  }, [doc, numPages, goToPage]);

  const jumpToResult = (nextIndex: number) => {
    if (!searchResults.length) return;
    const bounded = ((nextIndex % searchResults.length) + searchResults.length) % searchResults.length;
    setSearchIndex(bounded);
    const hit = searchResults[bounded];
    goToPage(hit.page, hit.page >= pageRef.current ? "next" : "prev");
  };

  const refreshAccess = async () => {
    setRefreshing(true);
    setError("");
    try {
      if (onRefreshUrl) {
        const refreshed = await onRefreshUrl();
        if (refreshed) { setRetrySrc(refreshed); setLoadNonce((n) => n + 1); }
        else setLoadNonce((n) => n + 1);
      } else {
        setLoadNonce((n) => n + 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh the secure PDF link. Try again.");
    } finally {
      setRefreshing(false);
    }
  };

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
        <p className="mx-auto mt-2 max-w-md text-sm font-semibold text-amber-950">{error}</p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-amber-900/75">This PDF is private and opens through a short-lived secure link. Refreshing access keeps your saved page.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => void refreshAccess()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> Refresh secure link
          </button>
          <button type="button" onClick={() => setLoadNonce((n) => n + 1)} className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-950 transition hover:bg-amber-100">Try again</button>
        </div>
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
      <div className="flex flex-wrap items-center gap-1 border-b border-amber-900/10 bg-gradient-to-r from-emerald-950 to-emerald-900 px-2.5 py-2 text-white sm:gap-1.5 sm:px-3">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-emerald-950"><BookOpen className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{title}</p>
            <p className="text-[11px] text-emerald-100/75">PDF · Page {numPages ? page + 1 : 0} of {numPages || "…"}</p>
          </div>
        </div>
        <button type="button" onClick={() => setPanel((p) => (p === "toc" ? "none" : "toc"))} aria-pressed={panel === "toc"} title="Contents" aria-label="Table of contents" className={cn("rounded-lg p-2 transition hover:bg-white/10", panel === "toc" ? "bg-amber-400 text-emerald-950" : "text-white/85")}>
          <ListTree className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => setPanel((p) => (p === "thumbs" ? "none" : "thumbs"))} aria-pressed={panel === "thumbs"} title="Page thumbnails" aria-label="Page thumbnails" className={cn("rounded-lg p-2 transition hover:bg-white/10", panel === "thumbs" ? "bg-amber-400 text-emerald-950" : "text-white/85")}>
          <Images className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => { const open = !searchOpen; setSearchOpen(open); if (!open) cancelSearch(); }} aria-pressed={searchOpen} title="Search in PDF" aria-label="Search in PDF" className={cn("rounded-lg p-2 transition hover:bg-white/10", searchOpen ? "bg-amber-400 text-emerald-950" : "text-white/85")}>
          <Search className="h-4 w-4" />
        </button>
        <button type="button" onClick={toggleBookmark} aria-pressed={bookmarked} title={bookmarked ? "Remove bookmark" : "Bookmark this page"} aria-label={bookmarked ? "Remove bookmark" : "Bookmark this page"} className={cn("rounded-lg p-2 transition hover:bg-white/10", bookmarked ? "text-amber-300" : "text-white/85")}>
          {bookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        </button>
        <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />
        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Zoom out" title="Zoom out" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><ZoomOut className="h-4 w-4" /></button>
        <span className="w-10 text-center font-mono text-[11px] tabular-nums">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} aria-label="Zoom in" title="Zoom in" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><ZoomIn className="h-4 w-4" /></button>
        <button type="button" onClick={() => { setFitMode("width"); setZoom(1); }} aria-pressed={fitMode === "width" && zoom === 1} title="Fit PDF page to width" className={cn("rounded-lg px-2 py-1.5 text-[11px] font-semibold transition hover:bg-white/10", fitMode === "width" && zoom === 1 ? "bg-white/20 text-white" : "text-white/85")}>Fit width</button>
        <button type="button" onClick={() => { setFitMode("page"); setZoom(1); }} aria-pressed={fitMode === "page" && zoom === 1} title="Fit whole PDF page" className={cn("rounded-lg px-2 py-1.5 text-[11px] font-semibold transition hover:bg-white/10", fitMode === "page" && zoom === 1 ? "bg-white/20 text-white" : "text-white/85")}>Fit page</button>
        <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Exit full-screen" : "Full-screen"} title={fullscreen ? "Exit full-screen" : "Full-screen"} className="rounded-lg p-2 text-white/85 transition hover:bg-white/10">
          {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </button>
      </div>

      {searchOpen && (
        <div className="border-b border-amber-900/10 bg-[#fffdf8] px-3 py-2.5">
          <form
            className="flex flex-wrap items-center gap-1.5"
            onSubmit={(e) => { e.preventDefault(); void runSearch(searchQuery); }}
          >
            <div className="relative min-w-[140px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Search inside PDF"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search inside this PDF…"
                className="h-9 w-full rounded-lg border border-amber-900/15 bg-white pl-8 pr-2.5 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <button type="submit" disabled={searching || !searchQuery.trim()} className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50">
              {searching ? "Searching…" : "Search"}
            </button>
            <button type="button" onClick={() => jumpToResult(searchIndex - 1)} disabled={!searchResults.length} aria-label="Previous search match" title="Previous page with a match" className="rounded-lg border border-amber-900/15 p-2 text-slate-700 transition hover:bg-emerald-50 disabled:opacity-35">
              <ChevronUp className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => jumpToResult(searchIndex + 1)} disabled={!searchResults.length} aria-label="Next search match" title="Next page with a match" className="rounded-lg border border-amber-900/15 p-2 text-slate-700 transition hover:bg-emerald-50 disabled:opacity-35">
              <ChevronDown className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => { setSearchOpen(false); cancelSearch(); }} aria-label="Close PDF search" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </form>
          <p className="mt-1.5 text-[11px] font-medium text-slate-500" role="status">
            {searching && <span>Searching page {searchProgress} of {numPages}… </span>}
            {!searching && submittedQuery && searchResults.length === 0 && <span>No matches for “{submittedQuery}” in this PDF.</span>}
            {!searching && searchResults.length > 0 && <span>{searchResults.length} page{searchResults.length === 1 ? "" : "s"} with matches · showing result {searchIndex + 1} of {searchResults.length} (page {searchResults[searchIndex]?.page + 1})</span>}
            {!submittedQuery && <span>Search scans the real text layer of every page.</span>}
          </p>
          {searchResults.length > 0 && (
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto" aria-label="PDF search results">
              {searchResults.map((hit, index) => (
                <li key={`${hit.page}-${index}`}>
                  <button
                    type="button"
                    onClick={() => { setSearchIndex(index); goToPage(hit.page, hit.page >= pageRef.current ? "next" : "prev"); }}
                    className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] leading-4 transition", index === searchIndex ? "bg-emerald-100 text-emerald-950" : "text-slate-600 hover:bg-emerald-50")}
                  >
                    <span className="shrink-0 font-mono font-bold text-emerald-800">p.{hit.page + 1}</span>
                    <span className="min-w-0 flex-1 break-words">{hit.snippet}</span>
                    <span className="shrink-0 rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-900">{hit.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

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
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) goToPage(pageRef.current + (dx < 0 ? 1 : -1), dx < 0 ? "next" : "prev");
          }}
        >
          {(loading || !doc) && (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 text-emerald-900">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-xs font-semibold">Opening PDF…</p>
            </div>
          )}

          {doc && (
            <div className="relative flex w-full justify-center">
              <button type="button" onClick={() => goToPage(pageRef.current - 1, "prev")} disabled={page <= 0} aria-label="Previous page" className="absolute left-0 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-emerald-900 shadow-lg ring-1 ring-amber-900/10 transition hover:bg-emerald-700 hover:text-white disabled:pointer-events-none disabled:opacity-30 sm:-left-1">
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
                <span className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/10 to-transparent" aria-hidden="true" />
                <span className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-gradient-to-l from-black/10 to-transparent" aria-hidden="true" />
              </div>

              <button type="button" onClick={() => goToPage(pageRef.current + 1, "next")} disabled={page >= numPages - 1} aria-label="Next page" className="absolute right-0 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-emerald-900 shadow-lg ring-1 ring-amber-900/10 transition hover:bg-emerald-700 hover:text-white disabled:pointer-events-none disabled:opacity-30 sm:-right-1">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}

          {resumeNotice && (
            <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-emerald-900 px-3 py-1 text-xs font-semibold text-amber-200 shadow-lg">{resumeNotice}</span>
          )}
          {pageError && (
            <p role="alert" className="absolute bottom-3 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-xl bg-rose-900/90 px-3 py-1.5 text-center text-xs text-white">{pageError}</p>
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
                <PageThumbnail key={i} doc={doc} pageIndex={i} active={i === page} nearby={Math.abs(i - page) <= 6 || bookmarks.includes(i)} onSelect={() => goToPage(i)} />
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-900/10 bg-[#fffdf8] px-3 py-2">
        <button type="button" onClick={() => goToPage(pageRef.current - 1, "prev")} disabled={page <= 0 || !doc} className="inline-flex items-center gap-1 rounded-xl border border-amber-900/15 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 transition hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-40">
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
          <button type="button" onClick={() => void refreshAccess()} disabled={refreshing} title="Refresh secure link" aria-label="Refresh secure link" className="hidden rounded-xl p-2 text-emerald-800 transition hover:bg-emerald-50 sm:inline-flex disabled:opacity-40">
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          </button>
          <a href={src} target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 md:inline-flex" title="Open original PDF in a new tab">
            <ExternalLink className="h-3.5 w-3.5" /> Open PDF
          </a>
          <button type="button" onClick={() => goToPage(pageRef.current + 1, "next")} disabled={page >= numPages - 1 || !doc} className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-40">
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

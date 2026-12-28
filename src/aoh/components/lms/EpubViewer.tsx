import { useCallback, useEffect, useRef, useState } from "react";
import ePub, { type Book, type Rendition } from "epubjs";
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { cn } from "@/aoh/lib/utils";

export interface EpubLocation {
  cfi: string;
  percent: number;
  atEnd: boolean;
  chapter?: string;
}

interface TocItem {
  href: string;
  label: string;
  depth: number;
}

type EpubTheme = "paper" | "white" | "dark";
type EpubFlow = "paginated" | "scroll";

const THEMES: Record<EpubTheme, Record<string, Record<string, string>>> = {
  paper: {
    body: { color: "#1c1917", background: "#fbfaf7", "line-height": "1.75", "font-family": "Georgia, 'Times New Roman', serif", padding: "0 6px" },
    "h1, h2, h3, h4": { color: "#064e3b", "line-height": "1.3" },
    a: { color: "#047857" },
    "blockquote": { "border-left": "4px solid #d4af37", "padding-left": "14px", color: "#57534e", margin: "1.2em 0" },
  },
  white: {
    body: { color: "#0f172a", background: "#ffffff", "line-height": "1.75", "font-family": "Georgia, 'Times New Roman', serif", padding: "0 6px" },
    "h1, h2, h3, h4": { color: "#065f46", "line-height": "1.3" },
    a: { color: "#047857" },
    blockquote: { "border-left": "4px solid #d4af37", "padding-left": "14px", color: "#475569", margin: "1.2em 0" },
  },
  dark: {
    body: { color: "#f1f5f9", background: "#0b1220", "line-height": "1.75", "font-family": "Georgia, 'Times New Roman', serif", padding: "0 6px" },
    "h1, h2, h3, h4": { color: "#fbbf24", "line-height": "1.3" },
    a: { color: "#fcd34d" },
    blockquote: { "border-left": "4px solid #d4af37", "padding-left": "14px", color: "#cbd5e1", margin: "1.2em 0" },
    img: { filter: "brightness(0.92)" },
  },
};

function cleanHref(href: string): string {
  let value = href.split("#")[0].replace(/^\.\//, "").replace(/^\/+/, "");
  try { value = decodeURIComponent(value); } catch { /* keep raw */ }
  return value;
}

function findTocIndex(items: TocItem[], href: string): number {
  if (!href || !items.length) return -1;
  const target = cleanHref(href);
  if (!target) return -1;
  const exact = items.findIndex((item) => cleanHref(item.href) === target);
  if (exact >= 0) return exact;
  return items.findIndex((item) => {
    const base = cleanHref(item.href);
    return Boolean(base) && (target.endsWith(base) || base.endsWith(target));
  });
}

/**
 * EPUB.js reader for e-books attached to a lesson. Keeps the reader's last
 * position (CFI), offers the real EPUB table of contents, previous/next page
 * and chapter navigation, paginated or continuous-scroll layouts, font size,
 * reading themes, keyboard paging and full-screen. Book scripts are disabled.
 */
export default function EpubViewer({
  src,
  title,
  initialCfi,
  onLocationChange,
  onRefreshUrl,
  className,
}: {
  src: string;
  title: string;
  initialCfi?: string;
  onLocationChange?: (location: EpubLocation) => void;
  onRefreshUrl?: () => Promise<string>;
  className?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const bookRef = useRef<Book | null>(null);
  const lastCfiRef = useRef(initialCfi ?? "");
  const currentHrefRef = useRef("");
  const tocRef = useRef<TocItem[]>([]);
  const initialCfiRef = useRef(initialCfi);
  initialCfiRef.current = initialCfi;
  const onLocationRef = useRef(onLocationChange);
  onLocationRef.current = onLocationChange;

  const [activeSrc, setActiveSrc] = useState(src);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [chapterIndex, setChapterIndex] = useState(-1);
  const [fontSize, setFontSize] = useState(100);
  const [theme, setTheme] = useState<EpubTheme>("paper");
  const [flowMode, setFlowMode] = useState<EpubFlow>("paginated");
  const [progress, setProgress] = useState(0);
  const [chapter, setChapter] = useState("");
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const themeRef = useRef<EpubTheme>(theme);
  themeRef.current = theme;
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  const flowModeRef = useRef<EpubFlow>(flowMode);
  flowModeRef.current = flowMode;

  // A new book starts from its saved CFI; refreshing access keeps the current CFI.
  useEffect(() => {
    lastCfiRef.current = initialCfiRef.current ?? "";
    currentHrefRef.current = "";
    tocRef.current = [];
    setActiveSrc(src);
    setReloadKey(0);
  }, [src]);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const timer = window.setTimeout(() => {
      try {
        const box = containerRef.current?.getBoundingClientRect();
        if (box && box.width > 0 && box.height > 0) renditionRef.current?.resize(box.width, box.height);
      } catch { /* ignore */ }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fullscreen]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setToc([]);
    tocRef.current = [];
    setTocOpen(false);
    setChapterIndex(-1);
    setProgress(0);
    setChapter("");
    setAtStart(true);
    setAtEnd(false);
    node.innerHTML = "";

    let book: Book | null = null;
    let rendition: Rendition | null = null;

    const flattenToc = (items: { href: string; label: string; subitems?: unknown[] }[], depth = 0): TocItem[] =>
      items.flatMap((item) => [
        { href: item.href, label: (item.label ?? "").trim() || "Untitled chapter", depth },
        ...flattenToc((item.subitems ?? []) as { href: string; label: string; subitems?: unknown[] }[], depth + 1),
      ]);

    (async () => {
      try {
        // Signed storage URLs end in a token query string, so EPUB.js cannot detect the archive type
        // from the URL (it would treat it as an unpacked folder). Download the archive and hand
        // EPUB.js the binary data instead.
        const response = await fetch(activeSrc);
        if (!response.ok) throw new Error(`This e-book could not be downloaded (error ${response.status}). The secure link may have expired.`);
        const data = await response.arrayBuffer();
        if (cancelled) return;
        const b = ePub(data);
        book = b;
        bookRef.current = b;
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => reject(new Error("This e-book took too long to open. The file may be damaged.")), 25000);
          b.opened.then(() => { window.clearTimeout(timer); resolve(); }).catch((err) => { window.clearTimeout(timer); reject(err); });
          b.on("openFailed", () => { window.clearTimeout(timer); reject(new Error("This e-book could not be displayed. The file may be damaged.")); });
        });
        if (cancelled) return;
        rendition = b.renderTo(node, {
          width: "100%",
          height: "100%",
          spread: "none",
          flow: flowModeRef.current === "scroll" ? "scrolled-doc" : "paginated",
          allowScriptedContent: false,
        });
        renditionRef.current = rendition;
        for (const [name, rules] of Object.entries(THEMES)) rendition.themes.register(name, rules);
        rendition.themes.select(themeRef.current);
        rendition.themes.fontSize(`${fontSizeRef.current}%`);

        rendition.on("relocated", (location: { start?: { cfi?: string; href?: string; percentage?: number; index?: number }; atEnd?: boolean }) => {
          if (cancelled) return;
          const cfi = location?.start?.cfi ?? "";
          const href = location?.start?.href ?? "";
          if (href) currentHrefRef.current = href;
          let percent = 0;
          if (b.locations.length() > 0 && cfi) {
            try { percent = b.locations.percentageFromCfi(cfi); } catch { percent = 0; }
          }
          if (!percent && typeof location?.start?.percentage === "number") percent = location.start.percentage;
          const bounded = Math.max(0, Math.min(1, Number.isFinite(percent) ? percent : 0));
          const end = Boolean(location?.atEnd) || bounded >= 0.995;
          setProgress(Math.round(bounded * 100));
          setAtStart(bounded <= 0.001);
          setAtEnd(end);
          const index = findTocIndex(tocRef.current, href);
          setChapterIndex(index);
          const label = index >= 0 ? tocRef.current[index].label : tocRef.current[0]?.label ?? "";
          setChapter(label);
          if (cfi) lastCfiRef.current = cfi;
          if (cfi) onLocationRef.current?.({ cfi, percent: bounded, atEnd: end, chapter: label });
        });

        rendition.on("failed", () => {
          if (!cancelled) setError("This e-book could not be displayed. The file may be damaged.");
        });

        const startCfi = lastCfiRef.current || initialCfiRef.current || "";
        try {
          await rendition.display(startCfi || undefined);
        } catch {
          if (startCfi) await rendition.display();
          else throw new Error("This e-book could not be displayed.");
        }
        if (cancelled) return;
        setLoading(false);

        b.loaded.navigation
          .then((navigation) => {
            if (cancelled) return;
            const flattened = flattenToc((navigation?.toc ?? []) as { href: string; label: string; subitems?: unknown[] }[]);
            tocRef.current = flattened;
            setToc(flattened);
            const index = findTocIndex(flattened, currentHrefRef.current);
            setChapterIndex(index);
            if (index >= 0) setChapter(flattened[index].label);
          })
          .catch(() => undefined);

        // Locations power the reading percentage. Generated in the background.
        b.ready
          .then(() => b.locations.generate(1200))
          .then(() => {
            if (cancelled || !rendition) return;
            const loc = rendition.currentLocation() as { start?: { cfi?: string; percentage?: number; href?: string } } | null;
            const start = loc?.start;
            if (start?.cfi && b.locations.length() > 0) {
              try {
                const bounded = Math.max(0, Math.min(1, b.locations.percentageFromCfi(start.cfi)));
                setProgress(Math.round(bounded * 100));
                setAtStart(bounded <= 0.001);
                setAtEnd(bounded >= 0.995);
                const index = findTocIndex(tocRef.current, start.href ?? currentHrefRef.current);
                if (index >= 0) { setChapterIndex(index); if (!chapter) setChapter(tocRef.current[index].label); }
                onLocationRef.current?.({ cfi: start.cfi, percent: bounded, atEnd: bounded >= 0.995, chapter: index >= 0 ? tocRef.current[index].label : undefined });
              } catch { /* keep the estimate from relocated */ }
            }
          })
          .catch(() => undefined);
      } catch (err) {
        if (cancelled) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : "This e-book could not be opened.");
      }
    })();

    return () => {
      cancelled = true;
      try { rendition?.destroy(); } catch { /* ignore */ }
      try { book?.destroy(); } catch { /* ignore */ }
      renditionRef.current = null;
      bookRef.current = null;
    };
  }, [activeSrc, reloadKey]);

  useEffect(() => {
    try {
      renditionRef.current?.themes.fontSize(`${fontSize}%`);
      renditionRef.current?.themes.select(theme);
    } catch { /* ignore */ }
  }, [fontSize, theme]);

  useEffect(() => {
    const rendition = renditionRef.current;
    const nextFlow = flowMode === "scroll" ? "scrolled-doc" : "paginated";
    if (!rendition) return;
    try {
      rendition.flow(nextFlow);
      const cfi = lastCfiRef.current || initialCfiRef.current;
      if (cfi) window.setTimeout(() => { try { void rendition.display(cfi).catch(() => undefined); } catch { /* ignore */ } }, 0);
    } catch { /* ignore */ }
  }, [flowMode]);

  const goPrev = useCallback(() => { void renditionRef.current?.prev().catch(() => undefined); }, []);
  const goNext = useCallback(() => { void renditionRef.current?.next().catch(() => undefined); }, []);

  const jumpTo = (href: string) => {
    if (!renditionRef.current) return;
    setTocOpen(false);
    void renditionRef.current.display(href).catch(() => undefined);
  };

  const goChapter = (delta: number) => {
    const items = tocRef.current;
    if (!items.length || !renditionRef.current) return;
    let index = findTocIndex(items, currentHrefRef.current);
    if (index < 0) index = chapterIndex >= 0 ? chapterIndex : delta > 0 ? -1 : items.length;
    const target = Math.max(0, Math.min(items.length - 1, index + delta));
    jumpTo(items[target].href);
  };

  const refreshAccess = async () => {
    setRefreshing(true);
    setError("");
    try {
      if (onRefreshUrl) {
        const refreshed = await onRefreshUrl();
        if (refreshed) { lastCfiRef.current = lastCfiRef.current || initialCfiRef.current || ""; setActiveSrc(refreshed); setReloadKey((key) => key + 1); }
        else setReloadKey((key) => key + 1);
      } else {
        setReloadKey((key) => key + 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh the secure e-book link. Try again.");
    } finally {
      setRefreshing(false);
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      setError("Full-screen is not available in this browser.");
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); goPrev(); }
    if (event.key === "ArrowRight") { event.preventDefault(); goNext(); }
  };

  const canPrevChapter = toc.length > 0 && chapterIndex > 0;
  const canNextChapter = toc.length > 0 && (chapterIndex < 0 ? true : chapterIndex < toc.length - 1);

  if (error && loading === false && !renditionRef.current) {
    return (
      <div className={cn("overflow-hidden rounded-2xl border border-amber-900/10 bg-white shadow-sm", className)}>
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertTriangle className="h-8 w-8 text-amber-600" />
          <p className="max-w-md text-sm font-semibold text-slate-800">{error}</p>
          <p className="max-w-md text-xs leading-5 text-slate-500">This e-book is private and opens through a short-lived secure link. Refreshing access keeps your saved reading location.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {onRefreshUrl && (
              <button type="button" onClick={() => void refreshAccess()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">
                <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> Refresh secure link
              </button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((key) => key + 1)}>Try again</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-white text-slate-900 shadow-sm", fullscreen && "flex h-screen flex-col rounded-none", className)}
      data-aoh-epub-reader
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-emerald-950/10 bg-gradient-to-r from-emerald-950 to-emerald-900 px-3 py-2 text-white">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-emerald-950"><BookOpen className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{title}</p>
            <p className="truncate text-[11px] text-emerald-100/75">{chapter || "E-book"} · {progress}% read</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={() => setTocOpen((v) => !v)} aria-expanded={tocOpen} aria-label="E-book contents" disabled={toc.length === 0} title="E-book contents" className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition hover:bg-white/10 disabled:opacity-35", tocOpen ? "bg-amber-400 text-emerald-950" : "text-white/85")}>
            <List className="h-4 w-4" /><span className="hidden sm:inline">Contents</span>
          </button>
          <button type="button" onClick={() => goChapter(-1)} disabled={loading || !canPrevChapter} aria-label="Previous chapter" title="Previous chapter" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10 disabled:opacity-30">
            <ChevronLeft className="h-4 w-4" /><span className="sr-only">Previous chapter</span>
          </button>
          <button type="button" onClick={() => goChapter(1)} disabled={loading || !canNextChapter} aria-label="Next chapter" title="Next chapter" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10 disabled:opacity-30">
            <ChevronRight className="h-4 w-4" /><span className="sr-only">Next chapter</span>
          </button>
          <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />
          <button type="button" onClick={() => setFontSize((s) => Math.max(80, s - 10))} aria-label="Smaller text" title="Smaller text" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><Minus className="h-4 w-4" /></button>
          <span className="w-9 text-center font-mono text-[11px] text-white/80">{fontSize}%</span>
          <button type="button" onClick={() => setFontSize((s) => Math.min(160, s + 10))} aria-label="Larger text" title="Larger text" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10"><Plus className="h-4 w-4" /></button>
          <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />
          <select aria-label="Reading theme" title="Reading theme" value={theme} onChange={(e) => setTheme(e.target.value as EpubTheme)} className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-[11px] font-semibold text-white outline-none">
            <option value="paper" className="text-slate-900">Paper</option>
            <option value="white" className="text-slate-900">White</option>
            <option value="dark" className="text-slate-900">Dark</option>
          </select>
          <select aria-label="Reading layout" title="Reading layout" value={flowMode} onChange={(e) => setFlowMode(e.target.value as EpubFlow)} className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-[11px] font-semibold text-white outline-none">
            <option value="paginated" className="text-slate-900">Paginated</option>
            <option value="scroll" className="text-slate-900">Scroll</option>
          </select>
          <button type="button" onClick={() => void refreshAccess()} disabled={refreshing} aria-label="Refresh secure link" title="Refresh secure link" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10 disabled:opacity-40">
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </button>
          <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Exit full-screen" : "Full-screen"} title={fullscreen ? "Exit full-screen" : "Full-screen"} className="rounded-lg p-2 text-white/85 transition hover:bg-white/10">
            {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <span>{error}</span>
          {onRefreshUrl && <button type="button" onClick={() => void refreshAccess()} className="font-bold underline">Refresh secure link</button>}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {tocOpen && toc.length > 0 && (
          <nav aria-label="E-book contents" className="absolute inset-y-0 left-0 z-20 w-64 overflow-y-auto border-r border-amber-900/10 bg-[#fffdf8] p-3 shadow-xl md:static md:max-h-[min(76vh,760px)] md:shadow-none">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-900">Contents</p>
              <button type="button" onClick={() => setTocOpen(false)} aria-label="Close e-book contents" className="rounded p-1 text-slate-500 hover:bg-slate-100 md:hidden"><X className="h-4 w-4" /></button>
            </div>
            <ul className="space-y-0.5">
              {toc.map((item, i) => (
                <li key={`${item.href}-${i}`}>
                  <button
                    type="button"
                    onClick={() => jumpTo(item.href)}
                    aria-current={i === chapterIndex ? "location" : undefined}
                    className={cn("block w-full rounded-md px-2 py-1.5 text-left text-xs leading-4 transition", i === chapterIndex ? "bg-emerald-100 font-bold text-emerald-900" : "font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-900")}
                    style={{ paddingLeft: `${8 + item.depth * 14}px` }}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div
          className={cn(
            "relative min-w-0 flex-1",
            fullscreen ? "min-h-0" : "h-[min(72vh,680px)] min-h-[360px]",
            theme === "dark" ? "bg-slate-950" : "bg-[#fbfaf7]",
          )}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          aria-label={`${title} e-book reader. Use left and right arrow keys to turn pages.`}
        >
          {loading && !error && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/85 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
              <p className="text-xs font-semibold">Opening e-book…</p>
            </div>
          )}
          <div ref={containerRef} className="h-full min-h-0 w-full" />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-emerald-900/10 bg-white px-3 py-2">
        <Button type="button" size="sm" variant="outline" onClick={goPrev} disabled={loading || atStart || Boolean(error && !renditionRef.current)}>
          <ChevronLeft className="mr-1 h-4 w-4" /> Previous page
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2" aria-hidden="true">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-amber-400 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <span className="text-[11px] font-semibold text-slate-500">{progress}%</span>
        </div>
        <Button type="button" size="sm" variant={atEnd ? "outline" : "default"} className={cn(!atEnd && "bg-emerald-700 hover:bg-emerald-800")} onClick={goNext} disabled={loading || Boolean(error && !renditionRef.current)}>
          {atEnd ? "Last page" : "Next page"} <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

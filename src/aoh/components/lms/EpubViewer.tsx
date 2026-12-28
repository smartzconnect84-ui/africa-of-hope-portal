import { useCallback, useEffect, useRef, useState } from "react";
import ePub, { type Book, type Rendition } from "epubjs";
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  Minus,
  Plus,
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

/**
 * EPUB.js reader for e-books attached to a lesson. Keeps the reader's last
 * position (CFI) through onLocationChange so the student resumes where they
 * stopped, offers a table of contents, text size controls and keyboard paging.
 */
export default function EpubViewer({
  src,
  title,
  initialCfi,
  onLocationChange,
  onComplete,
  className,
}: {
  src: string;
  title: string;
  initialCfi?: string;
  onLocationChange?: (location: EpubLocation) => void;
  onComplete?: () => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const bookRef = useRef<Book | null>(null);
  const initialCfiRef = useRef(initialCfi);
  initialCfiRef.current = initialCfi;
  const onLocationRef = useRef(onLocationChange);
  onLocationRef.current = onLocationChange;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tocOpen, setTocOpen] = useState(false);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [fontSize, setFontSize] = useState(100);
  const [progress, setProgress] = useState(0);
  const [chapter, setChapter] = useState("");
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    let cancelled = false;
    completedRef.current = false;
    setLoading(true);
    setError("");
    setToc([]);
    setTocOpen(false);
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
        const response = await fetch(src);
        if (!response.ok) throw new Error(`This e-book could not be downloaded (error ${response.status}).`);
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
        rendition = b.renderTo(node, { width: "100%", height: "100%", spread: "none" });
        renditionRef.current = rendition;
        rendition.themes.register("aoh-reader", {
          body: { color: "#0f172a", "line-height": "1.7", "font-family": "Georgia, 'Times New Roman', serif" },
          "h1, h2, h3, h4": { color: "#064e3b" },
          a: { color: "#047857" },
        });
        rendition.themes.select("aoh-reader");
        rendition.themes.fontSize(`${fontSize}%`);

        rendition.on("relocated", (location: { start?: { cfi?: string; href?: string; percentage?: number; index?: number }; atEnd?: boolean }) => {
          if (cancelled) return;
          const cfi = location?.start?.cfi ?? "";
          let percent = 0;
          if (b.locations.length() > 0 && cfi) {
            try { percent = b.locations.percentageFromCfi(cfi); } catch { percent = 0; }
          }
          if (!percent && typeof location?.start?.percentage === "number") percent = location.start.percentage;
          const bounded = Math.max(0, Math.min(1, Number.isFinite(percent) ? percent : 0));
          const end = Boolean(location?.atEnd) || bounded >= 0.99;
          setProgress(Math.round(bounded * 100));
          setAtStart(bounded <= 0.001);
          setAtEnd(end);
          const nav = b.navigation?.toc ?? [];
          const current = nav.find((item) => item.href && (item.href === location?.start?.href || location?.start?.href?.includes(item.href.split("#")[0])));
          const label = current?.label?.trim() || "";
          setChapter(label);
          if (cfi) onLocationRef.current?.({ cfi, percent: bounded, atEnd: end, chapter: label });
          if (end && !completedRef.current) {
            completedRef.current = true;
            onCompleteRef.current?.();
          }
        });

        rendition.on("failed", () => {
          if (!cancelled) setError("This e-book could not be displayed. The file may be damaged.");
        });

        await rendition.display(initialCfiRef.current || undefined);
        if (cancelled) return;
        setLoading(false);

        b.loaded.navigation
          .then((navigation) => {
            if (cancelled) return;
            setToc(flattenToc((navigation?.toc ?? []) as { href: string; label: string; subitems?: unknown[] }[]));
          })
          .catch(() => undefined);

        // Locations power the reading percentage. Generated in the background.
        b.ready
          .then(() => b.locations.generate(1200))
          .then(() => {
            if (cancelled || !rendition) return;
            const loc = rendition.currentLocation();
            const start = (loc as { start?: { cfi?: string; percentage?: number } })?.start;
            if (start?.cfi && b.locations.length() > 0) {
              try {
                const pct = b.locations.percentageFromCfi(start.cfi);
                const bounded = Math.max(0, Math.min(1, pct));
                setProgress(Math.round(bounded * 100));
                onLocationRef.current?.({ cfi: start.cfi, percent: bounded, atEnd: bounded >= 0.99 });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, reloadKey]);

  useEffect(() => {
    try { renditionRef.current?.themes.fontSize(`${fontSize}%`); } catch { /* ignore */ }
  }, [fontSize]);

  const goPrev = useCallback(() => { void renditionRef.current?.prev().catch(() => undefined); }, []);
  const goNext = useCallback(() => { void renditionRef.current?.next().catch(() => undefined); }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); goPrev(); }
    if (event.key === "ArrowRight") { event.preventDefault(); goNext(); }
  };

  const jumpTo = (href: string) => {
    if (!renditionRef.current) return;
    setTocOpen(false);
    void renditionRef.current.display(href).catch(() => undefined);
  };

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-emerald-50/50 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white"><BookOpen className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-emerald-950">{title}</p>
            <p className="truncate text-[11px] text-slate-500">{chapter || "E-book"} · {progress}% read</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant="outline" className="h-8 px-2" aria-expanded={tocOpen} onClick={() => setTocOpen((v) => !v)} disabled={toc.length === 0}>
            <List className="mr-1 h-3.5 w-3.5" /> Contents
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" aria-label="Smaller text" onClick={() => setFontSize((s) => Math.max(80, s - 10))}><Minus className="h-3.5 w-3.5" /></Button>
          <span className="w-9 text-center text-[11px] font-semibold text-slate-500">{fontSize}%</span>
          <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" aria-label="Larger text" onClick={() => setFontSize((s) => Math.min(160, s + 10))}><Plus className="h-3.5 w-3.5" /></Button>
        </div>
      </div>

      {tocOpen && toc.length > 0 && (
        <nav aria-label="E-book contents" className="max-h-56 overflow-y-auto border-b border-slate-100 bg-slate-50 px-3 py-2">
          <ul className="space-y-0.5">
            {toc.map((item, i) => (
              <li key={`${item.href}-${i}`}>
                <button
                  type="button"
                  onClick={() => jumpTo(item.href)}
                  className="block w-full truncate rounded-md px-2 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-emerald-100 hover:text-emerald-900"
                  style={{ paddingLeft: `${8 + item.depth * 14}px` }}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="relative bg-[#fbfaf7]" tabIndex={0} onKeyDown={handleKeyDown} aria-label={`${title} e-book reader. Use left and right arrow keys to turn pages.`}>
        {loading && !error && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/85 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            <p className="text-xs font-semibold">Opening e-book…</p>
          </div>
        )}
        {error ? (
          <div role="alert" className="flex min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-600" />
            <p className="max-w-md text-sm font-semibold text-slate-800">{error}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
          </div>
        ) : (
          <div ref={containerRef} className="h-[min(72vh,680px)] min-h-[360px] w-full" />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white px-3 py-2">
        <Button type="button" size="sm" variant="outline" onClick={goPrev} disabled={loading || atStart || Boolean(error)}>
          <ChevronLeft className="mr-1 h-4 w-4" /> Previous page
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2" aria-hidden="true">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <span className="text-[11px] font-semibold text-slate-500">{progress}%</span>
        </div>
        <Button type="button" size="sm" variant={atEnd ? "outline" : "default"} className={cn(!atEnd && "bg-emerald-700 hover:bg-emerald-800")} onClick={goNext} disabled={loading || Boolean(error)}>
          {atEnd ? "Last page" : "Next page"} <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

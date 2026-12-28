import { useCallback, useEffect, useRef, useState } from "react";
import { PptxViewer as PptxRenderer } from "@meshesha/pptxjs";
import "@meshesha/pptxjs/style.css";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  Maximize,
  Minimize,
  Play,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";

export interface PptxViewerProps {
  src: string;
  title: string;
  initialSlide?: number;
  onSlideChange?: (slideIndex: number) => void;
  onRefreshUrl?: () => Promise<string>;
  className?: string;
}

/**
 * In-app PowerPoint reader using PPTXjs v2. Slides are rendered from the real
 * PPTX package into HTML/SVG: slideshow view, slide navigation, all-slides view,
 * keyboard control, responsive contain scaling and full-screen.
 */
export default function PptxViewer({
  src,
  title,
  initialSlide = 0,
  onSlideChange,
  onRefreshUrl,
  className,
}: PptxViewerProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<PptxRenderer | null>(null);
  const slideIndexRef = useRef(Math.max(0, initialSlide));
  const onSlideChangeRef = useRef(onSlideChange);
  onSlideChangeRef.current = onSlideChange;
  const initialSlideRef = useRef(Math.max(0, initialSlide));
  initialSlideRef.current = Math.max(0, initialSlide);

  const [activeSrc, setActiveSrc] = useState(src);
  useEffect(() => { setActiveSrc(src); }, [src]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [slideCount, setSlideCount] = useState(0);
  const [slideIndex, setSlideIndex] = useState(Math.max(0, initialSlide));
  const [slideInput, setSlideInput] = useState(String(Math.max(0, initialSlide) + 1));
  const [mode, setMode] = useState<"slideshow" | "list">("slideshow");
  const [fullscreen, setFullscreen] = useState(false);
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => { setSlideInput(String(slideIndex + 1)); }, [slideIndex]);

  const refresh = useCallback(async () => {
    if (!onRefreshUrl) return;
    setRefreshing(true);
    setError("");
    try {
      const next = await onRefreshUrl();
      if (next) setActiveSrc(next);
      setLoadKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh the secure presentation link.");
    } finally {
      setRefreshing(false);
    }
  }, [onRefreshUrl]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setSlideCount(0);
    node.innerHTML = "";
    const startAt = initialSlideRef.current;
    slideIndexRef.current = startAt;
    setSlideIndex(startAt);

    let viewer: PptxRenderer | null = null;
    try {
      viewer = new PptxRenderer(node, {
        mode: "slideshow",
        scale: "contain",
        incremental: true,
        showProgress: true,
        keyboard: true,
        slideshow: {
          first: startAt + 1,
          nav: false,
          showSlideNumber: false,
          transition: "fade",
          transitionDuration: 0.3,
          background: "#0b1220",
        },
      });
      viewerRef.current = viewer;
      viewer.on("load", ({ presentation }) => {
        if (cancelled || !viewer) return;
        const total = presentation.slides.length;
        setSlideCount(total);
        const target = Math.max(0, Math.min(total - 1, startAt));
        if (target > 0) viewer.goTo(target);
        const current = Math.max(0, Math.min(total - 1, viewer.currentIndex));
        slideIndexRef.current = current;
        setSlideIndex(current);
        setLoading(false);
        onSlideChangeRef.current?.(current);
      });
      viewer.on("slidechange", ({ index }) => {
        if (cancelled) return;
        const next = Math.max(0, index);
        slideIndexRef.current = next;
        setSlideIndex(next);
        onSlideChangeRef.current?.(next);
      });
      viewer.on("error", ({ error: pptxError }) => {
        if (cancelled) return;
        setError(pptxError?.message || "This presentation could not be opened.");
        setLoading(false);
      });
      void viewer.load(activeSrc).catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "This presentation could not be opened. The file may be damaged or the secure link expired.";
        setError(message);
        setLoading(false);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "This presentation could not be opened.");
      setLoading(false);
    }

    return () => {
      cancelled = true;
      try { viewer?.destroy(); } catch { /* ignore */ }
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
  }, [activeSrc, loadKey]);

  const goToSlide = (next: number) => {
    const viewer = viewerRef.current;
    if (!viewer || !slideCount) return;
    const clamped = Math.max(0, Math.min(slideCount - 1, next));
    viewer.goTo(clamped);
  };

  const switchMode = (next: "slideshow" | "list") => {
    const viewer = viewerRef.current;
    if (!viewer || next === mode) return;
    setMode(next);
    try {
      viewer.setMode(next);
      if (next === "slideshow") viewer.goTo(slideIndexRef.current);
    } catch {
      setError("Could not change the presentation view.");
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

  if (error && slideCount === 0) {
    return (
      <div className={cn("overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/70 text-slate-900", className)}>
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertTriangle className="h-8 w-8 text-amber-600" />
          <p className="max-w-md text-sm font-semibold text-amber-950">{error}</p>
          <p className="max-w-md text-xs leading-5 text-amber-900/75">The presentation is private and opens through a short-lived secure link. Refresh access without losing your saved slide.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {onRefreshUrl && (
              <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh secure link
              </button>
            )}
            <button type="button" onClick={() => setLoadKey((key) => key + 1)} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-950 transition hover:bg-amber-100">
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className={cn(
        "aoh-pptx-reader overflow-hidden rounded-2xl border border-emerald-950/20 bg-slate-950 text-white shadow-xl",
        fullscreen && "flex h-screen flex-col rounded-none",
        className,
      )}
      data-aoh-pptx-reader
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-gradient-to-r from-emerald-950 to-slate-950 px-2.5 py-2 text-white sm:px-3">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-emerald-950"><Play className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{title}</p>
            <p className="text-[11px] text-emerald-100/75">Presentation · Slide {slideCount ? slideIndex + 1 : "…"} of {slideCount || "…"}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={() => goToSlide(slideIndex - 1)} disabled={mode !== "slideshow" || slideIndex <= 0 || loading} aria-label="Previous slide" title="Previous slide" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10 disabled:pointer-events-none disabled:opacity-30">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <form
            className="flex items-center gap-1 text-[11px] font-semibold text-white/75"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number.parseInt(slideInput, 10);
              if (Number.isFinite(n)) { if (mode === "slideshow") goToSlide(n - 1); else setSlideInput(String(slideIndex + 1)); }
              else setSlideInput(String(slideIndex + 1));
            }}
          >
            <input
              aria-label="Go to slide"
              inputMode="numeric"
              value={slideInput}
              onChange={(e) => setSlideInput(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={() => setSlideInput(String(slideIndex + 1))}
              disabled={mode !== "slideshow" || loading}
              className="h-8 w-11 rounded-lg border border-white/15 bg-white/10 text-center font-mono text-xs text-white outline-none focus:border-amber-300 disabled:opacity-40"
            />
            <span>/ {slideCount || "…"}</span>
          </form>
          <button type="button" onClick={() => goToSlide(slideIndex + 1)} disabled={mode !== "slideshow" || slideIndex >= slideCount - 1 || loading} aria-label="Next slide" title="Next slide" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10 disabled:pointer-events-none disabled:opacity-30">
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />

          <button
            type="button"
            onClick={() => switchMode(mode === "slideshow" ? "list" : "slideshow")}
            aria-pressed={mode === "list"}
            title={mode === "slideshow" ? "Show all slides" : "Back to slideshow"}
            className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition hover:bg-white/10", mode === "list" ? "bg-amber-400 text-emerald-950" : "text-white/85")}
          >
            <List className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{mode === "slideshow" ? "All slides" : "Slideshow"}</span>
          </button>
          {onRefreshUrl && (
            <button type="button" onClick={() => void refresh()} disabled={refreshing} aria-label="Refresh secure link" title="Refresh secure link" className="rounded-lg p-2 text-white/85 transition hover:bg-white/10 disabled:opacity-40">
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            </button>
          )}
          <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Exit full-screen" : "Full-screen"} title={fullscreen ? "Exit full-screen" : "Full-screen"} className="rounded-lg p-2 text-white/85 transition hover:bg-white/10">
            {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && slideCount > 0 && (
        <p role="alert" className="border-b border-rose-400/30 bg-rose-950/80 px-3 py-2 text-xs text-rose-100">{error}</p>
      )}

      <div className={cn("relative min-h-[320px] w-full bg-slate-950", fullscreen ? "min-h-0 flex-1" : "h-[min(72vh,680px)]")}>
        {loading && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-emerald-100">
            <Loader2 className="h-7 w-7 animate-spin text-amber-300" />
            <p className="text-xs font-semibold">Opening presentation…</p>
          </div>
        )}
        <div ref={containerRef} className="h-full min-h-0 w-full overflow-auto" />
      </div>
    </div>
  );
}

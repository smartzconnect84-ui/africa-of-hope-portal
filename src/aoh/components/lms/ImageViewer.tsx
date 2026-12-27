import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Minimize,
  Pause,
  Play,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";

export interface ImageItem {
  id: string;
  src: string;
  title: string;
  description?: string | null;
}

export interface ImageViewerProps {
  images: ImageItem[];
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  onComplete?: () => void;
  className?: string;
}

/** Gallery viewer with zoom, rotate, full-screen, thumbnails, slideshow and touch swipe. */
export default function ImageViewer({ images, initialIndex = 0, onIndexChange, onComplete, className }: ImageViewerProps) {
  const safeInitial = Math.max(0, Math.min(images.length - 1, initialIndex));
  const [index, setIndex] = useState(safeInitial);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const thumbRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const imagesKey = images.map((img) => img.id).join("|");

  // Keep the index valid when the gallery changes (for example, after uploads).
  useEffect(() => {
    if (!images.length) { setIndex(0); return; }
    setIndex((prev) => Math.max(0, Math.min(images.length - 1, prev)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagesKey]);

  useEffect(() => {
    setIndex(Math.max(0, Math.min(images.length - 1, initialIndex)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialIndex, imagesKey]);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setLoaded(false);
    setBroken(false);
  }, [index, imagesKey]);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  const goTo = useCallback((next: number) => {
    if (!images.length) return;
    const clamped = (next + images.length) % images.length;
    setIndex(clamped);
    onIndexChange?.(clamped);
    if (clamped === images.length - 1) onComplete?.();
    thumbRefs.current[images[clamped]?.id]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [images, onComplete, onIndexChange]);

  useEffect(() => {
    if (!slideshow || images.length < 2) return;
    const timer = window.setInterval(() => setIndex((prev) => {
      const next = (prev + 1) % images.length;
      onIndexChange?.(next);
      if (next === images.length - 1) onComplete?.();
      return next;
    }), 4000);
    return () => window.clearInterval(timer);
  }, [slideshow, images.length, onComplete, onIndexChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      else if (e.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, index]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      setBroken(false);
    }
  };

  const active = images[index];
  if (!active) return <div className="rounded-2xl bg-slate-100 p-8 text-center text-sm text-slate-500">No images in this lesson yet.</div>;

  return (
    <div ref={shellRef} className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-slate-950 text-white shadow-lg", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{active.title}</p>
          <p className="text-[11px] text-white/60">Image {index + 1} of {images.length}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Zoom out" title="Zoom out" className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"><ZoomOut className="h-4 w-4" /></button>
          <span className="w-12 text-center text-xs font-mono tabular-nums text-white/70">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} aria-label="Zoom in" title="Zoom in" className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"><ZoomIn className="h-4 w-4" /></button>
          <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Rotate image 90 degrees" title="Rotate 90°" className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"><RotateCw className="h-4 w-4" /></button>
          <button type="button" onClick={() => { setZoom(1); setRotation(0); }} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white">Reset</button>
          {images.length > 1 && (
            <button type="button" onClick={() => setSlideshow((v) => !v)} aria-pressed={slideshow} aria-label={slideshow ? "Pause slideshow" : "Start slideshow"} title={slideshow ? "Pause slideshow" : "Start slideshow"} className={cn("rounded-lg p-2 transition hover:bg-white/10", slideshow ? "text-amber-300" : "text-white/80")}>
              {slideshow ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          )}
          <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Exit full-screen" : "Full-screen"} title={fullscreen ? "Exit full-screen" : "Full-screen"} className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white">
            {fullscreen ? <Minimize className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-[260px] items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,#1e293b,#020617)] sm:min-h-[420px]"
        style={{ touchAction: "pan-y" }}
        onTouchStart={(e) => { const t = e.touches[0]; touchStart.current = { x: t.clientX, y: t.clientY }; }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || images.length < 2) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) goTo(index + (dx < 0 ? 1 : -1));
        }}
      >
        {images.length > 1 && (
          <button type="button" onClick={() => goTo(index - 1)} aria-label="Previous image" className="absolute left-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-emerald-700 sm:left-3"><ChevronLeft className="h-5 w-5" /></button>
        )}
        <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
          {broken ? (
            <div className="max-w-sm text-center text-sm text-rose-200" role="alert">
              This image could not be loaded. Check that the file is a JPG, PNG, WEBP or GIF.
            </div>
          ) : (
            <img
              key={active.id}
              src={active.src}
              alt={active.title}
              draggable={false}
              onLoad={() => setLoaded(true)}
              onError={() => setBroken(true)}
              className={cn("max-h-[70vh] max-w-full origin-center select-none rounded-lg object-contain shadow-2xl transition-[transform,opacity] duration-300", loaded ? "opacity-100" : "opacity-0")}
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            />
          )}
        </div>
        {images.length > 1 && (
          <button type="button" onClick={() => goTo(index + 1)} aria-label="Next image" className="absolute right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-emerald-700 sm:right-3"><ChevronRight className="h-5 w-5" /></button>
        )}
        {slideshow && <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold text-amber-950">Slideshow · 4s</span>}
      </div>

      {active.description && <p className="border-t border-white/10 px-4 py-2.5 text-xs leading-5 text-white/75">{active.description}</p>}

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto border-t border-white/10 p-3" role="tablist" aria-label="Image gallery thumbnails">
          {images.map((img, i) => (
            <button
              key={img.id}
              ref={(el) => { thumbRefs.current[img.id] = el; }}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Show image ${i + 1}: ${img.title}`}
              onClick={() => goTo(i)}
              className={cn("h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-900 transition", i === index ? "border-amber-400 opacity-100" : "border-transparent opacity-60 hover:opacity-100")}
            >
              <img src={img.src} alt="" className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

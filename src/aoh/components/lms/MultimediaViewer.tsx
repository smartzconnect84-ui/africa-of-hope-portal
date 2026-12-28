import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Download,
  ExternalLink,
  FileQuestion,
  FileText,
  Headphones,
  Image as ImageIcon,
  Link2,
  Loader2,
  PlayCircle,
  Presentation,
  RefreshCw,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { academicApi, type LessonType, type TrainingMaterial } from "@/aoh/lib/academics";
import { embedUrl, isInteractiveMaterial, materialKind, materialIconLabel, readViewerState, type MaterialReaderState, type MediaKind, type ViewerState } from "@/aoh/lib/multimedia";
import { readActivityFromMetadata } from "@/aoh/lib/interactive";
import type { LessonContentFormat } from "./LessonContent";
import type { LearningMemory } from "@/aoh/lib/learningMemory";
import { cn } from "@/aoh/lib/utils";
import VideoPlayer from "./VideoPlayer";
import AudioPlayer from "./AudioPlayer";
import ImageViewer, { type ImageItem } from "./ImageViewer";
import DocumentViewer from "./DocumentViewer";
import InteractivePlayer from "./InteractivePlayer";
import LessonContent from "./LessonContent";

export interface MultimediaViewerProps {
  title?: string;
  lessonType?: LessonType | null;
  contentBody?: string;
  materials: TrainingMaterial[];
  activeMaterialId?: string | null;
  onActiveMaterialChange?: (id: string) => void;
  memory?: LearningMemory | null;
  onViewerStateChange?: (patch: Partial<ViewerState>, materialId?: string) => void;
  onSavePosition?: (seconds: number, materialId?: string) => void;
  lowData?: boolean;
  /** Content format of the lesson reading body (Markdown or sanitised HTML from TipTap). */
  contentFormat?: LessonContentFormat;
  /** True when a signed-in student is viewing (interactive attempts are saved). */
  studentMode?: boolean;
  className?: string;
}

interface ResourceUrl {
  url?: string;
  downloadUrl?: string;
  error?: string;
  loading: boolean;
}

const KIND_ICON: Record<MediaKind, typeof PlayCircle> = {
  video: PlayCircle,
  image: ImageIcon,
  audio: Headphones,
  document: FileText,
  flipbook: BookOpen,
  epub: BookOpen,
  word: FileText,
  presentation: Presentation,
  interactive: Sparkles,
  link: Link2,
  unsupported: FileQuestion,
};

const DOCUMENT_KINDS: MediaKind[] = ["document", "flipbook", "epub", "word", "presentation", "unsupported"];

async function resolveMaterialResource(m: TrainingMaterial): Promise<ResourceUrl> {
  try {
    if (m.external_url) {
      const isStored = Boolean(m.file_path);
      let direct = m.external_url;
      if (isStored && /training-materials|^cohort\//.test(m.external_url)) {
        direct = await academicApi.materialUrl(m.external_url);
      }
      return { url: direct, downloadUrl: direct, loading: false };
    }
    const url = await academicApi.materialUrl(m.file_path as string);
    let downloadUrl = url;
    try { downloadUrl = await academicApi.materialDownloadUrl(m.file_path as string, m.file_name ?? m.title); } catch { /* direct link still works */ }
    return { url, downloadUrl, loading: false };
  } catch (err) {
    return { loading: false, error: err instanceof Error ? err.message : "Could not open this resource." };
  }
}

/** Unified student viewer: selects the right reader/player for each attached resource. */
export default function MultimediaViewer({
  title = "Lesson",
  lessonType,
  contentBody = "",
  materials,
  activeMaterialId,
  onActiveMaterialChange,
  memory,
  onViewerStateChange,
  onSavePosition,
  lowData = false,
  contentFormat = "markdown",
  studentMode = false,
  className,
}: MultimediaViewerProps) {
  const [urls, setUrls] = useState<Record<string, ResourceUrl>>({});
  const [loadHeavy, setLoadHeavy] = useState(false);

  const sorted = useMemo(() => [...materials].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.created_at ?? "").localeCompare(b.created_at ?? "")), [materials]);
  const materialKey = sorted.map((m) => `${m.id}:${m.file_path ?? ""}:${m.external_url ?? ""}:${m.mime_type ?? ""}`).join("|");

  useEffect(() => {
    let active = true;
    setLoadHeavy(false);
    const pending = sorted.filter((m) => (m.file_path || m.external_url) && !isInteractiveMaterial(m));
    if (!pending.length) { setUrls({}); return; }
    setUrls((prev) => {
      const next: Record<string, ResourceUrl> = {};
      for (const m of pending) next[m.id] = prev[m.id]?.url ? { ...prev[m.id], loading: false } : { loading: true };
      return next;
    });
    (async () => {
      const entries = await Promise.all(pending.map(async (m) => [m.id, await resolveMaterialResource(m)] as const));
      if (active) setUrls(Object.fromEntries(entries));
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materialKey]);

  const state = readViewerState(memory);
  const activeMaterial = sorted.find((m) => m.id === activeMaterialId) ?? sorted[0];
  const kind = activeMaterial ? materialKind(activeMaterial, lessonType) : null;
  const activeUrl = activeMaterial ? urls[activeMaterial.id] : undefined;
  const materialState: MaterialReaderState = activeMaterial
    ? (state.byMaterial?.[activeMaterial.id] ?? {
        currentPage: state.currentPage,
        bookmarks: state.bookmarks,
        epubCfi: state.epubCfi,
        epubProgress: state.epubProgress,
        slideIndex: state.slideIndex,
        imageIndex: state.imageIndex,
        positionSeconds: state.positionSeconds,
      })
    : {};

  const imageMaterials = useMemo(() => sorted.filter((m) => materialKind(m, lessonType) === "image" && urls[m.id]?.url), [sorted, lessonType, urls]);
  const imageItems: ImageItem[] = useMemo(() => imageMaterials.map((m) => ({
    id: m.id,
    src: urls[m.id]?.url ?? "",
    title: m.title,
    description: m.description,
  })), [imageMaterials, urls]);

  const selectMaterial = (id: string) => {
    if (id === activeMaterial?.id) return;
    setLoadHeavy(false);
    onActiveMaterialChange?.(id);
  };

  const emitState = (patch: Partial<ViewerState>) => {
    if (activeMaterial) onViewerStateChange?.(patch, activeMaterial.id);
  };

  const refreshActiveUrl = useCallback(async (): Promise<string> => {
    if (!activeMaterial) throw new Error("No resource is selected.");
    const next = await resolveMaterialResource(activeMaterial);
    if (!next.url) throw new Error(next.error || "Could not refresh the secure resource link.");
    setUrls((prev) => ({ ...prev, [activeMaterial.id]: next }));
    return next.url;
  }, [activeMaterial]);

  const retryActiveUrl = async () => {
    if (!activeMaterial) return;
    const id = activeMaterial.id;
    setUrls((prev) => ({ ...prev, [id]: { ...prev[id], loading: true, error: undefined } }));
    const next = await resolveMaterialResource(activeMaterial);
    setUrls((prev) => ({ ...prev, [id]: next }));
  };

  // Reading lesson or an empty multimedia lesson with written content.
  if (!activeMaterial) {
    if ((contentBody ?? "").trim()) {
      return (
        <LessonContent
          content={contentBody}
          format={contentFormat}
          className={cn("rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm sm:p-7", className)}
        />
      );
    }
    return (
      <div className={cn("flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-900/15 bg-emerald-50/40 p-8 text-center", className)}>
        <BookOpen className="h-9 w-9 text-emerald-700" />
        <p className="mt-2 text-sm font-bold text-emerald-950">Lesson content is being prepared</p>
        <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">Your instructor has not attached media or reading notes to this lesson yet.</p>
      </div>
    );
  }

  const loadingUrl = !activeUrl || activeUrl.loading;
  const renderBody = () => {
    if (kind === "interactive") {
      const activity = readActivityFromMetadata(activeMaterial.metadata);
      if (!activity) {
        return (
          <div role="alert" className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> This interactive activity has no questions yet. Ask your instructor to finish setting it up.
          </div>
        );
      }
      return (
        <InteractivePlayer
          key={activeMaterial.id}
          activity={activity}
          materialId={activeMaterial.id}
          title={activeMaterial.title}
          studentMode={studentMode}
        />
      );
    }
    if (loadingUrl) {
      return (
        <div className="flex min-h-[280px] flex-col items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
          <p className="text-xs font-semibold">Preparing secure resource…</p>
        </div>
      );
    }
    if (activeUrl?.error) {
      return (
        <div role="alert" className="flex flex-wrap items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{activeUrl.error}</span>
          <button type="button" onClick={() => void retryActiveUrl()} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh access
          </button>
        </div>
      );
    }
    const url = activeUrl?.url as string;
    const mat = activeMaterial;

    if (kind === "video") {
      const embed = mat.external_url ? embedUrl(mat.external_url) : null;
      if (embed) {
        if (lowData && !loadHeavy) return <LowDataCard label="video" onLoad={() => setLoadHeavy(true)} />;
        return (
          <div className="overflow-hidden rounded-2xl bg-black shadow-lg">
            <div className="aspect-video w-full">
              <iframe src={embed} title={mat.title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
            </div>
            <div className="flex items-center justify-between gap-2 bg-slate-950 px-3 py-2 text-xs text-white/70">
              <span className="truncate">{mat.title}</span>
              <a href={mat.external_url ?? url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-300 hover:text-amber-200"><ExternalLink className="h-3.5 w-3.5" /> Open source</a>
            </div>
          </div>
        );
      }
      if (lowData && !loadHeavy) return <LowDataCard label="video" onLoad={() => setLoadHeavy(true)} />;
      const resumeSeconds = materialState.positionSeconds ?? (memory?.resource_id === mat.id ? memory?.position_seconds ?? 0 : 0);
      return (
        <VideoPlayer
          key={mat.id}
          src={url}
          title={mat.title}
          captionsUrl={mat.captions_url ?? undefined}
          initialTime={resumeSeconds}
          onProgress={(seconds) => onSavePosition?.(seconds, mat.id)}
        />
      );
    }

    if (kind === "audio") {
      if (lowData && !loadHeavy) return <LowDataCard label="audio" onLoad={() => setLoadHeavy(true)} />;
      const resumeSeconds = materialState.positionSeconds ?? (memory?.resource_id === mat.id ? memory?.position_seconds ?? 0 : 0);
      return (
        <AudioPlayer
          key={mat.id}
          src={url}
          title={mat.title}
          description={mat.description}
          initialTime={resumeSeconds}
          onProgress={(seconds) => onSavePosition?.(seconds, mat.id)}
        />
      );
    }

    if (kind === "image") {
      const idx = Math.max(0, imageMaterials.findIndex((m) => m.id === mat.id));
      const items = imageItems.length ? imageItems : [{ id: mat.id, src: url, title: mat.title, description: mat.description }];
      return (
        <ImageViewer
          key="image-gallery"
          images={items}
          initialIndex={materialState.imageIndex !== undefined && idx === 0 && !activeMaterialId ? Math.min(materialState.imageIndex, items.length - 1) : idx}
          onIndexChange={(next) => {
            const target = imageMaterials[next] ?? items[next];
            onViewerStateChange?.({ imageIndex: next }, target?.id ?? mat.id);
            if (target && target.id !== activeMaterial.id) onActiveMaterialChange?.(target.id);
          }}
        />
      );
    }

    if (kind === "link") {
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-gradient-to-br from-white to-emerald-50/60 p-6 text-center shadow-sm">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-700 text-white"><Link2 className="h-6 w-6" /></span>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-emerald-700">External resource</p>
          <h3 className="mt-1 text-lg font-bold text-slate-900">{mat.title}</h3>
          {mat.description && <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">{mat.description}</p>}
          <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800">
            <ExternalLink className="h-4 w-4" /> Open resource
          </a>
        </div>
      );
    }

    if (kind && DOCUMENT_KINDS.includes(kind)) {
      return (
        <DocumentViewer
          key={`doc-${mat.id}`}
          src={url}
          title={mat.title}
          mime={mat.mime_type}
          fileName={mat.file_name}
          fileSize={mat.file_size}
          downloadUrl={activeUrl?.downloadUrl}
          initialPage={materialState.currentPage ?? 0}
          bookmarks={materialState.bookmarks ?? []}
          initialCfi={materialState.epubCfi}
          initialSlide={materialState.slideIndex ?? 0}
          onViewerStateChange={emitState}
          onRefreshUrl={refreshActiveUrl}
        />
      );
    }

    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <FileQuestion className="mx-auto h-8 w-8 text-slate-400" />
        <p className="mt-2 text-sm font-semibold text-slate-800">This file type needs an external viewer.</p>
        <a href={activeUrl?.downloadUrl || url} download={mat.file_name ?? mat.title} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">
          <Download className="h-4 w-4" /> Download file
        </a>
      </div>
    );
  };

  return (
    <div className={cn("space-y-3", className)}>
      {sorted.length > 1 && (
        <div className="flex flex-wrap gap-2 pb-1" role="tablist" aria-label="Lesson resources">
          {sorted.map((mat, index) => {
            const k = materialKind(mat, lessonType);
            const Icon = KIND_ICON[k];
            const selected = mat.id === activeMaterial.id;
            return (
              <button
                key={mat.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectMaterial(mat.id)}
                className={cn(
                  "flex max-w-[240px] shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition",
                  selected ? "border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-200",
                )}
              >
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", selected ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-500")}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{mat.title}</span>
                  <span className="block text-[10px] uppercase tracking-wide opacity-70">{index + 1} · {materialIconLabel(k)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeMaterial && sorted.length === 1 && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">{materialIconLabel(kind ?? "unsupported")} lesson resource</p>
          <span className="text-xs text-slate-400">1 of 1</span>
        </div>
      )}

      {renderBody()}
      {activeMaterial && contentBody.trim() && (
        <section aria-label="Lesson reading notes" className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm sm:p-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Lesson reading</p>
          <LessonContent content={contentBody} format={contentFormat} compact />
        </section>
      )}
    </div>
  );
}

function LowDataCard({ label, onLoad }: { label: string; onLoad: () => void }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
      <WifiOff className="h-8 w-8 text-amber-700" />
      <p className="mt-2 text-sm font-bold text-amber-950">Low-data mode is on</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-amber-900/80">The {label} is not loaded automatically to save data.</p>
      <button type="button" onClick={onLoad} className="mt-3 rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-amber-950 transition hover:bg-amber-400">
        Load {label} now
      </button>
    </div>
  );
}

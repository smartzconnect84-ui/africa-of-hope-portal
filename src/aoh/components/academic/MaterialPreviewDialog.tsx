import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { academicApi, type TrainingMaterial } from "@/aoh/lib/academics";
import { isVideoFile } from "@/aoh/lib/storage";
import { documentFormat } from "@/aoh/lib/multimedia";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import DocumentViewer from "@/aoh/components/lms/DocumentViewer";

/**
 * In-app preview for training materials. Images, audio and video render
 * inline; PDF, EPUB, DOCX, PPTX and text materials open in the same unified
 * reader students use. Signed URLs expire after 10 minutes (see
 * academicApiFactory.materialUrl), so a fresh one is fetched every time the
 * dialog opens rather than cached.
 */
export default function MaterialPreviewDialog({
  material,
  open,
  onOpenChange,
}: {
  material: TrainingMaterial | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !material) { setUrl(null); setError(""); return; }
    let active = true;
    setLoading(true);
    setError("");
    (async () => {
      try {
        const resolved = material.file_path ? await academicApi.materialUrl(material.file_path) : material.external_url ?? null;
        if (active) setUrl(resolved);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [open, material]);

  const mime = material?.mime_type ?? "";
  const fileName = material?.file_name ?? material?.file_path ?? material?.title ?? "";
  const video = mime.startsWith("video/") || isVideoFile(fileName) || isVideoFile(material?.external_url ?? "");
  const format = documentFormat(mime, fileName, material?.external_url ?? material?.file_path);
  const isImage = mime.startsWith("image/");
  const isAudio = mime.startsWith("audio/") || /^audio\//i.test(mime);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] max-w-[min(64rem,calc(100%-1rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{material?.title ?? "Material"}</DialogTitle>
          {material?.description && <DialogDescription>{material.description}</DialogDescription>}
        </DialogHeader>
        {loading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-700" aria-label="Loading preview" />}
        {!loading && error && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}
        {!loading && !error && url && material && (
          <div className="min-w-0">
            {isImage ? (
              <img src={url} alt={material.title ?? "Material preview"} className="max-h-[70vh] w-full rounded-lg object-contain" />
            ) : isAudio ? (
              // No caption track is authored for uploaded training audio, so the
              // player renders without a <track> rather than an empty one.
              <audio controls src={url} className="w-full" />
            ) : video ? (
              // Captions are not authored for teacher-uploaded training clips.
              <video controls playsInline src={url} className="max-h-[70vh] w-full rounded-lg bg-black" />
            ) : (format === "pdf" || format === "epub" || format === "pptx" || format === "docx" || format === "text" || format === "csv" || format === "spreadsheet" || format === "legacy-office" || format === "unsupported") ? (
              <DocumentViewer
                src={url}
                title={material.title}
                mime={material.mime_type}
                fileName={fileName}
                fileSize={material.file_size}
                downloadUrl={url}
              />
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

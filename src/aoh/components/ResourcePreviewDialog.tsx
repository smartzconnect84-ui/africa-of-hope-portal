import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, ExternalLink, FileText, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import DocumentViewer from "@/aoh/components/lms/DocumentViewer";
import { documentFormat } from "@/aoh/lib/multimedia";
import { toast } from "sonner";

/** Guesses a MIME type from a file name or path. Falls back to empty string. */
function guessMime(value: string): string {
  const name = value.split("?")[0].split("#")[0].toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop() ?? "" : "";
  const map: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    m4v: "video/mp4",
    ogv: "video/ogg",
    pdf: "application/pdf",
    epub: "application/epub+zip",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    doc: "application/msword",
    ppt: "application/vnd.ms-powerpoint",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
    txt: "text/plain",
  };
  return map[ext] ?? "";
}

/** In-app preview for any uploaded file. Renders media inline and opens documents in the unified reader. */
export default function ResourcePreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  fileName,
  mime,
  loadUrl,
  onSaveText,
  onSaveDocx,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fileName?: string;
  mime?: string;
  loadUrl: (() => Promise<string>) | null;
  onSaveText?: (text: string) => Promise<void>;
  onSaveDocx?: (bytes: Uint8Array) => Promise<void>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const loadRef = useRef(loadUrl);
  loadRef.current = loadUrl;

  useEffect(() => {
    if (!open) {
      setUrl(null);
      setError("");
      setLoading(false);
      return;
    }
    let active = true;
    setUrl(null);
    setError("");
    setLoading(true);
    (async () => {
      try {
        const load = loadRef.current;
        if (!load) throw new Error("This file is not available.");
        const resolved = await load();
        if (active) setUrl(resolved);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load this file.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open]);

  const resolvedMime = (mime || guessMime(fileName || title)).toLowerCase();
  const isImage = resolvedMime.startsWith("image/");
  const isAudio = resolvedMime.startsWith("audio/");
  const isVideo = resolvedMime.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|3gp)(\?|#|$)/i.test(fileName || title);
  const docFormat = documentFormat(resolvedMime, fileName || title, url);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] max-w-[min(64rem,calc(100%-1rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words pr-8">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {loading && (
          <div role="status" className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-700" /> Loading file…
          </div>
        )}
        {!loading && error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}
        {!loading && !error && url && (
          <div className="min-w-0 space-y-2">
            {isImage ? (
              <img src={url} alt={title} className="max-h-[70vh] w-full rounded-lg object-contain" />
            ) : isAudio ? (
              <audio controls src={url} className="w-full" />
            ) : isVideo ? (
              <video
                key={url}
                controls
                playsInline
                preload="metadata"
                src={url}
                aria-label={title}
                className="max-h-[70vh] w-full rounded-lg bg-black"
              />
            ) : (
              <DocumentViewer
                src={url}
                title={title}
                mime={resolvedMime || undefined}
                fileName={fileName || title}
                downloadUrl={url}
                onSaveText={onSaveText ? async (text) => { await onSaveText(text); toast.success("Document saved"); } : undefined}
                onSaveDocx={onSaveDocx ? async (bytes) => { await onSaveDocx(bytes); toast.success("Document saved"); } : undefined}
              />
            )}
            <div className="flex justify-end">
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 underline">
                <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
              </a>
            </div>
          </div>
        )}
        {!loading && !error && !url && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <FileText className="h-4 w-4" /> No preview available.
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

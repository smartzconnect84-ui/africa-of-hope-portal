import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";

/**
 * In-app video player. The caller supplies a loader so private storage files get
 * a fresh signed URL each time the dialog opens. The video element keeps the
 * browser's native controls (play, pause, seek, volume, full screen).
 */
export default function VideoPlayerDialog({
  open,
  onOpenChange,
  title,
  description,
  loadUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  loadUrl: (() => Promise<string>) | null;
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
        if (!load) throw new Error("This video is not available.");
        const resolved = await load();
        if (active) setUrl(resolved);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load this video.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="break-words pr-8">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {loading && (
          <div role="status" className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-700" /> Loading video…
          </div>
        )}
        {!loading && error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}
        {!loading && !error && url && (
          <div className="min-w-0 space-y-2">
            <video
              key={url}
              controls
              playsInline
              preload="metadata"
              src={url}
              aria-label={title}
              className="max-h-[70vh] w-full rounded-lg bg-black"
            />
            <div className="flex justify-end">
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 underline">
                <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
              </a>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

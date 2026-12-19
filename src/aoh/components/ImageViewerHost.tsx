import { useEffect, useRef, useState } from "react";
import { UserCircle, X } from "lucide-react";
import { openUserProfile } from "@/aoh/lib/profileView";

type ImageDetail = {
  url: string;
  alt: string;
  name?: string;
  userId?: string | null;
};

/** Mount once: opens a full-size image whenever a profile photo is clicked. */
export default function ImageViewerHost() {
  const [image, setImage] = useState<ImageDetail | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<Partial<ImageDetail>>).detail;
      if (!detail?.url) return;
      setImage({
        url: String(detail.url),
        alt: String(detail.alt || detail.name || "Photo"),
        name: detail.name ? String(detail.name) : undefined,
        userId: detail.userId ? String(detail.userId) : null,
      });
    };
    window.addEventListener("aoh:open-image", onOpen);
    return () => window.removeEventListener("aoh:open-image", onOpen);
  }, []);

  useEffect(() => {
    if (!image) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setImage(null);
    };
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [image]);

  if (!image) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`View photo${image.name ? ` of ${image.name}` : ""}`}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-4"
      onClick={() => setImage(null)}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setImage(null);
        }}
        aria-label="Close photo"
        className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/25 transition hover:bg-white/20"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
      <img
        src={image.url}
        alt={image.alt}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[80dvh] max-w-[92vw] rounded-2xl bg-white object-contain shadow-2xl"
      />
      {(image.name || image.userId) && (
        <div className="flex flex-wrap items-center justify-center gap-3 text-white" onClick={(event) => event.stopPropagation()}>
          {image.name && <p className="text-sm font-semibold">{image.name}</p>}
          {image.userId && (
            <button
              type="button"
              onClick={() => {
                const id = image.userId;
                setImage(null);
                openUserProfile(id);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold transition hover:bg-white/20"
            >
              <UserCircle className="h-3.5 w-3.5" aria-hidden="true" /> View profile
            </button>
          )}
        </div>
      )}
    </div>
  );
}

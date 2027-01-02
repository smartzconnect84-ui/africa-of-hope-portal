import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Expand, X } from "lucide-react";

export const PUBLIC_PAGE_IMAGE_PAGES = [
  { key: "about", label: "About page header" },
  { key: "programmes", label: "Programmes page header" },
  { key: "term-dates", label: "Term dates page header" },
  { key: "team", label: "Team page header" },
  { key: "blog", label: "Blog page header" },
  { key: "policies", label: "Policies page header" },
  { key: "transparency", label: "Transparency page header" },
  { key: "verify", label: "Verify page header" },
  { key: "admissions", label: "Admissions section header" },
  { key: "support", label: "Support section header" },
  { key: "contact", label: "Contact section header" },
  { key: "impact", label: "Impact page header" },
  { key: "cookies", label: "Cookies page header" },
] as const;

export type PublicPageImageKey = (typeof PUBLIC_PAGE_IMAGE_PAGES)[number]["key"];

function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevBody = document.body.style.overflow;
    const prevRoot = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevRoot;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-4"
      onClick={onClose}
    >
      <span id={titleId} className="sr-only">
        Enlarged view: {alt || "uploaded image"}
      </span>
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Close enlarged image"
        className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/25 transition hover:bg-white/20"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
      <img
        src={src}
        alt={alt || "Enlarged uploaded image"}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[86dvh] max-w-[92vw] rounded-2xl bg-white object-contain shadow-2xl"
      />
    </div>,
    document.body,
  );
}

/**
 * Every uploaded public image renders through this button so a tap/click
 * opens a full-size view. Keyboard users get a real button with a label.
 */
export default function ExpandableImage({
  src,
  alt,
  className,
  imgClassName,
  eager,
}: {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);
  if (!src) return null;
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View larger image: ${alt || "uploaded photo"}`}
        title="Click to view larger"
        className={`group relative block w-full cursor-zoom-in overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${className ?? ""}`}
      >
        <img
          src={src}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          className={`aoh-photo ${imgClassName ?? "h-full w-full object-cover object-center"}`}
        />
        <span
          aria-hidden="true"
          className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          <Expand className="h-3.5 w-3.5" /> View
        </span>
      </button>
      {open && <Lightbox src={src} alt={alt} onClose={close} />}
    </>
  );
}

/** Optional CMS-managed banner shown at the top of a public page. Click-to-view enabled. */
export function PageHeroImage({ src, alt }: { src?: string; alt: string }) {
  if (!src?.trim()) return null;
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6">
      <ExpandableImage
        src={src}
        alt={alt}
        className="aoh-media-frame rounded-2xl ring-1 ring-emerald-900/10"
        imgClassName="aoh-media-img rounded-2xl"
      />
    </div>
  );
}

/**
 * Full-screen static background hero (same cover-fit image treatment as the
 * home hero slider, but with no slide transition). Used by Verify and
 * Admissions so their uploaded image fills the screen behind the content.
 */
export function StaticPageHero({
  image,
  alt,
  eyebrow,
  title,
  description,
  children,
}: {
  image?: string;
  alt: string;
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  const src = image?.trim();
  return (
    <section className="relative isolate flex min-h-[100svh] w-full items-end overflow-hidden bg-[#06120c] text-white">
      {src ? (
        <img
          src={src}
          alt={alt}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="aoh-hero-media absolute inset-0 -z-10 h-full w-full object-cover object-center"
        />
      ) : null}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#04100a]/78 via-[#04100a]/45 to-[#04100a]/15" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#04100a]/80 via-transparent to-[#04100a]/25" />
      <div className="relative mx-auto w-full max-w-6xl px-4 pb-12 pt-28 sm:px-6 sm:pb-16 lg:px-8">
        <div className="max-w-3xl">
          {eyebrow ? (
            <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200 backdrop-blur">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-4 text-balance text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">{title}</h1>
          {description ? <p className="mt-4 max-w-2xl text-sm leading-6 text-amber-50/90 sm:text-base">{description}</p> : null}
        </div>
        {children ? <div className="mt-6">{children}</div> : null}
      </div>
    </section>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Heart,
  Laptop,
  Pause,
  Play,
  Sparkles,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { buildTermDates } from "@/aoh/lib/termDates";
import { formatCalendarDate } from "@/aoh/lib/academicCalendar";
import { cn } from "@/aoh/lib/utils";

interface Slide {
  image: string;
  eyebrow: string;
  title: string;
  highlight: string;
  description: string;
}

/** Five curated slides used when the site has no saved hero content. */
const FALLBACK_SLIDES: Slide[] = [
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902768004_IMG-20250919-WA0127.webp",
    eyebrow: "",
    title: "Empowering Minds.",
    highlight: "",
    description:
      "Discover professional education designed to equip you with practical knowledge, industry-relevant skills, and the confidence to build a successful future.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902655944_IMG-20251006-WA0070.webp",
    eyebrow: "",
    title: "Learn Without Limits.",
    highlight: "",
    description:
      "Modern digital classrooms, expert instructors and hands-on projects that prepare you for the way work is changing.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902683385_IMG-20251213-WA0229.jpg",
    eyebrow: "",
    title: "Build Your Career.",
    highlight: "",
    description:
      "Mentorship, professional networks and entrepreneurial training that turn ambition into a lasting career.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902768357_IMG-20251117-WA0114.webp",
    eyebrow: "",
    title: "Master Practical Skills.",
    highlight: "",
    description:
      "Technical and professional training built around real projects, industry tools and the standards employers expect.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902768234_IMG-20251117-WA0113.webp",
    eyebrow: "",
    title: "Your Future Starts Here.",
    highlight: "",
    description:
      "Take the first step toward a recognised, verifiable qualification.",
  },
];

const AUTOPLAY_MS = 6500;
const SERIF = 'Georgia, "Times New Roman", serif';
const GOLD = "#e0c48a";
/** Matches the public announcement marquee background (amber-400). */
const BANNER_YELLOW = "#fbbf24";

interface HeroSliderProps {
  onOpenApply: () => void;
  onEnterPortal: () => void;
}

/** Splits "A. B. C." into sentences so the headline can carry graduated accents. */
function sentences(text: string): string[] {
  const parts = text.match(/[^.!?]+[.!?]*/g);
  return (parts ?? [text]).map((s) => s.trim()).filter(Boolean);
}

export default function HeroSlider({ onOpenApply, onEnterPortal }: HeroSliderProps) {
  const { state } = useApp();
  const opening = buildTermDates(state).find((entry) => entry.kind === "opening" || entry.kind === "intake");
  const openingLabel = opening ? `${opening.label}: ${formatCalendarDate(opening.start)}` : "Academic calendar published online";
  /** Canonical page paths, opened as normal document navigations (as the site nav does). */
  const programmesHref = "/programmes";
  const donateHref = "/?section=support&support=donation";

  const rawSlides =
    state.websiteSettings.heroSlides.length > 0 ? state.websiteSettings.heroSlides : FALLBACK_SLIDES;

  const slides = (rawSlides.length > 0 ? rawSlides : FALLBACK_SLIDES)
    .map((s, i) => ({

      image: (s.image || FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].image).trim(),
      eyebrow: (s.eyebrow ?? FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].eyebrow ?? "").trim(),
      title: (s.title || FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].title || "Learn practical skills").trim(),
      highlight: (s.highlight || FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].highlight || "").trim(),
      description: (
        s.description ||
        FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].description ||
        "Practical certificate programmes with mentors and verifiable certificates."
      ).trim(),
    }))
    .filter((s) => s.image.length > 0 && (s.title.length > 0 || s.description.length > 0));
  const safeSlides = slides.length > 0 ? slides : FALLBACK_SLIDES;

  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [warmIndex, setWarmIndex] = useState(-1);
  const prefersReducedMotion = useReducedMotion();
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const touchX = useRef<number | null>(null);

  const goTo = useCallback(
    (index: number) => {
      const nextIdx = ((index % safeSlides.length) + safeSlides.length) % safeSlides.length;
      setCurrent(nextIdx);
      setProgress(0);
    },
    [safeSlides.length],
  );

  const next = useCallback(() => goTo(current + 1), [current, goTo]);
  const prev = useCallback(() => goTo(current - 1), [current, goTo]);

  useEffect(() => {
    if (paused || prefersReducedMotion || safeSlides.length < 2) return;
    timerRef.current = setInterval(() => {
      setProgress((p) => {
        const step = 100 / (AUTOPLAY_MS / 100);
        if (p + step >= 100) {
          setCurrent((c) => (c + 1) % safeSlides.length);
          return 0;
        }
        return p + step;
      });
    }, 100);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [paused, prefersReducedMotion, safeSlides.length, current]);

  const firstImage = safeSlides[0]?.image;
  useEffect(() => {
    if (!firstImage) return;
    try {
      const l = document.createElement("link");
      l.rel = "preload";
      l.as = "image";
      l.href = firstImage;
      l.setAttribute("fetchpriority", "high");
      document.head.appendChild(l);
    } catch {
      /* best-effort */
    }
  }, [firstImage]);

  const idx = current % safeSlides.length;
  // Warm only the next slide image after the page has loaded, instead of
  // downloading every hero photo during first paint.
  useEffect(() => {
    if (safeSlides.length < 2) return;
    const nextIdx = (idx + 1) % safeSlides.length;
    let timer: number | undefined;
    const warm = () => { timer = window.setTimeout(() => setWarmIndex(nextIdx), 700); };
    if (typeof document !== "undefined" && document.readyState === "complete") warm();
    else if (typeof window !== "undefined") window.addEventListener("load", warm, { once: true });
    return () => { if (timer) window.clearTimeout(timer); };
  }, [idx, safeSlides.length]);
  const slide = safeSlides[idx];
  const lines = sentences(slide.title);

  const spring = { type: "spring" as const, stiffness: 380, damping: 26, mass: 0.6 };
  const tap = prefersReducedMotion ? undefined : { scale: 0.94 };
  const lift = prefersReducedMotion ? undefined : { y: -4 };

  const trust = [
    { icon: GraduationCap, label: "31 career programmes" },
    { icon: BadgeCheck, label: "100% verifiable certificates" },
    { icon: Laptop, label: "Online & onsite study" },
  ];

  const brandCards = [
    {
      icon: Award,
      title: "Professional Excellence",
      body: "Practical skills for real-world opportunities.",
    },
    {
      icon: Laptop,
      title: "Flexible Learning",
      body: "Online and onsite learning opportunities.",
    },
    {
      icon: Sparkles,
      title: "Your Future Starts Here",
      body: "Learn. Grow. Achieve.",
    },
  ];

  const enter = {
    hidden: { opacity: 0, y: 30, scale: 0.96 },
    show: (i: number) => ({
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        duration: prefersReducedMotion ? 0.01 : 0.7,
        delay: prefersReducedMotion ? 0 : 0.09 * i,
        ease: "easeOut" as const,
      },
    }),
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Africa of Hope highlights"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          prev();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          next();
        }
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 48) {
          if (dx < 0) next();
          else prev();
        }
        touchX.current = null;
      }}
      className="aoh-hero-v2 relative isolate overflow-hidden bg-[#06120c] text-white"
    >
      {/* Background image slider */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {safeSlides.map((s, i) => {
          if (i !== idx && i !== warmIndex) return null;
          return (
            <img
              key={`${s.image}-${i}`}
              src={s.image}
              alt=""
              draggable={false}
              loading={i === idx ? "eager" : "lazy"}
              fetchPriority={i === idx ? "high" : "low"}
              decoding="async"
              className={cn(
                "aoh-hero-media absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-[1200ms] ease-out",
                i === idx ? "opacity-100" : "opacity-0",
                i === idx && !prefersReducedMotion ? "aoh-hero-kenburns" : "",
              )}
            />
          );
        })}

        {/* Light brand scrim: enough ink behind the copy to stay legible while
            the photography reads clearly across the rest of the frame. */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#04100a]/70 via-[#04100a]/38 to-[#04100a]/8" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#04100a]/70 via-transparent to-[#04100a]/25" />
        <div className="absolute inset-0 bg-[#0b3d22]/10 mix-blend-multiply" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#c8a45c]/60 to-transparent" />
      </div>

      <div className="relative mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-14">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-end lg:gap-14">
          {/* Branded copy */}
          <div className="min-w-0 max-w-2xl">
            <div className="relative" aria-live="polite">
              {/* Keyed replacement: the incoming slide fades in, with no
                  overlapping outgoing text during the swap. */}
              <motion.div
                key={idx}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: prefersReducedMotion ? 0.01 : 0.5, ease: "easeOut" }}
              >
                  {slide.eyebrow ? (
                    <p
                      className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.22em]"
                      style={{ color: GOLD }}
                    >
                      <span className="h-px w-7 bg-current opacity-70" aria-hidden="true" />
                      {slide.eyebrow}
                    </p>
                  ) : null}

                  <h1
                    className="mt-3 text-balance break-words text-[2.5rem] leading-[1.02] tracking-[-0.02em] text-white [text-shadow:0_2px_28px_rgba(0,0,0,0.45)] sm:mt-4 sm:text-[3.35rem] lg:text-[3.5rem] xl:text-[3.9rem]"
                    style={{ fontFamily: SERIF, fontWeight: 400 }}
                  >
                    {lines.map((line, i) => (
                      <span
                        key={`${line}-${i}`}
                        className={cn("block", i >= 1 && "italic")}
                        style={{ color: BANNER_YELLOW }}
                      >
                        {line}
                      </span>
                    ))}
                    {slide.highlight ? (
                      <span className="block italic" style={{ color: BANNER_YELLOW }}>
                        {slide.highlight}
                      </span>
                    ) : null}
                  </h1>

                  <p className="mt-4 max-w-xl text-pretty text-[15px] leading-relaxed text-white/75 sm:mt-6 sm:text-base">
                    {slide.description}
                  </p>
              </motion.div>
            </div>

            <motion.div
              custom={1}
              variants={enter}
              initial="hidden"
              animate="show"
              className="mt-6 flex flex-col gap-2.5 sm:mt-9 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
            >
              <motion.a
                href={programmesHref}
                whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                whileTap={tap}
                transition={spring}
                className="btn-sheen group inline-flex h-[3.25rem] items-center justify-center gap-2.5 rounded-full bg-[#16803C] px-6 text-sm font-bold text-white shadow-[0_22px_44px_-18px_rgba(0,0,0,0.85)] ring-1 ring-white/25 transition-colors hover:bg-[#0f6b31] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0c48a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06120c] sm:px-7 sm:text-[15px]"
              >
                Explore Our Programs
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </motion.a>

              <motion.button
                type="button"
                onClick={onOpenApply}
                whileHover={lift}
                whileTap={tap}
                transition={spring}
                className="group inline-flex h-[3.25rem] items-center justify-center gap-2 rounded-full border border-white/40 bg-white/10 px-6 text-sm font-bold text-white backdrop-blur-md transition-colors hover:border-white/70 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0c48a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06120c] sm:px-6 sm:text-[15px]"
              >
                <GraduationCap className="h-4 w-4" style={{ color: GOLD }} aria-hidden="true" />
                Apply for Admission
              </motion.button>

              <motion.a
                href={donateHref}
                whileHover={lift}
                whileTap={tap}
                transition={spring}
                className="group inline-flex h-[3.25rem] items-center justify-center gap-2 rounded-full border border-[#fbbf24]/60 bg-[#fbbf24]/10 px-6 text-sm font-bold text-[#fbbf24] backdrop-blur-md transition-colors hover:border-[#fbbf24] hover:bg-[#fbbf24] hover:text-[#06120c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fbbf24] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06120c] sm:px-6 sm:text-[15px]"
              >
                <Heart className="h-4 w-4" aria-hidden="true" />
                Donate / Support
              </motion.a>
            </motion.div>

            <motion.div
              custom={2}
              variants={enter}
              initial="hidden"
              animate="show"
              className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 pt-4 sm:mt-8 sm:gap-x-7 sm:gap-y-3 sm:pt-5"
            >
              {trust.map(({ icon: Icon, label }) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-2 text-[12px] font-semibold text-white/75"
                >
                  <Icon className="h-4 w-4" style={{ color: GOLD }} aria-hidden="true" />
                  {label}
                </span>
              ))}
              <button
                type="button"
                onClick={onEnterPortal}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors hover:text-[#e0c48a] hover:decoration-[#e0c48a]"
              >
                School Portal
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          </div>

          {/* Brand values — desktop glass stack over the photograph */}
          <motion.div
            custom={3}
            variants={enter}
            initial="hidden"
            animate="show"
            className="hidden flex-col gap-3 lg:flex"
          >
            <div className="inline-flex items-center gap-2 self-start rounded-full border border-white/25 bg-black/35 px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-white/85 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: GOLD }} aria-hidden="true" />
              {openingLabel}
            </div>

            {brandCards.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-2xl border border-white/20 bg-white/10 p-4 shadow-[0_24px_50px_-30px_rgba(0,0,0,0.9)] backdrop-blur-md transition-colors duration-300 hover:border-white/35 hover:bg-white/15"
              >
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/15">
                  <Icon className="h-4 w-4" style={{ color: GOLD }} aria-hidden="true" />
                </span>
                <p className="mt-3 text-[13px] font-extrabold leading-tight text-white">{title}</p>
                <p className="mt-1 text-[11px] leading-snug text-white/70">{body}</p>
              </div>
            ))}
          </motion.div>
        </div>

        {/* Slide strip */}
        <motion.div
          custom={4}
          variants={enter}
          initial="hidden"
          animate="show"
          className="mt-8 flex flex-wrap items-center justify-between gap-3 pt-5 sm:mt-9 sm:gap-4"
        >
          <div className="flex items-start gap-2 sm:gap-4" role="group" aria-label="Choose a hero slide">
            {safeSlides.map((s, i) => {
              const active = i === idx;
              return (
                <button
                  key={`${s.image}-${i}`}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={active ? "true" : undefined}
                  aria-label={`Go to slide ${i + 1}: ${s.title}`}
                  className="group flex flex-col gap-2 pt-1 focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      "text-[11px] font-extrabold tabular-nums tracking-wider transition-colors",
                      active ? "text-white" : "text-white/40 group-hover:text-white/80",
                    )}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={cn(
                      "block h-[2px] w-7 overflow-hidden rounded-full transition-colors sm:w-9",
                      active ? "bg-white/25" : "bg-white/15 group-hover:bg-white/30",
                    )}
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full rounded-full"
                      style={{ width: active ? `${progress}%` : "0%", background: GOLD }}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="tabular-nums text-[11px] font-semibold text-white/55">
              {String(idx + 1).padStart(2, "0")} / {String(safeSlides.length).padStart(2, "0")}
            </span>
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                onClick={prev}
                aria-label="Previous highlight"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.14 }}
                whileTap={tap}
                transition={spring}
                className="grid h-8 w-8 place-items-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur-md transition-colors hover:border-white/60 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0c48a] sm:h-9 sm:w-9"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </motion.button>
              <motion.button
                type="button"
                onClick={next}
                aria-label="Next highlight"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.14 }}
                whileTap={tap}
                transition={spring}
                className="grid h-8 w-8 place-items-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur-md transition-colors hover:border-white/60 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0c48a] sm:h-9 sm:w-9"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </motion.button>
              <motion.button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Resume slideshow" : "Pause slideshow"}
                aria-pressed={paused}
                whileHover={prefersReducedMotion ? undefined : { scale: 1.14 }}
                whileTap={tap}
                transition={spring}
                className="grid h-8 w-8 place-items-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur-md transition-colors hover:border-white/60 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0c48a] sm:h-9 sm:w-9"
              >
                {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  HeartHandshake,
  Pause,
  Play,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { cn } from "@/aoh/lib/utils";

interface Slide {
  image: string;
  eyebrow: string;
  title: string;
  highlight: string;
  description: string;
}

const FALLBACK_SLIDES: Slide[] = [
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902768004_IMG-20250919-WA0127.webp",
    eyebrow: "A. M. Kyne Collegiate Resource Center • Cohort Success",
    title: "Empowering Future",
    highlight: "Tech Leaders & Innovators",
    description:
      "Explore practical programmes from AFRICA OF HOPE, with course duration, study options and registration details in our catalogue.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902655944_IMG-20251006-WA0070.webp",
    eyebrow: "Cohort One • Digital Marketing & Financial Literacy",
    title: "Celebrating Our",
    highlight: "Certified Cohort Graduates",
    description:
      "Recognizing ambitious professionals who mastered modern digital growth and financial management skill sets.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902768234_IMG-20251117-WA0113.webp",
    eyebrow: "Professional Learning • Certificate Verification",
    title: "Verifiable Credentials That",
    highlight: "Open Real Career Doors",
    description:
      "Use the certificate verification page to check credentials issued through AFRICA OF HOPE.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902768357_IMG-20251117-WA0114.webp",
    eyebrow: "Readers Are Leaders • Academic Milestone",
    title: "Excellence in Learning &",
    highlight: "Community Building",
    description:
      "Immersive learning environments equipped with modern digital resources and dedicated faculty mentors.",
  },
  {
    image:
      "https://dala-prod-public-storage.s3.eu-west-1.amazonaws.com/attachments/7df501ed-0d87-47d4-9851-c8a5505b89b3/1791902683385_IMG-20251213-WA0229.jpg",
    eyebrow: "Network • Collaborate • Transform",
    title: "A Dynamic Community of",
    highlight: "Lifelong Learners",
    description:
      "Experience peer collaboration, live project labs, and mentorship that accelerates professional growth.",
  },
];

const AUTOPLAY_MS = 6500;
const SERIF = 'Georgia, "Times New Roman", serif';

interface HeroSliderProps {
  onOpenApply: () => void;
  onEnterPortal: () => void;
}

export default function HeroSlider({ onOpenApply, onEnterPortal }: HeroSliderProps) {
  const { state } = useApp();
  const rawSlides =
    state.websiteSettings.heroSlides.length > 0 ? state.websiteSettings.heroSlides : FALLBACK_SLIDES;

  const slides = (rawSlides.length > 0 ? rawSlides : FALLBACK_SLIDES)
    .map((s, i) => ({
      image: (s.image || FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].image).trim(),
      eyebrow: (s.eyebrow || FALLBACK_SLIDES[i % FALLBACK_SLIDES.length].eyebrow || "AFRICA OF HOPE").trim(),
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
  const secondImage = safeSlides[1]?.image;
  useEffect(() => {
    try {
      [firstImage, secondImage].forEach((src, i) => {
        if (!src) return;
        const l = document.createElement("link");
        l.rel = "preload";
        l.as = "image";
        l.href = src;
        if (i === 0) l.setAttribute("fetchpriority", "high");
        document.head.appendChild(l);
      });
    } catch {
      /* best-effort */
    }
  }, [firstImage, secondImage]);

  const idx = current % safeSlides.length;
  const slide = safeSlides[idx];
  const nextSlide = safeSlides[(idx + 1) % safeSlides.length];
  const copy = state.websiteSettings.publicCopy;
  const applyLabel = copy["hero.apply"] || "Apply online";
  const donateLabel = copy["hero.donate"] || "Donate";
  const verifyLabel = copy["hero.verify"] || "Verify Certificate";
  const portalLabel = copy["hero.portal"] || "School Portal Login";

  const spring = { type: "spring" as const, stiffness: 420, damping: 26, mass: 0.6 };
  const hoverLift = prefersReducedMotion ? undefined : { y: -2 };
  const tap = prefersReducedMotion ? undefined : { scale: 0.97 };
  const facts = [
    { icon: GraduationCap, value: "31", label: "Programmes" },
    { icon: BadgeCheck, value: "100%", label: "Verifiable" },
    { icon: HeartHandshake, value: "Non-profit", label: "Mission-led" },
    { icon: Users, value: "2026/27", label: "Intake open" },
  ];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Academy highlights"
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
      className="aoh-hero-v2 relative isolate overflow-hidden bg-[#071d15] text-white"
    >
      {/* Ground: deep forest, a warm bloom and a quiet dot grid. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(125%_120%_at_84%_6%,#1d5a43_0%,#0c2f22_46%,#071d15_100%)]" />
        <div className="absolute inset-0 opacity-[0.16] [background-image:radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.22)_1px,transparent_0)] [background-size:26px_26px] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
        <div className="absolute -left-40 top-1/3 h-[30rem] w-[30rem] rounded-full bg-[#c9ad76]/10 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#c9ad76]/60 to-transparent" />
      </div>

      <div className="mx-auto flex min-h-[calc(100svh-6.5rem)] w-full max-w-7xl flex-col justify-center px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16">
          {/* Copy */}
          <div className="aoh-hero-copy min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#e6d3a3]/85">
              <span className="flex items-center gap-2 text-[#e3cd97]">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e3cd97] opacity-60" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#e3cd97]" />
                </span>
                Admissions 2026 / 27
              </span>
              <span className="h-px w-6 bg-[#c9ad76]/50" aria-hidden="true" />
              {slide.eyebrow ? <span className="min-w-0 truncate text-emerald-50/55">{slide.eyebrow}</span> : null}
            </div>

            <div aria-live="polite" className="mt-7 min-h-[8rem] min-[430px]:min-h-[9rem] sm:min-h-[11.5rem] lg:min-h-[14rem]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={current}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
                  animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
                  transition={{ duration: prefersReducedMotion ? 0.18 : 0.45, ease: "easeOut" }}
                  className="max-w-[13ch] text-balance break-words text-[2.9rem] leading-[0.92] tracking-[-0.025em] text-white min-[430px]:text-[3.3rem] sm:text-[4rem] lg:text-[4.7rem] xl:text-[5.2rem]"
                  style={{ fontFamily: SERIF, fontWeight: 400 }}
                >
                  {slide.title}
                  {slide.highlight ? (
                    <>
                      {" "}
                      <em className="block italic text-[#e3cd97]">{slide.highlight}</em>
                    </>
                  ) : null}
                </motion.h1>
              </AnimatePresence>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={`desc-${current}`}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0.15 : 0.4, ease: "easeOut" }}
                className="mt-6 max-w-md text-pretty text-[15px] leading-relaxed text-emerald-50/70 sm:text-base"
              >
                {slide.description}
              </motion.p>
            </AnimatePresence>

            {/* Apply → explore → give / verify / portal. Fixed, deliberate weights. */}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                onClick={onOpenApply}
                whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                whileTap={tap}
                transition={spring}
                className="btn-sheen group inline-flex h-12 items-center justify-center gap-2.5 rounded-full bg-[#c9ad76] px-6 text-sm font-extrabold text-[#07231a] shadow-[0_18px_40px_-16px_rgba(201,173,118,0.85)] ring-1 ring-[#e3cd97]/70 transition-colors hover:bg-[#ddc38c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3cd97] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c2f22] sm:px-7 sm:text-base"
              >
                {applyLabel}
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1 sm:h-5 sm:w-5"
                  aria-hidden="true"
                />
              </motion.button>

              <motion.a
                href="#programmes"
                whileHover={hoverLift}
                whileTap={tap}
                transition={spring}
                className="group inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/25 bg-white/[0.06] px-5 text-sm font-bold text-white backdrop-blur transition-colors hover:border-white/45 hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c2f22] sm:px-6 sm:text-base"
              >
                Explore programmes
                <ArrowUpRight
                  className="h-4 w-4 text-[#e3cd97] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </motion.a>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] font-semibold">
              <a
                href="/donate"
                className="group inline-flex items-center gap-2 text-emerald-50/65 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                <HeartHandshake className="h-4 w-4 text-[#e3cd97]" aria-hidden="true" />
                {donateLabel}
              </a>
              <a
                href="/verify"
                className="group inline-flex items-center gap-2 text-emerald-50/65 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                <ShieldCheck className="h-4 w-4 text-[#e3cd97]" aria-hidden="true" />
                {verifyLabel}
              </a>
              <button
                type="button"
                onClick={onEnterPortal}
                className="group inline-flex items-center gap-2 text-emerald-50/65 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                {portalLabel}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Segmented slide tabs: each carries its own progress. */}
            <div className="mt-10 flex flex-wrap items-end justify-between gap-5">
              <div className="flex items-start gap-4" role="group" aria-label="Choose a hero slide">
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
                          active ? "text-[#e3cd97]" : "text-white/35 group-hover:text-white/70",
                        )}
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={cn(
                          "block h-[2px] w-10 overflow-hidden rounded-full transition-colors",
                          active ? "bg-white/20" : "bg-white/10 group-hover:bg-white/20",
                        )}
                        aria-hidden="true"
                      >
                        <span
                          className="block h-full rounded-full bg-[#e3cd97]"
                          style={{ width: active ? `${progress}%` : "0%" }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <motion.button
                  type="button"
                  onClick={prev}
                  aria-label="Previous highlight"
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
                  whileTap={tap}
                  transition={spring}
                  className="grid h-9 w-9 place-items-center rounded-full border border-white/20 text-white transition-colors hover:border-white/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3cd97]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={next}
                  aria-label="Next highlight"
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
                  whileTap={tap}
                  transition={spring}
                  className="grid h-9 w-9 place-items-center rounded-full border border-white/20 text-white transition-colors hover:border-white/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3cd97]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? "Resume slideshow" : "Pause slideshow"}
                  aria-pressed={paused}
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
                  whileTap={tap}
                  transition={spring}
                  className="grid h-9 w-9 place-items-center rounded-full border border-white/20 text-white transition-colors hover:border-white/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3cd97]"
                >
                  {paused ? (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Pause className="h-4 w-4" aria-hidden="true" />
                  )}
                </motion.button>
              </div>
            </div>
          </div>

          {/* Layered photo panel */}
          <div className="relative mx-auto w-full max-w-[520px] lg:mx-0 lg:ml-auto">
            {/* Next slide peeking behind, for depth. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-7 top-9 hidden h-full w-full -rotate-[4deg] overflow-hidden rounded-[2rem] border border-[#c9ad76]/25 opacity-35 lg:block"
            >
              <img src={nextSlide.image} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-[#071d15]/55" />
            </div>

            <div className="relative aspect-[4/3.7] overflow-hidden rounded-[1.9rem] bg-emerald-900 shadow-[0_44px_100px_-32px_rgba(0,0,0,0.8)] ring-1 ring-white/15 sm:aspect-[4/4.2] lg:aspect-[4/5]">
              {safeSlides.map((s, i) => {
                const active = i === idx;
                return (
                  <img
                    key={`${s.image}-${i}`}
                    src={s.image}
                    alt={active ? `${s.title} ${s.highlight}`.replace(/\s+/g, " ").trim() : ""}
                    aria-hidden={active ? undefined : true}
                    draggable={false}
                    loading={i === 0 ? "eager" : "lazy"}
                    decoding="async"
                    className={cn(
                      "absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-[1100ms] ease-out",
                      active ? "opacity-100" : "opacity-0",
                      active && !prefersReducedMotion ? "aoh-hero-kenburns" : "",
                    )}
                  />
                );
              })}
              <div className="absolute inset-0 bg-gradient-to-t from-[#071d15]/80 via-[#071d15]/5 to-transparent" />

              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/25 px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-white/90 backdrop-blur sm:left-5 sm:top-5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#e3cd97]" aria-hidden="true" />
                Africa of Hope
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`count-${idx}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  className="absolute right-4 top-4 text-right sm:right-5 sm:top-5"
                >
                  <p className="text-2xl font-extrabold leading-none tabular-nums text-white drop-shadow sm:text-3xl">
                    {String(idx + 1).padStart(2, "0")}
                  </p>
                  <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-white/60">
                    of {String(safeSlides.length).padStart(2, "0")}
                  </p>
                </motion.div>
              </AnimatePresence>

              <div className="absolute inset-x-4 bottom-4 sm:inset-x-5 sm:bottom-5">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`caption-${idx}`}
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0.15 : 0.35, ease: "easeOut" }}
                    className="flex items-center gap-3 rounded-2xl bg-[#f8f7f1] p-3 text-[#0c2f22] shadow-xl"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#0c2f22] text-[#e3cd97]">
                      <GraduationCap className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-extrabold leading-tight">Apply in minutes</p>
                      <p className="truncate text-[11px] font-medium text-[#626e65]">
                        No payment to start · 31 programmes
                      </p>
                    </div>
                    <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-[#194c3c]" aria-hidden="true" />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-9 top-1/2 hidden -translate-y-1/2 rotate-90 whitespace-nowrap text-[8px] font-semibold uppercase tracking-[0.42em] text-white/25 xl:block"
            >
              Africa of Hope · Professional Studies
            </span>
          </div>
        </div>

        {/* Trust rail */}
        <dl className="mt-14 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-white/10 pt-7 sm:grid-cols-4">
          {facts.map(({ icon: Icon, value, label }) => (
            <div key={label} className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#c9ad76]/30 bg-[#c9ad76]/10 text-[#e3cd97]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-col-reverse">
                <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100/55">
                  {label}
                </dt>
                <dd className="text-base font-extrabold leading-none text-white sm:text-lg">{value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

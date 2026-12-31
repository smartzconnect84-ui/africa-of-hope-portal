import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { programImage } from "@/aoh/lib/programImages";
import { durationLabel } from "@/aoh/lib/programDelivery";
import type { Program } from "@/aoh/types";
import WhatsAppShareButton from "../public/WhatsAppShareButton";
import { ScrollReveal } from "../public/motion";

const INTERVAL_MS = 3500;

/** Cards visible at once for the current viewport width. */
function useVisibleCount() {
  const get = () => (typeof window === "undefined" ? 3 : window.innerWidth >= 1024 ? 3 : window.innerWidth >= 768 ? 2 : 1);
  const [count, setCount] = useState(get);
  useEffect(() => {
    const onResize = () => setCount(get());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return count;
}

/**
 * Homepage programme showcase: every programme in one row that advances one
 * card right-to-left every few seconds, looping endlessly. Pauses on hover,
 * focus or reduced-motion; arrows allow manual browsing.
 */
export default function ProgrammesCarousel({ programs, onApply }: { programs: Program[]; onApply: (programId?: string) => void }) {
  const reduceMotion = useReducedMotion();
  const visible = useVisibleCount();
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);

  const total = programs.length;
  const looping = total > visible;
  // Append the first `visible` cards so the strip can slide past the end and
  // snap back to the start without a visible jump.
  const slides = looping ? [...programs, ...programs.slice(0, visible)] : programs;

  useEffect(() => {
    if (!looping || paused || reduceMotion) return;
    const t = window.setInterval(() => {
      setAnimate(true);
      setIndex((i) => i + 1);
    }, INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [looping, paused, reduceMotion]);

  useEffect(() => {
    if (index >= total && total > 0) setIndex((i) => i % total);
  }, [total, index]);

  const step = (dir: 1 | -1) => {
    if (dir === -1 && index === 0) {
      // Jump to the duplicated tail instantly, then slide back one card.
      setAnimate(false);
      setIndex(total);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setAnimate(true);
          setIndex(total - 1);
        }),
      );
      return;
    }
    setAnimate(true);
    setIndex((i) => i + dir);
  };

  const onSlideDone = () => {
    if (index >= total) {
      setAnimate(false);
      setIndex(0);
    }
  };

  if (total === 0) return null;

  return (
    <section id="programs" className="scroll-mt-20 border-y border-emerald-900/10 bg-[#f2ebd6] py-8 sm:py-10 lg:py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <ScrollReveal className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-600">Programmes</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-emerald-950 sm:text-3xl">
              {total} certificate programmes
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {looping && (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label="Previous programme"
                  className="grid h-11 w-11 place-items-center rounded-full border border-emerald-900/15 text-emerald-800 transition hover:bg-emerald-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label="Next programme"
                  className="grid h-11 w-11 place-items-center rounded-full border border-emerald-900/15 text-emerald-800 transition hover:bg-emerald-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
            <a
              href="/programmes"
              className="ml-2 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 hover:text-amber-800"
            >
              View all <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </ScrollReveal>

        <div
          className="mt-8 overflow-hidden"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          aria-roledescription="carousel"
        >
          <motion.div
            className="-mx-2.5 flex"
            animate={{ x: `-${(index * 100) / visible}%` }}
            transition={animate ? { duration: 0.6, ease: [0.4, 0, 0.2, 1] } : { duration: 0 }}
            onAnimationComplete={onSlideDone}
          >
            {slides.map((program, i) => (
              <div
                key={`${program.id}-${i}`}
                className="shrink-0 px-2.5"
                style={{ width: `${100 / visible}%` }}
                aria-hidden={i >= total || undefined}
              >
                <article className="aoh-card aoh-glass group flex h-full flex-col overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-[0_22px_50px_-34px_rgba(18,22,19,0.5)] transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
                  <div className="aoh-zoom relative aspect-[16/10] overflow-hidden bg-emerald-50/70">
                    <img
                      src={programImage(program)}
                      alt=""
                      className={program.imageUrl ? "aoh-card-photo" : "aoh-logo h-full w-full bg-[#fdf9ec] object-contain p-7"}
                      loading="lazy"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-emerald-950/25 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">
                      {program.category || "Certificate programme"}
                    </p>
                    <h3 className="mt-2 line-clamp-2 text-lg font-bold leading-tight tracking-tight text-emerald-950">{program.title}</h3>
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                      <Clock3 className="h-3.5 w-3.5 text-emerald-700" />
                      {program.durationWeeks ? durationLabel(program) : "Flexible"} · Certificate
                    </p>
                    <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">
                      {program.description || "Practical training with a verifiable certificate."}
                    </p>
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-emerald-900/10 pt-4">
                      <WhatsAppShareButton
                        program={program}
                        variant="ghost"
                        label="Share"
                        className="h-9 w-auto px-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => onApply(program.id)}
                        tabIndex={i >= total ? -1 : undefined}
                        className="btn-sheen inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-800"
                      >
                        Apply <ChevronRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  </div>
                </article>
              </div>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { Program } from "@/aoh/types";
import ProgramCard from "../public/ProgramCard";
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
                <ProgramCard
                  program={program}
                  onApply={onApply}
                  compact
                  className="h-full"
                />
              </div>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

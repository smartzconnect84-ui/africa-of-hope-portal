import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useApp } from "@/aoh/context/AppContext";
import { applyCalendarCopyDeep, calendarCopy } from "@/aoh/lib/academicCalendar";
import PromotionCreative from "./PromotionCreative";
import {
  listPublicPromotions,
  markPromotionDismissed,
  markPromotionShown,
  promotionMatches,
  promotionShouldShow,
  trackPromotionEvent,
  type Promotion,
  type PromotionContext,
} from "@/aoh/lib/promotions";

interface Props extends PromotionContext {
  /** Pause new promotions while a menu or other blocking surface is open. */
  paused?: boolean;
}

/**
 * Runtime for published promotions. Fetches live campaigns from the database,
 * matches location targets, applies frequency rules and storage, then shows
 * one campaign at a time with entrance/exit motion and event tracking.
 */
export default function PromotionSpotlight({ paused = false, ...ctx }: Props) {
  const reduceMotion = useReducedMotion();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [current, setCurrent] = useState<Promotion | null>(null);
  const handledRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  const { surface, role, path, pageKey, view } = ctx;
  const { state } = useApp();
  const liveCalendarCopy = useMemo(() => calendarCopy(state.academicCalendar), [state.academicCalendar]);

  const load = useCallback(async () => {
    try {
      setPromotions(await listPublicPromotions());
      setNow(Date.now());
    } catch {
      /* public site and portal stay usable when promotions cannot load */
    }
  }, []);

  useEffect(() => {
    void load();
    const poll = window.setInterval(() => void load(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [load]);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(tick);
  }, []);

  // Close an open promotion when its end time passes.
  useEffect(() => {
    if (current?.endsAt && new Date(current.endsAt).getTime() <= now) {
      markPromotionDismissed(current);
      setCurrent(null);
    }
  }, [current, now]);

  const candidates = useMemo(() => {
    return promotions
      .filter((p) => promotionMatches(p, { surface, role, path, pageKey, view }))
      .filter((p) => promotionShouldShow(p, now))
      .sort((a, b) => b.priority - a.priority || (a.startsAt || "").localeCompare(b.startsAt || ""));
  }, [promotions, surface, role, path, pageKey, view, now]);

  // Show the next eligible campaign after its trigger delay.
  useEffect(() => {
    if (paused || current) return;
    const next = candidates.find((p) => !handledRef.current.has(p.id));
    if (!next) return;
    const run = () => {
      // Never interrupt an open form dialog or other modal.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        timerRef.current = window.setTimeout(run, 4000);
        return;
      }
      if (!promotionShouldShow(next, Date.now())) return;
      handledRef.current.add(next.id);
      markPromotionShown(next);
      setCurrent(next);
      void trackPromotionEvent(next.id, "impression", path || view || "/");
    };
    const delayMs = next.triggerType === "delay" ? Math.max(0, next.delaySeconds) * 1000 : 0;
    timerRef.current = window.setTimeout(run, delayMs);
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [paused, current, candidates, path, view]);

  const dismiss = useCallback((promotion: Promotion, track = true) => {
    markPromotionDismissed(promotion);
    if (track) void trackPromotionEvent(promotion.id, "dismiss", path || view || "/");
    setCurrent(null);
  }, [path, view]);

  // Auto-dismiss after the configured number of seconds.
  useEffect(() => {
    if (!current || current.autoDismissSeconds <= 0) return;
    const timer = window.setTimeout(() => dismiss(current), current.autoDismissSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [current, dismiss]);

  // Keyboard dismissal.
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss(current);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [current, dismiss]);

  const onCtaClick = (which: "primary" | "secondary", url: string) => {
    if (!current || which !== "primary") return;
    void trackPromotionEvent(current.id, "click", path || url || "/");
    markPromotionDismissed(current);
    setCurrent(null);
  };

  const motionProps = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, scale: current?.displayStyle === "side_banner" ? 0.94 : 0.96, y: current?.displayStyle === "bottom_notification" ? 24 : 10 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.97, y: 8 },
        transition: { duration: 0.28, ease: "easeOut" as const },
      };

  if (!current) return null;
  const promo = applyCalendarCopyDeep(current, liveCalendarCopy);
  const style = current.displayStyle;

  return (
    <AnimatePresence>
      {current ? (
        <motion.div
          key={current.id}
          {...motionProps}
          className={
            style === "modal" || style === "greeting_card"
              ? "fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-sm sm:p-5 print:hidden"
              : style === "fullscreen"
                ? "fixed inset-0 z-[95] overflow-y-auto bg-black/70 print:hidden"
                : style === "top_bar"
                  ? "fixed inset-x-0 top-0 z-[92] print:hidden"
                  : style === "side_banner"
                    ? "fixed right-4 top-24 z-[90] print:hidden"
                    : "fixed inset-x-0 bottom-4 z-[90] flex justify-center px-3 pointer-events-none print:hidden"
          }
          onClick={style === "modal" || style === "greeting_card" ? (e) => { if (e.target === e.currentTarget) dismiss(current); } : undefined}
        >
          <div className={style === "bottom_notification" ? "pointer-events-auto" : undefined}>
            <PromotionCreative promotion={promo} onDismiss={() => dismiss(current)} onCtaClick={onCtaClick} />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

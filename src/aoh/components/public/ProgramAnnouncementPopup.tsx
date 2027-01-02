import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Megaphone, X } from "lucide-react";
import type { Program } from "@/aoh/types";
import { programImage } from "@/aoh/lib/programImages";
import { useLocale } from "@/aoh/lib/locale";
import { useApp } from "@/aoh/context/AppContext";
import { DEFAULT_PROGRAM_POPUP } from "@/aoh/data/publicPresentation";
import { buildTermDates } from "@/aoh/lib/termDates";
import { applyCalendarCopyDeep, calendarCopy, formatCalendarDate } from "@/aoh/lib/academicCalendar";

/**
 * Session keys for the editable programme announcement popup.
 * Text, image, buttons, timing and promoted programmes come from the admin
 * Website CMS (Public design & About page → Program popup).
 */
export const POPUP_CONFIG = {
  countKey: "aoh-popup-count",
  dismissedAtKey: "aoh-popup-dismissed-at",
  indexKey: "aoh-popup-index",
} as const;

function readNum(key: string, fallback: number): number {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw == null) return fallback;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}

function writeNum(key: string, value: number) {
  try {
    sessionStorage.setItem(key, String(value));
  } catch {
    // Private mode etc. — popup simply shows less often.
  }
}

interface Props {
  programs: Program[];
  /** Pause triggering while e.g. the mobile menu is open. */
  paused?: boolean;
  /** Suppress and close the popup, e.g. on reading pages where it would cover content. */
  hidden?: boolean;
  onExplore: () => void;
  onApply: (programId?: string) => void;
}

/**
 * Polished, non-intrusive announcement popup promoting published programmes.
 * Everything is editable in the admin panel: on/off, badge, heading, body,
 * image, button labels, timing and which programmes rotate. It respects
 * session cooldowns so it never nags. The backdrop is pointer-transparent so
 * the page stays usable; only the card itself captures clicks.
 */
export default function ProgramAnnouncementPopup({ programs, paused, hidden, onExplore, onApply }: Props) {
  const { t } = useLocale();
  const { state } = useApp();
  const reduceMotion = useReducedMotion();
  const [program, setProgram] = useState<Program | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Element | null>(null);
  const timerRef = useRef<number | null>(null);

  const saved = applyCalendarCopyDeep({ ...DEFAULT_PROGRAM_POPUP, ...(state.websiteSettings.programPopup || {}) }, calendarCopy(state.academicCalendar));
  const enabled = saved.enabled !== false;
  const pickedKey = (saved.programIds || []).join(",");
  const list = useMemo(() => {
    if (!enabled) return [];
    const picked = new Set(pickedKey ? pickedKey.split(",").filter(Boolean) : []);
    const chosen = picked.size ? programs.filter((p) => picked.has(p.id)) : programs;
    return chosen.length ? chosen : programs;
  }, [enabled, pickedKey, programs]);
  const firstDelayMs = Math.max(0, Number(saved.firstDelaySeconds) || 0) * 1000;
  const repeatDelayMs = Math.max(0, Number(saved.repeatDelaySeconds) || 0) * 1000;
  const maxPerSession = Math.max(1, Math.floor(Number(saved.maxPerSession) || 1));
  const blocked = Boolean(hidden) || !enabled || list.length === 0;

  const clearTimer = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const dismiss = useCallback((record: boolean) => {
    if (record) {
      writeNum(POPUP_CONFIG.countKey, readNum(POPUP_CONFIG.countKey, 0) + 1);
      writeNum(POPUP_CONFIG.dismissedAtKey, Date.now());
    }
    setProgram(null);
    // Return focus to whatever opened context the visitor was in.
    if (returnFocusRef.current instanceof HTMLElement) returnFocusRef.current.focus();
  }, []);

  const maybeShow = useCallback(() => {
    if (list.length === 0) return;
    if (readNum(POPUP_CONFIG.countKey, 0) >= maxPerSession) return;
    const sinceDismiss = Date.now() - readNum(POPUP_CONFIG.dismissedAtKey, 0);
    // First display has no dismissal timestamp — allow it; later ones wait.
    if (readNum(POPUP_CONFIG.countKey, 0) > 0 && sinceDismiss < repeatDelayMs) {
      timerRef.current = window.setTimeout(maybeShow, repeatDelayMs - sinceDismiss);
      return;
    }
    // Never interrupt another modal/dialog or an important interaction.
    // The install prompt stays open until the app is installed, so it must not
    // block the popup for visitors who have not installed the app yet.
    if (document.querySelector('[role="dialog"]:not([data-install-gate]), [data-popup-block]')) {
      timerRef.current = window.setTimeout(maybeShow, Math.max(repeatDelayMs, 2000));
      return;
    }
    const next = readNum(POPUP_CONFIG.indexKey, 0) % list.length;
    writeNum(POPUP_CONFIG.indexKey, next + 1);
    returnFocusRef.current = document.activeElement;
    setProgram(list[next]);
  }, [list, maxPerSession, repeatDelayMs]);

  // Hide immediately when the visitor moves to a page where the popup is suppressed.
  useEffect(() => {
    if (!blocked) return;
    clearTimer();
    setProgram(null);
  }, [blocked]);

  // Schedule the first popup; each dismissal reschedules the next.
  useEffect(() => {
    if (paused || blocked) return;
    clearTimer();
    const shown = readNum(POPUP_CONFIG.countKey, 0);
    const delay =
      shown === 0
        ? firstDelayMs
        : Math.max(
            repeatDelayMs - (Date.now() - readNum(POPUP_CONFIG.dismissedAtKey, 0)),
            Math.min(repeatDelayMs, 2_000),
          );
    timerRef.current = window.setTimeout(maybeShow, delay);
    return clearTimer;
  }, [paused, blocked, list, program, maybeShow, firstDelayMs, repeatDelayMs]);

  // Escape closes; focus lands on the close button for keyboard users.
  useEffect(() => {
    if (!program) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        dismiss(true);
        // Restart the cooldown cycle for the next rotation.
        timerRef.current = window.setTimeout(maybeShow, repeatDelayMs);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [program, dismiss, maybeShow, repeatDelayMs]);

  const handleClose = () => {
    dismiss(true);
    timerRef.current = window.setTimeout(maybeShow, repeatDelayMs);
  };

  const opening = buildTermDates(state).find((entry) => entry.kind === "opening" || entry.kind === "intake");
  const badge = saved.badge?.trim() || (opening ? `${opening.label}: ${formatCalendarDate(opening.start)}` : "Admissions open — see the academic calendar")
  const category = program?.category || saved.categoryFallback?.trim() || t("Certificate programme");
  const title = saved.title?.trim() || program?.title || "";
  const description =
    saved.description?.trim() ||
    program?.description ||
    saved.descriptionFallback?.trim() ||
    t("Practical, mentor-supported training with a verifiable certificate.");
  const customImage = Boolean(saved.image?.trim());
  const image = saved.image?.trim() || (program ? programImage(program) : "");
  const hasPhoto = customImage || Boolean(program?.imageUrl);
  const exploreLabel = saved.exploreLabel?.trim() || t("Programs");
  const applyLabel = saved.applyLabel?.trim() || t("Apply Now");

  return (
    <AnimatePresence>
      {program && !blocked && (
        <div className="pointer-events-none fixed inset-0 z-[110] flex items-end justify-center p-3 sm:items-end sm:justify-end sm:p-6" aria-hidden={false}>
          {/* Restrained backdrop tint that never blocks the page. */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            className="absolute inset-0 bg-emerald-950/20"
          />
          <motion.div
            role="dialog"
            aria-modal="false"
            aria-labelledby="aoh-popup-title"
            initial={reduceMotion ? false : { opacity: 0, y: 32, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="aoh-glass pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-3xl shadow-2xl shadow-emerald-950/30"
          >
            <div className="aoh-card-media relative bg-emerald-50/70">
              <img
                src={image}
                alt=""
                className={hasPhoto ? "aoh-card-photo" : "aoh-logo h-full w-full bg-[#fdf9ec] object-contain p-3"}
                loading="lazy"
                decoding="async"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-emerald-950/55 via-transparent to-transparent" />
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-950">
                <Megaphone className="h-3 w-3" aria-hidden="true" /> {badge}
              </span>
              <button
                ref={closeRef}
                type="button"
                onClick={handleClose}
                aria-label={t("Close announcement")}
                className="absolute right-2.5 top-2.5 grid h-11 w-11 min-h-11 min-w-11 place-items-center rounded-full bg-emerald-950/55 text-white backdrop-blur-sm transition hover:bg-emerald-950/75"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
                {category}
              </p>
              <h2 id="aoh-popup-title" className="mt-1.5 text-lg font-bold tracking-tight text-emerald-950">
                {title}
              </h2>
              <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-slate-600">
                {description}
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    dismiss(false);
                    writeNum(POPUP_CONFIG.countKey, readNum(POPUP_CONFIG.countKey, 0) + 1);
                    writeNum(POPUP_CONFIG.dismissedAtKey, Date.now());
                    timerRef.current = window.setTimeout(maybeShow, repeatDelayMs);
                    onExplore();
                  }}
                  className="btn-sheen inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-[18px] font-semibold text-white transition hover:bg-emerald-800"
                >
                  {exploreLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismiss(false);
                    writeNum(POPUP_CONFIG.countKey, readNum(POPUP_CONFIG.countKey, 0) + 1);
                    writeNum(POPUP_CONFIG.dismissedAtKey, Date.now());
                    timerRef.current = window.setTimeout(maybeShow, repeatDelayMs);
                    onApply(program.id);
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-emerald-900/15 bg-white/70 px-4 text-sm font-semibold text-emerald-900 transition hover:bg-white"
                >
                  {applyLabel}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

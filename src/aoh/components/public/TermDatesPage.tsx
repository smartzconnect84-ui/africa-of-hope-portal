import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, CalendarDays, CalendarPlus, Clock3, Sparkles } from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { useApp } from "@/aoh/context/AppContext";
import { buildTermDates, COHORT_3_OPENING_DATE, downloadIcs, googleCalendarUrl } from "@/aoh/lib/termDates";
import { PageHeroImage } from "./PageImage";

function useCountdown(target: string): { days: number; hours: number; mins: number; secs: number } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const diff = Math.max(0, new Date(`${target}T08:00:00`).getTime() - now);
  return {
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff % 86400000) / 3600000),
    mins: Math.floor((diff % 3600000) / 60000),
    secs: Math.floor((diff % 60000) / 1000),
  };
}

/** Public 2027/2028 term-dates page with the Cohort-3 countdown and calendar links. */
export default function TermDatesPage({ onApply }: { onApply: () => void }) {
  const { state } = useApp();
  const entries = useMemo(() => buildTermDates(state), [state]);
  const opening = entries[0];
  const count = useCountdown(COHORT_3_OPENING_DATE);
  const openingDate = new Date(`${COHORT_3_OPENING_DATE}T12:00:00`);
  const openingLabel = openingDate.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const opened = Date.now() >= new Date(`${COHORT_3_OPENING_DATE}T08:00:00`).getTime();

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <section className="border-b border-emerald-900/10 bg-gradient-to-br from-emerald-900 to-emerald-950 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-6xl px-4">
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold ring-1 ring-white/15"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" /> {state.settings.academicYear || "2027/2028"} academic calendar
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="mt-4 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl"
          >
            Term dates &amp; Cohort-3 opening.
          </motion.h1>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.16 }}
            className="mt-8 max-w-xl rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-md"
            role="timer"
            aria-label={`Countdown to Cohort-3 opening on ${openingLabel}`}
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">
              {opened ? "Cohort-3 is now open" : "Official school opening · Cohort-3"}
            </p>
            <p className="mt-1 text-sm font-semibold text-emerald-50">{openingLabel}</p>
            <p className="mt-1 text-xs leading-5 text-emerald-100/85">
              All cohort-based learning and blended physical learning open on this date for every course as Cohort-3.
            </p>
            <div className="mt-4 grid grid-cols-4 gap-2 text-center" aria-hidden="true">
              {[
                [count.days, "Days"],
                [count.hours, "Hours"],
                [count.mins, "Mins"],
                [count.secs, "Secs"],
              ].map(([v, l]) => (
                <div key={l as string} className="rounded-xl bg-emerald-950/60 px-2 py-3">
                  <p className="text-2xl font-bold tabular-nums">{v}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200">{l}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" onClick={onApply} className="bg-amber-400 text-emerald-950 hover:bg-amber-300">Apply now</Button>
              <Button type="button" variant="outline" className="border-white/25 !bg-white/10 text-white hover:!bg-white/20" onClick={() => opening && downloadIcs(opening)}>
                <CalendarPlus data-icon="inline-start" /> Add to calendar (.ics)
              </Button>
              {opening && (
                <a href={googleCalendarUrl(opening)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-emerald-50 underline decoration-amber-300/60 underline-offset-4 hover:text-white">
                  Google Calendar
                </a>
              )}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.22 }}
            className="mt-4 flex max-w-xl items-start gap-2.5 rounded-xl border border-amber-300/30 bg-emerald-950/40 px-4 py-3 text-sm leading-6 text-emerald-50"
          >
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <p><span className="font-semibold text-amber-300">Self-paced learning is open now.</span> Apply and start immediately — no wait for the school opening.</p>
          </motion.div>
        </div>
      </section>
      <PageHeroImage src={state.websiteSettings.pageImages?.["term-dates"]} alt="Term dates" />

      <section className="mx-auto max-w-6xl px-4 py-5 sm:py-6">
        <div className="mb-6 grid gap-3 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:grid-cols-2">
          <div className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-900/10">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Cohort-based &amp; blended learning — opens {openingLabel}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              The school officially opens on <strong>{openingLabel}</strong> for all cohort-based learning and blended physical learning. This opening is <strong>Cohort-3 for all courses</strong>.
            </p>
          </div>
          <div className="rounded-xl bg-amber-50 p-4 ring-1 ring-amber-900/10">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-700">
              <BookOpen className="h-4 w-4" aria-hidden="true" /> Self-paced learning — open now
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Self-paced students can apply and start immediately. Choose any 2 days from Monday to Saturday and study 2 hours daily. Every training plan is still submitted for administrative approval.
            </p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((e) => (
            <article key={e.id} className="aoh-card aoh-glass flex h-full flex-col rounded-2xl border border-emerald-900/10 p-5 shadow-sm">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-emerald-700">
                <CalendarDays className="h-3.5 w-3.5" /> Intake
              </p>
              <h2 className="mt-2 text-base font-semibold text-emerald-950">{e.label}</h2>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-600">
                <Clock3 className="h-3.5 w-3.5 text-emerald-700" />
                {new Date(`${e.start}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
              </p>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{e.note}</p>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-emerald-900/10 pt-3">
                <Button type="button" size="sm" variant="outline" onClick={() => downloadIcs(e)}>Add to calendar</Button>
                <a href={googleCalendarUrl(e)} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium text-emerald-800 underline decoration-emerald-700/30 underline-offset-2 hover:text-emerald-900">
                  Google
                </a>
              </div>
            </article>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-slate-500">
          Official opening: {openingLabel} · Cohort-3 for all cohort-based learning and blended physical learning. Self-paced learning is open now and starts immediately.
        </p>
      </section>
    </div>
  );
}

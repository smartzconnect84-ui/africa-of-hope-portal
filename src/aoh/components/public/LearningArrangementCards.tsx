import { Building2, CheckCircle2, Clock3, Laptop, MapPin, MonitorSmartphone, BookOpen, ArrowRight } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { buildTermDates } from "@/aoh/lib/termDates";
import { formatCalendarDate } from "@/aoh/lib/academicCalendar";

/** Short, straight-to-the-point copy for the four public learning arrangement cards. */
const CARDS = [
  {
    mode: "online",
    heading: "Cohort-Based (Online)",
    subheading: "Structured intake. Learn online.",
    schedule: "2 hours · 2 days a week",
    detail: "Join an organised cohort from anywhere. Choose Monday & Wednesday, Tuesday & Thursday, or Friday & Saturday.",
    meta: "Morning, afternoon or evening sessions",
    Icon: MonitorSmartphone,
    accent: "from-emerald-600 to-emerald-800",
    chip: "bg-emerald-50 text-emerald-800 ring-emerald-700/15",
  },
  {
    mode: "blended",
    heading: "Cohort-Based (Blended)",
    subheading: "Online study plus hands-on practice.",
    schedule: "1 online day + Friday on-site",
    detail: "One 2-hour online class each week and compulsory practical training every Friday, 2:00–4:00 PM.",
    meta: "Monrovia and BoysTown sites",
    Icon: Laptop,
    accent: "from-amber-400 to-amber-600",
    chip: "bg-amber-50 text-amber-900 ring-amber-700/20",
  },
  {
    mode: "onsite",
    heading: "Physical On-Site Training",
    subheading: "Practical training every Saturday.",
    schedule: "Every Saturday · 10:00 AM – 4:00 PM",
    detail: "Six hours of guided, hands-on training each week at the Monrovia or BoysTown Training Site.",
    meta: "Monrovia and BoysTown sites",
    Icon: Building2,
    accent: "from-slate-800 to-emerald-900",
    chip: "bg-slate-100 text-slate-800 ring-slate-700/15",
  },
  {
    mode: "self_paced",
    heading: "Self-Paced Learning",
    subheading: "Learn on your own approved plan.",
    schedule: "Any 2 days · 2 hours daily",
    detail: "Study online with uploaded videos, audio, manuals, readings and weekly modules. No live classes are required.",
    meta: "Choose any 2 days from Monday to Saturday",
    Icon: BookOpen,
    accent: "from-emerald-900 via-slate-900 to-amber-500",
    chip: "bg-emerald-50 text-emerald-900 ring-emerald-700/15",
  },
] as const;

export default function LearningArrangementCards() {
  const { state } = useApp();
  const opening = buildTermDates(state).find((e) => e.kind === "opening" || e.kind === "intake");
  const cohortOpening = opening
    ? `Opens ${formatCalendarDate(opening.start)} · ${opening.label.replace(/^Official school opening — /, "")}`
    : "Next intake published in the academic calendar";

  return (
    <section aria-labelledby="learning-arrangements-heading" className="mt-10">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-700">Learning modes</p>
          <h2 id="learning-arrangements-heading" className="mt-1.5 text-2xl font-extrabold tracking-tight text-emerald-950 sm:text-3xl">
            Self-paced, cohort-based or on-site.
          </h2>
        </div>
        <p className="max-w-xl text-sm leading-6 text-slate-600">
          Choose how you study. Every training plan is approved by an administrator before enrolment.
        </p>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {CARDS.map((card, index) => {
          const Icon = card.Icon;
          const openingLine = card.mode === "self_paced" ? "Open now — starts after plan approval" : cohortOpening;
          return (
            <article
              key={card.mode}
              className="group relative flex min-w-0 flex-col overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-[0_18px_45px_-30px_rgba(18,22,19,0.45)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_55px_-28px_rgba(18,22,19,0.5)]"
            >
              <div className={`h-1.5 w-full bg-gradient-to-r ${card.accent}`} />
              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-sm ${card.accent}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold tabular-nums tracking-[0.18em] text-emerald-900/35">0{index + 1}</span>
                </div>

                <h3 className="mt-4 text-[1.35rem] font-extrabold leading-tight tracking-tight text-emerald-950">{card.heading}</h3>
                <p className="mt-1.5 text-sm font-bold leading-5 text-emerald-800">{card.subheading}</p>
                <p className="mt-1 text-xs font-bold leading-5 text-amber-700">{openingLine}</p>

                <span className={`mt-4 inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ring-1 ${card.chip}`}>
                  <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                  {card.schedule}
                </span>

                <p className="mt-4 text-sm leading-6 text-slate-600">{card.detail}</p>
                <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-slate-500">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  {card.meta}
                </p>

                <div className="mt-auto flex items-center gap-1.5 border-t border-emerald-900/10 pt-4 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Training plan approval required
                  <ArrowRight className="ml-auto h-4 w-4 opacity-40 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

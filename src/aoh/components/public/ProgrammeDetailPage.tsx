import { Link } from "react-router";
import { ArrowLeft, ArrowRight, Award, BadgeCheck, BookOpen, CheckCircle2, Clock3, Globe, MapPin, Phone, Wallet } from "lucide-react";
import { COURSE_CATALOGUE, courseEntryForSlug, programSlug } from "@/aoh/lib/programSlugs";
import type { Program } from "@/aoh/types";
import { DELIVERY_META, costSummary, durationLabel, isCrashedCourse, programModes, scheduleLabel } from "@/aoh/lib/programDelivery";
import { CRASH_COURSE_CERTIFICATE_PAYMENT_PATH } from "@/aoh/lib/certificatePayment";
import { useApp } from "@/aoh/context/AppContext";

/**
 * One crawlable page per certificate course. Live catalogue rows (including
 * Crashed Courses and their modules) drive the page when found; the stable
 * factual catalogue remains the fallback when a course is not live.
 */
export default function ProgrammeDetailPage({
  slug,
  programs,
  onApply,
}: {
  slug: string;
  programs: Program[];
  onApply: (programId?: string) => void;
}) {
  const { state } = useApp();
  const key = slug.trim().toLowerCase();
  const program = programs.find((p) => programSlug(p.title, p.id) === key) ?? null;
  const entry = program ? null : courseEntryForSlug(key);
  const crashProgram = program && isCrashedCourse(program) ? program : null;
  const live = program
    ? []
    : programs.filter(
        (p) =>
          p.title.toLowerCase().includes((entry?.title ?? slug).split(" ")[0].toLowerCase()) ||
          p.category.toLowerCase().includes((entry?.track ?? "").toLowerCase()),
      );
  const title = program
    ? program.title
    : entry
      ? `${entry.title} certificate`
      : `${slug.replace(/-/g, " ")} certificate`;
  const track = program?.category || entry?.track || "Certificate programme";
  const blurb =
    program
      ? program.description || "Programme details will be available soon."
      : entry?.blurb ??
        "A practical AFRICA OF HOPE certificate programme with mentor guidance and a verifiable certificate on completion.";

  const modes = program ? programModes(program) : [];
  const modesLine = modes.map((m) => `${DELIVERY_META[m].label}: ${scheduleLabel(m)}`).join(" · ");
  const modesText = program
    ? crashProgram
      ? program.studyPlan || "Fully online short course."
      : [modesLine, program.studyPlan].filter(Boolean).join(" · ")
    : "Fully online: 1 hour a day, 3 days a week. Fully on-site: 2 hours daily, 2 days a week. Partially online blends both with one campus practical day.";
  const cost = program ? costSummary(program, state.settings) : null;
  const feesText = cost
    ? cost.registration === "Contact admissions"
      ? "Free training. Tuition is sponsored; the certificate fee is paid separately on completion."
      : `Registration package: ${cost.registration}. ${cost.payment}`
    : "Tuition is sponsored — a one-time registration package only: US$5 (two-week), US$10 (one-month), US$30 (three-month), US$45 (six-month). Reserve a seat with half.";

  const applySteps = program
    ? crashProgram
      ? [
          "Click Apply for this crashed course and create an account or sign in.",
          "Complete the registration form — this course is already selected.",
          `Attend the ${durationLabel(program)} training: ${program.studyPlan || "follow the daily class schedule"}.`,
          "Pay the certificate fee on the certificate payment page when you finish.",
        ]
      : [
          "Click Apply for this programme and create an account or sign in.",
          "Complete the online form and choose your study mode.",
          "Pay the registration package (or half to reserve a seat) and receive your study plan.",
          "Finish within the course duration to receive your verifiable certificate.",
        ]
    : [
        "Open the Admissions page and complete the online form in minutes.",
        "Strictly online students can enrol anytime — pick your 3 training days each week.",
        "Pay the registration package (or half to reserve a seat) and receive your study plan.",
        "Finish within the course duration to receive your verifiable certificate.",
      ];

  const moreLive = program ? programs.filter((p) => p.id !== program.id).slice(0, 6) : [];

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <section className="border-b border-black bg-black py-14 text-white sm:py-16">
        <div className="mx-auto max-w-4xl px-4">
          <Link
            to="/programmes"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All programmes
          </Link>
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-black">
            <Award className="h-3.5 w-3.5" aria-hidden="true" /> {track}
          </p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/85 sm:text-base">{blurb}</p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-10 sm:py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
              <Clock3 className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Duration
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {program
                ? `${durationLabel(program)}. ${crashProgram ? "Short course; attend all daily sessions." : "Strictly online students finish within the course duration once enrolled."}`
                : "Two-week, one-month, three-month or six-month tracks. Strictly online students finish within the course duration once enrolled."}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
              <Globe className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Study modes
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{modesText}</p>
          </div>
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
              <Wallet className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Fees
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{feesText}</p>
            {program?.certification && (
              <p className="mt-2 text-xs font-medium text-emerald-800">{program.certification}</p>
            )}
            {crashProgram && (
              <Link
                to={CRASH_COURSE_CERTIFICATE_PAYMENT_PATH}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 underline decoration-emerald-700/30 underline-offset-2 transition hover:text-emerald-900"
              >
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Pay certificate fee
              </Link>
            )}
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-emerald-950">Entry requirements</h2>
          {program ? (
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">
              {program.entryRequirements || "Open to high-school leavers and working adults in Liberia."}
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
              <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /> Open to high-school leavers and working adults in Liberia.</li>
              <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /> Basic literacy and commitment to attend all scheduled sessions.</li>
              <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /> A smartphone or laptop with a data bundle for online lessons, or transport for campus days.</li>
            </ul>
          )}
        </div>

        {program && program.modules.length > 0 && (
          <div className="mt-6 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-950">
              <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              {crashProgram ? "Daily modules" : "Course modules"}
            </h2>
            <ol className="mt-4 space-y-3">
              {program.modules.map((m, index) => (
                <li key={m.id} className="flex gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3 sm:p-4">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-800 text-xs font-bold text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-emerald-950">{m.title}</p>
                    {m.summary && <p className="mt-1 text-sm leading-6 text-slate-600">{m.summary}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        {!program && live.length > 0 && (
          <div className="mt-6 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-emerald-950">Available intakes</h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
              {live.slice(0, 6).map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span className="font-medium text-emerald-950">{p.title}</span>
                  <span aria-hidden="true">·</span>
                  <span>{programModes(p).map((m) => DELIVERY_META[m].label).join(", ")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 rounded-2xl bg-emerald-950 p-5 text-white sm:p-6">
          <h2 className="text-lg font-bold">How to apply</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-white/90">
            {applySteps.map((step, index) => (
              <li key={index}>
                {index === 0 && !program ? (
                  <>
                    Open the <Link to="/admissions" className="font-semibold text-amber-300 hover:text-amber-200">Admissions page</Link> and complete the online form in minutes.
                  </>
                ) : (
                  step
                )}
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onApply(program?.id)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-400 px-5 text-sm font-semibold text-emerald-950 transition hover:bg-amber-300"
            >
              {crashProgram ? "Apply for this crashed course" : program ? "Apply for this programme" : "Apply for this course"}{" "}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <a
              href="tel:+231776679963"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 px-5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              <Phone className="h-4 w-4" aria-hidden="true" /> +231 776 679 963
            </a>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-950">
            <MapPin className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Where you will study
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            On-site and blended practicals take place at Boystown Junction, Lower Margibi, Liberia.
            Online lessons run live with recordings, wherever you are.
          </p>
        </div>

        <nav aria-label="More certificate courses" className="mt-8">
          <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-900/70">More certificate courses</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {program
              ? moreLive.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/programmes/${programSlug(p.title, p.id)}`}
                      className="block rounded-xl border border-emerald-900/10 bg-white px-4 py-3 text-sm font-semibold text-emerald-900 transition hover:border-emerald-700/30 hover:bg-emerald-50"
                    >
                      {p.title} <span className="font-normal text-slate-500">· {p.category}</span>
                    </Link>
                  </li>
                ))
              : COURSE_CATALOGUE.filter((c) => c.slug !== slug).map((c) => (
                  <li key={c.slug}>
                    <Link
                      to={`/programmes/${c.slug}`}
                      className="block rounded-xl border border-emerald-900/10 bg-white px-4 py-3 text-sm font-semibold text-emerald-900 transition hover:border-emerald-700/30 hover:bg-emerald-50"
                    >
                      {c.title} <span className="font-normal text-slate-500">· {c.track}</span>
                    </Link>
                  </li>
                ))}
          </ul>
        </nav>
      </section>
    </div>
  );
}

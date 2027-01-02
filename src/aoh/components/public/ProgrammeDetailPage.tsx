import { Link } from "react-router";
import {
  ArrowLeft, ArrowRight, Award, BookOpen, CalendarDays, CheckCircle2, ClipboardCheck, Clock3,
  Globe, GraduationCap, MapPin, Phone, Wallet,
} from "lucide-react";
import { COURSE_CATALOGUE, courseEntryForSlug, programSlug } from "@/aoh/lib/programSlugs";
import type { DeliveryMode, Program } from "@/aoh/types";
import {
  DELIVERY_META, SELF_PACED_META, costSummary, durationLabel, isIntensiveShortCourse, isProgramClosed,
  programModes, programmeCategoryOf,
} from "@/aoh/lib/programDelivery";
import { useApp } from "@/aoh/context/AppContext";
import ProgramCard from "./ProgramCard";
import ProgramCover from "../ProgramCover";
import { formatCalendarDate } from "@/aoh/lib/academicCalendar";

const MODE_ICON: Record<DeliveryMode, typeof Globe> = { online: Globe, blended: Globe, onsite: MapPin };

function textList(value: string | undefined, fallback: string[]): string[] {
  const lines = (value ?? "")
    .split(/\n|•/)
    .map((line) => line.replace(/^[-*\d.\s]+/, "").trim())
    .filter(Boolean);
  return lines.length ? lines : fallback;
}

function durationPhrase(program: Program): string {
  const modeDetails = programModes(program).map((m) => `${DELIVERY_META[m].label}: ${DELIVERY_META[m].schedule}`);
  if (program.selfPacedEnabled) modeDetails.push(`${SELF_PACED_META.label}: ${SELF_PACED_META.schedule}`);
  return modeDetails.join(" · ");
}

/**
 * One professional template for every programme. All live details come from
 * the central programme record; the catalogue entry is only a fallback when
 * a live programme cannot be found.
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
  const title = program ? program.title : entry ? entry.title : slug.replace(/-/g, " ");
  const category = program ? programmeCategoryOf(program) : "Certificate programme";
  const intensive = program ? isIntensiveShortCourse(program) : false;
  const closed = isProgramClosed(program);
  const modes = program ? programModes(program) : [];
  const cost = program ? costSummary(program, state.settings) : null;
  const award = program?.certification || program?.awardType || (program ? "Certificate of Completion" : null);
  const cohorts = program
    ? state.cohorts.filter((c) => c.programId === program.id).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 4)
    : [];
  const hours = program?.totalLearningHours;
  const objectiveItems = program
    ? textList(program.objectives, [
        `Build practical, job-ready skills in ${program.title}.`,
        "Apply the knowledge through guided practice and assessed tasks.",
        "Prepare for professional and community opportunities.",
      ])
    : [];
  const outcomeItems = program
    ? textList(program.learningOutcomes, [
        `Explain the core concepts of ${program.title}.`,
        "Complete practical tasks to the required standard.",
        "Apply the skills in a professional setting.",
      ])
    : [];
  const overview = program?.description || entry?.blurb || "Programme details will be available soon.";
  const entryRequirements = program?.entryRequirements || "Open to high-school leavers and working adults in Liberia. A smartphone or laptop and a data bundle are needed for online lessons.";
  const assessment = program?.assessmentRequirements || "Complete all weekly modules, assignments, self-assessments and the final assessment. Attendance is required where applicable.";
  const whyItems = program
    ? [
        intensive ? "Short, focused training you can finish in 3–7 days." : "A structured programme with a clear duration and weekly modules.",
        "Tuition is sponsored; you pay only the published registration package.",
        `Approved award: ${award}.`,
        program.selfPacedEnabled
          ? "Flexible self-paced study with uploaded lessons and an approved individual plan, or join a cohort when available."
          : "Cohort-based learning with an instructor, schedule and progress monitoring.",
      ]
    : ["Practical certificate programme with mentor guidance and verifiable award on completion."];
  const deadlineText = program?.expiresAt
    ? `Applications close ${formatCalendarDate(program.expiresAt.slice(0, 10))}.`
    : "Applications are open while the programme is published. Cohort registration deadlines are shown with each intake.";
  const faqs = program
    ? [
        { q: "How long is this programme?", a: `${title} runs for ${durationLabel(program)}${hours ? ` with about ${hours} guided learning hours` : ""}.` },
        { q: "How will I learn?", a: durationPhrase(program) || "The available learning modes are shown on this page." },
        { q: "How much do I pay?", a: `Tuition is sponsored. The registration package is ${cost?.registration ?? "shown at admission"}. ${cost?.payment ?? ""}` },
        { q: "What award will I receive?", a: `${award}. The award is issued after approved enrolment, completion of required modules and assessments, attendance where applicable, and administrative clearance.` },
        { q: "Do self-paced students need a cohort?", a: program.selfPacedEnabled ? "No. Self-paced students follow an approved individual learning plan and are not assigned to a fixed semester cohort." : "Self-paced learning is not enabled for this programme. Applicants choose an available cohort." },
        { q: "When is the application deadline?", a: deadlineText },
      ]
    : [];

  const applyButton = (
    <button
      type="button"
      onClick={() => program && !closed && onApply(program.id)}
      disabled={!program || closed}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-400 px-5 text-sm font-semibold text-emerald-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-400 disabled:text-slate-700"
    >
      {closed ? "Applications closed" : "Apply Now"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </button>
  );

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <section className="border-b border-black bg-black py-12 text-white sm:py-16">
        <div className="mx-auto grid max-w-5xl gap-8 px-4 md:grid-cols-[1.2fr_0.8fr] md:items-center">
          <div>
            <Link to="/programmes" className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All programmes
            </Link>
            <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-black">
              <Award className="h-3.5 w-3.5" aria-hidden="true" /> {category}
            </p>
            <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">{title}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/85 sm:text-base">{overview}</p>
            <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-white">{durationLabel(program ?? { durationWeeks: 0 })}</span>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-white">{award ?? "Award confirmed at admission"}</span>
              {cost && <span className="rounded-full bg-white/10 px-3 py-1.5 text-amber-200">Registration {cost.registration}</span>}
            </div>
          </div>
          {program && (
            <div className="overflow-hidden rounded-2xl border border-white/10 shadow-2xl">
              <ProgramCover program={program} className="aspect-[16/10]" />
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950"><Clock3 className="h-4 w-4 text-emerald-700" /> Duration</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{durationLabel(program ?? { durationWeeks: 0 })}</p>
            {hours ? <p className="mt-1 text-xs text-slate-500">Total guided learning hours: {hours}</p> : null}
          </div>
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950"><Wallet className="h-4 w-4 text-emerald-700" /> Registration</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{cost ? cost.registration : "Contact admissions"}</p>
            <p className="mt-1 text-xs text-slate-500">{cost?.tuition ?? "Tuition is sponsored."}</p>
          </div>
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950"><GraduationCap className="h-4 w-4 text-emerald-700" /> Award</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{award ?? "Confirmed at admission"}</p>
          </div>
        </div>

        {program && (
          <>
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Overview</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-600">{overview}</p>
            </section>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Why study this programme?</h2>
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {whyItems.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm leading-6 text-slate-600">
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" /> {item}
                  </li>
                ))}
              </ul>
            </section>

            <div className="grid gap-6 md:grid-cols-2">
              <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
                <h2 className="text-lg font-bold text-emerald-950">Learning objectives</h2>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
                  {objectiveItems.map((item) => (
                    <li key={item} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700" /> {item}</li>
                  ))}
                </ul>
              </section>
              <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
                <h2 className="text-lg font-bold text-emerald-950">What students will learn</h2>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
                  {outcomeItems.map((item) => (
                    <li key={item} className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" /> {item}</li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-950">
                <BookOpen className="h-4 w-4 text-emerald-700" /> Curriculum and weekly modules
              </h2>
              {program.modules.length > 0 ? (
                <ol className="mt-4 space-y-3">
                  {program.modules.map((m, index) => (
                    <li key={m.id} className="flex gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3 sm:p-4">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-800 text-xs font-bold text-white">{index + 1}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-emerald-950">{m.title} <span className="ml-1 text-[11px] font-medium text-emerald-700">{m.weeks} {m.weeks === 1 ? "week" : "weeks"}</span></p>
                        {m.summary && <p className="mt-1 text-sm leading-6 text-slate-600">{m.summary}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-3 text-sm leading-6 text-slate-600">The curriculum modules for this programme are published by the academic office before the intake starts.</p>
              )}
              <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                <strong className="text-slate-800">Assessment:</strong> {assessment}
              </p>
            </section>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Duration and study schedule</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Duration: <strong>{durationLabel(program)}</strong>{hours ? ` · about ${hours} guided learning hours` : ""}. {intensive ? "Intensive short courses run for 3–7 days; attend all scheduled sessions." : "Complete the programme within the published duration."}
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {modes.map((m) => {
                  const Icon = MODE_ICON[m];
                  return (
                    <div key={m} className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4">
                      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950"><Icon className="h-4 w-4 text-emerald-700" /> {DELIVERY_META[m].label}</p>
                      <p className="mt-1 text-xs font-semibold text-emerald-800">{DELIVERY_META[m].schedule}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">{DELIVERY_META[m].description}</p>
                    </div>
                  );
                })}
                {program.selfPacedEnabled && (
                  <div className="rounded-xl border border-amber-900/10 bg-amber-50/60 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950"><BookOpen className="h-4 w-4 text-amber-700" /> {SELF_PACED_META.label}</p>
                    <p className="mt-1 text-xs font-semibold text-amber-800">{SELF_PACED_META.schedule}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{SELF_PACED_META.description}</p>
                  </div>
                )}
              </div>
              <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                <strong className="text-slate-800">Study locations:</strong>{" "}
                {modes.some((m) => m === "onsite" || m === "blended")
                  ? "On-site and blended practicals take place at Boystown Junction, Lower Margibi, Liberia."
                  : "This programme is fully online. No on-site attendance is required."}
                {program.selfPacedEnabled && !modes.some((m) => m === "onsite" || m === "blended") ? " Self-paced students learn from uploaded videos, audio, readings and weekly modules." : ""}
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Entry requirements</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{entryRequirements}</p>
            </section>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Registration fee and payment</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-900/10">
                  <dt className="text-xs font-bold uppercase tracking-wider text-emerald-700">Registration package</dt>
                  <dd className="mt-1 text-lg font-bold text-emerald-950">{cost?.registration ?? "Contact admissions"}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-900/10">
                  <dt className="text-xs font-bold uppercase tracking-wider text-slate-600">Tuition</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-800">{cost?.tuition ?? "Tuition is sponsored."}</dd>
                </div>
              </dl>
              <p className="mt-3 text-sm leading-6 text-slate-600">{cost?.payment}</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">Tuition sponsorship covers teaching and learning materials. It does not replace the registration package. Every payment is receipted in the student portal.</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">{deadlineText}</p>
            </section>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-950"><Award className="h-4 w-4 text-emerald-700" /> Certificate or diploma awarded</h2>
              <p className="mt-2 text-sm font-semibold text-emerald-800">{award}</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                The award is issued after approved enrolment, completion of required learning modules and assessments, attendance where applicable, and administrative clearance. Every award can be verified on the public certificate verification page.
              </p>
            </section>

            {cohorts.length > 0 && (
              <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-950"><CalendarDays className="h-4 w-4 text-emerald-700" /> Available cohorts and intakes</h2>
                <ul className="mt-3 space-y-2">
                  {cohorts.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm">
                      <span className="font-medium text-emerald-950">{c.name}</span>
                      <span className="text-xs text-slate-600">{formatCalendarDate(c.startDate)} – {formatCalendarDate(c.endDate)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">Self-paced students do not need to choose a cohort. Cohort students choose an available intake during application.</p>
              </section>
            )}

            <section className="rounded-2xl bg-emerald-950 p-5 text-white sm:p-6">
              <h2 className="flex items-center gap-2 text-lg font-bold"><ClipboardCheck className="h-4 w-4 text-amber-300" /> Admission instructions</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-white/90">
                <li>Choose this programme and select {program.selfPacedEnabled ? "Self-Paced Learning or an available cohort learning mode" : "an available cohort learning mode"}.</li>
                <li>{program.selfPacedEnabled ? "For cohort modes, choose an available cohort. For Self-Paced Learning, no cohort is needed." : "Choose an available intake/cohort and schedule."}</li>
                <li>Complete the online application form and submit any required documents.</li>
                <li>Pay the registration package (50% reserves a seat; the balance is due before classes begin).</li>
                <li>Admissions reviews your application; you can follow the status in your portal.</li>
                <li>After approval and payment verification you are enrolled and your learning plan is activated.</li>
              </ol>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {applyButton}
                <a href="/admissions" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 px-5 text-sm font-semibold text-white transition hover:bg-white/10">Admissions information</a>
                <a href="tel:+231776679963" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-amber-200 hover:text-amber-100"><Phone className="h-4 w-4" /> +231 776 679 963</a>
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Frequently asked questions</h2>
              <div className="mt-3 space-y-3">
                {faqs.map((faq) => (
                  <details key={faq.q} className="group rounded-xl border border-emerald-900/10 bg-slate-50/60 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-emerald-950">{faq.q}</summary>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{faq.a}</p>
                  </details>
                ))}
              </div>
              <div className="mt-5">{applyButton}</div>
            </section>
          </>
        )}

        {!program && (
          <>
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Overview</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{overview}</p>
              <p className="mt-2 text-xs text-slate-500">This course is shown from the published catalogue. Open the <Link to="/admissions" className="font-semibold text-emerald-700 underline">Admissions page</Link> for current application details.</p>
            </section>
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-emerald-950">Entry requirements</h2>
              <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
                <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" /> Open to high-school leavers and working adults in Liberia.</li>
                <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" /> Basic literacy and commitment to attend all scheduled sessions.</li>
                <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" /> A smartphone or laptop with a data bundle for online lessons, or transport for campus days.</li>
              </ul>
            </section>
            {entry && (
              <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
                <h2 className="text-lg font-bold text-emerald-950">Study options</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">Published learning modes for this course: {entry.modes.join(", ")}. Confirm current availability with admissions.</p>
              </section>
            )}
          </>
        )}

        {program && programs.filter((p) => p.id !== program.id).length > 0 && (
          <nav aria-label="More programmes" className="pt-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-900/70">More programmes</h2>
            <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {programs.filter((p) => p.id !== program.id).slice(0, 6).map((p) => (
                <ProgramCard key={p.id} program={p} onApply={onApply} compact />
              ))}
            </div>
          </nav>
        )}

        {!program && COURSE_CATALOGUE.length > 1 && (
          <nav aria-label="More certificate courses">
            <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-900/70">More courses</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {COURSE_CATALOGUE.filter((c) => c.slug !== slug).map((c) => (
                <li key={c.slug}>
                  <Link to={`/programmes/${c.slug}`} className="block rounded-xl border border-emerald-900/10 bg-white px-4 py-3 text-sm font-semibold text-emerald-900 transition hover:border-emerald-700/30 hover:bg-emerald-50">
                    {c.title} <span className="font-normal text-slate-500">· {c.track}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </section>
    </div>
  );
}

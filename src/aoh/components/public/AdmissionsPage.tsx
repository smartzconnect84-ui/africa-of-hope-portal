import { useMemo, useState } from "react";
import {
  ArrowRight, Award, BookOpen, CalendarCheck2, CalendarDays, CheckCircle2, ClipboardCheck, Clock3,
  Download, FileText, GraduationCap, ListChecks, MonitorSmartphone, Sparkles, Wallet,
} from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { useApp } from "@/aoh/context/AppContext";
import { brochureLinks } from "@/aoh/data/brochureContent";
import { StaticPageHero } from "./PageImage";
import { publicPageImage } from "@/aoh/lib/publicPages";
import LearningArrangementCards from "./LearningArrangementCards";
import {
  DELIVERY_META, SELF_PACED_META, costSummary, durationLabel, isProgramClosed, programModes,
  programmeCategoryOf,
} from "@/aoh/lib/programDelivery";
import { cohortArrangementLabel } from "@/aoh/lib/cohorts";
import { buildTermDates } from "@/aoh/lib/termDates";
import { formatCalendarDate } from "@/aoh/lib/academicCalendar";
import { APPLICATION_WORKFLOW_STEPS } from "@/aoh/lib/applicationStatus";

/** Admissions page: central programme details, workflow, learning modes and training-plan approval. */
export default function AdmissionsPage({ onApply }: { onApply: (programId?: string) => void; onLogin?: () => void }) {
  const { state } = useApp();
  const steps = state.websiteSettings.admissionSteps;
  const reqs = state.websiteSettings.admissionRequirements;
  const brochure = brochureLinks(state.websiteSettings.brochure);
  const calendar = useMemo(() => buildTermDates(state), [state]);
  const opening = calendar.find((e) => e.kind === "opening" || e.kind === "intake");
  const publishedPrograms = useMemo(() => state.programs.filter((p) => p.published !== false), [state.programs]);
  const [programId, setProgramId] = useState(publishedPrograms[0]?.id ?? "");
  const program = publishedPrograms.find((p) => p.id === programId) ?? publishedPrograms[0] ?? null;
  const cost = program ? costSummary(program, state.settings) : null;
  const modes = program ? programModes(program) : [];
  const closed = isProgramClosed(program);
  const today = new Date().toISOString().slice(0, 10);
  const cohorts = useMemo(
    () =>
      program
        ? state.cohorts
            .filter((c) => c.programId === program.id && c.endDate >= today && (!c.registrationDeadline || c.registrationDeadline >= today))
            .sort((a, b) => a.startDate.localeCompare(b.startDate))
        : [],
    [state.cohorts, program, today],
  );
  const nextDeadline = cohorts.map((c) => c.registrationDeadline).filter(Boolean).sort()[0]
    ?? (program?.expiresAt ? program.expiresAt.slice(0, 10) : "");
  const featuredDates = calendar.filter((e) => ["opening", "term", "intake"].includes(e.kind)).slice(0, 3);

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <StaticPageHero
        image={publicPageImage(state.websiteSettings, "admissions")}
        alt="Admissions"
        eyebrow={opening ? `Admissions open · ${opening.label}: ${formatCalendarDate(opening.start)}` : "Admissions open"}
        title="Admissions"
        description="Choose your programme, select a learning mode and (for cohort-based study) an available intake. Self-Paced Learning uses an approved individual plan, so no cohort is required. Every application is reviewed by admissions before enrolment."
      >
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => onApply(program?.id)}
            disabled={!program || closed}
            className="bg-amber-400 text-emerald-950 hover:bg-amber-300"
          >
            <Sparkles className="mr-1.5 h-4 w-4" /> Apply online <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
          <a href="/programmes" className="inline-flex h-10 items-center rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-medium text-white backdrop-blur hover:bg-white/20">
            Browse programmes
          </a>
          {brochure.enabled && (
            <a href={brochure.openUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-medium text-white backdrop-blur hover:bg-white/20">
              <FileText className="h-4 w-4" /> Prospectus (PDF)
            </a>
          )}
          <a href="/term-dates" className="inline-flex h-10 items-center rounded-xl px-2 text-sm font-medium text-amber-50 underline decoration-amber-300/60 underline-offset-4 hover:text-amber-100">
            Academic calendar
          </a>
        </div>
      </StaticPageHero>

      {brochure.enabled && (
        <section className="mx-auto max-w-6xl px-4 pt-4 sm:pt-6">
          <div className="flex flex-col gap-4 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-900/10"><FileText className="h-5 w-5" /></span>
              <div>
                <h2 className="text-base font-semibold text-emerald-950">{state.settings.academicYear || "2027/2028"} Prospectus</h2>
                <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">
                  Every programme, fee, start date and admission step in one PDF. Open it in your browser or save it to read offline.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 sm:shrink-0">
              <a href={brochure.openUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-700">
                <FileText className="h-4 w-4" /> Open prospectus
              </a>
              <a href={brochure.downloadUrl} download="AFRICA-OF-HOPE-2027-2028-Prospectus.pdf" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:border-emerald-300 hover:text-[#16803C]">
                <Download className="h-4 w-4" /> Download PDF
              </a>
            </div>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 py-5 sm:py-6">
        <div className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:grid-cols-3">
          <div className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-900/10">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-emerald-700"><CalendarDays className="h-4 w-4" /> Published academic dates</p>
            <ul className="mt-2 space-y-1 text-sm leading-6 text-slate-600">
              {featuredDates.length > 0 ? featuredDates.map((e) => (
                <li key={e.id}><strong className="text-slate-800">{e.label}:</strong> {formatCalendarDate(e.start)}{e.end !== e.start ? ` – ${formatCalendarDate(e.end)}` : ""}</li>
              )) : <li>Dates are published in the academic calendar.</li>}
            </ul>
          </div>
          <div className="rounded-xl bg-white p-4 ring-1 ring-emerald-900/10">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-emerald-700"><MonitorSmartphone className="h-4 w-4" /> Plan your training week</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">Cohort-based online: 2 hours per session, 2 days a week. Blended: one online day plus Friday 2:00–4:00 PM on-site. Physical on-site: every Saturday, 10:00 AM – 4:00 PM. Self-paced: any 2 days (Mon–Sat), 2 hours daily. Sunday training is not available.</p>
          </div>
          <div className="rounded-xl bg-amber-50 p-4 ring-1 ring-amber-900/10">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-700"><Award className="h-4 w-4" /> Approved awards</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">Each programme states its approved award: Certificate of Completion, Certificate or Diploma. Awards are issued after enrolment, required modules, assessments and attendance checks.</p>
          </div>
        </div>

        <section id="programme-admissions" className="mt-8 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-emerald-950"><BookOpen className="h-5 w-5 text-emerald-700" /> Programme admissions directory</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">Select a programme to see the current central record: duration, entry requirements, learning modes, cohort availability, fees, payment instructions and award.</p>
            </div>
            {publishedPrograms.length > 0 && (
              <div className="w-full sm:w-80">
                <Select value={program?.id ?? ""} onValueChange={setProgramId}>
                  <SelectTrigger aria-label="Select programme"><SelectValue placeholder="Choose a programme" /></SelectTrigger>
                  <SelectContent>
                    {publishedPrograms.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {program ? (
            <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="space-y-4">
                <div>
                  <p className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-800 ring-1 ring-emerald-900/10">{programmeCategoryOf(program)}</p>
                  <h3 className="mt-2 text-xl font-bold text-emerald-950">{program.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{program.description || "Programme description is being updated."}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Duration</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{durationLabel(program)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Award</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{program.certification || program.awardType || "Certificate of Completion"}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Registration fee</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{cost?.registration}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{cost?.tuition}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Application deadline</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{nextDeadline ? formatCalendarDate(nextDeadline) : closed ? "Closed" : "Open until intake is full"}</p>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Learning modes</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {modes.map((m) => (
                      <span key={m} className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-900/10">{DELIVERY_META[m].label}</span>
                    ))}
                    {program.selfPacedEnabled && (
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-900/15">{SELF_PACED_META.label}</span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Entry requirements</p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">{program.entryRequirements || "Open to high-school leavers and working adults in Liberia."}</p>
                </div>
                <div className="rounded-xl bg-emerald-50/70 p-3 ring-1 ring-emerald-900/10">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800"><Wallet className="h-3.5 w-3.5" /> Payment instructions</p>
                  <p className="mt-1 text-sm leading-6 text-slate-700">{cost?.payment}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">Tuition is sponsored. The registration package is the fixed charge; every payment is receipted in the student portal.</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-900/10 bg-emerald-950 p-4 text-white">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Apply for this programme</p>
                  <p className="mt-1 text-sm leading-6 text-white/85">You will choose a learning mode{program.selfPacedEnabled ? ", and a cohort only if you choose cohort-based study" : " and an available cohort"}, then complete the application form.</p>
                  <Button
                    type="button"
                    onClick={() => onApply(program.id)}
                    disabled={closed}
                    className="mt-3 h-10 w-full rounded-xl bg-amber-400 text-emerald-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-400 disabled:text-slate-700"
                  >
                    {closed ? "Applications closed" : "Apply Now"} <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </div>
                <div className="rounded-xl border border-emerald-900/10 bg-white p-4 ring-1 ring-slate-900/5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500"><CalendarCheck2 className="h-3.5 w-3.5 text-emerald-700" /> Cohort availability</p>
                  {program.selfPacedEnabled && (
                    <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs leading-5 text-amber-900">Self-Paced Learning is available without a cohort. You follow an approved individual learning plan.</p>
                  )}
                  {cohorts.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {cohorts.slice(0, 4).map((c) => (
                        <li key={c.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                          <p className="font-semibold text-slate-800">{c.name}</p>
                          <p className="mt-0.5 text-slate-500">{cohortArrangementLabel(c.learningMode)}</p>
                          {c.registrationDeadline && <p className="mt-0.5 text-amber-700">Registration deadline: {formatCalendarDate(c.registrationDeadline)}</p>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs leading-5 text-slate-500">No open cohort is published for this programme yet. Cohort-based applicants can still submit an application; admissions will confirm the next intake. Self-paced applicants do not need a cohort.</p>
                  )}
                  {cohorts.length > 0 && (
                    <p className="mt-2 text-[11px] leading-5 text-slate-500">Opening, semester and intake dates follow the published academic calendar. Your exact cohort schedule is confirmed in your portal after enrolment.</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">No published programmes are available right now. Please check back soon.</p>
          )}
        </section>

        <section className="mt-8 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-emerald-950"><ListChecks className="h-5 w-5 text-emerald-700" /> Application workflow and statuses</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">Programme selection → Learning mode selection → Cohort selection (where applicable) → Application form → Document submission (where required) → Payment → Admission review → Approval → Enrolment → Learning plan activation.</p>
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {APPLICATION_WORKFLOW_STEPS.map((status, index) => (
              <span key={status} className="inline-flex items-center gap-1.5">
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-900/10">{status}</span>
                {index < APPLICATION_WORKFLOW_STEPS.length - 1 && <ArrowRight className="h-3 w-3 text-slate-300" />}
              </span>
            ))}
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-slate-500"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" /> Sign in to your student portal to follow your application status. Self-paced applicants are not assigned to fixed semester cohorts.</p>
        </section>

        <LearningArrangementCards />

        {steps.length > 0 && (
          <div className="mt-8">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-emerald-950"><ClipboardCheck className="h-5 w-5 text-emerald-700" /> How admission works</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <div key={s.id} className="rounded-2xl border border-emerald-900/10 bg-white p-5">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-700 text-xs font-bold text-white">{i + 1}</span>
                  <p className="mt-3 text-sm font-semibold text-slate-800">{s.title}</p>
                  <p className="mt-1 text-sm text-slate-500">{s.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {reqs.length > 0 && (
          <div className="mt-8 rounded-2xl border border-emerald-900/10 bg-white p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-emerald-950"><GraduationCap className="h-5 w-5 text-emerald-700" /> What you need</h2>
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {reqs.map((r) => (
                <li key={r.id} className="flex items-start gap-2.5 text-sm text-slate-600">
                  <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> {r.text}
                </li>
              ))}
            </ul>
            <Button type="button" onClick={() => onApply(program?.id)} disabled={!program || closed} className="mt-6 bg-emerald-800 text-white hover:bg-emerald-700">
              Start your application <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </div>
        )}
        <div className="mt-6 rounded-2xl border border-emerald-900/10 bg-white p-5 text-xs leading-5 text-slate-500">
          <p className="flex items-start gap-2"><Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> Published academic dates are managed centrally. Check the <a href="/term-dates" className="font-semibold text-emerald-700 underline">academic calendar</a> for semester dates, intakes and deadlines. Self-paced students follow an individual approved plan.</p>
        </div>
      </section>
    </div>
  );
}

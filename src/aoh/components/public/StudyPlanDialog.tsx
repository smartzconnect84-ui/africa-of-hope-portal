import { useState, type FormEvent } from "react";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, GraduationCap, Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Button } from "@/aoh/components/ui/button";
import { useApp } from "@/aoh/context/AppContext";
import { submitStudyPlan } from "@/aoh/lib/engagement";
import { DELIVERY_META, SELF_PACED_META, awardTitle, costSummary, durationLabel, isIntensiveShortCourse, programModes, programmeCategoryOf } from "@/aoh/lib/programDelivery";
import { formatCalendarDate } from "@/aoh/lib/academicCalendar";
import {
  BLENDED_ONLINE_DAYS, DAY_NAMES, MODE_CARDS, ONLINE_PAIRS, ONLINE_SESSIONS, SELF_PACED_DAYS,
  modeMeta, sessionLabel, type LearningMode, type TrainingSession,
} from "@/aoh/lib/trainingPlans";
import type { DeliveryMode, Program } from "@/aoh/types";
import { cn } from "@/aoh/lib/utils";
import { CurrencyConvertButton } from '../CurrencyConverter';
import { normalizeCurrencyCode } from '@/aoh/lib/currency';

const EDUCATION_LEVELS = [
  "Primary", "Junior High (JHS)", "Senior High (SHS)", "TVET / Vocational",
  "Diploma", "Bachelor's Degree", "Postgraduate", "Other",
];

const SITE_OPTIONS = ["Monrovia Training Site", "BoysTown Training Site"];

/** Applicant picks the study arrangement (duration + mode + schedule + cost) before applying. */
export default function StudyPlanDialog({
  program,
  open,
  onOpenChange,
  onApply,
}: {
  program: Program | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (programId?: string) => void;
}) {
  const { state } = useApp();
  const baseModes: DeliveryMode[] = program ? programModes(program) : ["online"];
  const modes: LearningMode[] = program?.selfPacedEnabled ? [...baseModes, "self_paced"] : [...baseModes];
  const [pickedMode, setPickedMode] = useState<LearningMode>(modes[0]);
  const mode: LearningMode = modes.includes(pickedMode) ? pickedMode : modes[0];
  const [cohortId, setCohortId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [level, setLevel] = useState("");
  const [notes, setNotes] = useState("");
  const [pairKey, setPairKey] = useState(ONLINE_PAIRS[0].key);
  const [blendedDay, setBlendedDay] = useState<number>(BLENDED_ONLINE_DAYS[0]);
  const [session, setSession] = useState<TrainingSession>("morning");
  const [spDays, setSpDays] = useState<number[]>([]);
  const [site, setSite] = useState(SITE_OPTIONS[0]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!program) return null;
  const intensive = isIntensiveShortCourse(program);
  const cost = costSummary(program, state.settings);
  const intake = state.settings.academicYear || "2027/2028";
  const meta = modeMeta(mode);
  const category = programmeCategoryOf(program);
  const award = awardTitle(program);
  const today = new Date().toISOString().slice(0, 10);
  const eligibleCohorts = mode === "self_paced"
    ? []
    : state.cohorts
        .filter((c) => c.programId === program.id
          && c.endDate >= today
          && (!c.registrationDeadline || c.registrationDeadline >= today)
          && (!c.learningMode || c.learningMode === mode))
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const selectedCohort = eligibleCohorts.find((c) => c.id === cohortId) ?? null;

  const pair = ONLINE_PAIRS.find((p) => p.key === pairKey) ?? ONLINE_PAIRS[0];
  const sessionObj = ONLINE_SESSIONS.find((s) => s.value === session) ?? ONLINE_SESSIONS[0];
  const spDayText = spDays.map((d) => DAY_NAMES[d]).join(" & ");

  const scheduleSummary = (() => {
    if (mode === "online") return `${pair.label} · ${sessionObj.label} ${sessionObj.time}`;
    if (mode === "blended") return `${DAY_NAMES[blendedDay]} online ${sessionObj.time} + Friday 2:00–4:00 PM on-site`;
    if (mode === "onsite") return `Every Saturday 10:00 AM – 4:00 PM · ${site}`;
    return `${spDayText || "2 days"} · ${sessionObj.label} study window ${sessionObj.time}`;
  })();

  const toggleSpDay = (day: number) => {
    setSpDays((prev) => prev.includes(day) ? prev.filter((d) => d !== day) : prev.length >= 2 ? prev : [...prev, day]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 3) return setError("Enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("Enter a valid email address.");
    if (phone.replace(/\D/g, "").length < 7) return setError("Enter a valid phone number.");
    if (!level) return setError("Select your level of education.");
    if (mode !== "self_paced" && eligibleCohorts.length > 0 && !selectedCohort) return setError("Select an available cohort for this learning mode.");
    if (!intensive && mode === "self_paced" && spDays.length !== 2) return setError("Self-Paced Learning needs exactly 2 training days (Monday to Saturday).");
    if (!intensive && mode === "self_paced" && !confirmed) return setError("Confirm your 2-hour daily study commitment to continue.");
    setBusy(true);
    const cohortText = selectedCohort ? ` Cohort: ${selectedCohort.name} (${formatCalendarDate(selectedCohort.startDate)}–${formatCalendarDate(selectedCohort.endDate)}).` : "";
    const prefix =
      mode === "online" ? `${DELIVERY_META.online.label} — ${pair.label}, ${sessionObj.label} ${sessionObj.time} (WAT). `
      : mode === "blended" ? `${DELIVERY_META.blended.label} — ${DAY_NAMES[blendedDay]} online ${sessionObj.time} plus compulsory Friday 2:00–4:00 PM physical training. `
      : mode === "onsite" ? `${DELIVERY_META.onsite.label} — every Saturday 10:00 AM – 4:00 PM at ${site}. `
      : `${SELF_PACED_META.label} — ${spDayText}, 2-hour daily study window ${sessionObj.time}; commitment confirmed. No mandatory live classes. `;
    // The legacy study_plans table only allows online/blended/onsite — self-paced is a strictly online arrangement.
    const storedMode: DeliveryMode = mode === "self_paced" ? "online" : mode;
    const result = await submitStudyPlan({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      programId: program.id,
      programTitle: program.title,
      mode: storedMode,
      duration: `${durationLabel(program)} · ${category} · ${scheduleSummary}`,
      registrationFee: cost.registration,
      educationLevel: level,
      intake: `${intake}${selectedCohort ? ` · ${selectedCohort.name}` : mode === "self_paced" ? " · Self-Paced" : ""}`,
      cohortId: selectedCohort?.id,
      programmeCategory: category,
      awardTitle: award,
      notes: `${prefix}${cohortText}${notes.trim()}`.trim(),
    });
    setBusy(false);
    setDone(true);
    if (result.stored === "remote") toast.success("Study plan sent to admissions. Redirecting to registration…");
    else toast.warning("Saved on this device. Admissions will sync it when the connection returns. Redirecting to registration…");
    // Continue automatically to registration; the button below is a fallback if redirect is blocked.
    window.setTimeout(() => {
      onOpenChange(false);
      setDone(false);
      onApply(program.id);
    }, 1200);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setDone(false); setError(null); } }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{done ? "Study plan submitted" : "Plan your study"}</DialogTitle>
          <DialogDescription>
            {done
              ? "Admissions now knows your programme, learning arrangement, schedule and fees. Redirecting you to registration automatically…"
              : `${program.title} — choose how you want to study, then send it to admissions.`}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {program.title} · {category} · {mode === "self_paced" ? SELF_PACED_META.label : DELIVERY_META[mode].label}{selectedCohort ? ` (${selectedCohort.name})` : ""} · {scheduleSummary} · {durationLabel(program)} · Registration {cost.registration} · Award {award}.
              </span>
            </div>
            <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900 ring-1 ring-amber-900/10">
              Your study plan has been sent to admissions for approval. Complete your registration next. You are enrolled and can start learning only after an administrator approves your training plan.
            </p>
            <Button onClick={() => { onOpenChange(false); setDone(false); onApply(program.id); }} className="h-11 w-full rounded-xl bg-emerald-700 text-white hover:bg-emerald-800">
              Continue to registration now <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <CurrencyConvertButton amount={cost.registrationAmount} currency={normalizeCurrencyCode(state.settings.currency)} />
            <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-3">
              <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5 text-emerald-700" /> {durationLabel(program)}</span>
              <span className="inline-flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5 text-emerald-700" /> {category} · {award}</span>
              <span className="inline-flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5 text-emerald-700" /> {cost.registration} registration</span>
            </div>
            <p className="rounded-xl bg-emerald-50 p-3 text-xs leading-5 text-emerald-900 ring-1 ring-emerald-900/10">
              <strong>Entry requirements:</strong> {program.entryRequirements || "Open to high-school leavers and working adults in Liberia."}
            </p>

            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">Learning arrangement</p>
              <div className="grid gap-2">
                {modes.map((m) => {
                  const card = MODE_CARDS.find((c) => c.mode === m) ?? modeMeta(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPickedMode(m)}
                      aria-pressed={mode === m}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        mode === m ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700" : "border-slate-200 hover:border-emerald-300",
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-emerald-950">{m === "self_paced" ? SELF_PACED_META.label : DELIVERY_META[m].label}</span>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", card.chip)}>{card.badge}</span>
                      </span>
                      <span className="mt-1 block text-xs font-semibold text-emerald-800">{m === "self_paced" ? SELF_PACED_META.schedule : DELIVERY_META[m].schedule}</span>
                      <span className="mt-1 block text-xs text-slate-600">{m === "self_paced" ? SELF_PACED_META.description : DELIVERY_META[m].description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {mode !== "self_paced" && eligibleCohorts.length > 0 && (
              <div className="space-y-2 rounded-xl border border-emerald-900/15 bg-white p-3">
                <Label htmlFor="plan-cohort" className="flex items-center gap-1.5 text-sm font-medium text-emerald-950"><CalendarDays className="h-3.5 w-3.5 text-emerald-700" /> Choose an available cohort</Label>
                <select
                  id="plan-cohort"
                  value={cohortId}
                  onChange={(e) => setCohortId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                >
                  <option value="">Select an intake / cohort</option>
                  {eligibleCohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.intakeName || c.name} · {formatCalendarDate(c.startDate)} – {formatCalendarDate(c.endDate)}{c.registrationDeadline ? ` · register by ${formatCalendarDate(c.registrationDeadline)}` : ""}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] leading-4 text-slate-600">Cohort-based learning requires an available cohort. Each cohort has its own start date, instructor and schedule.</p>
              </div>
            )}
            {mode !== "self_paced" && eligibleCohorts.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">No open cohort is published for this programme in this mode yet. Submit your application and admissions will confirm the next intake. Self-paced applicants do not need a cohort.</p>
            )}

            {!intensive && mode === "online" && (
              <div className="space-y-3 rounded-xl border border-emerald-900/15 bg-emerald-50/60 p-3">
                <div>
                  <p className="text-sm font-medium text-emerald-950">Choose one approved day pair</p>
                  <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Approved online day pairs">
                    {ONLINE_PAIRS.map((p) => (
                      <button key={p.key} type="button" aria-pressed={pairKey === p.key} onClick={() => setPairKey(p.key)}
                        className={cn("min-h-10 rounded-full border px-3 text-xs font-semibold transition", pairKey === p.key ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400")}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-emerald-950">Choose one session (WAT)</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3" role="group" aria-label="Online session">
                    {ONLINE_SESSIONS.map((s) => (
                      <button key={s.value} type="button" aria-pressed={session === s.value} onClick={() => setSession(s.value)}
                        className={cn("rounded-lg border px-3 py-2 text-left text-xs transition", session === s.value ? "border-emerald-700 bg-white ring-1 ring-emerald-600" : "border-slate-200 bg-white hover:border-emerald-400")}>
                        <span className="block font-semibold text-emerald-950">{s.label}</span>
                        <span className="block text-slate-600">{s.time}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] leading-4 text-slate-600">Sunday training is not available. Your plan is submitted for administrative approval before enrolment in the Online Cohort Student List.</p>
              </div>
            )}

            {!intensive && mode === "blended" && (
              <div className="space-y-3 rounded-xl border border-amber-900/15 bg-amber-50/70 p-3">
                <p className="text-xs leading-5 text-amber-900">Available to students residing in Monrovia or BoysTown, Liberia. Your plan is checked for eligibility and approved by an administrator.</p>
                <div>
                  <p className="text-sm font-medium text-amber-950">Choose one online day (Monday to Thursday)</p>
                  <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Blended online day">
                    {BLENDED_ONLINE_DAYS.map((d) => (
                      <button key={d} type="button" aria-pressed={blendedDay === d} onClick={() => setBlendedDay(d)}
                        className={cn("min-h-10 rounded-full border px-3 text-xs font-semibold transition", blendedDay === d ? "border-amber-600 bg-amber-500 text-slate-900" : "border-slate-200 bg-white text-slate-700 hover:border-amber-400")}>
                        {DAY_NAMES[d]}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-amber-950">Choose one online session (WAT)</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3" role="group" aria-label="Blended online session">
                    {ONLINE_SESSIONS.map((s) => (
                      <button key={s.value} type="button" aria-pressed={session === s.value} onClick={() => setSession(s.value)}
                        className={cn("rounded-lg border px-3 py-2 text-left text-xs transition", session === s.value ? "border-amber-600 bg-white ring-1 ring-amber-500" : "border-slate-200 bg-white hover:border-amber-400")}>
                        <span className="block font-semibold text-amber-950">{s.label}</span>
                        <span className="block text-slate-600">{s.time}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <p className="rounded-lg bg-white/80 p-2 text-xs font-medium text-amber-950 ring-1 ring-amber-900/10">
                  Compulsory physical training every Friday, 2:00 PM – 4:00 PM. It is added to your schedule automatically and cannot be opted out.
                </p>
              </div>
            )}

            {!intensive && mode === "onsite" && (
              <div className="space-y-2 rounded-xl border border-slate-900/15 bg-slate-50 p-3">
                <p className="text-sm font-medium text-slate-900">Choose your training site</p>
                <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="On-site training site">
                  {SITE_OPTIONS.map((s) => (
                    <button key={s} type="button" aria-pressed={site === s} onClick={() => setSite(s)}
                      className={cn("rounded-lg border px-3 py-2 text-left text-xs font-semibold transition", site === s ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400")}>
                      {s}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] leading-4 text-slate-600">Strictly physical training every Saturday, 10:00 AM – 4:00 PM (6 hours). No online session is required. A site can be closed by the administrator; you then choose the other open site.</p>
              </div>
            )}

            {mode === "self_paced" && !intensive && (
              <div className="space-y-3 rounded-xl border border-emerald-900/15 bg-emerald-50/60 p-3">
                <p className="rounded-lg bg-white/80 p-2 text-xs font-medium text-emerald-950 ring-1 ring-emerald-900/10">Self-Paced Learning does not require a cohort. Uploaded video lessons, audio, readings, assignments and weekly modules are released after your plan is approved.</p>
                <div>
                  <p className="text-sm font-medium text-emerald-950">Choose any 2 training days (Monday to Saturday, not Sunday)</p>
                  <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Self-paced training days">
                    {SELF_PACED_DAYS.map((d) => {
                      const active = spDays.includes(d);
                      return <button key={d} type="button" aria-pressed={active} onClick={() => toggleSpDay(d)}
                        className={cn("min-h-10 rounded-full border px-3 text-xs font-semibold transition", active ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400")}>
                        {DAY_NAMES[d].slice(0, 3)}
                      </button>;
                    })}
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-emerald-800">{spDays.length}/2 selected{spDayText ? `: ${spDayText}` : ""}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-emerald-950">Choose your 2-hour daily study window (WAT)</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3" role="group" aria-label="Self-paced study window">
                    {ONLINE_SESSIONS.map((s) => (
                      <button key={s.value} type="button" aria-pressed={session === s.value} onClick={() => setSession(s.value)}
                        className={cn("rounded-lg border px-3 py-2 text-left text-xs transition", session === s.value ? "border-emerald-700 bg-white ring-1 ring-emerald-600" : "border-slate-200 bg-white hover:border-emerald-400")}>
                        <span className="block font-semibold text-emerald-950">{s.label}</span>
                        <span className="block text-slate-600">{s.time}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-start gap-2 text-xs leading-5 text-emerald-950">
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-700" />
                  <span>I confirm my commitment to study 2 hours daily on my 2 chosen days (4 hours weekly). I understand there are no mandatory live classes and that course materials open after approval.</span>
                </label>
              </div>
            )}

            {intensive && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900 ring-1 ring-amber-900/10">Intensive Short Courses run for 3–7 days and are assessed through attendance and practical tasks. Admissions confirms the exact training dates for your course.</p>
            )}
            {mode !== "online" && mode !== "self_paced" && !intensive && (
              <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">Cohort schedules follow the published term dates and your approved training plan.</p>
            )}

            <div className="rounded-xl bg-emerald-900 px-3 py-2 text-xs font-medium text-white">
              Weekly timetable preview: <span className="font-semibold text-amber-200">{scheduleSummary}</span>
              {mode === "blended" ? ` · Friday 2:00–4:00 PM physical` : ""}
              {mode === "onsite" ? ` · ${site}` : ""}
              {mode === "self_paced" ? ` · ${sessionLabel(session)}` : ""}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="plan-name">Full name</Label><Input id="plan-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1" placeholder="Amina Diallo" autoComplete="name" /></div>
              <div><Label htmlFor="plan-phone">Phone / WhatsApp</Label><Input id="plan-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1" placeholder="+231 77 000 0000" autoComplete="tel" /></div>
            </div>
            <div><Label htmlFor="plan-email">Email</Label><Input id="plan-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1" placeholder="you@mail.com" autoComplete="email" /></div>
            <div>
              <Label htmlFor="plan-level">Level of education</Label>
              <select
                id="plan-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              >
                <option value="">Select your highest completed level</option>
                {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div><Label htmlFor="plan-notes">Anything we should know? (optional)</Label><Textarea id="plan-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1" placeholder="Work schedule, support needs…" /></div>

            {error && <p role="alert" className="rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-700">{error}</p>}

            <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-emerald-700 text-white hover:bg-emerald-800">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? "Sending…" : "Send study plan to admissions"}
            </Button>
            <p className="text-center text-[11px] text-slate-500">Tuition is sponsored · pay only the registration package · receipt goes to your portal · award: {award}.</p>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

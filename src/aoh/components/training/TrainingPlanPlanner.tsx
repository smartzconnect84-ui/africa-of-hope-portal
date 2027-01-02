import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  History,
  Info,
  Lock,
  Loader2,
  MapPin,
  PencilLine,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { supabase } from "@/aoh/integrations/supabase/client";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import { isProgramClosed } from "@/aoh/lib/programDelivery";
import WeeklyTimetable, { type TimetableEntry } from "./WeeklyTimetable";
import {
  BLENDED_ONLINE_DAYS,
  BLENDED_PHYSICAL,
  DAY_NAMES,
  MODE_CARDS,
  ONLINE_PAIRS,
  ONLINE_SESSIONS,
  ONSITE_DAY,
  RESIDENCE_OPTIONS,
  SELF_PACED_DAYS,
  daysLabel,
  guessResidence,
  modeLabel,
  modeMeta,
  planErrorMessage,
  planErrorText,
  prettyDate,
  prettyDateTime,
  sessionLabel,
  sessionTime,
  statusLabel,
  statusTone,
  timetableView,
  todayIso,
  trainingPlansApi,
  type LearningMode,
  type PlanValidation,
  type ResidenceLocation,
  type TrainingPlan,
  type TrainingPlanDraft,
  type TrainingPlanHistoryEvent,
  type TrainingSession,
  type TrainingSite,
} from "@/aoh/lib/trainingPlans";

interface Draft {
  program_id: string;
  learning_mode: LearningMode | "";
  residential_location: ResidenceLocation;
  training_site_id: string;
  /** Online: the two days. Blended: the single online day. Self-paced: any two days. Onsite: [6]. */
  training_days: number[];
  session: TrainingSession | "";
  proposed_start_date: string;
  commitment_confirmed: boolean;
  supersedes_plan_id: string | null;
}

function makeDraft(residence: ResidenceLocation, programId = "", supersedes: string | null = null): Draft {
  return {
    program_id: programId,
    learning_mode: "",
    residential_location: residence,
    training_site_id: "",
    training_days: [],
    session: "",
    proposed_start_date: todayIso(7),
    commitment_confirmed: false,
    supersedes_plan_id: supersedes,
  };
}

function toPayload(draft: Draft): TrainingPlanDraft | null {
  if (!draft.program_id || !draft.learning_mode) return null;
  const mode = draft.learning_mode;
  let days: number[] = [];
  let session: TrainingSession | null = draft.session || null;
  if (mode === "online") days = draft.training_days.filter((d) => d !== 0);
  else if (mode === "blended") days = [draft.training_days[0], 5].filter((d) => typeof d === "number" && d >= 1 && d <= 6);
  else if (mode === "onsite") { days = [6]; session = null; }
  else days = draft.training_days.filter((d) => d >= 1 && d <= 6);
  return {
    program_id: draft.program_id,
    learning_mode: mode,
    residential_location: draft.residential_location,
    training_site_id: mode === "onsite" || mode === "blended" ? draft.training_site_id || null : null,
    training_days: days,
    session,
    proposed_start_date: draft.proposed_start_date,
    commitment_confirmed: draft.commitment_confirmed,
    supersedes_plan_id: draft.supersedes_plan_id,
  };
}

const KIND_EMPTY = "Choose your learning mode to preview the weekly timetable.";

export default function TrainingPlanPlanner({ onChanged }: { onChanged?: () => void }) {
  const { currentUser, state } = useApp();
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [sites, setSites] = useState<TrainingSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft>(() => {
    let initialProgram = "";
    try { initialProgram = sessionStorage.getItem("aoh-plan-program")?.trim() ?? ""; } catch { /* optional */ }
    return makeDraft(guessResidence(currentUser?.address), initialProgram);
  });
  useEffect(() => {
    try { sessionStorage.removeItem("aoh-plan-program"); } catch { /* optional */ }
  }, []);
  const [preview, setPreview] = useState<PlanValidation | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [historyFor, setHistoryFor] = useState<TrainingPlan | null>(null);
  const [historyRows, setHistoryRows] = useState<TrainingPlanHistoryEvent[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const formRef = useRef<HTMLDivElement | null>(null);
  const touched = useRef(false);

  const load = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true); setError("");
    try {
      const [planRows, siteRows] = await Promise.all([trainingPlansApi.myPlans(currentUser.id), trainingPlansApi.sites()]);
      setPlans(planRows);
      setSites(siteRows);
      // Approaching-session reminders (deduplicated on the server, 24 h window).
      void trainingPlansApi.notifyApproaching().catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => { void load(); }, [load]);

  // Refresh automatically when an administrator approves or cancels a plan.
  useEffect(() => {
    if (!currentUser) return;
    const channel = supabase
      .channel(`student-training-plans-${currentUser.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "training_plans", filter: `student_id=eq.${currentUser.id}` },
        () => { void load(); },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "training_sites" },
        () => { void load(); },
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [currentUser, load]);

  // Prefill the residence from the saved profile address once it is known.
  useEffect(() => {
    if (touched.current) return;
    const guessed = guessResidence(currentUser?.address);
    if (guessed !== "Other") setDraft((d) => ({ ...d, residential_location: guessed }));
  }, [currentUser?.address]);

  const programTitle = useCallback((id: string) => state.programs.find((p) => p.id === id)?.title ?? "Course", [state.programs]);
  const siteName = useCallback((id: string | null) => (id ? sites.find((s) => s.id === id)?.name ?? "Training site" : "—"), [sites]);

  const programs = useMemo(
    () => state.programs.filter((p) => !isProgramClosed(p) || p.id === draft.program_id),
    [state.programs, draft.program_id],
  );
  const selectedProgram = state.programs.find((p) => p.id === draft.program_id);

  const approvedByProgram = useMemo(() => {
    const map = new Map<string, TrainingPlan>();
    plans.filter((p) => p.status === "approved").forEach((p) => map.set(p.program_id, p));
    return map;
  }, [plans]);
  const pendingPrograms = useMemo(() => new Set(plans.filter((p) => p.status === "submitted").map((p) => p.program_id)), [plans]);
  const revisingApproved = draft.supersedes_plan_id ? plans.find((p) => p.id === draft.supersedes_plan_id) ?? null : null;
  const resubmitting = !draft.supersedes_plan_id && plans.some((p) => p.program_id === draft.program_id && ["rejected", "revision_requested"].includes(p.status));

  const activeSites = useMemo(() => sites.filter((s) => s.active), [sites]);
  const payload = useMemo(() => toPayload(draft), [draft]);

  // Live server-side validation for the timetable preview and conflict warnings.
  useEffect(() => {
    if (!currentUser || !payload) { setPreview(null); return; }
    let cancelled = false;
    setPreviewing(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await trainingPlansApi.preview(payload);
        if (!cancelled) setPreview(result);
      } catch (err) {
        if (!cancelled) { setPreview(null); toast.error(err instanceof Error ? err.message : String(err)); }
      } finally {
        if (!cancelled) setPreviewing(false);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [currentUser, payload]);

  const patch = (value: Partial<Draft>) => { touched.current = true; setDraft((d) => ({ ...d, ...value })); };

  const chooseMode = (mode: LearningMode) => {
    if (draft.learning_mode === mode) return;
    touched.current = true;
    setDraft((d) => ({
      ...d,
      learning_mode: mode,
      training_days: [],
      session: mode === "onsite" ? "" : d.session || "morning",
      training_site_id: mode === "online" || mode === "self_paced" ? "" : d.training_site_id,
    }));
  };

  const toggleSelfPacedDay = (day: number) => {
    touched.current = true;
    setDraft((d) => {
      const has = d.training_days.includes(day);
      const next = has ? d.training_days.filter((x) => x !== day) : [...d.training_days, day].sort((a, b) => a - b);
      return { ...d, training_days: next.slice(0, 2) };
    });
  };

  const resetDraft = () => {
    touched.current = false;
    setDraft(makeDraft(guessResidence(currentUser?.address)));
    setPreview(null);
  };

  const scrollToForm = () => window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);

  const startRevision = (plan: TrainingPlan, supersedes: string | null) => {
    touched.current = true;
    setDraft({
      program_id: plan.program_id,
      learning_mode: plan.learning_mode,
      residential_location: plan.residential_location,
      training_site_id: plan.training_site_id ?? "",
      training_days:
        plan.learning_mode === "blended"
          ? plan.training_days.filter((d) => d !== 5)
          : plan.learning_mode === "onsite"
            ? [6]
            : plan.training_days,
      session: plan.session ?? "",
      proposed_start_date: plan.proposed_start_date >= todayIso() ? plan.proposed_start_date : todayIso(7),
      commitment_confirmed: false,
      supersedes_plan_id: supersedes,
    });
    setPreview(null);
    toast.info(supersedes ? "Editing your approved schedule. The current schedule stays active until the revision is approved." : "Edit your plan and resubmit it for approval.");
    scrollToForm();
  };

  const submit = async () => {
    if (!payload) return;
    setSubmitting(true);
    try {
      const result = await trainingPlansApi.submit(payload);
      if (!result.ok) {
        const message = result.conflicts?.length ? planErrorMessage("schedule_conflict") + " " + result.conflicts.map((c) => c.message).join(" ") : planErrorText(result.errors);
        toast.error(message || "The plan could not be submitted.");
        await load();
        return;
      }
      const exceptions = result.exceptions_required ?? [];
      if (exceptions.length > 0) toast.warning("Plan submitted. An administrator must authorise the blended-location exception before approval.");
      else if (payload.supersedes_plan_id) toast.success("Schedule change request submitted. Your current schedule stays active until approval.");
      else toast.success("Training plan submitted for administrative approval. You will be enrolled automatically once approved.");
      resetDraft();
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const openHistory = async (plan: TrainingPlan) => {
    setHistoryFor(plan); setHistoryRows([]); setHistoryBusy(true);
    try { setHistoryRows(await trainingPlansApi.history(plan.id)); }
    catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setHistoryBusy(false); }
  };

  /* ----------------------------- derived views ----------------------------- */

  const approvedPlans = plans.filter((p) => p.status === "approved");
  const pendingPlans = plans.filter((p) => p.status === "submitted");
  const needsAttention = plans.filter((p) => ["rejected", "revision_requested"].includes(p.status));
  const historyPlans = plans.filter((p) => ["superseded", "cancelled"].includes(p.status));

  const approvedSlots: TimetableEntry[] = approvedPlans.flatMap((p) =>
    timetableView(p).map((s) => ({ ...s, course: programTitle(p.program_id), mode: p.learning_mode })),
  );
  const pendingSlots: TimetableEntry[] = pendingPlans.flatMap((p) =>
    timetableView(p).map((s) => ({ ...s, course: programTitle(p.program_id), mode: p.learning_mode })),
  );
  const previewSlots: TimetableEntry[] = preview?.computed?.timetable?.length
    ? preview.computed.timetable.map((s) => ({ ...s, course: selectedProgram?.title ?? "Proposed course", mode: draft.learning_mode || undefined }))
    : draft.learning_mode
      ? timetableView({ learning_mode: draft.learning_mode, training_days: draft.training_days, session: draft.session || null })
          .map((s) => ({ ...s, course: selectedProgram?.title ?? "Proposed course", mode: draft.learning_mode || undefined }))
      : [];

  const errors = preview?.errors ?? [];
  const exceptions = preview?.exceptions_required ?? [];
  const conflicts = preview?.conflicts ?? [];
  const hasOpenPlanForCourse = !!draft.program_id && pendingPrograms.has(draft.program_id);
  const lessonChecklist = draft.learning_mode === "self_paced";

  if (!currentUser) return null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="My Training Plan"
        subtitle="Every course needs an approved training plan. Choose your learning mode, select your days and times, check the weekly timetable, then submit for administrative approval."
        action={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />} Refresh
          </Button>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error} <button className="ml-2 underline" onClick={() => void load()}>Try again</button>
        </div>
      )}

      {/* ------------------------- existing plans ------------------------- */}
      {!loading && plans.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cn(panelClass, "p-4")}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold text-slate-900"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> My approved weekly schedule</h3>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">{approvedPlans.length} active</span>
            </div>
            <div className="mt-3"><WeeklyTimetable slots={approvedSlots} emptyHint="No approved plan yet. Submit your first training plan below." /></div>
          </div>
          <div className={cn(panelClass, "p-4")}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold text-slate-900"><Clock className="h-4 w-4 text-amber-600" /> Awaiting approval / action</h3>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">{pendingPlans.length + needsAttention.length}</span>
            </div>
            {pendingPlans.length === 0 && needsAttention.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">No pending submissions or correction requests.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {[...pendingPlans, ...needsAttention].map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{programTitle(p.program_id)}</p>
                        <p className="text-xs text-slate-500">{modeLabel(p.learning_mode)} · {daysLabel(p.training_days)}{p.session ? ` · ${sessionLabel(p.session)}` : ""}</p>
                      </div>
                      <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", statusTone(p.status))}>{statusLabel(p.status)}</span>
                    </div>
                    {p.revision_note && (
                      <p className="mt-2 rounded-lg bg-violet-50 p-2 text-xs text-violet-900">
                        {p.status === "rejected" ? "Reason: " : "Administrator note: "}{p.revision_note}
                      </p>
                    )}
                    {p.status === "submitted" && p.supersedes_plan_id && (
                      <p className="mt-2 text-[11px] text-slate-500">Schedule change request — your previous approved schedule stays active until this is approved.</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {approvedPlans.length > 0 && (
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><GraduationCap className="h-4 w-4" /> Approved plans &amp; schedule changes</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {approvedPlans.map((p) => (
              <div key={p.id} className={cn(panelClass, "p-4")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">{modeMeta(p.learning_mode).short}</p>
                    <h4 className="mt-0.5 truncate font-semibold text-slate-900">{programTitle(p.program_id)}</h4>
                  </div>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", statusTone(p.status))}>{statusLabel(p.status)}</span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  <dt className="text-slate-500">Training days</dt><dd className="font-medium text-slate-800">{daysLabel(p.training_days)}</dd>
                  <dt className="text-slate-500">Session (WAT)</dt><dd className="font-medium text-slate-800">{p.session ? sessionTime(p.session) : "—"}</dd>
                  {p.physical_required && (<><dt className="text-slate-500">Physical attendance</dt><dd className="font-medium text-slate-800">{p.learning_mode === "blended" ? `Every Friday ${BLENDED_PHYSICAL.time}` : `Every Saturday ${ONSITE_DAY.time}`}</dd></>)}
                  {(p.learning_mode === "blended" || p.learning_mode === "onsite") && (<><dt className="text-slate-500">Training site</dt><dd className="font-medium text-slate-800">{siteName(p.training_site_id)}</dd></>)}
                  <dt className="text-slate-500">Weekly commitment</dt><dd className="font-medium text-slate-800">{Number(p.weekly_hours)} hours</dd>
                  <dt className="text-slate-500">Started</dt><dd className="font-medium text-slate-800">{prettyDate(p.proposed_start_date)}</dd>
                </dl>
                {p.exception_granted && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">Administrator exception granted{p.exception_reason ? `: ${p.exception_reason}` : "."}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => startRevision(p, p.id)}><PencilLine className="mr-1 h-3.5 w-3.5" /> Request schedule change</Button>
                  <Button size="sm" variant="ghost" onClick={() => void openHistory(p)}><History className="mr-1 h-3.5 w-3.5" /> History</Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {historyPlans.length > 0 && (
        <div className={cn(panelClass, "p-4")}>
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><History className="h-4 w-4" /> Previous schedules (preserved)</h3>
          <div className="mt-3 space-y-2">
            {historyPlans.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">{programTitle(p.program_id)} — {modeLabel(p.learning_mode)}</p>
                  <p className="mt-0.5 text-slate-500">{daysLabel(p.training_days)}{p.session ? ` · ${sessionLabel(p.session)}` : ""} · start {prettyDate(p.proposed_start_date)} · {statusLabel(p.status)} · {p.revision_note || "No note"}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => void openHistory(p)}><History className="mr-1 h-3.5 w-3.5" /> History</Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------- planner form ------------------------- */}
      <div ref={formRef} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          {/* Step 1 — course */}
          <div className={cn(panelClass, "space-y-4 p-5")}>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Step 1</p>
              <h3 className="font-semibold text-slate-900">Course &amp; residential location</h3>
            </div>
            {revisingApproved || resubmitting ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                <p className="font-semibold">{programTitle(draft.program_id)}</p>
                <p className="mt-0.5 text-xs">
                  {revisingApproved
                    ? "Schedule change request for your approved plan. The current schedule stays active until the revision is approved."
                    : "Editing a plan that was rejected or returned for correction."}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Selected course</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {programs.map((p) => {
                    const approved = approvedByProgram.get(p.id);
                    const pending = pendingPrograms.has(p.id);
                    const active = draft.program_id === p.id;
                    return (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => patch({ program_id: p.id, training_site_id: draft.learning_mode === "online" || draft.learning_mode === "self_paced" ? "" : draft.training_site_id })}
                        className={cn(
                          "rounded-xl border p-3 text-left transition",
                          active ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/30" : "border-slate-200 bg-white hover:border-emerald-300",
                        )}
                      >
                        <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {p.durationWeeks ? `${p.durationWeeks} weeks` : p.category}
                          {approved ? " · Approved plan exists (use schedule change)" : pending ? " · Plan pending approval" : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>
                {programs.length === 0 && <p className="text-sm text-slate-500">No open courses are available right now.</p>}
                {draft.program_id && approvedByProgram.has(draft.program_id) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <span>You already have an approved plan for this course. Request a schedule change instead.</span>
                    <Button size="sm" variant="outline" onClick={() => { const p = approvedByProgram.get(draft.program_id); if (p) startRevision(p, p.id); }}>Request schedule change</Button>
                  </div>
                )}
                {draft.program_id && plans.some((p) => p.program_id === draft.program_id && p.status === "cancelled") && (
                  <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">Your previous plan for this course was cancelled. You can submit a new plan for approval.</p>
                )}
                {hasOpenPlanForCourse && !revisingApproved && (
                  <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">A plan for this course is already awaiting approval. You can revise it after a decision.</p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Residential location</Label>
              <div className="grid gap-2 sm:grid-cols-3">
                {RESIDENCE_OPTIONS.map((o) => (
                  <button
                    type="button"
                    key={o.value}
                    onClick={() => patch({ residential_location: o.value })}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition",
                      draft.residential_location === o.value ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300",
                    )}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> {o.label}
                  </button>
                ))}
              </div>
              {draft.learning_mode === "blended" && draft.residential_location === "Other" && (
                <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">Blended Learning is reserved for Monrovia and BoysTown residents. You may still submit, but an administrator must authorise an exception before approval.</p>
              )}
            </div>
          </div>

          {/* Step 2 — learning mode cards */}
          <div className={cn(panelClass, "space-y-4 p-5")}>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Step 2</p>
              <h3 className="font-semibold text-slate-900">Choose your learning mode</h3>
              <p className="mt-1 text-xs text-slate-500">You may take different courses in different modes, as long as your approved schedules never overlap.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODE_CARDS.map((m) => {
                const active = draft.learning_mode === m.mode;
                const disabled = m.mode === "self_paced" && !!selectedProgram && !selectedProgram.selfPacedEnabled;
                return (
                  <button
                    type="button"
                    key={m.mode}
                    onClick={() => chooseMode(m.mode)}
                    disabled={disabled}
                    aria-pressed={active}
                    className={cn(
                      "group relative flex h-full flex-col overflow-hidden rounded-2xl border text-left transition",
                      active ? cn("border-transparent shadow-lg ring-2", m.ring) : "border-slate-200 bg-white hover:shadow-md",
                      disabled && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <div className={cn("bg-gradient-to-r px-4 py-3", m.accent)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">{m.badge}</span>
                        {active ? <Check className="h-4 w-4" /> : <span className="h-4 w-4 rounded-full border border-current opacity-40" />}
                      </div>
                      <h4 className="mt-1 text-sm font-bold leading-snug">{m.title}</h4>
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 p-4 text-xs">
                      <p className="text-slate-700">{m.delivery}</p>
                      <p><span className="font-semibold text-slate-900">Days:</span> <span className="text-slate-600">{m.days}</span></p>
                      <p><span className="font-semibold text-slate-900">Hours:</span> <span className="text-slate-600">{m.hours}</span></p>
                      <p><span className="font-semibold text-slate-900">Location:</span> <span className="text-slate-600">{m.location}</span></p>
                      <p className="mt-auto pt-1 text-[11px] text-slate-500">{m.commitment}</p>
                      {disabled && <p className="text-[11px] font-medium text-rose-700">Self-Paced is not enabled for this course yet.</p>}
                    </div>
                  </button>
                );
              })}
            </div>
            {!draft.program_id && <p className="flex items-center gap-1.5 text-xs text-slate-500"><Info className="h-3.5 w-3.5" /> Select a course in Step 1 first so we can check the mode for that course.</p>}
          </div>

          {/* Step 3 — schedule details */}
          {draft.learning_mode && (
            <div className={cn(panelClass, "space-y-5 p-5")}>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Step 3</p>
                <h3 className="font-semibold text-slate-900">Schedule details — {modeMeta(draft.learning_mode).short}</h3>
              </div>

              {draft.learning_mode === "online" && (
                <>
                  <div className="space-y-2">
                    <Label>Training day combination (2 days weekly)</Label>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {ONLINE_PAIRS.map((pair) => {
                        const active = draft.training_days.length === 2 && pair.days.every((d) => draft.training_days.includes(d));
                        return (
                          <button type="button" key={pair.key} onClick={() => patch({ training_days: pair.days })}
                            className={cn("rounded-xl border px-3 py-2.5 text-sm font-medium transition", active ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400")}>
                            {pair.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <SessionPicker value={draft.session} onChange={(s) => patch({ session: s })} />
                </>
              )}

              {draft.learning_mode === "blended" && (
                <>
                  <div className="space-y-2">
                    <Label>Online training day (choose 1 from Monday to Thursday)</Label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {BLENDED_ONLINE_DAYS.map((d) => {
                        const active = draft.training_days[0] === d;
                        return (
                          <button type="button" key={d} onClick={() => patch({ training_days: [d] })}
                            className={cn("rounded-xl border px-3 py-2.5 text-sm font-medium transition", active ? "border-amber-500 bg-amber-500 text-slate-900" : "border-slate-200 bg-white text-slate-700 hover:border-amber-400")}>
                            {DAY_NAMES[d]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <SessionPicker value={draft.session} onChange={(s) => patch({ session: s })} accent="amber" />
                  <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <div className="text-xs text-amber-950">
                      <p className="font-bold">Mandatory physical training — every Friday, {BLENDED_PHYSICAL.time} (WAT)</p>
                      <p className="mt-0.5">This session is added automatically to your weekly timetable and cannot be opted out while you are registered under Blended Learning.</p>
                    </div>
                  </div>
                  <SitePicker sites={sites} value={draft.training_site_id} onChange={(id) => patch({ training_site_id: id })} label="Physical training site (Fridays)" />
                </>
              )}

              {draft.learning_mode === "onsite" && (
                <>
                  <div className="flex items-start gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                    <div className="text-xs text-slate-800">
                      <p className="font-bold">Every Saturday, {ONSITE_DAY.time} (WAT) — strictly on-site</p>
                      <p className="mt-0.5">Six hours of physical cohort training each week at your selected training site. No online session is required.</p>
                    </div>
                  </div>
                  <SitePicker sites={sites} value={draft.training_site_id} onChange={(id) => patch({ training_site_id: id })} label="Preferred training site" />
                </>
              )}

              {draft.learning_mode === "self_paced" && (
                <>
                  <div className="space-y-2">
                    <Label>Study days — choose any 2 days from Monday to Saturday ({draft.training_days.length}/2 selected)</Label>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {SELF_PACED_DAYS.map((d) => {
                        const active = draft.training_days.includes(d);
                        const full = draft.training_days.length >= 2 && !active;
                        return (
                          <button type="button" key={d} onClick={() => toggleSelfPacedDay(d)} disabled={full}
                            className={cn("rounded-xl border px-2 py-2.5 text-xs font-semibold transition",
                              active ? "border-emerald-600 bg-emerald-600 text-white" : full ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400")}>
                            {DAY_NAMES[d]}
                          </button>
                        );
                      })}
                    </div>
                    <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><Info className="h-3.5 w-3.5" /> Sunday is not available. Consecutive or non-consecutive days are both allowed.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Daily 2-hour study window (used for conflict checks)</Label>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {ONLINE_SESSIONS.map((s) => {
                        const active = draft.session === s.value;
                        return (
                          <button type="button" key={s.value} onClick={() => patch({ session: s.value })}
                            className={cn("rounded-xl border px-3 py-2.5 text-left transition", active ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20" : "border-slate-200 bg-white hover:border-emerald-400")}>
                            <p className="text-sm font-semibold text-slate-900">{s.label}</p>
                            <p className="text-[11px] text-slate-500">{s.time} WAT</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                    <p className="font-bold">Self-Paced Learning commitment: 2 study days × 2 hours = 4 hours weekly</p>
                    <p className="mt-0.5">Once your plan is approved you are enrolled in the Self-Paced Student List and get immediate access to the course videos, audio, manuals, reading materials, assessments and weekly module progression. There are no mandatory live virtual classes.</p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Step 4 — start date & commitment */}
          {draft.learning_mode && (
            <div className={cn(panelClass, "space-y-4 p-5")}>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Step 4</p>
                <h3 className="font-semibold text-slate-900">Start date &amp; commitment</h3>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tp-start">Proposed commencement date</Label>
                  <Input id="tp-start" type="date" min={todayIso()} value={draft.proposed_start_date} onChange={(e) => patch({ proposed_start_date: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Weekly time commitment</Label>
                  <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800">
                    {draft.learning_mode === "onsite" ? "6 hours weekly" : draft.learning_mode === "self_paced" ? "4 hours scheduled weekly (2 h × 2 days)" : "4 hours weekly (2 h × 2 sessions)"}
                  </div>
                </div>
              </div>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-700" checked={draft.commitment_confirmed} onChange={(e) => patch({ commitment_confirmed: e.target.checked })} />
                <span className="text-xs leading-5 text-slate-700">
                  I confirm my training commitment. I will attend the days and times shown in my weekly timetable
                  {draft.learning_mode === "blended" ? ", including the compulsory Friday 2:00–4:00 PM physical session" : ""}
                  {draft.learning_mode === "onsite" ? ", including every Saturday 10:00 AM–4:00 PM on-site session" : ""}
                  {draft.learning_mode === "self_paced" ? " (2 hours on each of my two chosen study days)" : ""}
                  . I understand that my plan must be approved by an administrator before I am enrolled, and that any schedule change requires a new approval.
                </span>
              </label>
            </div>
          )}
        </div>

        {/* ------------------------- right column: preview ------------------------- */}
        <div className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:self-start">
          <div className={cn(panelClass, "space-y-3 p-4")}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><CalendarClock className="h-4 w-4 text-emerald-700" /> Weekly timetable preview</h3>
              {previewing && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />}
            </div>
            <WeeklyTimetable slots={previewSlots} emptyHint={KIND_EMPTY} compact />
            <p className="text-[11px] text-slate-500">All times are West Africa Time (WAT).</p>
          </div>

          {draft.learning_mode && (
            <div className={cn(panelClass, "space-y-3 p-4")}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><ShieldCheck className="h-4 w-4 text-emerald-700" /> Validation</h3>
              {!payload ? (
                <p className="text-xs text-slate-500">Complete Steps 1–3 to validate the plan.</p>
              ) : (
                <>
                  {conflicts.length > 0 && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-rose-800"><AlertTriangle className="h-4 w-4" /> Schedule conflict detected</p>
                      <ul className="mt-1.5 space-y-1 text-[11px] text-rose-800">
                        {conflicts.map((c, i) => <li key={i}>• {c.message}</li>)}
                      </ul>
                      <p className="mt-1.5 text-[11px] font-medium text-rose-800">Change your days or time, or select a different mode. Conflicting plans cannot be approved.</p>
                    </div>
                  )}
                  {exceptions.length > 0 && conflicts.length === 0 && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900"><Info className="h-4 w-4" /> Administrator exception required</p>
                      <ul className="mt-1.5 space-y-1 text-[11px] text-amber-900">
                        {exceptions.map((code) => <li key={code}>• {planErrorMessage(code)}</li>)}
                      </ul>
                      <p className="mt-1.5 text-[11px] text-amber-900">You can submit for review. Approval is only possible if an administrator grants the exception.</p>
                    </div>
                  )}
                  {errors.length > 0 && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                      <p className="text-xs font-bold text-rose-800">Please fix before submitting</p>
                      <ul className="mt-1.5 space-y-1 text-[11px] text-rose-800">
                        {errors.filter((e) => e !== "schedule_conflict").map((code) => <li key={code}>• {planErrorMessage(code)}</li>)}
                      </ul>
                    </div>
                  )}
                  {preview?.valid && conflicts.length === 0 && exceptions.length === 0 && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                      <p className="flex items-center gap-1.5 font-bold"><CheckCircle2 className="h-4 w-4" /> Schedule valid — no conflict detected</p>
                      <p className="mt-1">Weekly commitment: {Number(preview.computed.weekly_hours)} hours. {lessonChecklist ? "No mandatory live classes." : "Ready to submit for administrative approval."}</p>
                    </div>
                  )}
                </>
              )}
              <div className="flex flex-col gap-2">
                <Button
                  className="w-full bg-emerald-700 hover:bg-emerald-800"
                  disabled={!payload || submitting || previewing || !preview?.valid || conflicts.length > 0}
                  onClick={() => void submit()}
                >
                  {submitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                  {draft.supersedes_plan_id ? "Submit schedule change for approval" : resubmitting ? "Resubmit plan for approval" : "Submit plan for approval"}
                </Button>
                {(draft.program_id || draft.learning_mode) && (
                  <Button variant="ghost" className="w-full" onClick={resetDraft} disabled={submitting}>
                    <X className="mr-1 h-4 w-4" /> Clear form
                  </Button>
                )}
              </div>
              <p className="text-[11px] leading-5 text-slate-500">Submitting does not enrol you yet. Enrolment happens automatically in the correct {draft.learning_mode ? modeMeta(draft.learning_mode).short : "learning-mode"} student list once an administrator approves the plan.</p>
            </div>
          )}
        </div>
      </div>

      {!loading && plans.length === 0 && (
        <EmptyState icon={GraduationCap} title="No training plan submitted yet" hint="Choose a course and learning mode above to create your first plan." />
      )}

      <Dialog open={!!historyFor} onOpenChange={(open) => !open && setHistoryFor(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Schedule history</DialogTitle>
            <DialogDescription>{historyFor ? `${programTitle(historyFor.program_id)} — ${modeLabel(historyFor.learning_mode)}` : ""}</DialogDescription>
          </DialogHeader>
          {historyBusy ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-emerald-700" /></div>
          ) : historyRows.length === 0 ? (
            <p className="text-sm text-slate-500">No history recorded yet.</p>
          ) : (
            <ol className="space-y-2">
              {historyRows.map((h) => (
                <li key={h.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold text-slate-800">{statusLabel(h.action) !== h.action ? statusLabel(h.action) : h.action}</span>
                    <span className="text-slate-500">{prettyDateTime(h.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-slate-500">By {h.actor}</p>
                  {h.note && <p className="mt-1 text-slate-700">{h.note}</p>}
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ----------------------------- sub-controls ----------------------------- */

function SessionPicker({ value, onChange, accent = "emerald" }: { value: string; onChange: (s: TrainingSession) => void; accent?: "emerald" | "amber" }) {
  return (
    <div className="space-y-2">
      <Label>Session time (WAT)</Label>
      <div className="grid gap-2 sm:grid-cols-3">
        {ONLINE_SESSIONS.map((s) => {
          const active = value === s.value;
          return (
            <button
              type="button"
              key={s.value}
              onClick={() => onChange(s.value)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition",
                active
                  ? accent === "amber" ? "border-amber-500 bg-amber-50 ring-2 ring-amber-500/25" : "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20"
                  : "border-slate-200 bg-white hover:border-emerald-400",
              )}
            >
              <p className="text-sm font-semibold text-slate-900">{s.label}</p>
              <p className="text-[11px] text-slate-500">{s.time}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SitePicker({ sites, value, onChange, label }: { sites: TrainingSite[]; value: string; onChange: (id: string) => void; label: string }) {
  const open = sites.filter((s) => s.active);
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {sites.map((s) => {
          const active = value === s.id;
          return (
            <button
              type="button"
              key={s.id}
              disabled={!s.active}
              onClick={() => onChange(s.id)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition",
                active ? "border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-600/20" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400",
                !s.active && "cursor-not-allowed border-dashed bg-slate-50 text-slate-400 hover:border-slate-200",
              )}
            >
              <span className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0" /> {s.name}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", s.active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700")}>{s.active ? "Open" : "Closed"}</span>
            </button>
          );
        })}
      </div>
      {open.length === 0 && <p className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800">Both training sites are currently closed. Contact the administrator to reopen a site.</p>}
      <p className="text-[11px] text-slate-500">Closed sites cannot be selected. Administrators manage site availability.</p>
    </div>
  );
}

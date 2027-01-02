import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  History,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { Button } from "@/aoh/components/ui/button";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { EmptyState, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import WeeklyTimetable, { type TimetableEntry } from "./WeeklyTimetable";
import {
  BLENDED_PHYSICAL,
  DAY_NAMES,
  MODE_CARDS,
  ONSITE_DAY,
  daysLabel,
  modeLabel,
  modeMeta,
  planErrorMessage,
  planErrorText,
  prettyDate,
  prettyDateTime,
  sessionLabel,
  statusLabel,
  statusTone,
  timetableView,
  trainingPlansApi,
  type CohortRosterRow,
  type LearningMode,
  type ModeCohort,
  type SelfPacedRow,
  type TrainingPlan,
  type TrainingPlanHistoryEvent,
  type TrainingSite,
} from "@/aoh/lib/trainingPlans";

type AdminTab = "review" | "plans" | "lists" | "conflicts" | "sites" | "timetable";

const TABS: { key: AdminTab; label: string }[] = [
  { key: "review", label: "Pending review" },
  { key: "plans", label: "All plans & history" },
  { key: "lists", label: "Mode student lists" },
  { key: "conflicts", label: "Conflict monitor" },
  { key: "sites", label: "Site management" },
  { key: "timetable", label: "Weekly timetable" },
];

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function overlap(a: { day_of_week: number; starts_at: string; ends_at: string }, b: { day_of_week: number; starts_at: string; ends_at: string }): boolean {
  return a.day_of_week === b.day_of_week && toMinutes(a.starts_at) < toMinutes(b.ends_at) && toMinutes(b.starts_at) < toMinutes(a.ends_at);
}

interface ConflictRow {
  studentId: string;
  studentName: string;
  a: TrainingPlan;
  b: TrainingPlan;
  day: string;
  time: string;
}

type ModeStudentListRow = {
  key: string;
  studentId: string;
  name: string;
  email: string;
  code: string;
  courses: string[];
  date: string;
  sources: string[];
};

type ModeListAccumulator = ModeStudentListRow & { dateMs: number };

function scanApproved(plans: TrainingPlan[], nameOf: (id: string) => string, titleOf: (id: string) => string): ConflictRow[] {
  const rows: ConflictRow[] = [];
  const approved = plans.filter((p) => p.status === "approved");
  for (let i = 0; i < approved.length; i++) {
    for (let j = i + 1; j < approved.length; j++) {
      const a = approved[i];
      const b = approved[j];
      if (a.student_id !== b.student_id) continue;
      for (const sa of timetableView(a)) {
        for (const sb of timetableView(b)) {
          if (overlap(sa, sb)) {
            rows.push({
              studentId: a.student_id,
              studentName: nameOf(a.student_id),
              a,
              b,
              day: DAY_NAMES[sa.day_of_week],
              time: `${sa.starts_at}–${sa.ends_at}`,
            });
          }
        }
      }
    }
  }
  return rows.map((r) => ({ ...r, aTitle: titleOf(r.a.program_id), bTitle: titleOf(r.b.program_id) })) as ConflictRow[];
}

function needsException(plan: Pick<TrainingPlan, "learning_mode" | "residential_location">): boolean {
  return plan.learning_mode === "blended" && plan.residential_location !== "Monrovia" && plan.residential_location !== "BoysTown";
}

/** Admin / staff training-plan board. Pass readOnly for instructor & registrar views. */
export default function TrainingPlanAdmin({
  readOnly = false,
  canManageSites = !readOnly,
  title = "Training Plan Management",
  subtitle = "Review student training plans, monitor conflicts, manage training sites and see the four learning-mode student lists.",
}: {
  readOnly?: boolean;
  canManageSites?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const { state, refresh } = useApp();
  const [tab, setTab] = useState<AdminTab>("review");
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [sites, setSites] = useState<TrainingSite[]>([]);
  const [modeCohorts, setModeCohorts] = useState<ModeCohort[]>([]);
  const [roster, setRoster] = useState<CohortRosterRow[]>([]);
  const [selfPaced, setSelfPaced] = useState<SelfPacedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [siteBusy, setSiteBusy] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [listMode, setListMode] = useState<LearningMode>("online");
  const [historyFor, setHistoryFor] = useState<TrainingPlan | null>(null);
  const [historyRows, setHistoryRows] = useState<TrainingPlanHistoryEvent[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [cancelFor, setCancelFor] = useState<TrainingPlan | null>(null);
  const [cancelNote, setCancelNote] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [planRows, siteRows, cohorts, spRows] = await Promise.all([
        trainingPlansApi.allPlans(),
        trainingPlansApi.sites(),
        trainingPlansApi.modeCohorts().catch(() => [] as ModeCohort[]),
        trainingPlansApi.selfPacedRoster().catch(() => [] as SelfPacedRow[]),
      ]);
      const rosterRows = await trainingPlansApi.cohortRoster(cohorts.map((c) => c.id)).catch(() => [] as CohortRosterRow[]);
      setPlans(planRows); setSites(siteRows); setModeCohorts(cohorts); setRoster(rosterRows); setSelfPaced(spRows);
      if (!readOnly) void trainingPlansApi.notifyApproaching().catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [readOnly]);

  useEffect(() => { void load(); }, [load]);

  const userOf = useCallback((id: string) => state.users.find((u) => u.id === id), [state.users]);
  const nameOf = useCallback((id: string) => userOf(id)?.name ?? "Student", [userOf]);
  const studentCode = useCallback((id: string) => { const u = userOf(id); return u?.accountNumber || id.slice(0, 8); }, [userOf]);
  const titleOf = useCallback((id: string) => state.programs.find((p) => p.id === id)?.title ?? "Course", [state.programs]);
  const siteName = useCallback((id: string | null) => (id ? sites.find((s) => s.id === id)?.name ?? "Training site" : "—"), [sites]);

  const pending = useMemo(() => plans.filter((p) => p.status === "submitted").sort((a, b) => a.submitted_at.localeCompare(b.submitted_at)), [plans]);
  const approvedPlans = useMemo(() => plans.filter((p) => p.status === "approved"), [plans]);
  const conflicts = useMemo(() => scanApproved(plans, nameOf, titleOf), [plans, nameOf, titleOf]);

  const conflictsFor = useCallback((plan: TrainingPlan): string[] => {
    const out: string[] = [];
    const mine = timetableView(plan);
    for (const other of approvedPlans) {
      if (other.student_id !== plan.student_id || other.id === plan.id || other.id === plan.supersedes_plan_id) continue;
      for (const a of mine) {
        for (const b of timetableView(other)) {
          if (overlap(a, b)) out.push(`${titleOf(other.program_id)} (${modeLabel(other.learning_mode)}) — ${DAY_NAMES[a.day_of_week]} ${a.starts_at}–${a.ends_at}`);
        }
      }
    }
    return [...new Set(out)];
  }, [approvedPlans, titleOf]);

  const act = async (plan: TrainingPlan, decision: "approved" | "rejected" | "revision_requested", grantException = false) => {
    if (decision !== "approved" && !(notes[plan.id] ?? "").trim()) {
      toast.error(planErrorMessage("review_note_required"));
      return;
    }
    if (grantException && !(notes[plan.id] ?? "").trim()) {
      toast.error(planErrorMessage("exception_reason_required"));
      return;
    }
    setBusyId(plan.id);
    try {
      const result = await trainingPlansApi.review(plan.id, decision, (notes[plan.id] ?? "").trim(), grantException);
      if (!result.ok) {
        if (result.errors?.includes("schedule_conflict") && result.conflicts?.length) {
          toast.error("Conflict: " + result.conflicts.map((c) => c.message).join(" "));
        } else {
          toast.error(planErrorText(result.errors) || "The review could not be saved.");
        }
        await load();
        return;
      }
      const label = decision === "approved" ? (plan.supersedes_plan_id ? "Schedule change approved. Previous schedule replaced and student enrolled automatically." : "Plan approved. Student enrolled automatically in the learning-mode student list.") : decision === "rejected" ? "Plan rejected and removed from history. No history was kept." : "Correction requested. The student has been notified.";
      toast.success(label);
      setNotes((n) => { const next = { ...n }; delete next[plan.id]; return next; });
      await load();
      void refresh?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const cancelApprovedPlan = async () => {
    if (!cancelFor) return;
    setCancelBusy(true);
    try {
      const result = await trainingPlansApi.cancel(cancelFor.id, cancelNote.trim());
      if (!result.ok) {
        toast.error(planErrorText(result.errors) || "The plan could not be cancelled.");
        await load();
        return;
      }
      toast.success("Plan cancelled. Its history and notifications were removed. The student can now submit a new plan for this course.");
      setCancelFor(null);
      setCancelNote("");
      await load();
      void refresh?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setCancelBusy(false);
    }
  };

  const toggleSite = async (site: TrainingSite) => {
    setSiteBusy(site.id);
    try {
      await trainingPlansApi.setSiteAvailability(site.id, !site.active);
      toast.success(`${site.name} is now ${!site.active ? "open for selection" : "closed for selection"}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSiteBusy(null);
    }
  };

  const openHistory = async (plan: TrainingPlan) => {
    setHistoryFor(plan); setHistoryRows([]); setHistoryBusy(true);
    try { setHistoryRows(await trainingPlansApi.history(plan.id)); }
    catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setHistoryBusy(false); }
  };

  const filteredPlans = plans.filter((p) => statusFilter === "all" || p.status === statusFilter);

  /* ------------------------- mode student lists ------------------------- */
  const modeLists = useMemo<Record<LearningMode, ModeStudentListRow[]>>(() => {
    const maps: Record<LearningMode, Map<string, ModeListAccumulator>> = {
      online: new Map(),
      blended: new Map(),
      onsite: new Map(),
      self_paced: new Map(),
    };
    const add = (mode: LearningMode, studentId: string, course: string, date: string | null, source: string) => {
      const user = userOf(studentId);
      const email = (user?.email ?? "").trim();
      // One student = one email = one row in every mode list, even with many courses.
      const key = email.toLowerCase() || studentId;
      const map = maps[mode];
      const dateMs = date ? Date.parse(date) || 0 : 0;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key: `${mode}:${key}`,
          studentId,
          name: nameOf(studentId),
          email,
          code: studentCode(studentId),
          courses: [course],
          date: date ?? "",
          dateMs,
          sources: [source],
        });
        return;
      }
      if (!existing.courses.includes(course)) existing.courses.push(course);
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (dateMs > existing.dateMs) {
        existing.dateMs = dateMs;
        existing.date = date ?? "";
      }
    };
    for (const r of roster) {
      const cohort = modeCohorts.find((c) => c.id === r.cohort_id);
      if (!cohort?.learning_mode) continue;
      add(
        cohort.learning_mode,
        r.student_id,
        titleOf(cohort.program_id),
        r.enrolled_at,
        r.enrollment_source === "training_plan" ? "Auto-enrolled on approval" : r.enrollment_source || "Enrolled",
      );
    }
    for (const r of selfPaced) {
      if (r.status !== "active") continue;
      add("self_paced", r.user_id, titleOf(r.program_id), r.approved_at ?? r.selected_at, "Self-Paced Student List");
    }
    const out = {} as Record<LearningMode, ModeStudentListRow[]>;
    for (const m of MODE_CARDS) {
      out[m.mode] = [...maps[m.mode].values()]
        .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email))
        .map((row) => ({
          key: row.key,
          studentId: row.studentId,
          name: row.name,
          email: row.email,
          code: row.code,
          courses: row.courses,
          date: row.date,
          sources: row.sources,
        }));
    }
    return out;
  }, [roster, selfPaced, modeCohorts, nameOf, studentCode, titleOf, userOf]);
  const listRows = modeLists[listMode];

  /* ------------------------- weekly timetable ------------------------- */
  const timetableSlots: TimetableEntry[] = useMemo(
    () =>
      approvedPlans.flatMap((p) =>
        timetableView(p).map((s) => ({ ...s, course: `${titleOf(p.program_id)} — ${nameOf(p.student_id)}`, mode: p.learning_mode })),
      ),
    [approvedPlans, titleOf, nameOf],
  );

  const pendingBadge = pending.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="mt-0.5 max-w-3xl text-sm text-slate-500">{subtitle}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />} Refresh
        </Button>
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {TABS.filter((t) => t.key !== "sites" || !readOnly || true).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              tab === t.key ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {t.label}
            {t.key === "review" && pendingBadge > 0 && (
              <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", tab === t.key ? "bg-white/20 text-white" : "bg-amber-100 text-amber-900")}>{pendingBadge}</span>
            )}
            {t.key === "conflicts" && conflicts.length > 0 && (
              <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">{conflicts.length}</span>
            )}
          </button>
        ))}
      </div>

      {loading && plans.length === 0 ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>
      ) : tab === "review" ? (
        /* ------------------------------ REVIEW ------------------------------ */
        pending.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No training plans awaiting review" hint="New student submissions appear here and notify administrators." />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {pending.map((p) => {
              const planConflicts = conflictsFor(p);
              const exception = needsException(p);
              const note = notes[p.id] ?? "";
              const busy = busyId === p.id;
              const student = userOf(p.student_id);
              const meta = modeMeta(p.learning_mode);
              return (
                <div key={p.id} className={cn(panelClass, "flex flex-col overflow-hidden")}>
                  <div className={cn("flex flex-wrap items-start justify-between gap-2 bg-gradient-to-r px-4 py-3", meta.accent)}>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider opacity-90">{meta.short}{p.supersedes_plan_id ? " · Schedule change" : ""}</p>
                      <h3 className="text-base font-bold leading-tight">{titleOf(p.program_id)}</h3>
                      <p className="mt-0.5 text-xs opacity-90">{nameOf(p.student_id)} · ID {studentCode(p.student_id)}</p>
                    </div>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", statusTone(p.status))}>{statusLabel(p.status)}</span>
                  </div>
                  <div className="flex-1 space-y-3 p-4">
                    {p.supersedes_plan_id && (
                      <p className="rounded-lg bg-violet-50 p-2 text-[11px] text-violet-900">Revision of an approved plan. The existing approved schedule stays active until this revision is approved.</p>
                    )}
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs sm:grid-cols-3">
                      <Info label="Learning mode" value={modeLabel(p.learning_mode)} />
                      <Info label="Residential location" value={p.residential_location} />
                      <Info label="Training site" value={p.training_site_id ? siteName(p.training_site_id) : "Not applicable"} />
                      <Info label="Training days" value={daysLabel(p.training_days)} />
                      <Info label="Online session" value={p.session ? sessionLabel(p.session) : "None (on-site only)"} />
                      <Info label="Physical attendance" value={p.physical_required ? (p.learning_mode === "blended" ? `Friday ${BLENDED_PHYSICAL.time}` : `Saturday ${ONSITE_DAY.time}`) : "Not required"} />
                      <Info label="Weekly commitment" value={`${Number(p.weekly_hours)} hours`} />
                      <Info label="Proposed start" value={prettyDate(p.proposed_start_date)} />
                      <Info label="Commitment confirmed" value={p.commitment_confirmed ? "Yes" : "No"} />
                      <Info label="Student email" value={student?.email ?? "—"} />
                      <Info label="Submitted" value={prettyDateTime(p.submitted_at)} />
                    </dl>

                    <WeeklyTimetable slots={timetableView(p).map((s) => ({ ...s, course: titleOf(p.program_id), mode: p.learning_mode }))} />

                    {(planConflicts.length > 0 || exception) && (
                      <div className="space-y-2">
                        {planConflicts.length > 0 && (
                          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
                            <p className="flex items-center gap-1.5 font-bold"><ShieldAlert className="h-4 w-4" /> Schedule conflict with an approved plan</p>
                            <ul className="mt-1 space-y-0.5">{planConflicts.map((c, i) => <li key={i}>• Overlaps {c}</li>)}</ul>
                            <p className="mt-1">Approval is blocked. Reject or request a correction.</p>
                          </div>
                        )}
                        {exception && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                            <p className="flex items-center gap-1.5 font-bold"><AlertTriangle className="h-4 w-4" /> Blended location exception required</p>
                            <p className="mt-1">Student residence is {p.residential_location}, outside Monrovia / BoysTown. Approve only if you authorise an exception; add the reason in the note.</p>
                          </div>
                        )}
                      </div>
                    )}

                    {readOnly ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">Waiting for administrator review. Only administrators with approval permission can approve, reject or request corrections.</p>
                    ) : (
                      <div className="space-y-2">
                        <label className="block text-xs font-semibold text-slate-700">Review note / reason <span className="font-normal text-slate-400">(required for reject, correction and exception)</span></label>
                        <Textarea rows={2} value={note} placeholder="Write the reason or instruction for the student…" onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))} />
                        <div className="flex flex-wrap gap-2">
                          {exception ? (
                            <Button size="sm" className="bg-amber-500 text-slate-900 hover:bg-amber-400" disabled={busy || planConflicts.length > 0 || !note.trim()} onClick={() => void act(p, "approved", true)}>
                              {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="mr-1 h-3.5 w-3.5" />} Grant exception &amp; approve
                            </Button>
                          ) : (
                            <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={busy || planConflicts.length > 0} onClick={() => void act(p, "approved")}>
                              {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1 h-3.5 w-3.5" />} Approve &amp; enrol
                            </Button>
                          )}
                          <Button size="sm" variant="outline" disabled={busy || !note.trim()} onClick={() => void act(p, "revision_requested")}>Request correction</Button>
                          <Button size="sm" variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50" disabled={busy || !note.trim()} onClick={() => void act(p, "rejected")}>Reject</Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === "plans" ? (
        /* --------------------------- ALL PLANS --------------------------- */
        <div className={cn(panelClass, "p-4")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{filteredPlans.length} plan{filteredPlans.length === 1 ? "" : "s"}</p>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8 w-48 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="submitted">Pending approval</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="revision_requested">Correction requested</SelectItem>
                <SelectItem value="superseded">Replaced (history)</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {filteredPlans.length === 0 ? (
            <div className="py-8"><EmptyState icon={ClipboardList} title="No training plans match this filter" /></div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-2 py-2">Student</th><th className="px-2 py-2">Course</th><th className="px-2 py-2">Mode</th><th className="px-2 py-2">Days &amp; time</th><th className="px-2 py-2">Site</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Reviewed</th><th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {filteredPlans.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 align-top">
                      <td className="px-2 py-2"><p className="font-semibold text-slate-800">{nameOf(p.student_id)}</p><p className="text-slate-500">ID {studentCode(p.student_id)}</p></td>
                      <td className="px-2 py-2 text-slate-700">{titleOf(p.program_id)}{p.supersedes_plan_id && <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-800">revision</span>}</td>
                      <td className="px-2 py-2 text-slate-700">{modeLabel(p.learning_mode)}</td>
                      <td className="px-2 py-2 text-slate-700">{daysLabel(p.training_days)}{p.session ? ` · ${sessionLabel(p.session)}` : ""}<p className="text-slate-500">Start {prettyDate(p.proposed_start_date)} · {Number(p.weekly_hours)} h/week</p></td>
                      <td className="px-2 py-2 text-slate-700">{p.training_site_id ? siteName(p.training_site_id) : "—"}</td>
                      <td className="px-2 py-2"><span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", statusTone(p.status))}>{statusLabel(p.status)}</span>{p.exception_granted && <p className="mt-1 text-[10px] text-amber-800">Exception granted</p>}</td>
                      <td className="px-2 py-2 text-slate-600">{p.reviewed_at ? <>{prettyDateTime(p.reviewed_at)}<p className="text-slate-500">by {nameOf(p.reviewed_by ?? "")}</p></> : "—"}{p.revision_note && <p className="mt-1 max-w-[180px] text-slate-500">Note: {p.revision_note}</p>}</td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => void openHistory(p)}><History className="mr-1 h-3.5 w-3.5" /> History</Button>
                          {!readOnly && p.status === "approved" && (
                            <Button size="sm" variant="ghost" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => { setCancelFor(p); setCancelNote(""); }}>
                              <Trash2 className="mr-1 h-3.5 w-3.5" /> Cancel
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === "lists" ? (
        /* --------------------------- MODE LISTS --------------------------- */
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {MODE_CARDS.map((m) => {
              const count = modeLists[m.mode].length;
              const active = listMode === m.mode;
              return (
                <button key={m.mode} type="button" onClick={() => setListMode(m.mode)}
                  className={cn("overflow-hidden rounded-2xl border text-left transition", active ? cn("border-transparent shadow-md ring-2", m.ring) : "border-slate-200 bg-white hover:shadow-sm")}>
                  <div className={cn("bg-gradient-to-r px-3 py-2", m.accent)}>
                    <p className="text-[10px] font-bold uppercase tracking-wider opacity-90">{m.badge}</p>
                    <p className="text-sm font-bold leading-snug">{m.short} Student List</p>
                  </div>
                  <p className="px-3 py-2 text-xs text-slate-600"><span className="text-lg font-bold text-slate-900">{count}</span> active student{count === 1 ? "" : "s"}</p>
                </button>
              );
            })}
          </div>
          <div className={cn(panelClass, "p-4")}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Users className="h-4 w-4 text-emerald-700" /> {modeMeta(listMode).short} Student List <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{listRows.length}</span></h3>
            <p className="mt-1 text-xs text-slate-500">One row per student email. A student in several courses appears once, with all courses listed. Students are added automatically when an administrator approves their training plan. Pending, rejected and superseded plans never appear here.</p>
            {listRows.length === 0 ? (
              <div className="mt-4"><EmptyState icon={Users} title={`No active students in the ${modeMeta(listMode).short} Student List yet`} hint="Approved plans for this learning mode will enrol students here automatically." /></div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-2 py-2">Student</th><th className="px-2 py-2">Email</th><th className="px-2 py-2">Student ID</th><th className="px-2 py-2">Courses</th><th className="px-2 py-2">Enrolled</th><th className="px-2 py-2">Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listRows.map((r) => (
                      <tr key={r.key} className="border-b border-slate-100">
                        <td className="px-2 py-2 font-semibold text-slate-800">{r.name}</td>
                        <td className="px-2 py-2 break-all text-slate-600">{r.email || "—"}</td>
                        <td className="px-2 py-2 text-slate-600">{r.code}</td>
                        <td className="px-2 py-2 text-slate-700">{r.courses.join(", ")}</td>
                        <td className="px-2 py-2 text-slate-600">{r.date ? prettyDateTime(r.date) : "—"}</td>
                        <td className="px-2 py-2 text-slate-600">{r.sources.join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : tab === "conflicts" ? (
        /* ------------------------- CONFLICT MONITOR ------------------------- */
        <div className="space-y-4">
          {conflicts.length === 0 ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div><p className="font-semibold">No overlapping approved schedules</p><p className="mt-0.5 text-xs">All approved training plans across every student are free of day and time overlaps.</p></div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">Approved schedule overlaps were detected. Contact the students to request a schedule change.</p>
              {conflicts.map((c, i) => (
                <div key={i} className={cn(panelClass, "flex flex-wrap items-start justify-between gap-3 p-4")}>
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-rose-800"><ShieldAlert className="h-4 w-4" /> {c.studentName} ({c.studentId === c.a.student_id ? studentCode(c.studentId) : ""}) — {c.day} {c.time}</p>
                    <p className="mt-1 text-xs text-slate-700">{titleOf(c.a.program_id)} ({modeLabel(c.a.learning_mode)}) <span className="font-semibold text-rose-700">overlaps</span> {titleOf(c.b.program_id)} ({modeLabel(c.b.learning_mode)})</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => void openHistory(c.a)}>Plan A</Button>
                    <Button size="sm" variant="ghost" onClick={() => void openHistory(c.b)}>Plan B</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {pending.filter((p) => conflictsFor(p).length > 0).length > 0 && (
            <div className={cn(panelClass, "p-4")}>
              <h3 className="text-sm font-semibold text-slate-900">Pending plans that currently overlap an approved plan</h3>
              <ul className="mt-2 space-y-2 text-xs">
                {pending.filter((p) => conflictsFor(p).length > 0).map((p) => (
                  <li key={p.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                    <span className="font-semibold">{nameOf(p.student_id)}</span> — {titleOf(p.program_id)} ({modeLabel(p.learning_mode)}): {conflictsFor(p).join("; ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : tab === "sites" ? (
        /* ------------------------- SITE MANAGEMENT ------------------------- */
        <div className="grid gap-4 sm:grid-cols-2">
          {sites.map((s) => (
            <div key={s.id} className={cn(panelClass, "p-4")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><Building2 className="h-4 w-4 text-emerald-700" /> {s.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3.5 w-3.5" /> {s.town}, Liberia</p>
                </div>
                <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase", s.active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700")}>{s.active ? "Open" : "Closed"}</span>
              </div>
              <p className="mt-3 text-xs text-slate-600">{s.active ? "Students can select this site for On-Site (Saturday) and Blended (Friday) physical training." : "Students cannot select this site. Existing approved plans are not changed."}</p>
              {canManageSites && (
                <Button size="sm" className={cn("mt-3", s.active ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-700 hover:bg-emerald-800")} disabled={siteBusy === s.id} onClick={() => void toggleSite(s)}>
                  {siteBusy === s.id && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  {s.active ? "Close site for selection" : "Reopen site for selection"}
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        /* ------------------------- WEEKLY TIMETABLE ------------------------- */
        <div className={cn(panelClass, "space-y-3 p-4")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><CalendarClock className="h-4 w-4 text-emerald-700" /> Weekly timetable — all approved plans</h3>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">{approvedPlans.length} approved plan{approvedPlans.length === 1 ? "" : "s"}</span>
          </div>
          <WeeklyTimetable slots={timetableSlots} emptyHint="No approved training plans yet. Approved sessions appear here for every mode." />
          <p className="text-[11px] text-slate-500">Green = online cohort session · Gold = physical/on-site session · Slate = self-paced study block. All times WAT.</p>
        </div>
      )}

      <Dialog open={!!cancelFor} onOpenChange={(open) => { if (!open && !cancelBusy) { setCancelFor(null); setCancelNote(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel approved training plan?</DialogTitle>
            <DialogDescription>{cancelFor ? `${nameOf(cancelFor.student_id)} — ${titleOf(cancelFor.program_id)} (${modeLabel(cancelFor.learning_mode)})` : ""}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">This removes the student from the active student list for this course. The plan and all its history, notifications and fee enrolment for this course are removed permanently. The student can then submit a new plan for approval.</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Reason for the student (optional)</label>
              <Textarea rows={3} className="mt-1" value={cancelNote} onChange={(e) => setCancelNote(e.target.value)} placeholder="Explain why this plan is cancelled…" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={cancelBusy} onClick={() => { setCancelFor(null); setCancelNote(""); }}>Keep plan</Button>
              <Button size="sm" className="bg-rose-600 hover:bg-rose-700" disabled={cancelBusy} onClick={() => void cancelApprovedPlan()}>
                {cancelBusy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />} Cancel plan
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyFor} onOpenChange={(open) => !open && setHistoryFor(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Schedule revision history</DialogTitle>
            <DialogDescription>{historyFor ? `${nameOf(historyFor.student_id)} — ${titleOf(historyFor.program_id)} (${modeLabel(historyFor.learning_mode)})` : ""}</DialogDescription>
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

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="break-words font-medium text-slate-800">{value}</dd>
    </div>
  );
}

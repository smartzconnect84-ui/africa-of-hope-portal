import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  ArrowRightLeft,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Copy,
  Download,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { usePermission } from "@/aoh/hooks/usePermission";
import {
  academicApi,
  type CohortCategory,
  type CohortConfigStatus,
  type CohortFacilitator,
  type CohortProgressionMode,
  type CohortReleaseMode,
  type CohortSettings,
  type LearningUnit,
} from "@/aoh/lib/academics";
import {
  COHORT_STATUS_LABEL,
  COHORT_STATUS_STYLE,
  DEFAULT_COHORT_SETTINGS,
  PROGRESSION_MODE_META,
  RELEASE_MODE_META,
  COHORT_ARRANGEMENT_LABEL,
  cohortArrangementLabel,
  cohortArrangementMode,
  cohortLegacyCategory,
  settingsMap,
  toCohortSettings,
  type CohortArrangementMode,
} from "@/aoh/lib/cohorts";
import type { Cohort } from "@/aoh/types";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { EmptyState, SectionHeader, StatCard, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

const formatDate = (value?: string | null) => {
  if (!value) return "Not set";
  const d = new Date(value.length <= 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "Not scheduled";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

interface SettingsFormState {
  category: CohortCategory;
  status: CohortConfigStatus;
  capacity: string;
  registrationDeadline: string;
  weeklyRequirement: string;
  assessmentRequirements: string;
  completionCriteria: string;
  progressionMode: CohortProgressionMode;
  requiredCompletionPercent: string;
  releaseMode: CohortReleaseMode;
  releaseIntervalDays: string;
}

const formFromSettings = (s: CohortSettings): SettingsFormState => ({
  category: s.category ?? "online",
  status: s.status ?? "active",
  capacity: s.capacity != null ? String(s.capacity) : "",
  registrationDeadline: s.registration_deadline ?? "",
  weeklyRequirement: s.weekly_requirement ?? "",
  assessmentRequirements: s.assessment_requirements ?? "",
  completionCriteria: s.completion_criteria ?? "",
  progressionMode: s.progression_mode ?? "sequential_unit",
  requiredCompletionPercent: String(s.required_completion_percent ?? 100),
  releaseMode: s.release_mode ?? "manual",
  releaseIntervalDays: String(s.release_interval_days ?? 7),
});

const patchFromForm = (f: SettingsFormState) => ({
  category: f.category,
  status: f.status,
  capacity: f.capacity.trim() === "" ? null : Math.max(1, Math.round(Number(f.capacity) || 1)),
  registration_deadline: f.registrationDeadline || null,
  weekly_requirement: f.weeklyRequirement.trim(),
  assessment_requirements: f.assessmentRequirements.trim(),
  completion_criteria: f.completionCriteria.trim(),
  progression_mode: f.progressionMode,
  required_completion_percent: Math.max(0, Math.min(100, Number(f.requiredCompletionPercent) || 0)),
  release_mode: f.releaseMode,
  release_interval_days: Math.max(1, Math.min(90, Math.round(Number(f.releaseIntervalDays) || 7))),
});

/**
 * Full Cohort Management Centre: create and configure cohorts, assign lead
 * teachers and co-facilitators, manage the roster, clone a cohort with its
 * lessons/materials/assessments/rubrics, and automate weekly releases.
 */
export default function CohortManagementCentre() {
  const { state, currentUser, addCohort, updateCohort, refresh } = useApp();
  const canManage = usePermission("cohorts.manage");

  const [settings, setSettings] = useState<Record<string, CohortSettings>>({});
  const [facilitators, setFacilitators] = useState<CohortFacilitator[]>([]);
  const [units, setUnits] = useState<LearningUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CohortConfigStatus>("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [configDialog, setConfigDialog] = useState<{ open: boolean; cohort: Cohort | null }>({ open: false, cohort: null });
  const [rosterCohort, setRosterCohort] = useState<Cohort | null>(null);
  const [facilitatorCohort, setFacilitatorCohort] = useState<Cohort | null>(null);
  const [cloneCohortSource, setCloneCohortSource] = useState<Cohort | null>(null);
  const [releaseCohort, setReleaseCohort] = useState<Cohort | null>(null);

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError("");
    try {
      const [s, f, u] = await Promise.all([
        academicApi.cohortSettings(),
        academicApi.cohortFacilitators().catch(() => [] as CohortFacilitator[]),
        academicApi.units().catch(() => [] as LearningUnit[]),
      ]);
      setSettings(settingsMap(s));
      setFacilitators(f);
      setUnits(u);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load cohort management data.");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, reloadKey]);

  const reloadAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const [localOk, refreshed] = await Promise.all([load(), refresh(true)]);
      if (localOk && refreshed) toast.success("Cohorts refreshed.");
      else toast.error("Some cohort data could not be refreshed. Try again.");
    } finally {
      setRefreshing(false);
    }
  };

  const staffUsers = useMemo(
    () => state.users.filter((u) => u.role !== "Student" && u.status === "Active").sort((a, b) => a.name.localeCompare(b.name)),
    [state.users],
  );
  const studentUsers = useMemo(
    () => state.users.filter((u) => u.role === "Student").sort((a, b) => a.name.localeCompare(b.name)),
    [state.users],
  );
  const userName = useCallback((id?: string | null) => state.users.find((u) => u.id === id)?.name ?? "Unassigned", [state.users]);

  const myFacilitatorCohortIds = useMemo(
    () => new Set(facilitators.filter((f) => f.staff_id === currentUser?.id).map((f) => f.cohort_id)),
    [facilitators, currentUser?.id],
  );

  const scopedCohorts = useMemo(() => {
    if (!currentUser) return [];
    const all = [...state.cohorts].sort((a, b) => a.name.localeCompare(b.name));
    if (canManage) return all;
    return all.filter((c) => c.teacherId === currentUser.id || myFacilitatorCohortIds.has(c.id));
  }, [state.cohorts, canManage, currentUser, myFacilitatorCohortIds]);

  const visibleCohorts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedCohorts.filter((c) => {
      const s = settings[c.id] ?? toCohortSettings(c.id);
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      const program = state.programs.find((p) => p.id === c.programId);
      return [c.name, program?.title ?? "", userName(c.teacherId)].some((txt) => txt.toLowerCase().includes(q));
    });
  }, [scopedCohorts, settings, statusFilter, search, state.programs, userName]);

  const stats = useMemo(() => {
    const active = scopedCohorts.filter((c) => (settings[c.id]?.status ?? "active") === "active").length;
    const students = new Set(scopedCohorts.flatMap((c) => c.studentIds)).size;
    const scheduled = scopedCohorts.filter((c) => (settings[c.id]?.release_mode ?? "manual") === "scheduled").length;
    return { total: scopedCohorts.length, active, students, scheduled };
  }, [scopedCohorts, settings]);

  const settingsOf = (cohortId: string) => settings[cohortId] ?? toCohortSettings(cohortId);

  const saveSettings = async (cohortId: string, patch: Partial<Omit<CohortSettings, "cohort_id">>) => {
    const saved = await academicApi.saveCohortSettings(cohortId, patch);
    setSettings((prev) => ({ ...prev, [cohortId]: toCohortSettings(cohortId, saved) }));
    return saved;
  };

  const exportReport = () => {
    if (visibleCohorts.length === 0) { toast.info("There are no cohorts to export."); return; }
    const esc = (value: string | number | null | undefined) => {
      const text = value === null || value === undefined ? "" : String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const rows = visibleCohorts.map((cohort) => {
      const s = settingsOf(cohort.id);
      const program = state.programs.find((p) => p.id === cohort.programId);
      const cohortUnits = units.filter((u) => u.cohort_id === cohort.id && !u.archived_at);
      return [
        cohort.intakeName || cohort.name,
        cohort.intakeNumber || "",
        program?.title ?? "",
        cohortArrangementLabel(cohort.learningMode, s.category),
        COHORT_STATUS_LABEL[s.status],
        cohort.startDate,
        cohort.endDate,
        cohort.registrationDeadline || s.registration_deadline || "",
        userName(cohort.teacherId),
        cohort.studentIds.length,
        s.capacity ?? "",
        cohortUnits.filter((u) => !u.parent_id).length,
        s.progression_mode,
      ].map(esc).join(",");
    });
    const header = ["Intake", "Intake number", "Programme", "Learning mode", "Status", "Start date", "End date", "Registration deadline", "Instructor", "Enrolled", "Capacity", "Weeks", "Progression"].join(",");
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cohort-report.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    toast.success("Cohort report exported.");
  };

  if (!currentUser) return null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Cohort Management Centre"
        subtitle={canManage
          ? "Create cohorts, assign instructors and facilitators, manage rosters, clone cohorts and automate weekly releases."
          : "Your assigned cohorts, schedules and weekly release tools."}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void reloadAll()} disabled={loading || refreshing}>
              <RefreshCw className={cn("mr-1.5 h-4 w-4", (loading || refreshing) && "animate-spin")} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportReport}>
              <Download className="mr-1.5 h-4 w-4" /> Export report
            </Button>
            {canManage && (
              <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => setConfigDialog({ open: true, cohort: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Create cohort
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={GraduationCap} label="Cohorts" value={stats.total} hint={canManage ? "All cohorts" : "Assigned to you"} />
        <StatCard icon={CheckCircle2} label="Active" value={stats.active} hint="Open for learning" />
        <StatCard icon={Users} label="Enrolled students" value={stats.students} hint="Unique students" />
        <StatCard icon={CalendarClock} label="Weekly schedules" value={stats.scheduled} hint="Automated releases" tone="amber" />
      </div>

      <div className={cn(panelClass, "flex flex-col gap-2 p-3 sm:flex-row sm:items-center")}>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input aria-label="Search cohorts" className="pl-9" placeholder="Search by cohort, programme or instructor…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | CohortConfigStatus)}>
          <SelectTrigger className="w-full sm:w-52"><SelectValue placeholder="Filter status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {(["draft", "active", "suspended", "closed", "archived"] as CohortConfigStatus[]).map((s) => <SelectItem key={s} value={s}>{COHORT_STATUS_LABEL[s]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading && scopedCohorts.length === 0 && <div className={cn(panelClass, "p-10 text-center")}><Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-700" /></div>}

      {!loading && visibleCohorts.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title={scopedCohorts.length === 0 ? (canManage ? "No cohorts yet" : "No cohorts assigned to you") : "No cohorts match your filters"}
          hint={canManage ? "Create your first cohort to start scheduling lessons and enrolling students." : "Ask an administrator to assign you as lead instructor or facilitator."}
        />
      ) : (
        <div className="space-y-3">
          {visibleCohorts.map((cohort) => {
            const s = settingsOf(cohort.id);
            const program = state.programs.find((p) => p.id === cohort.programId);
            const cohortUnits = units.filter((u) => u.cohort_id === cohort.id && !u.archived_at);
            const rootUnits = cohortUnits.filter((u) => !u.parent_id).sort((a, b) => a.position - b.position);
            const facilitatorsHere = facilitators.filter((f) => f.cohort_id === cohort.id);
            const isLeadOrFacilitator = cohort.teacherId === currentUser.id || myFacilitatorCohortIds.has(cohort.id);
            const canSchedule = canManage || isLeadOrFacilitator;
            const capacityLabel = s.capacity ? `${cohort.studentIds.length}/${s.capacity}` : `${cohort.studentIds.length}`;
            return (
              <article key={cohort.id} className={cn(panelClass, "p-4 sm:p-5")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-bold text-emerald-950">{cohort.name}</h3>
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", COHORT_STATUS_STYLE[s.status])}>{COHORT_STATUS_LABEL[s.status]}</span>
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800">{cohortArrangementLabel(cohort.learningMode, s.category)}</span>
                      {s.cloned_from && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Cloned</span>}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {program?.title ?? "Programme"} · {formatDate(cohort.startDate)} – {formatDate(cohort.endDate)} · {cohort.room || "Room TBA"}
                    </p>
                    {(cohort.intakeName || cohort.intakeNumber || cohort.sessionSchedule || cohort.registrationDeadline) && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {cohort.intakeName ? `Intake: ${cohort.intakeName}` : ""}
                        {cohort.intakeNumber ? ` #${cohort.intakeNumber}` : ""}
                        {cohort.sessionSchedule ? ` · Schedule: ${cohort.sessionSchedule.replace("_", " ")}` : ""}
                        {cohort.registrationDeadline ? ` · Register by ${formatDate(cohort.registrationDeadline)}` : ""}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span><strong className="font-semibold text-slate-800">Instructor:</strong> {userName(cohort.teacherId)}</span>
                      <span><strong className="font-semibold text-slate-800">Students:</strong> {capacityLabel}</span>
                      <span><strong className="font-semibold text-slate-800">Progression:</strong> {PROGRESSION_MODE_META[s.progression_mode].label} ({s.required_completion_percent}%)</span>
                      <span><strong className="font-semibold text-slate-800">Release:</strong> {RELEASE_MODE_META[s.release_mode].label}{s.release_mode === "scheduled" ? ` (every ${s.release_interval_days} days)` : ""}</span>
                      <span><strong className="font-semibold text-slate-800">Weeks:</strong> {rootUnits.length} / lessons {cohortUnits.length}</span>
                      {facilitatorsHere.length > 0 && <span><strong className="font-semibold text-slate-800">Facilitators:</strong> {facilitatorsHere.map((f) => userName(f.staff_id)).join(", ")}</span>}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                  {canSchedule && (
                    <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setReleaseCohort(cohort)}>
                      <CalendarClock className="mr-1.5 h-3.5 w-3.5" /> Weekly releases
                    </Button>
                  )}
                  {canManage && (
                    <>
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setRosterCohort(cohort)}>
                        <Users className="mr-1.5 h-3.5 w-3.5" /> Manage students
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setFacilitatorCohort(cohort)}>
                        <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Facilitators
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setConfigDialog({ open: true, cohort })}>
                        <Settings2 className="mr-1.5 h-3.5 w-3.5" /> Configure
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setCloneCohortSource(cohort)}>
                        <Copy className="mr-1.5 h-3.5 w-3.5" /> Clone cohort
                      </Button>
                      {s.status !== "active" && s.status !== "archived" && (
                        <Button size="sm" variant="ghost" className="h-8 text-xs text-emerald-700" onClick={async () => {
                          try { await saveSettings(cohort.id, { status: "active" }); toast.success(`${cohort.name} is now active`); } catch (err) { toast.error(err instanceof Error ? err.message : "Could not update status"); }
                        }}><CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Activate</Button>
                      )}
                      {s.status !== "archived" && (
                        <Button size="sm" variant="ghost" className="h-8 text-xs text-slate-500" onClick={async () => {
                          if (!window.confirm(`Archive "${cohort.name}"? Students keep read-only access to records; the cohort leaves active lists.`)) return;
                          try { await saveSettings(cohort.id, { status: "archived", archived_at: new Date().toISOString() }); toast.success(`${cohort.name} archived`); } catch (err) { toast.error(err instanceof Error ? err.message : "Could not archive cohort"); }
                        }}><Archive className="mr-1.5 h-3.5 w-3.5" /> Archive</Button>
                      )}
                      {s.status === "suspended" && (
                        <Button size="sm" variant="ghost" className="h-8 text-xs text-amber-700" onClick={async () => {
                          try { await saveSettings(cohort.id, { status: "closed" }); toast.success(`${cohort.name} closed`); } catch (err) { toast.error(err instanceof Error ? err.message : "Could not close cohort"); }
                        }}>Close</Button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {configDialog.open && (
        <CohortConfigDialog
          key={configDialog.cohort?.id ?? "new"}
          cohort={configDialog.cohort}
          initial={configDialog.cohort ? settingsOf(configDialog.cohort.id) : null}
          programs={state.programs.map((p) => ({ id: p.id, title: p.title }))}
          staff={staffUsers.map((u) => ({ id: u.id, name: u.name, role: u.role }))}
          onClose={() => setConfigDialog({ open: false, cohort: null })}
          onSaved={async () => {
            setConfigDialog({ open: false, cohort: null });
            await refresh();
            setReloadKey((k) => k + 1);
          }}
          createCohort={async (payload) => {
            const errorMessage = await addCohort(payload);
            if (errorMessage) throw new Error(errorMessage);
            // addCohort does not return the new id; find the cohort just created.
            const { data, error: findError } = await academicApi.findCohortId(payload.name, payload.programId);
            if (findError || !data) throw new Error(findError ?? "Cohort was created but could not be reloaded. Refresh the page.");
            return data;
          }}
          updateCohortRecord={async (id, payload) => {
            const errorMessage = await updateCohort(id, payload);
            if (errorMessage) throw new Error(errorMessage);
          }}
          saveSettings={saveSettings}
        />
      )}

      {rosterCohort && (
        <RosterDialog
          cohort={rosterCohort}
          students={studentUsers.map((u) => ({ id: u.id, name: u.name, email: u.email }))}
          otherCohorts={state.cohorts.filter((c) => c.id !== rosterCohort.id).map((c) => ({ id: c.id, name: c.name }))}
          onClose={() => setRosterCohort(null)}
          onChanged={async () => { await refresh(); }}
        />
      )}

      {facilitatorCohort && (
        <FacilitatorsDialog
          cohort={facilitatorCohort}
          staff={staffUsers.map((u) => ({ id: u.id, name: u.name, role: u.role }))}
          facilitators={facilitators.filter((f) => f.cohort_id === facilitatorCohort.id)}
          currentUserId={currentUser.id}
          onClose={() => setFacilitatorCohort(null)}
          onChanged={(rows) => setFacilitators((prev) => [...prev.filter((f) => f.cohort_id !== facilitatorCohort.id), ...rows])}
        />
      )}

      {cloneCohortSource && (
        <CloneCohortDialog
          source={cloneCohortSource}
          sourceSettings={settingsOf(cloneCohortSource.id)}
          staff={staffUsers.map((u) => ({ id: u.id, name: u.name }))}
          onClose={() => setCloneCohortSource(null)}
          onCloned={async (newId) => {
            setCloneCohortSource(null);
            await refresh();
            setReloadKey((k) => k + 1);
            toast.success(`Cohort cloned. New cohort id: ${newId.slice(0, 8)}…`);
          }}
        />
      )}

      {releaseCohort && (
        <ReleasesDialog
          cohort={releaseCohort}
          settings={settingsOf(releaseCohort.id)}
          rootUnits={units.filter((u) => u.cohort_id === releaseCohort.id && !u.parent_id && !u.archived_at).sort((a, b) => a.position - b.position)}
          onClose={() => setReleaseCohort(null)}
          onScheduled={async () => {
            await refresh();
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ config dialog */

function CohortConfigDialog({
  cohort,
  initial,
  programs,
  staff,
  onClose,
  onSaved,
  createCohort,
  updateCohortRecord,
  saveSettings,
}: {
  cohort: Cohort | null;
  initial: CohortSettings | null;
  programs: { id: string; title: string }[];
  staff: { id: string; name: string; role: string }[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  createCohort: (payload: Omit<Cohort, "id">) => Promise<string>;
  updateCohortRecord: (id: string, payload: Partial<Omit<Cohort, "id">>) => Promise<void>;
  saveSettings: (cohortId: string, patch: Partial<Omit<CohortSettings, "cohort_id">>) => Promise<CohortSettings>;
}) {
  const base = initial ?? toCohortSettings("new");
  const [programId, setProgramId] = useState(cohort?.programId ?? "");
  const [name, setName] = useState(cohort?.name ?? "");
  const [teacherId, setTeacherId] = useState(cohort?.teacherId ?? "");
  const [startDate, setStartDate] = useState(cohort?.startDate ?? "");
  const [endDate, setEndDate] = useState(cohort?.endDate ?? "");
  const [room, setRoom] = useState(cohort?.room ?? "");
  const [intakeName, setIntakeName] = useState(cohort?.intakeName ?? "");
  const [intakeNumber, setIntakeNumber] = useState(cohort?.intakeNumber ?? "");
  const [sessionSchedule, setSessionSchedule] = useState(cohort?.sessionSchedule ?? "");
  const [form, setForm] = useState<SettingsFormState>(() => formFromSettings(base));
  const [arrangement, setArrangement] = useState<CohortArrangementMode>(() => cohortArrangementMode(cohort?.learningMode, base.category));
  const category = cohortLegacyCategory(arrangement);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof SettingsFormState>(key: K, value: SettingsFormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async () => {
    if (saving) return;
    if (!cohort) {
      if (!programId) { toast.error("Choose a programme for the new cohort."); return; }
      if (!name.trim()) { toast.error("Enter a cohort name."); return; }
      if (!startDate || !endDate) { toast.error("Set the cohort start and end dates."); return; }
      if (endDate < startDate) { toast.error("The end date must be on or after the start date."); return; }
    }
    setSaving(true);
    try {
      if (cohort) {
        await updateCohortRecord(cohort.id, {
          name: name.trim(),
          programId,
          teacherId,
          startDate,
          endDate,
          room: room.trim(),
          learningMode: arrangement,
          intakeName: intakeName.trim() || undefined,
          intakeNumber: intakeNumber.trim() || undefined,
          sessionSchedule: sessionSchedule || null,
          registrationDeadline: form.registrationDeadline || null,
        });
        await saveSettings(cohort.id, { ...patchFromForm(form), category });
        toast.success("Cohort settings saved.");
      } else {
        const newId = await createCohort({
          name: name.trim(),
          programId,
          teacherId,
          startDate,
          endDate,
          room: room.trim(),
          studentIds: [],
          learningMode: arrangement,
          intakeName: intakeName.trim() || undefined,
          intakeNumber: intakeNumber.trim() || undefined,
          sessionSchedule: sessionSchedule || null,
          registrationDeadline: form.registrationDeadline || null,
        });
        await saveSettings(newId, { ...patchFromForm(form), category });
        toast.success("Cohort created.");
      }
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the cohort.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-[min(44rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cohort ? `Configure: ${cohort.name}` : "Create cohort"}</DialogTitle>
          <DialogDescription>
            {cohort ? "Update cohort details, progression rules and release policy." : "Set up the cohort, instructor, dates and progression rules. You can add students and clone content afterwards."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-800">Cohort details</legend>
            <div className="sm:col-span-2">
              <Label htmlFor="cc-program">Programme</Label>
              <Select value={programId} onValueChange={setProgramId}>
                <SelectTrigger id="cc-program" className="mt-1"><SelectValue placeholder="Select programme" /></SelectTrigger>
                <SelectContent>{programs.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cc-name">Cohort name</Label>
              <Input id="cc-name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Digital Marketing — January 2027 Intake" maxLength={150} />
            </div>
            <div>
              <Label htmlFor="cc-intake-name">Intake name</Label>
              <Input id="cc-intake-name" className="mt-1" value={intakeName} onChange={(e) => setIntakeName(e.target.value)} placeholder="January 2027 Intake" maxLength={120} />
            </div>
            <div>
              <Label htmlFor="cc-intake-number">Intake number</Label>
              <Input id="cc-intake-number" className="mt-1" value={intakeNumber} onChange={(e) => setIntakeNumber(e.target.value)} placeholder="e.g. 2027-01" maxLength={30} />
            </div>
            <div>
              <Label htmlFor="cc-teacher">Lead instructor</Label>
              <Select value={teacherId || "__none__"} onValueChange={(v) => setTeacherId(v === "__none__" ? "" : v)}>
                <SelectTrigger id="cc-teacher" className="mt-1"><SelectValue placeholder="Select instructor" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Unassigned</SelectItem>
                  {staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {s.role}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="cc-room">Room / venue</Label>
              <Input id="cc-room" className="mt-1" value={room} onChange={(e) => setRoom(e.target.value)} placeholder="e.g. Lab 2 or Online" />
            </div>
            <div>
              <Label htmlFor="cc-start">Start date</Label>
              <Input id="cc-start" className="mt-1" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cc-end">End date</Label>
              <Input id="cc-end" className="mt-1" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cc-category">Learning arrangement</Label>
              <Select value={arrangement} onValueChange={(v) => setArrangement(v as CohortArrangementMode)}>
                <SelectTrigger id="cc-category" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(COHORT_ARRANGEMENT_LABEL) as CohortArrangementMode[]).map((m) => (
                    <SelectItem key={m} value={m}>{COHORT_ARRANGEMENT_LABEL[m]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="cc-status">Cohort status</Label>
              <Select value={form.status} onValueChange={(v) => set("status", v as CohortConfigStatus)}>
                <SelectTrigger id="cc-status" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(["draft", "active", "suspended", "closed", "archived"] as CohortConfigStatus[]).map((s) => <SelectItem key={s} value={s}>{COHORT_STATUS_LABEL[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="cc-capacity">Capacity</Label>
              <Input id="cc-capacity" className="mt-1" type="number" min={1} value={form.capacity} onChange={(e) => set("capacity", e.target.value)} placeholder="e.g. 30" />
            </div>
            <div>
              <Label htmlFor="cc-deadline">Registration deadline</Label>
              <Input id="cc-deadline" className="mt-1" type="date" value={form.registrationDeadline} onChange={(e) => set("registrationDeadline", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cc-session">Class schedule</Label>
              <Select value={sessionSchedule || "__none__"} onValueChange={(v) => setSessionSchedule(v === "__none__" ? "" : v as NonNullable<Cohort["sessionSchedule"]>)}>
                <SelectTrigger id="cc-session" className="mt-1"><SelectValue placeholder="Select schedule" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Not set</SelectItem>
                  <SelectItem value="morning">Morning</SelectItem>
                  <SelectItem value="afternoon">Afternoon</SelectItem>
                  <SelectItem value="evening">Evening</SelectItem>
                  <SelectItem value="full_day">Full day (on-site)</SelectItem>
                  <SelectItem value="flexible">Flexible / self-paced</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-emerald-800">Progression &amp; release policy</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="cc-progression">Progression mode</Label>
                <Select value={form.progressionMode} onValueChange={(v) => set("progressionMode", v as CohortProgressionMode)}>
                  <SelectTrigger id="cc-progression" className="mt-1 bg-white"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PROGRESSION_MODE_META) as CohortProgressionMode[]).map((mode) => <SelectItem key={mode} value={mode}>{PROGRESSION_MODE_META[mode].label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-[11px] text-slate-500">{PROGRESSION_MODE_META[form.progressionMode].description}</p>
              </div>
              <div>
                <Label htmlFor="cc-required">Required completion of earlier lessons (%)</Label>
                <Input id="cc-required" className="mt-1 bg-white" type="number" min={0} max={100} value={form.requiredCompletionPercent} onChange={(e) => set("requiredCompletionPercent", e.target.value)} disabled={form.progressionMode === "open"} />
                <p className="mt-1 text-[11px] text-slate-500">100% = must finish every earlier lesson (or week). Lower values unlock the next lesson sooner.</p>
              </div>
              <div>
                <Label htmlFor="cc-release">Release mode</Label>
                <Select value={form.releaseMode} onValueChange={(v) => set("releaseMode", v as CohortReleaseMode)}>
                  <SelectTrigger id="cc-release" className="mt-1 bg-white"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(RELEASE_MODE_META) as CohortReleaseMode[]).map((mode) => <SelectItem key={mode} value={mode}>{RELEASE_MODE_META[mode].label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-[11px] text-slate-500">{RELEASE_MODE_META[form.releaseMode].description}</p>
              </div>
              <div>
                <Label htmlFor="cc-interval">Weekly release interval (days)</Label>
                <Input id="cc-interval" className="mt-1 bg-white" type="number" min={1} max={90} value={form.releaseIntervalDays} onChange={(e) => set("releaseIntervalDays", e.target.value)} disabled={form.releaseMode !== "scheduled"} />
                <p className="mt-1 text-[11px] text-slate-500">Used by the Weekly releases tool. Default 7 days (one week per module).</p>
              </div>
            </div>
          </fieldset>

          <fieldset className="grid gap-3">
            <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-800">Requirements &amp; completion criteria</legend>
            <div>
              <Label htmlFor="cc-weekly">Weekly learning requirement</Label>
              <Textarea id="cc-weekly" className="mt-1" rows={2} value={form.weeklyRequirement} onChange={(e) => set("weeklyRequirement", e.target.value)} placeholder="e.g. Complete one module and its quiz each week." />
            </div>
            <div>
              <Label htmlFor="cc-assessment">Assessment requirements</Label>
              <Textarea id="cc-assessment" className="mt-1" rows={2} value={form.assessmentRequirements} onChange={(e) => set("assessmentRequirements", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cc-completion">Completion criteria</Label>
              <Textarea id="cc-completion" className="mt-1" rows={2} value={form.completionCriteria} onChange={(e) => set("completionCriteria", e.target.value)} />
            </div>
          </fieldset>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void submit()} disabled={saving}>
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
            {cohort ? "Save cohort" : "Create cohort"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ roster dialog */

function RosterDialog({
  cohort,
  students,
  otherCohorts = [],
  onClose,
  onChanged,
}: {
  cohort: Cohort;
  students: { id: string; name: string; email: string }[];
  otherCohorts?: { id: string; name: string }[];
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [enrolled, setEnrolled] = useState<string[]>(cohort.studentIds);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [transferStudentId, setTransferStudentId] = useState("");
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferring, setTransferring] = useState(false);
  const enrolledSet = useMemo(() => new Set(enrolled), [enrolled]);
  const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? "Student";
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => !enrolledSet.has(s.id) && (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))).slice(0, 40);
  }, [students, enrolledSet, query]);

  const add = async (id: string) => {
    setBusyId(id);
    try {
      await academicApi.enrollCohortStudent(cohort.id, id);
      setEnrolled((prev) => [...prev, id]);
      toast.success(`${nameOf(id)} enrolled in ${cohort.name}`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not enroll the student.");
    } finally { setBusyId(""); }
  };

  const remove = async (id: string) => {
    if (!window.confirm(`Remove ${nameOf(id)} from ${cohort.name}? Their learning records are kept.`)) return;
    setBusyId(id);
    try {
      await academicApi.removeCohortStudent(cohort.id, id);
      setEnrolled((prev) => prev.filter((x) => x !== id));
      toast.success(`${nameOf(id)} removed from the cohort`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the student.");
    } finally { setBusyId(""); }
  };

  const transfer = async () => {
    if (!transferStudentId || !transferTargetId) { toast.error("Choose a student and a destination cohort."); return; }
    const target = otherCohorts.find((c) => c.id === transferTargetId);
    if (!target) return;
    if (!window.confirm(`Transfer ${nameOf(transferStudentId)} from ${cohort.name} to ${target.name}? Learning records are kept.`)) return;
    setTransferring(true);
    try {
      await academicApi.enrollCohortStudent(target.id, transferStudentId);
      await academicApi.removeCohortStudent(cohort.id, transferStudentId);
      setEnrolled((prev) => prev.filter((x) => x !== transferStudentId));
      toast.success(`${nameOf(transferStudentId)} transferred to ${target.name}`);
      setTransferStudentId("");
      setTransferTargetId("");
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not transfer the student.");
    } finally {
      setTransferring(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-[min(40rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage students: {cohort.name}</DialogTitle>
          <DialogDescription>Enroll, transfer or remove students. Removing or transferring a student keeps their progress records.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <section>
            <h4 className="text-sm font-semibold text-slate-900">Enrolled students ({enrolled.length})</h4>
            {enrolled.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500">No students enrolled yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
                {enrolled.map((id) => (
                  <li key={id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-slate-800">{nameOf(id)}</span>
                    <Button size="sm" variant="ghost" className="h-7 text-rose-600" disabled={busyId === id} onClick={() => void remove(id)}><Trash2 className="mr-1 h-3.5 w-3.5" /> Remove</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h4 className="text-sm font-semibold text-slate-900">Add students</h4>
            <Input className="mt-2" placeholder="Search active students by name or email…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search students to enroll" />
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {candidates.length === 0 ? (
                <li className="px-1 py-2 text-xs text-slate-500">No matching students available.</li>
              ) : candidates.map((s) => (
                <li key={s.id} className="flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-800">{s.name}</span>
                    <span className="block truncate text-[11px] text-slate-500">{s.email}</span>
                  </span>
                  <Button size="sm" variant="outline" className="h-7" disabled={busyId === s.id} onClick={() => void add(s.id)}><Plus className="mr-1 h-3.5 w-3.5" /> Enroll</Button>
                </li>
              ))}
            </ul>
          </section>
          {otherCohorts.length > 0 && enrolled.length > 0 && (
            <section className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-emerald-950"><ArrowRightLeft className="h-4 w-4 text-emerald-700" /> Transfer a student to another cohort</h4>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <select aria-label="Student to transfer" value={transferStudentId} onChange={(e) => setTransferStudentId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">
                  <option value="">Choose student</option>
                  {enrolled.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
                </select>
                <select aria-label="Destination cohort" value={transferTargetId} onChange={(e) => setTransferTargetId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">
                  <option value="">Choose destination cohort</option>
                  {otherCohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <Button type="button" size="sm" variant="outline" className="mt-2 h-8 text-xs" disabled={transferring || !transferStudentId || !transferTargetId} onClick={() => void transfer()}>
                {transferring ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="mr-1 h-3.5 w-3.5" />} Transfer student
              </Button>
            </section>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ facilitators dialog */

function FacilitatorsDialog({
  cohort,
  staff,
  facilitators,
  currentUserId,
  onClose,
  onChanged,
}: {
  cohort: Cohort;
  staff: { id: string; name: string; role: string }[];
  facilitators: CohortFacilitator[];
  currentUserId: string;
  onClose: () => void;
  onChanged: (rows: CohortFacilitator[]) => void;
}) {
  const [rows, setRows] = useState<CohortFacilitator[]>(facilitators);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const assigned = useMemo(() => new Set([cohort.teacherId, ...rows.map((r) => r.staff_id)].filter(Boolean)), [rows, cohort.teacherId]);
  const available = staff.filter((s) => !assigned.has(s.id));
  const nameOf = (id: string) => staff.find((s) => s.id === id)?.name ?? "Staff member";

  const add = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await academicApi.addCohortFacilitator(cohort.id, selected, currentUserId);
      const next = [...rows, { cohort_id: cohort.id, staff_id: selected }];
      setRows(next);
      onChanged(next);
      toast.success(`${nameOf(selected)} added as co-facilitator`);
      setSelected("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add facilitator.");
    } finally { setBusy(false); }
  };

  const remove = async (staffId: string) => {
    setBusy(true);
    try {
      await academicApi.removeCohortFacilitator(cohort.id, staffId);
      const next = rows.filter((r) => r.staff_id !== staffId);
      setRows(next);
      onChanged(next);
      toast.success(`${nameOf(staffId)} removed from facilitators`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove facilitator.");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-[min(36rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Facilitators: {cohort.name}</DialogTitle>
          <DialogDescription>Co-facilitators get teacher access to this cohort (lessons, materials, assignments, grading and releases).</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Lead instructor</h4>
            <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{nameOf(cohort.teacherId)}</p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Co-facilitators ({rows.length})</h4>
            {rows.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500">No co-facilitators assigned.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
                {rows.map((row) => (
                  <li key={row.staff_id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-slate-800">{nameOf(row.staff_id)}</span>
                    <Button size="sm" variant="ghost" className="h-7 text-rose-600" disabled={busy} onClick={() => void remove(row.staff_id)}><Trash2 className="mr-1 h-3.5 w-3.5" /> Remove</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="min-w-0 flex-1">
              <Label htmlFor="fac-select" className="sr-only">Staff member</Label>
              <Select value={selected} onValueChange={setSelected}>
                <SelectTrigger id="fac-select"><SelectValue placeholder="Choose a staff member" /></SelectTrigger>
                <SelectContent>
                  {available.length === 0 ? <SelectItem value="__none__" disabled>All active staff are already assigned</SelectItem> : available.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {s.role}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={!selected || busy} onClick={() => void add()}><UserPlus className="mr-1.5 h-4 w-4" /> Add facilitator</Button>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ clone dialog */

function CloneCohortDialog({
  source,
  sourceSettings,
  staff,
  onClose,
  onCloned,
}: {
  source: Cohort;
  sourceSettings: CohortSettings;
  staff: { id: string; name: string }[];
  onClose: () => void;
  onCloned: (newId: string) => Promise<void> | void;
}) {
  const [name, setName] = useState(`${source.name} (Copy)`);
  const [startDate, setStartDate] = useState(source.startDate);
  const [endDate, setEndDate] = useState(source.endDate);
  const [teacherId, setTeacherId] = useState(source.teacherId);
  const [room, setRoom] = useState(source.room);
  const [capacity, setCapacity] = useState(sourceSettings.capacity ? String(sourceSettings.capacity) : "");
  const [saving, setSaving] = useState(false);
  const [resultId, setResultId] = useState("");

  const submit = async () => {
    if (saving) return;
    if (!name.trim()) { toast.error("Enter a name for the cloned cohort."); return; }
    if (startDate && endDate && endDate < startDate) { toast.error("The end date must be on or after the start date."); return; }
    setSaving(true);
    try {
      const newId = await academicApi.cloneCohort({
        sourceId: source.id,
        name: name.trim(),
        startDate: startDate || null,
        endDate: endDate || null,
        teacherId: teacherId || null,
        room: room || null,
        capacity: capacity.trim() === "" ? null : Math.max(1, Math.round(Number(capacity) || 1)),
      });
      setResultId(newId);
      toast.success(`Cloned "${source.name}" into "${name.trim()}". Students and submissions are not copied.`);
      await onCloned(newId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not clone this cohort.");
    } finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-[min(40rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Clone cohort: {source.name}</DialogTitle>
          <DialogDescription>
            Copies the weeks, lessons, reading content, materials, assignment briefs with rubrics, quizzes with questions, cohort settings and facilitators into a new draft cohort. Students, submissions, attempts and certificates are never copied.
          </DialogDescription>
        </DialogHeader>
        {resultId ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-bold">Cohort cloned successfully.</p>
            <p className="mt-1">The new cohort starts as a draft with no students. Open it from the list, assign students and schedule its weekly releases.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="clone-name">New cohort name</Label>
              <Input id="clone-name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} />
            </div>
            <div>
              <Label htmlFor="clone-start">Start date</Label>
              <Input id="clone-start" className="mt-1" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="clone-end">End date</Label>
              <Input id="clone-end" className="mt-1" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="clone-teacher">Lead instructor</Label>
              <Select value={teacherId || "__none__"} onValueChange={(v) => setTeacherId(v === "__none__" ? "" : v)}>
                <SelectTrigger id="clone-teacher" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Unassigned</SelectItem>
                  {staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="clone-capacity">Capacity</Label>
              <Input id="clone-capacity" className="mt-1" type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="e.g. 30" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="clone-room">Room / venue</Label>
              <Input id="clone-room" className="mt-1" value={room} onChange={(e) => setRoom(e.target.value)} />
            </div>
            <p className="sm:col-span-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Note: copied lessons keep their available-from dates. After cloning, use <strong>Weekly releases</strong> on the new cohort to re-date its weeks from the new start date.
            </p>
          </div>
        )}
        <DialogFooter>
          {resultId ? (
            <Button type="button" onClick={onClose} className="bg-emerald-700 hover:bg-emerald-800">Done</Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
              <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void submit()} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Copy className="mr-1.5 h-4 w-4" />} Clone cohort
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ releases dialog */

function ReleasesDialog({
  cohort,
  settings,
  rootUnits,
  onClose,
  onScheduled,
}: {
  cohort: Cohort;
  settings: CohortSettings;
  rootUnits: LearningUnit[];
  onClose: () => void;
  onScheduled: () => Promise<void> | void;
}) {
  const [firstRelease, setFirstRelease] = useState(cohort.startDate || new Date().toISOString().slice(0, 10));
  const [intervalDays, setIntervalDays] = useState(String(settings.release_interval_days ?? 7));
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<string>("");
  const interval = Math.max(1, Math.min(90, Math.round(Number(intervalDays) || 7)));
  const firstDate = firstRelease ? new Date(`${firstRelease}T00:00:00`) : null;

  const schedule = async () => {
    if (saving) return;
    if (!firstRelease) { toast.error("Choose the first release date."); return; }
    if (rootUnits.length === 0) { toast.error("This cohort has no top-level weeks or modules to schedule yet."); return; }
    const context = summary ? "" : "";
    void context;
    setSaving(true);
    try {
      const result = await academicApi.scheduleCohortReleases(cohort.id, firstRelease, interval);
      setSummary(`Scheduled ${result.weeks} week${result.weeks === 1 ? "" : "s"} across ${result.units_updated} lesson${result.units_updated === 1 ? "" : "s"}. First release ${formatDate(result.first_release)}, then every ${result.interval_days} days.`);
      toast.success(`Weekly releases scheduled for ${cohort.name}`);
      await onScheduled();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not schedule releases.");
    } finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-[min(42rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Weekly releases: {cohort.name}</DialogTitle>
          <DialogDescription>
            Set when each top-level week (or module) opens. Every lesson inside a week opens at the same time. Earlier weeks stay open; students still follow the cohort&apos;s progression rule.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="rel-first">First release date</Label>
              <Input id="rel-first" className="mt-1" type="date" value={firstRelease} onChange={(e) => setFirstRelease(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="rel-interval">Days between releases</Label>
              <Input id="rel-interval" className="mt-1" type="number" min={1} max={90} value={intervalDays} onChange={(e) => setIntervalDays(e.target.value)} />
            </div>
          </div>

          <div>
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><CalendarDays className="h-4 w-4 text-emerald-700" /> Weeks in this cohort ({rootUnits.length})</h4>
            {rootUnits.length === 0 ? (
              <p className="mt-2 rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">No top-level weeks yet. Add weeks in the Lesson Builder first.</p>
            ) : (
              <ol className="mt-2 space-y-1.5">
                {rootUnits.map((unit, index) => {
                  const planned = firstDate ? new Date(firstDate.getTime() + index * interval * 86400000) : null;
                  return (
                    <li key={unit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="mr-1.5 text-xs font-bold text-slate-400">Week {index + 1}</span>
                        <span className="font-medium text-slate-800">{unit.title}</span>
                        <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">{unit.status}</span>
                      </span>
                      <span className="text-xs text-slate-500">
                        {unit.available_from ? <span className="mr-2">Opens {formatDateTime(unit.available_from)}</span> : null}
                        {planned && <span className="font-semibold text-emerald-700">→ {formatDate(planned.toISOString())}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {summary && (
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{summary}</p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{summary ? "Done" : "Cancel"}</Button>
          <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void schedule()} disabled={saving || rootUnits.length === 0}>
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-1.5 h-4 w-4" />} Schedule weekly releases
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

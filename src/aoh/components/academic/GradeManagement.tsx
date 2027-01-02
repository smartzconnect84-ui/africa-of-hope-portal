import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronDown, Download, FileText, Loader2, Lock, MessageSquare,
  RefreshCw, Save, Send, Table2, Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/aoh/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  GRADE_SHEET_STATUS_LABELS, REPORT_CARD_STATUS_LABELS,
  calculateGrade, ensureGradeSheet, formatDateTime, formatLongDate, getGradeSheetBundle,
  listAcademicSessions, listGradeSheets, listGradingPolicies, listReportingPeriods,
  saveGradeSheetDraft, submitGradeSheet, listReportCards,
  type AcademicSession, type GradeRowInput, type GradeSheetBundle, type GradeSheetStatus,
  type GradeSheetStudent, type GradingPolicy, type ReportCardRecord, type ReportingPeriod,
} from "@/aoh/lib/gradeManagement";
import { downloadReportCardPdf } from "@/aoh/lib/reportCardPdf";
import ReportCardDocument from "./ReportCardDocument";
import AcademicSetup from "./AcademicSetup";
import AdminGradebookReview from "./AdminGradebookReview";

interface EditableStudent extends Omit<GradeSheetStudent, "scores"> {
  scores: Record<string, string>;
}

function toEditable(students: GradeSheetStudent[]): EditableStudent[] {
  return students.map((student) => ({
    ...student,
    scores: Object.fromEntries(
      Object.entries(student.scores ?? {}).map(([key, value]) => [key, value === null || value === undefined ? "" : String(value)]),
    ),
  }));
}

function statusTone(status: GradeSheetStatus): string {
  switch (status) {
    case "draft": return "bg-slate-100 text-slate-700";
    case "submitted": return "bg-sky-100 text-sky-800";
    case "under_review": return "bg-indigo-100 text-indigo-800";
    case "returned_for_correction": return "bg-amber-100 text-amber-900";
    case "resubmitted": return "bg-violet-100 text-violet-800";
    case "approved": return "bg-emerald-100 text-emerald-800";
    case "rejected": return "bg-rose-100 text-rose-800";
    case "issued": return "bg-emerald-800 text-white";
  }
}

function StatusBadge({ status }: { status: GradeSheetStatus }) {
  return (
    <span className={cn("inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold", statusTone(status))}>
      {GRADE_SHEET_STATUS_LABELS[status] ?? status}
    </span>
  );
}

function scoreIsInvalid(value: string, max: number): boolean {
  const raw = value.trim();
  if (raw === "") return false;
  const num = Number(raw);
  return !Number.isFinite(num) || num < 0 || num > max;
}

function numericScores(row: EditableStudent, bundle: GradeSheetBundle): Record<string, number | null> {
  return Object.fromEntries(bundle.policy.components.map((component) => {
    const raw = (row.scores[component.key] ?? "").trim();
    if (raw === "") return [component.key, null];
    const num = Number(raw);
    return [component.key, Number.isFinite(num) ? num : null];
  }));
}

function InstructorGradebook() {
  const { state, currentUser } = useApp();
  const { can } = usePermissions();
  const canApprove = can("grades.approve");
  const teacherCohorts = useMemo(
    () => state.cohorts.filter((cohort) => cohort.teacherId === currentUser?.id),
    [state.cohorts, currentUser?.id],
  );

  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [periods, setPeriods] = useState<ReportingPeriod[]>([]);
  const [policies, setPolicies] = useState<GradingPolicy[]>([]);
  const [mySheets, setMySheets] = useState<Awaited<ReturnType<typeof listGradeSheets>>>([]);
  const [cohortId, setCohortId] = useState(teacherCohorts[0]?.id ?? "");
  const [sessionId, setSessionId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [bundle, setBundle] = useState<GradeSheetBundle | null>(null);
  const [rows, setRows] = useState<EditableStudent[]>([]);
  const [classRemarks, setClassRemarks] = useState("");
  const [dirty, setDirty] = useState(false);
  const [loadingSetup, setLoadingSetup] = useState(true);
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [remarksStudentId, setRemarksStudentId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkComponent, setBulkComponent] = useState("");
  const [bulkSame, setBulkSame] = useState("");
  const [bulkLines, setBulkLines] = useState("");
  const [loadError, setLoadError] = useState("");

  const activePolicy = policies.find((policy) => policy.status === "active");
  const sessionPeriods = useMemo(() => periods.filter((period) => period.session_id === sessionId), [periods, sessionId]);

  useEffect(() => {
    if (!cohortId && teacherCohorts[0]?.id) setCohortId(teacherCohorts[0].id);
  }, [cohortId, teacherCohorts]);

  const refreshSheets = useCallback(async () => {
    try {
      setMySheets(await listGradeSheets());
    } catch {
      // The main setup error is shown separately.
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoadingSetup(true);
      setLoadError("");
      try {
        const [sessionRows, periodRows, policyRows, sheetRows] = await Promise.all([
          listAcademicSessions(),
          listReportingPeriods(),
          listGradingPolicies(),
          listGradeSheets(),
        ]);
        setSessions(sessionRows);
        setPeriods(periodRows);
        setPolicies(policyRows);
        setMySheets(sheetRows);
        const firstSession = sessionRows.find((s) => s.status === "active") ?? sessionRows[0];
        if (firstSession) {
          setSessionId((prev) => prev || firstSession.id);
          const firstPeriod = periodRows.find((p) => p.session_id === firstSession.id && p.status === "open")
            ?? periodRows.find((p) => p.session_id === firstSession.id);
          if (firstPeriod) setPeriodId((prev) => prev || firstPeriod.id);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load grading setup.");
      } finally {
        setLoadingSetup(false);
      }
    };
    void load();
  }, []);

  useEffect(() => {
    if (periods.length === 0) return;
    if (sessionPeriods.length === 0) {
      setPeriodId("");
      return;
    }
    if (!sessionPeriods.some((period) => period.id === periodId)) {
      const first = sessionPeriods.find((period) => period.status === "open") ?? sessionPeriods[0];
      setPeriodId(first.id);
    }
  }, [periodId, sessionPeriods, periods.length]);

  const loadBundle = useCallback(async (sheetId: string) => {
    const next = await getGradeSheetBundle(sheetId);
    setBundle(next);
    setRows(toEditable(next.students));
    setClassRemarks(next.sheet.class_remarks ?? "");
    setDirty(false);
    setBulkComponent(next.policy.components[0]?.key ?? "");
  }, []);

  const openGradebook = async (existingSheetId?: string) => {
    setOpening(true);
    try {
      const sheetId = existingSheetId ?? (await ensureGradeSheet({ cohortId, sessionId, periodId })).id;
      await loadBundle(sheetId);
      await refreshSheets();
      toast.success(existingSheetId ? "Grade sheet opened." : "Grade sheet ready.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open the grade sheet.");
    } finally {
      setOpening(false);
    }
  };

  const editable = !!bundle && (bundle.sheet.status === "draft" || bundle.sheet.status === "returned_for_correction");

  const updateScore = (studentId: string, componentKey: string, value: string) => {
    setRows((prev) => prev.map((row) => (
      row.student_id === studentId ? { ...row, scores: { ...row.scores, [componentKey]: value } } : row
    )));
    setDirty(true);
  };

  const updateRemark = (studentId: string, field: "observations" | "strengths" | "improvement_areas" | "recommendations", value: string) => {
    setRows((prev) => prev.map((row) => (row.student_id === studentId ? { ...row, [field]: value } : row)));
    setDirty(true);
  };

  const validateRows = (): string | null => {
    if (!bundle) return "Open a grade sheet first.";
    for (const row of rows) {
      for (const component of bundle.policy.components) {
        const value = row.scores[component.key] ?? "";
        if (scoreIsInvalid(value, Number(component.max_points))) {
          return `${row.student_name}: ${component.name} must be between 0 and ${component.max_points}.`;
        }
      }
    }
    return null;
  };

  const buildPayload = (): GradeRowInput[] => rows.map((row) => ({
    student_id: row.student_id,
    scores: Object.fromEntries(bundle!.policy.components.map((component) => {
      const raw = (row.scores[component.key] ?? "").trim();
      return [component.key, raw === "" ? null : Number(raw)];
    })),
    remarks: {
      observations: row.observations ?? "",
      strengths: row.strengths ?? "",
      improvement_areas: row.improvement_areas ?? "",
      recommendations: row.recommendations ?? "",
    },
  }));

  const saveDraft = async (): Promise<GradeSheetBundle | null> => {
    if (!bundle) return null;
    if (!editable) { toast.error("This grade sheet is locked."); return null; }
    const invalid = validateRows();
    if (invalid) { toast.error(invalid); return null; }
    setSaving(true);
    try {
      const next = await saveGradeSheetDraft({
        sheetId: bundle.sheet.id,
        rows: buildPayload(),
        classRemarks,
      });
      setBundle(next);
      setRows(toEditable(next.students));
      setClassRemarks(next.sheet.class_remarks ?? "");
      setDirty(false);
      await refreshSheets();
      toast.success("Draft saved.");
      return next;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the draft.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const submitSheet = async () => {
    if (!bundle) return;
    if (!editable) { toast.error("This grade sheet cannot be submitted in its current status."); return; }
    const invalid = validateRows();
    if (invalid) { toast.error(invalid); return; }
    setSubmitting(true);
    try {
      const saved = await saveGradeSheetDraft({
        sheetId: bundle.sheet.id,
        rows: buildPayload(),
        classRemarks,
      });
      setBundle(saved);
      setRows(toEditable(saved.students));
      setDirty(false);
      const missing = saved.students.filter((student) => student.result_status === "Incomplete").length;
      if (missing > 0 && !saved.sheet.incomplete_exception_reason) {
        toast.error(`Complete every score first. ${missing} student(s) still have missing scores. An administrator can record a documented exception if needed.`);
        await refreshSheets();
        return;
      }
      const updated = await submitGradeSheet(saved.sheet.id, null);
      await loadBundle(updated.id);
      await refreshSheets();
      toast.success(updated.status === "resubmitted" ? "Grade sheet resubmitted for approval." : "Grade sheet submitted for approval.");
    } catch (err) {
      await refreshSheets();
      toast.error(err instanceof Error ? err.message : "Could not submit the grade sheet.");
    } finally {
      setSubmitting(false);
    }
  };

  const applyBulkSame = () => {
    if (!bundle) return;
    const component = bundle.policy.components.find((c) => c.key === bulkComponent);
    if (!component) { toast.error("Select a component."); return; }
    if (scoreIsInvalid(bulkSame, Number(component.max_points))) {
      toast.error(`Enter a score between 0 and ${component.max_points}.`);
      return;
    }
    setRows((prev) => prev.map((row) => ({ ...row, scores: { ...row.scores, [component.key]: bulkSame.trim() } })));
    setDirty(true);
    toast.success(`Applied ${bulkSame.trim() || "blank"} to every student for ${component.name}.`);
  };

  const applyBulkLines = () => {
    if (!bundle) return;
    const component = bundle.policy.components.find((c) => c.key === bulkComponent);
    if (!component) { toast.error("Select a component."); return; }
    const lines = bulkLines.replace(/\r/g, "").split("\n");
    const invalidIndex = lines.findIndex((line, index) => index < rows.length && scoreIsInvalid(line, Number(component.max_points)));
    if (invalidIndex >= 0) {
      toast.error(`Line ${invalidIndex + 1} must be between 0 and ${component.max_points}.`);
      return;
    }
    setRows((prev) => prev.map((row, index) => ({
      ...row,
      scores: { ...row.scores, [component.key]: index < lines.length ? lines[index].trim() : row.scores[component.key] ?? "" },
    })));
    setDirty(true);
    toast.success(`Applied ${Math.min(lines.length, rows.length)} pasted score(s) for ${component.name}.`);
  };

  const totalMissing = rows.reduce((sum, row) => {
    if (!bundle) return sum;
    return sum + calculateGrade(bundle.policy, numericScores(row, bundle)).missing;
  }, 0);
  const completeRows = rows.filter((row) => bundle && calculateGrade(bundle.policy, numericScores(row, bundle)).missing === 0);
  const classAverage = completeRows.length > 0 && bundle
    ? Math.round(completeRows.reduce((sum, row) => sum + calculateGrade(bundle.policy, numericScores(row, bundle)).percentage, 0) / completeRows.length * 100) / 100
    : null;
  const remarksStudent = remarksStudentId ? rows.find((row) => row.student_id === remarksStudentId) ?? null : null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Grade Management"
        subtitle="Prepare the class grade sheet, save drafts, submit for admin approval, and track returned or approved results."
        action={(
          <Button variant="outline" size="sm" onClick={() => void (async () => { await refreshSheets(); if (bundle) await loadBundle(bundle.sheet.id).catch(() => {}); })()}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
          </Button>
        )}
      />

      {loadError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{loadError}</p>
      )}

      {!activePolicy && !loadingSetup && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">No active grading policy yet.</p>
            <p className="mt-0.5 text-xs">An administrator must review, approve, and activate the grading policy before grade sheets can be opened.</p>
          </div>
        </div>
      )}

      <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Open class grade sheet">
        {teacherCohorts.length === 0 ? (
          <EmptyState icon={Users} title="No cohorts assigned" hint="Assign a cohort to your instructor account before opening a grade sheet." />
        ) : (
          <>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="min-w-0 space-y-1.5">
                <Label>Cohort / Course</Label>
                <Select value={cohortId} onValueChange={setCohortId}>
                  <SelectTrigger><SelectValue placeholder="Select cohort" /></SelectTrigger>
                  <SelectContent>
                    {teacherCohorts.map((cohort) => (
                      <SelectItem key={cohort.id} value={cohort.id}>{cohort.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Academic Session</Label>
                <Select value={sessionId} onValueChange={setSessionId} disabled={sessions.length === 0}>
                  <SelectTrigger><SelectValue placeholder="Select session" /></SelectTrigger>
                  <SelectContent>
                    {sessions.map((session) => (
                      <SelectItem key={session.id} value={session.id}>{session.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Reporting Period</Label>
                <Select value={periodId} onValueChange={setPeriodId} disabled={sessionPeriods.length === 0}>
                  <SelectTrigger><SelectValue placeholder="Select period" /></SelectTrigger>
                  <SelectContent>
                    {sessionPeriods.map((period) => (
                      <SelectItem key={period.id} value={period.id}>{period.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex min-w-0 items-end">
                <Button
                  className="w-full bg-emerald-700 hover:bg-emerald-800"
                  disabled={opening || !cohortId || !sessionId || !periodId || !activePolicy}
                  onClick={() => void openGradebook()}
                >
                  {opening ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Table2 className="mr-1.5 h-4 w-4" />}
                  Open Gradebook
                </Button>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {activePolicy
                ? `Active grading policy: ${activePolicy.name} (version ${activePolicy.version}) · pass mark ${activePolicy.pass_mark}% · ${activePolicy.policy_snapshot?.components?.length ?? 0} components totaling 100 points.`
                : loadingSetup
                  ? "Loading grading setup…"
                  : "Waiting for an active grading policy, academic session, and reporting period."}
            </p>
          </>
        )}
      </section>

      {bundle && (
        <>
          <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Grade sheet status">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-words text-base font-bold text-slate-900">{bundle.sheet.program_title}</h3>
                  <StatusBadge status={bundle.sheet.status} />
                </div>
                <p className="mt-1 break-words text-xs text-slate-500">
                  {bundle.sheet.cohort_name} · {bundle.sheet.session_name} · {bundle.sheet.period_name} · Instructor: {bundle.sheet.instructor_name}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Policy: {bundle.policy.name} (v{bundle.policy.version}) · Revision {bundle.sheet.revision}
                  {bundle.sheet.submitted_at ? ` · Submitted ${formatDateTime(bundle.sheet.submitted_at)}` : ""}
                  {bundle.sheet.approved_at ? ` · Approved ${formatDateTime(bundle.sheet.approved_at)}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {editable && (
                  <Button variant="outline" size="sm" onClick={() => setBulkOpen((prev) => !prev)}>
                    <ChevronDown className={cn("mr-1.5 h-4 w-4 transition", bulkOpen && "rotate-180")} /> Bulk Entry
                  </Button>
                )}
                {editable && (
                  <Button variant="outline" size="sm" disabled={saving || !dirty} onClick={() => void saveDraft()}>
                    {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
                    Save Draft
                  </Button>
                )}
                {editable && (
                  <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={submitting || saving} onClick={() => void submitSheet()}>
                    {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                    {bundle.sheet.status === "returned_for_correction" ? "Resubmit for Approval" : "Submit for Approval"}
                  </Button>
                )}
              </div>
            </div>

            {!editable && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  This grade sheet is read-only while its status is <strong>{GRADE_SHEET_STATUS_LABELS[bundle.sheet.status]}</strong>.
                  {bundle.sheet.status === "submitted" || bundle.sheet.status === "under_review" || bundle.sheet.status === "resubmitted"
                    ? " An administrator will review it."
                    : bundle.sheet.status === "approved" || bundle.sheet.status === "issued"
                      ? " The result is approved and official report cards are handled by administration."
                      : ""}
                </p>
              </div>
            )}

            {bundle.sheet.status === "returned_for_correction" && bundle.sheet.decision_note && (
              <div role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                <p className="font-semibold">Returned for correction</p>
                <p className="mt-0.5 text-xs">{bundle.sheet.decision_note}</p>
              </div>
            )}
            {bundle.sheet.status === "rejected" && bundle.sheet.decision_note && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
                <p className="font-semibold">Rejected</p>
                <p className="mt-0.5 text-xs">{bundle.sheet.decision_note}</p>
              </div>
            )}
            {bundle.sheet.incomplete_exception_reason && (
              <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                <span className="font-semibold">Administrator exception on file:</span> {bundle.sheet.incomplete_exception_reason}
              </div>
            )}

            <div className="mt-4 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Students</p>
                <p className="mt-1 text-lg font-bold text-slate-900">{rows.length}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Missing Scores</p>
                <p className={cn("mt-1 text-lg font-bold", totalMissing > 0 ? "text-rose-600" : "text-emerald-700")}>{totalMissing}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Complete Sheets</p>
                <p className="mt-1 text-lg font-bold text-slate-900">{completeRows.length}/{rows.length}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Class Average</p>
                <p className="mt-1 text-lg font-bold text-slate-900">{classAverage === null ? "—" : `${classAverage}%`}</p>
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              <Label htmlFor="grade-class-remarks">Class remarks</Label>
              <Textarea
                id="grade-class-remarks"
                rows={2}
                value={classRemarks}
                disabled={!editable}
                onChange={(event) => { setClassRemarks(event.target.value); setDirty(true); }}
                placeholder="Optional approved class observation for the reporting period."
                maxLength={2000}
              />
            </div>

            {bulkOpen && editable && (
              <div className="mt-4 rounded-xl border border-emerald-900/15 bg-emerald-50/40 p-3 sm:p-4">
                <p className="text-sm font-semibold text-emerald-950">Bulk grade entry</p>
                <p className="mt-0.5 text-xs text-slate-600">Apply one score to every student, or paste one score per line in roster order.</p>
                <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1.5">
                    <Label>Assessment component</Label>
                    <Select value={bulkComponent} onValueChange={setBulkComponent}>
                      <SelectTrigger><SelectValue placeholder="Select component" /></SelectTrigger>
                      <SelectContent>
                        {bundle.policy.components.map((component) => (
                          <SelectItem key={component.key} value={component.key}>{component.name} (max {component.max_points})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="bulk-same">Same score for all students</Label>
                    <div className="flex gap-2">
                      <Input id="bulk-same" type="number" step="0.01" min="0" value={bulkSame} onChange={(event) => setBulkSame(event.target.value)} placeholder="e.g. 8" />
                      <Button variant="outline" onClick={applyBulkSame}>Apply to all</Button>
                    </div>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  <Label htmlFor="bulk-lines">Paste scores in roster order (one per line)</Label>
                  <Textarea
                    id="bulk-lines"
                    rows={3}
                    value={bulkLines}
                    onChange={(event) => setBulkLines(event.target.value)}
                    placeholder={rows.slice(0, 3).map((row, index) => `${index + 1}. ${row.student_name}`).join("\n")}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">Roster order: {rows.map((row, index) => `${index + 1}. ${row.student_name}`).join(" · ")}</p>
                    <Button variant="outline" size="sm" onClick={applyBulkLines}>Apply pasted scores</Button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className={cn(panelClass, "min-w-0 p-4 sm:p-5")} aria-label="Class grade sheet">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Class Grade Sheet</h3>
                <p className="text-xs text-slate-500">Scores are out of each component maximum. The total is out of 100.</p>
              </div>
              {dirty && editable && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">Unsaved changes</span>}
            </div>

            {/* Desktop / tablet gradebook table */}
            <div className="hidden min-w-0 overflow-x-auto md:block">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="sticky left-0 z-10 bg-slate-50 px-2.5 py-2.5 font-bold">Student</th>
                    {bundle.policy.components.map((component) => (
                      <th key={component.key} className="px-1.5 py-2.5 text-center font-bold">
                        <span className="block max-w-[84px] whitespace-normal leading-tight">{component.name}</span>
                        <span className="mt-0.5 block font-medium normal-case text-slate-400">max {component.max_points}</span>
                      </th>
                    ))}
                    <th className="px-2 py-2.5 text-center font-bold">Total</th>
                    <th className="px-2 py-2.5 text-center font-bold">%</th>
                    <th className="px-2 py-2.5 text-center font-bold">Grade</th>
                    <th className="px-2 py-2.5 text-center font-bold">Status</th>
                    <th className="px-2 py-2.5 text-center font-bold">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const preview = calculateGrade(bundle.policy, numericScores(row, bundle));
                    const hasInvalid = bundle.policy.components.some((c) => scoreIsInvalid(row.scores[c.key] ?? "", Number(c.max_points)));
                    const remarksFilled = [row.observations, row.strengths, row.improvement_areas, row.recommendations].some((value) => (value ?? "").trim().length > 0);
                    return (
                      <tr key={row.student_id} className="border-b border-slate-100 align-middle hover:bg-emerald-50/30">
                        <td className="sticky left-0 z-10 max-w-[190px] bg-white px-2.5 py-2">
                          <p className="break-words font-semibold text-slate-900">{row.student_name}</p>
                          <p className="text-[10px] text-slate-500">{row.student_number ? `ID ${row.student_number}` : "Student"}</p>
                        </td>
                        {bundle.policy.components.map((component) => {
                          const value = row.scores[component.key] ?? "";
                          const invalid = scoreIsInvalid(value, Number(component.max_points));
                          return (
                            <td key={component.key} className="px-1 py-1.5">
                              <Input
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                max={component.max_points}
                                value={value}
                                disabled={!editable}
                                aria-label={`${row.student_name} ${component.name}`}
                                onChange={(event) => updateScore(row.student_id, component.key, event.target.value)}
                                className={cn(
                                  "h-8 w-[68px] px-1.5 text-center text-xs tabular-nums",
                                  invalid && "border-rose-400 bg-rose-50 focus-visible:ring-rose-300",
                                  value.trim() === "" && "bg-amber-50/60",
                                )}
                              />
                            </td>
                          );
                        })}
                        <td className="px-2 py-2 text-center font-semibold tabular-nums text-slate-900">{preview.total.toFixed(2).replace(/\.00$/, "")}</td>
                        <td className="px-2 py-2 text-center tabular-nums text-slate-700">{preview.percentage.toFixed(1)}%</td>
                        <td className="px-2 py-2 text-center font-bold text-[#0F5F2E]">{preview.grade || "—"}</td>
                        <td className="px-2 py-2 text-center">
                          <span className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                            preview.missing > 0 ? "bg-rose-100 text-rose-700" : preview.resultStatus === "Pass" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
                          )}>
                            {preview.missing > 0 ? `Missing ${preview.missing}` : preview.resultStatus}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center">
                          <Button variant="outline" size="sm" className="h-8 px-2 text-[11px]" onClick={() => setRemarksStudentId(row.student_id)}>
                            <MessageSquare className="mr-1 h-3.5 w-3.5" />
                            {remarksFilled ? "Edit" : "Add"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile compact student cards */}
            <div className="space-y-3 md:hidden">
              {rows.map((row) => {
                const preview = calculateGrade(bundle.policy, numericScores(row, bundle));
                const remarksFilled = [row.observations, row.strengths, row.improvement_areas, row.recommendations].some((value) => (value ?? "").trim().length > 0);
                return (
                  <article key={row.student_id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-slate-900">{row.student_name}</p>
                        <p className="text-[10px] text-slate-500">{row.student_number ? `ID ${row.student_number}` : "Student"}</p>
                      </div>
                      <span className={cn(
                        "inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                        preview.missing > 0 ? "bg-rose-100 text-rose-700" : preview.resultStatus === "Pass" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
                      )}>
                        {preview.missing > 0 ? `Missing ${preview.missing}` : preview.resultStatus}
                      </span>
                    </div>
                    <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-2">
                      {bundle.policy.components.map((component) => {
                        const value = row.scores[component.key] ?? "";
                        const invalid = scoreIsInvalid(value, Number(component.max_points));
                        return (
                          <label key={component.key} className="min-w-0">
                            <span className="block truncate text-[10px] font-semibold text-slate-600">{component.name} <span className="text-slate-400">/{component.max_points}</span></span>
                            <Input
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              min="0"
                              max={component.max_points}
                              value={value}
                              disabled={!editable}
                              aria-label={`${row.student_name} ${component.name}`}
                              onChange={(event) => updateScore(row.student_id, component.key, event.target.value)}
                              className={cn("mt-0.5 h-8 text-center text-xs tabular-nums", invalid && "border-rose-400 bg-rose-50", value.trim() === "" && "bg-amber-50/60")}
                            />
                          </label>
                        );
                      })}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]">
                      <span>Total: <strong>{preview.total.toFixed(2).replace(/\.00$/, "")}/100</strong></span>
                      <span>{preview.percentage.toFixed(1)}%</span>
                      <span className="font-bold text-[#0F5F2E]">{preview.grade || "—"} · {preview.remark || "—"}</span>
                    </div>
                    <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => setRemarksStudentId(row.student_id)}>
                      <MessageSquare className="mr-1.5 h-4 w-4" /> {remarksFilled ? "Edit instructor remarks" : "Add instructor remarks"}
                    </Button>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="My grade sheets">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">My Grade Sheets &amp; Status</h3>
            <p className="text-xs text-slate-500">Track drafts, returned sheets, approved results, and issued grade sheets.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refreshSheets()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>
        </div>
        {mySheets.length === 0 ? (
          <EmptyState icon={FileText} title="No grade sheets yet" hint="Choose a cohort, session, and reporting period above to open your first sheet." />
        ) : (
          <div className="space-y-2">
            {mySheets.map((sheet) => (
              <div key={sheet.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <div className="min-w-0 flex-1 basis-52">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-words text-sm font-semibold text-slate-900">{sheet.program_title}</p>
                    <StatusBadge status={sheet.status} />
                  </div>
                  <p className="mt-0.5 break-words text-[11px] text-slate-500">
                    {sheet.cohort_name} · {sheet.session_name} · {sheet.period_name} · {sheet.student_count} student(s) · Updated {formatDateTime(sheet.updated_at)}
                  </p>
                  {sheet.missing_count > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-rose-600">{sheet.missing_count} student(s) missing scores</p>
                  )}
                  {sheet.decision_note && (sheet.status === "returned_for_correction" || sheet.status === "rejected") && (
                    <p className="mt-0.5 break-words text-[11px] text-amber-800">Note: {sheet.decision_note}</p>
                  )}
                </div>
                <Button variant="outline" size="sm" onClick={() => void openGradebook(sheet.id)} disabled={opening}>
                  Open
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={!!remarksStudentId} onOpenChange={(open) => { if (!open) setRemarksStudentId(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Instructor remarks — {remarksStudent?.student_name ?? "Student"}</DialogTitle>
            <DialogDescription>
              Record observations, strengths, areas to improve, and recommendations. These appear on the official report card after approval and are saved with the grade sheet draft.
            </DialogDescription>
          </DialogHeader>
          {remarksStudent && (
            <div className="space-y-3">
              {([
                ["observations", "Observations"],
                ["strengths", "Strengths"],
                ["improvement_areas", "Areas to Improve"],
                ["recommendations", "Recommendations"],
              ] as const).map(([field, label]) => (
                <div key={field} className="space-y-1.5">
                  <Label htmlFor={`remark-${field}`}>{label}</Label>
                  <Textarea
                    id={`remark-${field}`}
                    rows={2}
                    maxLength={1500}
                    disabled={!editable}
                    value={remarksStudent[field] ?? ""}
                    onChange={(event) => updateRemark(remarksStudent.student_id, field, event.target.value)}
                    placeholder={`Enter ${label.toLowerCase()}`}
                  />
                </div>
              ))}
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setRemarksStudentId(null)}>Close</Button>
            {editable && (
              <Button
                className="bg-emerald-700 hover:bg-emerald-800"
                disabled={saving}
                onClick={() => void (async () => {
                  const saved = await saveDraft();
                  if (saved) setRemarksStudentId(null);
                })()}
              >
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Save remarks
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InstructorApprovedRecords() {
  const { state } = useApp();
  const [cards, setCards] = useState<ReportCardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setCards(await listReportCards());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load approved and issued records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selected = previewId ? cards.find((card) => card.id === previewId) ?? null : null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Approved & Issued Report Cards"
        subtitle="Official issued report cards for cohorts you teach. Draft and pending results are not shown here."
        action={<Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>}
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {loading ? (
        <div className="grid min-h-[20vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>
      ) : cards.length === 0 ? (
        <EmptyState icon={FileText} title="No issued report cards yet" hint="Report cards appear here after admin approval, all three signatures, and authorized issuance." />
      ) : (
        <div className="space-y-2">
          {cards.map((card) => (
            <div key={card.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-52">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="break-words text-sm font-semibold text-slate-900">{card.student_snapshot?.student_name ?? "Student"}</p>
                  <span className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    card.status === "issued" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                  )}>
                    {REPORT_CARD_STATUS_LABELS[card.status]}
                  </span>
                </div>
                <p className="mt-0.5 break-words text-[11px] text-slate-500">
                  {card.student_snapshot?.programme_title} · {card.student_snapshot?.session_name} · {card.student_snapshot?.period_name} · {card.report_id}
                </p>
                <p className="text-[11px] text-slate-500">
                  Issued {formatLongDate(card.issue_date)} · {Number(card.percentage).toFixed(1)}% · Grade {card.final_grade || "—"} · {card.result_status}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setPreviewId(card.id)}>View</Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={downloadingId === card.id}
                  onClick={() => void (async () => {
                    setDownloadingId(card.id);
                    try {
                      await downloadReportCardPdf(card, { websiteSettings: state.websiteSettings, logoUrl: state.websiteSettings.logoUrl });
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Could not download the report card PDF.");
                    } finally {
                      setDownloadingId(null);
                    }
                  })()}
                >
                  {downloadingId === card.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1 h-3.5 w-3.5" />} PDF
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setPreviewId(null); }}>
        <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-5xl overflow-y-auto p-2 sm:p-4">
          <DialogHeader className="px-2 pt-2">
            <DialogTitle>Issued report card preview</DialogTitle>
            <DialogDescription>{selected?.report_id} · {selected?.student_snapshot?.student_name}</DialogDescription>
          </DialogHeader>
          {selected && (
            <ReportCardDocument
              report={selected}
              websiteSettings={state.websiteSettings}
              logoUrl={state.websiteSettings.logoUrl}
              id="instructor-report-card-print"
              className="shadow-none"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function GradeManagement({ initialTab }: { initialTab?: "setup" | "submissions" | "gradebook" | "records" }) {
  const { currentUser } = useApp();
  const { canAny, can } = usePermissions();
  const isAdmin = canAny("grades.configure", "grades.approve", "grades.issue");
  const isTeacher = currentUser?.role === "Teacher-Instructor";
  const tabs: Array<{ key: "setup" | "submissions" | "gradebook" | "records"; label: string }> = [];
  if (isAdmin && can("grades.configure")) tabs.push({ key: "setup", label: "Academic Setup" });
  if (isAdmin && (can("grades.approve") || can("grades.issue"))) tabs.push({ key: "submissions", label: "Gradebooks & Submissions" });
  if (isTeacher || (!isAdmin && canAny("assignments.own", "assignments.manage", "grades.manage"))) {
    tabs.push({ key: "gradebook", label: "Instructor Gradebook" });
    tabs.push({ key: "records", label: "Approved & Issued" });
  }
  const [tab, setTab] = useState<string>(initialTab && tabs.some((item) => item.key === initialTab) ? initialTab : (tabs[0]?.key ?? "gradebook"));

  useEffect(() => {
    if (!tabs.some((item) => item.key === tab) && tabs[0]) setTab(tabs[0].key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.map((item) => item.key).join(",")]);

  return (
    <div className="space-y-5">
      {tabs.length > 1 && (
        <div className="aoh-hub-tabs flex flex-wrap gap-1.5 sm:gap-2" role="tablist" aria-label="Grade management sections">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={tab === item.key
                ? "min-h-9 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white sm:px-4 sm:text-sm"
                : "min-h-9 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 sm:px-4 sm:text-sm"}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {tab === "setup" && <AcademicSetup />}
      {tab === "submissions" && <AdminGradebookReview />}
      {tab === "gradebook" && <InstructorGradebook />}
      {tab === "records" && <InstructorApprovedRecords />}
    </div>
  );
}

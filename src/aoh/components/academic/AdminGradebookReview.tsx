import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, CheckCircle2, Eye, FileCheck2, Loader2, Pencil, RefreshCw, RotateCcw, Search,
  ShieldAlert, Sparkles, XCircle,
} from "lucide-react";
import { toast } from "sonner";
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
  GRADE_SHEET_STATUS_LABELS,
  adminCorrectGrade, formatDateTime, generateReportCardsForSheet, getGradeSheetBundle,
  listGradeSheets, recordGradeSheetException, reviewGradeSheet,
  type GradeSheetBundle, type GradeSheetStatus, type GradeSheetSummary,
} from "@/aoh/lib/gradeManagement";

const STATUS_OPTIONS: GradeSheetStatus[] = [
  "draft", "submitted", "under_review", "returned_for_correction", "resubmitted", "approved", "rejected", "issued",
];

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

type NoteAction = "return" | "reject";

export default function AdminGradebookReview() {
  const { can } = usePermissions();
  const canApprove = can("grades.approve");
  const canIssue = can("grades.issue");

  const [sheets, setSheets] = useState<GradeSheetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [programFilter, setProgramFilter] = useState("all");
  const [cohortFilter, setCohortFilter] = useState("all");
  const [instructorFilter, setInstructorFilter] = useState("all");
  const [sessionFilter, setSessionFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [studentQuery, setStudentQuery] = useState("");

  const [reviewId, setReviewId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<GradeSheetBundle | null>(null);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [noteAction, setNoteAction] = useState<NoteAction | null>(null);
  const [noteText, setNoteText] = useState("");
  const [exceptionOpen, setExceptionOpen] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const [correctOpen, setCorrectOpen] = useState(false);
  const [correctStudentId, setCorrectStudentId] = useState("");
  const [correctComponent, setCorrectComponent] = useState("");
  const [correctScore, setCorrectScore] = useState("");
  const [correctReason, setCorrectReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setSheets(await listGradeSheets());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load gradebooks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const options = useMemo(() => ({
    programs: Array.from(new Map(sheets.map((sheet) => [sheet.program_id, sheet.program_title])).entries()),
    cohorts: Array.from(new Map(sheets.map((sheet) => [sheet.cohort_id, sheet.cohort_name])).entries()),
    instructors: Array.from(new Map(sheets.map((sheet) => [sheet.instructor_id, sheet.instructor_name])).entries()),
    sessions: Array.from(new Map(sheets.map((sheet) => [sheet.session_id, sheet.session_name])).entries()),
    periods: Array.from(new Map(sheets.map((sheet) => [sheet.period_id, sheet.period_name])).entries()),
  }), [sheets]);

  const filtered = useMemo(() => {
    const query = studentQuery.trim().toLowerCase();
    return sheets.filter((sheet) => {
      if (programFilter !== "all" && sheet.program_id !== programFilter) return false;
      if (cohortFilter !== "all" && sheet.cohort_id !== cohortFilter) return false;
      if (instructorFilter !== "all" && sheet.instructor_id !== instructorFilter) return false;
      if (sessionFilter !== "all" && sheet.session_id !== sessionFilter) return false;
      if (periodFilter !== "all" && sheet.period_id !== periodFilter) return false;
      if (statusFilter !== "all" && sheet.status !== statusFilter) return false;
      if (query) {
        const haystack = [
          ...(sheet.student_names ?? []),
          ...(sheet.student_ids ?? []),
        ].join(" ").toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [sheets, programFilter, cohortFilter, instructorFilter, sessionFilter, periodFilter, statusFilter, studentQuery]);

  const loadBundle = useCallback(async (sheetId: string) => {
    setLoadingSheet(true);
    try {
      setBundle(await getGradeSheetBundle(sheetId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load the grade sheet.");
    } finally {
      setLoadingSheet(false);
    }
  }, []);

  const openReview = async (sheetId: string) => {
    setReviewId(sheetId);
    setBundle(null);
    await loadBundle(sheetId);
  };

  const refreshAll = async (sheetId?: string | null) => {
    await load();
    if (sheetId) await loadBundle(sheetId);
  };

  const runReview = async (sheetId: string, action: "start_review" | "return" | "reject" | "approve", note: string) => {
    setBusyAction(action);
    try {
      await reviewGradeSheet(sheetId, action, note);
      const messages: Record<typeof action, string> = {
        start_review: "Grade sheet marked under review.",
        return: "Grade sheet returned to the instructor for correction.",
        reject: "Grade sheet rejected.",
        approve: "Grade sheet and all student results approved.",
      };
      toast.success(messages[action]);
      setNoteAction(null);
      setNoteText("");
      await refreshAll(sheetId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The review action failed.");
    } finally {
      setBusyAction("");
    }
  };

  const startReview = async () => {
    if (!bundle) return;
    await runReview(bundle.sheet.id, "start_review", "");
  };

  const approveSheet = async () => {
    if (!bundle) return;
    if (!window.confirm("Approve this grade sheet and every student result in it? After approval, scores are locked and official report cards can be generated.")) return;
    await runReview(bundle.sheet.id, "approve", noteText.trim() || "Approved for official report cards.");
  };

  const saveException = async () => {
    if (!bundle) return;
    if (exceptionReason.trim().length < 5) { toast.error("Give a clear reason for the incomplete-sheet exception."); return; }
    setBusyAction("exception");
    try {
      const next = await recordGradeSheetException(bundle.sheet.id, exceptionReason.trim());
      setBundle(next);
      setExceptionOpen(false);
      setExceptionReason("");
      toast.success("Incomplete-sheet exception recorded with reason.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the exception.");
    } finally {
      setBusyAction("");
    }
  };

  const openCorrection = (studentId?: string) => {
    if (!bundle) return;
    const targetStudent = studentId ?? bundle.students[0]?.student_id ?? "";
    setCorrectStudentId(targetStudent);
    setCorrectComponent(bundle.policy.components[0]?.key ?? "");
    const student = bundle.students.find((row) => row.student_id === targetStudent);
    const firstComponent = bundle.policy.components[0];
    const existing = firstComponent ? student?.scores?.[firstComponent.key] : null;
    setCorrectScore(existing === null || existing === undefined ? "" : String(existing));
    setCorrectReason("");
    setCorrectOpen(true);
  };

  const saveCorrection = async () => {
    if (!bundle) return;
    const component = bundle.policy.components.find((item) => item.key === correctComponent);
    if (!correctStudentId || !component) { toast.error("Choose a student and component."); return; }
    const score = Number(correctScore);
    if (correctScore.trim() === "" || !Number.isFinite(score) || score < 0 || score > Number(component.max_points)) {
      toast.error(`Enter a score between 0 and ${component.max_points}.`);
      return;
    }
    if (correctReason.trim().length < 5) { toast.error("Give a clear reason for the administrative correction."); return; }
    setBusyAction("correct");
    try {
      await adminCorrectGrade({
        sheetId: bundle.sheet.id,
        studentId: correctStudentId,
        componentKey: component.key,
        score,
        reason: correctReason.trim(),
      });
      setCorrectOpen(false);
      toast.success("Administrative correction recorded with reason.");
      await refreshAll(bundle.sheet.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the administrative correction.");
    } finally {
      setBusyAction("");
    }
  };

  const generateCards = async () => {
    if (!bundle) return;
    setBusyAction("generate");
    try {
      const result = await generateReportCardsForSheet(bundle.sheet.id);
      if (result.created > 0) {
        toast.success(`${result.created} official report card(s) generated pending signatures.${result.skipped ? ` ${result.skipped} already existed.` : ""}`);
      } else {
        toast.info(`Report cards already exist for this grade sheet (${result.skipped} skipped). Open the Report Cards section to collect signatures and issue them.`);
      }
      await refreshAll(bundle.sheet.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate report cards.");
    } finally {
      setBusyAction("");
    }
  };

  const selectedSheet = sheets.find((sheet) => sheet.id === reviewId) ?? null;
  const canReview = bundle && ["submitted", "under_review", "resubmitted"].includes(bundle.sheet.status);
  const canCorrect = bundle && ["submitted", "under_review", "returned_for_correction", "resubmitted"].includes(bundle.sheet.status);
  const canAddException = bundle && ["draft", "returned_for_correction", "submitted", "under_review", "resubmitted"].includes(bundle.sheet.status);
  const correctStudent = bundle?.students.find((student) => student.student_id === correctStudentId) ?? null;
  const correctComponentMeta = bundle?.policy.components.find((component) => component.key === correctComponent) ?? null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gradebooks &amp; Submissions"
        subtitle="Review every gradebook, track missing scores, return or reject with reasons, record corrections, approve sheets and results, and generate report cards."
        action={<Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>}
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Gradebook filters">
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-1.5">
            <Label>Programme / Course</Label>
            <Select value={programFilter} onValueChange={setProgramFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All programmes</SelectItem>
                {options.programs.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Cohort</Label>
            <Select value={cohortFilter} onValueChange={setCohortFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All cohorts</SelectItem>
                {options.cohorts.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Instructor</Label>
            <Select value={instructorFilter} onValueChange={setInstructorFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All instructors</SelectItem>
                {options.instructors.map(([id, name]) => <SelectItem key={id} value={id}>{name || "Instructor"}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Status</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUS_OPTIONS.map((status) => <SelectItem key={status} value={status}>{GRADE_SHEET_STATUS_LABELS[status]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Academic Session</Label>
            <Select value={sessionFilter} onValueChange={setSessionFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sessions</SelectItem>
                {options.sessions.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Reporting Period</Label>
            <Select value={periodFilter} onValueChange={setPeriodFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All periods</SelectItem>
                {options.periods.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5 sm:col-span-2">
            <Label htmlFor="gradebook-student-filter">Student</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="gradebook-student-filter"
                value={studentQuery}
                onChange={(event) => setStudentQuery(event.target.value)}
                placeholder="Search by student name or ID"
                className="pl-8"
              />
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">{filtered.length} of {sheets.length} grade sheet(s) match the filters.</p>
      </section>

      {loading ? (
        <div className="grid min-h-[25vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>
      ) : sheets.length === 0 ? (
        <EmptyState icon={FileCheck2} title="No grade sheets submitted yet" hint="Instructor grade sheets appear here after they are opened or submitted." />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title="No gradebooks match these filters" hint="Clear a filter or search for another student." />
      ) : (
        <div className="space-y-2">
          {filtered.map((sheet) => (
            <article key={sheet.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-60">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="break-words text-sm font-semibold text-slate-900">{sheet.program_title}</h4>
                  <StatusBadge status={sheet.status} />
                  {sheet.missing_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      <AlertTriangle className="h-3 w-3" /> {sheet.missing_count} incomplete
                    </span>
                  )}
                </div>
                <p className="mt-0.5 break-words text-[11px] text-slate-500">
                  {sheet.cohort_name} · {sheet.instructor_name || "Instructor"} · {sheet.session_name} · {sheet.period_name}
                </p>
                <p className="text-[11px] text-slate-500">
                  {sheet.student_count} student(s) · Policy {sheet.policy_name} (v{sheet.policy_version}) · Updated {formatDateTime(sheet.updated_at)}
                  {sheet.submitted_at ? ` · Submitted ${formatDateTime(sheet.submitted_at)}` : ""}
                </p>
                {sheet.decision_note && (
                  <p className="mt-0.5 break-words text-[11px] text-amber-800">Latest note: {sheet.decision_note}</p>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => void openReview(sheet.id)}>
                <Eye className="mr-1.5 h-3.5 w-3.5" /> Review
              </Button>
            </article>
          ))}
        </div>
      )}

      <Dialog open={!!reviewId} onOpenChange={(open) => { if (!open) { setReviewId(null); setBundle(null); setNoteAction(null); setCorrectOpen(false); setExceptionOpen(false); } }}>
        <DialogContent className="max-h-[95dvh] w-[calc(100%-0.75rem)] max-w-6xl overflow-y-auto p-3 sm:p-5">
          <DialogHeader>
            <DialogTitle>Gradebook review</DialogTitle>
            <DialogDescription>
              {selectedSheet ? `${selectedSheet.program_title} · ${selectedSheet.cohort_name} · ${selectedSheet.session_name} · ${selectedSheet.period_name}` : "Loading grade sheet…"}
            </DialogDescription>
          </DialogHeader>

          {loadingSheet || !bundle ? (
            <div className="grid min-h-[25vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>
          ) : (
            <div className="space-y-4">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={bundle.sheet.status} />
                    <span className="text-xs text-slate-500">Revision {bundle.sheet.revision}</span>
                    <span className="text-xs text-slate-500">Instructor: {bundle.sheet.instructor_name || "—"}</span>
                  </div>
                  <p className="mt-1 break-words text-xs text-slate-600">
                    Policy: {bundle.policy.name} (v{bundle.policy.version}) · pass mark {bundle.policy.pass_mark}% · {bundle.policy.components.length} components
                  </p>
                  {bundle.sheet.submitted_at && <p className="text-[11px] text-slate-500">Submitted {formatDateTime(bundle.sheet.submitted_at)}</p>}
                  {bundle.sheet.approved_at && <p className="text-[11px] text-slate-500">Approved {formatDateTime(bundle.sheet.approved_at)}</p>}
                  {bundle.sheet.incomplete_exception_reason && (
                    <p className="mt-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
                      <strong>Incomplete-sheet exception:</strong> {bundle.sheet.incomplete_exception_reason}
                    </p>
                  )}
                  {bundle.sheet.decision_note && (
                    <p className="mt-1 text-[11px] text-amber-800"><strong>Decision note:</strong> {bundle.sheet.decision_note}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {canApprove && ["submitted", "resubmitted"].includes(bundle.sheet.status) && (
                    <Button variant="outline" size="sm" disabled={!!busyAction} onClick={() => void startReview()}>
                      {busyAction === "start_review" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Eye className="mr-1.5 h-3.5 w-3.5" />} Mark Under Review
                    </Button>
                  )}
                  {canApprove && canReview && (
                    <>
                      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={!!busyAction} onClick={() => void approveSheet()}>
                        {busyAction === "approve" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />} Approve Sheet &amp; Results
                      </Button>
                      <Button variant="outline" size="sm" disabled={!!busyAction} onClick={() => { setNoteAction("return"); setNoteText(""); }}>
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Return for Correction
                      </Button>
                      <Button variant="outline" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={!!busyAction} onClick={() => { setNoteAction("reject"); setNoteText(""); }}>
                        <XCircle className="mr-1.5 h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  {canApprove && canAddException && (
                    <Button variant="outline" size="sm" onClick={() => { setExceptionOpen(true); setExceptionReason(bundle.sheet.incomplete_exception_reason ?? ""); }}>
                      <ShieldAlert className="mr-1.5 h-3.5 w-3.5" /> Incomplete Exception
                    </Button>
                  )}
                  {canApprove && canCorrect && (
                    <Button variant="outline" size="sm" onClick={() => openCorrection()}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" /> Correct Score
                    </Button>
                  )}
                  {canIssue && bundle.sheet.status === "approved" && (
                    <Button size="sm" className="bg-[#16803C] hover:bg-[#0F5F2E]" disabled={!!busyAction} onClick={() => void generateCards()}>
                      {busyAction === "generate" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />} Generate Official Report Cards
                    </Button>
                  )}
                </div>
              </div>

              {bundle.sheet.class_remarks?.trim() && (
                <div className="rounded-lg border border-emerald-900/10 bg-emerald-50/40 px-3 py-2 text-xs text-slate-700">
                  <span className="font-bold text-emerald-900">Class remarks:</span> {bundle.sheet.class_remarks}
                </div>
              )}

              <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <th className="sticky left-0 z-10 bg-slate-50 px-2.5 py-2 font-bold">Student</th>
                      {bundle.policy.components.map((component) => (
                        <th key={component.key} className="px-1.5 py-2 text-center font-bold">
                          <span className="block max-w-[80px] whitespace-normal leading-tight">{component.name}</span>
                          <span className="block font-medium normal-case text-slate-400">/ {component.max_points}</span>
                        </th>
                      ))}
                      <th className="px-2 py-2 text-center font-bold">Total</th>
                      <th className="px-2 py-2 text-center font-bold">%</th>
                      <th className="px-2 py-2 text-center font-bold">Grade</th>
                      <th className="px-2 py-2 text-center font-bold">Result</th>
                      {canApprove && canCorrect && <th className="px-2 py-2 text-center font-bold">Correct</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.students.map((student) => (
                      <tr key={student.student_id} className="border-t border-slate-100 align-top">
                        <td className="sticky left-0 z-10 max-w-[190px] bg-white px-2.5 py-2">
                          <p className="break-words font-semibold text-slate-900">{student.student_name}</p>
                          <p className="text-[10px] text-slate-500">{student.student_number ? `ID ${student.student_number}` : "Student"}</p>
                          {(student.observations || student.strengths || student.improvement_areas || student.recommendations) && (
                            <p className="mt-1 line-clamp-2 text-[10px] italic text-slate-500">
                              {student.observations || student.strengths || student.recommendations}
                            </p>
                          )}
                        </td>
                        {bundle.policy.components.map((component) => {
                          const value = student.scores?.[component.key];
                          return (
                            <td key={component.key} className={cn("px-1.5 py-2 text-center tabular-nums", value === null || value === undefined ? "bg-rose-50 font-bold text-rose-600" : "text-slate-700")}>
                              {value === null || value === undefined ? "—" : Number(value).toFixed(2).replace(/\.00$/, "")}
                            </td>
                          );
                        })}
                        <td className="px-2 py-2 text-center font-semibold tabular-nums">{Number(student.total_score).toFixed(2).replace(/\.00$/, "")}</td>
                        <td className="px-2 py-2 text-center tabular-nums">{Number(student.percentage).toFixed(1)}%</td>
                        <td className="px-2 py-2 text-center font-bold text-[#0F5F2E]">{student.final_grade || "—"}</td>
                        <td className="px-2 py-2 text-center">
                          <span className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                            student.result_status === "Incomplete" ? "bg-rose-100 text-rose-700" : student.result_status === "Pass" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
                          )}>
                            {student.result_status}
                          </span>
                        </td>
                        {canApprove && canCorrect && (
                          <td className="px-2 py-2 text-center">
                            <Button variant="outline" size="sm" className="h-7 px-2 text-[10px]" onClick={() => openCorrection(student.student_id)}>
                              <Pencil className="mr-1 h-3 w-3" /> Correct
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {bundle.events?.length > 0 && (
                <details className="rounded-xl border border-slate-200 bg-white p-3">
                  <summary className="cursor-pointer text-xs font-bold text-slate-700">Audit history ({bundle.events.length})</summary>
                  <div className="mt-2 space-y-1.5">
                    {bundle.events.slice(0, 12).map((event) => (
                      <p key={event.id} className="break-words text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{event.action.replace(/_/g, " ")}</span> by {event.actor_name || "System"} ({event.actor_role || "—"}) · {formatDateTime(event.created_at)}
                        {event.note ? ` · ${event.note}` : ""}
                      </p>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!noteAction} onOpenChange={(open) => { if (!open) setNoteAction(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{noteAction === "reject" ? "Reject grade sheet" : "Return grade sheet for correction"}</DialogTitle>
            <DialogDescription>
              {noteAction === "reject"
                ? "The instructor will see this reason. A rejected sheet cannot be resubmitted; a new sheet must be opened for the period."
                : "The instructor will see this reason, edit the grade sheet, and resubmit it for approval."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="grade-review-note">Reason (required)</Label>
            <Textarea id="grade-review-note" rows={4} value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder="Explain what must be corrected or why the sheet is rejected." maxLength={1500} />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setNoteAction(null)} disabled={!!busyAction}>Cancel</Button>
            <Button
              className={noteAction === "reject" ? "bg-rose-700 hover:bg-rose-800" : "bg-emerald-700 hover:bg-emerald-800"}
              disabled={!!busyAction || noteText.trim().length < 5}
              onClick={() => { if (bundle && noteAction) void runReview(bundle.sheet.id, noteAction, noteText.trim()); }}
            >
              {busyAction ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : noteAction === "reject" ? <XCircle className="mr-1.5 h-4 w-4" /> : <RotateCcw className="mr-1.5 h-4 w-4" />}
              {noteAction === "reject" ? "Reject sheet" : "Return for correction"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exceptionOpen} onOpenChange={(open) => { if (!open) setExceptionOpen(false); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record incomplete-sheet exception</DialogTitle>
            <DialogDescription>
              An authorized administrator may allow submission or processing of an incomplete grade sheet only with a documented reason. The exception is recorded in the audit trail and shown on the sheet.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="grade-exception-reason">Reason (required)</Label>
            <Textarea id="grade-exception-reason" rows={4} value={exceptionReason} onChange={(event) => setExceptionReason(event.target.value)} placeholder="Describe why the missing score(s) are authorized." maxLength={1000} />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setExceptionOpen(false)} disabled={busyAction === "exception"}>Cancel</Button>
            <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={busyAction === "exception" || exceptionReason.trim().length < 5} onClick={() => void saveException()}>
              {busyAction === "exception" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ShieldAlert className="mr-1.5 h-4 w-4" />} Record exception
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={correctOpen} onOpenChange={(open) => { if (!open) setCorrectOpen(false); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record administrative grade correction</DialogTitle>
            <DialogDescription>
              Corrections are allowed before sheet approval only. Every correction stores the old score, new score, reason, actor, and time; approved or issued results use the report card correction process.
            </DialogDescription>
          </DialogHeader>
          {bundle && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Student</Label>
                <Select
                  value={correctStudentId}
                  onValueChange={(value) => {
                    setCorrectStudentId(value);
                    const student = bundle.students.find((row) => row.student_id === value);
                    const existing = correctComponent ? student?.scores?.[correctComponent] : null;
                    setCorrectScore(existing === null || existing === undefined ? "" : String(existing));
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select student" /></SelectTrigger>
                  <SelectContent>
                    {bundle.students.map((student) => <SelectItem key={student.student_id} value={student.student_id}>{student.student_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Assessment component</Label>
                  <Select
                    value={correctComponent}
                    onValueChange={(value) => {
                      setCorrectComponent(value);
                      const existing = correctStudent?.scores?.[value];
                      setCorrectScore(existing === null || existing === undefined ? "" : String(existing));
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Select component" /></SelectTrigger>
                    <SelectContent>
                      {bundle.policy.components.map((component) => (
                        <SelectItem key={component.key} value={component.key}>{component.name} (max {component.max_points})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="correct-score">New score{correctComponentMeta ? ` (0–${correctComponentMeta.max_points})` : ""}</Label>
                  <Input id="correct-score" type="number" step="0.01" min="0" max={correctComponentMeta?.max_points ?? 100} value={correctScore} onChange={(event) => setCorrectScore(event.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="correct-reason">Reason (required)</Label>
                <Textarea id="correct-reason" rows={3} value={correctReason} onChange={(event) => setCorrectReason(event.target.value)} placeholder="Explain the evidence and reason for this correction." maxLength={1000} />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setCorrectOpen(false)} disabled={busyAction === "correct"}>Cancel</Button>
            <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={busyAction === "correct" || correctReason.trim().length < 5} onClick={() => void saveCorrection()}>
              {busyAction === "correct" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Pencil className="mr-1.5 h-4 w-4" />} Save correction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

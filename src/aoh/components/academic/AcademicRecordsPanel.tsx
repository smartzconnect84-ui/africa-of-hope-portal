import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ClipboardList, Plus, Trash2, GraduationCap } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { academicApi, type CourseCompletion, type ModuleResponsibility } from "@/aoh/lib/academics";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { SectionHeader, panelClass } from "../Navigation";

const selectClass = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600";

export default function AcademicRecordsPanel() {
  const { state, currentUser } = useApp();
  const { can } = usePermissions();
  const allowed = can("academic_plans.approve");

  const [responsibilities, setResponsibilities] = useState<ModuleResponsibility[]>([]);
  const [completions, setCompletions] = useState<CourseCompletion[]>([]);
  const [busy, setBusy] = useState(false);

  const [moduleId, setModuleId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [responsibility, setResponsibility] = useState("");

  const [cohortId, setCohortId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [grade, setGrade] = useState("");
  const [attendance, setAttendance] = useState("");
  const [notes, setNotes] = useState("");

  const modules = useMemo(
    () => state.programs.flatMap((p) => p.modules.map((m) => ({ id: m.id, title: m.title, program: p.title }))),
    [state.programs],
  );
  const staff = useMemo(
    () => state.users.filter((u) => u.role !== "Student" && u.status === "Active"),
    [state.users],
  );
  const cohort = state.cohorts.find((c) => c.id === cohortId) ?? null;
  const students = useMemo(
    () => state.users.filter((u) => u.role === "Student" && u.status === "Active" && (!cohortId || u.cohortIds.includes(cohortId))),
    [state.users, cohortId],
  );

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      const [nextResponsibilities, nextCompletions] = await Promise.all([
        academicApi.moduleResponsibilities(),
        academicApi.courseCompletions(),
      ]);
      setResponsibilities(nextResponsibilities);
      setCompletions(nextCompletions);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load academic records.");
    }
  }, [allowed]);

  useEffect(() => { void load(); }, [load]);

  if (!allowed) return null;

  const moduleName = (id: string) => modules.find((m) => m.id === id)?.title ?? "Module";
  const staffName = (id: string) => staff.find((u) => u.id === id)?.name ?? state.users.find((u) => u.id === id)?.name ?? "Staff";
  const cohortName = (id: string) => state.cohorts.find((c) => c.id === id)?.name ?? "Cohort";
  const studentName = (id: string) => state.users.find((u) => u.id === id)?.name ?? "Student";

  async function addResponsibility() {
    if (!currentUser) return;
    if (!moduleId || !staffId || !responsibility.trim()) {
      toast.error("Choose a module, a staff member and a responsibility.");
      return;
    }
    setBusy(true);
    try {
      await academicApi.addModuleResponsibility({
        program_module_id: moduleId,
        staff_id: staffId,
        responsibility: responsibility.trim(),
        assigned_by: currentUser.id,
      });
      setResponsibility("");
      toast.success("Module responsibility assigned.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not assign responsibility.");
    } finally {
      setBusy(false);
    }
  }

  async function removeResponsibility(id: string) {
    if (!window.confirm("Remove this module responsibility?")) return;
    setBusy(true);
    try {
      await academicApi.removeModuleResponsibility(id);
      toast.success("Responsibility removed.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove responsibility.");
    } finally {
      setBusy(false);
    }
  }

  async function recordCompletion() {
    if (!currentUser || !cohort) return;
    if (!studentId) {
      toast.error("Choose a student.");
      return;
    }
    setBusy(true);
    try {
      await academicApi.recordCourseCompletion({
        student_id: studentId,
        cohort_id: cohort.id,
        program_id: cohort.programId,
        status: "completed",
        course_grade: grade.trim() === "" ? null : Number(grade),
        attendance_percent: attendance.trim() === "" ? null : Number(attendance),
        notes: notes.trim(),
        issued_by: currentUser.id,
      });
      setStudentId("");
      setGrade("");
      setAttendance("");
      setNotes("");
      toast.success("Course completion recorded.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record completion.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={panelClass}>
        <SectionHeader title="Module responsibilities" subtitle="Assign a staff member to a programme module (module_responsibilities)." />
        <div className="mt-3 grid gap-2">
          <select className={selectClass} value={moduleId} onChange={(e) => setModuleId(e.target.value)} aria-label="Module">
            <option value="">Select module</option>
            {modules.map((m) => <option key={m.id} value={m.id}>{m.program} — {m.title}</option>)}
          </select>
          <select className={selectClass} value={staffId} onChange={(e) => setStaffId(e.target.value)} aria-label="Staff member">
            <option value="">Select staff member</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
          </select>
          <Input placeholder="Responsibility, e.g. Lead Instructor" value={responsibility} onChange={(e) => setResponsibility(e.target.value)} />
          <Button type="button" disabled={busy} onClick={() => void addResponsibility()} className="bg-emerald-700 hover:bg-emerald-800">
            <Plus className="mr-1.5 h-4 w-4" /> Assign responsibility
          </Button>
        </div>
        <ul className="mt-3 space-y-1.5">
          {responsibilities.length === 0 ? (
            <li className="text-sm text-slate-500">No module responsibilities yet.</li>
          ) : responsibilities.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-sm">
              <span className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-emerald-700" />
                <span><strong className="text-emerald-950">{row.responsibility}</strong> · {staffName(row.staff_id)} → {moduleName(row.program_module_id)}</span>
              </span>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void removeResponsibility(row.id)} aria-label="Remove responsibility">
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <div className={panelClass}>
        <SectionHeader title="Course completions" subtitle="Record completed courses (course_completions)." />
        <div className="mt-3 grid gap-2">
          <select className={selectClass} value={cohortId} onChange={(e) => { setCohortId(e.target.value); setStudentId(""); }} aria-label="Cohort">
            <option value="">Select cohort</option>
            {state.cohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className={selectClass} value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label="Student" disabled={!cohortId}>
            <option value="">Select student</option>
            {students.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <Input type="number" min={0} max={100} placeholder="Grade %" value={grade} onChange={(e) => setGrade(e.target.value)} />
            <Input type="number" min={0} max={100} placeholder="Attendance %" value={attendance} onChange={(e) => setAttendance(e.target.value)} />
          </div>
          <Input placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <Button type="button" disabled={busy || !cohortId} onClick={() => void recordCompletion()} className="bg-emerald-700 hover:bg-emerald-800">
            <GraduationCap className="mr-1.5 h-4 w-4" /> Record completion
          </Button>
        </div>
        <ul className="mt-3 space-y-1.5">
          {completions.length === 0 ? (
            <li className="text-sm text-slate-500">No course completions recorded yet.</li>
          ) : completions.slice(0, 25).map((row) => (
            <li key={row.id} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-sm">
              <strong className="text-emerald-950">{studentName(row.student_id)}</strong> · {cohortName(row.cohort_id)} · {row.status}
              {row.course_grade != null ? ` · Grade ${Math.round(Number(row.course_grade))}%` : ""}
              {row.attendance_percent != null ? ` · Attendance ${Math.round(Number(row.attendance_percent))}%` : ""}
              {row.completed_at ? ` · ${new Date(row.completed_at).toLocaleDateString()}` : ""}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

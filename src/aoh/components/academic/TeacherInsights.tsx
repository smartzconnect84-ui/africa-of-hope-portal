import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, Download, FileSpreadsheet, FileText, Filter, TrendingUp, Users } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useApp } from "@/aoh/context/AppContext";
import { EmptyState, SectionHeader, StatCard, panelClass } from "../Navigation";
import { Badge } from "@/aoh/components/ui/badge";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { cn } from "@/aoh/lib/utils";
import type { Assignment, Submission } from "@/aoh/types";

function pct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 100);
}

const CATEGORY_LABELS: Record<string, string> = {
  assignment: "Assignment", project: "Project", research: "Research", practical: "Practical",
  exercise: "Exercise", written: "Written work", presentation: "Presentation",
};

const hasHandIn = (s: Submission | undefined): boolean => Boolean(s && (s.status === "Submitted" || s.status === "Graded" || s.submittedAt));

const csvCell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

function downloadBlob(content: BlobPart, mime: string, filename: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const strRow = (cells: (string | number | null | undefined)[]): string[] => cells.map((c) => (c === null || c === undefined ? "—" : String(c)));

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "cohort";

/** Staff dashboard — advanced cohort analytics, period filters, at-risk tracking and CSV/PDF report exports. */
export default function TeacherInsights() {
  const { state, currentUser } = useApp();
  const isAdmin = currentUser?.role === "Super Admin" || currentUser?.role === "School Admin";
  const cohorts = useMemo(
    () => (isAdmin ? state.cohorts : state.cohorts.filter((c) => c.teacherId === currentUser?.id)),
    [state.cohorts, isAdmin, currentUser?.id],
  );
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const active = cohorts.find((c) => c.id === cohortId) ?? cohorts[0];
  const today = new Date().toISOString().slice(0, 10);

  const inRange = (date: string | null | undefined): boolean => {
    if (!date) return !from && !to;
    const d = date.slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };
  const periodLabel = from || to ? `${from || "start"} → ${to || today}` : "All time";

  const perCohort = useMemo(
    () =>
      cohorts.map((c) => {
        const studentIds = c.studentIds;
        const records = state.attendance.filter((r) => r.cohortId === c.id && inRange(r.date));
        const attended = records.filter((r) => r.status !== "Absent").length;
        const assignments = state.assignments.filter((a) => a.cohortId === c.id && inRange(a.dueDate));
        const aIds = new Set(assignments.map((a) => a.id));
        const subs = state.submissions.filter((s) => aIds.has(s.assignmentId));
        const graded = subs.filter((s) => s.status === "Graded" && s.marks !== null);
        const avgScore = graded.length > 0 ? Math.round(graded.reduce((sum, s) => sum + (s.marks ?? 0), 0) / graded.length) : 0;
        let overdue = 0;
        for (const a of assignments) {
          if (a.dueDate >= today) continue;
          for (const sid of studentIds) {
            const sub = subs.find((s) => s.assignmentId === a.id && s.studentId === sid);
            if (!hasHandIn(sub)) overdue += 1;
          }
        }
        const totalSlots = assignments.length * studentIds.length;
        const handedIn = subs.filter((s) => hasHandIn(s)).length;
        return {
          id: c.id,
          name: c.name,
          enrolled: studentIds.length,
          attendance: pct(attended, records.length),
          completion: pct(handedIn, totalSlots),
          avgScore,
          overdue,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cohorts, state.attendance, state.assignments, state.submissions, from, to],
  );

  const report = useMemo(() => {
    if (!active) return null;
    const assignments = state.assignments.filter((a) => a.cohortId === active.id && inRange(a.dueDate)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const aById = new Map(assignments.map((a) => [a.id, a]));
    const subs = state.submissions.filter((s) => aById.has(s.assignmentId));
    const att = state.attendance.filter((r) => r.cohortId === active.id && inRange(r.date));
    const subOf = (assignmentId: string, studentId: string) => subs.find((s) => s.assignmentId === assignmentId && s.studentId === studentId);

    let totalSubmitted = 0, totalOnTime = 0, totalLate = 0, totalOverdue = 0, totalGraded = 0;
    let weightedScore = 0, gradedMax = 0;
    let totalSlots = 0, attendedSlots = 0, attSlots = 0;

    const students = active.studentIds.map((sid) => {
      const user = state.users.find((u) => u.id === sid);
      const recs = att.filter((r) => r.studentId === sid);
      const attended = recs.filter((r) => r.status !== "Absent").length;
      attSlots += recs.length;
      attendedSlots += attended;
      const attendancePct = recs.length > 0 ? pct(attended, recs.length) : null;

      let submitted = 0, onTime = 0, late = 0, overdue = 0, graded = 0;
      let scoreSum = 0, scoreMax = 0;
      for (const a of assignments) {
        const s = subOf(a.id, sid);
        if (hasHandIn(s)) {
          submitted += 1;
          if (s?.isLate) late += 1; else onTime += 1;
          if (s?.status === "Graded" && s.marks !== null) {
            graded += 1;
            scoreSum += s.marks;
            scoreMax += a.maxMarks;
          }
        } else if (a.dueDate < today) {
          overdue += 1;
        }
      }
      totalSubmitted += submitted; totalOnTime += onTime; totalLate += late; totalOverdue += overdue; totalGraded += graded;
      totalSlots += assignments.length;
      weightedScore += scoreSum; gradedMax += scoreMax;

      const avgPct = scoreMax > 0 ? Math.round((scoreSum / scoreMax) * 100) : null;
      const missingCount = active.studentIds.length > 0 ? overdue : 0;
      const reasons: string[] = [];
      if (attendancePct !== null && attendancePct <= 70) reasons.push(`${100 - attendancePct}% absent`);
      if (missingCount >= 1) reasons.push(`${missingCount} overdue`);
      if (avgPct !== null && avgPct < 50) reasons.push(`avg ${avgPct}%`);
      const status: "At risk" | "Watch" | "On track" = reasons.length > 0 ? "At risk" : (assignments.length > 0 && submitted / assignments.length < 0.8) ? "Watch" : (avgPct !== null && avgPct < 60 ? "Watch" : "On track");
      return {
        sid,
        name: user?.name ?? "Student",
        attendancePct,
        assigned: assignments.length,
        submitted, onTime, late, overdue, graded,
        avgMarks: graded > 0 ? Math.round(scoreSum / graded) : null,
        avgPct,
        status,
        reasons,
      };
    });

    const assignmentRows = assignments.map((a) => {
      const rows = subs.filter((s) => s.assignmentId === a.id);
      const handed = rows.filter((s) => hasHandIn(s));
      const gradedRows = handed.filter((s) => s.status === "Graded" && s.marks !== null);
      const avgMarks = gradedRows.length > 0 ? gradedRows.reduce((t, s) => t + (s.marks ?? 0), 0) / gradedRows.length : null;
      return {
        id: a.id,
        title: a.title,
        category: CATEGORY_LABELS[a.category ?? "assignment"] ?? "Assignment",
        type: a.assignmentType === "group" ? "Group" : "Individual",
        dueDate: a.dueDate,
        maxMarks: a.maxMarks,
        submitted: handed.length,
        onTime: handed.filter((s) => !s.isLate).length,
        late: handed.filter((s) => s.isLate).length,
        graded: gradedRows.length,
        overdue: a.dueDate < today ? active.studentIds.filter((sid) => !hasHandIn(subOf(a.id, sid))).length : 0,
        avgMarks: avgMarks === null ? null : Math.round(avgMarks * 10) / 10,
        avgPct: avgMarks === null ? null : Math.round((avgMarks / Math.max(1, a.maxMarks)) * 100),
        submissionRate: pct(handed.length, Math.max(1, active.studentIds.length)),
      };
    });

    const categoryMap = new Map<string, { category: string; scoreSum: number; scoreMax: number; graded: number; assignments: number }>();
    for (const a of assignments) {
      const cat = CATEGORY_LABELS[a.category ?? "assignment"] ?? "Assignment";
      const entry = categoryMap.get(cat) ?? { category: cat, scoreSum: 0, scoreMax: 0, graded: 0, assignments: 0 };
      entry.assignments += 1;
      for (const s of subs.filter((x) => x.assignmentId === a.id && x.status === "Graded" && x.marks !== null)) {
        entry.graded += 1;
        entry.scoreSum += s.marks ?? 0;
        entry.scoreMax += a.maxMarks;
      }
      categoryMap.set(cat, entry);
    }
    const categories = [...categoryMap.values()].map((c) => ({
      category: c.category,
      assignments: c.assignments,
      graded: c.graded,
      avgPct: c.scoreMax > 0 ? Math.round((c.scoreSum / c.scoreMax) * 100) : 0,
    }));

    const atRisk = students.filter((s) => s.reasons.length > 0).sort((a, b) => b.overdue - a.overdue || (a.avgPct ?? 100) - (b.avgPct ?? 100));

    return {
      assignments: assignments as Assignment[],
      students,
      assignmentRows,
      categories,
      atRisk,
      summary: {
        enrolled: active.studentIds.length,
        assignments: assignments.length,
        submissionRate: pct(totalSubmitted, totalSlots),
        onTimeRate: pct(totalOnTime, Math.max(1, totalSubmitted)),
        late: totalLate,
        overdue: totalOverdue,
        graded: totalGraded,
        avgScorePct: gradedMax > 0 ? Math.round((weightedScore / gradedMax) * 100) : null,
        attendance: attSlots > 0 ? pct(attendedSlots, attSlots) : null,
        atRisk: atRisk.length,
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, state.assignments, state.submissions, state.attendance, state.users, from, to]);

  const totals = useMemo(() => {
    const enrolled = perCohort.reduce((t, c) => t + c.enrolled, 0);
    const overdue = perCohort.reduce((t, c) => t + c.overdue, 0);
    const avgCompletion = perCohort.length > 0 ? Math.round(perCohort.reduce((t, c) => t + c.completion, 0) / perCohort.length) : 0;
    return { enrolled, overdue, avgCompletion, atRisk: report?.atRisk.length ?? 0 };
  }, [perCohort, report]);

  const exportCsv = () => {
    if (!active || !report) { toast.error("Pick a cohort to export."); return; }
    const program = state.programs.find((p) => p.id === active.programId);
    const lines: (string | number | null | undefined)[][] = [
      ["AFRICA OF HOPE — Cohort progress report"],
      ["Cohort", active.name],
      ["Programme", program?.title ?? ""],
      ["Period", periodLabel],
      ["Generated", new Date().toISOString()],
      [],
      ["Summary"],
      ["Metric", "Value"],
      ["Enrolled students", report.summary.enrolled],
      ["Assignments in period", report.summary.assignments],
      ["Submission rate (%)", report.summary.submissionRate],
      ["On-time rate (%)", report.summary.onTimeRate],
      ["Late hand-ins", report.summary.late],
      ["Overdue items", report.summary.overdue],
      ["Graded hand-ins", report.summary.graded],
      ["Average score (%)", report.summary.avgScorePct ?? ""],
      ["Attendance (%)", report.summary.attendance ?? ""],
      ["At-risk students", report.summary.atRisk],
      [],
      ["Student performance"],
      ["Student", "Attendance %", "Assigned", "Submitted", "On-time", "Late", "Overdue", "Graded", "Average marks", "Average %", "Status"],
      ...report.students.map((s) => [s.name, s.attendancePct ?? "", s.assigned, s.submitted, s.onTime, s.late, s.overdue, s.graded, s.avgMarks ?? "", s.avgPct ?? "", s.status]),
      [],
      ["Assignment performance"],
      ["Assignment", "Category", "Type", "Due date", "Max marks", "Submitted", "On-time", "Late", "Overdue", "Graded", "Average marks", "Average %", "Submission rate %"],
      ...report.assignmentRows.map((a) => [a.title, a.category, a.type, a.dueDate, a.maxMarks, a.submitted, a.onTime, a.late, a.overdue, a.graded, a.avgMarks ?? "", a.avgPct ?? "", a.submissionRate]),
      [],
      ["Performance by category"],
      ["Category", "Assignments", "Graded hand-ins", "Average %"],
      ...report.categories.map((c) => [c.category, c.assignments, c.graded, c.avgPct]),
    ];
    const csv = "\uFEFF" + lines.map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadBlob(csv, "text/csv;charset=utf-8", `cohort-report-${slug(active.name)}.csv`);
    toast.success("CSV report downloaded");
  };

  const exportPdf = () => {
    if (!active || !report) { toast.error("Pick a cohort to export."); return; }
    const program = state.programs.find((p) => p.id === active.programId);
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    doc.setFillColor(4, 120, 87);
    doc.rect(0, 0, pageWidth, 56, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("AFRICA OF HOPE — Cohort Progress Report", 32, 26);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(`${active.name}${program ? ` · ${program.title}` : ""} · Period: ${periodLabel}`, 32, 43);

    doc.setTextColor(30, 41, 59);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Summary", 32, 78);
    autoTable(doc, {
      startY: 86,
      margin: { left: 32, right: 32 },
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 4 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
      head: [["Enrolled", "Assignments", "Submission rate", "On-time rate", "Late", "Overdue", "Average score", "Attendance", "At-risk"]],
      body: [strRow([
        report.summary.enrolled, report.summary.assignments, `${report.summary.submissionRate}%`, `${report.summary.onTimeRate}%`,
        report.summary.late, report.summary.overdue, report.summary.avgScorePct === null ? "—" : `${report.summary.avgScorePct}%`,
        report.summary.attendance === null ? "—" : `${report.summary.attendance}%`, report.summary.atRisk,
      ])],
    });

    let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Student performance", 32, y);
    autoTable(doc, {
      startY: y + 8,
      margin: { left: 32, right: 32 },
      theme: "striped",
      styles: { fontSize: 8.5, cellPadding: 3.5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
      head: [["Student", "Attendance %", "Assigned", "Submitted", "On-time", "Late", "Overdue", "Graded", "Avg marks", "Avg %", "Status"]],
      body: report.students.length
        ? report.students.map((s) => strRow([s.name, s.attendancePct === null ? "—" : `${s.attendancePct}%`, s.assigned, s.submitted, s.onTime, s.late, s.overdue, s.graded, s.avgMarks ?? "—", s.avgPct === null ? "—" : `${s.avgPct}%`, s.status]))
        : [strRow(["No enrolled students", "", "", "", "", "", "", "", "", "", ""])],
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 10 && data.cell.raw === "At risk") {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = "bold";
        }
      },
    });

    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    if (y > pageHeight - 140) { doc.addPage(); y = 48; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Assignment performance", 32, y);
    autoTable(doc, {
      startY: y + 8,
      margin: { left: 32, right: 32 },
      theme: "striped",
      styles: { fontSize: 8.5, cellPadding: 3.5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
      head: [["Assignment", "Category", "Type", "Due", "Max", "Submitted", "On-time", "Late", "Overdue", "Avg marks", "Avg %", "Rate %"]],
      body: report.assignmentRows.length
        ? report.assignmentRows.map((a) => strRow([a.title, a.category, a.type, a.dueDate, a.maxMarks, a.submitted, a.onTime, a.late, a.overdue, a.avgMarks ?? "—", a.avgPct === null ? "—" : `${a.avgPct}%`, `${a.submissionRate}%`]))
        : [strRow(["No assignments in this period", "", "", "", "", "", "", "", "", "", "", ""])],
    });

    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    if (report.categories.length > 0) {
      if (y > pageHeight - 110) { doc.addPage(); y = 48; }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Performance by category", 32, y);
      autoTable(doc, {
        startY: y + 8,
        margin: { left: 32, right: 32 },
        theme: "grid",
        styles: { fontSize: 8.5, cellPadding: 3.5 },
        headStyles: { fillColor: [4, 120, 87], textColor: 255 },
        head: [["Category", "Assignments", "Graded hand-ins", "Average %"]],
        body: report.categories.map((c) => strRow([c.category, c.assignments, c.graded, c.avgPct > 0 || c.graded > 0 ? `${c.avgPct}%` : "—"])),
      });
    }

    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p += 1) {
      doc.setPage(p);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(120, 130, 145);
      doc.text(`Generated ${new Date().toLocaleString()} · AFRICA OF HOPE portal`, 32, pageHeight - 16);
      doc.text(`Page ${p} of ${pages}`, pageWidth - 32, pageHeight - 16, { align: "right" });
    }
    doc.save(`cohort-report-${slug(active.name)}.pdf`);
    toast.success("PDF report downloaded");
  };

  if (cohorts.length === 0) {
    return (
      <div className="space-y-5">
        <SectionHeader title="Progress insights" subtitle="Completion, overdue work and at-risk students per cohort." />
        <EmptyState icon={TrendingUp} title="No cohorts to analyse" hint="Ask a school admin to assign you a batch." />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Progress insights"
        subtitle="Completion rates, overdue work and at-risk students across your cohorts, with period filters and report exports."
        action={
          <div className="flex flex-wrap items-end gap-2">
            <Select value={active?.id ?? ""} onValueChange={setCohortId}>
              <SelectTrigger className="w-52 max-w-full"><SelectValue placeholder="Select cohort" /></SelectTrigger>
              <SelectContent>
                {cohorts.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={exportCsv} disabled={!report}><FileSpreadsheet className="mr-1.5 h-4 w-4" /> CSV</Button>
            <Button size="sm" variant="outline" onClick={exportPdf} disabled={!report}><FileText className="mr-1.5 h-4 w-4" /> PDF</Button>
          </div>
        }
      />

      <div className={cn(panelClass, "flex flex-wrap items-end gap-3 p-4")}>
        <span className="flex items-center gap-1.5 pb-2 text-xs font-bold uppercase tracking-wide text-slate-500"><Filter className="h-4 w-4 text-emerald-700" /> Report period</span>
        <div><Label htmlFor="insights-from" className="text-xs">From (due / class date)</Label><Input id="insights-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-9 w-40" /></div>
        <div><Label htmlFor="insights-to" className="text-xs">To</Label><Input id="insights-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 h-9 w-40" /></div>
        {(from || to) && <Button size="sm" variant="ghost" className="mb-0.5" onClick={() => { setFrom(""); setTo(""); }}>Clear period</Button>}
        <span className="ml-auto pb-2 text-xs text-slate-500">Showing assignments due and attendance logged in: <strong className="text-slate-700">{periodLabel}</strong>{to && from && to < from ? " — check the dates (end is before start)" : ""}</span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="Students tracked" value={totals.enrolled} hint={`${cohorts.length} cohort${cohorts.length === 1 ? "" : "s"}`} />
        <StatCard icon={CheckCircle2} label="Avg completion" value={`${totals.avgCompletion}%`} hint="Handed-in work vs assigned" />
        <StatCard icon={Clock3} label="Overdue items" value={totals.overdue} tone="amber" hint="Past due without hand-in" />
        <StatCard icon={AlertTriangle} label="At-risk students" value={totals.atRisk} tone="rose" hint={active ? `In ${active.name}` : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(panelClass, "p-5")}>
          <h3 className="text-sm font-semibold text-slate-900">Completion & attendance by cohort</h3>
          <p className="mt-0.5 text-xs text-slate-500">Period: {periodLabel}. Share this view in staff meetings to agree follow-ups.</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perCohort} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-12} textAnchor="end" height={52} />
                <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip formatter={(v: unknown) => `${Number(v)}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="completion" name="Completion" fill="#047857" radius={[6, 6, 0, 0]} />
                <Bar dataKey="attendance" name="Attendance" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cn(panelClass, "p-5")}>
          <h3 className="text-sm font-semibold text-slate-900">Average score by assignment category{active ? ` — ${active.name}` : ""}</h3>
          <p className="mt-0.5 text-xs text-slate-500">Weighted by each assignment&apos;s maximum marks. Period: {periodLabel}.</p>
          {report && report.categories.some((c) => c.graded > 0) ? (
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.categories} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} interval={0} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} />
                  <Tooltip formatter={(v: unknown) => `${Number(v)}%`} />
                  <Bar dataKey="avgPct" name="Average score" fill="#0284c7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No graded work in this period yet. Marks appear here as soon as hand-ins are graded.</p>
          )}
        </div>
      </div>

      {report && (
        <>
          <div className={cn(panelClass, "p-5")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Cohort summary — {active?.name}</h3>
                <p className="mt-0.5 text-xs text-slate-500">Period: {periodLabel}. A hand-in counts when submitted or graded; overdue counts past-due work with no hand-in.</p>
              </div>
              <Badge variant="secondary" className="bg-emerald-50 text-emerald-800">{report.summary.enrolled} students · {report.summary.assignments} assignments</Badge>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {[
                ["Submission rate", `${report.summary.submissionRate}%`],
                ["On-time rate", `${report.summary.onTimeRate}%`],
                ["Late hand-ins", String(report.summary.late)],
                ["Average score", report.summary.avgScorePct === null ? "—" : `${report.summary.avgScorePct}%`],
                ["Attendance", report.summary.attendance === null ? "—" : `${report.summary.attendance}%`],
                ["Overdue items", String(report.summary.overdue)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 px-3 py-2">
                  <p className="text-lg font-bold text-slate-900">{value}</p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className={cn(panelClass, "overflow-x-auto p-5")}>
            <h3 className="text-sm font-semibold text-slate-900">Student performance{active ? ` — ${active.name}` : ""}</h3>
            <p className="mt-0.5 text-xs text-slate-500">Attendance in period, hand-ins, lateness, overdue work and average score.</p>
            <table className="mt-3 w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-2 font-semibold">Student</th>
                  <th className="px-2 py-2 text-right font-semibold">Attendance</th>
                  <th className="px-2 py-2 text-right font-semibold">Submitted</th>
                  <th className="px-2 py-2 text-right font-semibold">On-time</th>
                  <th className="px-2 py-2 text-right font-semibold">Late</th>
                  <th className="px-2 py-2 text-right font-semibold">Overdue</th>
                  <th className="px-2 py-2 text-right font-semibold">Average</th>
                  <th className="py-2 pl-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {report.students.length === 0 && (
                  <tr><td colSpan={8} className="py-4 text-center text-slate-500">No students are enrolled in this cohort.</td></tr>
                )}
                {report.students.map((s) => (
                  <tr key={s.sid} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-2 font-medium text-slate-800">{s.name}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.attendancePct === null ? "—" : `${s.attendancePct}%`}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.submitted}/{s.assigned}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.onTime}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.late}</td>
                    <td className={cn("px-2 py-2 text-right tabular-nums", s.overdue > 0 && "font-semibold text-rose-700")}>{s.overdue}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.avgPct === null ? "—" : `${s.avgPct}%`}</td>
                    <td className="py-2 pl-2">
                      <Badge variant="secondary" className={cn("text-[11px]", s.status === "At risk" ? "bg-rose-50 text-rose-700" : s.status === "Watch" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800")}>{s.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={cn(panelClass, "overflow-x-auto p-5")}>
            <h3 className="text-sm font-semibold text-slate-900">Assignment performance{active ? ` — ${active.name}` : ""}</h3>
            <p className="mt-0.5 text-xs text-slate-500">Hand-ins, lateness, marking progress and averages for each brief due in the period.</p>
            <table className="mt-3 w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-2 font-semibold">Assignment</th>
                  <th className="px-2 py-2 font-semibold">Category</th>
                  <th className="px-2 py-2 font-semibold">Due</th>
                  <th className="px-2 py-2 text-right font-semibold">Submitted</th>
                  <th className="px-2 py-2 text-right font-semibold">Late</th>
                  <th className="px-2 py-2 text-right font-semibold">Overdue</th>
                  <th className="px-2 py-2 text-right font-semibold">Graded</th>
                  <th className="px-2 py-2 text-right font-semibold">Avg marks</th>
                  <th className="py-2 pl-2 text-right font-semibold">Rate</th>
                </tr>
              </thead>
              <tbody>
                {report.assignmentRows.length === 0 && (
                  <tr><td colSpan={9} className="py-4 text-center text-slate-500">No assignments are due in this period.</td></tr>
                )}
                {report.assignmentRows.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-2 font-medium text-slate-800">{a.title}<span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">{a.type}</span></td>
                    <td className="px-2 py-2 text-slate-600">{a.category}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-slate-600">{a.dueDate}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{a.submitted}/{report.summary.enrolled}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{a.late}</td>
                    <td className={cn("px-2 py-2 text-right tabular-nums", a.overdue > 0 && "font-semibold text-rose-700")}>{a.overdue}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{a.graded}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{a.avgMarks === null ? "—" : `${a.avgMarks}/${a.maxMarks}`}</td>
                    <td className="py-2 pl-2 text-right tabular-nums">{a.submissionRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className={cn(panelClass, "p-5")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">At-risk students{active ? ` — ${active.name}` : ""}</h3>
            <p className="mt-0.5 text-xs text-slate-500">More than 30% absent, 1+ overdue item, or average below 50% in the selected period.</p>
          </div>
          {report && report.atRisk.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const lines = report.atRisk.map((s) => `• ${s.name} — ${s.reasons.join(", ")}`).join("\n");
                const text = encodeURIComponent(`At-risk follow-ups (${active?.name ?? ""}):\n${lines}`);
                window.open(`https://wa.me/?text=${text}`, "_blank", "noopener");
              }}
            >
              Share via WhatsApp
            </Button>
          )}
        </div>
        {!report || report.atRisk.length === 0 ? (
          <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">No at-risk students in this cohort for this period. Well done.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {report.atRisk.map((s) => (
              <li key={s.sid} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">{s.name}</span>
                  <span className="block text-[11px] text-slate-500">
                    {s.avgPct === null ? "No grades yet" : `Avg ${s.avgPct}%`} · {s.attendancePct === null ? "No attendance records" : `${s.attendancePct}% present`} · {s.overdue} overdue{s.late > 0 ? ` · ${s.late} late` : ""}
                  </span>
                </span>
                {s.reasons.map((r) => (
                  <Badge key={r} variant="secondary" className="bg-rose-50 text-rose-700">{r}</Badge>
                ))}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="flex items-center gap-1.5 text-xs text-slate-500"><Download className="h-3.5 w-3.5" /> CSV and PDF reports export the selected cohort and period for sharing or filing.</p>
    </div>
  );
}

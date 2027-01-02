import { useMemo, useState } from "react";
import { AlertTriangle, BarChart3, Download, FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { useAcademicFinanceReport } from "@/aoh/hooks/useAcademicFinanceReport";
import { isPendingApplicationStatus, workflowStatusLabel } from "@/aoh/lib/applicationStatus";
import { awardTitle, programmeCategoryOf, registrationFeeOf } from "@/aoh/lib/programDelivery";
import { durationLabel } from "@/aoh/lib/programDelivery";
import { Button } from "@/aoh/components/ui/button";
import { EmptyState, SectionHeader, StatCard, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

interface ReportSection {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  note?: string;
}

const money = (value: number) => `US$${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const pctText = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

const enrollmentStatusLabel = (status?: string | null) => {
  switch (status) {
    case "open": return "Open";
    case "closed": return "Closed";
    case "draft": return "Draft";
    case "cancelled": return "Cancelled";
    default: return "—";
  }
};

const modeName = (mode?: string | null) => {
  switch (mode) {
    case "online": return "Cohort-Based Learning (Online)";
    case "blended": return "Cohort-Based Learning (Blended)";
    case "onsite": return "Physical On-Site Training";
    case "self_paced": return "Self-Paced Learning";
    default: return "Not assigned to a cohort";
  }
};

const xmlEscape = (value: string | number) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function excelXml(sections: ReportSection[], generatedAt: string): string {
  const sheets = sections.map((section) => {
    const rows = [
      `<Row>${section.columns.map((c) => `<Cell><Data ss:Type="String">${xmlEscape(c)}</Data></Cell>`).join("")}</Row>`,
      ...section.rows.map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${xmlEscape(cell)}</Data></Cell>`).join("")}</Row>`),
      `<Row></Row>`,
      `<Row><Cell><Data ss:Type="String">${xmlEscape(section.note || "")}</Data></Cell></Row>`,
    ].join("");
    const sheetName = section.title.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Report";
    return `<Worksheet ss:Name="${xmlEscape(sheetName)}"><Table>${rows}</Table></Worksheet>`;
  }).join("");
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report info"><Table><Row><Cell><Data ss:Type="String">AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES — Academic Report</Data></Cell></Row><Row><Cell><Data ss:Type="String">Generated</Data></Cell><Cell><Data ss:Type="String">${xmlEscape(generatedAt)}</Data></Cell></Row></Table></Worksheet>${sheets}</Workbook>`;
}

function downloadFile(content: BlobPart, mime: string, filename: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Academic reporting: the single place for institutional totals, cohorts, modes, awards, finance and instructors. */
export default function AcademicReporting() {
  const { state } = useApp();
  const { summary: finance, error: financeError } = useAcademicFinanceReport();
  const [busy, setBusy] = useState(false);
  const generatedAt = useMemo(() => new Date().toLocaleString(), []);

  const report = useMemo(() => {
    const students = state.users.filter((u) => u.role === "Student");
    const registered = students.filter((u) => !isPendingApplicationStatus(u.status));
    const pending = students.filter((u) => isPendingApplicationStatus(u.status));
    const active = registered.filter((u) => u.status === "Active" || u.status === "Enrolled");
    const validCerts = state.certificates.filter((c) => c.status === "Valid");
    const completedStudentIds = new Set(validCerts.map((c) => c.studentId));

    // Applicants by programme.
    const applicantRows = state.programs.map((program) => {
      const enrolledStudents = registered.filter((u) => u.programIds.includes(program.id));
      const pendingApplicants = pending.filter((u) => u.programIds.includes(program.id));
      const byStatus = new Map<string, number>();
      for (const u of [...enrolledStudents, ...pendingApplicants]) {
        const label = workflowStatusLabel(u.status, u.cohortIds.length > 0 || state.cohorts.some((c) => c.studentIds.includes(u.id)));
        byStatus.set(label, (byStatus.get(label) || 0) + 1);
      }
      return {
        program,
        title: program.title,
        category: programmeCategoryOf(program),
        registered: enrolledStudents.length,
        pending: pendingApplicants.length,
        total: enrolledStudents.length + pendingApplicants.length,
        statusSummary: [...byStatus.entries()].map(([k, v]) => `${k}: ${v}`).join(", ") || "—",
      };
    }).filter((r) => r.total > 0 || r.program.published !== false);

    // Enrollment by cohort.
    const cohortRows = state.cohorts.map((cohort) => {
      const program = state.programs.find((p) => p.id === cohort.programId);
      const teacher = state.users.find((u) => u.id === cohort.teacherId);
      const enrolled = cohort.studentIds.length;
      return {
        cohort,
        name: cohort.name,
        intake: cohort.intakeName || cohort.intakeNumber || "—",
        program: program?.title || "—",
        mode: modeName(cohort.learningMode || program?.deliveryModes?.[0]),
        instructor: teacher?.name || "Unassigned",
        schedule: cohort.sessionSchedule ? cohort.sessionSchedule.replace("_", " ") : "—",
        start: cohort.startDate || "—",
        end: cohort.endDate || "—",
        deadline: cohort.registrationDeadline || "—",
        enrolled,
        status: enrollmentStatusLabel(cohort.enrollmentStatus),
      };
    });

    // Students by learning mode.
    const modeCounts = new Map<string, number>();
    for (const student of registered) {
      const cohorts = state.cohorts.filter((c) => c.studentIds.includes(student.id) || student.cohortIds.includes(c.id));
      const first = cohorts[0];
      const program = state.programs.find((p) => student.programIds.includes(p.id));
      const mode = first
        ? modeName(first.learningMode || program?.deliveryModes?.[0])
        : program?.selfPacedEnabled
          ? "Self-Paced Learning"
          : "Not assigned to a cohort";
      modeCounts.set(mode, (modeCounts.get(mode) || 0) + 1);
    }
    const modeRows = [...modeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([mode, count]) => [mode, count, pctText(count, registered.length)]);

    // Programme completion rates.
    const completionRows = state.programs.map((program) => {
      const enrolled = registered.filter((u) => u.programIds.includes(program.id));
      const completed = new Set(validCerts.filter((c) => c.programId === program.id).map((c) => c.studentId));
      return {
        program,
        title: program.title,
        category: programmeCategoryOf(program),
        enrolled: enrolled.length,
        completed: completed.size,
        rate: pctText(completed.size, enrolled.length),
      };
    }).filter((row) => row.enrolled > 0 || row.completed > 0);

    // Assessment results by programme.
    const assignmentById = new Map(state.assignments.map((a) => [a.id, a]));
    const cohortById = new Map(state.cohorts.map((c) => [c.id, c]));
    const graded = state.submissions.filter((s) => s.marks !== null && s.marks !== undefined);
    const assessmentByProgram = new Map<string, { graded: number; sumPct: number; passed: number }>();
    for (const submission of graded) {
      const assignment = assignmentById.get(submission.assignmentId);
      if (!assignment) continue;
      const cohort = cohortById.get(assignment.cohortId);
      const programId = cohort?.programId || "unknown";
      const max = Number(assignment.maxMarks) || 100;
      const pct = Math.max(0, Math.min(100, (Number(submission.marks) / max) * 100));
      const entry = assessmentByProgram.get(programId) || { graded: 0, sumPct: 0, passed: 0 };
      entry.graded += 1;
      entry.sumPct += pct;
      if (pct >= 50) entry.passed += 1;
      assessmentByProgram.set(programId, entry);
    }
    const assessmentRows = [...assessmentByProgram.entries()].map(([programId, entry]) => {
      const program = state.programs.find((p) => p.id === programId);
      return [
        program?.title || "Unknown programme",
        entry.graded,
        `${Math.round(entry.sumPct / Math.max(1, entry.graded))}%`,
        pctText(entry.passed, entry.graded),
      ];
    });
    const gradedTotal = graded.length;
    const gradedSumPct = [...assessmentByProgram.values()].reduce((sum, e) => sum + e.sumPct, 0);
    const passedTotal = [...assessmentByProgram.values()].reduce((sum, e) => sum + e.passed, 0);
    const averageScore = gradedTotal > 0 ? `${Math.round(gradedSumPct / gradedTotal)}%` : "—";
    const passRate = gradedTotal > 0 ? pctText(passedTotal, gradedTotal) : "—";

    // Certificate issuance by award and status.
    const certificateRows = state.programs.map((program) => {
      const certs = state.certificates.filter((c) => c.programId === program.id);
      const valid = certs.filter((c) => c.status === "Valid").length;
      const pendingCert = certs.filter((c) => c.status === "Pending Approval").length;
      const revoked = certs.filter((c) => c.status === "Revoked").length;
      if (certs.length === 0) return null;
      return {
        title: program.title,
        award: awardTitle(program),
        valid,
        pending: pendingCert,
        revoked,
        total: certs.length,
      };
    }).filter((row): row is NonNullable<typeof row> => row !== null);

    // Fees and payments collection: live database RPC, same source as the Finance Ledger.
    const incomeRows = (finance?.programmes ?? []).map((row) => ({
      title: row.title,
      fee: row.registrationFee,
      enrolled: row.students,
      expected: row.expected,
      collected: row.collected,
      outstanding: row.outstanding,
    }));
    const expectedTotal = finance?.totalExpected ?? 0;
    const collectedTotal = finance?.totalCollected ?? 0;
    const outstandingTotal = finance?.totalOutstanding ?? 0;

    // Instructor performance.
    const instructors = state.users.filter((u) => u.role === "Teacher-Instructor" || state.cohorts.some((c) => c.teacherId === u.id));
    const instructorRows = instructors.map((instructor) => {
      const cohorts = state.cohorts.filter((c) => c.teacherId === instructor.id);
      const studentIds = new Set(cohorts.flatMap((c) => c.studentIds));
      const studentSubmissions = graded.filter((s) => s.studentId && studentIds.has(s.studentId));
      const cohortAssignmentIds = new Set(state.assignments.filter((a) => cohorts.some((c) => c.id === a.cohortId)).map((a) => a.id));
      const gradedCount = studentSubmissions.filter((s) => cohortAssignmentIds.has(s.assignmentId)).length;
      let pass = 0;
      for (const s of studentSubmissions) {
        if (!cohortAssignmentIds.has(s.assignmentId)) continue;
        const a = assignmentById.get(s.assignmentId);
        const max = Number(a?.maxMarks) || 100;
        if ((Number(s.marks) / max) * 100 >= 50) pass += 1;
      }
      const completions = validCerts.filter((c) => studentIds.has(c.studentId)).length;
      if (cohorts.length === 0 && gradedCount === 0) return null;
      return {
        name: instructor.name,
        cohorts: cohorts.length,
        students: studentIds.size,
        graded: gradedCount,
        passRate: gradedCount > 0 ? pctText(pass, gradedCount) : "—",
        completions,
      };
    }).filter((row): row is NonNullable<typeof row> => row !== null);

    const sections: ReportSection[] = [
      {
        title: "Institution summary",
        columns: ["Measure", "Value"],
        rows: [
          ["Total registered students", registered.length],
          ["Pending applicants", pending.length],
          ["Active students", active.length],
          ["Students with a valid certificate", completedStudentIds.size],
          ["Valid certificates issued", validCerts.length],
          ["Graded assessment submissions", gradedTotal],
          ["Average assessment score", averageScore],
          ["Assessment pass rate", passRate],
          ["Expected fees (active programmes)", finance ? money(expectedTotal) : "Loading…"],
          ["Collected payments (Finance Ledger)", finance ? money(collectedTotal) : "Loading…"],
          ["Outstanding balances", finance ? money(outstandingTotal) : "Loading…"],
        ],
        note: `Generated ${generatedAt}. Finance figures are read live from the database: expected fees use each student's active programmes and collected payments use the same fee_transactions rows as the Finance Ledger. Tuition is sponsored separately from registration packages.`,
      },
      {
        title: "Programme catalogue",
        columns: ["Programme", "Category", "Duration", "Registration fee", "Award", "Published"],
        rows: state.programs.map((p) => [
          p.title,
          programmeCategoryOf(p),
          durationLabel(p),
          money(registrationFeeOf(p)),
          awardTitle(p),
          p.published === false ? "Draft" : "Published",
        ]),
      },
      {
        title: "Applicants by programme",
        columns: ["Programme", "Category", "Registered", "Pending", "Total", "Workflow statuses"],
        rows: applicantRows.map((r) => [r.title, r.category, r.registered, r.pending, r.total, r.statusSummary]),
      },
      {
        title: "Enrollment by cohort",
        columns: ["Cohort", "Intake", "Programme", "Learning mode", "Instructor", "Schedule", "Start", "End", "Register by", "Enrolled", "Status"],
        rows: cohortRows.map((r) => [r.name, r.intake, r.program, r.mode, r.instructor, r.schedule, r.start, r.end, r.deadline, r.enrolled, r.status]),
      },
      {
        title: "Students by learning mode",
        columns: ["Learning mode", "Students", "Share"],
        rows: modeRows,
      },
      {
        title: "Programme completion rates",
        columns: ["Programme", "Category", "Enrolled students", "Completed students", "Completion rate"],
        rows: completionRows.map((r) => [r.title, r.category, r.enrolled, r.completed, r.rate]),
      },
      {
        title: "Assessment results",
        columns: ["Programme", "Graded submissions", "Average score", "Pass rate"],
        rows: assessmentRows,
        note: "Pass mark is 50% of the assignment total. Only graded submissions are included.",
      },
      {
        title: "Certificate issuance",
        columns: ["Programme", "Approved award", "Valid", "Pending approval", "Revoked", "Total issued"],
        rows: certificateRows.map((r) => [r.title, r.award, r.valid, r.pending, r.revoked, r.total]),
      },
      {
        title: "Fees and payments collection",
        columns: ["Programme", "Registration fee", "Active course enrolments", "Expected fees", "Collected payments", "Outstanding balance"],
        rows: [
          ...incomeRows.map((r) => [r.title, money(r.fee), r.enrolled, money(r.expected), money(r.collected), money(r.outstanding)]),
          ["TOTAL", "", incomeRows.reduce((s, r) => s + r.enrolled, 0), money(expectedTotal), money(collectedTotal), money(outstandingTotal)],
        ],
        note: "Live from the database. Expected fees come from each student's active programmes. Active course enrolments count each student once per active programme, so the TOTAL can be larger than the unique active student count. Collected payments are the same fee_transactions rows as the Finance Ledger, split across a student's active programmes by programme fee.",
      },
      {
        title: "Instructor performance",
        columns: ["Instructor", "Cohorts", "Students", "Graded submissions", "Pass rate", "Valid completions"],
        rows: instructorRows.map((r) => [r.name, r.cohorts, r.students, r.graded, r.passRate, r.completions]),
      },
      {
        title: "Cohort progress",
        columns: ["Cohort", "Programme", "Intake", "Enrolled", "Start", "End", "Status"],
        rows: cohortRows.map((r) => [r.name, r.program, r.intake, r.enrolled, r.start, r.end, r.status]),
      },
    ];

    return { sections, registered: registered.length, pending: pending.length, active: active.length, validCerts: validCerts.length };
  }, [state, finance, generatedAt]);

  const exportExcel = () => {
    setBusy(true);
    try {
      downloadFile(excelXml(report.sections, generatedAt), "application/vnd.ms-excel;charset=utf-8", "africa-of-hope-academic-report.xls");
      toast.success("Excel report downloaded.");
    } catch {
      toast.error("Could not build the Excel report.");
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = () => {
    setBusy(true);
    try {
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      doc.setFontSize(15);
      doc.text("AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES", 40, 40);
      doc.setFontSize(11);
      doc.text("Academic Management Report", 40, 58);
      doc.setFontSize(8.5);
      doc.text(`Generated: ${generatedAt}`, 40, 72);
      let y = 88;
      for (const section of report.sections) {
        if (section.rows.length === 0) continue;
        if (y > 700) { doc.addPage(); y = 44; }
        doc.setFontSize(10.5);
        doc.text(section.title, 40, y);
        autoTable(doc, {
          head: [section.columns],
          body: section.rows.map((row) => row.map((cell) => String(cell ?? "—"))),
          startY: y + 8,
          margin: { left: 40, right: 40, bottom: 36 },
          styles: { fontSize: 7.5, cellPadding: 3, overflow: "linebreak" },
          headStyles: { fillColor: [4, 120, 87], textColor: 255 },
          alternateRowStyles: { fillColor: [248, 250, 252] },
        });
        const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;
        y = finalY + 24;
      }
      doc.save("africa-of-hope-academic-report.pdf");
      toast.success("PDF report downloaded.");
    } catch {
      toast.error("Could not build the PDF report.");
    } finally {
      setBusy(false);
    }
  };

  const showSection = (title: string) => report.sections.find((s) => s.title === title);

  const table = (title: string) => {
    const section = showSection(title);
    if (!section) return null;
    return (
      <div className={cn(panelClass, "overflow-hidden")}>
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">{section.title}</h3>
          {section.note && <p className="mt-0.5 text-xs text-slate-500">{section.note}</p>}
        </div>
        {section.rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500">No records for this report yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>{section.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {section.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, cellIdx) => <td key={cellIdx} className="px-3 py-2 text-slate-700">{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Academic Reporting"
        subtitle="Live totals, applicants, cohorts, learning modes, completion, assessments, awards, fees and payments collection and instructor performance"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={exportPdf}>
              <FileText className="mr-1.5 h-4 w-4" /> Export PDF
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={exportExcel}>
              <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Export Excel
            </Button>
          </div>
        }
      />

      {financeError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {financeError}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={BarChart3} label="Registered students" value={report.registered} />
        <StatCard icon={RefreshCw} label="Pending applications" value={report.pending} tone="amber" />
        <StatCard icon={Download} label="Active students" value={report.active} tone="emerald" />
        <StatCard icon={FileText} label="Valid certificates" value={report.validCerts} tone="slate" />
      </div>

      {state.users.length === 0 ? (
        <EmptyState icon={BarChart3} title="No live data yet" hint="Connect the Supabase backend to generate live academic reports." />
      ) : (
        <div className="space-y-4">
          {table("Institution summary")}
          {table("Programme catalogue")}
          {table("Applicants by programme")}
          {table("Students by learning mode")}
          {table("Programme completion rates")}
          {table("Assessment results")}
          {table("Certificate issuance")}
          {table("Fees and payments collection")}
          {table("Instructor performance")}
          {table("Enrollment by cohort")}
        </div>
      )}
    </div>
  );
}

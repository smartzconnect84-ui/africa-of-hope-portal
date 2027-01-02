import { useEffect, useState } from "react";
import type { CertificateBranding, WebsiteSettings } from "@/aoh/types";
import { resolveCertificateBranding } from "@/aoh/lib/certificateBrand";
import { tryCertificateQrDataUrl } from "@/aoh/lib/certificateQr";
import {
  formatLongDate,
  reportVerificationUrl,
  type ReportCardRecord,
} from "@/aoh/lib/gradeManagement";
import { cn } from "@/aoh/lib/utils";

export const REPORT_CARD_PRINT_CSS = `
@page { size: A4 portrait; margin: 9mm; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
  body * { visibility: hidden; }
  .aoh-report-card, .aoh-report-card * { visibility: visible; }
  .aoh-report-card {
    position: absolute !important; left: 0 !important; top: 0 !important;
    width: 100% !important; max-width: 100% !important; margin: 0 !important;
    border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
    overflow: visible !important; print-color-adjust: exact !important; -webkit-print-color-adjust: exact !important;
  }
  .aoh-report-no-print { display: none !important; }
  .aoh-report-table-wrap { overflow: visible !important; }
  .aoh-report-table { min-width: 0 !important; width: 100% !important; font-size: 10.5px !important; }
  .aoh-report-signatures { display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 8px !important; }
  .aoh-report-card section, .aoh-report-card tr, .aoh-report-card .aoh-report-signature { break-inside: avoid; }
}
`;

export function reportCardBranding(report: ReportCardRecord, settings?: WebsiteSettings | null): CertificateBranding {
  return resolveCertificateBranding({
    ...(settings?.certificate ?? {}),
    ...(report.branding_snapshot ?? {}),
  });
}

/** Prints one rendered official report card in an A4 portrait window. */
export function printReportCardElement(elementId: string, title: string): boolean {
  const node = document.getElementById(elementId);
  if (!node) return false;
  const win = window.open("", "_blank", "width=920,height=1100");
  if (!win) return false;
  const safeTitle = title.replace(/[&<>"]/g, (char) =>
    char === "&" ? "&amp;" : char === "<" ? "&lt;" : char === ">" ? "&gt;" : "&quot;",
  );
  const headAssets = Array.from(document.querySelectorAll('style,link[rel="stylesheet"]'))
    .map((el) => el.outerHTML)
    .join("");
  win.document.write(`<!doctype html><html><head><meta charset="utf-8" /><title>${safeTitle}</title>
<base href="${window.location.origin}/" />${headAssets}<style>${REPORT_CARD_PRINT_CSS}</style></head>
<body class="bg-white">${node.outerHTML}</body></html>`);
  win.document.close();
  win.focus();
  win.setTimeout?.(() => win.print(), 450);
  return true;
}

function useReportQr(url: string, enabled: boolean): string | null {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setQr(null);
    if (!enabled) return () => { active = false; };
    void tryCertificateQrDataUrl(url).then((value) => {
      if (active) setQr(value);
    });
    return () => { active = false; };
  }, [url, enabled]);
  return qr;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-emerald-900/10 bg-emerald-50/30 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800/80">{label}</p>
      <p className="mt-0.5 break-words text-[13px] font-semibold text-slate-900">{value || "—"}</p>
    </div>
  );
}

function scoreText(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return Number(value).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

function signatureTitle(key: string): string {
  if (key === "cohort_sponsor") return "Signed: Cohort Sponsor";
  if (key === "registrar") return "Signed: Registrar";
  return "Approved: DOE/CEO";
}

export default function ReportCardDocument({
  report,
  websiteSettings,
  logoUrl,
  id,
  className,
}: {
  report: ReportCardRecord;
  websiteSettings?: WebsiteSettings | null;
  logoUrl?: string;
  id?: string;
  className?: string;
}) {
  const branding = reportCardBranding(report, websiteSettings);
  const publicStatus = report.status === "issued" || report.status === "superseded";
  const verificationUrl = reportVerificationUrl(report, branding);
  const qr = useReportQr(verificationUrl, publicStatus && report.status === "issued");
  const student = report.student_snapshot ?? {};
  const attendance = report.attendance_snapshot ?? {};
  const remarks = report.remarks_snapshot ?? {};
  const scores = [...(report.scores_snapshot ?? [])].sort((a, b) => a.no - b.no);
  const bands = [...(report.policy_snapshot?.bands ?? [])].sort((a, b) => b.min_percent - a.min_percent);
  const passMark = Number(report.policy_snapshot?.pass_mark ?? 50);
  const signatureMap = new Map((report.signatures ?? []).map((signature) => [signature.role_key, signature]));
  const signatureAreas = ["cohort_sponsor", "registrar", "doe_ceo"] as const;

  const attendanceRows: Array<[string, string]> = [];
  if (attendance.data_available) {
    if (attendance.attendance_rate !== null && attendance.attendance_rate !== undefined) {
      const fraction = attendance.attendance_total
        ? ` (${attendance.attendance_present ?? 0} of ${attendance.attendance_total} records)`
        : "";
      attendanceRows.push(["Attendance Rate", `${scoreText(attendance.attendance_rate)}%${fraction}`]);
    }
    if (attendance.required_activities !== null && attendance.required_activities !== undefined) {
      attendanceRows.push(["Required Learning Activities", String(attendance.required_activities)]);
    }
    if (attendance.completed_activities !== null && attendance.completed_activities !== undefined) {
      attendanceRows.push(["Completed Learning Activities", String(attendance.completed_activities)]);
    }
    if (attendance.learning_progress !== null && attendance.learning_progress !== undefined) {
      attendanceRows.push(["Learning Progress", `${scoreText(attendance.learning_progress)}%`]);
    }
    if (attendance.course_completion_status) {
      attendanceRows.push(["Course Completion Status", attendance.course_completion_status.replace(/_/g, " ")]);
    }
  }

  return (
    <article
      id={id}
      className={cn(
        "aoh-report-card mx-auto w-full min-w-0 max-w-[840px] overflow-hidden rounded-xl border border-emerald-900/15 bg-white text-slate-900 shadow-sm",
        className,
      )}
      style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
      aria-label={`Official report card for ${student.student_name ?? "student"}`}
    >
      {/* Brand header */}
      <header className="bg-[#16803C] px-4 py-4 text-white sm:px-7 sm:py-5">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={`${branding.institutionName} logo`}
              className="h-14 w-14 shrink-0 rounded-full bg-white/10 object-contain p-1 sm:h-16 sm:w-16"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F3D77A] sm:text-xs">
              {branding.parentName}
            </p>
            <h1 className="mt-0.5 break-words text-sm font-extrabold uppercase tracking-wide sm:text-lg">
              {branding.institutionName}
            </h1>
            <p className="mt-1 text-[10px] text-emerald-50 sm:text-xs">
              A Not-for-Profit Institution for Practical Hope
            </p>
            <p className="mt-1 text-[10px] font-semibold text-[#F3D77A] sm:text-xs">
              “Give Hope. Educate. Empower.”
            </p>
          </div>
        </div>
      </header>
      <div className="h-1.5 bg-[#D4AF37]" />

      <div className="space-y-5 px-4 py-5 sm:px-7 sm:py-6">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="min-w-0">
            <h2 className="text-center text-base font-extrabold tracking-wide text-[#0F5F2E] sm:text-xl">
              OFFICIAL STUDENT REPORT CARD
            </h2>
            <p className="mt-0.5 text-center text-[11px] text-slate-500">
              Academic Performance, Assessment and Progress Record
            </p>
          </div>
          <div className="rounded-lg border border-emerald-900/10 bg-emerald-50/60 px-3 py-2 text-[10px] leading-relaxed text-slate-700 sm:text-[11px]">
            <p><span className="font-bold text-emerald-900">Report ID:</span> <span className="font-mono">{report.report_id}</span></p>
            <p><span className="font-bold text-emerald-900">Verification Code:</span> <span className="font-mono">{report.verification_code}</span></p>
          </div>
        </div>

        {report.status !== "issued" && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-center text-[11px] font-semibold text-amber-900 sm:text-xs">
            {report.status === "superseded"
              ? "SUPERSEDED — this version is kept for history. Verify the current report ID with the registrar."
              : report.status === "pending_signatures"
                ? "PENDING SIGNATURES — not official until all three signature areas are signed and issuance is authorized."
                : `NOT OFFICIAL — this report card is ${report.status.toUpperCase()}.`}
          </div>
        )}

        {/* Student information */}
        <section aria-label="Student information">
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="Student Name" value={student.student_name ?? ""} />
            <Field label="Student ID" value={student.student_number ?? ""} />
            <Field label="Programme" value={student.programme_title ?? ""} />
            <Field label="Learning Type" value={student.learning_type ?? ""} />
            <Field label="Cohort / Class" value={student.cohort_name ?? ""} />
            <Field label="Instructor" value={student.instructor_name ?? ""} />
            <Field label="Academic Session" value={student.session_name ?? ""} />
            <Field label="Reporting Period" value={student.period_name ?? ""} />
            <Field label="Date Issued" value={report.issue_date ? formatLongDate(report.issue_date) : "Pending"} />
            <Field label="Result Status" value={report.result_status ?? ""} />
          </div>
        </section>

        {/* Assessment table */}
        <section aria-label="Academic performance">
          <h3 className="mb-2 border-l-4 border-[#16803C] pl-2 text-xs font-bold uppercase tracking-wide text-[#0F5F2E]">
            Academic Performance
          </h3>
          <div className="aoh-report-table-wrap w-full overflow-x-auto">
            <table className="aoh-report-table w-full min-w-[560px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="bg-[#16803C] text-white">
                  <th className="border border-emerald-800/40 px-2 py-2 text-center font-bold">No.</th>
                  <th className="border border-emerald-800/40 px-2 py-2 font-bold">Assessment Component</th>
                  <th className="border border-emerald-800/40 px-2 py-2 text-center font-bold">Max Points</th>
                  <th className="border border-emerald-800/40 px-2 py-2 text-center font-bold">Score Obtained</th>
                  <th className="border border-emerald-800/40 px-2 py-2 text-center font-bold">Percentage</th>
                </tr>
              </thead>
              <tbody>
                {scores.map((row) => (
                  <tr key={row.key} className="even:bg-slate-50/70">
                    <td className="border border-slate-200 px-2 py-1.5 text-center tabular-nums">{row.no}</td>
                    <td className="border border-slate-200 px-2 py-1.5 font-medium">{row.name}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-center tabular-nums">{scoreText(row.max_points)}</td>
                    <td className={cn("border border-slate-200 px-2 py-1.5 text-center tabular-nums", row.score === null && "italic text-rose-600")}>
                      {scoreText(row.score)}
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-center tabular-nums">
                      {row.percentage === null || row.percentage === undefined ? "—" : `${scoreText(row.percentage)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50 font-bold text-[#0F5F2E]">
                  <td className="border border-emerald-200 px-2 py-2" colSpan={2}>TOTAL</td>
                  <td className="border border-emerald-200 px-2 py-2 text-center tabular-nums">
                    {scoreText(scores.reduce((sum, row) => sum + Number(row.max_points || 0), 0))}
                  </td>
                  <td className="border border-emerald-200 px-2 py-2 text-center tabular-nums">{scoreText(report.total_score)}</td>
                  <td className="border border-emerald-200 px-2 py-2 text-center tabular-nums">{scoreText(report.percentage)}%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Final result */}
        <section aria-label="Final result">
          <h3 className="mb-2 border-l-4 border-[#16803C] pl-2 text-xs font-bold uppercase tracking-wide text-[#0F5F2E]">
            Final Result
          </h3>
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Total Score", `${scoreText(report.total_score)} / 100`],
              ["Percentage", `${scoreText(report.percentage)}%`],
              ["Final Grade", report.final_grade || "—"],
              ["Academic Remark", report.academic_remark || "—"],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-lg border border-emerald-900/15 bg-emerald-50/60 px-2.5 py-2.5 text-center">
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-1 break-words text-sm font-extrabold text-[#0F5F2E]">{value}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Grading scale */}
        <section aria-label="Approved grading scale">
          <h3 className="mb-2 border-l-4 border-[#16803C] pl-2 text-xs font-bold uppercase tracking-wide text-[#0F5F2E]">
            Approved Grading Scale
          </h3>
          <div className="aoh-report-table-wrap w-full overflow-x-auto">
            <table className="aoh-report-table w-full min-w-[460px] border-collapse text-left text-[11.5px]">
              <thead>
                <tr className="bg-[#0F5F2E] text-white">
                  <th className="border border-emerald-950/30 px-2 py-1.5 text-center font-bold">Grade</th>
                  <th className="border border-emerald-950/30 px-2 py-1.5 text-center font-bold">Percentage Range</th>
                  <th className="border border-emerald-950/30 px-2 py-1.5 font-bold">Remark</th>
                  <th className="border border-emerald-950/30 px-2 py-1.5 text-center font-bold">Result</th>
                </tr>
              </thead>
              <tbody>
                {bands.map((band) => (
                  <tr key={band.grade} className="even:bg-slate-50/70">
                    <td className="border border-slate-200 px-2 py-1.5 text-center font-bold">{band.grade}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-center tabular-nums">
                      {scoreText(band.min_percent)}% – {scoreText(band.max_percent)}%
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5">{band.remark}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-center">
                      {Number(band.min_percent) >= passMark ? "Pass" : "Fail"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Attendance and progress from real data only */}
        {attendanceRows.length > 0 && (
          <section aria-label="Attendance and learning participation">
            <h3 className="mb-2 border-l-4 border-[#16803C] pl-2 text-xs font-bold uppercase tracking-wide text-[#0F5F2E]">
              Attendance &amp; Learning Participation
            </h3>
            <dl className="grid min-w-0 grid-cols-1 gap-1.5 sm:grid-cols-2">
              {attendanceRows.map(([label, value]) => (
                <div key={label} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-[11.5px]">
                  <dt className="font-semibold text-slate-600">{label}</dt>
                  <dd className="break-words text-right font-bold text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {/* Instructor remarks */}
        <section aria-label="Instructor remarks">
          <h3 className="mb-2 border-l-4 border-[#16803C] pl-2 text-xs font-bold uppercase tracking-wide text-[#0F5F2E]">
            Instructor Remarks
          </h3>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              ["Observations", remarks.observations],
              ["Strengths", remarks.strengths],
              ["Areas to Improve", remarks.improvement_areas],
              ["Recommendations", remarks.recommendations],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800/80">{label}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-slate-700">
                  {(value ?? "").trim() || "Not recorded."}
                </p>
              </div>
            ))}
          </div>
          {report.class_remarks?.trim() && (
            <div className="mt-2 min-w-0 rounded-lg border border-emerald-900/10 bg-emerald-50/40 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800/80">Class Remarks</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-slate-700">{report.class_remarks}</p>
            </div>
          )}
        </section>

        {/* Exactly three signature areas */}
        <section aria-label="Authorization and signatures">
          <h3 className="mb-2 border-l-4 border-[#16803C] pl-2 text-xs font-bold uppercase tracking-wide text-[#0F5F2E]">
            Authorization &amp; Signatures
          </h3>
          <div className="aoh-report-signatures grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
            {signatureAreas.map((roleKey) => {
              const signature = signatureMap.get(roleKey);
              const signed = signature?.status === "signed" && !!signature.signed_at;
              return (
                <div key={roleKey} className="aoh-report-signature min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
                  <p className="text-[10px] font-bold text-[#0F5F2E]">{signatureTitle(roleKey)}</p>
                  <div className="flex h-14 items-center justify-center overflow-hidden">
                    {signed && signature?.signature_method === "upload" && signature.signature_data ? (
                      <img
                        src={signature.signature_data}
                        alt={`Signature of ${signature.signer_name ?? "authorized signer"}`}
                        className="max-h-14 max-w-full object-contain"
                      />
                    ) : signed ? (
                      <span className="break-words text-center text-sm font-semibold italic text-slate-800">
                        {signature?.signer_name ?? "Signed"}
                      </span>
                    ) : (
                      <span className="text-[11px] italic text-slate-400">Pending signature</span>
                    )}
                  </div>
                  <div className="border-t border-slate-500 pt-1.5">
                    <p className="break-words text-[11px] font-bold text-slate-900">
                      {signed ? (signature?.signer_name ?? "—") : "Name: —"}
                    </p>
                    <p className="break-words text-[10px] text-slate-500">
                      {signed ? (signature?.signer_title ?? "Authorized signer") : "Title: —"}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Date: {signed ? formatLongDate(signature?.signed_at) : "—"}
                    </p>
                    {signed && (
                      <p className="mt-0.5 text-[9px] font-semibold text-[#A9822A]">
                        {signature?.signature_method === "upload" ? "Handwritten signature on file" : "Signed digitally"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Footer */}
      <footer className="border-t-2 border-[#D4AF37] bg-[#F5F8F6] px-4 py-3.5 sm:px-7">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-52 space-y-0.5 text-[9.5px] leading-relaxed text-slate-600">
            <p>
              <span className="font-bold text-slate-800">Report ID:</span> <span className="font-mono">{report.report_id}</span>
              {"  ·  "}
              <span className="font-bold text-slate-800">Verification Code:</span> <span className="font-mono">{report.verification_code}</span>
            </p>
            <p>
              <span className="font-bold text-slate-800">Date Issued:</span>{" "}
              {report.issue_date ? formatLongDate(report.issue_date) : "Pending issuance"}
            </p>
            <p className="break-all">
              {publicStatus ? `Verify at: ${verificationUrl}` : "Public verification opens after the report card is issued."}
            </p>
            <p className="break-words">
              {[branding.websiteUrl, branding.contactEmail, branding.contactPhone, branding.contactAddress].filter(Boolean).join(" · ")}
            </p>
            <p className="break-words">
              {branding.parentName} · “Give Hope. Educate. Empower.”
            </p>
          </div>
          {report.status === "issued" && qr ? (
            <figure className="shrink-0 text-center">
              <img src={qr} alt="Report card verification QR code" className="h-20 w-20 rounded bg-white p-0.5" />
              <figcaption className="mt-0.5 text-[8.5px] text-slate-500">Scan to verify</figcaption>
            </figure>
          ) : null}
        </div>
      </footer>
    </article>
  );
}

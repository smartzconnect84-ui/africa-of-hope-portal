import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { WebsiteSettings } from "@/aoh/types";
import { resolveCertificateBranding } from "./certificateBrand";
import { tryCertificateQrDataUrl } from "./certificateQr";
import {
  formatLongDate,
  reportCardFilename,
  reportVerificationUrl,
  type ReportCardRecord,
} from "./gradeManagement";

type Branding = ReturnType<typeof resolveCertificateBranding>;

const GREEN: [number, number, number] = [22, 128, 60];
const GREEN_DEEP: [number, number, number] = [15, 95, 46];
const GOLD: [number, number, number] = [212, 175, 55];
const INK: [number, number, number] = [28, 28, 28];
const MUTED: [number, number, number] = [75, 85, 99];
const LIGHT_GREEN: [number, number, number] = [235, 244, 238];

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;

type PdfWithTable = jsPDF & { lastAutoTable?: { finalY: number } };

export interface ReportCardPdfOptions {
  websiteSettings?: WebsiteSettings | null;
  logoUrl?: string;
}

export function reportCardBranding(report: ReportCardRecord, settings?: WebsiteSettings | null): Branding {
  return resolveCertificateBranding({
    ...(settings?.certificate ?? {}),
    ...(report.branding_snapshot ?? {}),
  });
}

async function fetchImageDataUrl(url: string | undefined | null): Promise<string | null> {
  const value = (url ?? "").trim();
  if (!value) return null;
  if (/^data:image\//i.test(value)) return value;
  try {
    const res = await fetch(value, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!/^image\//i.test(blob.type)) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function scoreText(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return Number(value).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

function addPageHeader(doc: jsPDF, branding: Branding): void {
  doc.setFillColor(...GREEN);
  doc.rect(0, 0, PAGE_W, 18, "F");
  doc.setFillColor(...GOLD);
  doc.rect(0, 18, PAGE_W, 1.2, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(branding.parentName.toUpperCase(), MARGIN, 7.5);
  doc.setFontSize(9.5);
  doc.text(branding.institutionName.toUpperCase(), MARGIN, 12.8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(255, 235, 170);
  doc.text("Official Report Card", PAGE_W - MARGIN, 12.8, { align: "right" });
}

function drawFooter(doc: jsPDF, report: ReportCardRecord, branding: Branding, qrDataUrl: string | null, verificationUrl: string): void {
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    const top = PAGE_H - 27;
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, top, PAGE_W - MARGIN, top);
    doc.setTextColor(...MUTED);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    const left = [
      `Report ID: ${report.report_id}   ·   Verification Code: ${report.verification_code}   ·   Date Issued: ${report.issue_date ? formatLongDate(report.issue_date) : "Pending"}`,
      "Verify at: " + verificationUrl,
      [branding.websiteUrl, branding.contactEmail, branding.contactPhone, branding.contactAddress].filter(Boolean).join("  ·  "),
      `${branding.parentName}  ·  “Give Hope. Educate. Empower.”  ·  Page ${page} of ${pages}`,
    ];
    left.forEach((line, index) => {
      const fitted = doc.splitTextToSize(line, qrDataUrl ? CONTENT_W - 19 : CONTENT_W) as string[];
      doc.text(fitted[0] ?? "", MARGIN, top + 4 + index * 4.2);
    });
    if (qrDataUrl) {
      try {
        doc.addImage(qrDataUrl, "PNG", PAGE_W - MARGIN - 15, top + 1.5, 15, 15, undefined, "FAST");
      } catch {
        // The written report ID and code still verify the document.
      }
    }
  }
}

function sectionTitle(doc: jsPDF, title: string, y: number): number {
  doc.setFillColor(...GREEN);
  doc.rect(MARGIN, y, 2.2, 5, "F");
  doc.setTextColor(...GREEN_DEEP);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(title.toUpperCase(), MARGIN + 4, y + 4);
  return y + 7;
}

function paragraphBlock(
  doc: jsPDF,
  label: string,
  value: string | undefined | null,
  y: number,
  setY: (next: number) => void,
  options?: { box?: boolean },
): number {
  const text = (value ?? "").trim() || "Not recorded.";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...GREEN_DEEP);
  const lines = doc.splitTextToSize(text, CONTENT_W - 4) as string[];
  const height = 4.2 + lines.length * 3.7 + 2;
  if (y + height > PAGE_H - 34) {
    doc.addPage();
    y = 24;
  }
  if (options?.box) {
    doc.setFillColor(248, 250, 249);
    doc.setDrawColor(226, 232, 228);
    doc.roundedRect(MARGIN, y, CONTENT_W, height, 1.5, 1.5, "FD");
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...GREEN_DEEP);
  doc.text(label, MARGIN + (options?.box ? 2.5 : 0), y + 4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(...INK);
  doc.text(lines, MARGIN + (options?.box ? 2.5 : 0), y + 7.8);
  setY(y + height + 1.4);
  return y + height + 1.4;
}

function drawSignatures(doc: jsPDF, report: ReportCardRecord, y: number, setY: (next: number) => void): void {
  const areas = [
    { key: "cohort_sponsor" as const, label: "Signed: Cohort Sponsor" },
    { key: "registrar" as const, label: "Signed: Registrar" },
    { key: "doe_ceo" as const, label: "Approved: DOE/CEO" },
  ];
  const height = 37;
  if (y + height > PAGE_H - 34) {
    doc.addPage();
    y = 24;
  }
  const gap = 4;
  const colW = (CONTENT_W - gap * 2) / 3;
  const sigMap = new Map((report.signatures ?? []).map((signature) => [signature.role_key, signature]));
  areas.forEach((area, index) => {
    const x = MARGIN + index * (colW + gap);
    const signature = sigMap.get(area.key);
    const signed = signature?.status === "signed" && !!signature.signed_at;
    doc.setDrawColor(226, 232, 228);
    doc.setFillColor(252, 253, 252);
    doc.roundedRect(x, y, colW, height, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(...GREEN_DEEP);
    doc.text(area.label, x + 2, y + 4.2);

    const imageTop = y + 6;
    const imageHeight = 12.5;
    if (signed && signature.signature_method === "upload" && signature.signature_data) {
      try {
        const type = /^data:image\/jpe?g/i.test(signature.signature_data) ? "JPEG" : "PNG";
        doc.addImage(signature.signature_data, type, x + 3, imageTop, colW - 6, imageHeight, undefined, "FAST");
      } catch {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(9.5);
        doc.setTextColor(...INK);
        doc.text(signature.signer_name ?? "Signed", x + colW / 2, imageTop + 8, { align: "center", maxWidth: colW - 6 });
      }
    } else if (signed) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9.5);
      doc.setTextColor(...INK);
      doc.text(signature.signer_name ?? "Signed", x + colW / 2, imageTop + 8, { align: "center", maxWidth: colW - 6 });
    } else {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7.5);
      doc.setTextColor(150, 156, 160);
      doc.text("Pending signature", x + colW / 2, imageTop + 8, { align: "center" });
    }
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.3);
    doc.line(x + 3, y + 20.5, x + colW - 3, y + 20.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(...INK);
    doc.text(signed ? (signature.signer_name ?? "—") : "Name: —", x + 3, y + 24.3, { maxWidth: colW - 6 });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(...MUTED);
    doc.text(signed ? (signature.signer_title ?? "Authorized signer") : "Title: —", x + 3, y + 28, { maxWidth: colW - 6 });
    doc.text(signed ? `Date: ${formatLongDate(signature.signed_at)}` : "Date: —", x + 3, y + 31.7, { maxWidth: colW - 6 });
    if (signed) {
      doc.setFontSize(6.3);
      doc.setTextColor(...GOLD);
      doc.text(signature.signature_method === "upload" ? "Handwritten signature on file" : "Signed digitally", x + 3, y + 35.2);
    }
  });
  setY(y + height + 3);
}

/**
 * Builds the A4 official report card PDF from the stored report-card data.
 * It is drawn with vector text and tables (not a browser screenshot) and uses
 * only the recorded scores, remarks, attendance/progress and signatures.
 */
export async function buildReportCardPdf(
  report: ReportCardRecord,
  options: ReportCardPdfOptions = {},
): Promise<jsPDF> {
  const branding = reportCardBranding(report, options.websiteSettings);
  const verificationUrl = reportVerificationUrl(report, branding);
  const [qrDataUrl, logoDataUrl] = await Promise.all([
    report.status === "issued" || report.status === "superseded" ? tryCertificateQrDataUrl(verificationUrl) : Promise.resolve(null),
    fetchImageDataUrl(options.logoUrl),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: `Official Student Report Card — ${report.student_snapshot?.student_name ?? "Student"}`,
    subject: `${report.student_snapshot?.programme_title ?? ""} (${report.report_id})`,
    author: branding.institutionName,
    creator: branding.institutionName,
  });

  // Header band
  doc.setFillColor(...GREEN);
  doc.rect(0, 0, PAGE_W, 31, "F");
  if (logoDataUrl) {
    try {
      const type = /^data:image\/jpe?g/i.test(logoDataUrl) ? "JPEG" : "PNG";
      doc.addImage(logoDataUrl, type, MARGIN, 5.2, 20, 20, undefined, "FAST");
    } catch {
      // Text branding remains complete without the logo.
    }
  }
  const headerX = logoDataUrl ? MARGIN + 24 : MARGIN;
  doc.setTextColor(212, 175, 55);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(branding.parentName.toUpperCase(), headerX, 9);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11.3);
  doc.text(branding.institutionName.toUpperCase(), headerX, 15.2, { maxWidth: PAGE_W - headerX - 12 });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(226, 245, 232);
  doc.text("A Not-for-Profit Institution for Practical Hope", headerX, 21);
  doc.setTextColor(255, 235, 170);
  doc.setFont("helvetica", "bold");
  doc.text("“Give Hope. Educate. Empower.”", headerX, 26.2);
  doc.setFillColor(...GOLD);
  doc.rect(0, 31, PAGE_W, 1.4, "F");

  doc.setTextColor(...GREEN_DEEP);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("OFFICIAL STUDENT REPORT CARD", PAGE_W / 2, 40, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED);
  doc.text("Academic Performance, Assessment and Progress Record", PAGE_W / 2, 45, { align: "center" });

  let y = 50;
  if (report.status !== "issued") {
    doc.setFillColor(255, 244, 214);
    doc.setDrawColor(...GOLD);
    doc.roundedRect(MARGIN, y, CONTENT_W, 7.5, 1.5, 1.5, "FD");
    doc.setTextColor(120, 82, 10);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(
      report.status === "superseded"
        ? "SUPERSEDED — this version is kept for history. Verify the current report ID with the registrar."
        : report.status === "pending_signatures"
          ? "PENDING SIGNATURES — not official until all three signature areas are signed and issuance is authorized."
          : "NOT OFFICIAL — this report card is " + report.status.toUpperCase(),
      PAGE_W / 2,
      y + 5,
      { align: "center" },
    );
    y += 11;
  }

  // Student information
  const student = report.student_snapshot ?? {};
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    theme: "plain",
    styles: { font: "helvetica", fontSize: 8.1, cellPadding: 1.5, textColor: INK, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 29, fontStyle: "bold", textColor: GREEN_DEEP },
      1: { cellWidth: 62 },
      2: { cellWidth: 29, fontStyle: "bold", textColor: GREEN_DEEP },
      3: { cellWidth: 62 },
    },
    body: [
      ["Student Name", student.student_name ?? "—", "Student ID", student.student_number || "—"],
      ["Programme", student.programme_title ?? "—", "Learning Type", student.learning_type || "—"],
      ["Cohort / Class", student.cohort_name ?? "—", "Instructor", student.instructor_name || "—"],
      ["Academic Session", student.session_name ?? "—", "Reporting Period", student.period_name ?? "—"],
      ["Date Issued", report.issue_date ? formatLongDate(report.issue_date) : "Pending", "Result Status", report.result_status || "—"],
    ],
  });
  y = ((doc as PdfWithTable).lastAutoTable?.finalY ?? y) + 4;

  // Academic performance table (the recorded components)
  y = sectionTitle(doc, "Academic Performance", y);
  const scores = [...(report.scores_snapshot ?? [])].sort((a, b) => a.no - b.no);
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    theme: "grid",
    head: [["No.", "Assessment Component", "Max Points", "Score Obtained", "Percentage"]],
    body: scores.map((row) => [
      String(row.no),
      row.name,
      scoreText(row.max_points),
      scoreText(row.score),
      row.percentage === null || row.percentage === undefined ? "—" : `${scoreText(row.percentage)}%`,
    ]),
    foot: [[
      "",
      "TOTAL",
      scoreText(scores.reduce((sum, row) => sum + Number(row.max_points || 0), 0)),
      scoreText(report.total_score),
      `${scoreText(report.percentage)}%`,
    ]],
    styles: { font: "helvetica", fontSize: 8.2, cellPadding: 2, textColor: INK, lineColor: [220, 228, 222], lineWidth: 0.2 },
    headStyles: { fillColor: GREEN, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.1, halign: "center" },
    footStyles: { fillColor: LIGHT_GREEN, textColor: GREEN_DEEP, fontStyle: "bold", fontSize: 8.4 },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 88 },
      2: { cellWidth: 27, halign: "center" },
      3: { cellWidth: 31, halign: "center" },
      4: { cellWidth: 26, halign: "center" },
    },
  });
  y = ((doc as PdfWithTable).lastAutoTable?.finalY ?? y) + 4;

  // Final result boxes
  if (y + 20 > PAGE_H - 34) {
    doc.addPage();
    y = 24;
  }
  y = sectionTitle(doc, "Final Result", y);
  const boxes = [
    { label: "Total Score", value: `${scoreText(report.total_score)} / 100` },
    { label: "Percentage", value: `${scoreText(report.percentage)}%` },
    { label: "Final Grade", value: report.final_grade || "—" },
    { label: "Academic Remark", value: report.academic_remark || "—" },
  ];
  const boxGap = 3;
  const boxW = (CONTENT_W - boxGap * 3) / 4;
  boxes.forEach((box, index) => {
    const x = MARGIN + index * (boxW + boxGap);
    doc.setFillColor(...LIGHT_GREEN);
    doc.setDrawColor(201, 222, 208);
    doc.roundedRect(x, y, boxW, 14.5, 1.6, 1.6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(box.label.toUpperCase(), x + boxW / 2, y + 4.2, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(box.value.length > 14 ? 7.4 : 10);
    doc.setTextColor(...GREEN_DEEP);
    doc.text(String(box.value), x + boxW / 2, y + 10.2, { align: "center", maxWidth: boxW - 4 });
  });
  y += 18;

  // Approved grading scale
  y = sectionTitle(doc, "Approved Grading Scale", y);
  const bands = [...(report.policy_snapshot?.bands ?? [])].sort((a, b) => b.min_percent - a.min_percent);
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    theme: "grid",
    head: [["Grade", "Percentage Range", "Remark", "Result"]],
    body: bands.map((band) => [
      band.grade,
      `${scoreText(band.min_percent)}% – ${scoreText(band.max_percent)}%`,
      band.remark,
      Number(band.min_percent) >= Number(report.policy_snapshot?.pass_mark ?? 50) ? "Pass" : "Fail",
    ]),
    styles: { font: "helvetica", fontSize: 7.9, cellPadding: 1.5, textColor: INK, lineColor: [220, 228, 222], lineWidth: 0.2 },
    headStyles: { fillColor: GREEN_DEEP, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.6 },
    columnStyles: {
      0: { cellWidth: 22, halign: "center", fontStyle: "bold" },
      1: { cellWidth: 48, halign: "center" },
      2: { cellWidth: 82 },
      3: { cellWidth: 30, halign: "center" },
    },
  });
  y = ((doc as PdfWithTable).lastAutoTable?.finalY ?? y) + 4;

  // Attendance and learning progress (only when real data exists)
  const attendance = report.attendance_snapshot ?? {};
  if (attendance.data_available) {
    const attendanceRows: string[][] = [];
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
    if (attendanceRows.length > 0) {
      if (y + 18 > PAGE_H - 34) {
        doc.addPage();
        y = 24;
      }
      y = sectionTitle(doc, "Attendance & Learning Participation", y);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        theme: "striped",
        styles: { font: "helvetica", fontSize: 8, cellPadding: 1.7, textColor: INK },
        columnStyles: {
          0: { cellWidth: 70, fontStyle: "bold", textColor: GREEN_DEEP },
          1: { cellWidth: 112 },
        },
        body: attendanceRows,
      });
      y = ((doc as PdfWithTable).lastAutoTable?.finalY ?? y) + 4;
    }
  }

  // Instructor remarks
  if (y + 24 > PAGE_H - 34) {
    doc.addPage();
    y = 24;
  }
  y = sectionTitle(doc, "Instructor Remarks", y);
  const remarks = report.remarks_snapshot ?? {};
  const setY = (next: number) => { y = next; };
  y = paragraphBlock(doc, "Observations", remarks.observations, y, setY);
  y = paragraphBlock(doc, "Strengths", remarks.strengths, y, setY);
  y = paragraphBlock(doc, "Areas to Improve", remarks.improvement_areas, y, setY);
  y = paragraphBlock(doc, "Recommendations", remarks.recommendations, y, setY);
  if (report.class_remarks?.trim()) {
    y = paragraphBlock(doc, "Class Remarks", report.class_remarks, y, setY, { box: true });
  }

  // Three signature areas
  if (y + 44 > PAGE_H - 34) {
    doc.addPage();
    y = 24;
  }
  y = sectionTitle(doc, "Authorization & Signatures", y);
  drawSignatures(doc, report, y, setY);

  drawFooter(doc, report, branding, qrDataUrl, verificationUrl);
  return doc;
}

/** Returns the PDF bytes for storage/email attachment. */
export async function reportCardPdfBytes(
  report: ReportCardRecord,
  options: ReportCardPdfOptions = {},
): Promise<Uint8Array> {
  const doc = await buildReportCardPdf(report, options);
  return new Uint8Array(doc.output("arraybuffer"));
}

/** Downloads the official data-built report card PDF. */
export async function downloadReportCardPdf(
  report: ReportCardRecord,
  options: ReportCardPdfOptions = {},
): Promise<void> {
  const doc = await buildReportCardPdf(report, options);
  doc.save(reportCardFilename(report));
}

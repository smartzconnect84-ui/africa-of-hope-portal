import { supabase } from "@/aoh/integrations/supabase/client";
import { certificateVerificationBase } from "@/aoh/lib/certificateBrand";
import type { CertificateBranding, Role } from "@/aoh/types";
import type { PermissionKey } from "@/aoh/lib/permissions";

export type GradeSheetStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "returned_for_correction"
  | "resubmitted"
  | "approved"
  | "rejected"
  | "issued";

export type ReportCardStatus = "pending_signatures" | "issued" | "superseded" | "revoked";
export type SignatureRoleKey = "cohort_sponsor" | "registrar" | "doe_ceo";
export type PolicyStatus = "draft" | "submitted" | "approved" | "active" | "inactive";

export interface PolicyComponent {
  key: string;
  name: string;
  max_points: number;
  sort_order?: number;
}

export interface PolicyBand {
  grade: string;
  min_percent: number;
  max_percent: number;
  remark: string;
}

export interface GradingPolicy {
  id: string;
  name: string;
  version: number;
  description: string;
  pass_mark: number;
  status: PolicyStatus;
  policy_snapshot: PolicySnapshot;
  submitted_by?: string | null;
  submitted_at?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  activated_by?: string | null;
  activated_at?: string | null;
  created_at: string;
  updated_at: string;
  grading_components?: Array<{
    id: string;
    component_key: string;
    name: string;
    max_points: number;
    sort_order: number;
  }>;
  grading_bands?: Array<{
    id: string;
    grade: string;
    min_percent: number;
    max_percent: number;
    remark: string;
    sort_order: number;
  }>;
}

export interface PolicySnapshot {
  id?: string;
  name?: string;
  version?: number;
  description?: string;
  pass_mark?: number;
  components: PolicyComponent[];
  bands: PolicyBand[];
}

export interface AcademicSession {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: "planned" | "active" | "closed";
  created_at?: string;
}

export interface ReportingPeriod {
  id: string;
  session_id: string;
  name: string;
  sequence: number;
  start_date: string;
  end_date: string;
  status: "planned" | "open" | "closed";
  created_at?: string;
}

export interface GradeSheetSummary {
  id: string;
  cohort_id: string;
  cohort_name: string;
  program_id: string;
  program_title: string;
  instructor_id: string;
  instructor_name: string;
  session_id: string;
  session_name: string;
  period_id: string;
  period_name: string;
  policy_id: string;
  policy_name: string;
  policy_version: string;
  status: GradeSheetStatus;
  class_remarks: string;
  incomplete_exception_reason: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  returned_at: string | null;
  rejected_at: string | null;
  decision_note: string | null;
  revision: number;
  updated_at: string;
  student_count: number;
  missing_count: number;
  student_ids: string[];
  student_names: string[];
}

export interface GradeSheetRow {
  id: string;
  cohort_id: string;
  program_id: string;
  session_id: string;
  period_id: string;
  instructor_id: string;
  policy_id: string;
  policy_snapshot: PolicySnapshot;
  status: GradeSheetStatus;
  class_remarks: string;
  incomplete_exception_reason: string | null;
  incomplete_exception_by: string | null;
  incomplete_exception_at: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  returned_at: string | null;
  returned_by: string | null;
  rejected_at: string | null;
  rejected_by: string | null;
  approved_at: string | null;
  approved_by: string | null;
  decision_note: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
  cohort_name?: string;
  program_title?: string;
  instructor_name?: string;
  session_name?: string;
  period_name?: string;
  policy_name?: string;
  policy_version?: string;
}

export interface GradeSheetStudent {
  record_id: string;
  student_id: string;
  student_name: string;
  student_number: string;
  total_score: number;
  percentage: number;
  final_grade: string;
  academic_remark: string;
  result_status: "Pass" | "Fail" | "Incomplete";
  observations: string;
  strengths: string;
  improvement_areas: string;
  recommendations: string;
  scores: Record<string, number | null>;
}

export interface GradeSheetEvent {
  id: string;
  action: string;
  actor_name: string;
  actor_role: string;
  note: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface GradeSheetBundle {
  sheet: GradeSheetRow;
  policy: PolicySnapshot;
  students: GradeSheetStudent[];
  events: GradeSheetEvent[];
}

export interface GradeRowInput {
  student_id: string;
  scores: Record<string, number | string | null>;
  remarks?: {
    observations?: string;
    strengths?: string;
    improvement_areas?: string;
    recommendations?: string;
  };
}

export interface ReportCardSignature {
  id: string;
  report_card_id: string;
  role_key: SignatureRoleKey;
  role_label: string;
  signer_id: string | null;
  signer_name: string | null;
  signer_title: string | null;
  signature_method: "digital" | "upload" | null;
  signature_data: string | null;
  status: "pending" | "signed" | "declined";
  signed_at: string | null;
}

export interface ReportCardEvent {
  id: string;
  action: string;
  actor_name: string;
  actor_role: string;
  note: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ReportCardScore {
  no: number;
  key: string;
  name: string;
  max_points: number;
  score: number | null;
  percentage: number | null;
}

export interface ReportCardRecord {
  id: string;
  report_id: string;
  verification_code: string;
  sheet_id: string;
  student_id: string;
  cohort_id: string;
  program_id: string;
  session_id: string;
  period_id: string;
  policy_id: string;
  version: number;
  status: ReportCardStatus;
  policy_snapshot: PolicySnapshot;
  student_snapshot: {
    student_id?: string;
    student_name?: string;
    student_number?: string;
    programme_title?: string;
    cohort_name?: string;
    learning_type?: string;
    instructor_name?: string;
    session_name?: string;
    period_name?: string;
  };
  scores_snapshot: ReportCardScore[];
  attendance_snapshot: {
    data_available?: boolean;
    attendance_rate?: number | null;
    attendance_present?: number | null;
    attendance_total?: number | null;
    required_activities?: number | null;
    completed_activities?: number | null;
    learning_progress?: number | null;
    course_completion_status?: string | null;
  };
  remarks_snapshot: {
    observations?: string;
    strengths?: string;
    improvement_areas?: string;
    recommendations?: string;
    academic_remark?: string;
  };
  class_remarks: string;
  total_score: number;
  percentage: number;
  final_grade: string;
  academic_remark: string;
  result_status: string;
  branding_snapshot: Record<string, unknown>;
  issue_date: string | null;
  issued_at: string | null;
  issued_by: string | null;
  pdf_path: string | null;
  supersedes_id: string | null;
  superseded_by_id: string | null;
  correction_reason: string | null;
  created_at: string;
  updated_at: string;
  signatures: ReportCardSignature[];
  events: ReportCardEvent[];
}

export interface PublicReportCardVerification {
  valid: boolean;
  authentic: boolean;
  status: "issued" | "superseded" | "revoked" | "not_issued" | "not_found";
  report_id?: string;
  issue_date?: string | null;
  programme_title?: string;
  session_name?: string;
  period_name?: string;
  version?: number;
  superseded_by_report_id?: string | null;
}

export const GRADE_SHEET_STATUS_LABELS: Record<GradeSheetStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  under_review: "Under Review",
  returned_for_correction: "Returned for Correction",
  resubmitted: "Resubmitted",
  approved: "Approved",
  rejected: "Rejected",
  issued: "Issued",
};

export const REPORT_CARD_STATUS_LABELS: Record<ReportCardStatus, string> = {
  pending_signatures: "Pending Signatures",
  issued: "Issued",
  superseded: "Superseded",
  revoked: "Revoked",
};

export const POLICY_STATUS_LABELS: Record<PolicyStatus, string> = {
  draft: "Draft",
  submitted: "Submitted for Approval",
  approved: "Approved",
  active: "Active",
  inactive: "Inactive",
};

export const SIGNATURE_AREAS: Array<{
  key: SignatureRoleKey;
  label: string;
  permission: "grades.sign_cohort_sponsor" | "grades.sign_registrar" | "grades.sign_doe_ceo";
  roles: Role[];
}> = [
  {
    key: "cohort_sponsor",
    label: "Signed: Cohort Sponsor",
    permission: "grades.sign_cohort_sponsor",
    roles: ["Program Director", "Coordinator", "School Admin", "Super Admin"],
  },
  {
    key: "registrar",
    label: "Signed: Registrar",
    permission: "grades.sign_registrar",
    roles: ["Registrar", "Super Admin"],
  },
  {
    key: "doe_ceo",
    label: "Approved: DOE/CEO",
    permission: "grades.sign_doe_ceo",
    roles: ["Director of Education", "CEO", "Founder", "Super Admin"],
  },
];

export const DEFAULT_POLICY_COMPONENTS: PolicyComponent[] = [
  { key: "attendance", name: "Attendance", max_points: 5, sort_order: 1 },
  { key: "participation", name: "Active Participation", max_points: 5, sort_order: 2 },
  { key: "assignments", name: "Assignments", max_points: 10, sort_order: 3 },
  { key: "class_work", name: "Class Work", max_points: 10, sort_order: 4 },
  { key: "presentation", name: "Live Presentation", max_points: 10, sort_order: 5 },
  { key: "quiz", name: "Quiz", max_points: 20, sort_order: 6 },
  { key: "final_exam", name: "Final Exam", max_points: 30, sort_order: 7 },
  { key: "practical", name: "Class Activity / Practical", max_points: 10, sort_order: 8 },
];

export const DEFAULT_POLICY_BANDS: PolicyBand[] = [
  { grade: "F", min_percent: 0, max_percent: 39.99, remark: "Fail" },
  { grade: "E", min_percent: 40, max_percent: 49.99, remark: "Needs Improvement" },
  { grade: "D", min_percent: 50, max_percent: 59.99, remark: "Pass" },
  { grade: "C", min_percent: 60, max_percent: 69.99, remark: "Satisfactory" },
  { grade: "B", min_percent: 70, max_percent: 74.99, remark: "Good" },
  { grade: "B+", min_percent: 75, max_percent: 79.99, remark: "Very Good" },
  { grade: "A", min_percent: 80, max_percent: 89.99, remark: "Excellent" },
  { grade: "A+", min_percent: 90, max_percent: 100, remark: "Outstanding" },
];

function cleanError(error: { message?: string } | null, fallback: string): Error {
  const message = error?.message || fallback;
  if (/duplicate key.*grade_sheets|grade_sheets_active_unique/i.test(message)) {
    return new Error("A grade sheet already exists for this cohort, session, and reporting period.");
  }
  return new Error(message);
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}, fallback = "The request failed."): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw cleanError(error, fallback);
  return data as T;
}

// ------------------------------------------------------------------ setup API
export async function listAcademicSessions(): Promise<AcademicSession[]> {
  const { data, error } = await supabase
    .from("academic_sessions")
    .select("*")
    .order("start_date", { ascending: false });
  if (error) throw cleanError(error, "Could not load academic sessions.");
  return (data ?? []) as AcademicSession[];
}

export async function saveAcademicSession(input: {
  id?: string;
  name: string;
  start_date: string;
  end_date: string;
  status: AcademicSession["status"];
}): Promise<AcademicSession> {
  const payload = {
    name: input.name.trim(),
    start_date: input.start_date,
    end_date: input.end_date,
    status: input.status,
  };
  const query = input.id
    ? supabase.from("academic_sessions").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", input.id)
    : supabase.from("academic_sessions").insert(payload);
  const { data, error } = await query.select("*").single();
  if (error) throw cleanError(error, "Could not save the academic session.");
  return data as AcademicSession;
}

export async function deleteAcademicSession(id: string): Promise<void> {
  const { error } = await supabase.from("academic_sessions").delete().eq("id", id);
  if (error) throw cleanError(error, "Could not delete the academic session.");
}

export async function listReportingPeriods(sessionId?: string): Promise<ReportingPeriod[]> {
  let query = supabase.from("reporting_periods").select("*").order("sequence", { ascending: true });
  if (sessionId) query = query.eq("session_id", sessionId);
  const { data, error } = await query;
  if (error) throw cleanError(error, "Could not load reporting periods.");
  return (data ?? []) as ReportingPeriod[];
}

export async function saveReportingPeriod(input: {
  id?: string;
  session_id: string;
  name: string;
  sequence: number;
  start_date: string;
  end_date: string;
  status: ReportingPeriod["status"];
}): Promise<ReportingPeriod> {
  const payload = {
    session_id: input.session_id,
    name: input.name.trim(),
    sequence: input.sequence,
    start_date: input.start_date,
    end_date: input.end_date,
    status: input.status,
  };
  const query = input.id
    ? supabase.from("reporting_periods").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", input.id)
    : supabase.from("reporting_periods").insert(payload);
  const { data, error } = await query.select("*").single();
  if (error) throw cleanError(error, "Could not save the reporting period.");
  return data as ReportingPeriod;
}

export async function deleteReportingPeriod(id: string): Promise<void> {
  const { error } = await supabase.from("reporting_periods").delete().eq("id", id);
  if (error) throw cleanError(error, "Could not delete the reporting period.");
}

export async function listGradingPolicies(): Promise<GradingPolicy[]> {
  const { data, error } = await supabase
    .from("grading_policies")
    .select("*, grading_components(*), grading_bands(*)")
    .order("updated_at", { ascending: false });
  if (error) throw cleanError(error, "Could not load grading policies.");
  return ((data ?? []) as GradingPolicy[]).map((policy) => ({
    ...policy,
    grading_components: [...(policy.grading_components ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    grading_bands: [...(policy.grading_bands ?? [])].sort((a, b) => a.min_percent - b.min_percent),
  }));
}

export async function saveGradingPolicy(input: {
  id: string | null;
  name: string;
  description: string;
  pass_mark: number;
  components: PolicyComponent[];
  bands: PolicyBand[];
}): Promise<string> {
  return rpc<string>(
    "save_grading_policy",
    {
      p_policy_id: input.id,
      p_name: input.name,
      p_description: input.description,
      p_pass_mark: input.pass_mark,
      p_components: input.components.map((c, index) => ({
        key: c.key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `component_${index + 1}`,
        name: c.name,
        max_points: Number(c.max_points),
        sort_order: index + 1,
      })),
      p_bands: [...input.bands]
        .sort((a, b) => Number(a.min_percent) - Number(b.min_percent))
        .map((b) => ({
          grade: b.grade,
          min_percent: Number(b.min_percent),
          max_percent: Number(b.max_percent),
          remark: b.remark,
        })),
    },
    "Could not save the grading policy.",
  );
}

export async function setGradingPolicyStatus(id: string, status: PolicyStatus): Promise<PolicySnapshot> {
  return rpc<PolicySnapshot>("set_grading_policy_status", { p_policy_id: id, p_status: status });
}

// -------------------------------------------------------------- grade sheets
export async function ensureGradeSheet(input: {
  cohortId: string;
  sessionId: string;
  periodId: string;
  policyId?: string | null;
}): Promise<GradeSheetRow> {
  return rpc<GradeSheetRow>("ensure_grade_sheet", {
    p_cohort_id: input.cohortId,
    p_session_id: input.sessionId,
    p_period_id: input.periodId,
    p_policy_id: input.policyId ?? null,
  });
}

export async function getGradeSheetBundle(sheetId: string): Promise<GradeSheetBundle> {
  return rpc<GradeSheetBundle>("get_grade_sheet_bundle", { p_sheet_id: sheetId });
}

export async function listGradeSheets(): Promise<GradeSheetSummary[]> {
  return rpc<GradeSheetSummary[]>("list_grade_sheets");
}

export async function saveGradeSheetDraft(input: {
  sheetId: string;
  rows: GradeRowInput[];
  classRemarks?: string | null;
  exceptionReason?: string | null;
}): Promise<GradeSheetBundle> {
  return rpc<GradeSheetBundle>("save_grade_sheet_draft", {
    p_sheet_id: input.sheetId,
    p_rows: input.rows,
    p_class_remarks: input.classRemarks ?? null,
    p_exception_reason: input.exceptionReason ?? null,
  });
}

export async function recordGradeSheetException(sheetId: string, reason: string): Promise<GradeSheetBundle> {
  return rpc<GradeSheetBundle>("record_grade_sheet_exception", { p_sheet_id: sheetId, p_reason: reason });
}

export async function submitGradeSheet(sheetId: string, exceptionReason?: string | null): Promise<GradeSheetRow> {
  return rpc<GradeSheetRow>("submit_grade_sheet", {
    p_sheet_id: sheetId,
    p_exception_reason: exceptionReason ?? null,
  });
}

export async function reviewGradeSheet(
  sheetId: string,
  action: "start_review" | "return" | "reject" | "approve",
  note = "",
): Promise<GradeSheetRow> {
  return rpc<GradeSheetRow>("review_grade_sheet", { p_sheet_id: sheetId, p_action: action, p_note: note });
}

export async function adminCorrectGrade(input: {
  sheetId: string;
  studentId: string;
  componentKey: string;
  score: number;
  reason: string;
}): Promise<void> {
  await rpc("admin_correct_grade", {
    p_sheet_id: input.sheetId,
    p_student_id: input.studentId,
    p_component_key: input.componentKey,
    p_score: input.score,
    p_reason: input.reason,
  });
}

export async function generateReportCardsForSheet(sheetId: string): Promise<{
  created: number;
  skipped: number;
  report_card_ids: string[];
}> {
  return rpc("generate_report_cards_for_sheet", { p_sheet_id: sheetId });
}

// -------------------------------------------------------------- report cards
export async function listReportCards(): Promise<ReportCardRecord[]> {
  return rpc<ReportCardRecord[]>("list_report_cards");
}

export async function getMyReportCards(): Promise<ReportCardRecord[]> {
  return rpc<ReportCardRecord[]>("get_my_report_cards");
}

export async function signReportCard(input: {
  reportId: string;
  roleKey: SignatureRoleKey;
  method: "digital" | "upload";
  signatureData?: string;
}): Promise<ReportCardSignature> {
  return rpc<ReportCardSignature>("sign_report_card", {
    p_report_id: input.reportId,
    p_role_key: input.roleKey,
    p_method: input.method,
    p_signature_data: input.signatureData ?? "",
  });
}

export async function issueReportCard(reportId: string, pdfPath = ""): Promise<ReportCardRecord> {
  return rpc<ReportCardRecord>("issue_report_card", { p_report_id: reportId, p_pdf_path: pdfPath });
}

export async function supersedeReportCard(input: {
  reportId: string;
  reason: string;
  scores?: Record<string, number | string | null>;
  remarks?: {
    observations?: string;
    strengths?: string;
    improvement_areas?: string;
    recommendations?: string;
    class_remarks?: string;
  };
}): Promise<ReportCardRecord> {
  return rpc<ReportCardRecord>("supersede_report_card", {
    p_report_id: input.reportId,
    p_reason: input.reason,
    p_scores: input.scores ?? null,
    p_remarks: input.remarks ?? null,
  });
}

export async function verifyPublicReportCard(
  reportId: string,
  code: string,
): Promise<PublicReportCardVerification> {
  const { data, error } = await supabase.rpc("verify_public_report_card", {
    p_report_id: reportId.trim(),
    p_code: code.trim(),
  });
  if (error) throw cleanError(error, "The report card register is unavailable. Try again or contact the registrar.");
  return data as PublicReportCardVerification;
}

export async function uploadReportCardPdf(reportId: string, bytes: Uint8Array): Promise<string> {
  const path = `report-cards/${reportId}.pdf`;
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const { error } = await supabase.storage.from("documents").upload(path, new Blob([body], { type: "application/pdf" }), {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) throw cleanError(error, "Could not upload the report card PDF for email delivery.");
  return path;
}

// ------------------------------------------------------------------- helpers
export function calculateGrade(
  policy: Pick<PolicySnapshot, "components" | "bands" | "pass_mark"> | undefined | null,
  scores: Record<string, number | null | undefined>,
): {
  total: number;
  percentage: number;
  grade: string;
  remark: string;
  missing: number;
  resultStatus: "Pass" | "Fail" | "Incomplete";
} {
  const components = policy?.components ?? [];
  const bands = [...(policy?.bands ?? [])].sort((a, b) => a.min_percent - b.min_percent);
  const passMark = Number(policy?.pass_mark ?? 50);
  let total = 0;
  let possible = 0;
  let missing = 0;
  for (const component of components) {
    possible += Number(component.max_points);
    const raw = scores[component.key];
    if (raw === null || raw === undefined || Number.isNaN(Number(raw))) {
      missing += 1;
    } else {
      total += Number(raw);
    }
  }
  const percentage = possible > 0 ? Math.round((total / possible) * 10000) / 100 : 0;
  const band = bands.find((b) => percentage >= b.min_percent && percentage <= b.max_percent);
  const resultStatus = missing > 0 ? "Incomplete" : percentage >= passMark ? "Pass" : "Fail";
  return {
    total: Math.round(total * 100) / 100,
    percentage,
    grade: band?.grade ?? "",
    remark: band?.remark ?? "",
    missing,
    resultStatus,
  };
}

export function canSignArea(
  role: Role | null | undefined,
  can: (permission: PermissionKey) => boolean,
  roleKey: SignatureRoleKey,
): boolean {
  if (!role) return false;
  if (role === "Super Admin") return true;
  const area = SIGNATURE_AREAS.find((a) => a.key === roleKey);
  if (!area) return false;
  return area.roles.includes(role) || can(area.permission);
}

export function reportVerificationUrl(report: Pick<ReportCardRecord, "report_id" | "verification_code">, branding: CertificateBranding): string {
  const base = certificateVerificationBase(branding);
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}report=${encodeURIComponent(report.report_id)}&code=${encodeURIComponent(report.verification_code)}`;
}

export function formatLongDate(value: string | null | undefined): string {
  const raw = (value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "—";
  const date = new Date(`${raw}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function reportCardFilename(report: Pick<ReportCardRecord, "report_id" | "student_snapshot">): string {
  const student = (report.student_snapshot?.student_name ?? "student").replace(/[^A-Za-z0-9._-]+/g, "-");
  return `report-card-${report.report_id}-${student}.pdf`;
}

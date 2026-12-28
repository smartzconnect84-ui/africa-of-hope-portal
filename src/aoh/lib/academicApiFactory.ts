import { blobEnabled, deleteBlob, isBlobPath, putBlob, type BlobBucket, signedBlobUrl } from "./blobStore";
import { uploadToStorageWithProgress } from "./uploadProgress";

export type AcademicApiClient = typeof import("../integrations/supabase/client.ts")["supabase"];
type AcademicRowsQuery = ReturnType<ReturnType<AcademicApiClient["from"]>["select"]>;

export type ApprovalStatus = "draft" | "pending" | "submitted" | "approved" | "rejected" | "revision_requested";

export interface ScheduleSlot {
  day_of_week: number;
  starts_at: string;
  ends_at: string;
  room?: string | null;
}

export interface EnrollmentPreview {
  allowed: boolean;
  conflicts: string[];
  warnings: string[];
  weekly_hours: number;
}

export interface CourseEnrollment {
  id: string;
  student_id: string;
  cohort_id: string;
  status: ApprovalStatus | "active" | "completed" | "withdrawn";
  requested_at: string;
  approved_at?: string | null;
  progress_percent: number;
  completion_status: string;
  workload_warnings: string[];
  revision_note?: string | null;
  cohort?: { id: string; name: string; start_date: string; end_date: string; room: string; program_id: string };
}

export interface ModuleResponsibility {
  id: string;
  program_module_id: string;
  staff_id: string;
  responsibility: string;
  assigned_by?: string | null;
  assigned_at?: string | null;
  active: boolean;
}

export interface CourseCompletion {
  id: string;
  student_id: string;
  cohort_id: string;
  program_id: string;
  status: string;
  course_grade?: number | null;
  attendance_percent?: number | null;
  completed_at?: string | null;
  issued_by?: string | null;
  notes?: string | null;
}

export interface CoursePlan {
  id: string;
  cohort_id: string;
  teacher_id: string;
  title: string;
  overview: string;
  objectives: string[];
  training_plan: string;
  status: ApprovalStatus;
  revision_note?: string | null;
  submitted_at?: string | null;
  approved_at?: string | null;
}

export interface ClassSession {
  id: string;
  cohort_id: string;
  course_plan_id?: string | null;
  title: string;
  session_date: string;
  starts_at: string;
  ends_at: string;
  room?: string | null;
  attendance_required: boolean;
  status: ApprovalStatus | "cancelled" | "completed";
}

export type LessonType = "mixed" | "video" | "image" | "document" | "flipbook" | "audio" | "text";

export interface LearningUnit {
  id: string;
  program_id: string;
  cohort_id?: string | null;
  course_plan_id?: string | null;
  parent_id?: string | null;
  title: string;
  summary: string;
  unit_type: "chapter" | "module" | "topic";
  position: number;
  available_from?: string | null;
  due_at?: string | null;
  status: ApprovalStatus;
  quiz_id?: string | null;
  classwork_assignment_id?: string | null;
  learning_objectives?: string[];
  lesson_type?: LessonType;
  content_body?: string;
  estimated_minutes?: number | null;
  archived_at?: string | null;
  published_at?: string | null;
  created_by?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  revision_note?: string | null;
  updated_at?: string | null;
  /** Body format: 'markdown' (default, GFM + KaTeX) or 'html' (TipTap rich text, sanitised on read). */
  content_format?: "markdown" | "html";
}

export type AssignmentCategory = "assignment" | "project" | "research" | "practical" | "exercise" | "written" | "presentation";
export type AssignmentKind = "individual" | "group";

export interface RubricCriterion {
  id: string;
  name: string;
  description?: string;
  max_points: number;
}

export interface AssignmentRubric {
  id: string;
  assignment_id: string;
  title: string;
  description: string;
  criteria: RubricCriterion[];
  created_at?: string;
  updated_at?: string;
}

export interface AssignmentGroup {
  id: string;
  assignment_id: string;
  name: string;
  created_at?: string;
}

export interface AssignmentGroupMember {
  group_id: string;
  student_id: string;
  joined_at?: string;
}

export interface PeerReviewTask {
  id: string;
  assignment_id: string;
  assignment_title: string;
  due_date: string | null;
  peer_review_due_at: string | null;
  submission_id: string;
  reviewee_id: string;
  reviewee_name: string;
  response_text: string;
  attachment_path: string | null;
  status: "pending" | "submitted";
  score: number | null;
  feedback: string;
  rubric_scores: Record<string, number>;
  submitted_at: string | null;
  created_at: string;
  max_marks: number;
  rubric: AssignmentRubric | null;
}

export interface InteractiveAttemptRow {
  id: string;
  material_id: string;
  attempt_no: number;
  answers: Record<string, unknown>;
  score: number | null;
  max_score: number | null;
  completed: boolean;
  started_at?: string;
  completed_at: string | null;
}

export type CohortProgressionMode = "open" | "sequential_unit" | "sequential_week";
export type CohortReleaseMode = "manual" | "scheduled";
export type CohortCategory = "online" | "partial";
export type CohortConfigStatus = "draft" | "active" | "suspended" | "closed" | "archived";

export interface CohortSettings {
  cohort_id: string;
  category: CohortCategory;
  status: CohortConfigStatus;
  capacity: number | null;
  registration_deadline: string | null;
  weekly_requirement: string;
  assessment_requirements: string;
  completion_criteria: string;
  plans: { id: string; name: string; arrangement: string; onsiteSchedule: string; assessment: string }[];
  progression_mode: CohortProgressionMode;
  required_completion_percent: number;
  release_mode: CohortReleaseMode;
  release_interval_days: number;
  cloned_from?: string | null;
  archived_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CohortFacilitator {
  cohort_id: string;
  staff_id: string;
  created_by?: string | null;
  created_at?: string;
}

export interface ScheduleReleaseResult {
  cohort_id: string;
  weeks: number;
  units_updated: number;
  first_release: string;
  interval_days: number;
}

export interface CloneCohortInput {
  sourceId: string;
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  teacherId?: string | null;
  room?: string | null;
  capacity?: number | null;
}

export interface TrainingMaterial {
  id: string;
  program_id: string;
  cohort_id?: string | null;
  learning_unit_id?: string | null;
  created_by: string;
  title: string;
  description: string;
  material_type: string;
  file_path?: string | null;
  external_url?: string | null;
  mime_type?: string | null;
  status: ApprovalStatus;
  revision_note?: string | null;
  created_at: string;
  file_name?: string | null;
  file_size?: number | null;
  sort_order?: number;
  captions_url?: string | null;
  archived_at?: string | null;
  metadata?: Record<string, unknown>;
}

export interface DiscussionReply {
  id: string; authorId: string; authorName: string; role: string; body: string; createdAt: string; isAnswer: boolean;
}
export interface DiscussionThread {
  id: string; cohortId: string; unitId: string | null; title: string; body: string;
  authorId: string; authorName: string; role: string; createdAt: string; replies: DiscussionReply[];
}

export interface PortalNotification {
  id: string;
  recipient_id: string;
  kind: string;
  title: string;
  body: string;
  entity_type?: string | null;
  entity_id?: string | null;
  created_at: string;
  read_at?: string | null;
}

export interface ApprovalItem {
  entity_type: "enrollment" | "course_plan" | "class_session" | "learning_unit" | "training_material";
  entity_id: string;
  title: string;
  owner_name: string;
  status: ApprovalStatus;
  submitted_at: string;
  context: Record<string, unknown>;
}

export function explainAcademicError(error: { message: string; details?: string | null } | null): string | null {
  if (!error) return null;
  if (/does not exist|schema cache|could not find/i.test(error.message)) {
    return "Academic planning is not active yet. Apply the latest Supabase migration, then refresh this page.";
  }
  if (error.message === "enrollment_not_allowed" && error.details) {
    try {
      const detail = JSON.parse(error.details) as { conflicts?: string[]; warnings?: string[] };
      return [...(detail.conflicts ?? []), ...(detail.warnings ?? [])].join(" ") || "This course cannot be added to your plan.";
    } catch { return "This course cannot be added to your plan."; }
  }
  const friendly: Record<string, string> = {
    class_session_schedule_conflict: "This class overlaps another approved session for the instructor or cohort.",
    invalid_lesson_assessment_settings: "Check the lesson position, time limits, and grade weights.",
    approved_learning_unit_requires_published_quiz: "Publish the linked quiz in Quiz Builder before lesson approval.",
    decision_note_required: "Add a decision note for a rejection or revision request.",
    active_student_required: "Only an approved active student can submit a course plan.",
    course_window_closed: "This course's class schedule has ended. Progress and classwork can no longer be recorded.",
    unit_not_available: "This lesson isn't available yet. Check back once it opens.",
    progression_requirements_not_met: "Finish the earlier lessons required by your cohort's progression rules before opening this lesson.",
    classwork_already_submitted: "You already submitted this classwork.",
    use_timed_classwork: "This is timed classwork. Open the timed classwork window to start or resume it.",
    assignment_empty: "Add a response or attach a file before you submit.",
    assignment_not_found: "This assignment is no longer available.",
    resubmission_not_allowed: "This work can no longer be resubmitted.",
    late_submissions_not_allowed: "The due date has passed and late submissions are not allowed for this assignment.",
    group_required: "Join a project group before submitting this group assignment.",
    group_membership_required: "You must be a member of this project group to submit.",
    invalid_attachment_path: "The attachment could not be verified. Upload it again and retry.",
    attachment_not_found: "The uploaded attachment was not found. Upload it again and retry.",
    submission_not_found: "This submission was not found.",
    invalid_marks: "Enter marks within the assignment's allowed range.",
    peer_review_not_enabled: "Peer review is not enabled for this assignment.",
    peer_review_not_found: "This peer review task was not found.",
    peer_review_already_submitted: "You already submitted this peer review.",
    activity_not_available: "This interactive activity is not available yet.",
    not_interactive_activity: "This resource is not an interactive activity.",
    profile_inactive: "Your account is not active. Contact the school office.",
    cohort_name_required: "Enter a name for the new cohort.",
    cohort_not_found: "This cohort was not found.",
    forbidden_status_change: "Only an academic reviewer can publish or unpublish this item.",
    classwork_empty: "Add a response or attach a file before you submit.",
    available_after_due: "\"Available from\" must be before the lesson's due date.",
  };
  if (friendly[error.message]) return friendly[error.message];
  return error.message;
}

export type ClassworkStatus = "In Progress" | "Submitted" | "Graded" | "Missing";

export interface ClassworkStart {
  submission_id: string;
  started_at: string;
  deadline_at: string | null;
  time_limit_minutes: number | null;
  status: ClassworkStatus;
  /** Server clock at the call, for client clock-skew correction. */
  server_now?: string;
}

export interface ClassworkSubmitResult {
  submission_id: string;
  status: ClassworkStatus;
  is_late: boolean;
  submitted_at: string;
}

export interface StudentProgressRow {
  id: string;
  student_id: string;
  cohort_id: string;
  learning_unit_id: string;
  status: "not_started" | "in_progress" | "completed";
  progress_percent: number;
  completed_at?: string | null;
  updated_at?: string | null;
}

export interface RecordProgressResult {
  progress_percent: number;
  completion_status: string;
}

export interface GradeComponent {
  type: "assignment" | "quiz";
  id: string;
  title: string;
  grade_weight: number;
  percent: number | null;
}

export interface CourseGradeSummary {
  student_id: string;
  cohort_id: string;
  course_grade: number | null;
  total_weight: number;
  assessed_weight: number;
  components: GradeComponent[];
}

export interface MissedSession {
  session_id: string;
  title: string;
  session_date: string;
}

export interface UpcomingDeadline {
  kind: "classwork" | "quiz" | "unit";
  id: string;
  title: string;
  due_at: string;
}

export interface OverdueUnit {
  id: string;
  title: string;
  due_at: string;
}

export interface NextUnit {
  id: string;
  title: string;
  unit_type: LearningUnit["unit_type"];
  position: number;
  available_from?: string | null;
  due_at?: string | null;
}

export interface MyCourseStatus {
  cohort_id: string;
  cohort_name: string;
  program_id: string;
  program_title: string;
  start_date: string;
  end_date: string;
  days_remaining: number;
  window: "upcoming" | "active" | "ended";
  required_attendance_percent: number;
  completion_pass_mark: number;
  sessions_held: number;
  sessions_attended: number;
  sessions_missed: number;
  attendance_percent: number | null;
  attendance_ok: boolean;
  missed: MissedSession[];
  units_total: number;
  units_completed: number;
  progress_percent: number;
  completion_status: string;
  next_unit: NextUnit | null;
  overdue_units: OverdueUnit[];
  upcoming_deadlines: UpcomingDeadline[];
  grade: CourseGradeSummary;
}

export const MAX_TRAINING_MATERIAL_BYTES = 100 * 1024 * 1024;

/** Canonical MIME type per allowed extension (the browser-reported type is checked against it). */
export const TRAINING_MATERIAL_EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf", epub: "application/epub+zip",
  txt: "text/plain", md: "text/plain", csv: "text/csv", vtt: "text/vtt", json: "text/plain", zip: "application/zip",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  svg: "image/svg+xml", heic: "image/heic", avif: "image/avif",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", ogv: "video/ogg",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac",
  flac: "audio/flac", opus: "audio/opus", weba: "audio/webm",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export const SUPPORTED_TRAINING_MATERIAL_EXTENSIONS = new Set(Object.keys(TRAINING_MATERIAL_EXTENSION_MIME));

/** MIME aliases browsers and operating systems commonly report for the same format. */
const MIME_ALIASES: Record<string, string> = {
  "application/x-zip-compressed": "application/zip",
  "image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg", "image/heif": "image/heic",
  "audio/x-m4a": "audio/mp4", "audio/mp3": "audio/mpeg", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav",
  "audio/x-aac": "audio/aac", "audio/x-flac": "audio/flac", "audio/x-opus+ogg": "audio/opus",
  "video/x-m4v": "video/mp4", "video/quicktime": "video/quicktime",
  "application/x-pdf": "application/pdf", "application/x-epub+zip": "application/epub+zip",
  "text/x-markdown": "text/plain", "application/json": "text/plain",
  "application/vnd.ms-office": "",
};

/** Browser quirks where a legitimate file may report a related desktop type. */
const MIME_COMPATIBILITY: Record<string, Set<string>> = {
  csv: new Set(["text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"]),
  txt: new Set(["text/plain", "application/octet-stream"]),
  md: new Set(["text/plain", "text/markdown", "text/x-markdown", "application/octet-stream"]),
  json: new Set(["text/plain", "application/json", "application/octet-stream"]),
  m4a: new Set(["audio/mp4", "audio/x-m4a", "audio/m4a"]),
  aac: new Set(["audio/aac", "audio/x-aac", "audio/mp4"]),
  m4v: new Set(["video/mp4", "video/x-m4v"]),
  docx: new Set(["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip"]),
  pptx: new Set(["application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/zip"]),
  xlsx: new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip"]),
  epub: new Set(["application/epub+zip", "application/zip"]),
  doc: new Set(["application/msword", "application/vnd.ms-office"]),
  ppt: new Set(["application/vnd.ms-powerpoint", "application/vnd.ms-office"]),
  xls: new Set(["application/vnd.ms-excel", "application/vnd.ms-office"]),
};

export const SUPPORTED_TRAINING_MATERIAL_MIME_TYPES = new Set([
  ...Object.values(TRAINING_MATERIAL_EXTENSION_MIME),
  ...Object.entries(MIME_ALIASES).filter(([, canonical]) => canonical).map(([alias]) => alias),
  "text/markdown", "application/json", "application/octet-stream",
]);

/** Browsers often leave File.type empty for CSV, VTT and Office files. */
export function inferMimeFromName(name: string): string {
  const ext = (name.split(/[?#]/)[0].split(".").pop() ?? "").toLowerCase();
  return TRAINING_MATERIAL_EXTENSION_MIME[ext] ?? "application/octet-stream";
}

/**
 * Validates both the file extension and the declared MIME type before upload.
 * Returns the canonical MIME type to store, or a user-facing error string.
 */
export function validateTrainingMaterialFile(file: File): { mime: string; ext: string } | string {
  const cleanName = file.name.split(/[\\/]/).pop() ?? file.name;
  const ext = cleanName.includes(".") ? (cleanName.split(".").pop() ?? "").toLowerCase() : "";
  if (!ext || !SUPPORTED_TRAINING_MATERIAL_EXTENSIONS.has(ext)) {
    return `"${file.name}" has an unsupported file extension${ext ? ` (.${ext})` : ""}. Use PDF, EPUB, DOCX, PPTX, Office, TXT/CSV, VTT, ZIP, image, audio or video files.`;
  }
  const canonical = TRAINING_MATERIAL_EXTENSION_MIME[ext];
  const declaredRaw = (file.type || "").trim().toLowerCase();
  if (declaredRaw && declaredRaw !== "application/octet-stream") {
    const aliased = MIME_ALIASES[declaredRaw] ?? declaredRaw;
    const compatible = MIME_COMPATIBILITY[ext];
    const matches = aliased === canonical || declaredRaw === canonical || (compatible ? compatible.has(declaredRaw) || compatible.has(aliased) : false);
    if (!matches) {
      return `"${file.name}" reports a file type (${declaredRaw}) that does not match its .${ext} extension.`;
    }
  }
  return { mime: canonical, ext };
}

export function safeTrainingMaterialName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 100);
}

// Shared by training materials and classwork attachments: both live in a bucket scoped by
// an owning record id (cohort or assignment) and the uploading user's id.
export function trainingMaterialPath(scopeId: string, uploaderId: string, name: string, timestamp: number): string {
  return `${scopeId}/${uploaderId}/${timestamp}-${safeTrainingMaterialName(name)}`;
}

export const TRAINING_MATERIAL_ACCEPT = ".pdf,.epub,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.vtt,.zip,.mp4,.m4v,.webm,.mov,.ogv,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.jpg,.jpeg,.png,.webp,.gif,.svg,.heic,.avif,image/*,audio/*,video/*";

export function createAcademicApi(client: AcademicApiClient, now: () => number = Date.now) {
  async function rows<T>(table: string, query?: (request: AcademicRowsQuery) => AcademicRowsQuery): Promise<T[]> {
    let request = client.from(table).select("*");
    if (query) request = query(request);
    const { data, error } = await request;
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return (data ?? []) as T[];
  }

  async function uploadValidated(
    bucket: BlobBucket,
    scopeId: string,
    uploaderId: string,
    file: File,
    tooLargeMessage: string,
  ): Promise<{ path: string; mime: string }> {
    if (file.size > MAX_TRAINING_MATERIAL_BYTES) throw new Error(tooLargeMessage);
    const validation = validateTrainingMaterialFile(file);
    if (typeof validation === "string") throw new Error(validation);
    const mime = validation.mime;
    const path = trainingMaterialPath(scopeId, uploaderId, file.name, now());
    // Assignments and training manuals go to Backblaze B2 when the Worker is
    // available. Supabase Storage is the fallback so an upload never stops.
    try {
      if (await blobEnabled()) {
        return { path: await putBlob(bucket, path, file, mime), mime };
      }
    } catch (error) {
      console.warn("B2 academic upload failed; using Supabase Storage.", error);
    }
    try {
      await uploadToStorageWithProgress(bucket, path, file, {
        contentType: mime,
        upsert: false,
        label: file.name,
      });
    } catch (uploadError) {
      const message = explainAcademicError(uploadError as { message: string });
      throw new Error(message ?? (uploadError instanceof Error ? uploadError.message : "Upload failed."));
    }
    return { path, mime };
  }

  return {
  async discussionThreads(cohortIds: string[]): Promise<DiscussionThread[]> {
    if (!cohortIds.length) return [];
    const { data, error } = await client.from("discussion_threads")
      .select("*, discussion_replies(*)").in("cohort_id", cohortIds).order("created_at", { ascending: false });
    if (error) throw new Error(explainAcademicError(error) ?? error.message);
    return (data ?? []).map((t) => ({
      id: t.id, cohortId: t.cohort_id, unitId: t.unit_id, title: t.title, body: t.body,
      authorId: t.author_id, authorName: t.author_name, role: t.author_role, createdAt: t.created_at,
      replies: (t.discussion_replies ?? []).map((r: Record<string, any>) => ({
        id: r.id, authorId: r.author_id, authorName: r.author_name, role: r.author_role,
        body: r.body, createdAt: r.created_at, isAnswer: r.is_answer,
      })).sort((a: DiscussionReply, b: DiscussionReply) => a.createdAt.localeCompare(b.createdAt)),
    }));
  },
  async postDiscussionThread(t: DiscussionThread) {
    const { error } = await client.from("discussion_threads").upsert({
      id: t.id, cohort_id: t.cohortId, unit_id: t.unitId, title: t.title, body: t.body,
      author_id: t.authorId,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(explainAcademicError(error) ?? error.message);
  },
  async postDiscussionReply(threadId: string, r: DiscussionReply) {
    const { error } = await client.from("discussion_replies").upsert({
      id: r.id, thread_id: threadId, author_id: r.authorId, body: r.body,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(explainAcademicError(error) ?? error.message);
  },
  async markDiscussionAnswer(replyId: string, isAnswer: boolean) {
    const { data, error } = await client.from("discussion_replies").update({ is_answer: isAnswer })
      .eq("id", replyId).select("id");
    if (error) throw new Error(explainAcademicError(error) ?? error.message);
    if (!data?.length) throw new Error("Only this cohort's instructor or an academic administrator can mark answers.");
  },
  enrollments(studentId?: string) {
    return rows<CourseEnrollment>("course_enrollments", (q) =>
      studentId ? q.eq("student_id", studentId).order("requested_at", { ascending: false }) : q.order("requested_at", { ascending: false }),
    );
  },
  plans(teacherId?: string) {
    return rows<CoursePlan>("teacher_course_plans", (q) =>
      teacherId ? q.eq("teacher_id", teacherId).order("updated_at", { ascending: false }) : q.order("updated_at", { ascending: false }),
    );
  },
  sessions(cohortIds?: string[]) {
    return rows<ClassSession>("class_sessions", (q) => {
      let next = q.order("session_date").order("starts_at");
      if (cohortIds?.length) next = next.in("cohort_id", cohortIds);
      return next;
    });
  },
  units(programIds?: string[], cohortIds?: string[]) {
    return rows<LearningUnit>("learning_units", (q) => {
      let next = q.order("position");
      if (programIds?.length && cohortIds?.length) next = next.or(`program_id.in.(${programIds.join(",")}),cohort_id.in.(${cohortIds.join(",")})`);
      else if (programIds?.length) next = next.in("program_id", programIds);
      else if (cohortIds?.length) next = next.in("cohort_id", cohortIds);
      return next;
    });
  },
  materials(programIds?: string[], cohortIds?: string[]) {
    return rows<TrainingMaterial>("training_materials", (q) => {
      let next = q.order("sort_order", { ascending: true }).order("created_at", { ascending: true });
      if (programIds?.length && cohortIds?.length) next = next.or(`program_id.in.(${programIds.join(",")}),cohort_id.in.(${cohortIds.join(",")})`);
      else if (programIds?.length) next = next.in("program_id", programIds);
      else if (cohortIds?.length) next = next.in("cohort_id", cohortIds);
      return next;
    });
  },
  cohortProgress(cohortIds: string[]) {
    if (!cohortIds.length) return Promise.resolve([] as StudentProgressRow[]);
    return rows<StudentProgressRow>("student_learning_progress", (q) => q.in("cohort_id", cohortIds));
  },
  notifications(userId: string) {
    return rows<PortalNotification>("notifications", (q) => q.eq("recipient_id", userId).order("created_at", { ascending: false }).limit(50));
  },
  approvalQueue() {
    return rows<ApprovalItem>("academic_approval_queue", (q) => q.order("submitted_at"));
  },
  async previewEnrollment(cohortId: string): Promise<EnrollmentPreview> {
    const { data, error } = await client.rpc("preview_course_enrollment", { p_cohort_id: cohortId });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return (data ?? { allowed: false, conflicts: [], warnings: [], weekly_hours: 0 }) as EnrollmentPreview;
  },
  async submitEnrollment(cohortId: string): Promise<EnrollmentPreview & { enrollment_id?: string }> {
    const { data, error } = await client.rpc("submit_course_enrollment", { p_cohort_id: cohortId });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as EnrollmentPreview & { enrollment_id?: string };
  },
  async createPlan(payload: Omit<CoursePlan, "id" | "status" | "revision_note" | "submitted_at" | "approved_at">) {
    const { data, error } = await client.from("teacher_course_plans").insert({ ...payload, status: "draft" }).select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as CoursePlan;
  },
  async createSession(payload: Omit<ClassSession, "id" | "status">) {
    const { data, error } = await client.from("class_sessions").insert({ ...payload, status: "draft" }).select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as ClassSession;
  },
  async createUnitWithAssessments(
    payload: Omit<LearningUnit, "id" | "status" | "quiz_id" | "classwork_assignment_id">,
    assessment: { classworkMinutes: number; classworkWeight: number; quizMinutes: number; quizWeight: number },
  ) {
    const { data, error } = await client.rpc("create_academic_lesson_bundle", {
      p_program_id: payload.program_id,
      p_cohort_id: payload.cohort_id,
      p_course_plan_id: payload.course_plan_id,
      p_title: payload.title,
      p_summary: payload.summary,
      p_unit_type: payload.unit_type,
      p_position: payload.position,
      p_due_at: payload.due_at,
      p_classwork_minutes: assessment.classworkMinutes,
      p_classwork_weight: assessment.classworkWeight,
      p_quiz_minutes: assessment.quizMinutes,
      p_quiz_weight: assessment.quizWeight,
      p_available_from: payload.available_from ?? null,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as LearningUnit;
  },
  async uploadMaterial(file: File, cohortId: string, teacherId: string): Promise<{ path: string; mime: string }> {
    return uploadValidated("training-materials", cohortId, teacherId, file, "Training materials must be 100 MB or smaller.");
  },
  async deleteMaterialUpload(path: string) {
    if (isBlobPath(path)) return deleteBlob(path);
    const { error } = await client.storage.from("training-materials").remove([path]);
    if (error) throw new Error(explainAcademicError(error) ?? error.message);
  },
  async createMaterial(payload: Omit<TrainingMaterial, "id" | "status" | "revision_note" | "created_at"> & { status?: ApprovalStatus }) {
    const status = payload.status ?? "submitted";
    const { data, error } = await client.from("training_materials")
      .insert({ ...payload, status, submitted_at: status === "draft" ? null : new Date(now()).toISOString() })
      .select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as TrainingMaterial;
  },
  async createUnit(payload: {
    program_id: string;
    cohort_id: string;
    course_plan_id?: string | null;
    parent_id?: string | null;
    title: string;
    summary?: string;
    unit_type: LearningUnit["unit_type"];
    position: number;
    available_from?: string | null;
    due_at?: string | null;
    learning_objectives?: string[];
    lesson_type?: LessonType;
    content_body?: string;
    content_format?: "markdown" | "html";
    estimated_minutes?: number | null;
    status?: ApprovalStatus;
  }): Promise<LearningUnit> {
    const { data, error } = await client.from("learning_units")
      .insert({
        program_id: payload.program_id,
        cohort_id: payload.cohort_id,
        course_plan_id: payload.course_plan_id ?? null,
        parent_id: payload.parent_id ?? null,
        title: payload.title,
        summary: payload.summary ?? "",
        unit_type: payload.unit_type,
        position: payload.position,
        available_from: payload.available_from ?? null,
        due_at: payload.due_at ?? null,
        learning_objectives: payload.learning_objectives ?? [],
        lesson_type: payload.lesson_type ?? "mixed",
        content_body: payload.content_body ?? "",
        content_format: payload.content_format ?? "markdown",
        estimated_minutes: payload.estimated_minutes ?? null,
        status: payload.status ?? "draft",
      })
      .select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as LearningUnit;
  },
  async updateUnit(id: string, patch: Record<string, unknown>): Promise<LearningUnit> {
    const { data, error } = await client.from("learning_units").update(patch).eq("id", id).select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as LearningUnit;
  },
  async deleteUnit(id: string) {
    const { error } = await client.from("learning_units").delete().eq("id", id);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async updateMaterial(id: string, patch: Record<string, unknown>): Promise<TrainingMaterial> {
    const { data, error } = await client.from("training_materials").update(patch).eq("id", id).select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as TrainingMaterial;
  },
  async deleteMaterial(id: string) {
    const { error } = await client.from("training_materials").delete().eq("id", id);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async publishUnit(id: string, publish: boolean) {
    const { data, error } = await client.rpc("publish_learning_unit", { p_unit_id: id, p_publish: publish });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { entity_id: string; status: string; published: boolean };
  },
  async publishMaterial(id: string, publish: boolean) {
    const { data, error } = await client.rpc("publish_training_material", { p_material_id: id, p_publish: publish });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { entity_id: string; status: string; published: boolean };
  },
  async archiveItem(entityType: "learning_unit" | "training_material", id: string, archive: boolean) {
    const { data, error } = await client.rpc("archive_lms_item", { p_entity_type: entityType, p_entity_id: id, p_archive: archive });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { entity_id: string; archived: boolean };
  },
  async duplicateUnit(id: string) {
    const { data, error } = await client.rpc("duplicate_learning_unit", { p_unit_id: id });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { entity_id: string; status: string; copied_materials: number };
  },
  async reorderUnits(items: { id: string; position: number }[]) {
    for (const item of items) {
      const { data, error } = await client.from("learning_units").update({ position: item.position }).eq("id", item.id).select("id");
      const message = explainAcademicError(error);
      if (message) throw new Error(message);
      if (!data?.length) throw new Error("You do not have permission to reorder this lesson.");
    }
  },
  async reorderMaterials(items: { id: string; sort_order: number }[]) {
    for (const item of items) {
      const { data, error } = await client.from("training_materials").update({ sort_order: item.sort_order }).eq("id", item.id).select("id");
      const message = explainAcademicError(error);
      if (message) throw new Error(message);
      if (!data?.length) throw new Error("You do not have permission to reorder this resource.");
    }
  },
  async materialDownloadUrl(path: string, name?: string | null) {
    if (isBlobPath(path)) return signedBlobUrl(path, { download: true, name: name ?? undefined, expires: 600 });
    const { data, error } = await client.storage.from("training-materials").createSignedUrl(path, 600, { download: name ?? true });
    if (error || !data) throw new Error(explainAcademicError(error) ?? "Could not prepare this download.");
    return data.signedUrl;
  },
  async submit(entityType: "course_plan" | "class_session" | "learning_unit" | "training_material", entityId: string) {
    const { data, error } = await client.rpc("submit_academic_item", { p_entity_type: entityType, p_entity_id: entityId });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data;
  },
  async revise(entityType: "course_plan" | "class_session" | "learning_unit" | "training_material", entityId: string, changes: Record<string, unknown>) {
    const table = {
      course_plan: "teacher_course_plans",
      class_session: "class_sessions",
      learning_unit: "learning_units",
      training_material: "training_materials",
    }[entityType];
    const { data, error } = await client.from(table).update(changes).eq("id", entityId).in("status", ["draft", "revision_requested"]).select().single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data;
  },
  async review(entityType: string, entityId: string, decision: "approved" | "rejected" | "revision_requested", note: string) {
    const { data, error } = await client.rpc("review_academic_submission", {
      p_entity_type: entityType,
      p_entity_id: entityId,
      p_decision: decision,
      p_note: note,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data;
  },
  async materialUrl(path: string) {
    if (isBlobPath(path)) return signedBlobUrl(path, { expires: 600 });
    const { data, error } = await client.storage.from("training-materials").createSignedUrl(path, 600);
    if (error || !data) throw new Error(explainAcademicError(error) ?? "Could not open this material.");
    return data.signedUrl;
  },
  async markNotificationRead(id: string) {
    const { error } = await client.from("notifications").update({ read_at: new Date(now()).toISOString() }).eq("id", id);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  myProgress(cohortIds?: string[]) {
    return rows<StudentProgressRow>("student_learning_progress", (q) => (cohortIds?.length ? q.in("cohort_id", cohortIds) : q));
  },
  async recordProgress(unitId: string, status: "in_progress" | "completed"): Promise<RecordProgressResult> {
    const { data, error } = await client.rpc("record_learning_progress", { p_unit_id: unitId, p_status: status });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as RecordProgressResult;
  },
  async myCourseStatus(): Promise<MyCourseStatus[]> {
    const { data, error } = await client.rpc("my_course_status");
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return (data ?? []) as MyCourseStatus[];
  },
  async startClasswork(assignmentId: string): Promise<ClassworkStart> {
    const { data, error } = await client.rpc("start_classwork", { p_assignment_id: assignmentId });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as ClassworkStart;
  },
  async submitClasswork(assignmentId: string, responseText: string, attachmentPath: string | null): Promise<ClassworkSubmitResult> {
    const { data, error } = await client.rpc("submit_classwork", {
      p_assignment_id: assignmentId,
      p_response_text: responseText,
      p_attachment_path: attachmentPath,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as ClassworkSubmitResult;
  },
  async uploadClassworkAttachment(assignmentId: string, studentId: string, file: File): Promise<{ path: string; mime: string }> {
    return uploadValidated("classwork-submissions", assignmentId, studentId, file, "Classwork attachments must be 25 MB or smaller.");
  },
  moduleResponsibilities(moduleIds?: string[]) {
    return rows<ModuleResponsibility>("module_responsibilities", (q) =>
      moduleIds?.length ? q.in("program_module_id", moduleIds).order("assigned_at", { ascending: false }) : q.order("assigned_at", { ascending: false }),
    );
  },
  async addModuleResponsibility(payload: { program_module_id: string; staff_id: string; responsibility: string; assigned_by: string }) {
    const { data, error } = await client.from("module_responsibilities").insert({ ...payload, active: true }).select("*").single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as ModuleResponsibility;
  },
  async removeModuleResponsibility(id: string) {
    const { error } = await client.from("module_responsibilities").delete().eq("id", id);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  courseCompletions(cohortIds?: string[]) {
    return rows<CourseCompletion>("course_completions", (q) =>
      cohortIds?.length ? q.in("cohort_id", cohortIds).order("completed_at", { ascending: false }) : q.order("completed_at", { ascending: false }),
    );
  },
  async recordCourseCompletion(payload: { student_id: string; cohort_id: string; program_id: string; status: string; course_grade?: number | null; attendance_percent?: number | null; notes?: string; issued_by: string }) {
    const { data, error } = await client.from("course_completions").insert({ ...payload, completed_at: new Date(now()).toISOString() }).select("*").single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as CourseCompletion;
  },

  // ---------------------------------------------------------------- cohort settings / management
  cohortSettings() {
    return rows<CohortSettings>("cohort_settings", (q) => q.order("created_at"));
  },
  async saveCohortSettings(cohortId: string, patch: Partial<Omit<CohortSettings, "cohort_id">>) {
    const { data, error } = await client.from("cohort_settings")
      .upsert({ cohort_id: cohortId, ...patch, updated_at: new Date(now()).toISOString() }, { onConflict: "cohort_id" })
      .select("*").single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as CohortSettings;
  },
  cohortFacilitators() {
    return rows<CohortFacilitator>("cohort_facilitators", (q) => q.order("created_at"));
  },
  async addCohortFacilitator(cohortId: string, staffId: string, createdBy?: string) {
    const { error } = await client.from("cohort_facilitators").upsert({ cohort_id: cohortId, staff_id: staffId, created_by: createdBy ?? null }, { onConflict: "cohort_id,staff_id", ignoreDuplicates: true });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async removeCohortFacilitator(cohortId: string, staffId: string) {
    const { error } = await client.from("cohort_facilitators").delete().eq("cohort_id", cohortId).eq("staff_id", staffId);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async findCohortId(name: string, programId: string): Promise<{ data: string | null; error: string | null }> {
    const { data, error } = await client.from("cohorts").select("id").eq("name", name).eq("program_id", programId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return { data: null, error: explainAcademicError(error) ?? error.message };
    const id = (data as { id?: string } | null)?.id ?? null;
    return { data: id, error: id ? null : "Cohort was created but could not be found." };
  },
  async cloneCohort(input: CloneCohortInput): Promise<string> {
    const { data, error } = await client.rpc("clone_cohort", {
      p_source_id: input.sourceId,
      p_name: input.name,
      p_start_date: input.startDate ?? null,
      p_end_date: input.endDate ?? null,
      p_teacher_id: input.teacherId ?? null,
      p_room: input.room ?? null,
      p_capacity: input.capacity ?? null,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as string;
  },
  async scheduleCohortReleases(cohortId: string, firstRelease: string | null, intervalDays: number): Promise<ScheduleReleaseResult> {
    const { data, error } = await client.rpc("schedule_cohort_releases", {
      p_cohort_id: cohortId,
      p_first_release: firstRelease,
      p_interval_days: intervalDays,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as ScheduleReleaseResult;
  },
  async enrollCohortStudent(cohortId: string, studentId: string) {
    const { error } = await client.from("cohort_students").upsert({ cohort_id: cohortId, student_id: studentId, active: true }, { onConflict: "cohort_id,student_id" });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async removeCohortStudent(cohortId: string, studentId: string) {
    const { error } = await client.from("cohort_students").delete().eq("cohort_id", cohortId).eq("student_id", studentId);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },

  // ---------------------------------------------------------------- interactive activities
  interactiveAttempts(materialId: string) {
    return rows<InteractiveAttemptRow>("interactive_attempts", (q) => q.eq("material_id", materialId).order("attempt_no", { ascending: false }).limit(20));
  },
  async submitInteractiveAttempt(materialId: string, answers: Record<string, unknown>, score: number, maxScore: number, completed: boolean) {
    const { data, error } = await client.rpc("submit_interactive_attempt", {
      p_material_id: materialId,
      p_answers: answers,
      p_score: score,
      p_max_score: maxScore,
      p_completed: completed,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { id: string; attempt_no: number; score: number | null; max_score: number | null; completed: boolean };
  },

  // ---------------------------------------------------------------- assignment workflow
  async submitAssignmentWork(assignmentId: string, responseText: string, attachmentPath: string | null, groupId?: string | null) {
    const { data, error } = await client.rpc("submit_assignment_work", {
      p_assignment_id: assignmentId,
      p_response_text: responseText,
      p_attachment_path: attachmentPath,
      p_group_id: groupId ?? null,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { submission_id: string; status: string; is_late: boolean; group_id: string | null; rows: number };
  },
  async reviewAssignmentSubmission(submissionId: string, marks: number, feedback: string, rubricScores?: Record<string, number> | null, allowResubmission?: boolean | null) {
    const { data, error } = await client.rpc("review_assignment_submission", {
      p_submission_id: submissionId,
      p_marks: marks,
      p_feedback: feedback,
      p_rubric_scores: rubricScores ?? null,
      p_allow_resubmission: allowResubmission ?? null,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { updated: number; group_id: string | null; marks: number };
  },
  async assignPeerReviews(assignmentId: string, reviewsPerStudent?: number | null) {
    const { data, error } = await client.rpc("assign_peer_reviews", {
      p_assignment_id: assignmentId,
      p_reviews_per_student: reviewsPerStudent ?? null,
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { assignment_id: string; assigned: number };
  },
  async submitPeerReview(reviewId: string, score: number | null, feedback: string, rubricScores?: Record<string, number>) {
    const { data, error } = await client.rpc("submit_peer_review", {
      p_review_id: reviewId,
      p_score: score,
      p_feedback: feedback,
      p_rubric_scores: rubricScores ?? {},
    });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as { id: string; status: string; peer_review_score: number | null };
  },
  async myPeerReviews(): Promise<PeerReviewTask[]> {
    const { data, error } = await client.rpc("my_peer_reviews");
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return (data ?? []) as PeerReviewTask[];
  },
  peerReviews() {
    return rows<{ id: string; assignment_id: string; submission_id: string; reviewer_id: string; reviewee_id: string; status: "pending" | "submitted"; score: number | null; feedback: string; rubric_scores: Record<string, number>; submitted_at: string | null }>("peer_reviews", (q) => q.order("created_at", { ascending: false }).limit(500));
  },
  assignmentRubrics() {
    return rows<AssignmentRubric>("assignment_rubrics", (q) => q.order("created_at"));
  },
  async saveAssignmentRubric(assignmentId: string, title: string, description: string, criteria: RubricCriterion[], createdBy?: string) {
    const { data, error } = await client.from("assignment_rubrics")
      .upsert({ assignment_id: assignmentId, title, description, criteria, created_by: createdBy ?? null, updated_at: new Date(now()).toISOString() }, { onConflict: "assignment_id" })
      .select("*").single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as AssignmentRubric;
  },
  async deleteAssignmentRubric(rubricId: string) {
    const { error } = await client.from("assignment_rubrics").delete().eq("id", rubricId);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  assignmentGroups() {
    return rows<AssignmentGroup>("assignment_groups", (q) => q.order("created_at"));
  },
  assignmentGroupMembers() {
    return rows<AssignmentGroupMember>("assignment_group_members", (q) => q.order("joined_at"));
  },
  async createAssignmentGroup(assignmentId: string, name: string, createdBy?: string) {
    const { data, error } = await client.from("assignment_groups").insert({ assignment_id: assignmentId, name, created_by: createdBy ?? null }).select("*").single();
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
    return data as AssignmentGroup;
  },
  async deleteAssignmentGroup(groupId: string) {
    const { error } = await client.from("assignment_groups").delete().eq("id", groupId);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async addAssignmentGroupMember(groupId: string, studentId: string) {
    const { error } = await client.from("assignment_group_members").upsert({ group_id: groupId, student_id: studentId }, { onConflict: "group_id,student_id", ignoreDuplicates: true });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async joinAssignmentGroup(groupId: string, studentId: string) {
    const { error } = await client.from("assignment_group_members").insert({ group_id: groupId, student_id: studentId });
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },
  async leaveAssignmentGroup(groupId: string, studentId: string) {
    const { error } = await client.from("assignment_group_members").delete().eq("group_id", groupId).eq("student_id", studentId);
    const message = explainAcademicError(error);
    if (message) throw new Error(message);
  },

  // ---------------------------------------------------------------- calendar
  scheduledQuizzes(programIds?: string[], cohortIds?: string[]) {
    return rows<{ id: string; title: string; program_id: string | null; cohort_id: string | null; opens_at: string | null; closes_at: string | null; time_limit_minutes: number | null }>("quizzes", (q) => {
      let next = q.eq("status", "published");
      if (programIds?.length && cohortIds?.length) next = next.or(`program_id.in.(${programIds.join(",")}),cohort_id.in.(${cohortIds.join(",")})`);
      else if (cohortIds?.length) next = next.in("cohort_id", cohortIds);
      else if (programIds?.length) next = next.in("program_id", programIds);
      else return next.limit(0);
      return next.order("opens_at", { ascending: true }).limit(200);
    });
  },
  };
}

import { blobEnabled, deleteBlob, isBlobPath, putBlob, type BlobBucket, signedBlobUrl } from "./blobStore";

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
    classwork_already_submitted: "You already submitted this classwork.",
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

export const SUPPORTED_TRAINING_MATERIAL_MIME_TYPES = new Set([
  "application/pdf", "text/plain", "text/csv", "text/vtt", "application/zip", "application/x-zip-compressed",
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/heic",
  "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/x-m4a", "audio/webm",
  "application/msword", "application/vnd.ms-powerpoint", "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

/** Browsers often leave File.type empty for CSV, VTT and Office files. */
export function inferMimeFromName(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const map: Record<string, string> = {
    pdf: "application/pdf", txt: "text/plain", csv: "text/csv", vtt: "text/vtt",
    mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime",
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip",
  };
  return map[ext] ?? "application/octet-stream";
}

export function safeTrainingMaterialName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 100);
}

// Shared by training materials and classwork attachments: both live in a bucket scoped by
// an owning record id (cohort or assignment) and the uploading user's id.
export function trainingMaterialPath(scopeId: string, uploaderId: string, name: string, timestamp: number): string {
  return `${scopeId}/${uploaderId}/${timestamp}-${safeTrainingMaterialName(name)}`;
}

export const TRAINING_MATERIAL_ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.vtt,.zip,image/*,audio/*,video/*";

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
    const mime = file.type || inferMimeFromName(file.name);
    if (!SUPPORTED_TRAINING_MATERIAL_MIME_TYPES.has(mime)) throw new Error("This file format is not supported. Use PDF, Office, image, audio, video, text, CSV, captions or ZIP files.");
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
    const { error } = await client.storage.from(bucket).upload(path, file, {
      contentType: mime,
      upsert: false,
    });
    if (error) throw new Error(explainAcademicError(error) ?? error.message);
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
  };
}

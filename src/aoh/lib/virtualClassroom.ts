import { supabase, SUPABASE_URL } from "@/aoh/integrations/supabase/client";

/** Rows returned by the classroom tables (snake_case matches the database). */
export interface VirtualClassRow {
  id: string;
  cohort_id: string;
  program_id: string;
  instructor_id: string;
  created_by: string | null;
  title: string;
  description: string;
  scheduled_start: string;
  duration_minutes: number;
  timezone: string;
  status: "scheduled" | "live" | "ended" | "cancelled";
  allow_chat: boolean;
  recording_available_to_students: boolean;
  started_at: string | null;
  ended_at: string | null;
  cancelled_at: string | null;
  reminder_sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VirtualAttendanceRow {
  id: string;
  class_id: string;
  user_id: string;
  role: "instructor" | "student";
  status: "Present" | "Late";
  first_joined_at: string;
  last_seen_at: string;
  last_left_at: string | null;
  total_seconds: number;
  join_count: number;
}

export interface VirtualRecordingRow {
  id: string;
  class_id: string;
  zoho_recording_id: string;
  zoho_meeting_key: string | null;
  topic: string;
  duration_seconds: number | null;
  file_size: string;
  recorded_at: string | null;
  status: string;
  visible_to_students: boolean;
  synced_at: string;
}

export interface VirtualChatRow {
  id: string;
  class_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface ClassroomStatus {
  ok: boolean;
  configured: boolean;
  missing: string[];
}

export interface JoinClassResult {
  ok: boolean;
  class: VirtualClassRow;
  embed_url: string;
  role: "instructor" | "student";
}

export class ClassroomError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = "classroom_error") {
    super(message);
    this.name = "ClassroomError";
    this.status = status;
    this.code = code;
  }
}

interface ClassroomResponse<T> {
  ok?: boolean;
  error?: string;
  code?: string;
  data?: T;
}

/**
 * Calls the `zoho-classroom` Edge Function with the signed-in member session.
 * We read the JSON body ourselves so the real server error message reaches
 * the UI (Supabase's generic invoke error hides it).
 */
export async function callClassroom<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token ?? "";
  if (!token) throw new ClassroomError("Sign in again to use the Virtual Classroom.", 401, "no_session");
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/zoho-classroom`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new ClassroomError("Could not reach the classroom service. Check your connection and try again.", 0, "network");
  }
  const body = (await res.json().catch(() => ({}))) as ClassroomResponse<T>;
  if (!res.ok || body.ok === false) {
    const fallback = res.status === 404
      ? "The classroom service is not deployed yet."
      : `The classroom request failed (HTTP ${res.status}).`;
    throw new ClassroomError(body.error || fallback, res.status, body.code || "classroom_error");
  }
  return (body as unknown as T);
}

export const classroomApi = {
  status: () => callClassroom<ClassroomStatus>("status"),
  createClass: (input: {
    cohort_id: string;
    title: string;
    description: string;
    scheduled_start: string;
    duration_minutes: number;
    timezone: string;
    allow_chat: boolean;
  }) => callClassroom<{ ok: true; class: VirtualClassRow; notified: number }>("create_class", input),
  updateClass: (input: {
    class_id: string;
    title: string;
    description: string;
    scheduled_start: string;
    duration_minutes: number;
    timezone: string;
    allow_chat: boolean;
  }) => callClassroom<{ ok: true; class: VirtualClassRow; notified: number }>("update_class", input),
  cancelClass: (classId: string) =>
    callClassroom<{ ok: true; class: VirtualClassRow }>("cancel_class", { class_id: classId }),
  startClass: (classId: string) =>
    callClassroom<JoinClassResult>("start_class", { class_id: classId }),
  joinClass: (classId: string) =>
    callClassroom<JoinClassResult>("join_class", { class_id: classId }),
  heartbeat: (classId: string) =>
    callClassroom<{ ok: boolean; ended?: boolean; not_joined?: boolean }>("heartbeat", { class_id: classId }),
  leaveClass: (classId: string) =>
    callClassroom<{ ok: boolean; ended?: boolean }>("leave_class", { class_id: classId }),
  endClass: (classId: string) =>
    callClassroom<{ ok: true; class: VirtualClassRow; attendance_saved: number }>("end_class", { class_id: classId }),
  syncRecordings: (classId: string) =>
    callClassroom<{ ok: true; synced: number; recordings: number; note?: string }>("sync_recordings", { class_id: classId }),
  recordingLink: (recordingId: string) =>
    callClassroom<{ ok: true; play_url: string; share_url: string | null }>("recording_link", { recording_id: recordingId }),
  setRecordingVisibility: (recordingId: string, visible: boolean) =>
    callClassroom<{ ok: true; visible: boolean; notified: number }>("set_recording_visibility", { recording_id: recordingId, visible }),
};

export function classroomErrorMessage(err: unknown): string {
  if (err instanceof ClassroomError) return err.message;
  if (err instanceof Error) return err.message;
  return "The classroom request failed. Try again.";
}

/** Ask the dashboard card to open a class after the classroom view mounts. */
export function rememberClassroomTarget(classId: string): void {
  try { sessionStorage.setItem("aoh-classroom-open", classId); } catch { /* optional */ }
}

export function takeClassroomTarget(): string | null {
  try {
    const id = sessionStorage.getItem("aoh-classroom-open");
    sessionStorage.removeItem("aoh-classroom-open");
    return id;
  } catch {
    return null;
  }
}

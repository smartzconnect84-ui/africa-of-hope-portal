import { supabase, SUPABASE_URL } from "@/aoh/integrations/supabase/client";

/**
 * Central notification service.
 *
 * Knock is the primary orchestration layer. Every module sends through
 * `notify()`; the secure `knock-admin` Edge Function inserts the canonical
 * `notifications` row, and the database triggers fan it out exactly once to:
 *   - Knock  -> the in-app feed (`_dispatch_knock_for_notification`)
 *   - VAPID  -> the device lock screen (`notification_outbox` -> `push-send`)
 *
 * No provider secret ever reaches the browser: only the public anon key and the
 * member's session are used here. The `sk_`/service-role keys live in Supabase
 * Edge Function secrets.
 */

const fn = (name: string) => `${SUPABASE_URL}/functions/v1/${name}`;

/** The notification categories shown in preferences and the centre. */
export const NOTIFICATION_CATEGORIES = [
  { key: "account", label: "Account & Security", hint: "Password changes, new sign-ins and security alerts.", mandatory: true },
  { key: "admission", label: "Admission & Enrollment", hint: "Application received, approved, rejected or enrolment complete." },
  { key: "academic", label: "Academic Updates", hint: "Programme and cohort progress updates." },
  { key: "courses", label: "Courses & Learning Materials", hint: "New lessons, materials and published resources." },
  { key: "assignments", label: "Assignments & Assessments", hint: "New assignments, deadlines and grades." },
  { key: "discussions", label: "Discussions & Peer Review", hint: "Course discussion posts and replies." },
  { key: "exams", label: "Examination & Results", hint: "Exam schedules and published results." },
  { key: "attendance", label: "Attendance", hint: "Attendance marks and absence notices." },
  { key: "finance", label: "Finance & Payments", hint: "Payments, invoices and outstanding tuition." },
  { key: "certificates", label: "Certificates", hint: "Certificate approval, generation and download." },
  { key: "announcements", label: "Announcements", hint: "Official school notices and bulletins." },
  { key: "messaging", label: "Messaging & Communication", hint: "Direct messages, group messages and mentions." },
  { key: "parents", label: "Parent Updates", hint: "Updates for guardians and parents." },
  { key: "admin", label: "Administration", hint: "Approvals, staff applications and tasks." },
  { key: "system", label: "System Maintenance", hint: "Scheduled maintenance and service notices.", mandatory: true },
  { key: "alumni", label: "Alumni Engagement", hint: "Alumni events, news and opportunities." },
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]["key"];

export const NOTIFICATION_CATEGORY_KEYS: NotificationCategory[] =
  NOTIFICATION_CATEGORIES.map((c) => c.key);

export type NotificationEvent =
  | "account-registered" | "account-verified" | "account-password-changed" | "account-login-new"
  | "account-profile-updated" | "account-security-alert"
  | "admission-submitted" | "admission-received" | "admission-approved" | "admission-rejected"
  | "admission-documents-requested" | "admission-enrolled"
  | "academic-update" | "edu-week-complete"
  | "edu-material-available" | "edu-course-announcement" | "edu-enrollment-confirmed" | "edu-instructor-update"
  | "edu-assessment-assigned" | "edu-assessment-due" | "edu-certificate-ready" | "edu-training-reminder"
  | "exam-scheduled" | "results-published" | "attendance-marked"
  | "finance-payment-received" | "finance-payment-confirmed" | "finance-tuition-reminder"
  | "finance-invoice" | "finance-deadline"
  | "certificate-approved" | "certificate-generated" | "certificate-available"
  | "system-announcement" | "system-maintenance" | "system-policy-update"
  | "message-new" | "message-reply" | "message-mention" | "message-request"
  | "parent-update" | "alumni-update"
  | "admin-new-registration" | "admin-new-application" | "admin-pending-approval" | "admin-task"
  | "admin-schedule-approval" | "admin-material-approval";

/** Which preference category each event belongs to. */
export const EVENT_CATEGORY: Record<NotificationEvent, NotificationCategory> = {
  "account-registered": "account",
  "account-verified": "account",
  "account-password-changed": "account",
  "account-login-new": "account",
  "account-profile-updated": "account",
  "account-security-alert": "account",
  "admission-submitted": "admission",
  "admission-received": "admission",
  "admission-approved": "admission",
  "admission-rejected": "admission",
  "admission-documents-requested": "admission",
  "admission-enrolled": "admission",
  "academic-update": "academic",
  "edu-week-complete": "academic",
  "edu-material-available": "courses",
  "edu-course-announcement": "courses",
  "edu-enrollment-confirmed": "courses",
  "edu-instructor-update": "courses",
  "edu-assessment-assigned": "assignments",
  "edu-assessment-due": "assignments",
  "edu-certificate-ready": "certificates",
  "edu-training-reminder": "academic",
  "exam-scheduled": "exams",
  "results-published": "exams",
  "attendance-marked": "attendance",
  "finance-payment-received": "finance",
  "finance-payment-confirmed": "finance",
  "finance-tuition-reminder": "finance",
  "finance-invoice": "finance",
  "finance-deadline": "finance",
  "certificate-approved": "certificates",
  "certificate-generated": "certificates",
  "certificate-available": "certificates",
  "system-announcement": "announcements",
  "system-maintenance": "system",
  "system-policy-update": "announcements",
  "message-new": "messaging",
  "message-reply": "messaging",
  "message-mention": "messaging",
  "message-request": "messaging",
  "parent-update": "parents",
  "alumni-update": "alumni",
  "admin-new-registration": "admin",
  "admin-new-application": "admin",
  "admin-pending-approval": "admin",
  "admin-task": "admin",
  "admin-schedule-approval": "admin",
  "admin-material-approval": "admin",
};

export interface NotifyResult {
  ok: boolean; error?: string; sent?: number; duplicate?: boolean; provider?: string;
}

type CallBody = Record<string, unknown>;

async function call<T = CallBody>(endpoint: string, body: CallBody): Promise<T & { ok: boolean; error?: string }> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, error: "Sign in required" } as T & { ok: boolean; error?: string };
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ...json, ok: json.ok ?? res.ok, error: json.error } as T & { ok: boolean; error?: string };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" } as T & { ok: boolean; error?: string };
  }
}

/**
 * Send a notification event. The server validates the recipients, applies the
 * caller's role rules and de-duplicates, then inserts the `notifications` row
 * that drives both the Knock feed and device push.
 */
export function notify(input: {
  event: NotificationEvent;
  recipients: string[];
  data?: Record<string, string | number | boolean>;
  idempotencyKey?: string;
  url?: string;
}): Promise<NotifyResult> {
  return call<NotifyResult>(fn("knock-admin"), {
    action: "notify",
    event: input.event,
    category: EVENT_CATEGORY[input.event] ?? "announcements",
    recipients: input.recipients,
    data: input.data ?? {},
    idempotencyKey: input.idempotencyKey,
    url: input.url,
  });
}

/** Signed Knock user token (Knock enhanced security). */
export async function getKnockUserToken(): Promise<string | null> {
  const res = await call<{ token?: string }>(fn("knock-user-token"), {});
  return res.ok && res.token ? res.token : null;
}

/** Ask the server to re-apply the signed-in member's Knock profile. */
export function syncKnockUser(): Promise<{ ok: boolean; error?: string }> {
  return call(fn("knock-admin"), { action: "identify_self" });
}

export interface NotificationStatus {
  ok: boolean; error?: string;
  provider: "knock" | "onesignal";
  knockConfigured: boolean; onesignalConfigured: boolean;
  devices?: number;
  stats: { sent?: number; failed?: number; duplicate?: number; skipped?: number };
  failures: { event: string; recipient: string; provider: string; error: string | null; created_at: string }[];
  recent: { event: string; provider: string; status: string; created_at: string }[];
}

export const getNotificationStatus = () => call<NotificationStatus>(fn("knock-admin"), { action: "status" });

export const setNotificationProvider = (provider: "knock" | "onesignal", confirm = false) =>
  call<{ provider: string }>(fn("knock-admin"), { action: "set_provider", provider, confirm });

export const sendTestNotification = () => call<NotifyResult>(fn("knock-admin"), { action: "test" });

export const setupKnockWorkflow = (environment = "development") =>
  call<{ channel?: string; environment?: string }>(fn("knock-admin"), { action: "setup_workflow", environment });

/** Administrator announcement to a role, programme or the whole institution. */
export function broadcastNotification(input: {
  title: string;
  body: string;
  audience?: string;
  url?: string;
  roles?: string[];
  programId?: string;
}): Promise<NotifyResult> {
  return call<NotifyResult>(fn("knock-admin"), { action: "broadcast", ...input });
}

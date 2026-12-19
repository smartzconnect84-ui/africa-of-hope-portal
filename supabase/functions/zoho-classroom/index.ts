/**
 * AFRICA OF HOPE — `zoho-classroom` Edge Function.
 *
 * Secure server-side entry point for the Virtual Classroom. It verifies the
 * signed-in member and their class permissions, then creates and controls
 * Zoho Meeting AV SDK sessions. Zoho client secrets, refresh tokens and access
 * tokens stay on the server and are never returned to the browser.
 *
 * Required Supabase Edge Function secrets:
 *   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN
 * Optional:
 *   ZOHO_ORG_ID              Zoho Meeting organization id (zsoid)
 *   ZOHO_ACCOUNTS_DOMAIN     default https://accounts.zoho.com
 *   ZOHO_MEETING_DOMAIN      default https://meeting.zoho.com
 *
 * OAuth scopes needed when generating ZOHO_REFRESH_TOKEN:
 *   ZohoMeeting.manageOrg.READ, ZohoMeeting.sdk.CREATE,
 *   ZohoMeeting.sdk.READ, ZohoMeeting.recording.READ
 *
 * Official Zoho API docs used:
 *   https://www.zoho.com/meeting/api-integration/authentication.html
 *   https://www.zoho.com/meeting/api-integration/organization-id.html
 *   https://www.zoho.com/meeting/api-integration/sdk/create-instant-session.html
 *   https://www.zoho.com/meeting/api-integration/sdk/get-meeting-info.html
 *   https://www.zoho.com/meeting/api-integration/recording-api/get-all-recordings.html
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = "classroom_error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Profile = {
  id: string;
  role: string;
  status: string;
  full_name: string | null;
  name: string | null;
  email: string | null;
};

type ClassRow = {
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
  status: string;
  allow_chat: boolean;
  recording_available_to_students: boolean;
  started_at: string | null;
  ended_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

function envText(name: string, fallback = ""): string {
  return (Deno.env.get(name) ?? fallback).trim();
}

function baseUrl(value: string, fallback: string): string {
  let v = value.trim() || fallback;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  return v.replace(/\/+$/, "");
}

function zohoConfig() {
  return {
    clientId: envText("ZOHO_CLIENT_ID"),
    clientSecret: envText("ZOHO_CLIENT_SECRET"),
    refreshToken: envText("ZOHO_REFRESH_TOKEN"),
    orgId: envText("ZOHO_ORG_ID"),
    accountsBase: baseUrl(envText("ZOHO_ACCOUNTS_DOMAIN"), "https://accounts.zoho.com"),
    meetingBase: baseUrl(envText("ZOHO_MEETING_DOMAIN"), "https://meeting.zoho.com"),
  };
}

function missingZohoSecrets(): string[] {
  const c = zohoConfig();
  const missing: string[] = [];
  if (!c.clientId) missing.push("ZOHO_CLIENT_ID");
  if (!c.clientSecret) missing.push("ZOHO_CLIENT_SECRET");
  if (!c.refreshToken) missing.push("ZOHO_REFRESH_TOKEN");
  return missing;
}

function requireZoho(): void {
  const missing = missingZohoSecrets();
  if (missing.length) {
    throw new HttpError(
      503,
      `Zoho Meeting is not configured on the server. Missing: ${missing.join(", ")}.`,
      "zoho_not_configured",
    );
  }
}

// ---------------------------------------------------------------------------
// Zoho OAuth and API calls
// ---------------------------------------------------------------------------

let tokenCache: { value: string; expiresAt: number } | null = null;
let orgCache: string | null = null;

function zohoError(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const err = b.error;
    if (err && typeof err === "object") {
      const e = err as Record<string, unknown>;
      if (typeof e.message === "string") return e.message;
    }
    if (typeof err === "string") {
      const desc = typeof b.error_description === "string" ? `: ${b.error_description}` : "";
      return `${err}${desc}`;
    }
    if (typeof b.message === "string") return b.message;
  }
  return `HTTP ${status}`;
}

async function zohoAccessToken(forceRefresh = false): Promise<string> {
  requireZoho();
  if (!forceRefresh && tokenCache && Date.now() < tokenCache.expiresAt - 60_000) {
    return tokenCache.value;
  }
  const c = zohoConfig();
  const form = new URLSearchParams({
    refresh_token: c.refreshToken,
    client_id: c.clientId,
    client_secret: c.clientSecret,
    grant_type: "refresh_token",
  });
  let res: Response;
  try {
    res = await fetch(`${c.accountsBase}/oauth/v2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
  } catch {
    throw new HttpError(502, "Could not reach Zoho authentication. Check the server network and try again.", "zoho_unreachable");
  }
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  const token = typeof body.access_token === "string" ? body.access_token : "";
  if (!res.ok || !token) {
    throw new HttpError(
      502,
      `Zoho authentication failed (${zohoError(body, res.status)}). Check ZOHO_REFRESH_TOKEN and the granted Zoho Meeting scopes.`,
      "zoho_auth_failed",
    );
  }
  let seconds = Number(body.expires_in_sec ?? body.expires_in ?? 3600);
  if (!Number.isFinite(seconds) || seconds <= 0) seconds = 3600;
  // Zoho can return expires_in in milliseconds and expires_in_sec in seconds.
  if (!body.expires_in_sec && seconds > 100_000) seconds = Math.round(seconds / 1000);
  tokenCache = { value: token, expiresAt: Date.now() + seconds * 1000 };
  return token;
}

async function zohoRequest(path: string, init: RequestInit = {}, retry = true): Promise<Record<string, unknown>> {
  requireZoho();
  const c = zohoConfig();
  const token = await zohoAccessToken();
  let res: Response;
  try {
    res = await fetch(`${c.meetingBase}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Zoho-oauthtoken ${token}`,
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new HttpError(502, "Could not reach Zoho Meeting. Check the server network and try again.", "zoho_unreachable");
  }
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) {
    const message = zohoError(body, res.status);
    if (retry && res.status === 401 && /INVALID_OAUTHTOKEN|invalid token/i.test(message)) {
      tokenCache = null;
      await zohoAccessToken(true);
      return zohoRequest(path, init, false);
    }
    throw new HttpError(502, `Zoho Meeting returned an error: ${message}`, "zoho_api_error");
  }
  return body;
}

async function zohoOrgId(): Promise<string> {
  const c = zohoConfig();
  if (c.orgId) return c.orgId;
  if (orgCache) return orgCache;
  const body = await zohoRequest("/api/v2/user.json");
  const details = (body.userDetails ?? {}) as Record<string, unknown>;
  const org = details.zsoid ?? body.zsoid ?? body.orgId;
  if (!org) {
    throw new HttpError(502, "Zoho did not return an organization id. Set ZOHO_ORG_ID in Supabase secrets.", "zoho_org_missing");
  }
  orgCache = String(org);
  return orgCache;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function zohoEmbedUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    const zohoHost = /(^|\.)zoho\.(com|eu|in|jp|sa|com\.au|com\.cn|co\.uk)$/i.test(host);
    if (url.protocol !== "https:" || !zohoHost) return "";
    return url.toString();
  } catch {
    return "";
  }
}

/** Official endpoint: POST /meeting/api/v2/{orgId}/sdk/session/meet */
async function createZohoInstantSession(): Promise<{ meetingKey: string; sysId: string; embedUrl: string }> {
  const orgId = await zohoOrgId();
  const created = await zohoRequest(`/meeting/api/v2/${encodeURIComponent(orgId)}/sdk/session/meet`, {
    method: "POST",
    body: JSON.stringify({ session: { conferenceType: "video" } }),
  });
  const session = asRecord(created.session) ?? created;
  const meetingKey = String(session.meetingKey ?? session.meeting_key ?? "").trim();
  if (!meetingKey) {
    throw new HttpError(502, "Zoho created a session but did not return a meeting key.", "zoho_session_invalid");
  }
  const fetched = await zohoRequest(`/meeting/api/v2/${encodeURIComponent(orgId)}/sdk/sessions/${encodeURIComponent(meetingKey)}`);
  const rawSession = fetched.session;
  const info = Array.isArray(rawSession)
    ? asRecord(rawSession[0])
    : asRecord(rawSession) ?? asRecord(fetched);
  const embedUrl = zohoEmbedUrl(info?.meetingEmbedUrl ?? info?.meeting_embedurl ?? info?.meetingEmbedURL);
  if (!embedUrl) {
    throw new HttpError(502, "Zoho did not return an embeddable classroom URL. Check that the site domain is registered for the Zoho AV SDK.", "zoho_embed_missing");
  }
  return {
    meetingKey,
    sysId: String(info?.sysId ?? session.sys_id ?? session.sysId ?? ""),
    embedUrl,
  };
}

/** Official endpoint: GET /meeting/api/v2/{zsoid}/recordings.json */
async function fetchZohoRecordings(): Promise<Record<string, unknown>[]> {
  const orgId = await zohoOrgId();
  const body = await zohoRequest(`/meeting/api/v2/${encodeURIComponent(orgId)}/recordings.json`);
  return Array.isArray(body.recordings) ? (body.recordings as Record<string, unknown>[]) : [];
}

// ---------------------------------------------------------------------------
// Classroom helpers
// ---------------------------------------------------------------------------

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

function validUuid(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!UUID.test(text)) throw new HttpError(400, "A valid class id is required.", "bad_class_id");
  return text;
}

function validTimezone(value: unknown): string {
  const tz = cleanText(value, 64) || "Africa/Monrovia";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format();
    return tz;
  } catch {
    throw new HttpError(400, "Choose a valid time zone.", "bad_timezone");
  }
}

function validStart(value: unknown): string {
  const raw = cleanText(value, 64);
  const date = new Date(raw);
  if (!raw || Number.isNaN(date.getTime())) throw new HttpError(400, "Choose a valid class date and time.", "bad_start");
  return date.toISOString();
}

function validDuration(value: unknown): number {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 480) {
    throw new HttpError(400, "Class duration must be between 5 and 480 minutes.", "bad_duration");
  }
  return Math.round(minutes);
}

function dateInTimeZone(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString().slice(0, 10);
  }
}

function humanWhen(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toUTCString();
  }
}

function displayName(profile: Profile | null | undefined): string {
  return cleanText(profile?.full_name || profile?.name || "Instructor", 120);
}

// ---------------------------------------------------------------------------
// Main handler
// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  try {
    const url = envText("SUPABASE_URL");
    const anonKey = envText("SUPABASE_ANON_KEY");
    const serviceKey = envText("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) {
      return json({ ok: false, error: "Server is not configured." }, 500);
    }

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ ok: false, error: "Sign in required." }, 401);

    const asUser = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await asUser.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user) return json({ ok: false, error: "Your session has ended. Sign in again." }, 401);

    const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const { data: profileRow, error: profileError } = await db
      .from("profiles")
      .select("id, role, status, full_name, name, email")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || !profileRow) return json({ ok: false, error: "Your profile was not found." }, 403);
    const profile = profileRow as Profile;
    if (profile.status !== "Active") {
      return json({ ok: false, error: "Your account is not active. Contact the school office." }, 403);
    }

    const isStaff = profile.role !== "Student";
    const permCache = new Map<string, boolean>();
    async function hasPerm(perm: string): Promise<boolean> {
      if (!isStaff) return false;
      if (profile.role === "Super Admin") return true;
      if (permCache.has(perm)) return permCache.get(perm)!;
      let allowed = false;
      try {
        const { data } = await asUser.rpc("has_permission", { perm });
        allowed = data === true;
      } catch { /* fall back to the table below */ }
      if (!allowed) {
        const { data } = await db.from("role_permissions").select("permission").eq("role", profile.role).eq("permission", perm).limit(1);
        allowed = Boolean(data && data.length > 0);
      }
      permCache.set(perm, allowed);
      return allowed;
    }

    let body: Record<string, unknown> = {};
    try {
      const raw = await req.text();
      if (raw.length > 32_768) return json({ ok: false, error: "Request too large." }, 413);
      const parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return json({ ok: false, error: "Invalid request." }, 400);
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return json({ ok: false, error: "Invalid JSON request." }, 400);
    }

    const action = cleanText(body.action, 40);

    async function getClass(classId: string): Promise<ClassRow> {
      const { data, error } = await db.from("virtual_classes").select("*").eq("id", classId).maybeSingle();
      if (error) throw new HttpError(500, error.message, "database_error");
      if (!data) throw new HttpError(404, "Class not found.", "class_not_found");
      return data as ClassRow;
    }

    async function cohortOf(classRow: ClassRow): Promise<{ teacher_id: string | null; name: string }> {
      const { data } = await db.from("cohorts").select("teacher_id, name").eq("id", classRow.cohort_id).maybeSingle();
      return {
        teacher_id: data?.teacher_id ? String(data.teacher_id) : null,
        name: String(data?.name ?? "Cohort"),
      };
    }

    async function canManage(classRow: ClassRow): Promise<boolean> {
      if (!isStaff) return false;
      if (classRow.instructor_id === profile.id) return true;
      const cohort = await cohortOf(classRow);
      if (cohort.teacher_id === profile.id) return true;
      return (await hasPerm("academic_plans.approve")) || (await hasPerm("cohorts.manage"));
    }

    async function isStudentMember(classRow: ClassRow): Promise<boolean> {
      if (profile.role !== "Student") return false;
      const { data: cs } = await db
        .from("cohort_students")
        .select("student_id")
        .eq("cohort_id", classRow.cohort_id)
        .eq("student_id", profile.id)
        .eq("active", true)
        .limit(1);
      if (cs && cs.length) return true;
      const { data: ce } = await db
        .from("course_enrollments")
        .select("student_id")
        .eq("cohort_id", classRow.cohort_id)
        .eq("student_id", profile.id)
        .in("status", ["approved", "active"])
        .limit(1);
      return Boolean(ce && ce.length);
    }

    async function studentRecipients(classRow: ClassRow): Promise<string[]> {
      const ids = new Set<string>();
      const { data: cs } = await db
        .from("cohort_students")
        .select("student_id")
        .eq("cohort_id", classRow.cohort_id)
        .eq("active", true);
      for (const row of (cs ?? []) as { student_id: string }[]) ids.add(row.student_id);
      const { data: ce } = await db
        .from("course_enrollments")
        .select("student_id")
        .eq("cohort_id", classRow.cohort_id)
        .in("status", ["approved", "active"]);
      for (const row of (ce ?? []) as { student_id: string }[]) ids.add(row.student_id);
      if (ids.size === 0) return [];
      const active = new Set<string>();
      const list = [...ids];
      for (let i = 0; i < list.length; i += 100) {
        const { data } = await db
          .from("profiles")
          .select("id")
          .in("id", list.slice(i, i + 100))
          .eq("status", "Active");
        for (const row of (data ?? []) as { id: string }[]) active.add(row.id);
      }
      return [...active];
    }

    async function notify(
      recipients: string[],
      kind: string,
      title: string,
      message: string,
      classId: string,
    ): Promise<number> {
      let sent = 0;
      for (let i = 0; i < recipients.length; i += 100) {
        const chunk = recipients.slice(i, i + 100).map((id) => ({
          recipient_id: id,
          user_id: id,
          kind,
          title: title.slice(0, 160),
          body: message.slice(0, 600),
          entity_type: "virtual_class",
          entity_id: classId,
          url: "/?push_view=virtual-classroom",
          read: false,
        }));
        const { error } = await db.from("notifications").insert(chunk);
        if (error) {
          console.error("zoho-classroom notification insert failed", error.code);
          break;
        }
        sent += chunk.length;
      }
      return sent;
    }

    async function notifyStudents(classRow: ClassRow, kind: string, title: string, message: string): Promise<number> {
      try {
        return await notify(await studentRecipients(classRow), kind, title, message, classRow.id);
      } catch (err) {
        console.error("zoho-classroom recipient lookup failed", err instanceof Error ? err.message : "unknown");
        return 0;
      }
    }

    // ---- Configuration status -------------------------------------------------
    if (action === "status") {
      const missing = missingZohoSecrets();
      return json({ ok: true, configured: missing.length === 0, missing });
    }

    // ---- Schedule a class -----------------------------------------------------
    if (action === "create_class") {
      if (!isStaff) throw new HttpError(403, "Only instructors and authorized staff can schedule classes.", "forbidden");
      const cohortId = cleanText(body.cohort_id, 64);
      if (!UUID.test(cohortId)) throw new HttpError(400, "Choose a valid cohort.", "bad_cohort");
      const { data: cohort, error: cohortError } = await db
        .from("cohorts")
        .select("id, program_id, teacher_id, name")
        .eq("id", cohortId)
        .maybeSingle();
      if (cohortError || !cohort) throw new HttpError(404, "Cohort not found.", "cohort_not_found");
      const cohortTeacher = cohort.teacher_id ? String(cohort.teacher_id) : null;
      const reviewer = (await hasPerm("academic_plans.approve")) || (await hasPerm("cohorts.manage"));
      if (cohortTeacher !== profile.id && !reviewer) {
        throw new HttpError(403, "You can only schedule classes for cohorts assigned to you.", "forbidden");
      }
      const title = cleanText(body.title, 200);
      if (title.length < 2) throw new HttpError(400, "Enter a class title with at least 2 characters.", "bad_title");
      const description = cleanText(body.description, 2000);
      const scheduledStart = validStart(body.scheduled_start);
      const duration = validDuration(body.duration_minutes);
      const timezone = validTimezone(body.timezone);
      const allowChat = body.allow_chat !== false;
      const instructorId = cohortTeacher || profile.id;

      const { data: inserted, error } = await db
        .from("virtual_classes")
        .insert({
          cohort_id: cohortId,
          program_id: cohort.program_id,
          instructor_id: instructorId,
          created_by: profile.id,
          title,
          description,
          scheduled_start: scheduledStart,
          duration_minutes: duration,
          timezone,
          allow_chat: allowChat,
          status: "scheduled",
        })
        .select("*")
        .single();
      if (error || !inserted) throw new HttpError(500, error?.message ?? "Could not save the class.", "database_error");
      const cls = inserted as ClassRow;

      const { data: program } = await db.from("programs").select("title").eq("id", cls.program_id).maybeSingle();
      const courseTitle = String(program?.title ?? "Course");
      const when = humanWhen(cls.scheduled_start, cls.timezone);
      const notified = await notifyStudents(
        cls,
        "classroom-scheduled",
        `New live class: ${cls.title}`,
        `${courseTitle} (${cohort.name}) is scheduled for ${when}. Open Virtual Classroom in your student portal to join when it starts.`,
      );
      return json({ ok: true, class: cls, notified });
    }

    // ---- Edit a scheduled class ----------------------------------------------
    if (action === "update_class") {
      const classId = validUuid(body.class_id);
      const cls = await getClass(classId);
      if (!(await canManage(cls))) throw new HttpError(403, "You do not have permission to change this class.", "forbidden");
      if (cls.status !== "scheduled") throw new HttpError(409, "Only scheduled classes can be changed. Live or ended classes are locked.", "class_locked");

      const title = body.title === undefined ? cls.title : cleanText(body.title, 200);
      if (title.length < 2) throw new HttpError(400, "Enter a class title with at least 2 characters.", "bad_title");
      const description = body.description === undefined ? cls.description : cleanText(body.description, 2000);
      const scheduledStart = body.scheduled_start === undefined ? cls.scheduled_start : validStart(body.scheduled_start);
      const duration = body.duration_minutes === undefined ? cls.duration_minutes : validDuration(body.duration_minutes);
      const timezone = body.timezone === undefined ? cls.timezone : validTimezone(body.timezone);
      const allowChat = body.allow_chat === undefined ? cls.allow_chat : body.allow_chat !== false;
      const timeChanged = new Date(scheduledStart).getTime() !== new Date(cls.scheduled_start).getTime() || duration !== cls.duration_minutes;

      const { data: updated, error } = await db
        .from("virtual_classes")
        .update({
          title,
          description,
          scheduled_start: scheduledStart,
          duration_minutes: duration,
          timezone,
          allow_chat: allowChat,
          reminder_sent_at: timeChanged ? null : undefined,
        })
        .eq("id", classId)
        .eq("status", "scheduled")
        .select("*")
        .single();
      if (error || !updated) throw new HttpError(500, error?.message ?? "Could not update the class.", "database_error");
      const next = updated as ClassRow;
      let notified = 0;
      if (timeChanged) {
        const cohort = await cohortOf(next);
        notified = await notifyStudents(
          next,
          "classroom-rescheduled",
          `Class rescheduled: ${next.title}`,
          `Your ${cohort.name} class now starts ${humanWhen(next.scheduled_start, next.timezone)} (${next.duration_minutes} minutes).`,
        );
      }
      return json({ ok: true, class: next, notified });
    }

    // ---- Cancel a scheduled class --------------------------------------------
    if (action === "cancel_class") {
      const classId = validUuid(body.class_id);
      const cls = await getClass(classId);
      if (!(await canManage(cls))) throw new HttpError(403, "You do not have permission to cancel this class.", "forbidden");
      if (cls.status === "cancelled") return json({ ok: true, class: cls });
      if (cls.status !== "scheduled") throw new HttpError(409, "Only scheduled classes can be cancelled. End a live class instead.", "class_locked");
      const { data: updated, error } = await db
        .from("virtual_classes")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", classId)
        .eq("status", "scheduled")
        .select("*")
        .single();
      if (error || !updated) throw new HttpError(500, error?.message ?? "Could not cancel the class.", "database_error");
      const next = updated as ClassRow;
      const notified = await notifyStudents(
        next,
        "classroom-cancelled",
        `Class cancelled: ${next.title}`,
        `This live class was cancelled. Check Virtual Classroom for a new schedule.`,
      );
      return json({ ok: true, class: next, notified });
    }

    // ---- Start a live class ---------------------------------------------------
    if (action === "start_class") {
      const classId = validUuid(body.class_id);
      let cls = await getClass(classId);
      if (!(await canManage(cls))) throw new HttpError(403, "You do not have permission to start this class.", "forbidden");
      if (cls.status === "ended") throw new HttpError(410, "This class has ended. Schedule a new class to meet again.", "class_ended");
      if (cls.status === "cancelled") throw new HttpError(410, "This class was cancelled.", "class_cancelled");

      if (cls.status === "live") {
        const { data: existing } = await db.from("virtual_class_meetings").select("embed_url").eq("class_id", classId).maybeSingle();
        const existingUrl = zohoEmbedUrl(existing?.embed_url);
        if (existingUrl) return json({ ok: true, class: cls, embed_url: existingUrl, role: "instructor" });
      }

      requireZoho();

      if (cls.status === "scheduled") {
        const now = new Date().toISOString();
        const { data: claimed, error: claimError } = await db
          .from("virtual_classes")
          .update({ status: "live", started_at: now })
          .eq("id", classId)
          .eq("status", "scheduled")
          .select("*")
          .maybeSingle();
        if (claimError) throw new HttpError(500, claimError.message, "database_error");
        if (!claimed) {
          cls = await getClass(classId);
          if (cls.status === "live") {
            const { data: existing } = await db.from("virtual_class_meetings").select("embed_url").eq("class_id", classId).maybeSingle();
            const existingUrl = zohoEmbedUrl(existing?.embed_url);
            if (existingUrl) return json({ ok: true, class: cls, embed_url: existingUrl, role: "instructor" });
            throw new HttpError(409, "This class is already starting. Try again in a moment.", "class_starting");
          }
          throw new HttpError(409, "This class cannot be started in its current state.", "class_locked");
        }
        cls = claimed as ClassRow;
      }

      try {
        const session = await createZohoInstantSession();
        const now = new Date().toISOString();
        const { error: meetingError } = await db.from("virtual_class_meetings").upsert({
          class_id: classId,
          zoho_meeting_key: session.meetingKey,
          zoho_sys_id: session.sysId || null,
          embed_url: session.embedUrl,
          status: "live",
          started_at: cls.started_at ?? now,
        }, { onConflict: "class_id" });
        if (meetingError) throw new HttpError(500, meetingError.message, "database_error");

        const cohort = await cohortOf(cls);
        const { data: program } = await db.from("programs").select("title").eq("id", cls.program_id).maybeSingle();
        const notified = await notifyStudents(
          cls,
          "classroom-started",
          `Class is live now: ${cls.title}`,
          `${String(program?.title ?? "Course")} (${cohort.name}) has started. Open Virtual Classroom and join now.`,
        );
        return json({ ok: true, class: cls, embed_url: session.embedUrl, role: "instructor", notified });
      } catch (err) {
        // Put the class back so the instructor can retry after fixing Zoho.
        const rollback = db
          .from("virtual_classes")
          .update({ status: "scheduled", started_at: null })
          .eq("id", classId)
          .eq("status", "live");
        if (cls.started_at) await rollback.eq("started_at", cls.started_at);
        else await rollback.is("started_at", null);
        throw err;
      }
    }

    // ---- Join / enter the classroom ------------------------------------------
    if (action === "join_class") {
      const classId = validUuid(body.class_id);
      const cls = await getClass(classId);
      const manager = await canManage(cls);
      const student = manager ? false : await isStudentMember(cls);
      if (!manager && !student) {
        throw new HttpError(403, "You are not authorized to enter this class. Only the assigned instructor and enrolled students may join.", "forbidden");
      }
      if (cls.status === "scheduled") throw new HttpError(409, "This class has not started yet.", "class_not_live");
      if (cls.status === "cancelled") throw new HttpError(410, "This class was cancelled.", "class_cancelled");
      if (cls.status === "ended") throw new HttpError(410, "This class has ended.", "class_ended");

      const { data: meeting } = await db
        .from("virtual_class_meetings")
        .select("embed_url, status")
        .eq("class_id", classId)
        .maybeSingle();
      const embedUrl = zohoEmbedUrl(meeting?.embed_url);
      if (!embedUrl || meeting?.status !== "live") {
        throw new HttpError(409, "The classroom session is not ready. Ask the instructor to start the class again.", "session_not_ready");
      }

      const now = new Date();
      const existingQuery = await db
        .from("virtual_class_attendance")
        .select("id, last_left_at, join_count, status, first_joined_at")
        .eq("class_id", classId)
        .eq("user_id", profile.id)
        .maybeSingle();
      const existing = existingQuery.data as { id: string; last_left_at: string | null; join_count: number; status: string; first_joined_at: string } | null;
      const role = manager ? "instructor" : "student";
      if (existing) {
        const patch: Record<string, unknown> = { last_seen_at: now.toISOString(), maybe: undefined };
        delete patch.maybe;
        if (existing.last_left_at) {
          patch.last_left_at = null;
          patch.join_count = Math.max(1, Number(existing.join_count ?? 1)) + 1;
          if (existing.status !== "Present") {
            const graceEnd = new Date(cls.scheduled_start).getTime() + 10 * 60_000;
            patch.status = now.getTime() <= graceEnd ? "Present" : "Late";
          }
        }
        await db.from("virtual_class_attendance").update(patch).eq("id", existing.id);
      } else {
        const graceEnd = new Date(cls.scheduled_start).getTime() + 10 * 60_000;
        const { error: insertError } = await db.from("virtual_class_attendance").insert({
          class_id: classId,
          user_id: profile.id,
          role,
          status: now.getTime() <= graceEnd ? "Present" : "Late",
          first_joined_at: now.toISOString(),
          last_seen_at: now.toISOString(),
          last_left_at: null,
          total_seconds: 0,
          join_count: 1,
        });
        // A simultaneous double-click can race the unique key; the retry below
        // treats the existing row as the join.
        if (insertError && insertError.code !== "23505") {
          throw new HttpError(500, "Could not record classroom attendance.", "attendance_error");
        }
        if (insertError?.code === "23505") {
          await db
            .from("virtual_class_attendance")
            .update({ last_seen_at: now.toISOString(), last_left_at: null })
            .eq("class_id", classId)
            .eq("user_id", profile.id);
        }
      }

      return json({ ok: true, class: cls, embed_url: embedUrl, role });
    }

    // ---- Attendance heartbeat ------------------------------------------------
    if (action === "heartbeat" || action === "leave_class") {
      const classId = validUuid(body.class_id);
      const cls = await getClass(classId);
      const manager = await canManage(cls);
      const member = manager ? false : await isStudentMember(cls);
      if (!manager && !member) throw new HttpError(403, "You are not a participant in this class.", "forbidden");

      const { data: attendance } = await db
        .from("virtual_class_attendance")
        .select("id, last_seen_at, last_left_at, total_seconds")
        .eq("class_id", classId)
        .eq("user_id", profile.id)
        .maybeSingle();
      if (!attendance) return json({ ok: true, ended: cls.status !== "live", not_joined: true });

      const now = Date.now();
      const lastSeen = new Date(attendance.last_seen_at).getTime();
      const active = !attendance.last_left_at;
      // Cap a single delta at 5 minutes so a sleeping tab does not count as presence.
      const delta = active && Number.isFinite(lastSeen) ? Math.max(0, Math.min(300, Math.round((now - lastSeen) / 1000))) : 0;
      const leaving = action === "leave_class" || cls.status !== "live";
      const patch = {
        total_seconds: Math.max(0, Number(attendance.total_seconds ?? 0)) + delta,
        last_seen_at: new Date(now).toISOString(),
        ...(leaving ? { last_left_at: new Date(now).toISOString() } : {}),
      };
      const { error } = await db.from("virtual_class_attendance").update(patch).eq("id", attendance.id);
      if (error) throw new HttpError(500, error.message, "attendance_error");
      return json({ ok: true, ended: cls.status !== "live" });
    }

    // ---- End the class --------------------------------------------------------
    if (action === "end_class") {
      const classId = validUuid(body.class_id);
      const cls = await getClass(classId);
      if (!(await canManage(cls))) throw new HttpError(403, "Only the assigned instructor can end this class.", "forbidden");
      if (cls.status === "ended") return json({ ok: true, class: cls });
      if (cls.status === "cancelled") throw new HttpError(409, "This class was cancelled.", "class_cancelled");
      if (cls.status !== "live") throw new HttpError(409, "This class has not started.", "class_not_live");

      const endedAt = new Date();
      const { data: rows } = await db
        .from("virtual_class_attendance")
        .select("id, user_id, role, status, last_seen_at, last_left_at, total_seconds")
        .eq("class_id", classId);
      const attendanceRows = (rows ?? []) as {
        id: string; user_id: string; role: string; status: string;
        last_seen_at: string; last_left_at: string | null; total_seconds: number;
      }[];

      for (const row of attendanceRows) {
        const delta = !row.last_left_at
          ? Math.max(0, Math.min(300, Math.round((endedAt.getTime() - new Date(row.last_seen_at).getTime()) / 1000)))
          : 0;
        await db
          .from("virtual_class_attendance")
          .update({
            total_seconds: Math.max(0, Number(row.total_seconds ?? 0)) + delta,
            last_seen_at: endedAt.toISOString(),
            last_left_at: row.last_left_at ?? endedAt.toISOString(),
          })
          .eq("id", row.id);
      }

      const attendanceDate = dateInTimeZone(cls.scheduled_start, cls.timezone);
      const presentRows = attendanceRows
        .filter((row) => row.role === "student")
        .map((row) => ({
          cohort_id: cls.cohort_id,
          student_id: row.user_id,
          attendance_date: attendanceDate,
          status: row.status === "Late" ? "Late" : "Present",
          notes: `Virtual classroom (${Math.max(1, Math.round((Number(row.total_seconds ?? 0) + Math.max(0, Math.min(300, Math.round((endedAt.getTime() - new Date(row.last_seen_at).getTime()) / 1000)))) / 60))} min)`,
          recorded_by: profile.id,
          class_session_id: null,
        }));
      let attendanceSaved = 0;
      if (presentRows.length) {
        const { error: attendanceError, count } = await db
          .from("attendance")
          .upsert(presentRows, { onConflict: "cohort_id,student_id,attendance_date", ignoreDuplicates: true, count: "exact" });
        if (attendanceError) {
          console.error("zoho-classroom attendance sync failed", attendanceError.code);
        } else {
          attendanceSaved = count ?? presentRows.length;
        }
      }

      const { data: updated, error } = await db
        .from("virtual_classes")
        .update({ status: "ended", ended_at: endedAt.toISOString() })
        .eq("id", classId)
        .eq("status", "live")
        .select("*")
        .single();
      if (error || !updated) throw new HttpError(500, error?.message ?? "Could not end the class.", "database_error");

      // Remove the live embed URL so the ended session cannot be reused.
      await db
        .from("virtual_class_meetings")
        .update({ status: "ended", ended_at: endedAt.toISOString(), embed_url: null })
        .eq("class_id", classId);

      return json({ ok: true, class: updated, attendance_saved: attendanceSaved });
    }

    // ---- Sync recordings from Zoho -------------------------------------------
    if (action === "sync_recordings") {
      const classId = validUuid(body.class_id);
      const cls = await getClass(classId);
      if (!(await canManage(cls))) throw new HttpError(403, "Only the assigned instructor can sync recordings for this class.", "forbidden");
      requireZoho();
      const { data: meeting } = await db
        .from("virtual_class_meetings")
        .select("zoho_meeting_key")
        .eq("class_id", classId)
        .maybeSingle();
      const meetingKey = cleanText(meeting?.zoho_meeting_key, 80);
      if (!meetingKey) return json({ ok: true, synced: 0, recordings: 0, note: "No Zoho session is recorded for this class." });

      const all = await fetchZohoRecordings();
      const matched = all.filter((rec) =>
        String(rec.meetingKey ?? rec.short_meeting_key ?? "") === meetingKey,
      );
      let synced = 0;
      if (matched.length) {
        const now = new Date().toISOString();
        const rows = matched.map((rec) => {
          const startMs = Number(rec.startTimeinMs ?? 0);
          const durationMs = Number(rec.duration ?? 0);
          return {
            class_id: classId,
            zoho_recording_id: cleanText(rec.recordingId ?? rec.id ?? rec.erecordingId, 160),
            zoho_meeting_key: meetingKey,
            topic: cleanText(rec.topic ?? cls.title, 240),
            duration_seconds: Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs / 1000) : null,
            file_size: cleanText(rec.fileSize ?? rec.FileSize ?? "", 40),
            recorded_at: Number.isFinite(startMs) && startMs > 0 ? new Date(startMs).toISOString() : null,
            status: cleanText(rec.status ?? "available", 40).toLowerCase(),
            synced_at: now,
          };
        }).filter((row) => row.zoho_recording_id);
        if (rows.length) {
          const { error: recError } = await db.from("virtual_recordings").upsert(rows, { onConflict: "zoho_recording_id" });
          if (recError) throw new HttpError(500, recError.message, "database_error");
          const ids = rows.map((row) => row.zoho_recording_id);
          const { data: saved } = await db
            .from("virtual_recordings")
            .select("id, zoho_recording_id")
            .in("zoho_recording_id", ids);
          const idByZoho = new Map<string, string>();
          for (const row of (saved ?? []) as { id: string; zoho_recording_id: string }[]) {
            idByZoho.set(row.zoho_recording_id, row.id);
          }
          const links = matched.map((rec) => {
            const zid = cleanText(rec.recordingId ?? rec.id ?? rec.erecordingId, 160);
            const id = idByZoho.get(zid);
            if (!id) return null;
            return {
              recording_id: id,
              play_url: cleanText(rec.playUrl, 2000) || null,
              share_url: cleanText(rec.shareUrl, 2000) || null,
              download_url: cleanText(rec.downloadUrl, 2000) || null,
            };
          }).filter(Boolean);
          if (links.length) {
            const { error: linkError } = await db.from("virtual_recording_links").upsert(links, { onConflict: "recording_id" });
            if (linkError) throw new HttpError(500, linkError.message, "database_error");
          }
          synced = rows.length;
        }
      }
      return json({ ok: true, synced, recordings: matched.length });
    }

    // ---- Get an authorized recording playback link ---------------------------
    if (action === "recording_link") {
      const recordingId = validUuid(body.recording_id);
      const { data: recording } = await db
        .from("virtual_recordings")
        .select("id, class_id, visible_to_students, status")
        .eq("id", recordingId)
        .maybeSingle();
      if (!recording) throw new HttpError(404, "Recording not found.", "recording_not_found");
      const cls = await getClass(String(recording.class_id));
      const manager = await canManage(cls);
      const student = manager ? false : await isStudentMember(cls);
      const studentAllowed = student && recording.visible_to_students === true && cls.status === "ended";
      if (!manager && !studentAllowed) {
        throw new HttpError(403, "This recording is not available to you.", "forbidden");
      }
      const { data: link } = await db
        .from("virtual_recording_links")
        .select("play_url, share_url")
        .eq("recording_id", recordingId)
        .maybeSingle();
      const playUrl = cleanText(link?.play_url, 2000);
      if (!playUrl || !/^https:\/\//i.test(playUrl)) {
        throw new HttpError(404, "Zoho has not provided a playback link for this recording yet.", "recording_not_ready");
      }
      return json({ ok: true, play_url: playUrl, share_url: cleanText(link?.share_url, 2000) || null });
    }

    // ---- Instructor recording access control ---------------------------------
    if (action === "set_recording_visibility") {
      const recordingId = validUuid(body.recording_id);
      const visible = body.visible === true;
      const { data: recording } = await db
        .from("virtual_recordings")
        .select("id, class_id, visible_to_students, topic")
        .eq("id", recordingId)
        .maybeSingle();
      if (!recording) throw new HttpError(404, "Recording not found.", "recording_not_found");
      const cls = await getClass(String(recording.class_id));
      if (!(await canManage(cls))) throw new HttpError(403, "Only the assigned instructor can change recording access.", "forbidden");
      const wasVisible = recording.visible_to_students === true;
      const { error } = await db
        .from("virtual_recordings")
        .update({ visible_to_students: visible })
        .eq("id", recordingId);
      if (error) throw new HttpError(500, error.message, "database_error");
      let notified = 0;
      if (visible && !wasVisible) {
        notified = await notifyStudents(
          cls,
          "classroom-recording-available",
          `Recording available: ${cls.title}`,
          `The recording of ${cls.title} is now available in Virtual Classroom.`,
        );
      }
      return json({ ok: true, visible, notified });
    }

    return json({ ok: false, error: "Unknown classroom action.", code: "bad_action" }, 400);
  } catch (err) {
    if (err instanceof HttpError) {
      return json({ ok: false, error: err.message, code: err.code }, err.status);
    }
    console.error("zoho-classroom failed", err instanceof Error ? err.message : "unknown");
    return json({ ok: false, error: "The classroom request failed. Try again.", code: "internal" }, 500);
  }
});

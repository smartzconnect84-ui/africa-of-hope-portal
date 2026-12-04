/**
 * AFRICA OF HOPE — `knock-admin` Edge Function.
 *
 * Secure server-side entry point for the Knock notification system. Every
 * notification is written as one canonical `notifications` row; the database
 * triggers fan it out exactly once to Knock (in-app feed), the VAPID outbox
 * (device lock screen) and the email outbox. No provider secret leaves the
 * server, and the caller's role is checked here before anything is inserted.
 *
 * Actions (POST, member session JWT required):
 *   status         staff only  — provider flags, 7-day delivery stats, failures,
 *                                recent events and registered-device count.
 *   notify         self/staff  — write notification rows for validated recipients.
 *   test           any member  — send one test notification to the caller.
 *   identify_self  any member  — sync the caller's Knock profile (name/email/role).
 *   broadcast      admin only  — announcement targeted by audience/roles.
 *   setup_workflow admin only  — create/commit the Knock `in-app-notification` workflow.
 *
 * Secrets (Supabase → Edge Functions → Secrets): KNOCK_API_KEY,
 * KNOCK_SERVICE_TOKEN, ONESIGNAL_REST_API_KEY. SUPABASE_* are injected.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const KNOCK_API_KEY = Deno.env.get("KNOCK_API_KEY") ?? "";
const KNOCK_SERVICE_TOKEN = Deno.env.get("KNOCK_SERVICE_TOKEN") ?? "";
const ONESIGNAL_KEY = Deno.env.get("ONESIGNAL_REST_API_KEY") ?? "";

const STAFF_ROLE = /admin|registrar|director|teacher|instructor|admission|support|officer|assistant/i;
const BROADCAST_ROLE = /^(super admin|school admin|registrar|director of education)$/i;

/** Same-origin relative path or hash only; anything else becomes the dashboard. */
function validUrl(value: unknown): string {
  const raw = String(value ?? "/").trim();
  if (!raw.startsWith("/") && !raw.startsWith("#")) return "/";
  return raw.slice(0, 300);
}

function humanize(event: string): string {
  const words = event.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return words.slice(0, 120) || "Notification";
}

function isStaff(role: string): boolean {
  return STAFF_ROLE.test(role);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) return json({ error: "Server misconfigured" }, 500);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  // ---- Authenticate the caller with their own session ----
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!bearer) return json({ ok: false, error: "Sign in required" }, 401);
  const asUser = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${bearer}` } },
    auth: { persistSession: false },
  });
  const { data: userData } = await asUser.auth.getUser(bearer);
  const caller = userData?.user;
  if (!caller) return json({ ok: false, error: "Invalid session" }, 401);

  const { data: profile } = await admin
    .from("profiles")
    .select("id, role, full_name, name, email, avatar_url, title")
    .eq("id", caller.id)
    .maybeSingle();
  const callerRole = String(profile?.role ?? "");

  const body = await req.json().catch(() => ({})) as Record<string, any>;
  const action = String(body.action ?? "");

  // ---- Status ----
  if (action === "status") {
    if (!isStaff(callerRole)) return json({ ok: false, error: "Not allowed" }, 403);
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const { data: outbox } = await admin
      .from("notification_outbox")
      .select("status, created_at, last_error, recipient_id")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000);
    const rows = outbox ?? [];
    const count = (s: string) => rows.filter((r: any) => r.status === s).length;
    const failures = rows
      .filter((r: any) => r.status === "failed")
      .slice(0, 10)
      .map((r: any) => ({
        event: "notification",
        recipient: String(r.recipient_id ?? ""),
        provider: "vapid",
        error: r.last_error ?? null,
        created_at: r.created_at,
      }));
    const { count: devices } = await admin
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("enabled", true);
    return json({
      ok: true,
      provider: "knock",
      knockConfigured: Boolean(KNOCK_API_KEY),
      onesignalConfigured: Boolean(ONESIGNAL_KEY),
      devices: devices ?? 0,
      stats: { sent: count("sent"), failed: count("failed"), skipped: count("skipped"), duplicate: 0 },
      failures,
      recent: rows.slice(0, 10).map((r: any) => ({
        event: "notification",
        provider: "vapid",
        status: r.status,
        created_at: r.created_at,
      })),
    });
  }

  // ---- Identify the caller in Knock (server-side mirror of the client identify) ----
  if (action === "identify_self") {
    if (!KNOCK_API_KEY) return json({ ok: false, error: "Knock not configured" }, 503);
    const res = await fetch(`https://api.knock.app/v1/users/${encodeURIComponent(caller.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${KNOCK_API_KEY}` },
      body: JSON.stringify({
        name: profile?.full_name ?? profile?.name ?? "",
        email: profile?.email ?? caller.email ?? "",
        avatar: profile?.avatar_url ?? "",
        role: callerRole,
        title: profile?.title ?? "",
      }),
    });
    return json({ ok: res.ok, status: res.status });
  }

  // ---- Test notification to the caller ----
  if (action === "test") {
    const { error } = await admin.from("notifications").insert({
      recipient_id: caller.id,
      user_id: caller.id,
      kind: "system-announcement",
      title: "Test notification",
      body: "This is a test from the AFRICA OF HOPE notification centre.",
      url: "/?push_view=notifications",
    });
    if (error) return json({ ok: false, error: error.message }, 500);
    return json({ ok: true, sent: 1, provider: "knock" });
  }

  // ---- Send an event to validated recipients ----
  if (action === "notify") {
    const event = String(body.event ?? "").trim().slice(0, 80);
    const data = (body.data ?? {}) as Record<string, unknown>;
    const rawRecipients: unknown[] = Array.isArray(body.recipients) ? body.recipients : [];
    const recipients = [...new Set(rawRecipients.map((r) => String(r ?? "").trim()).filter(Boolean))].slice(0, 500);
    if (!event || recipients.length === 0) return json({ ok: false, error: "event and recipients required" }, 400);

    const others = recipients.filter((id) => id !== caller.id);
    if (others.length > 0 && !isStaff(callerRole)) {
      return json({ ok: false, error: "You may only notify your own account." }, 403);
    }

    const title = String(data.title ?? humanize(event)).slice(0, 160);
    const message = String(data.message ?? data.body ?? "").slice(0, 600);
    const url = validUrl(body.url ?? data.url ?? "/");

    // De-duplicate an accidental retry: skip recipients already given this
    // exact title in the last five minutes.
    const fiveMinAgo = new Date(Date.now() - 5 * 60000).toISOString();
    const already = new Set<string>();
    // Chunk the lookup: a 500-uuid `.in()` filter overflows the URL.
    for (let i = 0; i < recipients.length; i += 100) {
      const { data: recent } = await admin
        .from("notifications")
        .select("recipient_id")
        .in("recipient_id", recipients.slice(i, i + 100))
        .eq("title", title)
        .gte("created_at", fiveMinAgo);
      for (const r of recent ?? []) already.add((r as { recipient_id: string }).recipient_id);
    }
    const targets = recipients.filter((id) => !already.has(id));
    if (targets.length === 0) return json({ ok: true, sent: 0, duplicate: true, provider: "knock" });

    let sent = 0;
    for (let i = 0; i < targets.length; i += 100) {
      const chunk = targets.slice(i, i + 100).map((id) => ({
        recipient_id: id,
        user_id: id,
        kind: event,
        title,
        body: message,
        url,
      }));
      const { error } = await admin.from("notifications").insert(chunk);
      if (error) return json({ ok: false, error: error.message, sent }, 500);
      sent += chunk.length;
    }
    return json({ ok: true, sent, provider: "knock" });
  }

  // ---- Administrator broadcast ----
  if (action === "broadcast") {
    if (!BROADCAST_ROLE.test(callerRole.trim())) {
      return json({ ok: false, error: "Institution-wide sends require an administrator or registrar." }, 403);
    }
    const title = String(body.title ?? "").trim().slice(0, 120);
    const message = String(body.body ?? body.message ?? "").trim().slice(0, 500);
    if (!title || !message) return json({ ok: false, error: "A title and message are required" }, 400);

    const audience = String(body.audience ?? "all").toLowerCase();
    const roles: string[] = Array.isArray(body.roles) ? body.roles.map((r: unknown) => String(r)) : [];
    const { data: people } = await admin.from("profiles").select("id, role").limit(2000);
    const matches = (role: string) => {
      if (roles.length > 0) return roles.includes(role);
      const r = role.toLowerCase();
      if (audience === "students") return r.includes("student");
      if (audience === "teachers") return /teacher|instructor|lecturer/.test(r);
      if (audience === "admins") return /admin|registrar|director/.test(r);
      if (audience === "staff") return !/student|teacher|instructor|lecturer|admin|registrar|director/.test(r);
      return true;
    };
    const recipients = (people ?? []).filter((p: any) => matches(String(p.role ?? ""))).map((p: any) => p.id).slice(0, 500);
    if (recipients.length === 0) return json({ ok: true, sent: 0, provider: "knock" });
    const url = validUrl(body.url ?? "/?push_view=notifications");
    let sent = 0;
    for (let i = 0; i < recipients.length; i += 100) {
      const chunk = recipients.slice(i, i + 100).map((id: string) => ({
        recipient_id: id,
        user_id: id,
        kind: "announcement",
        title,
        body: message,
        url,
      }));
      const { error } = await admin.from("notifications").insert(chunk);
      if (error) return json({ ok: false, error: error.message, sent }, 500);
      sent += chunk.length;
    }
    return json({ ok: true, sent, provider: "knock" });
  }

  // ---- Create/commit the Knock in-app workflow ----
  if (action === "setup_workflow") {
    if (!BROADCAST_ROLE.test(callerRole.trim())) return json({ ok: false, error: "Not allowed" }, 403);
    if (!KNOCK_SERVICE_TOKEN) return json({ ok: false, error: "KNOCK_SERVICE_TOKEN not set" }, 503);
    const environment = String(body.environment ?? "development");
    const channels = await fetch("https://control.knock.app/v1/channels", {
      headers: { Authorization: `Bearer ${KNOCK_SERVICE_TOKEN}` },
    });
    const channelJson = await channels.json().catch(() => ({}));
    const list: any[] = channelJson?.channels ?? channelJson?.data ?? [];
    const feedChannel = list.find((c: any) => String(c?.type ?? c?.channel_type ?? "").includes("in_app_feed")) ?? list[0];
    const channelKey = feedChannel?.key ?? feedChannel?.channel_key;
    if (!channelKey) return json({ ok: false, error: "No Knock in-app feed channel found" }, 502);
    const put = await fetch(
      `https://control.knock.app/v1/workflows/in-app-notification?environment=${encodeURIComponent(environment)}&commit=true&force=true`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${KNOCK_SERVICE_TOKEN}` },
        body: JSON.stringify({
          workflow: {
            name: "In-app notification",
            steps: [{
              ref: "channel_1",
              type: "channel",
              channel_key: channelKey,
              template: { type: "markdown", markdown_body: "**{{ title }}**\n\n{{ body }}", action_url: "{{ url }}" },
            }],
          },
        }),
      },
    );
    const text = await put.text();
    return json({ ok: put.ok, channel: channelKey, environment, status: put.status, body: text.slice(0, 500) });
  }

  if (action === "set_provider") {
    return json({
      ok: false,
      error: "Provider switching is managed in the Knock dashboard. Knock stays primary; OneSignal is the standby provider.",
    }, 400);
  }

  return json({ ok: false, error: "unknown action" }, 400);
});

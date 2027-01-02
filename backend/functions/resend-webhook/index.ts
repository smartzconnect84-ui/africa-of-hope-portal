/**
 * AFRICA OF HOPE — Resend delivery webhook.
 *
 * Endpoint: POST /functions/v1/resend-webhook
 * Deployed with verify_jwt = false (see supabase/config.toml) because Resend
 * signs the request with Svix headers instead of sending a Supabase JWT.
 *
 * Security:
 *   svix-id, svix-timestamp, svix-signature are checked against the raw request
 *   body with RESEND_WEBHOOK_SECRET. Signatures older than five minutes are
 *   rejected. Unsigned or invalid requests never touch the outbox.
 *
 * State rules (only rows already accepted by Resend, status = 'sent'):
 *   email.delivered           -> sent becomes delivered, delivered_at is set.
 *   email.failed/bounced/
 *   email.suppressed          -> sent becomes failed with the provider reason.
 *   email.delivery_delayed    -> ignored; row stays sent. It must not become
 *                                retrying, because send-email resends retrying
 *                                rows and would duplicate the message.
 *   Other events              -> ignored.
 * Duplicate and out-of-order events never change a delivered or failed row to
 * another status. Unmatched message IDs return 404 so Resend can retry a race
 * with the send-email acknowledgement.
 *
 * Secret (Supabase → Project Settings → Edge Functions → Secrets):
 *   RESEND_WEBHOOK_SECRET  the whsec_... signing secret for this endpoint.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WEBHOOK_SECRET = (Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "").trim();
const MAX_SKEW_SECONDS = 300;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function safeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < length; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function decodeSecret(secret: string): Uint8Array {
  const raw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function verifySignature(
  secret: string,
  id: string,
  timestamp: string,
  signatureHeader: string,
  rawBody: string,
): Promise<boolean> {
  const timestampNumber = Number(timestamp);
  if (!Number.isFinite(timestampNumber)) return false;
  if (Math.abs(Date.now() / 1000 - timestampNumber) > MAX_SKEW_SECONDS) return false;

  let keyBytes: Uint8Array;
  try {
    keyBytes = decodeSecret(secret);
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`),
  );
  const expected = bytesToBase64(new Uint8Array(digest));
  const candidates = signatureHeader
    .split(/\s+/)
    .map((part) => {
      const comma = part.indexOf(",");
      if (comma <= 0) return "";
      return part.slice(0, comma) === "v1" ? part.slice(comma + 1) : "";
    })
    .filter(Boolean);
  // Walk every candidate so the comparison time does not reveal which matched.
  let matched = false;
  for (const candidate of candidates) {
    if (safeEqual(candidate, expected)) matched = true;
  }
  return matched;
}

function cleanText(value: unknown, max = 500): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function eventTime(value: unknown): string {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

function failureMessage(eventType: string, data: Record<string, unknown>): string {
  if (eventType === "email.failed") {
    const failed = (data.failed ?? {}) as Record<string, unknown>;
    const reason = cleanText(failed.reason);
    return cleanText(reason ? `Resend failure: ${reason}` : "Resend reported email failure");
  }
  if (eventType === "email.bounced") {
    const bounce = (data.bounce ?? {}) as Record<string, unknown>;
    const detail =
      cleanText(bounce.message) ||
      [bounce.type, bounce.subType].map((v) => cleanText(v)).filter(Boolean).join(" / ");
    return cleanText(detail ? `Resend bounce: ${detail}` : "Resend reported email bounce");
  }
  const suppressed = (data.suppressed ?? {}) as Record<string, unknown>;
  const detail = cleanText(suppressed.message) || cleanText(suppressed.type) || cleanText(suppressed.reason);
  return cleanText(detail ? `Resend suppressed: ${detail}` : "Resend suppressed this email");
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    return json({
      ok: true,
      service: "resend-webhook",
      method: "POST",
      configured: Boolean(WEBHOOK_SECRET),
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  if (!WEBHOOK_SECRET || !SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: "not_configured" }, 503);
  }

  const raw = await req.text();
  const svixId = (req.headers.get("svix-id") ?? "").trim();
  const svixTimestamp = (req.headers.get("svix-timestamp") ?? "").trim();
  const svixSignature = (req.headers.get("svix-signature") ?? "").trim();
  if (!svixId || !svixTimestamp || !svixSignature) {
    return json({ error: "invalid_signature" }, 401);
  }

  const verified = await verifySignature(WEBHOOK_SECRET, svixId, svixTimestamp, svixSignature, raw);
  if (!verified) return json({ error: "invalid_signature" }, 401);

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not_object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const eventType = typeof body.type === "string" ? body.type.trim().toLowerCase() : "";
  if (!eventType) return json({ error: "missing_event_type" }, 400);
  if (!eventType.startsWith("email.")) {
    return json({ ok: true, status: "ignored", event: eventType, reason: "not_an_email_event" });
  }

  const data =
    body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : {};
  const providerMessageId = cleanText(data.email_id, 200);
  if (!providerMessageId) return json({ error: "missing_email_id" }, 400);

  const tracked =
    eventType === "email.delivered" ||
    eventType === "email.failed" ||
    eventType === "email.bounced" ||
    eventType === "email.suppressed";
  if (!tracked) {
    return json({ ok: true, status: "ignored", event: eventType, reason: "status_not_tracked" });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const isDelivered = eventType === "email.delivered";
  const deliveredAt = eventTime(body.created_at);
  const patch = isDelivered
    ? { status: "delivered", delivered_at: deliveredAt, last_error: null }
    : { status: "failed", delivered_at: null, last_error: failureMessage(eventType, data) };

  try {
    // Only a row that Resend already accepted can move to delivered or failed.
    // This keeps queued, sending, retrying, skipped, failed and delivered rows
    // from being overwritten by duplicate or out-of-order events.
    const { data: updated, error: updateError } = await admin
      .from("email_outbox")
      .update(patch)
      .eq("provider_message_id", providerMessageId)
      .eq("status", "sent")
      .select("id,status");
    if (updateError) throw updateError;
    if (Array.isArray(updated) && updated.length > 0) {
      return json({
        ok: true,
        status: isDelivered ? "delivered" : "failed",
        event: eventType,
        updated: updated.length,
      });
    }

    const { data: row, error: lookupError } = await admin
      .from("email_outbox")
      .select("id,status")
      .eq("provider_message_id", providerMessageId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!row) {
      // Resend can deliver a webhook before send-email saves the provider id.
      // A 404 makes Resend retry; a confirmed row is found on the next attempt.
      return json({ error: "outbox_row_not_found", event: eventType }, 404);
    }
    if (isDelivered && row.status === "delivered") {
      return json({ ok: true, duplicate: true, status: "delivered", event: eventType });
    }
    if (!isDelivered && row.status === "failed") {
      return json({ ok: true, duplicate: true, status: "failed", event: eventType });
    }
    return json({
      ok: true,
      status: "ignored",
      event: eventType,
      current_status: row.status,
    });
  } catch (error) {
    console.error("resend-webhook failed", error instanceof Error ? error.name : "error");
    return json({ error: "processing_failed" }, 500);
  }
});

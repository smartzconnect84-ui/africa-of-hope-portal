/**
 * AFRICA OF HOPE — WinAggregator payment-result webhook (MTN MoMo + Orange Money).
 *
 * Endpoint: POST /functions/v1/winaggregator-webhook
 * Provider docs: https://www.winaggregator-mtn.com/ → "Webhooks — Payment Result Callbacks"
 * Deployed with verify_jwt = false (see supabase/config.toml) because WinAggregator
 * signs the body instead of sending a Supabase JWT.
 *
 * Security (per the provider documentation):
 *   X-Winlib-Signature  HMAC-SHA256 hex digest of `"{timestamp}.{raw body}"` keyed
 *                       with the merchant secret_string.
 *   X-Winlib-Timestamp  ISO-8601 send time, part of the signed message; deliveries
 *                       older than five minutes are rejected (replay protection).
 *   X-Winlib-Delivery   Unique per event, reused across retries → idempotency key.
 *   X-Winlib-Event      Event name, e.g. payment.successful.
 *   X-Winlib-Attempt    Attempt number 1–4.
 * The signature is checked against the RAW request bytes (re-serialising JSON
 * changes whitespace and breaks it) with a constant-time comparison.
 *
 * Which rail sent the callback is decided by which configured merchant secret
 * produces the matching signature — never by an unverified field in the body.
 *
 * Processing:
 *   1. Verify signature + timestamp freshness.
 *   2. Decode the documented payload (event, reference_id, externalID,
 *      transaction_status, gross_amount, provider_fee_deducted,
 *      net_merchant_credited, currency, msisdn).
 *   3. Cross-check the outcome against the documented status endpoint. The
 *      callback body alone is never treated as proof of payment, and an Orange
 *      callback has no documented status endpoint, so Orange stays unverified
 *      for finance rather than being auto-trusted.
 *   4. Deduplicate on delivery id and reference, then log the event in
 *      payment_webhook_events (audit trail, including rejected signatures).
 *   5. Record the provider status on the matching student payment_submissions
 *      row and mark it provider-verified only when the provider status agrees.
 *      It is NOT confirmed and nothing is posted to fee_transactions: finance
 *      still runs review_payment, which also supplies the USD amount for LRD.
 *   6. Insert finance `notifications` rows, which the existing database triggers
 *      fan out to Knock (in-app), VAPID push and the email outbox.
 *
 * Secrets (Supabase → Project Settings → Edge Functions → Secrets):
 *   WINAGGREGATOR_SECRET_STRING         merchant secret_string (MTN, required)
 *   WINAGGREGATOR_COMPANY_NAME          registered company_name (MTN, required)
 *   WINAGGREGATOR_API_BASE              optional, default https://winaggregator-mtn.com
 *   WINAGGREGATOR_ORANGE_SECRET_STRING  optional, enables Orange callbacks
 *   WINAGGREGATOR_ORANGE_COMPANY_NAME   optional, defaults to the MTN company name
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
 *
 * Answers 2xx as soon as the event is stored (the provider retries up to four
 * times on anything else and times out after 10 seconds).
 */

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "") ?? "";
const SECRET = (Deno.env.get("WINAGGREGATOR_SECRET_STRING") ?? "").trim();
const COMPANY = (Deno.env.get("WINAGGREGATOR_COMPANY_NAME") ?? "").trim();
const ORANGE_SECRET = (Deno.env.get("WINAGGREGATOR_ORANGE_SECRET_STRING") ?? "").trim();
const ORANGE_COMPANY = (Deno.env.get("WINAGGREGATOR_ORANGE_COMPANY_NAME") ?? "").trim() || COMPANY;
const API_BASE = (Deno.env.get("WINAGGREGATOR_API_BASE") ?? "https://winaggregator-mtn.com").replace(/\/+$/, "");

type Provider = "mtn_momo" | "orange_money";

const PROVIDER_LABEL: Record<Provider, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
};

const MAX_SKEW_SECONDS = 300;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/* ------------------------------------------------------------------ crypto */

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time comparison of two hex digests. */
function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------------------------------------------------------------- postgrest */

type RestResult<T = unknown> = { ok: boolean; status: number; data: T | null; text: string };

async function rest<T = unknown>(path: string, init: RequestInit = {}): Promise<RestResult<T>> {
  if (!SUPABASE_URL || !SERVICE_KEY) return { ok: false, status: 0, data: null, text: "missing_supabase_env" };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { ok: res.ok, status: res.status, data: data as T, text };
}

const quoteList = (values: string[]) =>
  encodeURIComponent(`(${values.map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",")})`);

/* --------------------------------------------------------------- provider  */

interface ProviderVerdict {
  ok: boolean;
  status: string | null;
  grossAmount: number | null;
  currency: string | null;
  error: string | null;
}

/**
 * GET /api/v1/collection/status/{reference_id} — the documented verification
 * call. Only MTN publishes it; Orange callbacks are recorded as unverified.
 */
async function verifyWithProvider(referenceId: string, provider: Provider): Promise<ProviderVerdict> {
  if (provider !== "mtn_momo") {
    return {
      ok: false,
      status: null,
      grossAmount: null,
      currency: null,
      error: "orange_status_api_unavailable",
    };
  }
  const url = new URL(`${API_BASE}/api/v1/collection/status/${encodeURIComponent(referenceId)}`);
  url.searchParams.set("company_name", COMPANY);
  url.searchParams.set("secret_string", SECRET);
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body) {
      return { ok: false, status: null, grossAmount: null, currency: null, error: `status_api_${res.status}` };
    }
    const status = String(body.transaction_status ?? "").toUpperCase() || null;
    const gross = body.gross_amount == null ? null : Number(body.gross_amount);
    return {
      ok: true,
      status,
      grossAmount: Number.isFinite(gross as number) ? (gross as number) : null,
      currency: body.currency == null ? null : String(body.currency),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      grossAmount: null,
      currency: null,
      error: `status_api_unreachable: ${error instanceof Error ? error.name : "error"}`,
    };
  }
}

/* ------------------------------------------------------------------- audit */

interface EventRow {
  provider: string;
  delivery_id: string | null;
  event_type: string | null;
  reference_id: string | null;
  external_id: string | null;
  transaction_status: string | null;
  success: boolean | null;
  gross_amount: number | null;
  provider_fee: number | null;
  net_amount: number | null;
  currency: string | null;
  msisdn: string | null;
  payload: unknown;
  signature_verified: boolean;
  processed_status: string;
  provider_status: string | null;
  submission_id: string | null;
  donation_id?: string | null;
  error: string | null;
  processed_at: string | null;
}

async function insertEvent(row: EventRow): Promise<string | null> {
  const res = await rest<Array<{ id: string }>>("payment_webhook_events?select=id", {
    method: "POST",
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    // The unique (provider, delivery_id) index turns a parallel retry into a
    // 409; the other invocation owns that row.
    return null;
  }
  return Array.isArray(res.data) ? res.data[0]?.id ?? null : null;
}

async function updateEvent(id: string, patch: Record<string, unknown>): Promise<void> {
  await rest(`payment_webhook_events?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

/* ------------------------------------------------------------- finance fan */

/**
 * Insert one `notifications` row per finance recipient. The existing
 * notifications triggers dispatch it to Knock, push and email.
 */
async function notifyFinance(params: {
  title: string;
  body: string;
  entityId: string | null;
}): Promise<void> {
  try {
    const perms = await rest<Array<{ role: string }>>(
      "role_permissions?select=role&permission=eq.payments.confirm",
    );
    const roles = Array.from(
      new Set([...(Array.isArray(perms.data) ? perms.data.map((r) => r.role) : []), "Super Admin"]),
    ).filter(Boolean);
    if (roles.length === 0) return;

    const staff = await rest<Array<{ id: string }>>(
      `profiles?select=id&status=eq.Active&role=in.${quoteList(roles)}`,
    );
    const recipients = Array.isArray(staff.data) ? staff.data.map((r) => r.id).filter(Boolean) : [];
    if (recipients.length === 0) return;

    await rest("notifications", {
      method: "POST",
      body: JSON.stringify(
        recipients.map((recipientId) => ({
          recipient_id: recipientId,
          kind: "finance-payment-received",
          title: params.title,
          body: params.body,
          url: "#payment-review",
          entity_type: "payment_webhook_event",
          entity_id: params.entityId,
        })),
      ),
    });
  } catch {
    /* A notification failure must not lose a verified payment event. */
  }
}

/* ------------------------------------------------------------------ handler */

const numOrNull = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
};

Deno.serve(async (req) => {
  // Read-only health probe so the endpoint's public reachability is testable.
  if (req.method === "GET") {
    return json({
      ok: true,
      service: "winaggregator-webhook",
      method: "POST",
      configured: Boolean(SECRET && COMPANY),
      providers: { mtn_momo: Boolean(SECRET && COMPANY), orange_money: Boolean(ORANGE_SECRET) },
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const raw = await req.text();
  const signature = (req.headers.get("x-winlib-signature") ?? "").trim().toLowerCase();
  const timestamp = (req.headers.get("x-winlib-timestamp") ?? "").trim();
  const deliveryId = (req.headers.get("x-winlib-delivery") ?? "").trim();
  const eventHeader = (req.headers.get("x-winlib-event") ?? "").trim();

  const baseRow: EventRow = {
    provider: "mtn_momo",
    delivery_id: deliveryId || null,
    event_type: eventHeader || null,
    reference_id: null,
    external_id: null,
    transaction_status: null,
    success: null,
    gross_amount: null,
    provider_fee: null,
    net_amount: null,
    currency: null,
    msisdn: null,
    payload: null,
    signature_verified: false,
    processed_status: "received",
    provider_status: null,
    submission_id: null,
    donation_id: null,
    error: null,
    processed_at: new Date().toISOString(),
  };

  const candidates: Array<{ provider: Provider; secret: string }> = [];
  if (SECRET) candidates.push({ provider: "mtn_momo", secret: SECRET });
  if (ORANGE_SECRET) candidates.push({ provider: "orange_money", secret: ORANGE_SECRET });

  // Refuse to process anything until the merchant credentials exist. An
  // unconfigured endpoint must never accept an unsigned event.
  if (candidates.length === 0 || !SUPABASE_URL || !SERVICE_KEY) {
    await insertEvent({
      ...baseRow,
      processed_status: "not_configured",
      error: "missing WINAGGREGATOR_SECRET_STRING / WINAGGREGATOR_COMPANY_NAME",
    });
    return json({ error: "not_configured" }, 503);
  }

  if (!signature || !timestamp) {
    await insertEvent({
      ...baseRow,
      processed_status: "invalid_signature",
      error: "missing_signature_headers",
    });
    return json({ error: "invalid_signature" }, 401);
  }

  // The rail is identified by which merchant secret produced the signature.
  const message = `${timestamp}.${raw}`;
  let matchedProvider: Provider | null = null;
  for (const candidate of candidates) {
    const expected = await hmacHex(candidate.secret, message);
    if (safeEqualHex(expected, signature)) matchedProvider = candidate.provider;
  }
  if (!matchedProvider) {
    await insertEvent({
      ...baseRow,
      processed_status: "invalid_signature",
      error: "signature_mismatch",
    });
    return json({ error: "invalid_signature" }, 401);
  }
  const provider = matchedProvider;

  const sentAt = Date.parse(timestamp);
  if (!Number.isFinite(sentAt)) {
    await insertEvent({
      ...baseRow,
      provider,
      processed_status: "invalid_signature",
      error: "invalid_timestamp",
    });
    return json({ error: "invalid_signature" }, 401);
  }
  if (Math.abs(Date.now() - sentAt) > MAX_SKEW_SECONDS * 1000) {
    await insertEvent({
      ...baseRow,
      provider,
      processed_status: "invalid_signature",
      error: "stale_timestamp",
    });
    return json({ error: "stale_timestamp" }, 401);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not_object");
    body = parsed as Record<string, unknown>;
  } catch {
    await insertEvent({
      ...baseRow,
      provider,
      signature_verified: true,
      processed_status: "error",
      error: "invalid_json",
    });
    return json({ error: "invalid_json" }, 400);
  }

  const eventType = String(body.event ?? eventHeader ?? "").trim() || null;
  const referenceId = String(body.reference_id ?? "").trim();
  const externalId = body.externalID == null ? null : String(body.externalID).trim() || null;
  const transactionStatus = String(body.transaction_status ?? "").toUpperCase() || null;
  const webhookSuccess = body.success === true || transactionStatus === "SUCCESSFUL";

  const row: EventRow = {
    ...baseRow,
    provider,
    event_type: eventType,
    reference_id: referenceId || null,
    external_id: externalId,
    transaction_status: transactionStatus,
    success: body.success === true,
    gross_amount: numOrNull(body.gross_amount),
    provider_fee: numOrNull(body.provider_fee_deducted),
    net_amount: numOrNull(body.net_merchant_credited),
    currency: body.currency == null ? null : String(body.currency).toUpperCase(),
    msisdn: body.msisdn == null ? null : String(body.msisdn),
    payload: body,
    signature_verified: true,
  };

  // Only collection outcomes are actionable here; anything else is logged and
  // acknowledged so the provider stops retrying it.
  if (!eventType || !eventType.startsWith("payment.")) {
    const id = await insertEvent({ ...row, processed_status: "ignored", error: "unsupported_event" });
    return json({ ok: true, status: "ignored", eventId: id });
  }
  if (!referenceId) {
    await insertEvent({ ...row, processed_status: "error", error: "missing_reference_id" });
    return json({ error: "missing_reference_id" }, 400);
  }

  try {
    // Idempotency: the provider reuses the delivery id across retries.
    let existingId: string | null = null;
    if (deliveryId) {
      const existing = await rest<Array<{ id: string; processed_status: string }>>(
        `payment_webhook_events?select=id,processed_status&provider=eq.${provider}&delivery_id=eq.${encodeURIComponent(
          deliveryId,
        )}&limit=1`,
      );
      const found = Array.isArray(existing.data) ? existing.data[0] : null;
      if (found) {
        if (!["verification_failed", "error", "not_configured"].includes(found.processed_status)) {
          return json({ ok: true, duplicate: true, status: found.processed_status });
        }
        // A later attempt may succeed where the earlier one could not verify.
        existingId = found.id;
      }
    }

    // Never settle a reference twice, even under a different delivery id.
    if (webhookSuccess) {
      const prior = await rest<Array<{ id: string }>>(
        `payment_webhook_events?select=id&provider=eq.${provider}&reference_id=eq.${encodeURIComponent(
          referenceId,
        )}&transaction_status=eq.SUCCESSFUL&processed_status=in.(verified,unmatched,amount_mismatch,status_mismatch)&limit=1`,
      );
      if (Array.isArray(prior.data) && prior.data.length > 0) {
        const id =
          existingId ??
          (await insertEvent({ ...row, processed_status: "duplicate_reference", error: "reference_already_processed" }));
        if (existingId) {
          await updateEvent(existingId, {
            processed_status: "duplicate_reference",
            error: "reference_already_processed",
          });
        }
        return json({ ok: true, duplicate: true, status: "duplicate_reference", eventId: id });
      }
    }

    // Cross-check with the provider's own status endpoint.
    const verdict = await verifyWithProvider(referenceId, provider);

    let processedStatus: string;
    let error: string | null = null;
    if (!verdict.ok) {
      processedStatus = "verification_failed";
      error = verdict.error ?? "verification_failed";
    } else if (verdict.status !== "SUCCESSFUL") {
      processedStatus = webhookSuccess ? "status_mismatch" : "ignored";
      error = webhookSuccess
        ? `provider_reports_${verdict.status ?? "unknown"}`
        : `payment_${(verdict.status ?? "unknown").toLowerCase()}`;
    } else if (
      row.gross_amount != null &&
      verdict.grossAmount != null &&
      Math.abs(row.gross_amount - verdict.grossAmount) > 0.01
    ) {
      processedStatus = "amount_mismatch";
      error = `callback_amount_${row.gross_amount}_provider_amount_${verdict.grossAmount}`;
    } else {
      processedStatus = "verified";
    }

    // Attach the student's submission when its merchant reference or
    // transaction reference matches. The submission keeps its review state;
    // finance alone confirms it.
    let submissionId: string | null = null;
    let donationId: string | null = null;
    if (processedStatus === "verified" || processedStatus === "amount_mismatch") {
      const references = [referenceId, externalId]
        .filter((value): value is string => Boolean(value))
        .map((value) => value.toUpperCase());
      if (references.length > 0) {
        const filter = `or=(transaction_reference.in.${quoteList(references)},external_reference.in.${quoteList(references)})`;
        const subs = await rest<Array<{ id: string; provider: string }>>(
          `payment_submissions?select=id,provider&${filter}&limit=1`,
        );
        const submission = Array.isArray(subs.data) ? subs.data[0] : null;
        if (submission) {
          submissionId = submission.id;
          const patch: Record<string, unknown> = {
            provider_status: transactionStatus ?? "SUCCESSFUL",
            provider_status_checked_at: new Date().toISOString(),
          };
          if (processedStatus === "verified") {
            patch.provider_verified = true;
            patch.provider_verified_at = new Date().toISOString();
            patch.provider_reference_id = referenceId;
            patch.provider_error = null;
          } else {
            patch.provider_error = error;
          }
          await rest(`payment_submissions?id=eq.${submission.id}`, {
            method: "PATCH",
            body: JSON.stringify(patch),
          });
        } else {
          // Not a student fee: it may be a donation, gift or sponsorship, which
          // lives in public.donations and is confirmed by finance separately.
          const donationRefs = [externalId, referenceId]
            .filter((value): value is string => Boolean(value))
            .map((value) => value.toUpperCase());
          const donationFilter = `or=(external_reference.in.${quoteList(
            donationRefs,
          )},provider_reference_id.in.${quoteList(donationRefs)})`;
          const gifts = donationRefs.length > 0
            ? await rest<Array<{ id: string }>>(`donations?select=id&${donationFilter}&limit=1`)
            : { data: null };
          const donation = Array.isArray(gifts.data) ? gifts.data[0] : null;
          if (donation) {
            donationId = donation.id;
            const patch: Record<string, unknown> = {
              provider_status: transactionStatus ?? "SUCCESSFUL",
              provider_status_checked_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            if (processedStatus === "verified") {
              patch.provider_verified = true;
              patch.provider_verified_at = new Date().toISOString();
              patch.provider_reference_id = referenceId;
              patch.provider_error = null;
            } else {
              patch.provider_error = error;
            }
            await rest(`donations?id=eq.${donation.id}`, {
              method: "PATCH",
              body: JSON.stringify(patch),
            });
          } else if (processedStatus === "verified") {
            processedStatus = "unmatched";
            error = "no_submission_or_donation_with_this_reference";
          }
        }
      }
    }

    const finalRow: EventRow = {
      ...row,
      processed_status: processedStatus,
      provider_status: verdict.status,
      submission_id: submissionId,
      donation_id: donationId,
      error,
      processed_at: new Date().toISOString(),
    };

    let eventId = existingId;
    if (eventId) {
      await updateEvent(eventId, {
        processed_status: processedStatus,
        provider_status: verdict.status,
        submission_id: submissionId,
        donation_id: donationId,
        error,
        processed_at: finalRow.processed_at,
      });
    } else {
      eventId = await insertEvent(finalRow);
    }

    if (["verified", "unmatched", "amount_mismatch", "status_mismatch", "verification_failed"].includes(processedStatus)) {
      const label = PROVIDER_LABEL[provider];
      const amount = row.gross_amount != null ? `${row.currency ?? ""} ${row.gross_amount.toFixed(2)}` : "an amount";
      const title =
        processedStatus === "verified"
          ? `${label} payment verified`
          : processedStatus === "unmatched"
            ? `${label} payment not matched to a submission`
            : `${label} payment needs review`;
      const summary =
        processedStatus === "verified"
          ? `WinAggregator confirmed ${amount} for reference ${referenceId}${
            submissionId
              ? " and matched a student payment submission awaiting review."
              : donationId
                ? " and matched a donation awaiting review."
                : "."
          }`
          : processedStatus === "unmatched"
            ? `WinAggregator confirmed ${amount} for reference ${referenceId}, but no student payment or donation uses that reference.`
            : `WinAggregator callback for reference ${referenceId} could not be fully verified (${error ?? processedStatus}). Check the payment before confirming.`;
      await notifyFinance({ title, body: summary, entityId: eventId });
    }

    return json({ ok: true, status: processedStatus, eventId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unhandled_error";
    await insertEvent({ ...row, processed_status: "error", error: message.slice(0, 300) });
    return json({ error: "processing_failed" }, 500);
  }
});

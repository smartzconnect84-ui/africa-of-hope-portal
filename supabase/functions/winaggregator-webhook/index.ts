/**
 * AFRICA OF HOPE — WINLIB payment-result webhook (MTN MoMo + Orange Money).
 *
 * Endpoint: POST /functions/v1/winaggregator-webhook
 * Provider docs: https://winaggregator.com/developers and the dashboard API
 * reference (read 2027-01-02).
 * Deployed with verify_jwt = false (see supabase/config.toml) because WINLIB
 * signs each request instead of sending a Supabase JWT.
 *
 * Security:
 *   X-Winlib-Timestamp  Unix time in seconds; deliveries older or newer than
 *                       five minutes are rejected.
 *   X-Winlib-Signature  Hex HMAC-SHA256 of `"{timestamp}.{raw body}"` keyed
 *                       with WINLIB_WEBHOOK_SECRET.
 *   X-Winlib-Delivery   Unique per event, reused across retries -> idempotency.
 * The signature is checked against the raw request bytes with a constant-time
 * comparison.
 *
 * Events:
 *   collection.succeeded / collection.failed are cross-checked with
 *   GET /api/v1/{mtn|orange|stripe}/payments/{id} using WINLIB_API_KEY, then
 *   recorded on the matching student payment_submissions or donations row.
 *   payout.* and refund.* are logged and acknowledged without touching any
 *   payment record: this portal only collects money, and payouts/refunds stay
 *   in the WINLIB dashboard.
 *
 * A collection event never confirms a submission or posts to fee_transactions:
 * finance still runs review_payment / review_donation.
 *
 * Secrets (Supabase → Project Settings → Edge Functions → Secrets):
 *   WINLIB_WEBHOOK_SECRET   signing secret from the WINLIB webhook page
 *   WINLIB_API_KEY          wk_test_ or wk_live_ key for status verification
 *   WINAGGREGATOR_API_BASE  optional, default https://winaggregator.com
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
 *
 * Answers 2xx as soon as the event is stored (WINLIB retries unsuccessful
 * deliveries up to eight times).
 */

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WEBHOOK_SECRET = (Deno.env.get("WINLIB_WEBHOOK_SECRET") ?? "").trim();
const WINLIB_API_KEY = (Deno.env.get("WINLIB_API_KEY") ?? "").trim();
const API_BASE = (Deno.env.get("WINAGGREGATOR_API_BASE") ?? "https://winaggregator.com").replace(/\/+$/, "");

type Provider = "mtn_momo" | "orange_money" | "stripe";
type EventProvider = Provider | "winlib";

const PROVIDER_LABEL: Record<EventProvider, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  stripe: "Card (Stripe)",
  winlib: "WINLIB",
};

const PROVIDER_FROM_WIRE: Partial<Record<string, Provider>> = {
  mtn: "mtn_momo",
  orange: "orange_money",
  stripe: "stripe",
};

const RAIL_FOR_PROVIDER: Record<Provider, "mtn" | "orange" | "stripe"> = {
  mtn_momo: "mtn",
  orange_money: "orange",
  stripe: "stripe",
};

const MAX_SKEW_SECONDS = 300;

// WINLIB accepts test keys (wk_test_...) and live keys (wk_live_...).
const winlibKeyReady = () => /^wk_(test|live)_/.test(WINLIB_API_KEY);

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

const numOrNull = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Maps the provider's lowercase statuses to the uppercase values kept in the DB. */
function normalizeStatus(value: unknown): string | null {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return null;
  switch (raw) {
    case "succeeded":
    case "successful":
      return "SUCCEEDED";
    case "failed":
      return "FAILED";
    case "canceled":
    case "cancelled":
      return "CANCELED";
    case "expired":
      return "EXPIRED";
    case "pending":
      return "PENDING";
    case "queued":
      return "QUEUED";
    case "submitting":
      return "SUBMITTING";
    case "requires_action":
      return "REQUIRES_ACTION";
    case "unknown":
      return "UNKNOWN";
    default:
      return raw.toUpperCase();
  }
}

const firstString = (...values: unknown[]): string | null => {
  for (const value of values) {
    if (value == null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return null;
};

/* --------------------------------------------------------------- provider  */

interface ProviderVerdict {
  ok: boolean;
  status: string | null;
  amountMinor: number | null;
  currency: string | null;
  externalId: string | null;
  failureCode: string | null;
  error: string | null;
}

/**
 * GET /api/v1/{provider}/payments/{id} — the documented WINLIB status call.
 * Both MTN and Orange Money (and Stripe) expose it with the merchant key.
 */
async function verifyWithProvider(paymentId: string, provider: EventProvider): Promise<ProviderVerdict> {
  if (provider === "winlib") {
    return {
      ok: false,
      status: null,
      amountMinor: null,
      currency: null,
      externalId: null,
      failureCode: null,
      error: "unsupported_provider",
    };
  }
  if (!winlibKeyReady()) {
    return {
      ok: false,
      status: null,
      amountMinor: null,
      currency: null,
      externalId: null,
      failureCode: null,
      error: "winlib_api_key_not_configured",
    };
  }
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/${RAIL_FOR_PROVIDER[provider]}/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: { Authorization: `Bearer ${WINLIB_API_KEY}`, accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      },
    );
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        status: null,
        amountMinor: null,
        currency: null,
        externalId: null,
        failureCode: null,
        error: `status_api_${res.status}`,
      };
    }
    return {
      ok: true,
      status: normalizeStatus(body.status ?? body.transaction_status),
      amountMinor: numOrNull(body.amount),
      currency: body.currency == null ? null : String(body.currency).toUpperCase(),
      externalId: body.external_id == null ? null : String(body.external_id),
      failureCode: body.failure_code == null ? null : String(body.failure_code),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      amountMinor: null,
      currency: null,
      externalId: null,
      failureCode: null,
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
  await rest(`payment_webhook_events?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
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

/* ----------------------------------------------------------------- records */

interface LinkedRecord {
  id: string;
  provider: string;
  provider_verified: boolean;
  provider_status: string | null;
}

const submissionColumns = "id,provider,provider_verified,provider_status";
const donationColumns = "id,provider,provider_verified,provider_status";

async function findSubmission(winlibId: string, externalId: string | null): Promise<LinkedRecord | null> {
  const byProviderRef = await rest<LinkedRecord[]>(
    `payment_submissions?select=${submissionColumns}&provider_reference_id=eq.${encodeURIComponent(
      winlibId,
    )}&limit=1`,
  );
  if (Array.isArray(byProviderRef.data) && byProviderRef.data[0]) return byProviderRef.data[0];

  const references = Array.from(
    new Set([externalId, externalId?.toUpperCase(), externalId?.toLowerCase()].filter(Boolean) as string[]),
  );
  for (const reference of references) {
    for (const column of ["external_reference", "transaction_reference"]) {
      const rows = await rest<LinkedRecord[]>(
        `payment_submissions?select=${submissionColumns}&${column}=eq.${encodeURIComponent(reference)}&limit=1`,
      );
      if (Array.isArray(rows.data) && rows.data[0]) return rows.data[0];
    }
  }
  return null;
}

async function findDonation(winlibId: string, externalId: string | null): Promise<LinkedRecord | null> {
  const byProviderRef = await rest<LinkedRecord[]>(
    `donations?select=${donationColumns}&provider_reference_id=eq.${encodeURIComponent(winlibId)}&limit=1`,
  );
  if (Array.isArray(byProviderRef.data) && byProviderRef.data[0]) return byProviderRef.data[0];

  const references = Array.from(
    new Set([externalId, externalId?.toUpperCase(), externalId?.toLowerCase()].filter(Boolean) as string[]),
  );
  for (const reference of references) {
    const rows = await rest<LinkedRecord[]>(
      `donations?select=${donationColumns}&external_reference=eq.${encodeURIComponent(reference)}&limit=1`,
    );
    if (Array.isArray(rows.data) && rows.data[0]) return rows.data[0];
  }
  return null;
}

function recordPatch(params: {
  table: "payment_submissions" | "donations";
  webhookSuccess: boolean;
  processedStatus: string;
  verdict: ProviderVerdict;
  winlibId: string;
  error: string | null;
  failureCode: string | null;
}): Record<string, unknown> {
  const checkedAt = new Date().toISOString();
  const patch: Record<string, unknown> = {
    provider_status: params.verdict.status ?? (params.webhookSuccess ? "SUCCEEDED" : "FAILED"),
    provider_status_checked_at: checkedAt,
    provider_reference_id: params.winlibId,
  };
  if (params.table === "donations") patch.updated_at = checkedAt;

  if (params.processedStatus === "verified" && params.webhookSuccess) {
    patch.provider_verified = true;
    patch.provider_verified_at = checkedAt;
    patch.provider_error = null;
  } else if (params.processedStatus === "verified" && !params.webhookSuccess) {
    patch.provider_error = params.failureCode ?? "provider_reports_failed";
  } else {
    patch.provider_verified = false;
    patch.provider_error = params.error;
  }
  return patch;
}

/* ------------------------------------------------------------------ handler */

Deno.serve(async (req) => {
  // Read-only health probe so the endpoint's public reachability is testable.
  if (req.method === "GET") {
    const ready = Boolean(WEBHOOK_SECRET && winlibKeyReady() && SUPABASE_URL && SERVICE_KEY);
    return json({
      ok: true,
      service: "winaggregator-webhook",
      method: "POST",
      configured: ready,
      signing_secret_configured: Boolean(WEBHOOK_SECRET),
      api_key_configured: winlibKeyReady(),
      providers: { mtn_momo: ready, orange_money: ready, stripe: ready },
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const raw = await req.text();
  const signature = (req.headers.get("x-winlib-signature") ?? "").trim().toLowerCase();
  const timestamp = (req.headers.get("x-winlib-timestamp") ?? "").trim();
  const deliveryId = (req.headers.get("x-winlib-delivery") ?? "").trim() || null;

  const baseRow: EventRow = {
    provider: "winlib",
    delivery_id: deliveryId,
    event_type: null,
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

  // Refuse to process anything until both credentials exist. An unconfigured
  // endpoint must never accept an unsigned event.
  if (!WEBHOOK_SECRET || !winlibKeyReady() || !SUPABASE_URL || !SERVICE_KEY) {
    await insertEvent({
      ...baseRow,
      processed_status: "not_configured",
      error: "missing WINLIB_WEBHOOK_SECRET or WINLIB_API_KEY",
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

  // WINLIB signs `"{timestamp}.{raw body}"` and sends the hex HMAC-SHA256.
  const expected = await hmacHex(WEBHOOK_SECRET, `${timestamp}.${raw}`);
  if (!safeEqualHex(expected, signature)) {
    await insertEvent({
      ...baseRow,
      processed_status: "invalid_signature",
      error: "signature_mismatch",
    });
    return json({ error: "invalid_signature" }, 401);
  }

  if (!/^\d+$/.test(timestamp)) {
    await insertEvent({
      ...baseRow,
      processed_status: "invalid_signature",
      error: "invalid_timestamp",
    });
    return json({ error: "invalid_signature" }, 401);
  }
  const sentAtSeconds = Number(timestamp);
  if (!Number.isFinite(sentAtSeconds) || Math.abs(Date.now() / 1000 - sentAtSeconds) > MAX_SKEW_SECONDS) {
    await insertEvent({
      ...baseRow,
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
      signature_verified: true,
      processed_status: "error",
      error: "invalid_json",
    });
    return json({ error: "invalid_json" }, 400);
  }

  const eventType = firstString(body.event) ?? "";
  const parts = eventType.split(".");
  const eventKind = (parts[0] ?? "").toLowerCase();
  const eventResult = (parts[1] ?? "").toLowerCase();

  const winlibId = firstString(body.id) ?? "";
  const externalId = firstString(body.external_id, body.externalID, body.external_reference);
  const wireProvider = (firstString(body.provider) ?? "").toLowerCase();
  const provider: EventProvider = PROVIDER_FROM_WIRE[wireProvider] ?? "winlib";

  const status = normalizeStatus(
    body.status ?? (eventResult === "succeeded" ? "succeeded" : eventResult === "failed" ? "failed" : ""),
  );
  const amountMinor = numOrNull(body.amount);
  const currency = body.currency == null ? null : String(body.currency).trim().toUpperCase() || null;
  const failureCode = firstString(body.failure_code);
  const webhookSuccess = eventType === "collection.succeeded";

  const row: EventRow = {
    ...baseRow,
    provider,
    event_type: eventType || null,
    reference_id: winlibId || null,
    external_id: externalId,
    transaction_status: status,
    success: webhookSuccess,
    gross_amount: amountMinor == null ? null : Math.round(amountMinor) / 100,
    provider_fee: null,
    net_amount: null,
    currency,
    msisdn: firstString(body.msisdn, body.phone),
    payload: body,
    signature_verified: true,
  };

  let existingId: string | null = null;
  try {
    // Idempotency: WINLIB reuses the delivery id across retries. A previous
    // failed verification may be retried and updated.
    if (deliveryId) {
      const existing = await rest<Array<{ id: string; processed_status: string }>>(
        `payment_webhook_events?select=id,processed_status&provider=eq.${encodeURIComponent(
          provider,
        )}&delivery_id=eq.${encodeURIComponent(deliveryId)}&limit=1`,
      );
      const found = Array.isArray(existing.data) ? existing.data[0] : null;
      if (found) {
        if (!["verification_failed", "error", "not_configured", "invalid_signature"].includes(found.processed_status)) {
          return json({ ok: true, duplicate: true, status: found.processed_status });
        }
        existingId = found.id;
      }
    }

    // Only collection events change a payment record. Payouts and refunds are
    // handled in the WINLIB dashboard, so log and acknowledge them.
    if (eventKind !== "collection") {
      const reason =
        eventKind === "payout"
          ? "outgoing_payout_event"
          : eventKind === "refund"
            ? "outgoing_refund_event"
            : "unsupported_event";
      let eventId = existingId;
      if (eventId) {
        await updateEvent(eventId, {
          processed_status: "ignored",
          error: reason,
          processed_at: new Date().toISOString(),
        });
      } else {
        eventId = await insertEvent({ ...row, processed_status: "ignored", error: reason });
      }
      return json({ ok: true, status: "ignored", eventId });
    }

    if (!winlibId) {
      const error = "missing_payment_id";
      if (existingId) {
        await updateEvent(existingId, { processed_status: "error", error, processed_at: new Date().toISOString() });
      } else {
        await insertEvent({ ...row, processed_status: "error", error });
      }
      return json({ error }, 400);
    }

    // Never settle a reference twice, even under a different delivery id.
    if (webhookSuccess) {
      const prior = await rest<Array<{ id: string }>>(
        `payment_webhook_events?select=id&reference_id=eq.${encodeURIComponent(
          winlibId,
        )}&transaction_status=eq.SUCCEEDED&processed_status=in.(verified,unmatched,amount_mismatch,status_mismatch)&limit=1`,
      );
      if (Array.isArray(prior.data) && prior.data.length > 0) {
        const duplicateError = "reference_already_processed";
        let eventId = existingId;
        if (eventId) {
          await updateEvent(eventId, {
            processed_status: "duplicate_reference",
            error: duplicateError,
            processed_at: new Date().toISOString(),
          });
        } else {
          eventId = await insertEvent({ ...row, processed_status: "duplicate_reference", error: duplicateError });
        }
        return json({ ok: true, duplicate: true, status: "duplicate_reference", eventId });
      }
    }

    // Cross-check with WINLIB's own status endpoint. A signed callback alone is
    // never treated as proof of payment.
    const verdict = await verifyWithProvider(winlibId, provider);

    let processedStatus: string;
    let error: string | null = null;

    const declaredSuccess =
      status === "SUCCEEDED"
        ? true
        : ["FAILED", "EXPIRED", "CANCELED", "CANCELLED"].includes(status ?? "")
          ? false
          : null;

    if (!verdict.ok) {
      processedStatus = "verification_failed";
      error = verdict.error ?? "verification_failed";
    } else if (verdict.status === null) {
      processedStatus = "verification_failed";
      error = "provider_status_missing";
    } else if (declaredSuccess !== null && declaredSuccess !== webhookSuccess) {
      processedStatus = "status_mismatch";
      error = `callback_event_status_mismatch_${eventType}_${verdict.status}`;
    } else if (webhookSuccess && verdict.status !== "SUCCEEDED") {
      processedStatus = "status_mismatch";
      error = `provider_reports_${verdict.status.toLowerCase()}`;
    } else if (!webhookSuccess && verdict.status !== "FAILED") {
      processedStatus = "status_mismatch";
      error = `provider_reports_${verdict.status.toLowerCase()}`;
    } else if (
      amountMinor != null &&
      verdict.amountMinor != null &&
      Math.abs(amountMinor - verdict.amountMinor) > 0.5
    ) {
      processedStatus = "amount_mismatch";
      error = `amount_mismatch_${(amountMinor / 100).toFixed(2)}_${(verdict.amountMinor / 100).toFixed(2)}`;
    } else if (currency && verdict.currency && currency !== verdict.currency) {
      processedStatus = "amount_mismatch";
      error = `amount_mismatch_currency_${currency}_${verdict.currency}`;
    } else {
      processedStatus = "verified";
    }

    // Attach the matching student submission or donation. The record keeps its
    // review state: finance alone confirms it.
    let submissionId: string | null = null;
    let donationId: string | null = null;

    if (processedStatus === "verified" || processedStatus === "amount_mismatch") {
      const submission = await findSubmission(winlibId, externalId);
      if (submission) {
        submissionId = submission.id;
        const wrongProvider = provider !== "winlib" && submission.provider !== provider;
        if (wrongProvider) {
          processedStatus = "status_mismatch";
          error = `submission_provider_${submission.provider}_does_not_match_${provider}`;
        } else if (submission.provider_verified && (processedStatus !== "verified" || !webhookSuccess)) {
          processedStatus = "status_mismatch";
          error = "submission_already_provider_verified";
        } else {
          const patch = recordPatch({
            table: "payment_submissions",
            webhookSuccess,
            processedStatus,
            verdict,
            winlibId,
            error,
            failureCode,
          });
          await rest(`payment_submissions?id=eq.${encodeURIComponent(submission.id)}`, {
            method: "PATCH",
            body: JSON.stringify(patch),
          });
        }
      } else {
        const donation = await findDonation(winlibId, externalId);
        if (donation) {
          donationId = donation.id;
          const wrongProvider = provider !== "winlib" && donation.provider !== provider;
          if (wrongProvider) {
            processedStatus = "status_mismatch";
            error = `donation_provider_${donation.provider}_does_not_match_${provider}`;
          } else if (donation.provider_verified && (processedStatus !== "verified" || !webhookSuccess)) {
            processedStatus = "status_mismatch";
            error = "donation_already_provider_verified";
          } else {
            const patch = recordPatch({
              table: "donations",
              webhookSuccess,
              processedStatus,
              verdict,
              winlibId,
              error,
              failureCode,
            });
            await rest(`donations?id=eq.${encodeURIComponent(donation.id)}`, {
              method: "PATCH",
              body: JSON.stringify(patch),
            });
          }
        } else if (processedStatus === "verified") {
          processedStatus = "unmatched";
          error = "no_submission_or_donation_with_this_reference";
        }
      }
    }

    const processedAt = new Date().toISOString();
    const finalRow: EventRow = {
      ...row,
      processed_status: processedStatus,
      provider_status: verdict.status,
      submission_id: submissionId,
      donation_id: donationId,
      error,
      processed_at: processedAt,
    };

    let eventId = existingId;
    if (eventId) {
      await updateEvent(eventId, {
        processed_status: processedStatus,
        provider_status: verdict.status,
        submission_id: submissionId,
        donation_id: donationId,
        error,
        processed_at: processedAt,
      });
    } else {
      eventId = await insertEvent(finalRow);
    }

    const notify =
      processedStatus !== "verified" || webhookSuccess
        ? ["verified", "unmatched", "amount_mismatch", "status_mismatch", "verification_failed"].includes(
          processedStatus,
        )
        : false;
    if (notify) {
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
          ? `WINLIB confirmed ${amount} for payment ${winlibId}${
            submissionId
              ? " and matched a student payment submission awaiting review."
              : donationId
                ? " and matched a donation awaiting review."
                : "."
          }`
          : processedStatus === "unmatched"
            ? `WINLIB confirmed ${amount} for payment ${winlibId}, but no student payment or donation uses that reference.`
            : `WINLIB callback for payment ${winlibId} could not be fully verified (${error ?? processedStatus}). Check the payment before confirming.`;
      await notifyFinance({ title, body: summary, entityId: eventId });
    }

    return json({ ok: true, status: processedStatus, eventId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unhandled_error";
    if (existingId) {
      await updateEvent(existingId, {
        processed_status: "error",
        error: message.slice(0, 300),
        processed_at: new Date().toISOString(),
      });
    } else {
      await insertEvent({ ...row, processed_status: "error", error: message.slice(0, 300) });
    }
    return json({ error: "processing_failed" }, 500);
  }
});

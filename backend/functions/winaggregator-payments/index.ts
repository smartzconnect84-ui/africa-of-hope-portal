/**
 * AFRICA OF HOPE — mobile money collections (MTN MoMo + Orange Money).
 *
 * Endpoint: POST /functions/v1/winaggregator-payments   (Supabase JWT required)
 *
 * Body: { action: "initiate", provider, amount, currency, phone, category, idempotencyKey }
 *       { action: "status", submissionId }
 *
 * Verified provider contract (https://winaggregator-mtn.com/ and its published
 * OpenAPI document at /openapi.json):
 *   POST /api/v1/collection
 *     body  company_name, secret_string, amount "10.00", currency "USD"|"LRD",
 *           externalID, msisdn ("231" + 9-digit national number)
 *     200   { reference_id, transaction_status: "SUCCESSFUL", gross_amount, ... }
 *     202   { reference_id, transaction_status: "PENDING", status_url }
 *     409   duplicate externalID, detail.original_reference_id
 *   GET  /api/v1/collection/status/{reference_id}?company_name&secret_string
 *     transaction_status: SUCCESSFUL | FAILED | PENDING | EXPIRED
 *   Authentication is the merchant secret_string in the body; there is no
 *   Bearer token and no Idempotency-Key header. Idempotency is the externalID,
 *   which the provider refuses to charge twice within 24 hours.
 *
 * IMPORTANT: that OpenAPI document contains no Orange Money and no Stripe
 * routes — the provider publishes only MTN collection/status/webhook
 * endpoints. The quoted paths `POST /api/v1/{mtn,orange,stripe}/payments` on
 * winaggregator.com are dashboard session routes: they answer
 * 401 {"error":{"message":"Please log in"}} and 404 on the API host.
 *
 * The Orange and Stripe branches are therefore OFF unless an operator supplies
 * a provider-confirmed base URL (WINAGGREGATOR_ORANGE_BASE /
 * WINAGGREGATOR_STRIPE_BASE) plus WINLIB_API_KEY. Neither branch guesses a
 * provider path, and an unconfigured request is refused with
 * `orange_unavailable` / `stripe_unavailable` before any charge is attempted.
 * See backend/README-winaggregator.md.
 *
 * Stripe verification uses Stripe's own documented API (GET /v1/payment_intents
 * with a secret key) and only when STRIPE_SECRET_KEY is configured; otherwise a
 * card payment stays provider_verified = false for finance to check.
 *
 * A 200/SUCCESSFUL answer is still not proof the customer paid: the outcome is
 * re-read from the status endpoint before provider_verified is set, and the
 * submission is never confirmed here. Finance confirms it through
 * review_payment exactly as before, which also supplies the USD amount for LRD
 * payments.
 *
 * Secrets (Supabase → Project Settings → Edge Functions → Secrets):
 *   WINAGGREGATOR_COMPANY_NAME          registered company_name (MTN)
 *   WINAGGREGATOR_SECRET_STRING         merchant secret_string (MTN)
 *   WINAGGREGATOR_API_BASE              optional, default https://winaggregator-mtn.com
 *   WINAGGREGATOR_ORANGE_BASE           optional, enables the Orange rail
 *   WINLIB_API_KEY                      optional, Bearer key for Orange/Stripe
 *   WINAGGREGATOR_STRIPE_BASE           optional, enables the Stripe rail
 *   STRIPE_SECRET_KEY                   optional, enables Stripe verification
 *                                       (sk_live_/sk_test_ for the school's own
 *                                       Stripe account, never the browser's)
 *
 * Currencies: MTN and Orange collect in LRD (MTN's contract also accepts USD);
 * Stripe collects in USD only, with the amount converted to cents.
 */

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const COMPANY = (Deno.env.get("WINAGGREGATOR_COMPANY_NAME") ?? "").trim();
const SECRET = (Deno.env.get("WINAGGREGATOR_SECRET_STRING") ?? "").trim();
const API_BASE = (Deno.env.get("WINAGGREGATOR_API_BASE") ?? "https://winaggregator-mtn.com").replace(/\/+$/, "");
const ORANGE_BASE = (Deno.env.get("WINAGGREGATOR_ORANGE_BASE") ?? "").replace(/\/+$/, "");
const WINLIB_API_KEY = (Deno.env.get("WINLIB_API_KEY") ?? "").trim();
const STRIPE_BASE = (Deno.env.get("WINAGGREGATOR_STRIPE_BASE") ?? "").replace(/\/+$/, "");
const STRIPE_SECRET_KEY = (Deno.env.get("STRIPE_SECRET_KEY") ?? "").trim();

type Provider = "mtn_momo" | "orange_money" | "stripe";
type Outcome = "pending" | "successful" | "failed";

const PROVIDER_LABEL: Record<Provider, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  stripe: "Card (Stripe)",
};

/**
 * Currency per rail. MTN's published contract accepts USD and LRD and the
 * school collects mobile money in LRD; Stripe is card in USD only.
 */
const PROVIDER_CURRENCIES: Record<Provider, ReadonlyArray<"USD" | "LRD">> = {
  mtn_momo: ["LRD", "USD"],
  orange_money: ["LRD"],
  stripe: ["USD"],
};

const MOBILE_MONEY: ReadonlyArray<Provider> = ["mtn_momo", "orange_money"];

const isMobileMoney = (provider: Provider) => MOBILE_MONEY.includes(provider);

/** Approved student fee categories only. Tuition is free and not billable. */
const ACCEPTED_CATEGORIES = [
  "Registration Fee",
  "Dinner Fee",
  "Graduation Fee",
  "Internship/Practical Fee",
  "Other Admin-Approved Fees",
];

const stripeReady = () => Boolean(STRIPE_BASE && WINLIB_API_KEY);
const orangeReady = () => Boolean(ORANGE_BASE && WINLIB_API_KEY);
const mtnReady = () => Boolean(COMPANY && SECRET);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/* ------------------------------------------------------------------- rest */

async function rest<T = unknown>(path: string, init: RequestInit = {}): Promise<T | null> {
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
  if (!res.ok) return null;
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------- auth */

interface ProfileRow {
  id: string;
  role: string;
  status: string;
  name: string | null;
}

async function requireUser(req: Request): Promise<ProfileRow | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ") || !SUPABASE_URL || !SERVICE_KEY) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: SERVICE_KEY },
  });
  if (!res.ok) return null;
  const user = (await res.json().catch(() => null)) as { id?: string } | null;
  if (!user?.id) return null;
  const rows = await rest<ProfileRow[]>(
    `profiles?select=id,role,status,name&id=eq.${encodeURIComponent(user.id)}&limit=1`,
  );
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile || profile.status !== "Active") return null;
  return profile;
}

/* ------------------------------------------------------- Liberian numbers */

/**
 * Normalises a Liberian mobile number to the provider's 9-digit national
 * significant number, or null when it is not a valid Liberian mobile.
 * Accepts 0771234567, 231771234567, +231 77 123 4567, 771234567.
 */
export function normalizeLiberianMsisdn(input: string): string | null {
  let digits = input.trim().replace(/[\s()\-.]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("231")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  if (!/^\d{9}$/.test(digits)) return null;
  return digits;
}

/**
 * Network prefixes from Liberia's national numbering plan (LTA / ITU):
 * Lonestar Cell MTN 55XXXXXXX and 88XXXXXXX; Orange Liberia 77XXXXXXX.
 * Number portability exists, so this is a best-effort hint, and the provider
 * remains the authority on whether a wallet belongs to the network.
 */
export function providerAcceptsMsisdn(provider: Provider, nsn: string): boolean {
  if (provider === "stripe") return false;
  if (provider === "mtn_momo") return nsn.startsWith("55") || nsn.startsWith("88");
  return nsn.startsWith("77");
}

/* -------------------------------------------------------------- provider */

interface ProviderResult {
  ok: boolean;
  outcome: Outcome;
  referenceId: string | null;
  status: string | null;
  grossAmount: number | null;
  currency: string | null;
  error: string | null;
  httpStatus: number;
  /** Hosted checkout the payer must open (Stripe only). */
  checkoutUrl?: string | null;
}

const numOrNull = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Push a collection request to MTN MoMo using the documented contract. */
async function initiateMtn(params: {
  amount: number;
  currency: "USD" | "LRD";
  msisdn: string;
  externalID: string;
}): Promise<ProviderResult> {
  if (!COMPANY || !SECRET) {
    return {
      ok: false,
      outcome: "failed",
      referenceId: null,
      status: null,
      grossAmount: null,
      currency: params.currency,
      error: "provider_not_configured",
      httpStatus: 503,
    };
  }
  try {
    const res = await fetch(`${API_BASE}/api/v1/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        company_name: COMPANY,
        secret_string: SECRET,
        amount: params.amount.toFixed(2),
        currency: params.currency,
        externalID: params.externalID,
        msisdn: `231${params.msisdn}`,
      }),
      // The provider holds the request up to 90 s while the payer approves.
      signal: AbortSignal.timeout(100000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return {
        ok: false,
        outcome: "failed",
        referenceId: null,
        status: null,
        grossAmount: null,
        currency: params.currency,
        error: `provider_unreadable_${res.status}`,
        httpStatus: res.status,
      };
    }
    const status = String(body.transaction_status ?? "").toUpperCase() || null;
    const referenceId = body.reference_id == null ? null : String(body.reference_id);
    if (res.status === 202 || status === "PENDING") {
      return {
        ok: true,
        outcome: "pending",
        referenceId,
        status: "PENDING",
        grossAmount: numOrNull(body.gross_amount),
        currency: body.currency == null ? params.currency : String(body.currency).toUpperCase(),
        error: null,
        httpStatus: res.status,
      };
    }
    if (res.ok && status === "SUCCESSFUL") {
      return {
        ok: true,
        outcome: "successful",
        referenceId,
        status,
        grossAmount: numOrNull(body.gross_amount),
        currency: body.currency == null ? params.currency : String(body.currency).toUpperCase(),
        error: null,
        httpStatus: res.status,
      };
    }
    const detail = body.detail as Record<string, unknown> | string | undefined;
    const message =
      typeof detail === "string"
        ? detail
        : detail && typeof detail === "object" && detail.message
          ? String(detail.message)
          : `provider_${res.status}`;
    return {
      ok: false,
      outcome: "failed",
      referenceId,
      status,
      grossAmount: null,
      currency: params.currency,
      error: message.slice(0, 300),
      httpStatus: res.status,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    return {
      ok: false,
      outcome: "failed",
      referenceId: null,
      status: null,
      grossAmount: null,
      currency: params.currency,
      error: name === "TimeoutError" ? "provider_timeout" : `provider_unreachable:${name}`,
      httpStatus: 0,
    };
  }
}

/**
 * Orange Money. WinAggregator publishes no Orange collection endpoint, so this
 * only runs when an operator has supplied a confirmed base URL and API key.
 * The request shape follows the contract supplied by the school (Bearer key,
 * Idempotency-Key header); nothing here invents a status path, so an Orange
 * success is left unverified for finance until the provider confirms it.
 */
async function initiateOrange(params: {
  amount: number;
  currency: "USD" | "LRD";
  msisdn: string;
  externalID: string;
}): Promise<ProviderResult> {
  if (!ORANGE_BASE || !WINLIB_API_KEY) {
    return {
      ok: false,
      outcome: "failed",
      referenceId: null,
      status: null,
      grossAmount: null,
      currency: params.currency,
      error: "orange_rail_not_configured",
      httpStatus: 503,
    };
  }
  try {
    const res = await fetch(`${ORANGE_BASE}/api/v1/orange/payments`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WINLIB_API_KEY}`,
        "Idempotency-Key": params.externalID,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        amount: params.amount,
        currency: params.currency,
        phone: `231${params.msisdn}`,
        external_id: params.externalID,
      }),
      signal: AbortSignal.timeout(30000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const status = String(body?.status ?? body?.transaction_status ?? "").toUpperCase() || null;
    const referenceId =
      body?.reference_id == null && body?.id == null ? null : String(body.reference_id ?? body.id);
    if (res.ok && (status === "PENDING" || status === "PROCESSING" || status === "SUCCESSFUL")) {
      return {
        ok: true,
        outcome: status === "SUCCESSFUL" ? "successful" : "pending",
        referenceId,
        status,
        grossAmount: numOrNull(body?.amount),
        currency: params.currency,
        error: null,
        httpStatus: res.status,
      };
    }
    return {
      ok: false,
      outcome: "failed",
      referenceId,
      status,
      grossAmount: null,
      currency: params.currency,
      error: `orange_${res.status}${body?.message ? `: ${String(body.message).slice(0, 120)}` : ""}`,
      httpStatus: res.status,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    return {
      ok: false,
      outcome: "failed",
      referenceId: null,
      status: null,
      grossAmount: null,
      currency: params.currency,
      error: name === "TimeoutError" ? "orange_timeout" : `orange_unreachable:${name}`,
      httpStatus: 0,
    };
  }
}

/**
 * Stripe. WinAggregator publishes no Stripe route, so this runs only when an
 * operator has supplied a confirmed base URL and WINLIB_API_KEY. The request
 * shape is the one in the school's Stripe brief (Bearer key, Idempotency-Key
 * header, amount in minor units). Because no status route is documented, the
 * response is recorded as pending/unverified unless Stripe's own API confirms
 * the payment intent — finance always sees the result before it is posted.
 */
async function initiateStripe(params: {
  amount: number;
  currency: "USD";
  externalID: string;
}): Promise<ProviderResult> {
  if (!stripeReady()) {
    return {
      ok: false,
      outcome: "failed",
      referenceId: null,
      status: null,
      grossAmount: null,
      currency: params.currency,
      error: "stripe_rail_not_configured",
      httpStatus: 503,
    };
  }
  try {
    const res = await fetch(`${STRIPE_BASE}/api/v1/stripe/payments`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WINLIB_API_KEY}`,
        "Idempotency-Key": params.externalID,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        amount: Math.round(params.amount * 100),
        currency: params.currency,
        external_id: params.externalID,
      }),
      signal: AbortSignal.timeout(30000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const status = String(body?.status ?? body?.transaction_status ?? "").toUpperCase() || null;
    const referenceId =
      body?.reference_id == null && body?.payment_intent == null && body?.id == null
        ? null
        : String(body.reference_id ?? body.payment_intent ?? body.id);
    if (res.ok) {
      // Stripe has no synchronous acceptance: a created intent is still money
      // not yet taken, so the best any creation response can mean is pending.
      return {
        ok: true,
        outcome: status === "SUCCEEDED" || status === "SUCCESSFUL" ? "successful" : "pending",
        referenceId,
        status: status ?? "PENDING",
        grossAmount: numOrNull(body?.amount) == null ? params.amount : (numOrNull(body?.amount) as number) / 100,
        currency: params.currency,
        error: null,
        httpStatus: res.status,
        checkoutUrl:
          typeof body?.checkout_url === "string"
            ? body.checkout_url
            : typeof body?.url === "string"
              ? body.url
              : null,
      };
    }
    return {
      ok: false,
      outcome: "failed",
      referenceId,
      status,
      grossAmount: null,
      currency: params.currency,
      error: `stripe_${res.status}${body?.message ? `: ${String(body.message).slice(0, 120)}` : ""}`,
      httpStatus: res.status,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    return {
      ok: false,
      outcome: "failed",
      referenceId: null,
      status: null,
      grossAmount: null,
      currency: params.currency,
      error: name === "TimeoutError" ? "stripe_timeout" : `stripe_unreachable:${name}`,
      httpStatus: 0,
    };
  }
}

/**
 * Stripe's documented verification: GET /v1/payment_intents/{id}. Only runs when
 * the school's own STRIPE_SECRET_KEY is configured; the amount must match the
 * minor units we asked for and the intent must be `succeeded` before anything
 * is treated as verified.
 */
async function stripeVerify(
  paymentIntentId: string,
  expectedAmountMinor: number,
): Promise<{ ok: boolean; status: string | null; error: string | null; amountMatch: boolean }> {
  if (!STRIPE_SECRET_KEY) {
    return { ok: false, status: null, error: "stripe_verification_not_configured", amountMatch: false };
  }
  try {
    const res = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
      headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}`, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body) return { ok: false, status: null, error: `stripe_status_${res.status}`, amountMatch: false };
    const status = String(body.status ?? "").toLowerCase() || null;
    const received = numOrNull(body.amount_received) ?? numOrNull(body.amount);
    const currency = String(body.currency ?? "").toLowerCase();
    const amountMatch = received != null && Math.abs(received - expectedAmountMinor) < 1 && currency === "usd";
    return { ok: true, status, error: null, amountMatch };
  } catch (error) {
    return {
      ok: false,
      status: null,
      error: `stripe_status_unreachable:${error instanceof Error ? error.name : "error"}`,
      amountMatch: false,
    };
  }
}

/** GET the documented collection status and re-read the authoritative outcome. */
async function mtnStatus(referenceId: string): Promise<{
  ok: boolean;
  status: string | null;
  grossAmount: number | null;
  error: string | null;
}> {
  if (!COMPANY || !SECRET) return { ok: false, status: null, grossAmount: null, error: "provider_not_configured" };
  try {
    const url = new URL(`${API_BASE}/api/v1/collection/status/${encodeURIComponent(referenceId)}`);
    url.searchParams.set("company_name", COMPANY);
    url.searchParams.set("secret_string", SECRET);
    const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body) return { ok: false, status: null, grossAmount: null, error: `status_api_${res.status}` };
    return {
      ok: true,
      status: String(body.transaction_status ?? "").toUpperCase() || null,
      grossAmount: numOrNull(body.gross_amount),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      grossAmount: null,
      error: `status_unreachable:${error instanceof Error ? error.name : "error"}`,
    };
  }
}

/* ------------------------------------------------------------ submissions */

interface SubmissionRow {
  id: string;
  student_id: string;
  provider: Provider;
  amount: number;
  currency: "USD" | "LRD";
  status: string;
  transaction_reference: string;
  external_reference: string | null;
  provider_status: string | null;
  provider_error: string | null;
  provider_reference_id: string | null;
  provider_verified: boolean;
  checkout_url: string | null;
}

/** `or`-safe list for PostgREST `in.(...)` filters. */
const quoteRefs = (values: string[]) =>
  encodeURIComponent(`(${values.map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",")})`);

const patchSubmission = (id: string, patch: Record<string, unknown>) =>
  rest(`payment_submissions?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });

const SELECT_COLUMNS =
  "id,student_id,provider,amount,currency,status,transaction_reference,external_reference,provider_status,provider_error,provider_reference_id,provider_verified,checkout_url";

const stateFor = (row: SubmissionRow): Outcome => {
  const providerStatus = (row.provider_status ?? "").toUpperCase();
  // Mobile money says SUCCESSFUL; Stripe says SUCCEEDED.
  if (providerStatus === "SUCCESSFUL" || providerStatus === "SUCCEEDED") return "successful";
  if (["FAILED", "EXPIRED", "CANCELED"].includes(providerStatus)) return "failed";
  return "pending";
};

const messageFor = (row: SubmissionRow, provider: Provider): string => {
  const state = stateFor(row);
  if (state === "successful") {
    return row.provider_verified
      ? `${PROVIDER_LABEL[provider]} confirmed this payment. The finance office will post it to your account and issue a receipt.`
      : `${PROVIDER_LABEL[provider]} reports this payment as successful. Finance will verify it before posting it.`;
  }
  if (state === "failed") {
    return `${PROVIDER_LABEL[provider]} did not complete this payment. You were not charged by the school; try again or contact the office.`;
  }
  if (provider === "stripe") {
    return "Complete the card payment in the secure checkout. This page shows the result once Stripe confirms it.";
  }
  return `Approve the ${PROVIDER_LABEL[provider]} prompt on your phone. This page will show the result once the provider answers.`;
};

function publicView(row: SubmissionRow) {
  return {
    id: row.id,
    provider: row.provider,
    providerLabel: PROVIDER_LABEL[row.provider],
    amount: row.amount,
    currency: row.currency,
    reference: row.external_reference ?? row.transaction_reference,
    providerReference: row.provider_reference_id,
    providerStatus: row.provider_status,
    providerVerified: row.provider_verified,
    providerError: row.provider_error,
    checkoutUrl: row.checkout_url,
    submissionStatus: row.status,
    state: stateFor(row),
    message: messageFor(row, row.provider),
  };
}

/* --------------------------------------------------------------- handler */

Deno.serve(async (req) => {
  if (req.method === "GET") {
    return json({
      ok: true,
      service: "winaggregator-payments",
      method: "POST",
      // Collections only: this function never withdraws, transfers or refunds.
      mode: "incoming_only",
      actions: ["initiate", "status", "reconcile"],
      providers: {
        mtn_momo: mtnReady(),
        orange_money: orangeReady(),
        stripe: stripeReady(),
      },
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "not_configured" }, 503);

  const user = await requireUser(req);
  if (!user) return json({ error: "not_authenticated" }, 401);

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not_object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const action = String(body.action ?? "initiate");

  /* ------------------------------------------------------------- status */
  if (action === "status") {
    const submissionId = String(body.submissionId ?? "").trim();
    if (!submissionId) return json({ error: "submission_required" }, 400);
    const rows = await rest<SubmissionRow[]>(
      `payment_submissions?select=${SELECT_COLUMNS}&id=eq.${encodeURIComponent(submissionId)}&limit=1`,
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json({ error: "payment_not_found" }, 404);
    if (row.student_id !== user.id) return json({ error: "forbidden" }, 403);

    let next = row;
    const reference = row.provider_reference_id;
    if (reference && row.provider === "mtn_momo") {
      const verdict = await mtnStatus(reference);
      if (verdict.ok && verdict.status) {
        const patch: Record<string, unknown> = {
          provider_status: verdict.status,
          provider_status_checked_at: new Date().toISOString(),
        };
        if (verdict.status === "SUCCESSFUL") {
          patch.provider_verified = true;
          patch.provider_verified_at = new Date().toISOString();
          patch.provider_reference_id = reference;
          patch.provider_error = null;
        } else if (["FAILED", "EXPIRED"].includes(verdict.status)) {
          patch.provider_error = `provider_reports_${verdict.status.toLowerCase()}`;
        }
        await patchSubmission(row.id, patch);
        next = { ...row, ...(patch as Partial<SubmissionRow>) };
      }
    } else if (reference && row.provider === "stripe") {
      const verdict = await stripeVerify(reference, Math.round(row.amount * 100));
      if (verdict.ok && verdict.status) {
        const succeeded = verdict.status === "succeeded";
        const patch: Record<string, unknown> = {
          provider_status: succeeded ? "SUCCEEDED" : verdict.status.toUpperCase(),
          provider_status_checked_at: new Date().toISOString(),
        };
        if (succeeded && verdict.amountMatch) {
          patch.provider_verified = true;
          patch.provider_verified_at = new Date().toISOString();
          patch.provider_reference_id = reference;
          patch.provider_error = null;
        } else if (succeeded) {
          // Paid, but not the amount or currency we asked for: finance looks.
          patch.provider_verified = false;
          patch.provider_error = "stripe_amount_or_currency_mismatch";
        } else if (["canceled", "requires_payment_method"].includes(verdict.status)) {
          patch.provider_error = `stripe_reports_${verdict.status}`;
        }
        await patchSubmission(row.id, patch);
        next = { ...row, ...(patch as Partial<SubmissionRow>) };
      }
    }
    return json({ ok: true, payment: publicView(next) });
  }

  /* ---------------------------------------------------------- reconcile */
  if (action === "reconcile") {
    // Finance only. The service-role connection has no auth.uid(), so the role
    // is checked against the same permission table the SQL helper reads.
    const perms = await rest<Array<{ role: string }>>(
      `role_permissions?select=role&permission=eq.payments.confirm&role=eq.${encodeURIComponent(user.role)}&limit=1`,
    );
    if (!Array.isArray(perms) || perms.length === 0) return json({ error: "forbidden" }, 403);
    if (!COMPANY || !SECRET) return json({ error: "provider_not_configured" }, 503);

    const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));
    let providerRows: Record<string, unknown>[] = [];
    let providerError: string | null = null;
    try {
      // Documented: GET /api/v1/transactions?company_name&secret_string&limit
      const url = new URL(`${API_BASE}/api/v1/transactions`);
      url.searchParams.set("company_name", COMPANY);
      url.searchParams.set("secret_string", SECRET);
      url.searchParams.set("limit", String(limit));
      const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      const payload = (await res.json().catch(() => null)) as unknown;
      if (!res.ok || payload == null) {
        providerError = `transactions_api_${res.status}`;
      } else if (Array.isArray(payload)) {
        providerRows = payload as Record<string, unknown>[];
      } else if (typeof payload === "object") {
        const holder = payload as Record<string, unknown>;
        const list = [holder.transactions, holder.data, holder.items].find(Array.isArray);
        providerRows = (list as Record<string, unknown>[] | undefined) ?? [];
      }
    } catch (error) {
      providerError = `transactions_unreachable:${error instanceof Error ? error.name : "error"}`;
    }

    const providerRefs = providerRows
      .map((r) => String(r.externalID ?? r.external_id ?? r.external_reference ?? "").toUpperCase())
      .filter(Boolean);

    const localRefs = new Set<string>();
    if (providerRefs.length > 0) {
      const filter = `in.${quoteRefs(providerRefs)}`;
      const [subs, gifts] = await Promise.all([
        rest<Array<{ external_reference: string }>>(
          `payment_submissions?select=external_reference&external_reference=${filter}&limit=200`,
        ),
        rest<Array<{ external_reference: string }>>(`donations?select=external_reference&external_reference=${filter}&limit=200`),
      ]);
      for (const r of [...(subs ?? []), ...(gifts ?? [])]) {
        if (r?.external_reference) localRefs.add(r.external_reference.toUpperCase());
      }
    }

    // Local rows the provider statement did not return: still pending, or a
    // charge the provider never saw.
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    const [recentSubs, recentGifts] = await Promise.all([
      rest<Array<{ external_reference: string | null; status: string }>>(
        `payment_submissions?select=external_reference,status&initiated_online=eq.true&created_at=gte.${since}&limit=200`,
      ),
      rest<Array<{ external_reference: string; status: string }>>(`donations?select=external_reference,status&created_at=gte.${since}&limit=200`),
    ]);
    const providerSet = new Set(providerRefs);
    const localOnly = [...(recentSubs ?? []), ...(recentGifts ?? [])]
      .map((r) => r.external_reference?.toUpperCase() ?? "")
      .filter((ref) => ref && !providerSet.has(ref));

    return json({
      ok: true,
      mode: "incoming_only",
      checkedAt: new Date().toISOString(),
      providerCount: providerRows.length,
      matched: providerRefs.filter((ref) => localRefs.has(ref)).length,
      providerOnly: providerRefs.filter((ref) => !localRefs.has(ref)).slice(0, 20),
      localOnly: localOnly.slice(0, 20),
      providerError,
    });
  }

  /* ----------------------------------------------------------- initiate */
  const provider = String(body.provider ?? "").trim() as Provider;
  if (!["mtn_momo", "orange_money", "stripe"].includes(provider)) {
    return json({ error: "invalid_provider" }, 400);
  }
  const providers = { mtn_momo: mtnReady(), orange_money: orangeReady(), stripe: stripeReady() };
  if (provider === "orange_money" && !orangeReady()) {
    return json(
      {
        error: "orange_unavailable",
        message:
          "Orange Money online payments are not enabled yet. Pay the Orange Money number on this page and report the transaction, or contact the school office.",
        providers,
      },
      503,
    );
  }
  if (provider === "stripe" && !stripeReady()) {
    return json(
      {
        error: "stripe_unavailable",
        message:
          "Card payments are not enabled yet. Pay through MTN or Orange Money, or contact the school office.",
        providers,
      },
      503,
    );
  }
  if (provider === "mtn_momo" && !mtnReady()) {
    return json({ error: "provider_not_configured" }, 503);
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return json({ error: "invalid_amount" }, 400);
  const currency = String(body.currency ?? (provider === "stripe" ? "USD" : "LRD")).toUpperCase();
  if (currency !== "USD" && currency !== "LRD") return json({ error: "invalid_currency" }, 400);
  if (!PROVIDER_CURRENCIES[provider].includes(currency)) {
    return json({ error: "currency_not_supported_by_provider", provider, currency }, 400);
  }

  // Card payments carry no wallet number; mobile money must match its network.
  let nsn: string | null = null;
  if (isMobileMoney(provider)) {
    nsn = normalizeLiberianMsisdn(String(body.phone ?? ""));
    if (!nsn) return json({ error: "invalid_phone", provider }, 400);
    if (!providerAcceptsMsisdn(provider, nsn)) {
      return json({ error: "phone_provider_mismatch", provider }, 400);
    }
  }

  // Every online fee payment must belong to one active student fee obligation.
  const obligationId = String(body.obligationId ?? "").trim();
  const paymentStage = String(body.paymentStage ?? "").trim();
  if (!obligationId) return json({ error: "obligation_required" }, 400);
  if (paymentStage !== "1st Payment" && paymentStage !== "2nd Payment") {
    return json({ error: "stage_required" }, 400);
  }
  interface ObligationRow {
    id: string;
    student_id: string;
    category_id: string;
    category_name: string;
    status: string;
    currency: string;
    programme_names: string;
    activity: string;
    allowed_channel_ids: string[] | null;
    second_available_on: string;
  }
  const obligationRows = await rest<ObligationRow[]>(
    `fee_obligations?select=id,student_id,category_id,category_name,status,currency,programme_names,activity,allowed_channel_ids,second_available_on&id=eq.${encodeURIComponent(obligationId)}&limit=1`,
  );
  const obligation = Array.isArray(obligationRows) ? obligationRows[0] : null;
  if (!obligation || obligation.student_id !== user.id) return json({ error: "obligation_not_found" }, 404);
  if (obligation.status !== "active") return json({ error: "obligation_not_active" }, 400);
  const category = obligation.category_name;
  if (!ACCEPTED_CATEGORIES.includes(category)) return json({ error: "invalid_category" }, 400);
  if (String(body.category ?? "").trim() && String(body.category ?? "").trim() !== category) {
    return json({ error: "invalid_category" }, 400);
  }
  const obligationCurrency = String(obligation.currency || "USD").toUpperCase();
  if (obligationCurrency === "LRD" && currency !== "LRD") return json({ error: "currency_mismatch" }, 400);
  const revenueStream = "student_fee";

  const invoiceId = String(body.invoiceId ?? "").trim() || null;
  if (invoiceId) {
    const invRows = await rest<Array<{ id: string; student_id: string; obligation_ids: string[]; cancelled_at: string | null }>>(
      `finance_invoices?select=id,student_id,obligation_ids,cancelled_at&id=eq.${encodeURIComponent(invoiceId)}&limit=1`,
    );
    const inv = Array.isArray(invRows) ? invRows[0] : null;
    if (!inv || inv.student_id !== user.id || inv.cancelled_at || !(inv.obligation_ids ?? []).includes(obligationId)) {
      return json({ error: "invoice_not_found" }, 400);
    }
  }

  interface ObligationStateRow {
    total_expected: number;
    first_target: number;
    first_paid: number;
    total_paid: number;
    balance: number;
  }
  const stateRows = await rest<ObligationStateRow[]>("rpc/_fee_obligation_state", {
    method: "POST",
    body: JSON.stringify({ p_obligation_id: obligationId }),
  });
  const obligationState = Array.isArray(stateRows) ? stateRows[0] : null;
  if (!obligationState) return json({ error: "obligation_not_found" }, 404);
  if (Number(obligationState.balance) <= 0.005) return json({ error: "obligation_already_paid" }, 400);
  if (paymentStage === "2nd Payment") {
    if (Number(obligationState.first_paid) < Number(obligationState.first_target) - 0.005) {
      return json({ error: "first_payment_required" }, 400);
    }
    if (new Date().toISOString().slice(0, 10) < String(obligation.second_available_on).slice(0, 10)) {
      return json({ error: "stage_not_available" }, 400);
    }
  }
  if (currency === obligationCurrency) {
    const balance = Number(obligationState.balance);
    if (amount > balance + 0.005) return json({ error: "amount_exceeds_balance" }, 400);
    if (paymentStage === "1st Payment") {
      const firstPaid = Number(obligationState.first_paid);
      const firstTarget = Number(obligationState.first_target);
      const totalPaid = Number(obligationState.total_paid);
      const totalExpected = Number(obligationState.total_expected);
      if (totalPaid > 0 && firstPaid >= firstTarget - 0.005) return json({ error: "stage_complete" }, 400);
      if (totalPaid > 0 && amount > (firstTarget - firstPaid) + 0.005) return json({ error: "invalid_stage_amount" }, 400);
      if (totalPaid <= 0 && amount > firstTarget + 0.005 && amount < totalExpected - 0.005) {
        return json({ error: "invalid_stage_amount" }, 400);
      }
    }
  }

  // Idempotency: a client-supplied key makes retries safe; otherwise mint one.
  const rawKey = String(body.idempotencyKey ?? "").trim();
  const idempotencyKey = /^[A-Za-z0-9-]{8,48}$/.test(rawKey) ? rawKey : crypto.randomUUID();
  const externalReference = `AOH-${idempotencyKey}`.toUpperCase().slice(0, 64);

  // A retried request returns the original attempt rather than charging twice.
  const existing = await rest<SubmissionRow[]>(
    `payment_submissions?select=${SELECT_COLUMNS}&external_reference=eq.${encodeURIComponent(externalReference)}&limit=1`,
  );
  if (Array.isArray(existing) && existing[0]) {
    if (existing[0].student_id !== user.id) return json({ error: "forbidden" }, 403);
    return json({ ok: true, duplicate: true, payment: publicView(existing[0]) });
  }

  const channelRows = await rest<Array<{ id: string }>>(
    `payment_channels?select=id&provider=eq.${provider}&active=eq.true&order=sort.asc&limit=1`,
  );
  const channelId = Array.isArray(channelRows) ? channelRows[0]?.id ?? null : null;
  if (!channelId) return json({ error: "channel_not_found" }, 400);
  const allowedChannels = Array.isArray(obligation.allowed_channel_ids) ? obligation.allowed_channel_ids : [];
  if (!allowedChannels.includes(channelId)) return json({ error: "channel_not_allowed" }, 400);

  const today = new Date().toISOString().slice(0, 10);
  const inserted = await rest<SubmissionRow[]>(`payment_submissions?select=${SELECT_COLUMNS}`, {
    method: "POST",
    body: JSON.stringify({
      student_id: user.id,
      channel_id: channelId,
      provider,
      amount,
      currency,
      category,
      revenue_stream: revenueStream,
      payer_phone: nsn ? `231${nsn}` : "",
      transaction_reference: externalReference,
      external_reference: externalReference,
      paid_on: today,
      note:
        provider === "stripe"
          ? "Card payment initiated online (Stripe)."
          : "Mobile money collection initiated online.",
      status: "pending",
      provider_status: "PENDING",
      initiated_online: true,
      obligation_id: obligationId,
      category_id: obligation.category_id,
      payment_stage: paymentStage,
      invoice_id: invoiceId,
      programme_names: obligation.programme_names ?? "",
      activity: obligation.activity ?? "",
    }),
  });
  const row = Array.isArray(inserted) ? inserted[0] : null;
  if (!row) return json({ error: "submission_failed" }, 500);

  const result =
    provider === "mtn_momo"
      ? await initiateMtn({ amount, currency: currency as "USD" | "LRD", msisdn: nsn as string, externalID: externalReference })
      : provider === "orange_money"
        ? await initiateOrange({ amount, currency: currency as "USD" | "LRD", msisdn: nsn as string, externalID: externalReference })
        : await initiateStripe({ amount, currency: "USD", externalID: externalReference });

  if (!result.ok) {
    // A transport failure (no HTTP answer) leaves the outcome unknown: the
    // wallet may still have been prompted, so it is recorded as pending with a
    // diagnostic rather than as a failed payment. A provider rejection is a
    // real failure.
    const unknownOutcome = result.httpStatus === 0;
    await patchSubmission(row.id, {
      provider_status: unknownOutcome ? "PENDING" : "FAILED",
      provider_status_checked_at: new Date().toISOString(),
      provider_error: result.error,
    });
    return json(
      {
        ok: false,
        error:
          result.error === "orange_rail_not_configured"
            ? "orange_unavailable"
            : result.error === "stripe_rail_not_configured"
              ? "stripe_unavailable"
              : "payment_failed",
        detail: result.error,
        payment: publicView({
          ...row,
          provider_status: unknownOutcome ? "PENDING" : "FAILED",
          provider_error: result.error,
        }),
      },
      result.httpStatus === 0 ? 502 : 200,
    );
  }

  const patch: Record<string, unknown> = {
    provider_status: result.status ?? (result.outcome === "pending" ? "PENDING" : "SUCCESSFUL"),
    provider_status_checked_at: new Date().toISOString(),
    provider_reference_id: result.referenceId,
    provider_error: null,
  };
  if (provider === "stripe" && result.checkoutUrl) patch.checkout_url = result.checkoutUrl;

  // Never trust the collection response alone: re-read the outcome from the
  // provider, and only then mark it verified. Finance still confirms the money.
  if (result.outcome === "successful" && result.referenceId && provider === "mtn_momo") {
    const verdict = await mtnStatus(result.referenceId);
    if (verdict.ok && verdict.status === "SUCCESSFUL") {
      if (result.grossAmount != null && verdict.grossAmount != null && Math.abs(result.grossAmount - verdict.grossAmount) > 0.01) {
        patch.provider_error = `amount_mismatch_${result.grossAmount}_${verdict.grossAmount}`;
        patch.provider_status = "SUCCESSFUL";
        patch.provider_verified = false;
      } else {
        patch.provider_verified = true;
        patch.provider_verified_at = new Date().toISOString();
      }
    } else if (verdict.ok && verdict.status && verdict.status !== "SUCCESSFUL") {
      // The provider changed its answer; trust its latest state, not the
      // original 200.
      patch.provider_status = verdict.status;
      patch.provider_error = `provider_reports_${verdict.status.toLowerCase()}`;
    } else {
      // The status check itself failed. Keep the provider's SUCCESSFUL answer
      // but leave provider_verified false so finance checks before posting.
      patch.provider_error = verdict.error ?? "status_check_failed";
    }
  }

  // Cards: only Stripe's own API may mark the intent verified, and only for the
  // exact amount we asked for. Without STRIPE_SECRET_KEY the payment stays
  // unverified even if the rail answered `succeeded`.
  if (provider === "stripe") {
    patch.provider_verified = false;
    if (result.referenceId && STRIPE_SECRET_KEY) {
      const verdict = await stripeVerify(result.referenceId, Math.round(amount * 100));
      if (verdict.ok && verdict.status === "succeeded" && verdict.amountMatch) {
        patch.provider_status = "SUCCEEDED";
        patch.provider_verified = true;
        patch.provider_verified_at = new Date().toISOString();
      } else if (verdict.ok && verdict.status === "succeeded") {
        patch.provider_error = "stripe_amount_or_currency_mismatch";
      } else if (verdict.error) {
        // Keep whatever the rail said, but record why it is unverified.
        patch.provider_error = verdict.error;
      }
    }
  }

  await patchSubmission(row.id, patch);

  const finalRow: SubmissionRow = { ...row, ...(patch as Partial<SubmissionRow>) };
  return json({ ok: true, payment: publicView(finalRow) });
});

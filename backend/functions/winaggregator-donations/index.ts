/**
 * AFRICA OF HOPE — public incoming donations (MTN MoMo, Orange Money, Stripe).
 *
 * Endpoint: POST /functions/v1/winaggregator-donations   (no JWT: donors are
 * the public, not portal users). Read-only GET returns active campaigns.
 *
 * This function only ever COLLECTS money in. It has no withdrawal, transfer,
 * payout, refund, salary or vendor path, and must never grow one: outgoing
 * disbursements stay in the WinAggregator dashboard.
 *
 * Body:
 *   { action: "initiate", donorName, donorEmail, donorPhone?, anonymous?,
 *     campaignSlug?, purpose, amount, currency, provider, idempotencyKey }
 *   { action: "status", reference }
 *
 * Provider contract (see backend/README-winaggregator.md):
 *   MTN     POST /api/v1/collection           (company_name + secret_string)
 *   Orange  gated: needs WINAGGREGATOR_ORANGE_BASE + WINLIB_API_KEY
 *   Stripe  gated: needs WINAGGREGATOR_STRIPE_BASE + WINLIB_API_KEY; verified
 *           with Stripe's own GET /v1/payment_intents/{id} when
 *           STRIPE_SECRET_KEY is set
 * Neither of the two gated rails is attempted until an operator supplies a
 * provider-confirmed endpoint, so no guessed path is ever called.
 *
 * A donation is recorded `pending` here. It is never marked paid on an API
 * response alone, and finance confirms it through review_donation, which also
 * issues the receipt. Knock notifications for verified events are sent by
 * winaggregator-webhook through the existing notifications pulse.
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

const ALLOWED_ORIGINS = (Deno.env.get("DONATION_ALLOWED_ORIGINS") ??
  "https://www.africaofhopelr.org,https://africaofhopelr.org")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

type Provider = "mtn_momo" | "orange_money" | "stripe";

const PROVIDER_LABEL: Record<Provider, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  stripe: "Card (Stripe)",
};

const PROVIDER_CURRENCIES: Record<Provider, ReadonlyArray<"USD" | "LRD">> = {
  mtn_momo: ["LRD", "USD"],
  orange_money: ["LRD"],
  stripe: ["USD"],
};

/** Incoming categories only. Each maps to the reporting stream it belongs to. */
const PURPOSES: Record<string, "donation" | "sponsorship" | "other_revenue"> = {
  "General donation": "donation",
  "Project donation": "donation",
  Scholarship: "donation",
  "Student sponsorship": "sponsorship",
  "Institutional development": "donation",
  "Medical and rehabilitation": "donation",
  "Agricultural and community development": "donation",
  "Other fundraising": "donation",
  "Service fee": "other_revenue",
  "Programme participation": "other_revenue",
  "Other authorised revenue": "other_revenue",
};

const isMobileMoney = (p: Provider) => p === "mtn_momo" || p === "orange_money";

const providers = () => ({
  mtn_momo: Boolean(COMPANY && SECRET),
  orange_money: Boolean(ORANGE_BASE && WINLIB_API_KEY),
  stripe: Boolean(STRIPE_BASE && WINLIB_API_KEY),
});

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowed = ALLOWED_ORIGINS.includes(origin) || origin.startsWith("http://localhost:");
  return {
    "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(req) },
  });

/* ------------------------------------------------------------------- rest */

async function rest<T = unknown>(path: string, init: RequestInit = {}): Promise<T | null> {
  if (!SUPABASE_URL || !SERVICE_KEY) return null;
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
  if (!res.ok || !text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------- numbers */

function normalizeLiberianMsisdn(input: string): string | null {
  let digits = input.trim().replace(/[\s()\-.]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("231")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return /^\d{9}$/.test(digits) ? digits : null;
}

function providerAcceptsMsisdn(provider: Provider, nsn: string): boolean {
  if (provider === "mtn_momo") return nsn.startsWith("55") || nsn.startsWith("88");
  if (provider === "orange_money") return nsn.startsWith("77");
  return false;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/* ------------------------------------------------------------- adapters */

interface ProviderResult {
  ok: boolean;
  outcome: "pending" | "successful" | "failed";
  referenceId: string | null;
  status: string | null;
  grossAmount: number | null;
  error: string | null;
  httpStatus: number;
  checkoutUrl?: string | null;
}

async function initiateMtn(p: { amount: number; currency: string; msisdn: string; externalID: string }): Promise<ProviderResult> {
  if (!COMPANY || !SECRET) {
    return { ok: false, outcome: "failed", referenceId: null, status: null, grossAmount: null, error: "provider_not_configured", httpStatus: 503 };
  }
  try {
    const res = await fetch(`${API_BASE}/api/v1/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        company_name: COMPANY,
        secret_string: SECRET,
        amount: p.amount.toFixed(2),
        currency: p.currency,
        externalID: p.externalID,
        msisdn: `231${p.msisdn}`,
      }),
      signal: AbortSignal.timeout(100000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return { ok: false, outcome: "failed", referenceId: null, status: null, grossAmount: null, error: `provider_unreadable_${res.status}`, httpStatus: res.status };
    }
    const status = String(body.transaction_status ?? "").toUpperCase() || null;
    const referenceId = body.reference_id == null ? null : String(body.reference_id);
    if (res.status === 202 || status === "PENDING") {
      return { ok: true, outcome: "pending", referenceId, status: "PENDING", grossAmount: num(body.gross_amount), error: null, httpStatus: res.status };
    }
    if (res.ok && status === "SUCCESSFUL") {
      return { ok: true, outcome: "successful", referenceId, status, grossAmount: num(body.gross_amount), error: null, httpStatus: res.status };
    }
    const detail = body.detail as Record<string, unknown> | string | undefined;
    const message =
      typeof detail === "string" ? detail
        : detail && typeof detail === "object" && detail.message ? String(detail.message)
          : `provider_${res.status}`;
    return { ok: false, outcome: "failed", referenceId, status, grossAmount: null, error: message.slice(0, 300), httpStatus: res.status };
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    return { ok: false, outcome: "failed", referenceId: null, status: null, grossAmount: null, error: name === "TimeoutError" ? "provider_timeout" : `provider_unreachable:${name}`, httpStatus: 0 };
  }
}

async function initiateGated(
  rail: "orange" | "stripe",
  base: string,
  p: { amount: number; currency: string; msisdn?: string; externalID: string },
): Promise<ProviderResult> {
  if (!base || !WINLIB_API_KEY) {
    return { ok: false, outcome: "failed", referenceId: null, status: null, grossAmount: null, error: `${rail}_rail_not_configured`, httpStatus: 503 };
  }
  try {
    const isStripe = rail === "stripe";
    const res = await fetch(`${base}/api/v1/${rail}/payments`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WINLIB_API_KEY}`,
        "Idempotency-Key": p.externalID,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(
        isStripe
          ? { amount: Math.round(p.amount * 100), currency: p.currency, external_id: p.externalID }
          : { amount: p.amount, currency: p.currency, phone: `231${p.msisdn ?? ""}`, external_id: p.externalID },
      ),
      signal: AbortSignal.timeout(30000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const status = String(body?.status ?? body?.transaction_status ?? "").toUpperCase() || null;
    const referenceId =
      body?.reference_id == null && body?.payment_intent == null && body?.id == null
        ? null
        : String(body.reference_id ?? body.payment_intent ?? body.id);
    if (res.ok) {
      const succeeded = status === "SUCCEEDED" || status === "SUCCESSFUL";
      return {
        ok: true,
        outcome: isStripe && !succeeded ? "pending" : succeeded ? "successful" : "pending",
        referenceId,
        status: status ?? "PENDING",
        grossAmount: num(body?.amount) == null ? p.amount : isStripe ? (num(body?.amount) as number) / 100 : (num(body?.amount) as number),
        error: null,
        httpStatus: res.status,
        checkoutUrl: typeof body?.checkout_url === "string" ? body.checkout_url : typeof body?.url === "string" ? body.url : null,
      };
    }
    return {
      ok: false, outcome: "failed", referenceId, status, grossAmount: null,
      error: `${rail}_${res.status}${body?.message ? `: ${String(body.message).slice(0, 120)}` : ""}`,
      httpStatus: res.status,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    return { ok: false, outcome: "failed", referenceId: null, status: null, grossAmount: null, error: `${rail}_unreachable:${name}`, httpStatus: 0 };
  }
}

async function mtnStatus(referenceId: string): Promise<{ ok: boolean; status: string | null; grossAmount: number | null; error: string | null }> {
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
      grossAmount: num(body.gross_amount),
      error: null,
    };
  } catch (error) {
    return { ok: false, status: null, grossAmount: null, error: `status_unreachable:${error instanceof Error ? error.name : "error"}` };
  }
}

async function stripeVerify(paymentIntentId: string, expectedMinor: number) {
  if (!STRIPE_SECRET_KEY) return { ok: false, status: null, error: "stripe_verification_not_configured", amountMatch: false };
  try {
    const res = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
      headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}`, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body) return { ok: false, status: null, error: `stripe_status_${res.status}`, amountMatch: false };
    const received = num(body.amount_received) ?? num(body.amount);
    return {
      ok: true,
      status: String(body.status ?? "").toLowerCase() || null,
      error: null,
      amountMatch: received != null && Math.abs(received - expectedMinor) < 1 && String(body.currency ?? "").toLowerCase() === "usd",
    };
  } catch (error) {
    return { ok: false, status: null, error: `stripe_status_unreachable:${error instanceof Error ? error.name : "error"}`, amountMatch: false };
  }
}

/* --------------------------------------------------------------- records */

interface DonationRow {
  id: string;
  donor_name: string;
  donor_email: string;
  anonymous: boolean;
  campaign_id: string | null;
  purpose: string;
  revenue_stream: string;
  amount: number;
  currency: "USD" | "LRD";
  provider: Provider;
  external_reference: string;
  provider_reference_id: string | null;
  provider_status: string;
  provider_error: string | null;
  provider_verified: boolean;
  checkout_url: string | null;
  status: string;
  receipt_number: string | null;
  created_at: string;
}

const COLUMNS =
  "id,donor_name,donor_email,anonymous,campaign_id,purpose,revenue_stream,amount,currency,provider,external_reference,provider_reference_id,provider_status,provider_error,provider_verified,checkout_url,status,receipt_number,created_at";

const stateOf = (row: DonationRow): "pending" | "successful" | "failed" => {
  const p = (row.provider_status ?? "").toUpperCase();
  if (p === "SUCCESSFUL" || p === "SUCCEEDED") return "successful";
  if (["FAILED", "EXPIRED", "CANCELED"].includes(p)) return "failed";
  return "pending";
};

function publicView(row: DonationRow, campaignTitle: string | null) {
  const state = stateOf(row);
  return {
    id: row.id,
    reference: row.external_reference,
    provider: row.provider,
    providerLabel: PROVIDER_LABEL[row.provider],
    amount: row.amount,
    currency: row.currency,
    purpose: row.purpose,
    campaign: campaignTitle,
    state,
    providerStatus: row.provider_status,
    providerVerified: row.provider_verified,
    providerError: row.provider_error,
    checkoutUrl: row.checkout_url,
    receiptNumber: row.receipt_number,
    confirmed: row.status === "confirmed",
    rejected: row.status === "rejected",
    message:
      row.status === "confirmed"
        ? `Thank you. Your gift is confirmed${row.receipt_number ? ` — receipt ${row.receipt_number}` : ""}.`
        : row.status === "rejected"
          ? "The finance office could not match this gift to a received payment. Please contact the office."
          : state === "successful"
            ? "The provider confirms your gift. Finance will post it and email your receipt shortly."
            : state === "failed"
              ? "This payment did not complete, so nothing was charged to the school."
              : row.provider === "stripe"
                ? "Complete the card payment in the secure checkout to finish your gift."
                : "Approve the prompt on your phone to complete your gift.",
  };
}

async function campaignTitleFor(campaignId: string | null): Promise<string | null> {
  if (!campaignId) return null;
  const rows = await rest<Array<{ title: string }>>(
    `donation_campaigns?select=title&id=eq.${encodeURIComponent(campaignId)}&limit=1`,
  );
  return Array.isArray(rows) ? rows[0]?.title ?? null : null;
}

async function patchDonation(id: string, patch: Record<string, unknown>) {
  await rest(`donations?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
  });
}

/* --------------------------------------------------------------- handler */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });

  if (req.method === "GET") {
    const campaigns = await rest<Array<Record<string, unknown>>>(
      "donation_campaigns?select=id,slug,title,summary,purpose,goal_amount,currency,sort&active=eq.true&order=sort.asc",
    );
    return json(req, {
      ok: true,
      service: "winaggregator-donations",
      method: "POST",
      providers: providers(),
      campaigns: Array.isArray(campaigns) ? campaigns : [],
    });
  }
  if (req.method !== "POST") return json(req, { error: "method_not_allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json(req, { error: "not_configured" }, 503);

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not_object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json(req, { error: "invalid_json" }, 400);
  }

  const action = String(body.action ?? "initiate");

  /* ------------------------------------------------------------- status */
  if (action === "status") {
    const reference = String(body.reference ?? "").trim().toUpperCase();
    if (!/^AOH-[A-Z0-9-]{8,60}$/.test(reference)) return json(req, { error: "reference_required" }, 400);
    const rows = await rest<DonationRow[]>(
      `donations?select=${COLUMNS}&external_reference=eq.${encodeURIComponent(reference)}&limit=1`,
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json(req, { error: "donation_not_found" }, 404);

    let next = row;
    const reference_id = row.provider_reference_id;
    if (reference_id && row.provider === "mtn_momo") {
      const verdict = await mtnStatus(reference_id);
      if (verdict.ok && verdict.status) {
        const patch: Record<string, unknown> = {
          provider_status: verdict.status,
          provider_status_checked_at: new Date().toISOString(),
        };
        if (verdict.status === "SUCCESSFUL") {
          patch.provider_verified = true;
          patch.provider_verified_at = new Date().toISOString();
          patch.provider_error = null;
        } else if (["FAILED", "EXPIRED"].includes(verdict.status)) {
          patch.provider_error = `provider_reports_${verdict.status.toLowerCase()}`;
        }
        await patchDonation(row.id, patch);
        next = { ...row, ...(patch as Partial<DonationRow>) };
      }
    } else if (reference_id && row.provider === "stripe") {
      const verdict = await stripeVerify(reference_id, Math.round(row.amount * 100));
      if (verdict.ok && verdict.status) {
        const patch: Record<string, unknown> = {
          provider_status: verdict.status.toUpperCase(),
          provider_status_checked_at: new Date().toISOString(),
        };
        if (verdict.status === "succeeded" && verdict.amountMatch) {
          patch.provider_verified = true;
          patch.provider_verified_at = new Date().toISOString();
          patch.provider_error = null;
        } else if (verdict.status === "succeeded") {
          patch.provider_error = "stripe_amount_or_currency_mismatch";
        }
        await patchDonation(row.id, patch);
        next = { ...row, ...(patch as Partial<DonationRow>) };
      }
    }
    return json(req, { ok: true, donation: publicView(next, await campaignTitleFor(next.campaign_id)) });
  }

  /* ----------------------------------------------------------- initiate */
  const provider = String(body.provider ?? "").trim() as Provider;
  if (!["mtn_momo", "orange_money", "stripe"].includes(provider)) {
    return json(req, { error: "invalid_provider" }, 400);
  }
  if (provider === "orange_money" && !providers().orange_money) {
    return json(req, { error: "orange_unavailable", message: "Orange Money online giving is not enabled yet. Use the published Orange number and contact the office.", providers: providers() }, 503);
  }
  if (provider === "stripe" && !providers().stripe) {
    return json(req, { error: "stripe_unavailable", message: "Card giving is not enabled yet. Use MTN or Orange Money.", providers: providers() }, 503);
  }
  if (provider === "mtn_momo" && !providers().mtn_momo) {
    return json(req, { error: "provider_not_configured" }, 503);
  }

  const purpose = String(body.purpose ?? "General donation").trim();
  const stream = PURPOSES[purpose];
  if (!stream) return json(req, { error: "invalid_purpose" }, 400);

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount < 1 || amount > 50000) return json(req, { error: "invalid_amount" }, 400);

  const currency = String(body.currency ?? (provider === "stripe" ? "USD" : "LRD")).toUpperCase();
  if (!PROVIDER_CURRENCIES[provider].includes(currency as "USD" | "LRD")) {
    return json(req, { error: "currency_not_supported_by_provider", provider, currency }, 400);
  }

  const donorName = String(body.donorName ?? "").trim();
  if (donorName.length < 2 || donorName.length > 80) return json(req, { error: "invalid_donor_name" }, 400);
  const donorEmail = String(body.donorEmail ?? "").trim().toLowerCase();
  if (donorEmail.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(donorEmail)) {
    return json(req, { error: "invalid_donor_email" }, 400);
  }
  const anonymous = body.anonymous === true;

  let nsn: string | null = null;
  if (isMobileMoney(provider)) {
    nsn = normalizeLiberianMsisdn(String(body.donorPhone ?? ""));
    if (!nsn) return json(req, { error: "invalid_phone", provider }, 400);
    if (!providerAcceptsMsisdn(provider, nsn)) return json(req, { error: "phone_provider_mismatch", provider }, 400);
  }

  // Campaigns are optional; an inactive or unknown one is rejected rather than
  // silently dropped, so reporting stays truthful.
  let campaignId: string | null = null;
  const campaignSlug = String(body.campaignSlug ?? "").trim();
  if (campaignSlug) {
    const rows = await rest<Array<{ id: string }>>(
      `donation_campaigns?select=id&slug=eq.${encodeURIComponent(campaignSlug)}&active=eq.true&limit=1`,
    );
    campaignId = Array.isArray(rows) ? rows[0]?.id ?? null : null;
    if (!campaignId) return json(req, { error: "campaign_not_found" }, 400);
  }

  const rawKey = String(body.idempotencyKey ?? "").trim();
  if (!/^[A-Za-z0-9-]{8,48}$/.test(rawKey)) return json(req, { error: "idempotency_key_required" }, 400);
  const externalReference = `AOH-${rawKey}`.toUpperCase().slice(0, 64);

  const existing = await rest<DonationRow[]>(
    `donations?select=${COLUMNS}&external_reference=eq.${encodeURIComponent(externalReference)}&limit=1`,
  );
  if (Array.isArray(existing) && existing[0]) {
    if (existing[0].donor_email !== donorEmail) return json(req, { error: "duplicate_reference" }, 409);
    return json(req, { ok: true, duplicate: true, donation: publicView(existing[0], await campaignTitleFor(existing[0].campaign_id)) });
  }

  const inserted = await rest<DonationRow[]>(`donations?select=${COLUMNS}`, {
    method: "POST",
    body: JSON.stringify({
      donor_name: donorName,
      donor_email: donorEmail,
      donor_phone: nsn ? `231${nsn}` : "",
      anonymous,
      campaign_id: campaignId,
      purpose,
      revenue_stream: stream,
      amount,
      currency,
      provider,
      external_reference: externalReference,
      provider_status: "PENDING",
      status: "pending",
      paid_on: new Date().toISOString().slice(0, 10),
    }),
  });
  const row = Array.isArray(inserted) ? inserted[0] : null;
  if (!row) return json(req, { error: "donation_not_recorded" }, 500);

  const result =
    provider === "mtn_momo"
      ? await initiateMtn({ amount, currency, msisdn: nsn as string, externalID: externalReference })
      : await initiateGated(
        provider === "orange_money" ? "orange" : "stripe",
        provider === "orange_money" ? ORANGE_BASE : STRIPE_BASE,
        { amount, currency, msisdn: nsn ?? undefined, externalID: externalReference },
      );

  if (!result.ok) {
    const unknown = result.httpStatus === 0;
    await patchDonation(row.id, {
      provider_status: unknown ? "PENDING" : "FAILED",
      provider_status_checked_at: new Date().toISOString(),
      provider_error: result.error,
    });
    return json(
      req,
      {
        ok: false,
        error: unknown ? "payment_unknown" : "payment_failed",
        detail: result.error,
        donation: publicView(
          { ...row, provider_status: unknown ? "PENDING" : "FAILED", provider_error: result.error },
          await campaignTitleFor(campaignId),
        ),
      },
      unknown ? 502 : 200,
    );
  }

  const patch: Record<string, unknown> = {
    provider_status: result.status ?? (result.outcome === "pending" ? "PENDING" : "SUCCESSFUL"),
    provider_status_checked_at: new Date().toISOString(),
    provider_reference_id: result.referenceId,
    provider_error: null,
  };
  if (provider === "stripe" && result.checkoutUrl) patch.checkout_url = result.checkoutUrl;

  // Never trust the creation response alone.
  if (result.outcome === "successful" && result.referenceId && provider === "mtn_momo") {
    const verdict = await mtnStatus(result.referenceId);
    if (verdict.ok && verdict.status === "SUCCESSFUL") {
      if (result.grossAmount != null && verdict.grossAmount != null && Math.abs(result.grossAmount - verdict.grossAmount) > 0.01) {
        patch.provider_error = `amount_mismatch_${result.grossAmount}_${verdict.grossAmount}`;
      } else {
        patch.provider_verified = true;
        patch.provider_verified_at = new Date().toISOString();
      }
    } else if (verdict.ok && verdict.status && verdict.status !== "SUCCESSFUL") {
      patch.provider_status = verdict.status;
      patch.provider_error = `provider_reports_${verdict.status.toLowerCase()}`;
    } else {
      patch.provider_error = verdict.error ?? "status_check_failed";
    }
  }
  if (provider === "stripe") {
    patch.provider_verified = false;
    if (result.referenceId && STRIPE_SECRET_KEY) {
      const verdict = await stripeVerify(result.referenceId, Math.round(amount * 100));
      if (verdict.ok && verdict.status === "succeeded" && verdict.amountMatch) {
        patch.provider_verified = true;
        patch.provider_verified_at = new Date().toISOString();
        patch.provider_status = "SUCCEEDED";
      } else if (verdict.ok && verdict.status === "succeeded") {
        patch.provider_error = "stripe_amount_or_currency_mismatch";
      } else if (verdict.error) {
        patch.provider_error = verdict.error;
      }
    }
  }

  await patchDonation(row.id, patch);
  return json(req, {
    ok: true,
    donation: publicView({ ...row, ...(patch as Partial<DonationRow>) }, await campaignTitleFor(campaignId)),
  });
});

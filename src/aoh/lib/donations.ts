import { supabase } from "../integrations/supabase/client.ts";
import type { PaymentCurrency, PaymentProvider } from "./payments.ts";
import { explainPaymentError } from "./payments.ts";

/**
 * Incoming gifts and other institutional revenue.
 *
 * Every function here collects money in. There is deliberately no outgoing
 * counterpart (no payout, transfer, refund or withdrawal): the site is a
 * collections platform and disbursements stay in the WinAggregator dashboard.
 */

export type DonationStream = "donation" | "sponsorship" | "other_revenue";

export const DONATION_PURPOSES: ReadonlyArray<{ value: string; stream: DonationStream }> = [
  { value: "General donation", stream: "donation" },
  { value: "Project donation", stream: "donation" },
  { value: "Scholarship", stream: "donation" },
  { value: "Student sponsorship", stream: "sponsorship" },
  { value: "Institutional development", stream: "donation" },
  { value: "Medical and rehabilitation", stream: "donation" },
  { value: "Agricultural and community development", stream: "donation" },
  { value: "Other fundraising", stream: "donation" },
  { value: "Service fee", stream: "other_revenue" },
  { value: "Programme participation", stream: "other_revenue" },
  { value: "Other authorised revenue", stream: "other_revenue" },
];

/** Purposes the public giving page offers (institutional revenue is not public). */
export const PUBLIC_DONATION_PURPOSES = DONATION_PURPOSES.filter((p) => p.stream !== "other_revenue");

export interface DonationCampaign {
  id: string;
  slug: string;
  title: string;
  summary: string;
  purpose: string;
  goalAmount: number | null;
  currency: PaymentCurrency;
  sort: number;
}

export type DonationState = "pending" | "successful" | "failed";

export interface OnlineDonation {
  id: string;
  reference: string;
  provider: PaymentProvider;
  providerLabel: string;
  amount: number;
  currency: PaymentCurrency;
  purpose: string;
  campaign: string | null;
  state: DonationState;
  providerStatus: string | null;
  providerVerified: boolean;
  providerError: string | null;
  checkoutUrl: string | null;
  receiptNumber: string | null;
  confirmed: boolean;
  rejected: boolean;
  message: string;
}

export interface DonationRecord {
  id: string;
  donorName: string;
  donorEmail: string;
  anonymous: boolean;
  campaignId: string | null;
  campaignTitle: string | null;
  purpose: string;
  revenueStream: DonationStream;
  amount: number;
  currency: PaymentCurrency;
  provider: PaymentProvider;
  externalReference: string;
  providerStatus: string | null;
  providerVerified: boolean;
  providerError: string;
  checkoutUrl: string | null;
  status: "pending" | "confirmed" | "rejected";
  receiptNumber: string | null;
  reviewNote: string;
  paidOn: string;
  createdAt: string;
}

interface CampaignRow {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  purpose: string | null;
  goal_amount: number | null;
  currency: PaymentCurrency;
  sort: number;
}

interface DonationRow {
  id: string;
  donor_name: string;
  donor_email: string;
  anonymous: boolean;
  campaign_id: string | null;
  purpose: string;
  revenue_stream: DonationStream;
  amount: number;
  currency: PaymentCurrency;
  provider: PaymentProvider;
  external_reference: string;
  provider_status: string | null;
  provider_verified: boolean;
  provider_error: string | null;
  checkout_url: string | null;
  status: "pending" | "confirmed" | "rejected";
  receipt_number: string | null;
  review_note: string | null;
  paid_on: string;
  created_at: string;
}

export function mapDonationRow(row: DonationRow, campaignTitle: string | null = null): DonationRecord {
  return {
    id: row.id,
    donorName: row.anonymous ? "Anonymous donor" : row.donor_name,
    donorEmail: row.donor_email,
    anonymous: row.anonymous,
    campaignId: row.campaign_id,
    campaignTitle,
    purpose: row.purpose,
    revenueStream: row.revenue_stream,
    amount: row.amount,
    currency: row.currency,
    provider: row.provider,
    externalReference: row.external_reference,
    providerStatus: row.provider_status,
    providerVerified: row.provider_verified,
    providerError: row.provider_error ?? "",
    checkoutUrl: row.checkout_url,
    status: row.status,
    receiptNumber: row.receipt_number,
    reviewNote: row.review_note ?? "",
    paidOn: row.paid_on,
    createdAt: row.created_at,
  };
}

/** Donation-specific copy for the errors the review RPC and function raise. */
export function explainDonationError(message: string | null | undefined): string | null {
  if (!message) return null;
  if (message === "donation_not_pending") return "This gift was already reviewed.";
  if (message === "invalid_purpose") return "Choose what the gift is for.";
  if (message === "invalid_donor_name") return "Enter the name the receipt should show.";
  if (message === "invalid_donor_email") return "Enter a valid email so the receipt can be sent.";
  if (message === "idempotency_key_required") return "Reload the page and try again.";
  if (message === "campaign_not_found") return "That campaign has closed. Choose another one.";
  if (message === "donation_not_found") return "We could not find a gift with that reference.";
  if (message === "duplicate_reference") return "This gift was already started with a different email address.";
  return explainPaymentError({ message }) ?? message;
}

export type DonationsApiClient = typeof import("../integrations/supabase/client.ts")["supabase"];

export function newDonationKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `aoh-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDonationsApi(client: DonationsApiClient) {
  async function campaigns(): Promise<DonationCampaign[]> {
    const { data, error } = await client
      .from("donation_campaigns")
      .select("id,slug,title,summary,purpose,goal_amount,currency,sort")
      .eq("active", true)
      .order("sort", { ascending: true });
    if (error) throw new Error(explainDonationError(error.message) ?? error.message);
    return ((data ?? []) as CampaignRow[]).map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary ?? "",
      purpose: row.purpose ?? "General",
      goalAmount: row.goal_amount,
      currency: row.currency,
      sort: row.sort,
    }));
  }

  /** Starts a gift through the public Edge Function; the browser never sees a key. */
  async function initiate(input: {
    donorName: string;
    donorEmail: string;
    donorPhone?: string;
    anonymous?: boolean;
    campaignSlug?: string;
    purpose: string;
    amount: number;
    currency: PaymentCurrency;
    provider: PaymentProvider;
    idempotencyKey: string;
  }): Promise<OnlineDonation> {
    if (!(input.amount >= 1)) throw new Error("Enter the amount you want to give.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.donorEmail.trim())) {
      throw new Error("Enter a valid email so the receipt can be sent.");
    }
    const { data, error } = await client.functions.invoke("winaggregator-donations", {
      body: { action: "initiate", ...input },
    });
    if (error) throw new Error(await readFunctionError(error));
    const payload = data as { donation?: OnlineDonation; error?: string } | null;
    if (!payload?.donation) {
      throw new Error(explainDonationError(payload?.error) ?? "Your gift could not be started.");
    }
    return payload.donation;
  }

  /** Re-reads a gift by its public reference (the donor may have no account). */
  async function status(reference: string): Promise<OnlineDonation> {
    const { data, error } = await client.functions.invoke("winaggregator-donations", {
      body: { action: "status", reference },
    });
    if (error) throw new Error(await readFunctionError(error));
    const payload = data as { donation?: OnlineDonation; error?: string } | null;
    if (!payload?.donation) throw new Error(explainDonationError(payload?.error) ?? "That gift could not be found.");
    return payload.donation;
  }

  /** Finance: every gift, newest first, with its campaign title. */
  async function all(): Promise<DonationRecord[]> {
    const [{ data, error }, campaignList] = await Promise.all([
      client.from("donations").select("*").order("created_at", { ascending: false }),
      campaigns().catch(() => [] as DonationCampaign[]),
    ]);
    if (error) throw new Error(explainDonationError(error.message) ?? error.message);
    const titles = new Map(campaignList.map((c) => [c.id, c.title]));
    return ((data ?? []) as DonationRow[]).map((row) => mapDonationRow(row, row.campaign_id ? titles.get(row.campaign_id) ?? null : null));
  }

  /** Finance: confirm or reject a gift and issue its receipt. */
  async function review(
    donationId: string,
    decision: "confirm" | "reject",
    note: string,
  ): Promise<{ id: string; status: string; receipt_number: string | null }> {
    if (decision === "reject" && !note.trim()) {
      throw new Error("Add a note explaining the rejection before you submit it.");
    }
    const { data, error } = await client.rpc("review_donation", {
      p_donation_id: donationId,
      p_decision: decision,
      p_note: note,
    });
    if (error) throw new Error(explainDonationError(error.message) ?? error.message);
    return data as { id: string; status: string; receipt_number: string | null };
  }

  /**
   * Finance reports: the unified incoming-revenue view (student fees and gifts),
   * already scoped by row-level security.
   */
  async function report(): Promise<RevenueRow[]> {
    const { data, error } = await client
      .from("incoming_revenue")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(explainPaymentError(error) ?? error.message);
    return ((data ?? []) as RevenueRowRaw[]).map((row) => ({
      id: row.id,
      source: row.source,
      payerName: row.payer_name ?? "",
      purpose: row.purpose ?? "",
      stream: row.revenue_stream,
      amount: Number(row.amount),
      currency: row.currency,
      provider: row.provider,
      reference: row.external_reference ?? "",
      providerVerified: Boolean(row.provider_verified),
      status: row.status,
      receiptNumber: row.receipt_number,
      campaignTitle: row.campaign_title ?? null,
      createdAt: row.created_at,
    }));
  }

  return { campaigns, initiate, status, all, review, report };
}

export interface RevenueRow {
  id: string;
  source: string;
  payerName: string;
  purpose: string;
  stream: string;
  amount: number;
  currency: PaymentCurrency;
  provider: PaymentProvider;
  reference: string;
  providerVerified: boolean;
  status: string;
  receiptNumber: string | null;
  campaignTitle: string | null;
  createdAt: string;
}

interface RevenueRowRaw {
  id: string;
  source: string;
  payer_name: string | null;
  purpose: string | null;
  revenue_stream: string;
  amount: number;
  currency: PaymentCurrency;
  provider: PaymentProvider;
  external_reference: string | null;
  provider_verified: boolean;
  status: string;
  receipt_number: string | null;
  campaign_title: string | null;
  created_at: string;
}

async function readFunctionError(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === "function") {
    try {
      const parsed = (await context.json()) as { error?: string; message?: string } | null;
      const message = parsed?.message ?? parsed?.error;
      if (message) return explainDonationError(message) ?? message;
    } catch {
      /* fall through */
    }
  }
  const fallback = error instanceof Error ? error.message : String(error);
  return /failed to send|network|fetch/i.test(fallback)
    ? "The giving service could not be reached. Check your connection and try again."
    : fallback;
}

/** CSV of report rows, for the finance office's own records. */
export function revenueCsv(rows: RevenueRow[]): string {
  const header = [
    "date", "source", "payer", "purpose", "campaign", "stream", "amount", "currency",
    "provider", "reference", "provider_verified", "status", "receipt",
  ];
  const cell = (value: unknown) => {
    const text = value == null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    header.join(","),
    ...rows.map((r) => [
      r.createdAt.slice(0, 10), r.source, r.payerName, r.purpose, r.campaignTitle ?? "", r.stream,
      r.amount, r.currency, r.provider, r.reference,
      r.providerVerified ? "yes" : "no", r.status, r.receiptNumber ?? "",
    ].map(cell).join(",")),
  ].join("\n");
}

export const donationsApi = createDonationsApi(supabase);

import { supabase } from "../integrations/supabase/client.ts";

export type PaymentProvider = "mtn_momo" | "orange_money" | "stripe";

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProvider, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  stripe: "Card (Stripe)",
};

/** Mobile money rails need a wallet number; the card rail does not. */
export const MOBILE_MONEY_PROVIDERS: ReadonlyArray<PaymentProvider> = ["mtn_momo", "orange_money"];

export const isMobileMoneyProvider = (provider: PaymentProvider): boolean =>
  MOBILE_MONEY_PROVIDERS.includes(provider);

/** Currencies each rail collects in: mobile money in LRD or USD, Stripe cards in USD. */
export const PROVIDER_CURRENCIES: Record<PaymentProvider, ReadonlyArray<PaymentCurrency>> = {
  mtn_momo: ["LRD", "USD"],
  orange_money: ["LRD", "USD"],
  stripe: ["USD"],
};

/** The currency to preselect for a rail, and the only one when it has one. */
export const defaultCurrencyFor = (provider: PaymentProvider): PaymentCurrency =>
  PROVIDER_CURRENCIES[provider][0];

/** Approved student fees and contributions only. Tuition is free. */
export const STUDENT_FEE_CATEGORIES = [
  "Registration Fee",
  "Dinner Fee",
  "Graduation Fee",
  "Internship/Practical Fee",
  "Other Admin-Approved Fees",
] as const;

export type PaymentCurrency = "USD" | "LRD";
export type PaymentSubmissionStatus = "pending" | "confirmed" | "rejected";
export type PaymentReviewDecision = "confirm" | "reject";

export interface PaymentChannel {
  id: string;
  provider: PaymentProvider;
  label: string;
  accountName: string;
  accountNumber: string;
  instructions: string;
  active: boolean;
  sort: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentChannelInput {
  provider: PaymentProvider;
  label: string;
  accountName: string;
  accountNumber: string;
  instructions?: string;
  active?: boolean;
  sort?: number;
}

export interface PaymentSubmission {
  id: string;
  studentId: string;
  channelId: string | null;
  provider: PaymentProvider;
  amount: number;
  currency: PaymentCurrency;
  category: string;
  payerPhone: string;
  transactionReference: string;
  paidOn: string;
  note: string;
  status: PaymentSubmissionStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  feeTransactionId: string | null;
  receiptNumber: string | null;
  /** USD amount actually posted to fee_transactions. Equals `amount` for USD submissions; for LRD submissions it's the reviewer-supplied conversion, set only once confirmed. */
  ledgerAmountUsd: number | null;
  /** Merchant reference sent to the mobile money provider for an online collection; also its idempotency key. */
  externalReference: string | null;
  /** Latest provider-reported state: PENDING, QUEUED, SUCCEEDED, FAILED, etc. */
  providerStatus: string | null;
  providerError: string;
  /** True when a provider status check or signed callback confirmed the money. Finance still confirms the submission. */
  providerVerified: boolean;
  /** True when the school pushed the charge to the wallet instead of the student reporting it. */
  initiatedOnline: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OnlinePaymentState = "pending" | "successful" | "failed";

export interface OnlinePayment {
  id: string;
  provider: PaymentProvider;
  providerLabel: string;
  obligationId?: string;
  paymentStage?: string;
  amount: number;
  currency: PaymentCurrency;
  reference: string;
  providerReference: string | null;
  providerStatus: string | null;
  providerVerified: boolean;
  providerError: string | null;
  /** Hosted card checkout the payer must open (Stripe only). */
  checkoutUrl: string | null;
  submissionStatus: PaymentSubmissionStatus;
  state: OnlinePaymentState;
  message: string;
}

export interface SubmitPaymentInput {
  channelId: string;
  obligationId: string;
  paymentStage: "1st Payment" | "2nd Payment";
  invoiceId?: string | null;
  amount: number;
  currency: PaymentCurrency;
  category: string;
  payerPhone: string;
  transactionReference: string;
  paidOn: string;
  note?: string;
}

export type PaymentsApiClient = typeof import("../integrations/supabase/client.ts")["supabase"];
type ChannelsQuery = ReturnType<ReturnType<PaymentsApiClient["from"]>["select"]>;
type SubmissionsQuery = ReturnType<ReturnType<PaymentsApiClient["from"]>["select"]>;

interface PaymentChannelRow {
  id: string;
  provider: PaymentProvider;
  label: string;
  account_name: string;
  account_number: string;
  instructions: string | null;
  active: boolean;
  sort: number;
  created_at: string;
  updated_at: string;
}

interface PaymentSubmissionRow {
  id: string;
  student_id: string;
  channel_id: string | null;
  provider: PaymentProvider;
  amount: number;
  currency: PaymentCurrency;
  category: string;
  payer_phone: string;
  transaction_reference: string;
  paid_on: string;
  note: string | null;
  status: PaymentSubmissionStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  fee_transaction_id: string | null;
  receipt_number: string | null;
  ledger_amount_usd: number | null;
  external_reference: string | null;
  provider_status: string | null;
  provider_error: string | null;
  provider_verified: boolean;
  initiated_online: boolean;
  created_at: string;
  updated_at: string;
}

export function mapChannelRow(row: PaymentChannelRow): PaymentChannel {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    accountName: row.account_name,
    accountNumber: row.account_number,
    instructions: row.instructions ?? "",
    active: row.active,
    sort: row.sort,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSubmissionRow(row: PaymentSubmissionRow): PaymentSubmission {
  return {
    id: row.id,
    studentId: row.student_id,
    channelId: row.channel_id,
    provider: row.provider,
    amount: row.amount,
    currency: row.currency,
    category: row.category,
    payerPhone: row.payer_phone,
    transactionReference: row.transaction_reference,
    paidOn: row.paid_on,
    note: row.note ?? "",
    status: row.status,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note ?? "",
    feeTransactionId: row.fee_transaction_id,
    receiptNumber: row.receipt_number,
    ledgerAmountUsd: row.ledger_amount_usd,
    externalReference: row.external_reference ?? null,
    providerStatus: row.provider_status ?? null,
    providerError: row.provider_error ?? "",
    providerVerified: row.provider_verified ?? false,
    initiatedOnline: row.initiated_online ?? false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Translates a Supabase/Postgres/RPC error into actionable UI copy. */
export function explainPaymentError(error: { message: string; code?: string } | null): string | null {
  if (!error) return null;
  if (/does not exist|schema cache|could not find/i.test(error.message)) {
    return "Payments are not set up yet. Apply the latest database migration, then refresh this page.";
  }
  if (error.message === "payment_reference_used") {
    return "This transaction ID has already been used for a payment. Double-check the number from your mobile money message, or contact the finance office.";
  }
  if (error.message === "obligation_required" || error.message === "stage_required") {
    return "Choose which fee and which payment stage you are paying.";
  }
  if (error.message === "obligation_not_found" || error.message === "obligation_not_active") {
    return "This fee is not available on your account. Refresh the page and try again.";
  }
  if (error.message === "obligation_already_paid") return "This fee is already paid in full.";
  if (error.message === "first_payment_required") return "Pay the 1st Payment before you make the 2nd Payment.";
  if (error.message === "stage_not_available") return "The 2nd Payment is not open yet. Check the date shown on your fee.";
  if (error.message === "stage_complete") return "This payment stage is already complete.";
  if (error.message === "invalid_stage_amount") return "Enter the amount for the stage you selected (50% or the full amount at once).";
  if (error.message === "amount_exceeds_balance") return "The amount is more than the balance on this fee.";
  if (error.message === "channel_not_allowed") return "This payment method is not allowed for this fee. Choose another method.";
  if (error.message === "currency_mismatch") return "Pay this fee in the currency shown on the fee.";
  if (error.message === "invoice_not_found") return "That invoice is not valid for this fee payment.";
  if (error.message === "invalid_category") return "Choose one of the approved fee categories.";
  if (error.message === "provider_verification_required") return "The payment provider has not verified this online payment yet. Confirm it from the provider statement first.";
  if (error.message === "payment_not_pending") return "This payment was already reviewed.";
  if (error.message === "refund_or_failed") return "This payment did not complete.";
  if (error.message === "rejection_note_required" || error.message === "decision_note_required") {
    return "Add a note explaining the rejection before you submit it.";
  }
  if (error.message === "channel_not_found") {
    return "That payment channel is no longer active. Choose another one.";
  }
  if (error.message === "channel_required") {
    return "Choose which account you paid into.";
  }
  if (error.message === "invalid_transaction_reference") {
    return "Enter the transaction ID from your mobile money confirmation message (4-64 characters).";
  }
  if (error.message === "invalid_amount") {
    return "Enter the amount you paid.";
  }
  if (error.message === "invalid_currency") {
    return "Choose USD or LRD.";
  }
  if (error.message === "paid_on_required") {
    return "Enter the date you paid.";
  }
  if (error.message === "active_account_required") {
    return "Your account isn't active yet. Contact the school office.";
  }
  if (error.message === "payment_not_pending") {
    return "This payment was already reviewed.";
  }
  if (error.message === "payment_not_found") {
    return "This payment report could not be found.";
  }
  if (error.message === "ledger_amount_required") {
    return "Enter the USD amount actually credited for this LRD payment before confirming it.";
  }
  if (error.message === "invalid_payer_phone") {
    return "Enter a valid mobile money number, e.g. +231 77 667 9963.";
  }
  if (error.message === "invalid_phone") {
    return "Enter a valid Liberian mobile money number, e.g. +231 77 123 4567.";
  }
  if (error.message === "phone_provider_mismatch") {
    return "That number is not on the network you chose. MTN numbers start 055 or 088; Orange numbers start 077.";
  }
  if (error.message === "orange_unavailable") {
    return "Orange Money online payments are not enabled yet. Pay the Orange Money number shown and report the transaction instead.";
  }
  if (error.message === "stripe_unavailable") {
    return "Card payments are not enabled yet. Pay with MTN or Orange Money instead.";
  }
  if (error.message === "currency_not_supported_by_provider") {
    return "That currency is not available for the payment method you chose. Mobile money collects LRD or USD; cards collect USD.";
  }
  if (error.message === "provider_not_configured") {
    return "Online mobile money payments are not switched on yet. Report the payment below instead.";
  }
  if (error.message === "not_authenticated") {
    return "Sign in again to pay online.";
  }
  if (error.message === "category_too_long") {
    return "Shorten the category to 60 characters or fewer.";
  }
  if (error.message === "note_too_long") {
    return "Shorten the note to 500 characters or fewer.";
  }
  if (error.message === "not_authenticated" || error.message === "forbidden") {
    return "You don't have permission to do that.";
  }
  if (/row-level security|permission denied|not authorized/i.test(error.message)) {
    return "You don't have permission to do that.";
  }
  if (/fee_transactions_amount_check|violates check constraint/i.test(error.message)) {
    return "Enter a USD ledger amount greater than zero (after rounding to cents) for this payment.";
  }
  return error.message;
}

/**
 * Normalises a Liberian mobile number to its 9-digit national significant
 * number (`077 123 4567` → `771234567`), or null when it is not one.
 */
export function normalizeLiberianMsisdn(input: string): string | null {
  let digits = input.trim().replace(/[\s()\-.]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("231")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return /^\d{9}$/.test(digits) ? digits : null;
}

/**
 * Network prefixes from Liberia's numbering plan: Lonestar Cell MTN 055/088,
 * Orange Liberia 077. Number portability exists, so this is a best-effort hint.
 */
export function providerAcceptsMsisdn(provider: PaymentProvider, nsn: string): boolean {
  if (provider === "stripe") return false;
  return provider === "mtn_momo" ? nsn.startsWith("55") || nsn.startsWith("88") : nsn.startsWith("77");
}

/** Validates a number for the chosen provider and returns it as `231XXXXXXXX`. */
export function validateProviderPhone(
  provider: PaymentProvider,
  input: string,
): { ok: true; msisdn: string } | { ok: false; error: string } {
  if (!isMobileMoneyProvider(provider)) {
    return { ok: false, error: "Card payments do not use a phone number." };
  }
  const nsn = normalizeLiberianMsisdn(input);
  if (!nsn) return { ok: false, error: "Enter a valid Liberian mobile money number, e.g. +231 77 123 4567." };
  if (!providerAcceptsMsisdn(provider, nsn)) {
    return {
      ok: false,
      error: `That number is not on ${PAYMENT_PROVIDER_LABELS[provider]}. ${provider === "mtn_momo" ? "MTN" : "Orange"} numbers start ${provider === "mtn_momo" ? "055 or 088" : "077"}.`,
    };
  }
  return { ok: true, msisdn: `231${nsn}` };
}

/** Loosely validates a Liberian mobile number: optional +231/231/0 prefix, 7-15 digits after it. */
export function isValidPaymentPhone(input: string): boolean {
  // Mirrors submit_payment: strip spaces and dashes, then 7-15 digits with an optional leading +.
  const cleaned = input.trim().replace(/[\s-]/g, "");
  return /^\+?[0-9]{7,15}$/.test(cleaned);
}

/** The DB trims and upper-cases the reference; this mirrors its 4..64 char length check. */
export function isValidTransactionReference(input: string): boolean {
  const trimmed = input.trim();
  return trimmed.length >= 4 && trimmed.length <= 64;
}

export function createPaymentsApi(client: PaymentsApiClient) {
  async function channelRows(query?: (q: ChannelsQuery) => ChannelsQuery): Promise<PaymentChannel[]> {
    let request = client.from("payment_channels").select("*");
    if (query) request = query(request);
    const { data, error } = await request;
    const message = explainPaymentError(error);
    if (message) throw new Error(message);
    return ((data ?? []) as PaymentChannelRow[]).map(mapChannelRow);
  }

  async function submissionRows(query?: (q: SubmissionsQuery) => SubmissionsQuery): Promise<PaymentSubmission[]> {
    let request = client.from("payment_submissions").select("*");
    if (query) request = query(request);
    const { data, error } = await request;
    const message = explainPaymentError(error);
    if (message) throw new Error(message);
    return ((data ?? []) as PaymentSubmissionRow[]).map(mapSubmissionRow);
  }

  return {
    /** Active channels only, for the student payment form. */
    async channels(): Promise<PaymentChannel[]> {
      return channelRows((q) => q.eq("active", true).order("sort", { ascending: true }));
    },

    /** Every channel including inactive ones, for the admin channel manager. */
    async allChannels(): Promise<PaymentChannel[]> {
      return channelRows((q) => q.order("sort", { ascending: true }));
    },

    async createChannel(input: PaymentChannelInput): Promise<PaymentChannel> {
      const row = {
        provider: input.provider,
        label: input.label.trim(),
        account_name: input.accountName.trim(),
        account_number: input.accountNumber.trim(),
        instructions: input.instructions ?? "",
        active: input.active ?? true,
        sort: input.sort ?? 0,
      };
      const { data, error } = await client.from("payment_channels").insert(row).select().single();
      const message = explainPaymentError(error);
      if (message) throw new Error(message);
      return mapChannelRow(data as PaymentChannelRow);
    },

    async updateChannel(id: string, changes: Partial<PaymentChannelInput>): Promise<PaymentChannel> {
      const row: Record<string, unknown> = {};
      if (changes.provider !== undefined) row.provider = changes.provider;
      if (changes.label !== undefined) row.label = changes.label.trim();
      if (changes.accountName !== undefined) row.account_name = changes.accountName.trim();
      if (changes.accountNumber !== undefined) row.account_number = changes.accountNumber.trim();
      if (changes.instructions !== undefined) row.instructions = changes.instructions;
      if (changes.active !== undefined) row.active = changes.active;
      if (changes.sort !== undefined) row.sort = changes.sort;
      const { data, error } = await client.from("payment_channels").update(row).eq("id", id).select().single();
      const message = explainPaymentError(error);
      if (message) throw new Error(message);
      return mapChannelRow(data as PaymentChannelRow);
    },

    async setChannelActive(id: string, active: boolean): Promise<PaymentChannel> {
      const { data, error } = await client.from("payment_channels").update({ active }).eq("id", id).select().single();
      const message = explainPaymentError(error);
      if (message) throw new Error(message);
      return mapChannelRow(data as PaymentChannelRow);
    },

    async deleteChannel(id: string): Promise<void> {
      const { error } = await client.from("payment_channels").delete().eq("id", id);
      const message = explainPaymentError(error);
      if (message) throw new Error(message);
    },

    /** The signed-in student's own reported payments, newest first. */
    async mySubmissions(studentId: string): Promise<PaymentSubmission[]> {
      return submissionRows((q) => q.eq("student_id", studentId).order("created_at", { ascending: false }));
    },

    /** Admin view across every student; optionally scoped to one status. */
    async allSubmissions(filters: { status?: PaymentSubmissionStatus } = {}): Promise<PaymentSubmission[]> {
      return submissionRows((q) => {
        let next = q.order("created_at", { ascending: false });
        if (filters.status) next = next.eq("status", filters.status);
        return next;
      });
    },

    /** Reports a mobile money payment for confirmation via the `submit_payment` RPC. */
    async submit(input: SubmitPaymentInput): Promise<string> {
      if (!isValidPaymentPhone(input.payerPhone)) {
        throw new Error("Enter a valid mobile money number, e.g. +231 77 667 9963.");
      }
      if (!isValidTransactionReference(input.transactionReference)) {
        throw new Error("Enter the transaction ID from your mobile money confirmation message (4-64 characters).");
      }
      if (!(input.amount > 0)) {
        throw new Error("Enter the amount you paid.");
      }
      const { data, error } = await client.rpc("submit_payment", {
        p_channel_id: input.channelId,
        p_amount: input.amount,
        p_currency: input.currency,
        p_category: input.category,
        p_payer_phone: input.payerPhone.trim(),
        p_transaction_reference: input.transactionReference.trim(),
        p_paid_on: input.paidOn,
        p_note: input.note ?? "",
        p_obligation_id: input.obligationId,
        p_payment_stage: input.paymentStage,
        p_invoice_id: input.invoiceId ?? null,
      });
      const message = explainPaymentError(error);
      if (message) throw new Error(message);
      return data as string;
    },

    /**
     * Confirms or rejects a pending submission via the `review_payment` RPC. A reject requires a note.
     * `ledgerAmountUsd` is required (and must be > 0) when confirming an LRD submission, since
     * fee_transactions has no currency column and only ever carries a USD amount; it's ignored for
     * USD submissions, which always post their own amount. Omitting it on an LRD confirm throws
     * `ledger_amount_required` (translated by explainPaymentError).
     */
    async review(
      submissionId: string,
      decision: PaymentReviewDecision,
      note: string,
      ledgerAmountUsd?: number,
    ): Promise<{ id: string; status: PaymentSubmissionStatus; receipt_number: string | null }> {
      if (decision === "reject" && !note.trim()) {
        throw new Error("Add a note explaining the rejection before you submit it.");
      }
      const { data, error } = await client.rpc("review_payment", {
        p_submission_id: submissionId,
        p_decision: decision,
        p_note: note,
        p_ledger_amount_usd: ledgerAmountUsd ?? null,
      });
      const message = explainPaymentError(error);
      if (message) throw new Error(message);
      return data as { id: string; status: PaymentSubmissionStatus; receipt_number: string | null };
    },

    /**
     * Pushes a collection request to the student's wallet through the
     * authenticated `winaggregator-payments` Edge Function, which holds the
     * merchant credentials. The browser never sees a provider key.
     */
    async initiateOnline(input: {
      provider: PaymentProvider;
      amount: number;
      currency: PaymentCurrency;
      category: string;
      obligationId: string;
      paymentStage: "1st Payment" | "2nd Payment";
      invoiceId?: string | null;
      /** Wallet number; ignored for the card rail. */
      phone?: string;
      idempotencyKey: string;
    }): Promise<OnlinePayment> {
      if (!(input.amount > 0)) throw new Error("Enter the amount you want to pay.");
      if (!PROVIDER_CURRENCIES[input.provider].includes(input.currency)) {
        throw new Error("That currency is not available for the payment method you chose. Mobile money collects LRD or USD; cards collect USD.");
      }

      let phone: string | null = null;
      if (isMobileMoneyProvider(input.provider)) {
        const checked = validateProviderPhone(input.provider, input.phone ?? "");
        if (!checked.ok) throw new Error(checked.error);
        phone = checked.msisdn;
      }

      const { data, error } = await client.functions.invoke("winaggregator-payments", {
        body: {
          action: "initiate",
          provider: input.provider,
          amount: input.amount,
          currency: input.currency,
          category: input.category,
          obligationId: input.obligationId,
          paymentStage: input.paymentStage,
          invoiceId: input.invoiceId ?? null,
          ...(phone ? { phone } : {}),
          idempotencyKey: input.idempotencyKey,
        },
      });
      if (error) throw new Error(await explainFunctionError(error));
      const payload = data as { payment?: OnlinePayment; error?: string } | null;
      if (!payload?.payment) throw new Error(payload?.error ? explainPaymentError({ message: payload.error }) ?? payload.error : "The payment could not be started.");
      return payload.payment;
    },

    /** Re-reads one online payment's provider state (own submissions only). */
    async onlineStatus(submissionId: string): Promise<OnlinePayment> {
      const { data, error } = await client.functions.invoke("winaggregator-payments", {
        body: { action: "status", submissionId },
      });
      if (error) throw new Error(await explainFunctionError(error));
      const payload = data as { payment?: OnlinePayment; error?: string } | null;
      if (!payload?.payment) throw new Error(payload?.error ?? "The payment status could not be read.");
      return payload.payment;
    },
  };
}

/** Reads the JSON error body an Edge Function returned, when there is one. */
async function explainFunctionError(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === "function") {
    try {
      const parsed = (await context.json()) as { error?: string; message?: string } | null;
      const message = parsed?.message ?? parsed?.error;
      if (message) return explainPaymentError({ message }) ?? message;
    } catch {
      /* fall through to the generic message */
    }
  }
  const fallback = error instanceof Error ? error.message : String(error);
  return /failed to send|network|fetch/i.test(fallback)
    ? "The payment service could not be reached. Check your connection and try again."
    : fallback;
}

export const paymentsApi = createPaymentsApi(supabase);

import { supabase } from "../integrations/supabase/client";

export type FeeCurrency = "USD" | "LRD";
export type PaymentStage = "1st Payment" | "2nd Payment";

export interface FeeCategory {
  id: string;
  code: string;
  name: string;
  description: string;
  defaultAmount: number;
  currency: FeeCurrency;
  active: boolean;
  isMandatory: boolean;
  stages: number;
  firstPercent: number;
  secondPercent: number;
  monthsBetweenStages: number;
  allowFullPayment: boolean;
  defaultDeadlineDays: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ObligationAdjustment {
  id: string;
  amountDelta: number;
  reason: string;
  adjustedByName: string;
  createdAt: string;
}

export interface FeeObligation {
  id: string;
  obligationNumber: string;
  studentId: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  isOptional: boolean;
  programIds: string[];
  programmeNames: string;
  programmeDetails: Array<{ id: string; title: string; fee: number }>;
  cohortId: string | null;
  cohortName: string;
  activity: string;
  expectedAmount: number;
  adjustmentsTotal: number;
  totalExpected: number;
  currency: FeeCurrency;
  exchangeRate: number;
  stages: number;
  firstPercent: number;
  secondPercent: number;
  firstAmount: number;
  secondAmount: number;
  firstPaid: number;
  secondPaid: number;
  totalPaid: number;
  balance: number;
  status: string;
  firstDueDate: string;
  secondAvailableOn: string;
  deadline: string | null;
  allowFullPayment: boolean;
  allowedChannelIds: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  adjustments: ObligationAdjustment[];
}

export interface StudentFeeProfileStudent {
  id: string;
  studentNumber: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
  programmeIds: string[];
  programmes: Array<{ id: string; title: string; fee: number }>;
  cohortIds: string[];
}

export interface StudentFeeSummary {
  studentId: string;
  programmeCount: number;
  programmes: Array<{ id: string; title: string; fee: number }>;
  totalFees: number;
  totalPaid: number;
  firstPayment: number;
  secondPayment: number;
  balance: number;
  obligationsCount: number;
  invoicesCount: number;
  openInvoices: number;
  receiptsCount: number;
  transactionsCount: number;
  status: string;
}

export interface StudentFeePayment {
  id: string;
  obligationId: string;
  obligationNumber: string;
  categoryName: string;
  paymentStage: PaymentStage;
  amount: number;
  creditAmount: number;
  currency: FeeCurrency;
  tenderedAmount: number;
  tenderedCurrency: string;
  programmeNames: string;
  activity: string;
  method: string;
  reference: string;
  provider: string;
  providerReference: string;
  source: string;
  verified: boolean;
  verifiedByName: string;
  verifiedAt: string;
  transactionDate: string;
  offlineReason: string;
  createdAt: string;
  receiptId: string | null;
  receiptNumber: string | null;
  receiptEmailStatus: string | null;
}

export interface StudentFeeSubmission {
  id: string;
  obligationId: string | null;
  category: string;
  paymentStage: PaymentStage | null;
  amount: number;
  currency: FeeCurrency;
  provider: string;
  transactionReference: string;
  providerStatus: string | null;
  providerVerified: boolean;
  providerError: string;
  initiatedOnline: boolean;
  paidOn: string;
  status: string;
  reviewNote: string;
  receiptNumber: string | null;
  createdAt: string;
}

export interface StudentFeeProfile {
  student: StudentFeeProfileStudent;
  summary: StudentFeeSummary;
  obligations: FeeObligation[];
  payments: StudentFeePayment[];
  submissions: StudentFeeSubmission[];
}

export interface FinanceRegisterRow {
  studentId: string;
  studentNumber: string;
  name: string;
  email: string;
  phone: string;
  studentStatus: string;
  programmes: string;
  feesType: string;
  totalFees: number;
  firstPayment: number;
  secondPayment: number;
  totalPaid: number;
  balance: number;
  currency: string;
  status: string;
  obligations: FeeObligation[];
  paymentsCount: number;
}

export interface RegisterPayment {
  id: string;
  receiptId: string | null;
  receiptNumber: string | null;
  receiptEmailStatus: string | null;
  studentId: string;
  studentNumber: string;
  studentName: string;
  obligationId: string;
  obligationNumber: string;
  categoryId: string;
  categoryName: string;
  paymentStage: PaymentStage;
  amount: number;
  creditAmount: number;
  currency: string;
  tenderedAmount: number;
  tenderedCurrency: string;
  programmeNames: string;
  activity: string;
  method: string;
  reference: string;
  provider: string;
  providerReference: string;
  source: string;
  verified: boolean;
  verifiedByName: string;
  verifiedAt: string;
  transactionDate: string;
  offlineReason: string;
  createdAt: string;
}

export interface RegisterSubmission {
  id: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  obligationId: string | null;
  obligationNumber: string | null;
  categoryName: string;
  paymentStage: PaymentStage | null;
  amount: number;
  currency: string;
  provider: string;
  transactionReference: string;
  externalReference: string | null;
  providerStatus: string | null;
  providerVerified: boolean;
  providerError: string;
  initiatedOnline: boolean;
  paidOn: string;
  status: string;
  reviewNote: string;
  reviewedByName: string;
  reviewedAt: string | null;
  invoiceId?: string | null;
  createdAt: string;
}

export interface StaffFinanceSummary {
  totalCollected: number;
  totalExpected: number;
  totalOutstanding: number;
  transactionsCount: number;
  thisCycle: number;
  invoicesCount: number;
  receiptsCount: number;
  failedEmails: number;
  fullyPaid: number;
  partiallyPaid: number;
  unpaid: number;
  revenueMix: Array<{ name: string; value: number }>;
  pendingCount: number;
  failedCount: number;
}

export interface FinanceRegister {
  generatedAt: string;
  categories: FeeCategory[];
  summary: StaffFinanceSummary;
  students: FinanceRegisterRow[];
  payments: RegisterPayment[];
  pending: RegisterSubmission[];
  failed: RegisterSubmission[];
}

export interface FinanceAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  studentId: string | null;
  studentName: string;
  actorName: string;
  summary: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AssignObligationInput {
  studentIds: string[];
  categoryId: string;
  amount: number;
  currency: FeeCurrency;
  exchangeRate?: number | null;
  programIds?: string[];
  cohortId?: string | null;
  activity?: string;
  deadline?: string | null;
  stage2Months?: number | null;
  allowedChannelIds?: string[];
  notes?: string;
}

export interface OfflinePaymentInput {
  obligationId: string;
  amount: number;
  currency: FeeCurrency;
  method: string;
  reference: string;
  paidOn: string;
  stage: PaymentStage;
  reason: string;
  ledgerAmountUsd?: number | null;
}

export function explainFeeError(error: { message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  const map: Record<string, string> = {
    not_authenticated: "Sign in again to continue.",
    forbidden: "You do not have permission to do that.",
    student_not_found: "Choose an active student account.",
    category_not_found: "That fee category could not be found.",
    category_inactive: "That fee category is switched off.",
    invalid_category: "Choose one of the approved fee categories.",
    invalid_amount: "Enter an amount greater than zero.",
    invalid_currency: "Choose USD or LRD.",
    exchange_rate_required: "Enter the LRD rate per 1 USD.",
    invalid_stage_split: "The 1st and 2nd Payment percentages must add up to 100.",
    invalid_stages: "A fee must have one or two payment stages.",
    invalid_stage_months: "Enter 0 to 36 months between the two stages.",
    invalid_deadline: "Choose a deadline from today onward.",
    invalid_adjustment: "Enter a positive or negative adjustment that is not zero.",
    adjustment_below_paid: "The adjustment cannot make the total lower than the amount already paid.",
    reason_required: "Enter a reason of at least 3 characters.",
    obligation_not_found: "This fee obligation could not be found.",
    obligation_not_active: "This fee obligation is no longer active.",
    obligation_required: "Choose the fee obligation first.",
    obligation_mismatch: "The fee obligation does not match this action.",
    obligation_already_paid: "This fee obligation is already paid in full.",
    obligation_already_invoiced: "This fee obligation already has an active invoice.",
    stage_required: "Choose 1st Payment or 2nd Payment.",
    stage_not_available: "The 2nd Payment is not open yet.",
    stage_complete: "This payment stage is already complete.",
    first_payment_required: "The 1st Payment must be paid before the 2nd Payment.",
    invalid_stage_amount: "Enter the correct amount for this stage.",
    amount_exceeds_balance: "The amount is more than the balance.",
    channel_not_allowed: "This payment method is not allowed for this fee obligation.",
    channel_not_found: "Activate that payment channel first.",
    channel_required: "Choose a payment channel.",
    method_required: "Enter the payment method.",
    paid_on_required: "Enter the date paid.",
    invalid_paid_on: "The paid date cannot be in the future.",
    payment_reference_used: "This transaction reference was already used.",
    invalid_transaction_reference: "Enter the provider transaction reference (4 to 64 characters).",
    invalid_payer_phone: "Enter a valid mobile money number.",
    registration_automatic: "Registration Fee obligations are created automatically from active programmes.",
    registration_currency_fixed: "Registration Fee is always in USD.",
    registration_amount_from_programmes: "The Registration Fee amount comes from the active programme registration fees.",
    provider_verification_required: "Confirm this online payment from the provider statement first.",
    payment_not_pending: "This payment report was already reviewed.",
    rejection_note_required: "Add a note that explains the rejection.",
    ledger_amount_required: "Enter the USD amount credited for this LRD payment.",
    invoice_has_no_items: "Choose at least one fee obligation with a balance.",
    invoice_has_payments: "This invoice has verified payments and cannot be cancelled.",
    invoice_not_found: "That invoice could not be found.",
    financial_record_immutable: "Verified payments cannot be changed. Add an adjustment instead.",
    financial_records_are_permanent: "Financial records cannot be deleted.",
    invalid_decision: "Choose confirm or reject.",
  };
  if (map[message]) return map[message];
  if (/row-level security|permission denied/i.test(message)) return "You do not have permission to do that.";
  return message || "The request could not be completed.";
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args ?? {});
  if (error) throw new Error(explainFeeError(error));
  return data as T;
}

function asArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function getFeeCategories(): Promise<FeeCategory[]> {
  return asArray<FeeCategory>(await rpc<unknown>("get_fee_categories"));
}

export async function saveFeeCategory(input: {
  categoryId: string;
  defaultAmount?: number;
  currency?: FeeCurrency;
  active?: boolean;
  isMandatory?: boolean;
  stages?: number;
  firstPercent?: number;
  secondPercent?: number;
  monthsBetweenStages?: number;
  allowFullPayment?: boolean;
  defaultDeadlineDays?: number;
  description?: string;
  sortOrder?: number;
}): Promise<FeeCategory> {
  return rpc<FeeCategory>("save_fee_category", {
    p_category_id: input.categoryId,
    p_default_amount: input.defaultAmount ?? null,
    p_currency: input.currency ?? null,
    p_active: input.active ?? null,
    p_is_mandatory: input.isMandatory ?? null,
    p_stages: input.stages ?? null,
    p_first_percent: input.firstPercent ?? null,
    p_second_percent: input.secondPercent ?? null,
    p_months_between_stages: input.monthsBetweenStages ?? null,
    p_allow_full_payment: input.allowFullPayment ?? null,
    p_default_deadline_days: input.defaultDeadlineDays ?? null,
    p_description: input.description ?? null,
    p_sort_order: input.sortOrder ?? null,
  });
}

export async function assignFeeObligation(input: AssignObligationInput): Promise<{ count: number; obligations: FeeObligation[] }> {
  const raw = await rpc<{ count?: number; obligations?: FeeObligation[] } | FeeObligation[]>("assign_fee_obligation", {
    p_student_ids: input.studentIds,
    p_category_id: input.categoryId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_exchange_rate: input.exchangeRate ?? null,
    p_program_ids: input.programIds ?? [],
    p_cohort_id: input.cohortId ?? null,
    p_activity: input.activity ?? "",
    p_deadline: input.deadline || null,
    p_stage2_months: input.stage2Months ?? null,
    p_allowed_channel_ids: input.allowedChannelIds && input.allowedChannelIds.length ? input.allowedChannelIds : null,
    p_notes: input.notes ?? "",
  });
  if (Array.isArray(raw)) return { count: raw.length, obligations: raw };
  const obligations = raw?.obligations ?? [];
  return { count: raw?.count ?? obligations.length, obligations };
}

export async function recordOfflinePayment(input: OfflinePaymentInput): Promise<{
  feeTransactionId: string;
  receiptId: string;
  receiptNumber: string;
  reference: string;
  amountUsd: number;
  creditAmount: number;
  currency: string;
  stage: PaymentStage;
  studentId: string;
  obligationId: string;
}> {
  return rpc("record_offline_payment", {
    p_obligation_id: input.obligationId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_method: input.method,
    p_reference: input.reference,
    p_paid_on: input.paidOn,
    p_stage: input.stage,
    p_reason: input.reason,
    p_ledger_amount_usd: input.ledgerAmountUsd ?? null,
  });
}

export async function addFeeAdjustment(obligationId: string, amountDelta: number, reason: string): Promise<FeeObligation> {
  return rpc<FeeObligation>("add_fee_adjustment", {
    p_obligation_id: obligationId,
    p_amount_delta: amountDelta,
    p_reason: reason,
  });
}

export async function getStudentFinanceProfile(studentId?: string): Promise<StudentFeeProfile> {
  const raw = await rpc<StudentFeeProfile>("get_student_finance_profile", studentId ? { p_student_id: studentId } : {});
  return {
    student: raw?.student ?? {
      id: "", studentNumber: "", name: "", email: "", phone: "", role: "", status: "", programmeIds: [], programmes: [], cohortIds: [],
    },
    summary: raw?.summary ?? {
      studentId: "", programmeCount: 0, programmes: [], totalFees: 0, totalPaid: 0, firstPayment: 0, secondPayment: 0,
      balance: 0, obligationsCount: 0, invoicesCount: 0, openInvoices: 0, receiptsCount: 0, transactionsCount: 0, status: "NO FEES",
    },
    obligations: asArray<FeeObligation>(raw?.obligations),
    payments: asArray<StudentFeePayment>(raw?.payments),
    submissions: asArray<StudentFeeSubmission>(raw?.submissions),
  };
}

export async function getFinanceRegister(): Promise<FinanceRegister> {
  const raw = await rpc<Partial<FinanceRegister>>("get_finance_register");
  return {
    generatedAt: raw?.generatedAt ?? new Date().toISOString(),
    categories: asArray<FeeCategory>(raw?.categories),
    summary: raw?.summary ?? {
      totalCollected: 0, totalExpected: 0, totalOutstanding: 0, transactionsCount: 0, thisCycle: 0, invoicesCount: 0,
      receiptsCount: 0, failedEmails: 0, fullyPaid: 0, partiallyPaid: 0, unpaid: 0, revenueMix: [], pendingCount: 0, failedCount: 0,
    },
    students: asArray<FinanceRegisterRow>(raw?.students),
    payments: asArray<RegisterPayment>(raw?.payments),
    pending: asArray<RegisterSubmission>(raw?.pending),
    failed: asArray<RegisterSubmission>(raw?.failed),
  };
}

export async function getFinanceAudit(limit = 200): Promise<FinanceAuditEntry[]> {
  return asArray<FinanceAuditEntry>(await rpc<unknown>("get_finance_audit", { p_limit: limit }));
}

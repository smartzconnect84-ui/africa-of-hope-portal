import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "../integrations/supabase/client";

export type FinanceDocumentType = "invoice" | "receipt";
export type FinanceInvoiceStatus = "UNPAID" | "PARTIALLY PAID" | "PAID" | "OVERDUE" | "CANCELLED";
export type FinanceReceiptStatus = "PAYMENT RECEIVED" | "PARTIAL PAYMENT RECEIVED" | "FULL PAYMENT COMPLETED";
export type FinancePdfFormat = "a4" | "a5" | "thermal";

export interface FinanceInvoiceLine {
  description: string;
  quantity: number;
  unit_amount: number;
  amount: number;
}

export interface FinanceInvoice {
  id: string;
  invoiceNumber: string;
  studentId: string;
  currency: "USD" | "LRD";
  issueDate: string;
  dueDate: string;
  sessionLabel: string;
  studentName: string;
  studentNumber: string;
  studentEmail: string;
  programmeNames: string;
  items: FinanceInvoiceLine[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  balance: number;
  status: FinanceInvoiceStatus;
  notes: string;
  cancelledAt: string | null;
  cancelReason: string;
  createdAt: string;
  emailStatus: string | null;
  emailError: string | null;
  emailId: string | null;
  obligationIds: string[];
  allowedChannelIds: string[];
}

export interface FinanceReceipt {
  id: string;
  receiptNumber: string;
  studentId: string;
  currency: "USD" | "LRD";
  paidOn: string;
  issueDate: string;
  category: string;
  paymentStage: string;
  obligationNumber: string;
  activity: string;
  method: string;
  reference: string;
  amount: number;
  amountUsd: number;
  studentName: string;
  studentNumber: string;
  studentEmail: string;
  programmeNames: string;
  totalFees: number;
  previousPayments: number;
  paidToDate: number;
  balanceAfter: number;
  paymentStatus: FinanceReceiptStatus;
  createdAt: string;
  emailStatus: string | null;
  emailError: string | null;
  emailId: string | null;
}

export interface StudentFinanceProgramme {
  id: string;
  title: string;
  fee: number;
}

export interface StudentFinanceSummary {
  studentId: string;
  programmeCount: number;
  programmes: StudentFinanceProgramme[];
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
  status: "NO FEES" | "UNPAID" | "PART PAYMENT" | "PAID IN FULL";
}

export interface StaffFinanceRevenueSlice {
  name: string;
  value: number;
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
  revenueMix: StaffFinanceRevenueSlice[];
}

export interface AcademicFinanceProgrammeRow {
  programId: string;
  title: string;
  registrationFee: number;
  students: number;
  expected: number;
  collected: number;
  outstanding: number;
}

export interface AcademicFinanceReport {
  totalExpected: number;
  totalCollected: number;
  totalOutstanding: number;
  transactionsCount: number;
  thisCycle: number;
  programmes: AcademicFinanceProgrammeRow[];
}

export interface FinanceEmailLog {
  id: string;
  toEmail: string;
  toName: string;
  template: string;
  subject: string;
  status: string;
  attempts: number;
  lastError: string | null;
  providerMessageId: string | null;
  documentType: string | null;
  documentId: string | null;
  createdAt: string;
  sentAt: string | null;
  retryCount: number;
}

export interface CreateInvoiceInput {
  studentId: string;
  obligationIds: string[];
  allowedChannelIds?: string[];
  dueDate: string;
  currency: "USD" | "LRD";
  sessionLabel?: string;
  discount?: number;
  notes?: string;
  exchangeRate?: number;
}

export interface CreateInvoiceResult {
  id: string;
  invoice_number: string;
  total: number;
  currency: string;
  email_queued: boolean;
}

export interface ResendResult {
  queued: boolean;
  email_id?: string;
  error?: string;
}

export interface SendEmailRunResult {
  configured?: boolean;
  sent?: number;
  failed?: number;
  queued?: number;
  requeued?: number;
}

function explainRpcError(error: { message?: string } | null): string {
  const message = error?.message ?? "";
  if (/does not exist|schema cache|could not find/i.test(message)) {
    return "The finance document system is not set up yet. Apply the latest database migration and refresh this page.";
  }
  if (/student_not_found/.test(message)) return "Choose a registered student for this invoice.";
  if (/invoice_has_no_items/.test(message)) return "Choose at least one fee obligation with a balance.";
  if (/obligation_already_invoiced/.test(message)) return "One of these fee obligations already has an active invoice.";
  if (/obligation_already_paid/.test(message)) return "One of these fee obligations is already paid in full.";
  if (/obligation_not_found|obligation_not_active/.test(message)) return "Choose an active fee obligation for this student.";
  if (/invoice_has_payments/.test(message)) return "This invoice cannot be cancelled because verified payments are applied to it.";
  if (/invoice_not_found|document_not_found/.test(message)) return "This financial document could not be found.";
  if (/missing_student_email/.test(message)) return "This student has no registered email address. Update the verified account email first.";
  if (/not_authenticated/.test(message)) return "Sign in again to continue.";
  if (/forbidden|row-level security|permission denied/i.test(message)) return "You do not have permission to do that.";
  if (/invalid_currency/.test(message)) return "Choose USD or LRD.";
  if (/exchange_rate_required/.test(message)) return "Enter the LRD rate per 1 USD to convert the fees.";
  if (/email_not_found/.test(message)) return "That email delivery record could not be found.";
  return message || "The request could not be completed.";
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

export async function getMyFinanceSummary(): Promise<StudentFinanceSummary> {
  const { data, error } = await supabase.rpc("get_my_finance_summary");
  if (error) throw new Error(explainRpcError(error));
  const raw = (data ?? {}) as Record<string, unknown>;
  const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  return {
    studentId: String(raw.studentId ?? ""),
    programmeCount: num(raw.programmeCount),
    programmes: asArray<StudentFinanceProgramme>(raw.programmes),
    totalFees: num(raw.totalFees),
    totalPaid: num(raw.totalPaid),
    firstPayment: num(raw.firstPayment),
    secondPayment: num(raw.secondPayment),
    balance: num(raw.balance),
    obligationsCount: num(raw.obligationsCount),
    invoicesCount: num(raw.invoicesCount),
    openInvoices: num(raw.openInvoices),
    receiptsCount: num(raw.receiptsCount),
    transactionsCount: num(raw.transactionsCount),
    status: (String(raw.status ?? "NO FEES") as StudentFinanceSummary["status"]),
  };
}

export async function getStaffFinanceSummary(): Promise<StaffFinanceSummary> {
  const { data, error } = await supabase.rpc("get_staff_finance_summary");
  if (error) throw new Error(explainRpcError(error));
  const raw = (data ?? {}) as Record<string, unknown>;
  const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  return {
    totalCollected: num(raw.totalCollected),
    totalExpected: num(raw.totalExpected),
    totalOutstanding: num(raw.totalOutstanding),
    transactionsCount: num(raw.transactionsCount),
    thisCycle: num(raw.thisCycle),
    invoicesCount: num(raw.invoicesCount),
    receiptsCount: num(raw.receiptsCount),
    failedEmails: num(raw.failedEmails),
    fullyPaid: num(raw.fullyPaid),
    partiallyPaid: num(raw.partiallyPaid),
    unpaid: num(raw.unpaid),
    revenueMix: asArray<Record<string, unknown>>(raw.revenueMix)
      .map((item) => ({ name: String(item.name ?? ""), value: num(item.value) }))
      .filter((item) => item.name && item.value > 0),
  };
}

export async function getAcademicFinanceReport(): Promise<AcademicFinanceReport> {
  const { data, error } = await supabase.rpc("get_academic_report_finance");
  if (error) throw new Error(explainRpcError(error));
  const raw = (data ?? {}) as Record<string, unknown>;
  const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  return {
    totalExpected: num(raw.totalExpected),
    totalCollected: num(raw.totalCollected),
    totalOutstanding: num(raw.totalOutstanding),
    transactionsCount: num(raw.transactionsCount),
    thisCycle: num(raw.thisCycle),
    programmes: asArray<Record<string, unknown>>(raw.programmes).map((row) => ({
      programId: String(row.programId ?? ""),
      title: String(row.title ?? ""),
      registrationFee: num(row.registrationFee),
      students: num(row.students),
      expected: num(row.expected),
      collected: num(row.collected),
      outstanding: num(row.outstanding),
    })),
  };
}

export async function listFinanceInvoices(): Promise<FinanceInvoice[]> {
  const { data, error } = await supabase.rpc("list_finance_invoices");
  if (error) throw new Error(explainRpcError(error));
  return asArray<FinanceInvoice>(data);
}

export async function listFinanceReceipts(): Promise<FinanceReceipt[]> {
  const { data, error } = await supabase.rpc("list_finance_receipts");
  if (error) throw new Error(explainRpcError(error));
  return asArray<FinanceReceipt>(data);
}

export async function createFinanceInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
  const { data, error } = await supabase.rpc("create_finance_invoice", {
    p_student_id: input.studentId,
    p_obligation_ids: input.obligationIds,
    p_due_date: input.dueDate,
    p_currency: input.currency,
    p_discount: input.discount ?? 0,
    p_session_label: input.sessionLabel ?? "",
    p_notes: input.notes ?? "",
    p_exchange_rate: input.exchangeRate ?? null,
    p_allowed_channel_ids: input.allowedChannelIds && input.allowedChannelIds.length ? input.allowedChannelIds : null,
  });
  if (error) throw new Error(explainRpcError(error));
  return data as CreateInvoiceResult;
}

export async function cancelFinanceInvoice(invoiceId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_finance_invoice", {
    p_invoice_id: invoiceId,
    p_reason: reason,
  });
  if (error) throw new Error(explainRpcError(error));
}

export async function resendFinanceDocument(
  type: FinanceDocumentType,
  documentId: string,
): Promise<ResendResult> {
  const { data, error } = await supabase.rpc("resend_finance_document", {
    p_document_type: type,
    p_document_id: documentId,
  });
  if (error) throw new Error(explainRpcError(error));
  return data as ResendResult;
}

export async function retryFinanceEmail(emailId: string): Promise<ResendResult> {
  const { data, error } = await supabase.rpc("retry_finance_email", { p_email_id: emailId });
  if (error) throw new Error(explainRpcError(error));
  return data as ResendResult;
}

/** Calls the existing send-email worker now. Queued mail stays safe if delivery is unavailable. */
export async function sendFinanceEmailsNow(): Promise<SendEmailRunResult> {
  try {
    const { data, error } = await supabase.functions.invoke("send-email", { body: { action: "send" } });
    if (error) return {};
    return (data ?? {}) as SendEmailRunResult;
  } catch {
    return {};
  }
}

export async function listFinanceEmails(limit = 200): Promise<FinanceEmailLog[]> {
  const { data, error } = await supabase
    .from("email_outbox")
    .select("id,to_email,to_name,template,subject,status,attempts,last_error,provider_message_id,document_type,document_id,created_at,sent_at,retry_count")
    .in("template", ["finance_invoice", "finance_receipt"])
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(explainRpcError(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ""),
    toEmail: String(row.to_email ?? ""),
    toName: String(row.to_name ?? ""),
    template: String(row.template ?? ""),
    subject: String(row.subject ?? ""),
    status: String(row.status ?? "queued"),
    attempts: Number(row.attempts ?? 0),
    lastError: row.last_error ? String(row.last_error) : null,
    providerMessageId: row.provider_message_id ? String(row.provider_message_id) : null,
    documentType: row.document_type ? String(row.document_type) : null,
    documentId: row.document_id ? String(row.document_id) : null,
    createdAt: String(row.created_at ?? ""),
    sentAt: row.sent_at ? String(row.sent_at) : null,
    retryCount: Number(row.retry_count ?? 0),
  }));
}

interface PdfResult {
  blob: Blob;
  filename: string;
}

async function fetchFinancePdf(
  type: FinanceDocumentType,
  id: string,
  format: FinancePdfFormat,
  download: boolean,
): Promise<PdfResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("Sign in again to open this document.");
  const res = await fetch(`${SUPABASE_URL}/functions/v1/finance-documents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: "pdf", type, id, format, download }),
  });
  if (!res.ok) {
    let message = "The PDF could not be generated. Try again shortly.";
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error === "forbidden") message = "You do not have permission to open this document.";
      else if (data?.error === "document_not_found") message = "This financial document could not be found.";
      else if (data?.error === "not_authenticated") message = "Sign in again to open this document.";
    } catch {
      /* keep the friendly default */
    }
    throw new Error(message);
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return {
    blob: await res.blob(),
    filename: match?.[1] || `${type === "invoice" ? "invoice" : "receipt"}-${id.slice(0, 8)}.pdf`,
  };
}

/** Opens the PDF in a new browser tab (inline). */
export async function viewFinancePdf(type: FinanceDocumentType, id: string, format: FinancePdfFormat = "a4") {
  const { blob } = await fetchFinancePdf(type, id, format, false);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads the PDF file to the device. */
export async function downloadFinancePdf(type: FinanceDocumentType, id: string, format: FinancePdfFormat = "a4") {
  const { blob, filename } = await fetchFinancePdf(type, id, format, true);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Opens the PDF and asks the browser to print it. */
export async function printFinancePdf(type: FinanceDocumentType, id: string, format: FinancePdfFormat = "a4") {
  const { blob } = await fetchFinancePdf(type, id, format, false);
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.width = "1px";
  frame.style.height = "1px";
  frame.style.opacity = "0";
  frame.style.pointerEvents = "none";
  frame.src = url;
  frame.onload = () => {
    window.setTimeout(() => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(url, "_blank", "noopener");
      }
    }, 350);
  };
  document.body.appendChild(frame);
  window.setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, 90_000);
}

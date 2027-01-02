import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Ban, CheckCircle2, Clock, Download, Eye, FileText, Mail,
  Plus, Printer, ReceiptText, RefreshCw, Search, Send, Wallet,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { usePermission } from "@/aoh/hooks/usePermission";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Textarea } from "@/aoh/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import { cn } from "@/aoh/lib/utils";
import { getStudentFinanceProfile, type FeeObligation } from "@/aoh/lib/studentFees";
import { paymentsApi, type PaymentChannel } from "@/aoh/lib/payments";
import { useStudentFinanceSummary } from "@/aoh/hooks/useStudentFinanceSummary";
import { useStaffFinanceSummary } from "@/aoh/hooks/useStaffFinanceSummary";
import {
  cancelFinanceInvoice, createFinanceInvoice, downloadFinancePdf, listFinanceEmails,
  listFinanceInvoices, listFinanceReceipts, printFinancePdf, resendFinanceDocument,
  retryFinanceEmail, sendFinanceEmailsNow, viewFinancePdf,
  type CreateInvoiceInput, type FinanceDocumentType, type FinanceEmailLog,
  type FinanceInvoice, type FinanceInvoiceStatus, type FinancePdfFormat, type FinanceReceipt,
} from "@/aoh/lib/financeDocuments";

const fieldClass = "h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20";

function money(value: unknown, currency: string): string {
  const amount = Number(value);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${String(currency || "USD").toUpperCase()} ${safe.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const raw = String(value);
  const date = /^\d{4}-\d{2}-\d{2}/.test(raw) ? new Date(`${raw.slice(0, 10)}T00:00:00Z`) : new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function inputDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const INVOICE_STATUS_STYLE: Record<FinanceInvoiceStatus, string> = {
  UNPAID: "bg-slate-100 text-slate-700",
  "PARTIALLY PAID": "bg-amber-100 text-amber-800",
  PAID: "bg-emerald-100 text-emerald-800",
  OVERDUE: "bg-rose-100 text-rose-700",
  CANCELLED: "bg-slate-200 text-slate-600",
};

function emailStatusLabel(status: string | null): string {
  const value = (status ?? "").toLowerCase();
  if (value === "sent") return "SENT";
  if (value === "delivered") return "DELIVERED";
  if (value === "failed" || value === "skipped") return "FAILED";
  if (value === "sending" || value === "retrying") return "RETRYING";
  if (value === "queued") return "QUEUED";
  return "NOT SENT";
}

function emailStatusStyle(status: string | null): string {
  const label = emailStatusLabel(status);
  if (label === "SENT" || label === "DELIVERED") return "bg-emerald-100 text-emerald-800";
  if (label === "FAILED") return "bg-rose-100 text-rose-700";
  if (label === "RETRYING") return "bg-amber-100 text-amber-800";
  return "bg-slate-100 text-slate-600";
}

function StatusBadge({ label, tone }: { label: string; tone: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", tone)}>
      {label}
    </span>
  );
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm", className)}>
      {children}
    </section>
  );
}

function SummaryCard({ label, value, hint, tone = "slate" }: { label: string; value: string | number; hint?: string; tone?: "slate" | "emerald" | "amber" | "rose" }) {
  const toneClass = tone === "emerald" ? "text-emerald-800" : tone === "amber" ? "text-amber-700" : tone === "rose" ? "text-rose-700" : "text-slate-900";
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn("mt-1 break-words text-base font-extrabold leading-tight sm:text-lg", toneClass)}>{value}</p>
      {hint && <p className="mt-0.5 break-words text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

function ActionButtons({
  type, id, busyKey, onView, onDownload, onPrint, onResend, onCancel, canManage,
}: {
  type: FinanceDocumentType;
  id: string;
  busyKey: string | null;
  onView: (type: FinanceDocumentType, id: string) => void;
  onDownload: (type: FinanceDocumentType, id: string) => void;
  onPrint: (type: FinanceDocumentType, id: string) => void;
  onResend?: (type: FinanceDocumentType, id: string) => void;
  onCancel?: (id: string) => void;
  canManage?: boolean;
}) {
  const busy = busyKey !== null && busyKey.endsWith(`:${id}`);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busy} onClick={() => onView(type, id)}>
        <Eye className="mr-1 h-3.5 w-3.5" /> View
      </Button>
      <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busy} onClick={() => onDownload(type, id)}>
        <Download className="mr-1 h-3.5 w-3.5" /> PDF
      </Button>
      <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busy} onClick={() => onPrint(type, id)}>
        <Printer className="mr-1 h-3.5 w-3.5" /> Print
      </Button>
      {canManage && onResend && (
        <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busy} onClick={() => onResend(type, id)}>
          <Send className="mr-1 h-3.5 w-3.5" /> Resend
        </Button>
      )}
      {canManage && onCancel && (
        <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs text-rose-700 hover:text-rose-800" disabled={busy} onClick={() => onCancel(id)}>
          <Ban className="mr-1 h-3.5 w-3.5" /> Cancel
        </Button>
      )}
    </div>
  );
}

export default function FinanceDocuments() {
  const { state, currentUser, reloadKey } = useApp();
  const canManage = usePermission("fees.manage");
  const canView = usePermission("fees.view");
  const isStaff = canManage || canView;
  const isStudent = currentUser?.role === "Student";
  const { summary, error: summaryError } = useStudentFinanceSummary();
  const { summary: staffSummaryData, error: staffSummaryError, reload: reloadStaffSummary } = useStaffFinanceSummary();

  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [receipts, setReceipts] = useState<FinanceReceipt[]>([]);
  const [emails, setEmails] = useState<FinanceEmailLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [staffTab, setStaffTab] = useState<"invoices" | "receipts" | "emails">("invoices");
  const [studentFilter, setStudentFilter] = useState<"all" | "invoices" | "receipts">("all");
  const [search, setSearch] = useState("");
  const [programmeFilter, setProgrammeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [emailFilter, setEmailFilter] = useState<"all" | "failed">("all");
  const [pdfFormat, setPdfFormat] = useState<FinancePdfFormat>("a4");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const students = useMemo(
    () => state.users.filter((u) => u.role === "Student").sort((a, b) => a.name.localeCompare(b.name)),
    [state.users],
  );

  const load = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    setLoadError("");
    try {
      if (isStaff) {
        const [inv, rec, mail] = await Promise.all([
          listFinanceInvoices(),
          listFinanceReceipts(),
          listFinanceEmails(),
        ]);
        setInvoices(inv);
        setReceipts(rec);
        setEmails(mail);
      } else {
        const [inv, rec] = await Promise.all([listFinanceInvoices(), listFinanceReceipts()]);
        setInvoices(inv);
        setReceipts(rec);
        setEmails([]);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Financial documents could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [currentUser, isStaff]);

  useEffect(() => { void load(); }, [load, reloadKey]);

  const refreshFinance = useCallback(async () => {
    await load();
    reloadStaffSummary();
  }, [load, reloadStaffSummary]);

  const myTuition = summary?.totalFees ?? 0;
  const myPaid = summary?.totalPaid ?? 0;
  const pageError = loadError || summaryError;

  const staffSummary = useMemo(() => ({
    totalInvoices: staffSummaryData?.invoicesCount ?? 0,
    totalPaid: staffSummaryData?.totalCollected ?? 0,
    totalOutstanding: staffSummaryData?.totalOutstanding ?? 0,
    fullyPaid: staffSummaryData?.fullyPaid ?? 0,
    partiallyPaid: staffSummaryData?.partiallyPaid ?? 0,
    unpaid: staffSummaryData?.unpaid ?? 0,
    failedEmails: staffSummaryData?.failedEmails ?? 0,
  }), [staffSummaryData]);

  const programmeOptions = useMemo(() => {
    const set = new Set<string>();
    state.programs.forEach((p) => { if (p.title) set.add(p.title); });
    invoices.forEach((i) => { if (i.programmeNames) set.add(i.programmeNames); });
    receipts.forEach((r) => { if (r.programmeNames) set.add(r.programmeNames); });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [state.programs, invoices, receipts]);

  const matchesCommon = (studentName: string, studentNumber: string, reference: string, studentEmail: string, programmeNames: string, date: string) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = `${studentName} ${studentNumber} ${reference} ${studentEmail} ${programmeNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (programmeFilter && !programmeNames.toLowerCase().includes(programmeFilter.toLowerCase())) return false;
    if (dateFrom && date < dateFrom) return false;
    if (dateTo && date > dateTo) return false;
    return true;
  };

  const filteredInvoices = useMemo(
    () => invoices.filter((inv) => {
      if (statusFilter && inv.status !== statusFilter) return false;
      if (!matchesCommon(inv.studentName, inv.studentNumber, inv.invoiceNumber, inv.studentEmail, inv.programmeNames, inv.issueDate)) return false;
      return true;
    }),
    [invoices, statusFilter, search, programmeFilter, dateFrom, dateTo],
  );

  const filteredReceipts = useMemo(
    () => receipts.filter((rec) => {
      if (statusFilter && rec.paymentStatus !== statusFilter) return false;
      if (!matchesCommon(rec.studentName, rec.studentNumber, rec.receiptNumber, rec.studentEmail, rec.programmeNames, rec.issueDate)) return false;
      return true;
    }),
    [receipts, statusFilter, search, programmeFilter, dateFrom, dateTo],
  );

  const filteredEmails = useMemo(
    () => emails.filter((e) => emailFilter === "failed" ? ["failed", "skipped"].includes(e.status) : true),
    [emails, emailFilter],
  );

  const runPdfAction = async (key: string, action: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await action();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The PDF could not be generated.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleView = (type: FinanceDocumentType, id: string) => {
    void runPdfAction(`view:${id}`, () => viewFinancePdf(type, id, pdfFormat));
  };
  const handleDownload = (type: FinanceDocumentType, id: string) => {
    void runPdfAction(`download:${id}`, () => downloadFinancePdf(type, id, pdfFormat));
  };
  const handlePrint = (type: FinanceDocumentType, id: string) => {
    void runPdfAction(`print:${id}`, () => printFinancePdf(type, id, pdfFormat));
  };

  const handleResend = async (type: FinanceDocumentType, id: string) => {
    setBusyKey(`resend:${id}`);
    try {
      const res = await resendFinanceDocument(type, id);
      if (!res.queued) {
        toast.error("Document is available, but email delivery failed. The student has no registered email address.");
        await refreshFinance();
        return;
      }
      const sent = await sendFinanceEmailsNow();
      if (sent.configured === false) {
        toast.success("Email queued. It will send when the email worker is configured.");
      } else if ((sent.failed ?? 0) > 0) {
        toast.warning("Email queued, but delivery failed. You can retry it from Email delivery.");
      } else {
        toast.success(type === "invoice" ? "Invoice email resent successfully." : "Receipt email resent successfully.");
      }
      await refreshFinance();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The email could not be resent.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRetryEmail = async (emailId: string) => {
    setBusyKey(`retry:${emailId}`);
    try {
      await retryFinanceEmail(emailId);
      const sent = await sendFinanceEmailsNow();
      if (sent.configured === false) toast.success("Email queued for delivery.");
      else if ((sent.failed ?? 0) > 0) toast.warning("Email retry failed. Check the error message.");
      else toast.success("Email retried successfully.");
      await refreshFinance();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The email could not be retried.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelInvoice = async (id: string) => {
    const reason = window.prompt("Reason for cancelling this invoice (optional):") ?? "";
    if (!window.confirm("Cancel this invoice? The record stays in the system with CANCELLED status.")) return;
    setBusyKey(`cancel:${id}`);
    try {
      await cancelFinanceInvoice(id, reason);
      toast.success("Invoice cancelled.");
      await refreshFinance();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The invoice could not be cancelled.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendQueued = async () => {
    setBusyKey("send-queued");
    try {
      const sent = await sendFinanceEmailsNow();
      if (sent.configured === false) toast.warning("Email provider is not configured yet. Emails stay queued safely.");
      else toast.success(`Sent ${sent.sent ?? 0} email(s).`);
      await refreshFinance();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Emails could not be sent now.");
    } finally {
      setBusyKey(null);
    }
  };

  if (!currentUser) return null;

  if (isStudent) {
    const invoiceCount = summary?.invoicesCount ?? invoices.length;
    const receiptCount = summary?.receiptsCount ?? receipts.length;
    const docCount = invoiceCount + receiptCount;
    return (
      <div className="min-w-0 space-y-4" id="my-invoices-receipts">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold leading-tight text-slate-900 sm:text-xl">MY INVOICES &amp; RECEIPTS</h2>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">Official invoices, payment receipts and balances for your fees and contributions. Tuition is FREE.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refreshFinance()} disabled={loading}>
            <RefreshCw className={cn("mr-1 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <SummaryCard label="Total fees & contributions" value={money(myTuition, "USD")} hint={`${summary?.obligationsCount ?? 0} fee obligation(s) · 1st ${money(summary?.firstPayment ?? 0, "USD")} · 2nd ${money(summary?.secondPayment ?? 0, "USD")}`} />
          <SummaryCard label="Total payments made" value={money(myPaid, "USD")} tone="emerald" hint={`${summary?.transactionsCount ?? 0} verified payment(s)`} />
          <SummaryCard label="Outstanding balance" value={money(summary?.balance ?? Math.max(myTuition - myPaid, 0), "USD")} tone="amber" />
          <SummaryCard label="Documents" value={docCount} hint={`${invoiceCount} invoice(s) · ${receiptCount} receipt(s)`} />
        </div>

        {pageError && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {pageError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Document type filter">
            {([["all", "All"], ["invoices", "Invoices"], ["receipts", "Receipts"]] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={studentFilter === key}
                onClick={() => setStudentFilter(key)}
                className={cn("min-h-9 rounded-xl px-3 py-1.5 text-xs font-semibold sm:text-sm", studentFilter === key ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>PDF size</span>
            <select className={cn(fieldClass, "h-8 w-auto text-xs")} value={pdfFormat} onChange={(e) => setPdfFormat(e.currentTarget.value as FinancePdfFormat)} aria-label="PDF paper size">
              <option value="a4">A4</option>
              <option value="a5">A5</option>
              <option value="thermal">Thermal</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><Clock className="h-4 w-4 animate-spin" /> Loading financial documents…</div>
        ) : (
          <>
            {(studentFilter === "all" || studentFilter === "invoices") && (
              <Panel>
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-4">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><FileText className="h-4 w-4 text-emerald-700" /> Invoices</h3>
                  <span className="text-xs text-slate-500">{invoices.length}</span>
                </div>
                {invoices.length === 0 ? (
                  <p className="p-4 text-sm text-slate-500">No invoices have been issued to your account yet.</p>
                ) : (
                  <>
                    <div className="hidden overflow-hidden md:block">
                      <table className="w-full table-fixed">
                        <thead className="bg-slate-50/80">
                          <tr>
                            <th className="w-[18%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Document</th>
                            <th className="w-[20%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Reference</th>
                            <th className="w-[14%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Date</th>
                            <th className="w-[15%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Balance</th>
                            <th className="w-[15%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                            <th className="w-[18%] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-slate-500">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoices.map((inv) => (
                            <tr key={inv.id} className="border-t border-slate-100 align-top">
                              <td className="break-words px-3 py-2.5 text-sm font-semibold text-slate-900">Invoice</td>
                              <td className="break-all px-3 py-2.5 font-mono text-xs text-slate-700">{inv.invoiceNumber}</td>
                              <td className="break-words px-3 py-2.5 text-xs text-slate-600">{fmtDate(inv.issueDate)}</td>
                              <td className="break-words px-3 py-2.5 text-sm font-semibold text-slate-900">{money(inv.balance, inv.currency)}</td>
                              <td className="px-3 py-2.5"><StatusBadge label={inv.status} tone={INVOICE_STATUS_STYLE[inv.status] ?? INVOICE_STATUS_STYLE.UNPAID} /></td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-wrap justify-end gap-1">
                                  <ActionButtons type="invoice" id={inv.id} busyKey={busyKey} onView={handleView} onDownload={handleDownload} onPrint={handlePrint} />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="divide-y divide-slate-100 md:hidden">
                      {invoices.map((inv) => (
                        <article key={inv.id} className="min-w-0 space-y-2 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-bold text-slate-900">Invoice</p>
                              <p className="break-all font-mono text-[11px] text-slate-600">{inv.invoiceNumber}</p>
                            </div>
                            <StatusBadge label={inv.status} tone={INVOICE_STATUS_STYLE[inv.status] ?? INVOICE_STATUS_STYLE.UNPAID} />
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                            <p><span className="text-slate-400">Date:</span> {fmtDate(inv.issueDate)}</p>
                            <p><span className="text-slate-400">Due:</span> {fmtDate(inv.dueDate)}</p>
                            <p className="col-span-2"><span className="text-slate-400">Amount due:</span> <b className="text-slate-900">{money(inv.balance, inv.currency)}</b></p>
                            <p className="col-span-2 break-words"><span className="text-slate-400">Total:</span> {money(inv.total, inv.currency)}</p>
                          </div>
                          <ActionButtons type="invoice" id={inv.id} busyKey={busyKey} onView={handleView} onDownload={handleDownload} onPrint={handlePrint} />
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </Panel>
            )}

            {(studentFilter === "all" || studentFilter === "receipts") && (
              <Panel>
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-4">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><ReceiptText className="h-4 w-4 text-emerald-700" /> Official payment receipts</h3>
                  <span className="text-xs text-slate-500">{receipts.length}</span>
                </div>
                {receipts.length === 0 ? (
                  <p className="p-4 text-sm text-slate-500">No verified payment receipts are available yet.</p>
                ) : (
                  <>
                    <div className="hidden overflow-hidden md:block">
                      <table className="w-full table-fixed">
                        <thead className="bg-slate-50/80">
                          <tr>
                            <th className="w-[16%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Document</th>
                            <th className="w-[19%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Reference</th>
                            <th className="w-[13%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Date</th>
                            <th className="w-[15%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Amount</th>
                            <th className="w-[19%] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                            <th className="w-[18%] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-slate-500">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {receipts.map((rec) => (
                            <tr key={rec.id} className="border-t border-slate-100 align-top">
                              <td className="break-words px-3 py-2.5 text-sm font-semibold text-slate-900">Receipt</td>
                              <td className="break-all px-3 py-2.5 font-mono text-xs text-slate-700">{rec.receiptNumber}</td>
                              <td className="break-words px-3 py-2.5 text-xs text-slate-600">{fmtDate(rec.paidOn)}</td>
                              <td className="break-words px-3 py-2.5 text-sm font-semibold text-slate-900">{money(rec.amount, rec.currency)}</td>
                              <td className="px-3 py-2.5"><StatusBadge label={rec.paymentStatus} tone={rec.paymentStatus === "FULL PAYMENT COMPLETED" ? "bg-emerald-100 text-emerald-800" : rec.paymentStatus === "PARTIAL PAYMENT RECEIVED" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-800"} /></td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-wrap justify-end gap-1">
                                  <ActionButtons type="receipt" id={rec.id} busyKey={busyKey} onView={handleView} onDownload={handleDownload} onPrint={handlePrint} />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="divide-y divide-slate-100 md:hidden">
                      {receipts.map((rec) => (
                        <article key={rec.id} className="min-w-0 space-y-2 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-bold text-slate-900">Receipt</p>
                              <p className="break-all font-mono text-[11px] text-slate-600">{rec.receiptNumber}</p>
                            </div>
                            <StatusBadge label={rec.paymentStatus} tone={rec.paymentStatus === "FULL PAYMENT COMPLETED" ? "bg-emerald-100 text-emerald-800" : rec.paymentStatus === "PARTIAL PAYMENT RECEIVED" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-800"} />
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                            <p><span className="text-slate-400">Date paid:</span> {fmtDate(rec.paidOn)}</p>
                            <p><span className="text-slate-400">Amount:</span> <b className="text-slate-900">{money(rec.amount, rec.currency)}</b></p>
                            <p className="col-span-2 break-words"><span className="text-slate-400">Method:</span> {rec.method || "—"}</p>
                            <p className="col-span-2 break-all"><span className="text-slate-400">Reference:</span> {rec.reference || "—"}</p>
                            <p className="col-span-2"><span className="text-slate-400">Remaining balance:</span> {money(rec.balanceAfter, rec.currency)}</p>
                          </div>
                          <ActionButtons type="receipt" id={rec.id} busyKey={busyKey} onView={handleView} onDownload={handleDownload} onPrint={handlePrint} />
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </Panel>
            )}
          </>
        )}
      </div>
    );
  }

  // ── Staff / administrator view ────────────────────────────────────────────
  return (
    <div className="min-w-0 space-y-4" id="finance-documents">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold leading-tight text-slate-900 sm:text-xl">Invoices &amp; Receipts</h2>
          <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">Create invoices, review verified payment receipts and monitor email delivery.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refreshFinance()} disabled={loading}>
            <RefreshCw className={cn("mr-1 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
          {canManage && (
            <Button size="sm" className="bg-emerald-800 text-white hover:bg-emerald-900" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1 h-4 w-4" /> Create invoice
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <SummaryCard label="Total invoices issued" value={staffSummary.totalInvoices} />
        <SummaryCard label="Total verified payments" value={money(staffSummary.totalPaid, "USD")} tone="emerald" />
        <SummaryCard label="Total outstanding balances" value={money(staffSummary.totalOutstanding, "USD")} tone="amber" />
        <SummaryCard label="Failed email deliveries" value={staffSummary.failedEmails} tone={staffSummary.failedEmails > 0 ? "rose" : "slate"} />
      </div>
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:max-w-2xl">
        <SummaryCard label="Fully paid students" value={staffSummary.fullyPaid} tone="emerald" />
        <SummaryCard label="Partially paid students" value={staffSummary.partiallyPaid} tone="amber" />
        <SummaryCard label="Unpaid students" value={staffSummary.unpaid} />
      </div>

      {(loadError || staffSummaryError) && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {loadError || staffSummaryError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Finance document sections">
          {([
            ["invoices", `Invoices (${invoices.length})`],
            ["receipts", `Receipts (${receipts.length})`],
            ["emails", `Email delivery (${emails.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={staffTab === key}
              onClick={() => setStaffTab(key)}
              className={cn("min-h-9 rounded-xl px-3 py-1.5 text-xs font-semibold sm:text-sm", staffTab === key ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-600">
          <span>PDF size</span>
          <select className={cn(fieldClass, "h-8 w-auto text-xs")} value={pdfFormat} onChange={(e) => setPdfFormat(e.currentTarget.value as FinancePdfFormat)} aria-label="PDF paper size">
            <option value="a4">A4</option>
            <option value="a5">A5</option>
            <option value="thermal">Thermal</option>
          </select>
        </div>
      </div>

      {staffTab !== "emails" && (
        <Panel className="p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <label className="relative sm:col-span-2 lg:col-span-1">
              <span className="sr-only">Search</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input className="h-9 pl-8 text-sm" value={search} onChange={(e) => setSearch(e.currentTarget.value)} placeholder="Student, ID or reference" />
            </label>
            <select className={fieldClass} value={programmeFilter} onChange={(e) => setProgrammeFilter(e.currentTarget.value)} aria-label="Filter by programme">
              <option value="">All programmes</option>
              {programmeOptions.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className={fieldClass} value={statusFilter} onChange={(e) => setStatusFilter(e.currentTarget.value)} aria-label="Filter by payment status">
              <option value="">All statuses</option>
              {staffTab === "invoices" ? (
                ["UNPAID", "PARTIALLY PAID", "PAID", "OVERDUE", "CANCELLED"].map((s) => <option key={s} value={s}>{s}</option>)
              ) : (
                ["PAYMENT RECEIVED", "PARTIAL PAYMENT RECEIVED", "FULL PAYMENT COMPLETED"].map((s) => <option key={s} value={s}>{s}</option>)
              )}
            </select>
            <Input className="h-9 text-sm" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.currentTarget.value)} aria-label="Filter from date" />
            <Input className="h-9 text-sm" type="date" value={dateTo} onChange={(e) => setDateTo(e.currentTarget.value)} aria-label="Filter to date" />
          </div>
        </Panel>
      )}

      {loading ? (
        <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><Clock className="h-4 w-4 animate-spin" /> Loading financial records…</div>
      ) : staffTab === "emails" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["all", "failed"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEmailFilter(key)}
                  className={cn("min-h-8 rounded-lg px-3 text-xs font-semibold", emailFilter === key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}
                >
                  {key === "all" ? "All deliveries" : "Failed only"}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" disabled={busyKey === "send-queued"} onClick={() => void handleSendQueued()}>
              <Send className="mr-1 h-3.5 w-3.5" /> {busyKey === "send-queued" ? "Sending…" : "Send queued emails now"}
            </Button>
          </div>
          <Panel>
            {filteredEmails.length === 0 ? (
              <p className="flex items-center gap-2 p-4 text-sm text-slate-500"><Mail className="h-4 w-4" /> No invoice or receipt email deliveries recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredEmails.map((row) => (
                  <article key={row.id} className="min-w-0 space-y-1.5 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-slate-900">{row.subject}</p>
                        <p className="break-all text-xs text-slate-600">{row.toEmail || "No registered email"} {row.toName ? `· ${row.toName}` : ""}</p>
                      </div>
                      <StatusBadge label={emailStatusLabel(row.status)} tone={emailStatusStyle(row.status)} />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span>{row.template === "finance_invoice" ? "Invoice" : "Receipt"}</span>
                      <span>Created {fmtDate(row.createdAt)}</span>
                      <span>Attempts: {row.attempts}</span>
                      {row.retryCount > 0 && <span>Retries: {row.retryCount}</span>}
                      {row.providerMessageId && <span className="break-all">Provider ID: {row.providerMessageId}</span>}
                    </div>
                    {row.lastError && (
                      <p className="break-words rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{row.lastError}</p>
                    )}
                    {["failed", "skipped"].includes(row.status) && (
                      <Button size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busyKey === `retry:${row.id}`} onClick={() => void handleRetryEmail(row.id)}>
                        <RefreshCw className="mr-1 h-3.5 w-3.5" /> Retry delivery
                      </Button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </Panel>
        </div>
      ) : staffTab === "invoices" ? (
        <Panel>
          {filteredInvoices.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No invoices match these filters. {invoices.length === 0 ? "Create the first invoice to get started." : ""}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredInvoices.map((inv) => (
                <article key={inv.id} className="min-w-0 space-y-2 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold text-slate-900">Invoice <span className="font-mono text-xs font-medium text-slate-600">{inv.invoiceNumber}</span></p>
                      <p className="break-words text-xs text-slate-600">
                        {inv.studentName} {inv.studentNumber ? `· ID ${inv.studentNumber}` : ""} · {inv.studentEmail || "No email"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge label={inv.status} tone={INVOICE_STATUS_STYLE[inv.status] ?? INVOICE_STATUS_STYLE.UNPAID} />
                      <StatusBadge label={`Email: ${emailStatusLabel(inv.emailStatus)}`} tone={emailStatusStyle(inv.emailStatus)} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-4">
                    <p className="break-words sm:col-span-2"><span className="text-slate-400">Programme:</span> {inv.programmeNames || "—"}</p>
                    <p><span className="text-slate-400">Issued:</span> {fmtDate(inv.issueDate)}</p>
                    <p><span className="text-slate-400">Due:</span> {fmtDate(inv.dueDate)}</p>
                    <p><span className="text-slate-400">Total:</span> <b className="text-slate-900">{money(inv.total, inv.currency)}</b></p>
                    <p><span className="text-slate-400">Paid:</span> {money(inv.paid, inv.currency)}</p>
                    <p><span className="text-slate-400">Balance:</span> <b className="text-slate-900">{money(inv.balance, inv.currency)}</b></p>
                    {inv.sessionLabel && <p className="break-words"><span className="text-slate-400">Session:</span> {inv.sessionLabel}</p>}
                  </div>
                  {inv.emailError && <p className="break-words rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{inv.emailError}</p>}
                  <ActionButtons
                    type="invoice"
                    id={inv.id}
                    busyKey={busyKey}
                    onView={handleView}
                    onDownload={handleDownload}
                    onPrint={handlePrint}
                    onResend={handleResend}
                    onCancel={canManage && inv.status !== "CANCELLED" && inv.status !== "PAID" && inv.paid <= 0 ? handleCancelInvoice : undefined}
                    canManage={canManage}
                  />
                </article>
              ))}
            </div>
          )}
        </Panel>
      ) : (
        <Panel>
          {filteredReceipts.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No verified payment receipts match these filters. Receipts appear automatically after a payment is verified.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredReceipts.map((rec) => (
                <article key={rec.id} className="min-w-0 space-y-2 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold text-slate-900">Receipt <span className="font-mono text-xs font-medium text-slate-600">{rec.receiptNumber}</span></p>
                      <p className="break-words text-xs text-slate-600">
                        {rec.studentName} {rec.studentNumber ? `· ID ${rec.studentNumber}` : ""} · {rec.studentEmail || "No email"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge label={rec.paymentStatus} tone={rec.paymentStatus === "FULL PAYMENT COMPLETED" ? "bg-emerald-100 text-emerald-800" : rec.paymentStatus === "PARTIAL PAYMENT RECEIVED" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-800"} />
                      <StatusBadge label={`Email: ${emailStatusLabel(rec.emailStatus)}`} tone={emailStatusStyle(rec.emailStatus)} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-4">
                    <p className="break-words sm:col-span-2"><span className="text-slate-400">Programme:</span> {rec.programmeNames || "—"}</p>
                    <p><span className="text-slate-400">Paid on:</span> {fmtDate(rec.paidOn)}</p>
                    <p><span className="text-slate-400">Amount received:</span> <b className="text-slate-900">{money(rec.amount, rec.currency)}</b></p>
                    <p><span className="text-slate-400">Fee / stage:</span> {rec.category || "—"} · {rec.paymentStage || "—"}</p>
                    {rec.obligationNumber && <p><span className="text-slate-400">Obligation:</span> <span className="font-mono">{rec.obligationNumber}</span></p>}
                    {rec.activity && <p><span className="text-slate-400">Activity:</span> {rec.activity}</p>}
                    <p><span className="text-slate-400">Method:</span> {rec.method || "—"}</p>
                    <p className="break-all"><span className="text-slate-400">Reference:</span> {rec.reference || "—"}</p>
                    <p><span className="text-slate-400">Paid to date:</span> {money(rec.paidToDate, rec.currency)}</p>
                    <p><span className="text-slate-400">Balance after:</span> {money(rec.balanceAfter, rec.currency)}</p>
                  </div>
                  {rec.emailError && <p className="break-words rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{rec.emailError}</p>}
                  <ActionButtons
                    type="receipt"
                    id={rec.id}
                    busyKey={busyKey}
                    onView={handleView}
                    onDownload={handleDownload}
                    onPrint={handlePrint}
                    onResend={handleResend}
                    canManage={canManage}
                  />
                </article>
              ))}
            </div>
          )}
        </Panel>
      )}

      {canManage && (
        <CreateInvoiceDialog
          open={createOpen}
          onOpenChange={(open) => { if (!creating) setCreateOpen(open); }}
          students={students}
          defaultSession={`${state.settings.academicYear}${state.settings.semester ? ` · ${state.settings.semester}` : ""}`}
          creating={creating}
          onCreate={async (input) => {
            setCreating(true);
            try {
              const result = await createFinanceInvoice(input);
              const sent = result.email_queued ? await sendFinanceEmailsNow() : {};
              if (!result.email_queued) {
                toast.error("Invoice generated successfully, but email delivery failed. The student has no registered email address.");
              } else if (sent.configured === false) {
                toast.success("Invoice generated successfully. A copy has been queued for the student's registered email address.");
              } else if ((sent.failed ?? 0) > 0) {
                toast.warning("Document generated successfully, but email delivery failed. An administrator can retry delivery.");
              } else {
                toast.success("Invoice generated successfully. A copy has been sent to the student's registered email address.");
              }
              setCreateOpen(false);
              await refreshFinance();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "The invoice could not be created.");
            } finally {
              setCreating(false);
            }
          }}
        />
      )}
    </div>
  );
}

function CreateInvoiceDialog({
  open, onOpenChange, students, defaultSession, creating, onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  students: Array<{ id: string; name: string; accountNumber?: string; programIds: string[]; email?: string }>;
  defaultSession: string;
  creating: boolean;
  onCreate: (input: CreateInvoiceInput) => Promise<void>;
}) {
  const [studentId, setStudentId] = useState("");
  const [dueDate, setDueDate] = useState(() => inputDate(new Date(Date.now() + 14 * 86400000)));
  const [currency, setCurrency] = useState<"USD" | "LRD">("USD");
  const [exchangeRate, setExchangeRate] = useState("");
  const [sessionLabel, setSessionLabel] = useState(defaultSession);
  const [dueDays, setDueDays] = useState(14);
  const [discount, setDiscount] = useState("0");
  const [notes, setNotes] = useState("");
  const [obligations, setObligations] = useState<FeeObligation[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [selectedObligations, setSelectedObligations] = useState<string[]>([]);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);
  const [loadingObligations, setLoadingObligations] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStudentId(students[0]?.id ?? "");
    setDueDays(14);
    setDueDate(inputDate(new Date(Date.now() + 14 * 86400000)));
    setCurrency("USD");
    setExchangeRate("");
    setSessionLabel(defaultSession);
    setDiscount("0");
    setNotes("");
    setObligations([]);
    setSelectedObligations([]);
    paymentsApi.channels().then((list) => {
      setChannels(list);
      setSelectedChannels(list.map((c) => c.id));
    }).catch(() => {
      setChannels([]);
      setSelectedChannels([]);
    });
  }, [open, students, defaultSession]);

  useEffect(() => {
    if (!open || !studentId) { setObligations([]); setSelectedObligations([]); return; }
    let active = true;
    setLoadingObligations(true);
    getStudentFinanceProfile(studentId)
      .then((profile) => {
        if (!active) return;
        const open = profile.obligations.filter((o) => Number(o.balance) > 0.005);
        setObligations(open);
        setSelectedObligations(open.map((o) => o.id));
      })
      .catch((err) => {
        if (!active) return;
        setObligations([]);
        setSelectedObligations([]);
        toast.error(err instanceof Error ? err.message : "Fee obligations could not be loaded.");
      })
      .finally(() => { if (active) setLoadingObligations(false); });
    return () => { active = false; };
  }, [open, studentId]);

  const rate = Number(exchangeRate) || 0;
  const lineAmount = (o: FeeObligation): number | null => {
    if (o.currency === currency) return Number(o.totalExpected);
    if (o.currency === "USD" && currency === "LRD") return rate > 0 ? Number(o.totalExpected) * rate : null;
    if (o.currency === "LRD" && currency === "USD") return Number(o.totalExpected) / Number(o.exchangeRate || 1);
    return null;
  };
  const selectedList = obligations.filter((o) => selectedObligations.includes(o.id));
  const hasMissingRate = selectedList.some((o) => lineAmount(o) === null);
  const subtotal = selectedList.reduce((sum, o) => sum + (lineAmount(o) ?? 0), 0);
  const discountValue = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const total = Math.max(subtotal - discountValue, 0);

  const toggleObligation = (id: string) => setSelectedObligations((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  const toggleChannel = (id: string) => setSelectedChannels((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  const setDue = (days: number) => {
    setDueDays(days);
    setDueDate(inputDate(new Date(Date.now() + Math.max(days, 0) * 86400000)));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg">Create invoice from fee obligations</DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">Choose the student&apos;s fee obligations and the payment channels the student may use. The school generates a unique invoice number and emails the PDF automatically to the student&apos;s registered address. Tuition is never invoiced.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-slate-600">Student</span>
              <select className={fieldClass} value={studentId} onChange={(e) => setStudentId(e.currentTarget.value)}>
                <option value="">Choose a student</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.accountNumber ? ` · ID ${s.accountNumber}` : ""}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Currency</span>
              <select className={fieldClass} value={currency} onChange={(e) => setCurrency(e.currentTarget.value as "USD" | "LRD")}>
                <option value="USD">USD</option>
                <option value="LRD">LRD</option>
              </select>
            </label>
            {currency === "LRD" && selectedList.some((o) => o.currency === "USD") && (
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">LRD rate per 1 USD</span>
                <Input className="h-9 w-full min-w-0 text-sm" type="number" min={0} step="0.01" value={exchangeRate} onChange={(e) => setExchangeRate(e.currentTarget.value)} placeholder="e.g. 185" />
                <span className="block text-[11px] text-slate-500">Used to convert USD fee obligations to LRD. The discount is entered in LRD.</span>
              </label>
            )}
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Payment due after</span>
              <select className={fieldClass} value={dueDays} onChange={(e) => setDue(Number(e.currentTarget.value))}>
                {[0, 7, 14, 30].map((d) => <option key={d} value={d}>{d === 0 ? "Due today" : `${d} days`}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Due date</span>
              <Input className="h-9 w-full min-w-0 text-sm" type="date" value={dueDate} onChange={(e) => setDueDate(e.currentTarget.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Academic or training session</span>
              <Input className="h-9 w-full min-w-0 text-sm" value={sessionLabel} onChange={(e) => setSessionLabel(e.currentTarget.value)} placeholder="e.g. 2027/2028 Intake" />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Fee obligations to invoice</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Only approved fees and contributions with an outstanding balance are shown. Registration Fee, Dinner Fee, Graduation Fee, Internship/Practical Fee and Other Admin-Approved Fees are the only allowed categories.</p>
            {loadingObligations ? (
              <p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><Clock className="h-3.5 w-3.5 animate-spin" /> Loading fee obligations…</p>
            ) : obligations.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No unpaid fee obligations for this student. Assign an optional fee in Fees &amp; Contributions Setup if needed.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                {obligations.map((o) => {
                  const amount = lineAmount(o);
                  return (
                    <li key={o.id}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white p-2">
                        <input type="checkbox" checked={selectedObligations.includes(o.id)} onChange={() => toggleObligation(o.id)} className="mt-0.5 h-4 w-4" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-slate-900">{o.categoryName} <span className="font-mono text-[10px] font-normal text-slate-500">{o.obligationNumber}</span></span>
                          <span className="block text-[11px] text-slate-500">{[o.programmeNames, o.activity].filter(Boolean).join(" · ") || "All active programmes"} · Balance {money(o.balance, o.currency)}{o.invoiceNumber ? ` · Already on ${o.invoiceNumber}` : ""}</span>
                        </span>
                        <span className="shrink-0 font-semibold text-slate-900">{amount === null ? "Enter LRD rate" : money(amount, currency)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Allowed payment channels</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Select the channels the student may use to pay this invoice. Active channels are selected by default.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {channels.map((c) => (
                <label key={c.id} className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", selectedChannels.includes(c.id) ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700")}>
                  <input type="checkbox" checked={selectedChannels.includes(c.id)} onChange={() => toggleChannel(c.id)} className="h-3.5 w-3.5" />
                  {c.label || c.provider} · {c.accountNumber}
                </label>
              ))}
              {channels.length === 0 && <span className="text-xs text-rose-700">No active payment channels. Activate MTN MoMo or Orange Money in Fees &amp; Contributions Setup first.</span>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Discount ({currency})</span>
              <Input className="h-9 w-full min-w-0 text-sm" type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.currentTarget.value)} />
            </label>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-xs">
              <div className="flex justify-between text-slate-600"><span>Subtotal</span><span>{money(subtotal, currency)}</span></div>
              {discountValue > 0 && <div className="flex justify-between text-slate-600"><span>Discount</span><span>- {money(discountValue, currency)}</span></div>}
              <div className="mt-1 flex justify-between border-t border-emerald-200 pt-1 text-sm font-extrabold text-emerald-900"><span>Total fees &amp; contributions</span><span>{money(total, currency)}</span></div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Note on this invoice (optional)</span>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} placeholder="Shown on the invoice and PDF." />
          </label>
        </div>
        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className="w-full sm:w-auto" disabled={creating} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            className="w-full bg-emerald-800 text-white hover:bg-emerald-900 sm:w-auto"
            disabled={creating || !studentId || selectedObligations.length === 0 || selectedChannels.length === 0 || hasMissingRate}
            onClick={() => void onCreate({
              studentId,
              obligationIds: selectedObligations,
              allowedChannelIds: selectedChannels,
              dueDate,
              currency,
              sessionLabel,
              discount: discountValue,
              notes,
              exchangeRate: currency === "LRD" ? rate : undefined,
            })}
          >
            {creating ? "Generating…" : "Generate & email invoice"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Compact card for the student dashboard linking to My Fees & Contributions. */
export function StudentFinanceCard() {
  const { currentUser } = useApp();
  const { summary, loading } = useStudentFinanceSummary();

  if (!currentUser) return null;
  const tuition = summary?.totalFees ?? 0;
  const paid = summary?.totalPaid ?? 0;
  const balance = summary?.balance ?? 0;
  const unpaidInvoices = summary?.openInvoices ?? 0;
  const invoiceCount = summary?.invoicesCount ?? 0;
  const receiptCount = summary?.receiptsCount ?? 0;

  if (loading) return null;
  if (invoiceCount === 0 && receiptCount === 0 && balance <= 0 && tuition <= 0) return null;

  return (
    <section className="min-w-0 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
            <Wallet className="h-4 w-4 text-emerald-700" /> My Fees &amp; Contributions
          </h2>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Outstanding balance <b className="text-slate-900">{money(balance, "USD")}</b>
            {" · "}{unpaidInvoices} open invoice(s){" · "}{receiptCount} receipt(s)
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="bg-emerald-800 text-white hover:bg-emerald-900"
          onClick={() => window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "fees" }))}
        >
          Pay fees
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Fees &amp; contributions</p><p className="mt-0.5 break-words font-semibold text-slate-900">{money(tuition, "USD")}</p><p className="text-[10px] text-slate-500">{summary?.obligationsCount ?? 0} fee obligation(s)</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Total paid</p><p className="mt-0.5 break-words font-semibold text-emerald-800">{money(paid, "USD")}</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Invoices</p><p className="mt-0.5 font-semibold text-slate-900">{invoiceCount}</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Receipts</p><p className="mt-0.5 font-semibold text-slate-900">{receiptCount}</p></div>
      </div>
    </section>
  );
}

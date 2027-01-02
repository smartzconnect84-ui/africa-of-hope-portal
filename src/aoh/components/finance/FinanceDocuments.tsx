import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Ban, CheckCircle2, Clock, Download, Eye, FileText, Mail,
  Plus, Printer, ReceiptText, RefreshCw, Search, Send, Trash2, Wallet,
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
import { registrationFeeOf } from "@/aoh/lib/programDelivery";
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

  const myFees = useMemo(
    () => state.fees.filter((f) => f.studentId === currentUser?.id),
    [state.fees, currentUser?.id],
  );
  const myTuition = useMemo(() => {
    if (!currentUser) return 0;
    return currentUser.programIds.reduce((total, id) => {
      const program = state.programs.find((p) => p.id === id);
      return total + (program ? registrationFeeOf(program) : 0);
    }, 0);
  }, [currentUser, state.programs]);
  const myPaid = myFees.reduce((sum, f) => sum + f.amount, 0);

  const staffSummary = useMemo(() => {
    const totalFees = students.reduce((sum, st) => sum + st.programIds.reduce((t, pid) => {
      const program = state.programs.find((p) => p.id === pid);
      return t + (program ? registrationFeeOf(program) : 0);
    }, 0), 0);
    const totalPaid = state.fees.reduce((sum, f) => sum + f.amount, 0);
    let fullyPaid = 0;
    let partiallyPaid = 0;
    let unpaid = 0;
    for (const st of students) {
      const due = st.programIds.reduce((t, pid) => {
        const program = state.programs.find((p) => p.id === pid);
        return t + (program ? registrationFeeOf(program) : 0);
      }, 0);
      if (due <= 0) continue;
      const paid = state.fees.filter((f) => f.studentId === st.id).reduce((t, f) => t + f.amount, 0);
      if (paid >= due) fullyPaid += 1;
      else if (paid > 0) partiallyPaid += 1;
      else unpaid += 1;
    }
    return {
      totalInvoices: invoices.length,
      totalPaid,
      totalOutstanding: Math.max(totalFees - totalPaid, 0),
      fullyPaid,
      partiallyPaid,
      unpaid,
      failedEmails: emails.filter((e) => ["failed", "skipped"].includes(e.status)).length,
    };
  }, [students, state.programs, state.fees, invoices.length, emails]);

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
        await load();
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
      await load();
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
      await load();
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
      await load();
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
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Emails could not be sent now.");
    } finally {
      setBusyKey(null);
    }
  };

  if (!currentUser) return null;

  if (isStudent) {
    const docCount = invoices.length + receipts.length;
    return (
      <div className="min-w-0 space-y-4" id="my-invoices-receipts">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold leading-tight text-slate-900 sm:text-xl">MY INVOICES &amp; RECEIPTS</h2>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">Official invoices, payment receipts and balances for your programme.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("mr-1 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <SummaryCard label="Total programme fees" value={money(myTuition, "USD")} />
          <SummaryCard label="Total payments made" value={money(myPaid, "USD")} tone="emerald" />
          <SummaryCard label="Outstanding balance" value={money(Math.max(myTuition - myPaid, 0), "USD")} tone="amber" />
          <SummaryCard label="Documents" value={docCount} hint={`${invoices.length} invoice(s) · ${receipts.length} receipt(s)`} />
        </div>

        {loadError && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {loadError}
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
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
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

      {loadError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {loadError}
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
          programs={state.programs}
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
              await load();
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
  open, onOpenChange, students, programs, defaultSession, creating, onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  students: Array<{ id: string; name: string; accountNumber?: string; programIds: string[]; email?: string }>;
  programs: Array<{ id: string; title: string; tuition: number; registrationFee?: number }>;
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
  const [extras, setExtras] = useState<Array<{ id: string; description: string; quantity: string; unit_amount: string }>>([]);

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
    setExtras([]);
  }, [open, students, defaultSession]);

  const student = students.find((s) => s.id === studentId);
  const programmeItems = (student?.programIds ?? []).map((pid) => programs.find((p) => p.id === pid)).filter(Boolean) as Array<{ id: string; title: string; tuition: number; registrationFee?: number }>;
  const rate = Number(exchangeRate) || 0;
  const programmeTotalUsd = programmeItems.reduce((sum, p) => sum + registrationFeeOf(p as never), 0);
  const programmeTotal = currency === "LRD" ? (rate > 0 ? programmeTotalUsd * rate : 0) : programmeTotalUsd;
  const extrasTotal = extras.reduce((sum, e) => sum + (Number(e.quantity) || 0) * (Number(e.unit_amount) || 0), 0);
  const subtotal = programmeTotal + extrasTotal;
  const discountValue = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const total = Math.max(subtotal - discountValue, 0);

  const setDue = (days: number) => {
    setDueDays(days);
    setDueDate(inputDate(new Date(Date.now() + Math.max(days, 0) * 86400000)));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg">Create invoice</DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">The school generates a unique invoice number and emails the PDF automatically to the student&apos;s registered address.</DialogDescription>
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
            {currency === "LRD" && (
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">LRD rate per 1 USD</span>
                <Input className="h-9 w-full min-w-0 text-sm" type="number" min={0} step="0.01" value={exchangeRate} onChange={(e) => setExchangeRate(e.currentTarget.value)} placeholder="e.g. 185" />
                <span className="block text-[11px] text-slate-500">Used only to convert programme fees to LRD. Extra lines and discount are entered in LRD.</span>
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
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Programme charges</p>
            {programmeItems.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">No programme is assigned. Add extra invoice lines below if needed.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                {programmeItems.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0 break-words">{p.title} <span className="text-slate-400">registration package</span></span>
                    <span className="shrink-0 font-semibold">{currency === "LRD" ? (rate > 0 ? money(registrationFeeOf(p as never) * rate, currency) : "Enter LRD rate") : money(registrationFeeOf(p as never), currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-600">Extra invoice lines (books, exam fee, etc.)</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 px-2 text-xs"
                onClick={() => setExtras((current) => [...current, { id: `line-${Date.now()}`, description: "", quantity: "1", unit_amount: "" }])}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Add line
              </Button>
            </div>
            {extras.map((line, index) => (
              <div key={line.id} className="grid grid-cols-[1fr_52px_80px_32px] items-center gap-1.5">
                <Input
                  className="h-8 min-w-0 text-xs"
                  value={line.description}
                  placeholder={`Item ${index + 1}`}
                  aria-label={`Extra item ${index + 1} description`}
                  onChange={(e) => setExtras((current) => current.map((x) => x.id === line.id ? { ...x, description: e.currentTarget.value } : x))}
                />
                <Input
                  className="h-8 min-w-0 px-1.5 text-xs"
                  type="number"
                  min={1}
                  value={line.quantity}
                  aria-label={`Extra item ${index + 1} quantity`}
                  onChange={(e) => setExtras((current) => current.map((x) => x.id === line.id ? { ...x, quantity: e.currentTarget.value } : x))}
                />
                <Input
                  className="h-8 min-w-0 px-1.5 text-xs"
                  type="number"
                  min={0}
                  step="0.01"
                  value={line.unit_amount}
                  placeholder="Amount"
                  aria-label={`Extra item ${index + 1} unit amount`}
                  onChange={(e) => setExtras((current) => current.map((x) => x.id === line.id ? { ...x, unit_amount: e.currentTarget.value } : x))}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  aria-label={`Remove extra item ${index + 1}`}
                  onClick={() => setExtras((current) => current.filter((x) => x.id !== line.id))}
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                </Button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Discount ({currency})</span>
              <Input className="h-9 w-full min-w-0 text-sm" type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.currentTarget.value)} />
            </label>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-xs">
              <div className="flex justify-between text-slate-600"><span>Subtotal</span><span>{money(subtotal, currency)}</span></div>
              {discountValue > 0 && <div className="flex justify-between text-slate-600"><span>Discount</span><span>- {money(discountValue, currency)}</span></div>}
              <div className="mt-1 flex justify-between border-t border-emerald-200 pt-1 text-sm font-extrabold text-emerald-900"><span>Total</span><span>{money(total, currency)}</span></div>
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
            disabled={creating || !studentId || (currency === "LRD" && programmeItems.length > 0 && rate <= 0)}
            onClick={() => void onCreate({
              studentId,
              dueDate,
              currency,
              sessionLabel,
              discount: discountValue,
              notes,
              exchangeRate: currency === "LRD" ? rate : undefined,
              extraItems: extras
                .filter((e) => e.description.trim() && Number(e.unit_amount) > 0)
                .map((e) => ({
                  description: e.description.trim(),
                  quantity: Math.max(1, Number(e.quantity) || 1),
                  unit_amount: Math.max(0, Number(e.unit_amount) || 0),
                })),
            })}
          >
            {creating ? "Generating…" : "Generate & email invoice"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Compact card for the student dashboard linking to My Invoices & Receipts. */
export function StudentFinanceCard() {
  const { state, currentUser } = useApp();
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [receipts, setReceipts] = useState<FinanceReceipt[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (currentUser?.role !== "Student") { setLoading(false); return; }
    Promise.all([listFinanceInvoices(), listFinanceReceipts()])
      .then(([inv, rec]) => { if (active) { setInvoices(inv); setReceipts(rec); } })
      .catch(() => { /* card stays hidden if migration is not applied yet */ })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser?.id, currentUser?.role]);

  if (!currentUser) return null;
  const tuition = currentUser.programIds.reduce((total, id) => {
    const program = state.programs.find((p) => p.id === id);
    return total + (program ? registrationFeeOf(program) : 0);
  }, 0);
  const paid = state.fees.filter((f) => f.studentId === currentUser.id).reduce((sum, f) => sum + f.amount, 0);
  const balance = Math.max(tuition - paid, 0);
  const unpaidInvoices = invoices.filter((i) => !["PAID", "CANCELLED"].includes(i.status)).length;

  if (loading) return null;
  if (invoices.length === 0 && receipts.length === 0 && balance <= 0) return null;

  return (
    <section className="min-w-0 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
            <Wallet className="h-4 w-4 text-emerald-700" /> My Invoices &amp; Receipts
          </h2>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Outstanding balance <b className="text-slate-900">{money(balance, "USD")}</b>
            {" · "}{unpaidInvoices} open invoice(s){" · "}{receipts.length} receipt(s)
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="bg-emerald-800 text-white hover:bg-emerald-900"
          onClick={() => window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "finance-documents" }))}
        >
          View documents
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Programme fees</p><p className="mt-0.5 break-words font-semibold text-slate-900">{money(tuition, "USD")}</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Total paid</p><p className="mt-0.5 break-words font-semibold text-emerald-800">{money(paid, "USD")}</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Invoices</p><p className="mt-0.5 font-semibold text-slate-900">{invoices.length}</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Receipts</p><p className="mt-0.5 font-semibold text-slate-900">{receipts.length}</p></div>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, ArrowRight, Banknote, CalendarDays, CheckCircle2, ChevronRight,
  Clock, Download, FileSpreadsheet, FileText, Landmark, Receipt, RefreshCw, Smartphone, Wallet,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { Button } from "@/aoh/components/ui/button";
import { Badge } from "@/aoh/components/ui/badge";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, StatCard, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  getStudentFinanceProfile, explainFeeError, type FeeObligation, type StudentFeeProfile,
  type PaymentStage, type FeeCurrency,
} from "@/aoh/lib/studentFees";
import {
  PAYMENT_PROVIDER_LABELS, PROVIDER_CURRENCIES, paymentsApi, type PaymentChannel, type OnlinePayment,
} from "@/aoh/lib/payments";
import { viewFinancePdf } from "@/aoh/lib/financeDocuments";
import {
  exportFinancePdf, exportFinanceXlsx, OFFICIAL_MOTTO, OFFICIAL_PARENT_NAME, OFFICIAL_SCHOOL_NAME,
  type ExportBlock,
} from "@/aoh/lib/financeExports";

const STEPS = ["Select fee", "Fee details", "Payment stage", "Review", "Payment method", "Confirm & pay", "Status & receipt"];

function fmtMoney(value: unknown, currency = "USD"): string {
  const amount = Number(value);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safe.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const raw = String(value);
  const date = /^\d{4}-\d{2}-\d{2}/.test(raw) ? new Date(`${raw.slice(0, 10)}T00:00:00Z`) : new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function statusTone(status: string): string {
  if (status === "Fully Paid") return "bg-emerald-100 text-emerald-800";
  if (status === "Partially Paid") return "bg-amber-100 text-amber-800";
  if (status === "Unpaid") return "bg-slate-100 text-slate-700";
  return "bg-slate-100 text-slate-700";
}

function stageOptions(ob: FeeObligation): Array<{ key: "first" | "full" | "second"; label: string; description: string; amount: number; available: boolean; reason?: string }> {
  const today = todayIso();
  const balance = Number(ob.balance) || 0;
  const firstPaid = Number(ob.firstPaid) || 0;
  const firstAmount = Number(ob.firstAmount) || 0;
  const firstDone = firstAmount > 0 && firstPaid >= firstAmount - 0.005;
  const firstRemaining = Math.max(firstAmount - firstPaid, 0);
  const totalPaid = Number(ob.totalPaid) || 0;
  const secondOpen = today >= String(ob.secondAvailableOn).slice(0, 10);
  return [
    {
      key: "first",
      label: "1st Payment",
      description: totalPaid > 0 && !firstDone
        ? `Finish the 1st Payment. Remaining for this stage: ${fmtMoney(firstRemaining, ob.currency)}.`
        : `${ob.firstPercent}% of this fee.`,
      amount: Math.min(firstRemaining > 0 ? firstRemaining : firstAmount, balance),
      available: balance > 0.005 && !firstDone && firstRemaining > 0.005,
      reason: firstDone ? "The 1st Payment is complete." : balance <= 0.005 ? "This fee is paid in full." : undefined,
    },
    {
      key: "full",
      label: "Full payment at once",
      description: "Pay the full remaining balance now. You do not need to wait for the 2nd Payment date.",
      amount: balance,
      available: balance > 0.005 && totalPaid <= 0.005 && ob.allowFullPayment,
      reason: totalPaid > 0.005 ? "Full-at-once is only available before the 1st Payment." : !ob.allowFullPayment ? "Full payment at once is not allowed for this fee." : undefined,
    },
    {
      key: "second",
      label: "2nd Payment",
      description: `${ob.secondPercent}% of this fee. Available from ${fmtDate(ob.secondAvailableOn)}.`,
      amount: Math.min(balance, Math.max(Number(ob.secondAmount) - Number(ob.secondPaid), 0) || balance),
      available: balance > 0.005 && firstDone && secondOpen,
      reason: !firstDone ? "Pay the 1st Payment first." : !secondOpen ? `The 2nd Payment opens on ${fmtDate(ob.secondAvailableOn)}.` : undefined,
    },
  ];
}

export default function StudentFeesView() {
  const { currentUser, reloadKey } = useApp();
  const [profile, setProfile] = useState<StudentFeeProfile | null>(null);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [obligationId, setObligationId] = useState("");
  const [stageChoice, setStageChoice] = useState<"first" | "full" | "second">("first");
  const [channelId, setChannelId] = useState("");
  const [mode, setMode] = useState<"online" | "report">("online");
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(todayIso());
  const [reportCurrency, setReportCurrency] = useState<FeeCurrency>("USD");
  const [reportAmount, setReportAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<{ kind: "online"; payment: OnlinePayment } | { kind: "report"; submissionId: string } | null>(null);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearPollingInterval = useCallback(() => {
    if (pollingIntervalRef.current !== null) {
      window.clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextProfile, nextChannels] = await Promise.all([getStudentFinanceProfile(), paymentsApi.channels()]);
      setProfile(nextProfile);
      setChannels(nextChannels);
    } catch (err) {
      setError(explainFeeError(err as { message?: string }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, reloadKey]);

  // Clean up any active polling interval when the component unmounts.
  useEffect(() => {
    return () => {
      clearPollingInterval();
    };
  }, [clearPollingInterval]);

  const obligations = useMemo(() => profile?.obligations ?? [], [profile]);
  const payable = useMemo(() => obligations.filter((o) => o.balance > 0.005), [obligations]);
  const selected = obligations.find((o) => o.id === obligationId) ?? null;
  const options = selected ? stageOptions(selected) : [];
  const chosen = options.find((o) => o.key === stageChoice) ?? null;
  const allowedChannels = useMemo(
    () => (selected ? channels.filter((c) => c.active && (selected.allowedChannelIds ?? []).includes(c.id)) : []),
    [channels, selected],
  );
  const selectedChannel = allowedChannels.find((c) => c.id === channelId) ?? null;
  const onlineSupported = !!(selected && selectedChannel && PROVIDER_CURRENCIES[selectedChannel.provider].includes(selected.currency));
  const payStage: PaymentStage = stageChoice === "second" ? "2nd Payment" : "1st Payment";
  const payAmount = chosen?.amount ?? 0;
  const reportSameCurrency = selected ? reportCurrency === selected.currency : true;

  const resetFlow = () => {
    clearPollingInterval();
    setStep(1);
    setObligationId("");
    setStageChoice("first");
    setChannelId("");
    setMode("online");
    setPhone("");
    setReference("");
    setPaidOn(todayIso());
    setReportCurrency("USD");
    setReportAmount("");
    setNote("");
    setSubmitError("");
    setResult(null);
  };

  const openFlow = (ob?: FeeObligation) => {
    resetFlow();
    if (ob) {
      setObligationId(ob.id);
      setReportCurrency(ob.currency);
      setStep(2);
    }
    setOpen(true);
  };

  const chooseObligation = (ob: FeeObligation) => {
    setObligationId(ob.id);
    setStageChoice("first");
    setChannelId("");
    setMode("online");
    setReportCurrency(ob.currency);
    setReportAmount("");
    setStep(2);
  };

  const goStage = () => {
    if (!selected) return;
    const nextOptions = stageOptions(selected);
    const firstAvailable = nextOptions.find((o) => o.available);
    if (!firstAvailable) {
      toast.error("This fee has no payment stage open now.");
      return;
    }
    setStageChoice(firstAvailable.key);
    setReportAmount("");
    setStep(3);
  };

  const goMethod = () => {
    if (!selected || !chosen?.available) {
      toast.error("Choose an available payment stage.");
      return;
    }
    if (!channelId) {
      const firstAllowed = allowedChannels[0];
      if (firstAllowed) {
        setChannelId(firstAllowed.id);
        setMode(PROVIDER_CURRENCIES[firstAllowed.provider].includes(selected.currency) ? "online" : "report");
      }
    }
    setStep((s) => Math.max(s, 5));
  };

  const submitPayment = async () => {
    if (!selected || !chosen || !selectedChannel) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      if (mode === "online") {
        if (!onlineSupported) throw new Error("Online payment is not available for this currency and method. Report your transfer instead.");
        if (!phone.trim()) throw new Error("Enter the mobile money number that will pay.");
        const payment = await paymentsApi.initiateOnline({
          provider: selectedChannel.provider,
          amount: payAmount,
          currency: selected.currency,
          category: selected.categoryName,
          obligationId: selected.id,
          paymentStage: payStage,
          invoiceId: selected.invoiceId,
          phone,
          idempotencyKey: crypto.randomUUID(),
        });
        setResult({ kind: "online", payment });
        // Clear any existing polling interval before starting a new one.
        clearPollingInterval();
        // Poll provider status until the payment reaches a terminal state.
        let attempts = 0;
        pollingIntervalRef.current = window.setInterval(async () => {
          attempts += 1;
          try {
            const updated = await paymentsApi.onlineStatus(payment.id);
            setResult({ kind: "online", payment: updated });
            if (updated.state !== "pending") {
              clearPollingInterval();
              if (updated.state === "successful") {
                toast.success("Payment verified by the provider.");
              } else {
                toast.error(updated.message || "Payment failed. Please try again.");
              }
            }
          } catch {
            // Keep polling; a transient read failure should not stop the flow.
          }
          if (attempts >= 60) clearPollingInterval();
        }, 2000);
        window.setTimeout(() => clearPollingInterval(), 120000);
      } else {
        const amount = Number(reportAmount);
        if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter the amount you paid.");
        if (reportSameCurrency && amount > payAmount + 0.005) throw new Error("The amount is more than this stage requires.");
        if (!phone.trim()) throw new Error("Enter the mobile money number used to pay.");
        if (reference.trim().length < 4) throw new Error("Enter the transaction ID from your mobile money message.");
        const submissionId = await paymentsApi.submit({
          channelId: selectedChannel.id,
          obligationId: selected.id,
          paymentStage: payStage,
          invoiceId: selected.invoiceId,
          amount,
          currency: reportCurrency,
          category: selected.categoryName,
          payerPhone: phone,
          transactionReference: reference,
          paidOn,
          note,
        });
        setResult({ kind: "report", submissionId });
      }
      setStep(7);
      await load();
    } catch (err) {
      const message = explainFeeError(err as { message?: string });
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const refreshOnlineStatus = async () => {
    if (!result || result.kind !== "online") return;
    setSubmitting(true);
    try {
      const payment = await paymentsApi.onlineStatus(result.payment.id);
      setResult({ kind: "online", payment });
      await load();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setSubmitting(false);
    }
  };

  const currentSubmission = result?.kind === "report"
    ? profile?.submissions.find((s) => s.id === result.submissionId) ?? null
    : null;
  const onlineSubmission = result?.kind === "online"
    ? profile?.submissions.find((s) => s.id === result.payment.id) ?? null
    : null;
  const receiptId = currentSubmission?.status === "confirmed"
    ? profile?.payments.find((p) => p.receiptNumber && p.receiptNumber === currentSubmission.receiptNumber)?.receiptId
    : onlineSubmission?.status === "confirmed"
      ? profile?.payments.find((p) => p.receiptNumber && p.receiptNumber === onlineSubmission.receiptNumber)?.receiptId
      : null;

  const buildStatementBlocks = (): ExportBlock[] => {
    if (!profile) return [];
    const summaryRows = [
      { metric: "Total fees & contributions (USD equivalent)", value: fmtMoney(profile.summary.totalFees, "USD") },
      { metric: "1st Payment total (USD)", value: fmtMoney(profile.summary.firstPayment, "USD") },
      { metric: "2nd Payment total (USD)", value: fmtMoney(profile.summary.secondPayment, "USD") },
      { metric: "Total paid (USD)", value: fmtMoney(profile.summary.totalPaid, "USD") },
      { metric: "Outstanding balance (USD equivalent)", value: fmtMoney(profile.summary.balance, "USD") },
      { metric: "Account status", value: profile.summary.status },
      { metric: "Tuition", value: "FREE — tuition is not charged" },
    ];
    const obligationRows = profile.obligations.map((o) => ({
      fee: o.categoryName,
      number: o.obligationNumber,
      programme: [o.programmeNames, o.activity].filter(Boolean).join(" · ") || "—",
      expected: fmtMoney(o.totalExpected, o.currency),
      first: `${fmtMoney(o.firstPaid, o.currency)} / ${fmtMoney(o.firstAmount, o.currency)}`,
      second: `${fmtMoney(o.secondPaid, o.currency)} / ${fmtMoney(o.secondAmount, o.currency)}`,
      totalPaid: fmtMoney(o.totalPaid, o.currency),
      balance: fmtMoney(o.balance, o.currency),
      status: o.status,
      deadline: fmtDate(o.deadline),
      secondOpen: fmtDate(o.secondAvailableOn),
    }));
    const paymentRows = profile.payments.map((p) => ({
      date: fmtDate(p.transactionDate),
      receipt: p.receiptNumber || "—",
      fee: p.categoryName,
      stage: p.paymentStage,
      amount: fmtMoney(p.amount, "USD"),
      tendered: `${fmtMoney(p.tenderedAmount, p.tenderedCurrency)} (${p.method})`,
      reference: p.reference,
      verifiedBy: p.verifiedByName || "—",
    }));
    const submissionRows = profile.submissions.map((s) => ({
      date: fmtDate(s.createdAt),
      fee: s.category,
      stage: s.paymentStage || "—",
      amount: fmtMoney(s.amount, s.currency),
      reference: s.transactionReference,
      provider: PAYMENT_PROVIDER_LABELS[s.provider as keyof typeof PAYMENT_PROVIDER_LABELS] ?? s.provider,
      status: s.status === "confirmed" ? "Verified" : s.status === "rejected" ? "Rejected" : "Pending verification",
      receipt: s.receiptNumber || "—",
    }));
    return [
      { title: "Account summary", columns: [{ key: "metric", header: "Item" }, { key: "value", header: "Value", align: "right" }], rows: summaryRows },
      {
        title: "Fees & contributions",
        columns: [
          { key: "fee", header: "Fee" }, { key: "number", header: "Obligation no." }, { key: "programme", header: "Programme / activity" },
          { key: "expected", header: "Total fees" }, { key: "first", header: "1st Payment (paid / due)" }, { key: "second", header: "2nd Payment (paid / due)" },
          { key: "totalPaid", header: "Total paid" }, { key: "balance", header: "Balance" }, { key: "status", header: "Status" }, { key: "deadline", header: "Deadline" },
        ],
        rows: obligationRows,
      },
      {
        title: "Verified payments",
        columns: [
          { key: "date", header: "Date" }, { key: "receipt", header: "Receipt" }, { key: "fee", header: "Fee" }, { key: "stage", header: "Stage" },
          { key: "amount", header: "Amount (USD)" }, { key: "tendered", header: "Tendered" }, { key: "reference", header: "Reference" }, { key: "verifiedBy", header: "Verified by" },
        ],
        rows: paymentRows,
      },
      {
        title: "Reported payments",
        columns: [
          { key: "date", header: "Date" }, { key: "fee", header: "Fee" }, { key: "stage", header: "Stage" }, { key: "amount", header: "Amount" },
          { key: "reference", header: "Reference" }, { key: "provider", header: "Provider" }, { key: "status", header: "Status" }, { key: "receipt", header: "Receipt" },
        ],
        rows: submissionRows,
      },
    ];
  };

  const exportStatement = async (format: "pdf" | "xlsx") => {
    if (!profile) return;
    setExporting(true);
    try {
      const input = {
        title: "STUDENT FEES & CONTRIBUTIONS STATEMENT",
        subtitle: `${profile.student.name} · Student ID ${profile.student.studentNumber || "—"} · ${profile.student.email || "No email"}`,
        meta: [`Programmes: ${profile.student.programmes.map((p) => p.title).join(", ") || "—"}`, `Statement date: ${fmtDate(todayIso())}`],
        blocks: buildStatementBlocks(),
        filename: `AOH-Fees-Statement-${profile.student.studentNumber || profile.student.name}-${todayIso()}`,
        sheetName: "Fees Statement",
        orientation: "landscape" as const,
      };
      if (format === "pdf") await exportFinancePdf(input);
      else await exportFinanceXlsx(input);
      toast.success(`${format === "pdf" ? "PDF" : "Excel"} statement downloaded.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The statement could not be exported.");
    } finally {
      setExporting(false);
    }
  };

  if (loading && !profile) {
    return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Clock className="h-4 w-4 animate-spin" /> Loading your fees and contributions…</div>;
  }

  const summary = profile?.summary;

  return (
    <div className="min-w-0 space-y-4" id="my-fees">
      <div className={cn(panelClass, "overflow-hidden p-0")}>
        <div className="bg-emerald-900 px-4 py-3 text-white sm:px-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">{OFFICIAL_PARENT_NAME}</p>
          <h1 className="mt-0.5 text-base font-extrabold leading-tight sm:text-lg">{OFFICIAL_SCHOOL_NAME}</h1>
          <p className="mt-0.5 text-xs font-medium text-emerald-100">{OFFICIAL_MOTTO}</p>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0">
            <SectionHeader title="MY FEES & CONTRIBUTIONS" subtitle="Pay approved fees in one place. Tuition is FREE." />
            <p className="mt-1 text-xs text-slate-600">
              {profile?.student.name} · Student ID <b>{profile?.student.studentNumber || "—"}</b> · {profile?.student.programmes.map((p) => p.title).join(", ") || "No active programme"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={cn("mr-1 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={() => void exportStatement("pdf")} disabled={exporting || !profile}>
              <FileText className="mr-1 h-3.5 w-3.5" /> Statement PDF
            </Button>
            <Button variant="outline" size="sm" onClick={() => void exportStatement("xlsx")} disabled={exporting || !profile}>
              <FileSpreadsheet className="mr-1 h-3.5 w-3.5" /> Statement Excel
            </Button>
            <Button size="sm" className="bg-emerald-800 text-white hover:bg-emerald-900" onClick={() => openFlow()} disabled={payable.length === 0}>
              <Wallet className="mr-1 h-3.5 w-3.5" /> Pay fees
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Banknote} label="Total fees due" value={fmtMoney(summary?.totalFees ?? 0, "USD")} hint="USD equivalent of all approved fees & contributions" />
        <StatCard icon={Receipt} label="Total paid (1st + 2nd)" value={fmtMoney(summary?.totalPaid ?? 0, "USD")} tone="emerald" hint={`1st ${fmtMoney(summary?.firstPayment ?? 0)} · 2nd ${fmtMoney(summary?.secondPayment ?? 0)}`} />
        <StatCard icon={Wallet} label="Outstanding balance" value={fmtMoney(summary?.balance ?? 0, "USD")} tone="amber" hint="Expected total minus verified payments" />
        <StatCard icon={CheckCircle2} label="Status" value={summary?.status === "PAID IN FULL" ? "Paid in full" : summary?.status === "PART PAYMENT" ? "Part payment" : summary?.status === "NO FEES" ? "No fees" : "Unpaid"} tone="emerald" hint={`${profile?.obligations.length ?? 0} fee obligation(s)`} />
      </div>

      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
        <b>Tuition is completely FREE.</b> Only approved fees and contributions appear here: Registration Fee, Dinner Fee, Graduation Fee, Internship/Practical Fee and Other Admin-Approved Fees. Each payment is applied to its own obligation. Pending or unverified payments do not count until the finance office verifies them.
      </div>

      <section className={cn(panelClass, "overflow-hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">My fee obligations</h2>
          <span className="text-xs text-slate-500">{obligations.length} obligation(s)</span>
        </div>
        {obligations.length === 0 ? (
          <div className="p-5"><EmptyState icon={Wallet} title="No fees on your account" hint="Approved fees and contributions assigned to you will appear here." /></div>
        ) : (
          <div className="divide-y divide-slate-100">
            {obligations.map((o) => (
              <article key={o.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{o.categoryName}</h3>
                      <Badge className={statusTone(o.status)}>{o.status}</Badge>
                      {o.isOptional && <Badge variant="secondary" className="text-[10px]">Optional fee</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {o.obligationNumber} · {[o.programmeNames, o.activity].filter(Boolean).join(" · ") || "All active programmes"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => openFlow(o)} disabled={o.balance <= 0.005}>
                      {o.balance <= 0.005 ? "Paid" : "Pay this fee"}
                    </Button>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-7">
                  <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Total fees</p><p className="mt-0.5 font-semibold text-slate-900">{fmtMoney(o.totalExpected, o.currency)}</p>{o.adjustmentsTotal !== 0 && <p className="text-[10px] text-slate-500">Adjustments {fmtMoney(o.adjustmentsTotal, o.currency)}</p>}</div>
                  <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">1st Payment due</p><p className="mt-0.5 font-semibold text-slate-900">{fmtMoney(o.firstAmount, o.currency)}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">1st Payment paid</p><p className="mt-0.5 font-semibold text-emerald-800">{fmtMoney(o.firstPaid, o.currency)}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">2nd Payment due</p><p className="mt-0.5 font-semibold text-slate-900">{fmtMoney(o.secondAmount, o.currency)}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">2nd Payment paid</p><p className="mt-0.5 font-semibold text-emerald-800">{fmtMoney(o.secondPaid, o.currency)}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Total paid</p><p className="mt-0.5 font-semibold text-emerald-800">{fmtMoney(o.totalPaid, o.currency)}</p></div>
                  <div className="rounded-lg bg-amber-50 p-2"><p className="text-amber-800">Balance</p><p className="mt-0.5 font-bold text-amber-900">{fmtMoney(o.balance, o.currency)}</p></div>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> Deadline: {fmtDate(o.deadline)}</span>
                  <span>2nd Payment available: {fmtDate(o.secondAvailableOn)}</span>
                  {o.invoiceNumber && <span>Invoice: {o.invoiceNumber}</span>}
                  {o.notes && <span>Note: {o.notes}</span>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cn(panelClass, "overflow-hidden")}>
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">Verified payments</h2>
            <p className="text-xs text-slate-500">Only verified payments count. Each receipt opens the official PDF.</p>
          </div>
          {(profile?.payments.length ?? 0) === 0 ? (
            <div className="p-4 text-sm text-slate-500">No verified payments yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {profile?.payments.map((p) => (
                <article key={p.id} className="space-y-1.5 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{p.categoryName} · {p.paymentStage}</p>
                      <p className="text-[11px] text-slate-500">{fmtDate(p.transactionDate)} · {p.method} · {p.reference}</p>
                    </div>
                    <p className="text-sm font-bold text-emerald-800">{fmtMoney(p.creditAmount, p.currency)}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>Verified by {p.verifiedByName || "Finance"} {p.receiptNumber ? `· Receipt ${p.receiptNumber}` : ""}</span>
                    {p.receiptId && (
                      <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => void viewFinancePdf("receipt", p.receiptId as string).catch((err) => toast.error(err instanceof Error ? err.message : "Receipt could not be opened."))}>
                        <Download className="mr-1 h-3 w-3" /> Receipt PDF
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className={cn(panelClass, "overflow-hidden")}>
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">Payment reports & status</h2>
            <p className="text-xs text-slate-500">Pending and rejected reports never count toward your balance.</p>
          </div>
          {(profile?.submissions.length ?? 0) === 0 ? (
            <div className="p-4 text-sm text-slate-500">No payment reports yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {profile?.submissions.map((s) => (
                <article key={s.id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{s.category} · {s.paymentStage || "—"}</p>
                    <p className="text-[11px] text-slate-500">{fmtDate(s.paidOn)} · {PAYMENT_PROVIDER_LABELS[s.provider as keyof typeof PAYMENT_PROVIDER_LABELS] ?? s.provider} · {s.transactionReference}</p>
                    {s.reviewNote && <p className="mt-1 text-[11px] text-slate-600">Finance note: {s.reviewNote}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-slate-900">{fmtMoney(s.amount, s.currency)}</p>
                    <Badge className={s.status === "confirmed" ? "bg-emerald-100 text-emerald-800" : s.status === "rejected" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}>
                      {s.status === "confirmed" ? "Verified" : s.status === "rejected" ? "Rejected" : "Pending verification"}
                    </Badge>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <Dialog open={open} onOpenChange={(next) => { if (!submitting) { setOpen(next); if (!next) { clearPollingInterval(); resetFlow(); } } }}>
        <DialogContent className="max-h-[94dvh] w-[calc(100vw-1.25rem)] max-w-3xl overflow-y-auto p-4 sm:p-5">
          <DialogHeader>
            <DialogTitle className="text-base sm:text-lg">Pay a fee or contribution</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">Step {step} of 7 · {STEPS[step - 1]}</DialogDescription>
          </DialogHeader>

          <ol className="flex flex-wrap gap-1.5" aria-label="Payment steps">
            {STEPS.map((label, index) => {
              const n = index + 1;
              return (
                <li key={label} className={cn("rounded-full px-2 py-1 text-[10px] font-semibold sm:text-[11px]", n === step ? "bg-emerald-800 text-white" : n < step ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500")}>
                  {n}. {label}
                </li>
              );
            })}
          </ol>

          {step === 1 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-600">Choose the fee obligation you want to pay.</p>
              {payable.length === 0 ? <EmptyState icon={CheckCircle2} title="Nothing to pay" hint="All fees on your account are paid in full." /> : payable.map((o) => (
                <button key={o.id} type="button" onClick={() => chooseObligation(o)} className="flex w-full items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-emerald-500 hover:bg-emerald-50/40">
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900">{o.categoryName}</span>
                    <span className="block text-xs text-slate-500">{o.obligationNumber} · {[o.programmeNames, o.activity].filter(Boolean).join(" · ") || "All active programmes"}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-bold text-amber-800">{fmtMoney(o.balance, o.currency)}</span>
                    <span className="block text-[11px] text-slate-500">Balance</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {step === 2 && selected && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-slate-900">{selected.categoryName}</p>
                    <p className="text-xs text-slate-500">{selected.obligationNumber} · {selected.programmeNames || "All active programmes"}</p>
                    {selected.activity && <p className="text-xs text-slate-600">Activity: {selected.activity}</p>}
                  </div>
                  <Badge className={statusTone(selected.status)}>{selected.status}</Badge>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg bg-white p-2"><dt className="text-slate-500">Expected total</dt><dd className="font-semibold text-slate-900">{fmtMoney(selected.totalExpected, selected.currency)}</dd></div>
                  <div className="rounded-lg bg-white p-2"><dt className="text-slate-500">Adjustments</dt><dd className="font-semibold text-slate-900">{fmtMoney(selected.adjustmentsTotal, selected.currency)}</dd></div>
                  <div className="rounded-lg bg-white p-2"><dt className="text-slate-500">Balance</dt><dd className="font-bold text-amber-800">{fmtMoney(selected.balance, selected.currency)}</dd></div>
                  <div className="rounded-lg bg-white p-2"><dt className="text-slate-500">1st Payment</dt><dd className="font-semibold text-slate-900">{fmtMoney(selected.firstPaid, selected.currency)} paid of {fmtMoney(selected.firstAmount, selected.currency)}</dd></div>
                  <div className="rounded-lg bg-white p-2"><dt className="text-slate-500">2nd Payment</dt><dd className="font-semibold text-slate-900">{fmtMoney(selected.secondPaid, selected.currency)} paid of {fmtMoney(selected.secondAmount, selected.currency)}</dd></div>
                  <div className="rounded-lg bg-white p-2"><dt className="text-slate-500">Total paid</dt><dd className="font-semibold text-emerald-800">{fmtMoney(selected.totalPaid, selected.currency)}</dd></div>
                </dl>
                <p className="mt-3 text-[11px] text-slate-500">Deadline: {fmtDate(selected.deadline)} · 2nd Payment available from {fmtDate(selected.secondAvailableOn)} · Amounts in {selected.currency}.</p>
              </div>
            </div>
          )}

          {step === 3 && selected && (
            <div className="space-y-2">
              <p className="text-xs text-slate-600">Choose how much you want to pay now. The 1st Payment is {selected.firstPercent}% and the 2nd Payment is {selected.secondPercent}%. You may pay the full amount at once before the 1st Payment.</p>
              {options.map((opt) => (
                <button key={opt.key} type="button" disabled={!opt.available} onClick={() => { setStageChoice(opt.key); setReportAmount(""); }} className={cn("flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition", stageChoice === opt.key && opt.available ? "border-emerald-600 bg-emerald-50" : "border-slate-200", !opt.available && "cursor-not-allowed opacity-55")}>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900">{opt.label}</span>
                    <span className="block text-xs text-slate-600">{opt.available ? opt.description : opt.reason}</span>
                  </span>
                  <span className="shrink-0 text-right text-sm font-bold text-emerald-900">{fmtMoney(opt.amount, selected.currency)}</span>
                </button>
              ))}
              {!options.some((o) => o.available) && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">No payment stage is open now. {selected.firstPaid >= selected.firstAmount - 0.005 && `The 2nd Payment opens on ${fmtDate(selected.secondAvailableOn)}.`}</p>
              )}
            </div>
          )}

          {step === 4 && selected && chosen && (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Review your payment</p>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">Fee</dt><dd className="font-semibold text-slate-900">{selected.categoryName}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">Obligation</dt><dd className="font-mono text-xs text-slate-700">{selected.obligationNumber}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">Stage</dt><dd className="font-semibold text-slate-900">{chosen.label}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">Programme / activity</dt><dd className="text-right text-slate-800">{[selected.programmeNames, selected.activity].filter(Boolean).join(" · ") || "—"}</dd></div>
                  <div className="flex justify-between gap-3 border-t border-emerald-200 pt-2 text-base"><dt className="font-bold text-slate-900">Amount to pay</dt><dd className="font-extrabold text-emerald-900">{fmtMoney(payAmount, selected.currency)}</dd></div>
                  <div className="flex justify-between gap-3 text-xs text-slate-500"><dt>Balance after this payment</dt><dd>{fmtMoney(Math.max(Number(selected.balance) - payAmount, 0), selected.currency)}</dd></div>
                </dl>
              </div>
              <p className="text-xs text-slate-500">The 1st Payment is saved as the 1st Payment. The 2nd Payment never overwrites it. Total paid is always 1st + 2nd.</p>
            </div>
          )}

          {step === 5 && selected && chosen && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">The administration selects which channels are allowed for this fee. Choose one of the allowed methods.</p>
              {allowedChannels.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">No payment channel is allowed for this fee yet. Contact the finance office.</div>
              ) : (
                <div className="space-y-2">
                  {allowedChannels.map((c) => {
                    const supported = PROVIDER_CURRENCIES[c.provider].includes(selected.currency);
                    return (
                      <button key={c.id} type="button" onClick={() => { setChannelId(c.id); setMode(supported ? "online" : "report"); setSubmitError(""); }} className={cn("flex w-full items-start gap-3 rounded-xl border p-3 text-left", channelId === c.id ? "border-emerald-600 bg-emerald-50" : "border-slate-200")}>
                        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-800/10 text-emerald-800">
                          {c.provider === "mtn_momo" ? <Smartphone className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-slate-900">{c.label || PAYMENT_PROVIDER_LABELS[c.provider]}</span>
                          <span className="block text-xs text-slate-700">{c.accountName} · <b>{c.accountNumber}</b></span>
                          {c.instructions && <span className="mt-0.5 block text-[11px] text-slate-500">{c.instructions}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedChannel && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <button type="button" disabled={!onlineSupported} onClick={() => { setMode("online"); setSubmitError(""); }} className={cn("rounded-xl border p-3 text-left text-xs", mode === "online" ? "border-emerald-600 bg-emerald-50" : "border-slate-200", !onlineSupported && "cursor-not-allowed opacity-50")}>
                    <span className="block text-sm font-bold text-slate-900">Pay online now</span>
                    <span className="block text-slate-600">{onlineSupported ? `Send a ${selected.currency} payment request to your wallet.` : `Online payment is not available for ${selected.currency} with this channel.`}</span>
                  </button>
                  <button type="button" onClick={() => { setMode("report"); setSubmitError(""); }} className={cn("rounded-xl border p-3 text-left text-xs", mode === "report" ? "border-emerald-600 bg-emerald-50" : "border-slate-200")}>
                    <span className="block text-sm font-bold text-slate-900">Report a transfer</span>
                    <span className="block text-slate-600">Pay to the number shown, then send the transaction ID for finance to verify.</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 6 && selected && chosen && selectedChannel && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-bold text-slate-900">{selectedChannel.label || PAYMENT_PROVIDER_LABELS[selectedChannel.provider]} · {selectedChannel.accountName}</p>
                <p className="mt-1 text-slate-700">Account number: <b>{selectedChannel.accountNumber}</b></p>
                <p className="mt-1 text-slate-600">Paying {fmtMoney(payAmount, selected.currency)} for {selected.categoryName} · {chosen.label}</p>
              </div>
              {mode === "online" ? (
                <div className="space-y-2">
                  <Label htmlFor="fee-online-phone">Mobile money wallet number</Label>
                  <Input id="fee-online-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={selectedChannel.provider === "mtn_momo" ? "e.g. 0888061379" : "e.g. 0776679963"} inputMode="tel" />
                  <p className="text-[11px] text-slate-500">The school will send a payment request for {fmtMoney(payAmount, selected.currency)} to this wallet. Online payments stay pending until the provider verifies the money and the finance office confirms it.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fee-report-currency">Currency you paid</Label>
                    <select id="fee-report-currency" className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={reportCurrency} onChange={(e) => { const next = e.currentTarget.value as FeeCurrency; setReportCurrency(next); if (next === selected.currency) setReportAmount(String(payAmount)); }}>
                      <option value={selected.currency}>{selected.currency}</option>
                      {selected.currency === "USD" && <option value="LRD">LRD</option>}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fee-report-amount">Amount you paid</Label>
                    <Input id="fee-report-amount" type="number" min={0} step="0.01" value={reportAmount || (reportSameCurrency ? String(payAmount) : "")} onChange={(e) => setReportAmount(e.target.value)} placeholder="Enter amount paid" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fee-report-phone">Mobile money number used</Label>
                    <Input id="fee-report-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0771234567" inputMode="tel" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fee-report-date">Date paid</Label>
                    <Input id="fee-report-date" type="date" max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="fee-report-ref">Transaction ID from your mobile money message</Label>
                    <Input id="fee-report-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. MP270102.1234.A56789" />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="fee-report-note">Note for finance (optional)</Label>
                    <Textarea id="fee-report-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything finance should know about this payment." />
                  </div>
                  {!reportSameCurrency && <p className="text-[11px] text-amber-800 sm:col-span-2">The finance office converts your LRD payment to USD using the official school rate before it is credited.</p>}
                </div>
              )}
              {submitError && <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">{submitError}</p>}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
              {result?.kind === "online" && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm">
                  <p className="font-bold text-emerald-900">{onlineSubmission?.status === "confirmed" ? "Payment verified" : result.payment.state === "failed" ? "Payment failed" : "Payment request sent"}</p>
                  <p className="mt-1 text-xs text-slate-600">Reference: <span className="font-mono">{result.payment.reference}</span> · Provider status: {result.payment.providerStatus || "PENDING"} · {result.payment.message}</p>
                  {onlineSubmission?.status !== "confirmed" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge className="bg-amber-100 text-amber-800">Pending verification — not counted yet</Badge>
                      <Button size="sm" variant="outline" onClick={() => void refreshOnlineStatus()} disabled={submitting}>
                        <RefreshCw className={cn("mr-1 h-3.5 w-3.5", submitting && "animate-spin")} /> Check status
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {result?.kind === "report" && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm">
                  <p className="font-bold text-emerald-900">{currentSubmission?.status === "confirmed" ? "Payment verified" : currentSubmission?.status === "rejected" ? "Payment report rejected" : "Payment report submitted"}</p>
                  <p className="mt-1 text-xs text-slate-600">Reference: <span className="font-mono">{currentSubmission?.transactionReference || reference}</span> · {currentSubmission?.category || selected?.categoryName} · {currentSubmission?.paymentStage || payStage} · {fmtMoney(currentSubmission?.amount ?? Number(reportAmount), currentSubmission?.currency ?? reportCurrency)}</p>
                  {currentSubmission?.reviewNote && <p className="mt-1 text-xs text-slate-700">Finance note: {currentSubmission.reviewNote}</p>}
                  <div className="mt-3">
                    {currentSubmission?.status === "confirmed" ? <Badge className="bg-emerald-100 text-emerald-800">Verified and credited</Badge> : currentSubmission?.status === "rejected" ? <Badge className="bg-rose-100 text-rose-700">Rejected — does not count</Badge> : <Badge className="bg-amber-100 text-amber-800">Pending verification — not counted yet</Badge>}
                  </div>
                </div>
              )}
              {receiptId && (
                <Button variant="outline" onClick={() => void viewFinancePdf("receipt", receiptId).catch((err) => toast.error(err instanceof Error ? err.message : "Receipt could not be opened."))}>
                  <FileText className="mr-1 h-4 w-4" /> Open official receipt PDF
                </Button>
              )}
              {!receiptId && step === 7 && !currentSubmission && !onlineSubmission && (
                <p className="text-sm text-slate-600">Your payment was submitted. Finance will verify it. A receipt appears here after verification.</p>
              )}
            </div>
          )}

          <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <div className="flex gap-2">
              {step > 1 && step < 7 && (
                <Button type="button" variant="outline" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={submitting}>
                  <ArrowLeft className="mr-1 h-4 w-4" /> Back
                </Button>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              {step < 7 && (
                <Button type="button" variant="outline" onClick={() => { setOpen(false); resetFlow(); }} disabled={submitting}>Cancel</Button>
              )}
              {step === 1 && payable.length > 0 && <Button type="button" disabled className="bg-emerald-800 text-white"><span>Choose a fee above</span></Button>}
              {step === 2 && selected && (
                <Button type="button" onClick={goStage} className="bg-emerald-800 text-white hover:bg-emerald-900">Continue <ArrowRight className="ml-1 h-4 w-4" /></Button>
              )}
              {step === 3 && selected && (
                <Button type="button" onClick={() => setStep(4)} disabled={!chosen?.available} className="bg-emerald-800 text-white hover:bg-emerald-900">Review payment <ChevronRight className="ml-1 h-4 w-4" /></Button>
              )}
              {step === 4 && selected && (
                <Button type="button" onClick={goMethod} className="bg-emerald-800 text-white hover:bg-emerald-900">Choose payment method <ArrowRight className="ml-1 h-4 w-4" /></Button>
              )}
              {step === 5 && selected && (
                <Button type="button" onClick={() => setStep(6)} disabled={!selectedChannel} className="bg-emerald-800 text-white hover:bg-emerald-900">Continue to confirmation <ArrowRight className="ml-1 h-4 w-4" /></Button>
              )}
              {step === 6 && selected && (
                <Button type="button" onClick={() => void submitPayment()} disabled={submitting || !selectedChannel} className="bg-emerald-800 text-white hover:bg-emerald-900">
                  {submitting ? "Submitting…" : mode === "online" ? `Pay ${fmtMoney(payAmount, selected.currency)} online` : "Submit payment report"}
                </Button>
              )}
              {step === 7 && (
                <Button type="button" onClick={() => { setOpen(false); resetFlow(); }} className="bg-emerald-800 text-white hover:bg-emerald-900">Done</Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Banknote, CheckCircle2, ChevronDown, ChevronRight, Clock, Download, FileSpreadsheet,
  FileText, History, Pencil, Plus, RefreshCw, Search, Settings2, ShieldAlert, Users, Wallet, XCircle,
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
  addFeeAdjustment, assignFeeObligation, explainFeeError, getFeeCategories, getFinanceAudit,
  getFinanceRegister, recordOfflinePayment, saveFeeCategory,
  type FeeCategory, type FeeCurrency, type FeeObligation, type FinanceAuditEntry, type FinanceRegister,
  type FinanceRegisterRow, type OfflinePaymentInput, type PaymentStage, type RegisterPayment, type RegisterSubmission,
} from "@/aoh/lib/studentFees";
import {
  PAYMENT_PROVIDER_LABELS, paymentsApi, type PaymentChannel, type PaymentProvider,
} from "@/aoh/lib/payments";
import { viewFinancePdf } from "@/aoh/lib/financeDocuments";
import {
  exportFinancePdf, exportFinanceXlsx, OFFICIAL_MOTTO, OFFICIAL_PARENT_NAME, OFFICIAL_SCHOOL_NAME,
  type ExportBlock,
} from "@/aoh/lib/financeExports";

export type AdminFinanceSection = "register" | "setup" | "payments" | "reports" | "audit";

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

const STATUS_STYLE: Record<string, string> = {
  "Fully Paid": "bg-emerald-100 text-emerald-800",
  "Partially Paid": "bg-amber-100 text-amber-800",
  Unpaid: "bg-slate-100 text-slate-700",
  "No Fees": "bg-slate-100 text-slate-500",
};

function registerBlocks(rows: FinanceRegisterRow[]): ExportBlock[] {
  const totals = rows.reduce((acc, r) => ({
    totalFees: acc.totalFees + Number(r.totalFees || 0),
    firstPayment: acc.firstPayment + Number(r.firstPayment || 0),
    secondPayment: acc.secondPayment + Number(r.secondPayment || 0),
    totalPaid: acc.totalPaid + Number(r.totalPaid || 0),
    balance: acc.balance + Number(r.balance || 0),
  }), { totalFees: 0, firstPayment: 0, secondPayment: 0, totalPaid: 0, balance: 0 });
  return [{
    title: "Consolidated student financial register",
    columns: [
      { key: "studentNumber", header: "Student ID" },
      { key: "name", header: "Student name" },
      { key: "programmes", header: "Programmes" },
      { key: "feesType", header: "Fees type" },
      { key: "totalFees", header: "Total fees (USD)", align: "right" },
      { key: "firstPayment", header: "1st Payment (USD)", align: "right" },
      { key: "secondPayment", header: "2nd Payment (USD)", align: "right" },
      { key: "totalPaid", header: "Total paid (USD)", align: "right" },
      { key: "balance", header: "Balance (USD)", align: "right" },
      { key: "status", header: "Status" },
    ],
    rows: rows.map((r) => ({
      studentNumber: r.studentNumber || "—",
      name: r.name,
      programmes: r.programmes || "—",
      feesType: r.feesType || "No fees",
      totalFees: Number(r.totalFees || 0),
      firstPayment: Number(r.firstPayment || 0),
      secondPayment: Number(r.secondPayment || 0),
      totalPaid: Number(r.totalPaid || 0),
      balance: Number(r.balance || 0),
      status: r.status,
    })),
    totals: {
      studentNumber: `${rows.length} student(s)`,
      name: "TOTAL",
      programmes: "",
      feesType: "",
      totalFees: Number(totals.totalFees.toFixed(2)),
      firstPayment: Number(totals.firstPayment.toFixed(2)),
      secondPayment: Number(totals.secondPayment.toFixed(2)),
      totalPaid: Number(totals.totalPaid.toFixed(2)),
      balance: Number(totals.balance.toFixed(2)),
      status: "",
    },
  }];
}

function statementBlocks(student: FinanceRegisterRow, payments: RegisterPayment[]): ExportBlock[] {
  const summaryRows = [
    { item: "Total fees & contributions (USD equivalent)", value: fmtMoney(student.totalFees, "USD") },
    { item: "1st Payment total", value: fmtMoney(student.firstPayment, "USD") },
    { item: "2nd Payment total", value: fmtMoney(student.secondPayment, "USD") },
    { item: "Total paid", value: fmtMoney(student.totalPaid, "USD") },
    { item: "Outstanding balance", value: fmtMoney(student.balance, "USD") },
    { item: "Account status", value: student.status },
    { item: "Tuition", value: "FREE — tuition is not charged" },
  ];
  const obligationRows = (student.obligations ?? []).map((o) => ({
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
  const paymentRows = payments.map((p) => ({
    date: fmtDate(p.transactionDate),
    receipt: p.receiptNumber || "—",
    fee: p.categoryName,
    stage: p.paymentStage,
    amountUsd: Number(p.amount || 0),
    credit: `${fmtMoney(p.creditAmount, p.currency)}`,
    tendered: `${fmtMoney(p.tenderedAmount, p.tenderedCurrency)} (${p.method})`,
    reference: p.reference,
    verifiedBy: p.verifiedByName || "—",
  }));
  const paymentTotal = paymentRows.reduce((sum, r) => sum + Number(r.amountUsd || 0), 0);
  return [
    { title: "Account summary", columns: [{ key: "item", header: "Item" }, { key: "value", header: "Value", align: "right" }], rows: summaryRows },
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
        { key: "amountUsd", header: "Amount (USD)", align: "right" }, { key: "credit", header: "Credited" }, { key: "tendered", header: "Tendered" },
        { key: "reference", header: "Reference" }, { key: "verifiedBy", header: "Verified by" },
      ],
      rows: paymentRows,
      totals: paymentRows.length ? { date: `${paymentRows.length} payment(s)`, amountUsd: Number(paymentTotal.toFixed(2)) } : undefined,
    },
  ];
}

/* ── Dialog: assign optional fee obligation ──────────────────────────────── */

function AssignObligationDialog({
  open, onOpenChange, register, categories, channels, programs, cohorts, onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  register: FinanceRegister | null;
  categories: FeeCategory[];
  channels: PaymentChannel[];
  programs: Array<{ id: string; title: string }>;
  cohorts: Array<{ id: string; name: string; programId: string }>;
  onSaved: () => Promise<void>;
}) {
  const optional = categories.filter((c) => c.active && !c.isMandatory && c.code !== "registration_fee");
  const activeChannels = channels.filter((c) => c.active);
  const students = useMemo(() => register?.students ?? [], [register]);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<FeeCurrency>("USD");
  const [exchangeRate, setExchangeRate] = useState("");
  const [programIds, setProgramIds] = useState<string[]>([]);
  const [cohortId, setCohortId] = useState("");
  const [activity, setActivity] = useState("");
  const [deadline, setDeadline] = useState("");
  const [stage2Months, setStage2Months] = useState("");
  const [allowedChannelIds, setAllowedChannelIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStudentSearch("");
    setStudentIds([]);
    const first = optional[0];
    setCategoryId(first?.id ?? "");
    setAmount(first?.defaultAmount ? String(first.defaultAmount) : "");
    setCurrency(first?.currency ?? "USD");
    setExchangeRate("");
    setProgramIds([]);
    setCohortId("");
    setActivity("");
    setDeadline("");
    setStage2Months(first ? String(first.monthsBetweenStages) : "3");
    setAllowedChannelIds(activeChannels.map((c) => c.id));
    setNotes("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const category = optional.find((c) => c.id === categoryId) ?? null;
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => `${s.name} ${s.studentNumber} ${s.programmes}`.toLowerCase().includes(q));
  }, [students, studentSearch]);

  const toggleStudent = (id: string) => setStudentIds((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  const toggleProgram = (id: string) => setProgramIds((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  const toggleChannel = (id: string) => setAllowedChannelIds((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);

  const selectCategory = (id: string) => {
    setCategoryId(id);
    const cat = optional.find((c) => c.id === id);
    if (cat) {
      setCurrency(cat.currency);
      setStage2Months(String(cat.monthsBetweenStages));
      if (cat.defaultAmount > 0) setAmount(String(cat.defaultAmount));
    }
  };

  const submit = async () => {
    if (studentIds.length === 0) return toast.error("Choose at least one student.");
    if (!categoryId) return toast.error("Choose an optional fee category.");
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return toast.error("Enter an amount greater than zero.");
    if (currency === "LRD" && !(Number(exchangeRate) > 0)) return toast.error("Enter the LRD rate per 1 USD.");
    if (allowedChannelIds.length === 0) return toast.error("Choose at least one allowed payment channel.");
    setBusy(true);
    try {
      const res = await assignFeeObligation({
        studentIds,
        categoryId,
        amount: value,
        currency,
        exchangeRate: currency === "LRD" ? Number(exchangeRate) : null,
        programIds,
        cohortId: cohortId || null,
        activity,
        deadline: deadline || null,
        stage2Months: stage2Months === "" ? null : Number(stage2Months),
        allowedChannelIds,
        notes,
      });
      toast.success(`${res.count} ${category?.name ?? "fee"} obligation(s) assigned.`);
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100vw-1.25rem)] max-w-3xl overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle>Assign an optional fee or contribution</DialogTitle>
          <DialogDescription>Assign Dinner, Graduation, Internship/Practical or Other Admin-Approved fees to one or more active students. Registration Fee is created automatically.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Fee category</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={categoryId} onChange={(e) => selectCategory(e.currentTarget.value)}>
                {optional.length === 0 && <option value="">No active optional categories</option>}
                {optional.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Amount</span>
                <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Currency</span>
                <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={currency} onChange={(e) => setCurrency(e.currentTarget.value as FeeCurrency)}>
                  <option value="USD">USD</option>
                  <option value="LRD">LRD</option>
                </select>
              </label>
            </div>
            {currency === "LRD" && (
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">LRD rate per 1 USD</span>
                <Input type="number" min={0} step="0.01" value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} placeholder="e.g. 185" />
              </label>
            )}
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Deadline (optional)</span>
              <Input type="date" min={todayIso()} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">2nd Payment available after (months)</span>
              <Input type="number" min={0} max={36} value={stage2Months} onChange={(e) => setStage2Months(e.target.value)} />
              <span className="block text-[11px] text-slate-500">Default: {category?.monthsBetweenStages ?? 3} month(s). The 1st Payment is {category?.firstPercent ?? 50}% and the 2nd Payment is {category?.secondPercent ?? 50}%.</span>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Cohort (optional)</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={cohortId} onChange={(e) => setCohortId(e.currentTarget.value)}>
                <option value="">Any / not cohort-specific</option>
                {cohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Activity or purpose</span>
              <Input value={activity} onChange={(e) => setActivity(e.target.value)} placeholder="e.g. 2027 Graduation ceremony, internship placement" />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Programme scope (optional)</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Leave blank to apply to all active programmes of each selected student. This does not change the Registration Fee; it describes the activity scope for this fee.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {programs.map((p) => (
                <label key={p.id} className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", programIds.includes(p.id) ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700")}>
                  <input type="checkbox" checked={programIds.includes(p.id)} onChange={() => toggleProgram(p.id)} className="h-3.5 w-3.5" />
                  {p.title}
                </label>
              ))}
              {programs.length === 0 && <span className="text-xs text-slate-500">No programmes loaded.</span>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Allowed payment channels</p>
            <p className="mt-0.5 text-[11px] text-slate-500">The student can only use the channels selected here. Active channels are selected by default.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {activeChannels.map((c) => (
                <label key={c.id} className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", allowedChannelIds.includes(c.id) ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700")}>
                  <input type="checkbox" checked={allowedChannelIds.includes(c.id)} onChange={() => toggleChannel(c.id)} className="h-3.5 w-3.5" />
                  {c.label || PAYMENT_PROVIDER_LABELS[c.provider]} · {c.accountNumber}
                </label>
              ))}
              {activeChannels.length === 0 && <span className="text-xs text-rose-700">No active payment channels. Activate a channel in Payment channels first.</span>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Students ({studentIds.length} selected)</p>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => setStudentIds(filteredStudents.map((s) => s.studentId))}>Select shown</Button>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => setStudentIds([])}>Clear</Button>
              </div>
            </div>
            <div className="relative mt-2">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input className="h-8 pl-8 text-xs" value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} placeholder="Search student name, ID or programme" />
            </div>
            <div className="mt-2 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {filteredStudents.length === 0 && <p className="p-3 text-xs text-slate-500">No active students match.</p>}
              {filteredStudents.map((s) => (
                <label key={s.studentId} className="flex cursor-pointer items-start gap-2 p-2 text-xs hover:bg-slate-50">
                  <input type="checkbox" checked={studentIds.includes(s.studentId)} onChange={() => toggleStudent(s.studentId)} className="mt-0.5 h-4 w-4" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900">{s.name} <span className="font-normal text-slate-500">· ID {s.studentNumber || "—"}</span></span>
                    <span className="block truncate text-[11px] text-slate-500">{s.programmes || "No active programme"}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Internal note (optional)</span>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Shown to staff and the student on the fee." />
          </label>
        </div>
        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="bg-emerald-800 text-white hover:bg-emerald-900" disabled={busy} onClick={() => void submit()}>
            {busy ? "Assigning…" : `Assign fee to ${studentIds.length || 0} student(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Dialog: offline authorized payment ──────────────────────────────────── */

function OfflinePaymentDialog({
  open, onOpenChange, register, prefillObligationId, onRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  register: FinanceRegister | null;
  prefillObligationId?: string | null;
  onRecorded: () => Promise<void>;
}) {
  const students = register?.students ?? [];
  const [studentId, setStudentId] = useState("");
  const [obligationId, setObligationId] = useState("");
  const [stage, setStage] = useState<PaymentStage>("1st Payment");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<FeeCurrency>("USD");
  const [ledgerUsd, setLedgerUsd] = useState("");
  const [method, setMethod] = useState("Bank Transfer");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(todayIso());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const selectedStudent = students.find((s) => s.studentId === studentId) ?? null;
  const obligations = (selectedStudent?.obligations ?? []).filter((o) => o.balance > 0.005);
  const obligation = obligations.find((o) => o.id === obligationId) ?? null;

  const stageAvailability = (ob: FeeObligation): Array<{ value: PaymentStage; label: string; max: number; available: boolean; reason?: string }> => {
    const firstDone = ob.firstAmount > 0 && ob.firstPaid >= ob.firstAmount - 0.005;
    const secondOpen = todayIso() >= String(ob.secondAvailableOn).slice(0, 10);
    const firstRemaining = Math.max(Number(ob.firstAmount) - Number(ob.firstPaid), 0);
    const firstMax = ob.totalPaid > 0.005 ? firstRemaining : Number(ob.balance);
    return [
      { value: "1st Payment", label: "1st Payment", max: firstMax, available: !firstDone && ob.balance > 0.005, reason: firstDone ? "1st Payment is complete" : undefined },
      { value: "2nd Payment", label: "2nd Payment", max: Number(ob.balance), available: firstDone && secondOpen && ob.balance > 0.005, reason: !firstDone ? "1st Payment must be paid first" : !secondOpen ? `Opens ${fmtDate(ob.secondAvailableOn)}` : undefined },
    ];
  };
  const options = obligation ? stageAvailability(obligation) : [];
  const currentOption = options.find((o) => o.value === stage) ?? null;

  const applyObligation = (ob: FeeObligation | null) => {
    if (!ob) return;
    setObligationId(ob.id);
    const opts = stageAvailability(ob);
    const firstAvailable = opts.find((o) => o.available);
    if (firstAvailable) {
      setStage(firstAvailable.value);
      setAmount(String(firstAvailable.max));
    } else {
      setStage(opts[0]?.value ?? "1st Payment");
      setAmount("");
    }
    setCurrency(ob.currency);
    setLedgerUsd("");
  };

  useEffect(() => {
    if (!open) return;
    setMethod("Bank Transfer");
    setReference("");
    setPaidOn(todayIso());
    setReason("");
    setLedgerUsd("");
    if (prefillObligationId) {
      const found = students.find((s) => (s.obligations ?? []).some((o) => o.id === prefillObligationId));
      if (found) {
        setStudentId(found.studentId);
        const ob = found.obligations.find((o) => o.id === prefillObligationId) ?? null;
        applyObligation(ob);
        return;
      }
    }
    setStudentId("");
    setObligationId("");
    setAmount("");
    setCurrency("USD");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefillObligationId]);

  const changeStudent = (id: string) => {
    setStudentId(id);
    setObligationId("");
    setAmount("");
    setLedgerUsd("");
    const row = students.find((s) => s.studentId === id);
    const firstOb = (row?.obligations ?? []).find((o) => o.balance > 0.005) ?? null;
    if (firstOb) applyObligation(firstOb);
  };

  const submit = async () => {
    if (!obligation) return toast.error("Choose a student and a fee obligation.");
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return toast.error("Enter an amount greater than zero.");
    if (!currentOption?.available) return toast.error(currentOption?.reason || "This payment stage is not available.");
    if (currency === obligation.currency) {
      if (value > Number(currentOption.max) + 0.005) return toast.error(`The amount cannot be more than ${fmtMoney(currentOption.max, obligation.currency)} for this stage.`);
    } else if (!(Number(ledgerUsd) > 0)) {
      return toast.error("Enter the USD amount credited for this LRD payment.");
    }
    if (reference.trim().length < 3) return toast.error("Enter the payment reference or receipt number.");
    if (reason.trim().length < 3) return toast.error("Enter the reason for recording this authorized offline payment.");
    setBusy(true);
    try {
      const payload: OfflinePaymentInput = {
        obligationId: obligation.id,
        amount: value,
        currency,
        method: method.trim(),
        reference: reference.trim(),
        paidOn,
        stage,
        reason: reason.trim(),
        ledgerAmountUsd: currency === obligation.currency ? null : Number(ledgerUsd),
      };
      const res = await recordOfflinePayment(payload);
      toast.success(`Payment recorded. Official receipt ${res.receiptNumber}.`);
      onOpenChange(false);
      await onRecorded();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100vw-1.25rem)] max-w-xl overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle>Record an authorized offline payment</DialogTitle>
          <DialogDescription>Record cash, bank or mobile money paid at the office. The system creates the immutable payment, official receipt, audit entry and receipt email automatically.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-slate-600">Student</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={studentId} onChange={(e) => changeStudent(e.currentTarget.value)} disabled={!!prefillObligationId}>
                <option value="">Choose a student</option>
                {students.map((s) => <option key={s.studentId} value={s.studentId}>{s.name} · ID {s.studentNumber || "—"}</option>)}
              </select>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-slate-600">Fee obligation</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={obligationId} onChange={(e) => applyObligation(obligations.find((o) => o.id === e.currentTarget.value) ?? null)} disabled={!!prefillObligationId || !studentId}>
                <option value="">Choose a fee with a balance</option>
                {obligations.map((o) => <option key={o.id} value={o.id}>{o.categoryName} · {o.obligationNumber} · Balance {fmtMoney(o.balance, o.currency)}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Payment stage</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={stage} onChange={(e) => { const next = e.currentTarget.value as PaymentStage; setStage(next); const opt = options.find((o) => o.value === next); if (opt?.available) { setAmount(String(opt.max)); setLedgerUsd(""); } }} disabled={!obligation}>
                {options.map((o) => <option key={o.value} value={o.value} disabled={!o.available}>{o.label}{o.available ? "" : ` — ${o.reason}`}</option>)}
                {!obligation && <option value="1st Payment">Choose a fee first</option>}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Amount tendered</span>
              <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" disabled={!obligation} />
              {currentOption && <span className="block text-[11px] text-slate-500">Maximum for this stage: {fmtMoney(currentOption.max, obligation?.currency ?? "USD")}. Pay the full balance in the 1st stage to allow full payment at once.</span>}
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Tendered currency</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={currency} onChange={(e) => { setCurrency(e.currentTarget.value as FeeCurrency); setLedgerUsd(""); }} disabled={!obligation}>
                <option value={obligation?.currency ?? "USD"}>{obligation?.currency ?? "USD"}</option>
                {obligation?.currency === "USD" && <option value="LRD">LRD</option>}
              </select>
            </label>
            {obligation && currency !== obligation.currency && (
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">USD amount credited</span>
                <Input type="number" min={0} step="0.01" value={ledgerUsd} onChange={(e) => setLedgerUsd(e.target.value)} placeholder="USD credited to the fee" />
                <span className="block text-[11px] text-amber-800">Required for an LRD payment against a USD fee. It cannot be more than the balance.</span>
              </label>
            )}
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Payment method</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={method} onChange={(e) => setMethod(e.currentTarget.value)}>
                {["Bank Transfer", "Cash", "MTN MoMo", "Orange Money", "Cheque", "Other"].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Receipt / transaction reference</span>
              <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Bank slip or mobile money transaction ID" />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Date paid</span>
              <Input type="date" max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-slate-600">Authorization reason (required)</span>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Cash received at Boystown Junction office from student" />
            </label>
          </div>
          <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">Verified transactions cannot be edited or deleted. Use an adjustment with a reason if the amount must change. If the finance officer who confirms is not Super Admin, the database still checks their payment-confirmation permission.</p>
        </div>
        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="bg-emerald-800 text-white hover:bg-emerald-900" disabled={busy || !obligation} onClick={() => void submit()}>
            {busy ? "Recording…" : "Record payment & issue receipt"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Dialog: adjustment ──────────────────────────────────────────────────── */

function AdjustmentDialog({
  open, onOpenChange, obligation, studentName, onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  obligation: FeeObligation | null;
  studentName: string;
  onSaved: () => Promise<void>;
}) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setDelta(""); setReason(""); } }, [open]);
  const submit = async () => {
    if (!obligation) return;
    const value = Number(delta);
    if (!Number.isFinite(value) || value === 0) return toast.error("Enter a positive or negative adjustment that is not zero.");
    if (reason.trim().length < 3) return toast.error("Enter a reason of at least 3 characters.");
    setBusy(true);
    try {
      await addFeeAdjustment(obligation.id, value, reason.trim());
      toast.success("Adjustment recorded in the audit history.");
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add a fee adjustment</DialogTitle>
          <DialogDescription>{studentName} · {obligation?.categoryName ?? ""} · {obligation?.obligationNumber ?? ""}. Use a negative number to reduce the total, or a positive number to add to it. A reason is required.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
            Current expected total: <b className="text-slate-900">{fmtMoney(obligation?.totalExpected ?? 0, obligation?.currency ?? "USD")}</b> · Paid: <b className="text-slate-900">{fmtMoney(obligation?.totalPaid ?? 0, obligation?.currency ?? "USD")}</b> · Balance: <b className="text-slate-900">{fmtMoney(obligation?.balance ?? 0, obligation?.currency ?? "USD")}</b>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Adjustment amount ({obligation?.currency ?? "USD"})</span>
            <Input type="number" step="0.01" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="e.g. -10 or 25" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Reason (required)</span>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Approved hardship reduction by administration" />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="bg-emerald-800 text-white hover:bg-emerald-900" disabled={busy} onClick={() => void submit()}>{busy ? "Saving…" : "Save adjustment"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Setup components ────────────────────────────────────────────────────── */

function CategoryEditor({ category, onSaved }: { category: FeeCategory; onSaved: () => Promise<void> }) {
  const isRegistration = category.code === "registration_fee";
  const [description, setDescription] = useState(category.description);
  const [defaultAmount, setDefaultAmount] = useState(String(category.defaultAmount));
  const [currency, setCurrency] = useState<FeeCurrency>(category.currency);
  const [active, setActive] = useState(category.active);
  const [firstPercent, setFirstPercent] = useState(String(category.firstPercent));
  const [secondPercent, setSecondPercent] = useState(String(category.secondPercent));
  const [months, setMonths] = useState(String(category.monthsBetweenStages));
  const [allowFull, setAllowFull] = useState(category.allowFullPayment);
  const [deadlineDays, setDeadlineDays] = useState(String(category.defaultDeadlineDays));
  const [sortOrder, setSortOrder] = useState(String(category.sortOrder));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDescription(category.description);
    setDefaultAmount(String(category.defaultAmount));
    setCurrency(category.currency);
    setActive(category.active);
    setFirstPercent(String(category.firstPercent));
    setSecondPercent(String(category.secondPercent));
    setMonths(String(category.monthsBetweenStages));
    setAllowFull(category.allowFullPayment);
    setDeadlineDays(String(category.defaultDeadlineDays));
    setSortOrder(String(category.sortOrder));
  }, [category]);

  const save = async () => {
    const first = Number(firstPercent);
    const second = Number(secondPercent);
    if (!Number.isFinite(first) || !Number.isFinite(second) || first <= 0 || second < 0 || Math.abs(first + second - 100) > 0.001) {
      return toast.error("The 1st and 2nd Payment percentages must add up to 100.");
    }
    const amount = isRegistration ? 0 : Number(defaultAmount);
    if (!isRegistration && (!Number.isFinite(amount) || amount < 0)) return toast.error("Enter a valid default amount (0 or more).");
    setBusy(true);
    try {
      await saveFeeCategory({
        categoryId: category.id,
        defaultAmount: isRegistration ? 0 : amount,
        currency: isRegistration ? "USD" : currency,
        active,
        isMandatory: isRegistration ? true : category.isMandatory,
        firstPercent: first,
        secondPercent: second,
        monthsBetweenStages: Number(months),
        allowFullPayment: allowFull,
        defaultDeadlineDays: Number(deadlineDays),
        description,
        sortOrder: Number(sortOrder),
      });
      toast.success(`${category.name} settings saved.`);
      await onSaved();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">{category.name}</h3>
          <p className="text-[11px] text-slate-500">{isRegistration ? "Mandatory · one obligation per student across all active programmes · USD only · amount comes from programme registration fees" : "Optional · assign to students with amount, scope, deadline and allowed channels"}</p>
        </div>
        <Badge className={active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}>{active ? "Active" : "Inactive"}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">Default amount</span>
          <Input className="h-8 text-xs" type="number" min={0} step="0.01" value={isRegistration ? "0" : defaultAmount} disabled={isRegistration} onChange={(e) => setDefaultAmount(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">Currency</span>
          <select className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100" value={isRegistration ? "USD" : currency} disabled={isRegistration} onChange={(e) => setCurrency(e.currentTarget.value as FeeCurrency)}>
            <option value="USD">USD</option>
            <option value="LRD">LRD</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">1st Payment %</span>
          <Input className="h-8 text-xs" type="number" min={1} max={100} step="0.01" value={firstPercent} onChange={(e) => { setFirstPercent(e.target.value); const n = Number(e.target.value); if (Number.isFinite(n)) setSecondPercent(String(Math.max(0, 100 - n))); }} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">2nd Payment %</span>
          <Input className="h-8 text-xs" type="number" min={0} max={99} step="0.01" value={secondPercent} onChange={(e) => { setSecondPercent(e.target.value); const n = Number(e.target.value); if (Number.isFinite(n)) setFirstPercent(String(Math.max(0, 100 - n))); }} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">2nd stage after (months)</span>
          <Input className="h-8 text-xs" type="number" min={0} max={36} value={months} onChange={(e) => setMonths(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">Default deadline (days)</span>
          <Input className="h-8 text-xs" type="number" min={1} max={365} value={deadlineDays} onChange={(e) => setDeadlineDays(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-slate-600">Sort order</span>
          <Input className="h-8 text-xs" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </label>
        <div className="flex flex-col justify-end gap-1 text-[11px] text-slate-700">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={allowFull} onChange={(e) => setAllowFull(e.target.checked)} className="h-3.5 w-3.5" /> Allow full payment at once</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-3.5 w-3.5" /> Active</label>
        </div>
        <label className="space-y-1 sm:col-span-4">
          <span className="text-[11px] font-semibold text-slate-600">Description shown to staff</span>
          <Input className="h-8 text-xs" value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
      </div>
      <div className="mt-3 flex justify-end">
        <Button size="sm" className="bg-emerald-800 text-white hover:bg-emerald-900" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save settings"}</Button>
      </div>
    </article>
  );
}

function ChannelEditor({ channel, onSaved }: { channel: PaymentChannel; onSaved: () => Promise<void> }) {
  const [label, setLabel] = useState(channel.label);
  const [accountName, setAccountName] = useState(channel.accountName);
  const [accountNumber, setAccountNumber] = useState(channel.accountNumber);
  const [instructions, setInstructions] = useState(channel.instructions);
  const [active, setActive] = useState(channel.active);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setLabel(channel.label); setAccountName(channel.accountName); setAccountNumber(channel.accountNumber);
    setInstructions(channel.instructions); setActive(channel.active);
  }, [channel]);
  const save = async () => {
    if (!label.trim() || !accountName.trim() || !accountNumber.trim()) return toast.error("Enter the channel label, account name and account number.");
    setBusy(true);
    try {
      await paymentsApi.updateChannel(channel.id, { label, accountName, accountNumber, instructions, active });
      toast.success(`${label.trim()} channel saved.`);
      await onSaved();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-900">{PAYMENT_PROVIDER_LABELS[channel.provider]} <span className="font-normal text-slate-500">· {channel.provider}</span></p>
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4" /> Active / selectable</label>
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="space-y-1"><span className="text-[11px] font-semibold text-slate-600">Display label</span><Input className="h-8 text-xs" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label className="space-y-1"><span className="text-[11px] font-semibold text-slate-600">Account name</span><Input className="h-8 text-xs" value={accountName} onChange={(e) => setAccountName(e.target.value)} /></label>
        <label className="space-y-1"><span className="text-[11px] font-semibold text-slate-600">Account / wallet number</span><Input className="h-8 text-xs" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} /></label>
        <label className="space-y-1 sm:col-span-3"><span className="text-[11px] font-semibold text-slate-600">Payment instructions shown to students</span><Input className="h-8 text-xs" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Send money to this number, then report the transaction ID." /></label>
      </div>
      <div className="mt-2 flex justify-end"><Button size="sm" variant="outline" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save channel"}</Button></div>
    </article>
  );
}

/* ── Pending payment review card ─────────────────────────────────────────── */

function PendingSubmissionCard({ sub, obligation, onDone }: { sub: RegisterSubmission; obligation: FeeObligation | null; onDone: () => Promise<void> }) {
  const [note, setNote] = useState("");
  const [ledgerUsd, setLedgerUsd] = useState("");
  const [busy, setBusy] = useState(false);
  const needsLedger = sub.currency === "LRD";
  const providerBlocked = sub.initiatedOnline && !sub.providerVerified;
  const failedProvider = ["FAILED", "EXPIRED", "CANCELED", "CANCELLED"].includes(String(sub.providerStatus || "").toUpperCase());
  const review = async (decision: "confirm" | "reject") => {
    if (decision === "reject" && !note.trim()) return toast.error("Add a note that explains the rejection.");
    if (decision === "confirm" && needsLedger && !(Number(ledgerUsd) > 0)) return toast.error("Enter the USD amount credited for this LRD payment.");
    setBusy(true);
    try {
      const res = await paymentsApi.review(sub.id, decision, note.trim(), decision === "confirm" && needsLedger ? Number(ledgerUsd) : undefined);
      toast.success(decision === "confirm" ? `Payment verified. Receipt ${res.receipt_number ?? ""} issued.` : "Payment report rejected.");
      await onDone();
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">{sub.studentName} <span className="font-normal text-slate-500">· ID {sub.studentNumber || "—"}</span></p>
          <p className="text-xs text-slate-600">{sub.categoryName} · {sub.paymentStage || "—"} · {sub.obligationNumber || "—"}</p>
          <p className="mt-1 break-all text-[11px] text-slate-500">
            {PAYMENT_PROVIDER_LABELS[sub.provider as PaymentProvider] ?? sub.provider} · Ref {sub.transactionReference} · Paid {fmtDate(sub.paidOn)} · {sub.initiatedOnline ? "Online collection" : "Student-reported transfer"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-base font-extrabold text-slate-900">{fmtMoney(sub.amount, sub.currency)}</p>
          <p className="text-[11px] text-slate-500">{obligation ? `Fee currency ${obligation.currency} · balance ${fmtMoney(obligation.balance, obligation.currency)}` : ""}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge className={sub.providerVerified ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}>{sub.providerVerified ? "Provider verified" : sub.initiatedOnline ? "Provider not verified" : "Offline / reported"}</Badge>
        {sub.providerStatus && <Badge className={failedProvider ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}>Provider: {sub.providerStatus}</Badge>}
        {providerBlocked && <span className="text-[11px] font-semibold text-rose-700">Online payment not verified by provider. Confirm from the provider statement first. You can reject it now.</span>}
        {failedProvider && <span className="text-[11px] font-semibold text-rose-700">Provider marked this payment {sub.providerStatus}. Reject it; it cannot be confirmed.</span>}
      </div>
      {sub.providerError && <p className="mt-1 break-words rounded bg-rose-50 p-1.5 text-[11px] text-rose-700">{sub.providerError}</p>}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {needsLedger && (
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-600">USD amount credited (required)</span>
            <Input className="h-8 text-xs" type="number" min={0} step="0.01" value={ledgerUsd} onChange={(e) => setLedgerUsd(e.target.value)} placeholder="USD credited to fee" disabled={failedProvider} />
            <span className="block text-[10px] text-slate-500">{obligation?.currency === "LRD" ? `Credit to the fee remains LRD ${Number(sub.amount).toFixed(2)}.` : "Credit to this USD fee equals the USD amount you enter."}</span>
          </label>
        )}
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[11px] font-semibold text-slate-600">Review note (required for rejection)</span>
          <Input className="h-8 text-xs" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Verification note or rejection reason" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" className="text-rose-700" disabled={busy} onClick={() => void review("reject")}><XCircle className="mr-1 h-3.5 w-3.5" /> Reject</Button>
        <Button size="sm" className="bg-emerald-800 text-white hover:bg-emerald-900" disabled={busy || providerBlocked || failedProvider || !sub.obligationId} onClick={() => void review("confirm")}><CheckCircle2 className="mr-1 h-3.5 w-3.5" /> {busy ? "Working…" : "Confirm & issue receipt"}</Button>
      </div>
    </article>
  );
}

/* ── Reports preview ─────────────────────────────────────────────────────── */

function BlockPreview({ block }: { block: ExportBlock }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-xs">
          {block.title && <caption className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-left text-xs font-bold text-emerald-900">{block.title}</caption>}
          <thead className="bg-emerald-800 text-white">
            <tr>
              {block.columns.map((c) => <th key={c.key} className="whitespace-nowrap px-2.5 py-2 text-left font-semibold">{c.header}</th>)}
            </tr>
          </thead>
          <tbody>
            {block.rows.length === 0 && <tr><td colSpan={Math.max(block.columns.length, 1)} className="p-4 text-center text-slate-500">No records for this report.</td></tr>}
            {block.rows.slice(0, 100).map((row, idx) => (
              <tr key={idx} className="border-t border-slate-100">
                {block.columns.map((c, cidx) => {
                  const value = Array.isArray(row) ? row[cidx] : row[c.key];
                  return <td key={c.key} className={cn("px-2.5 py-1.5 align-top text-slate-700", typeof value === "number" && "text-right tabular-nums")}>{typeof value === "number" ? value.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }) : String(value ?? "—")}</td>;
                })}
              </tr>
            ))}
            {block.totals && (
              <tr className="border-t-2 border-emerald-200 bg-emerald-50 font-bold text-emerald-900">
                {block.columns.map((c) => {
                  const value = block.totals?.[c.key];
                  return <td key={c.key} className={cn("px-2.5 py-1.5", typeof value === "number" && "text-right tabular-nums")}>{typeof value === "number" ? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(value ?? "")}</td>;
                })}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {block.rows.length > 100 && <p className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">Preview shows the first 100 rows. Export includes all {block.rows.length} rows.</p>}
      {block.note && <p className="border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500">{block.note}</p>}
    </div>
  );
}

/* ── Main admin finance hub ──────────────────────────────────────────────── */

export default function AdminFinance({ section }: { section: AdminFinanceSection }) {
  const { state, reloadKey } = useApp();
  const [register, setRegister] = useState<FinanceRegister | null>(null);
  const [categories, setCategories] = useState<FeeCategory[]>([]);
  const [audit, setAudit] = useState<FinanceAuditEntry[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const loadAll = useCallback(async (soft = false) => {
    if (soft) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const [reg, cats, aud, chans] = await Promise.all([
        getFinanceRegister(),
        getFeeCategories().catch(() => [] as FeeCategory[]),
        getFinanceAudit(200).catch(() => [] as FinanceAuditEntry[]),
        paymentsApi.allChannels().catch(() => [] as PaymentChannel[]),
      ]);
      setRegister(reg);
      setCategories(cats.length ? cats : reg.categories);
      setAudit(aud);
      setChannels(chans);
    } catch (err) {
      setError(explainFeeError(err as { message?: string }));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll, reloadKey]);

  /* Register state */
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [programmeFilter, setProgrammeFilter] = useState("");
  const [sortBy, setSortBy] = useState("name");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);
  const pageSize = 25;

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignChannelOpen, setAssignChannelOpen] = useState(false);
  const [newChannel, setNewChannel] = useState({ provider: "mtn_momo" as PaymentProvider, label: "", accountName: "", accountNumber: "", instructions: "" });
  const [channelBusy, setChannelBusy] = useState(false);

  /* Payments state */
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [offlinePrefill, setOfflinePrefill] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<{ obligation: FeeObligation; studentName: string } | null>(null);

  /* Reports state */
  const [reportKey, setReportKey] = useState("consolidated");
  const [reportStudentId, setReportStudentId] = useState("");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  const students = useMemo(() => register?.students ?? [], [register]);
  const payments = useMemo(() => register?.payments ?? [], [register]);
  const summary = register?.summary;
  const studentById = useMemo(() => new Map(students.map((s) => [s.studentId, s])), [students]);
  const obligationById = useMemo(() => {
    const map = new Map<string, FeeObligation>();
    for (const s of students) for (const o of s.obligations ?? []) map.set(o.id, o);
    return map;
  }, [students]);

  const programmeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      for (const p of String(s.programmes || "").split(",").map((x) => x.trim()).filter(Boolean)) set.add(p);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [students]);

  useEffect(() => { setPage(1); }, [search, statusFilter, programmeFilter, sortBy]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (programmeFilter && !String(s.programmes || "").toLowerCase().includes(programmeFilter.toLowerCase())) return false;
      if (q) {
        const hay = `${s.name} ${s.studentNumber} ${s.programmes} ${s.feesType} ${s.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.slice().sort((a, b) => {
      if (sortBy === "balance") return Number(b.balance) - Number(a.balance);
      if (sortBy === "paid") return Number(b.totalPaid) - Number(a.totalPaid);
      if (sortBy === "fees") return Number(b.totalFees) - Number(a.totalFees);
      if (sortBy === "number") return String(a.studentNumber).localeCompare(String(b.studentNumber), undefined, { numeric: true });
      return a.name.localeCompare(b.name);
    });
  }, [students, search, statusFilter, programmeFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const pageRows = filteredStudents.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => { setReportStudentId((cur) => cur || students[0]?.studentId || ""); }, [students]);

  /* Export helpers */
  const runExport = async (key: string, action: () => Promise<void>) => {
    setBusyExport(key);
    try {
      await action();
      toast.success("Export downloaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The export could not be generated.");
    } finally {
      setBusyExport(null);
    }
  };

  const exportRegister = (format: "pdf" | "xlsx") => {
    const blocks = registerBlocks(filteredStudents);
    const input = {
      title: "CONSOLIDATED STUDENT FINANCIAL REGISTER",
      subtitle: "One row per student across all active programmes. Tuition is FREE; amounts cover approved fees and contributions only.",
      meta: [`Students shown: ${filteredStudents.length} of ${students.length}`, `Total fees (USD): ${fmtMoney(summary?.totalExpected ?? 0, "USD")}`, `Collected (USD): ${fmtMoney(summary?.totalCollected ?? 0, "USD")}`, `Outstanding (USD): ${fmtMoney(summary?.totalOutstanding ?? 0, "USD")}`],
      blocks,
      filename: `AOH-Financial-Register-${todayIso()}`,
      sheetName: "Financial Register",
      orientation: "landscape" as const,
    };
    return format === "pdf" ? exportFinancePdf(input) : exportFinanceXlsx(input);
  };

  const exportStatementFor = (student: FinanceRegisterRow, format: "pdf" | "xlsx") => {
    const studentPayments = payments.filter((p) => p.studentId === student.studentId);
    const input = {
      title: "INDIVIDUAL STUDENT FEES & CONTRIBUTIONS STATEMENT",
      subtitle: `${student.name} · Student ID ${student.studentNumber || "—"} · ${student.email || "No email"}`,
      meta: [`Programmes: ${student.programmes || "—"}`, `Statement date: ${fmtDate(todayIso())}`],
      blocks: statementBlocks(student, studentPayments),
      filename: `AOH-Statement-${student.studentNumber || student.name}-${todayIso()}`,
      sheetName: "Student Statement",
      orientation: "landscape" as const,
    };
    return format === "pdf" ? exportFinancePdf(input) : exportFinanceXlsx(input);
  };

  /* Reports computation */
  const reports = useMemo(() => {
    const inRange = (date: string) => {
      const d = String(date || "").slice(0, 10);
      if (reportFrom && d < reportFrom) return false;
      if (reportTo && d > reportTo) return false;
      return true;
    };
    const rangedPayments = payments.filter((p) => inRange(p.transactionDate));
    const paymentRows = (list: RegisterPayment[]) => list.map((p) => ({
      date: fmtDate(p.transactionDate),
      studentNumber: p.studentNumber || "—",
      studentName: p.studentName,
      fee: p.categoryName,
      obligation: p.obligationNumber,
      stage: p.paymentStage,
      amountUsd: Number(p.amount || 0),
      credit: fmtMoney(p.creditAmount, p.currency),
      tendered: `${fmtMoney(p.tenderedAmount, p.tenderedCurrency)} (${p.method})`,
      method: p.method,
      reference: p.reference,
      verifiedBy: p.verifiedByName || "—",
      receipt: p.receiptNumber || "—",
    }));
    const paymentColumns = [
      { key: "date", header: "Date" }, { key: "studentNumber", header: "Student ID" }, { key: "studentName", header: "Student name" },
      { key: "fee", header: "Fee" }, { key: "obligation", header: "Obligation no." }, { key: "stage", header: "Stage" },
      { key: "amountUsd", header: "Amount (USD)", align: "right" as const }, { key: "tendered", header: "Tendered" }, { key: "reference", header: "Reference" },
      { key: "verifiedBy", header: "Verified by" }, { key: "receipt", header: "Receipt" },
    ];
    const stageBlock = (stage: PaymentStage) => {
      const list = rangedPayments.filter((p) => p.paymentStage === stage);
      const rows = paymentRows(list);
      const total = rows.reduce((sum, r) => sum + r.amountUsd, 0);
      return [{
        title: `${stage} collections`,
        columns: paymentColumns,
        rows,
        totals: rows.length ? { date: `${rows.length} payment(s)`, amountUsd: Number(total.toFixed(2)) } : undefined,
      }] as ExportBlock[];
    };
    const statusBlock = (label: string, filter: (s: FinanceRegisterRow) => boolean) => {
      const list = students.filter(filter);
      const blocks = registerBlocks(list);
      blocks[0] = { ...blocks[0], title: label };
      return blocks;
    };
    const categoryBlocks = () => {
      const cols = [{ key: "fee", header: "Approved fee category" }, { key: "count", header: "Payments", align: "right" as const }, { key: "amount", header: "Total collected (USD)", align: "right" as const }];
      const rows = (categories.length ? categories : (register?.categories ?? [])).map((cat) => {
        const list = rangedPayments.filter((p) => p.categoryName === cat.name);
        return { fee: cat.name, count: list.length, amount: Number(list.reduce((sum, p) => sum + Number(p.amount || 0), 0).toFixed(2)) };
      });
      const total = rows.reduce((acc, r) => ({ count: acc.count + r.count, amount: acc.amount + r.amount }), { count: 0, amount: 0 });
      return [{ title: "Collection by approved fee category", columns: cols, rows, totals: { fee: "TOTAL", count: total.count, amount: Number(total.amount.toFixed(2)) } }] as ExportBlock[];
    };
    const byDay = () => {
      const map = new Map<string, { count: number; amount: number }>();
      for (const p of rangedPayments) {
        const d = String(p.transactionDate).slice(0, 10);
        const cur = map.get(d) ?? { count: 0, amount: 0 };
        cur.count += 1; cur.amount += Number(p.amount || 0);
        map.set(d, cur);
      }
      const rows = [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, v]) => ({ date: fmtDate(date), count: v.count, amount: Number(v.amount.toFixed(2)) }));
      const total = rows.reduce((acc, r) => ({ count: acc.count + r.count, amount: acc.amount + r.amount }), { count: 0, amount: 0 });
      return [{ title: "Daily verified collections", columns: [{ key: "date", header: "Date" }, { key: "count", header: "Payments", align: "right" as const }, { key: "amount", header: "Total collected (USD)", align: "right" as const }], rows, totals: { date: "TOTAL", count: total.count, amount: Number(total.amount.toFixed(2)) } }] as ExportBlock[];
    };
    const byMonth = () => {
      const map = new Map<string, { count: number; amount: number }>();
      for (const p of rangedPayments) {
        const m = String(p.transactionDate).slice(0, 7);
        const cur = map.get(m) ?? { count: 0, amount: 0 };
        cur.count += 1; cur.amount += Number(p.amount || 0);
        map.set(m, cur);
      }
      const rows = [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, v]) => ({ month, count: v.count, amount: Number(v.amount.toFixed(2)) }));
      const total = rows.reduce((acc, r) => ({ count: acc.count + r.count, amount: acc.amount + r.amount }), { count: 0, amount: 0 });
      return [{ title: "Monthly verified collections", columns: [{ key: "month", header: "Month (YYYY-MM)" }, { key: "count", header: "Payments", align: "right" as const }, { key: "amount", header: "Total collected (USD)", align: "right" as const }], rows, totals: { month: "TOTAL", count: total.count, amount: Number(total.amount.toFixed(2)) } }] as ExportBlock[];
    };
    const selectedStudent = studentById.get(reportStudentId) ?? students[0] ?? null;
    let blocks: ExportBlock[] = [];
    let title = "Finance report";
    let subtitle = "";
    let filename = `AOH-Report-${todayIso()}`;
    if (reportKey === "consolidated") { blocks = registerBlocks(filteredStudents.length ? filteredStudents : students); title = "CONSOLIDATED STUDENT FINANCIAL REGISTER"; subtitle = "All active students, one consolidated row each. Tuition is FREE."; filename = "AOH-Consolidated-Register"; }
    else if (reportKey === "statement" && selectedStudent) { blocks = statementBlocks(selectedStudent, payments.filter((p) => p.studentId === selectedStudent.studentId)); title = "INDIVIDUAL STUDENT STATEMENT"; subtitle = `${selectedStudent.name} · Student ID ${selectedStudent.studentNumber || "—"}`; filename = `AOH-Statement-${selectedStudent.studentNumber || selectedStudent.name}`; }
    else if (reportKey === "category") { blocks = categoryBlocks(); title = "COLLECTION BY APPROVED FEE CATEGORY"; subtitle = "Registration, Dinner, Graduation, Internship/Practical and Other Admin-Approved Fees only."; filename = "AOH-Category-Collections"; }
    else if (reportKey === "first") { blocks = stageBlock("1st Payment"); title = "1ST PAYMENT COLLECTIONS"; subtitle = "Verified 1st Payment transactions only. The 2nd Payment never overwrites the 1st Payment."; filename = "AOH-1st-Payment-Report"; }
    else if (reportKey === "second") { blocks = stageBlock("2nd Payment"); title = "2ND PAYMENT COLLECTIONS"; subtitle = "Verified 2nd Payment transactions only."; filename = "AOH-2nd-Payment-Report"; }
    else if (reportKey === "outstanding") { blocks = statusBlock("Outstanding balances", (s) => Number(s.balance) > 0.005); title = "OUTSTANDING BALANCES"; subtitle = "Students with a balance greater than zero. Balance = Expected − Total Paid."; filename = "AOH-Outstanding-Report"; }
    else if (reportKey === "fully") { blocks = statusBlock("Fully paid students", (s) => s.status === "Fully Paid"); title = "FULLY PAID STUDENTS"; subtitle = "Students with no outstanding balance."; filename = "AOH-Fully-Paid"; }
    else if (reportKey === "partially") { blocks = statusBlock("Partially paid students", (s) => s.status === "Partially Paid"); title = "PARTIALLY PAID STUDENTS"; subtitle = "Students who paid part of their fees."; filename = "AOH-Partially-Paid"; }
    else if (reportKey === "unpaid") { blocks = statusBlock("Unpaid students", (s) => s.status === "Unpaid"); title = "UNPAID STUDENTS"; subtitle = "Students with fees and no verified payment yet."; filename = "AOH-Unpaid"; }
    else if (reportKey === "daily") { blocks = byDay(); title = "DAILY COLLECTION REPORT"; subtitle = "Verified payments grouped by payment date."; filename = "AOH-Daily-Collections"; }
    else if (reportKey === "monthly") { blocks = byMonth(); title = "MONTHLY COLLECTION REPORT"; subtitle = "Verified payments grouped by month."; filename = "AOH-Monthly-Collections"; }
    const meta = [
      ...(reportFrom || reportTo ? [`Period: ${reportFrom || "start"} to ${reportTo || "today"}`] : []),
      `Generated: ${fmtDate(todayIso())}`,
    ];
    return { blocks, title, subtitle, filename, meta, selectedStudent };
  }, [reportKey, reportStudentId, reportFrom, reportTo, payments, students, categories, register, filteredStudents, studentById]);

  const exportReport = (format: "pdf" | "xlsx") => {
    const input = { title: reports.title, subtitle: reports.subtitle, meta: reports.meta, blocks: reports.blocks, filename: `${reports.filename}-${todayIso()}`, sheetName: reports.title.slice(0, 28), orientation: "landscape" as const };
    return format === "pdf" ? exportFinancePdf(input) : exportFinanceXlsx(input);
  };

  const addChannel = async () => {
    if (!newChannel.label.trim() || !newChannel.accountName.trim() || !newChannel.accountNumber.trim()) return toast.error("Enter the label, account name and account number.");
    setChannelBusy(true);
    try {
      await paymentsApi.createChannel({ ...newChannel, sort: channels.length + 1, active: true });
      toast.success("Payment channel added.");
      setAssignChannelOpen(false);
      await loadAll(true);
    } catch (err) {
      toast.error(explainFeeError(err as { message?: string }));
    } finally {
      setChannelBusy(false);
    }
  };

  if (loading && !register) {
    return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Clock className="h-4 w-4 animate-spin" /> Loading the finance system…</div>;
  }

  const reload = () => loadAll(true);

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <SectionHeader
          title={section === "register" ? "FINANCIAL REGISTER" : section === "setup" ? "FEES & CONTRIBUTIONS SETUP" : section === "payments" ? "PAYMENTS REVIEW" : section === "reports" ? "FINANCE REPORTS & EXPORTS" : "FINANCE AUDIT HISTORY"}
          subtitle={section === "register" ? "One consolidated financial profile for every student across all active programmes. Tuition is FREE." : section === "setup" ? "Configure approved fee categories, assign optional fees, and choose payment channels." : section === "payments" ? "Verify reported payments, reject invalid reports, and record authorized offline payments." : section === "reports" ? "Generate official reports in Excel and PDF for every approved fee, stage, status and period." : "Every finance change is recorded with the staff member, date, student and reason."}
        />
      </div>
      <Button variant="outline" size="sm" onClick={() => void reload()} disabled={refreshing}>
        <RefreshCw className={cn("mr-1 h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh
      </Button>
    </div>
  );

  return (
    <div className="min-w-0 space-y-4" id={`finance-${section}`}>
      {header}
      {error && <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</div>}

      {section === "register" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard icon={Banknote} label="Total expected (USD)" value={fmtMoney(summary?.totalExpected ?? 0)} />
            <StatCard icon={Wallet} label="Total collected (USD)" value={fmtMoney(summary?.totalCollected ?? 0)} tone="emerald" hint="Verified 1st + 2nd payments" />
            <StatCard icon={AlertTriangle} label="Outstanding (USD)" value={fmtMoney(summary?.totalOutstanding ?? 0)} tone="amber" />
            <StatCard icon={CheckCircle2} label="Fully / partially paid" value={`${summary?.fullyPaid ?? 0} / ${summary?.partiallyPaid ?? 0}`} tone="emerald" hint={`${summary?.unpaid ?? 0} unpaid`} />
            <StatCard icon={Users} label="Students" value={students.length} tone="slate" hint={`${summary?.transactionsCount ?? 0} verified payment(s)`} />
          </div>

          <div className={cn(panelClass, "p-3")}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <label className="relative lg:col-span-2">
                <span className="sr-only">Search students</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input className="h-9 pl-8 text-sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, Student ID, programme or fee type" />
              </label>
              <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
                <option value="">All statuses</option>
                {["Fully Paid", "Partially Paid", "Unpaid", "No Fees"].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={programmeFilter} onChange={(e) => setProgrammeFilter(e.target.value)} aria-label="Filter by programme">
                <option value="">All programmes</option>
                {programmeOptions.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort students">
                <option value="name">Sort: Name A–Z</option>
                <option value="number">Sort: Student ID</option>
                <option value="balance">Sort: Balance high to low</option>
                <option value="paid">Sort: Total paid high to low</option>
                <option value="fees">Sort: Total fees high to low</option>
              </select>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" className="h-9" disabled={busyExport !== null} onClick={() => void runExport("register-xlsx", () => exportRegister("xlsx"))}><FileSpreadsheet className="mr-1 h-4 w-4" /> Excel</Button>
                <Button size="sm" variant="outline" className="h-9" disabled={busyExport !== null} onClick={() => void runExport("register-pdf", () => exportRegister("pdf"))}><FileText className="mr-1 h-4 w-4" /> PDF</Button>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Showing {filteredStudents.length} of {students.length} students. Exports use the current search and filters.</p>
          </div>

          <section className={cn(panelClass, "overflow-hidden")}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80">
                  <tr>
                    <th className="w-8 px-2 py-2.5" />
                    {["Student ID", "Student name", "Programmes", "Fees type", "Total fees", "1st Payment", "2nd Payment", "Total paid", "Balance", "Status"].map((h) => (
                      <th key={h} className="whitespace-nowrap px-2.5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length === 0 && <tr><td colSpan={11} className="p-6"><EmptyState icon={Users} title="No students match" hint="Change the search or filters." /></td></tr>}
                  {pageRows.map((s) => {
                    const isOpen = expanded === s.studentId;
                    const sPayments = payments.filter((p) => p.studentId === s.studentId);
                    return (
                      <FragmentRow key={s.studentId}>
                        <tr className={cn("border-b border-slate-100 align-top", isOpen && "bg-emerald-50/30")}>
                          <td className="px-2 py-2.5">
                            <button type="button" onClick={() => setExpanded(isOpen ? null : s.studentId)} className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-emerald-500 hover:text-emerald-800" aria-label={isOpen ? `Collapse ${s.name}` : `Expand ${s.name}`}>
                              {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[11px] text-slate-700">{s.studentNumber || "—"}</td>
                          <td className="px-2.5 py-2.5 font-semibold text-slate-900">{s.name}<p className="text-[10px] font-normal text-slate-500">{s.email || "No email"}</p></td>
                          <td className="max-w-[220px] px-2.5 py-2.5 text-slate-700">{s.programmes || "—"}</td>
                          <td className="px-2.5 py-2.5 text-slate-700">{s.feesType || "No fees"}</td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-900">{fmtMoney(s.totalFees)}</td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">{fmtMoney(s.firstPayment)}</td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">{fmtMoney(s.secondPayment)}</td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums font-semibold text-emerald-800">{fmtMoney(s.totalPaid)}</td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums font-bold text-amber-800">{fmtMoney(s.balance)}</td>
                          <td className="px-2.5 py-2.5"><Badge className={STATUS_STYLE[s.status] ?? "bg-slate-100 text-slate-700"}>{s.status}</Badge></td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-slate-200 bg-slate-50/70">
                            <td colSpan={11} className="p-3 sm:p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Fee obligations and payments for {s.name}</p>
                                <div className="flex flex-wrap gap-1.5">
                                  <Button size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busyExport !== null} onClick={() => void runExport(`stmt-pdf-${s.studentId}`, () => exportStatementFor(s, "pdf"))}><FileText className="mr-1 h-3.5 w-3.5" /> Statement PDF</Button>
                                  <Button size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busyExport !== null} onClick={() => void runExport(`stmt-xlsx-${s.studentId}`, () => exportStatementFor(s, "xlsx"))}><FileSpreadsheet className="mr-1 h-3.5 w-3.5" /> Statement Excel</Button>
                                  <Button size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => { setOfflinePrefill(null); setOfflineOpen(true); }}><Plus className="mr-1 h-3.5 w-3.5" /> Offline payment</Button>
                                </div>
                              </div>
                              {(s.obligations ?? []).length === 0 ? (
                                <p className="mt-2 text-xs text-slate-500">No fee obligations. Tuition is free; optional fees may be assigned in Fees &amp; Contributions Setup.</p>
                              ) : (
                                <div className="mt-2 grid gap-2 lg:grid-cols-2">
                                  {(s.obligations ?? []).map((o) => (
                                    <article key={o.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <p className="text-sm font-bold text-slate-900">{o.categoryName} <span className="font-mono text-[10px] font-normal text-slate-500">{o.obligationNumber}</span></p>
                                          <p className="text-[11px] text-slate-500">{[o.programmeNames, o.activity].filter(Boolean).join(" · ") || "All active programmes"}</p>
                                        </div>
                                        <Badge className={STATUS_STYLE[o.status] ?? "bg-slate-100 text-slate-700"}>{o.status}</Badge>
                                      </div>
                                      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                        <div className="rounded bg-slate-50 p-1.5"><p className="text-slate-500">Total fees</p><p className="font-semibold text-slate-900">{fmtMoney(o.totalExpected, o.currency)}</p></div>
                                        <div className="rounded bg-slate-50 p-1.5"><p className="text-slate-500">1st paid</p><p className="font-semibold text-emerald-800">{fmtMoney(o.firstPaid, o.currency)} / {fmtMoney(o.firstAmount, o.currency)}</p></div>
                                        <div className="rounded bg-slate-50 p-1.5"><p className="text-slate-500">2nd paid</p><p className="font-semibold text-emerald-800">{fmtMoney(o.secondPaid, o.currency)} / {fmtMoney(o.secondAmount, o.currency)}</p></div>
                                        <div className="rounded bg-amber-50 p-1.5"><p className="text-amber-800">Balance</p><p className="font-bold text-amber-900">{fmtMoney(o.balance, o.currency)}</p></div>
                                      </div>
                                      <p className="mt-1.5 text-[11px] text-slate-500">Deadline {fmtDate(o.deadline)} · 2nd Payment available {fmtDate(o.secondAvailableOn)} · Total paid {fmtMoney(o.totalPaid, o.currency)}{o.invoiceNumber ? ` · Invoice ${o.invoiceNumber}` : ""}</p>
                                      {o.adjustments.length > 0 && (
                                        <ul className="mt-1.5 space-y-1 border-t border-slate-100 pt-1.5 text-[11px] text-slate-600">
                                          {o.adjustments.map((a) => <li key={a.id}><b>{a.amountDelta > 0 ? "+" : ""}{fmtMoney(a.amountDelta, o.currency)}</b> · {a.reason} · {a.adjustedByName || "Staff"} · {fmtDate(a.createdAt)}</li>)}
                                        </ul>
                                      )}
                                      <div className="mt-2 flex flex-wrap gap-1.5">
                                        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" disabled={o.balance <= 0.005} onClick={() => { setOfflinePrefill(o.id); setOfflineOpen(true); }}><Banknote className="mr-1 h-3 w-3" /> Record offline payment</Button>
                                        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => setAdjustTarget({ obligation: o, studentName: s.name })}><Pencil className="mr-1 h-3 w-3" /> Add adjustment</Button>
                                      </div>
                                    </article>
                                  ))}
                                </div>
                              )}
                              <div className="mt-3">
                                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Verified payments ({sPayments.length})</p>
                                {sPayments.length === 0 ? <p className="mt-1 text-xs text-slate-500">No verified payments yet. Pending and failed reports are in Payments review.</p> : (
                                  <div className="mt-1 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                    <table className="w-full min-w-[720px] text-[11px]">
                                      <thead className="bg-slate-50 text-slate-500"><tr>{["Date", "Receipt", "Fee / stage", "Amount (USD)", "Tendered", "Method", "Reference", "Verified by", ""].map((h) => <th key={h} className="px-2 py-1.5 text-left font-semibold">{h}</th>)}</tr></thead>
                                      <tbody>
                                        {sPayments.map((p) => (
                                          <tr key={p.id} className="border-t border-slate-100">
                                            <td className="whitespace-nowrap px-2 py-1.5">{fmtDate(p.transactionDate)}</td>
                                            <td className="whitespace-nowrap px-2 py-1.5 font-mono">{p.receiptNumber || "—"}</td>
                                            <td className="px-2 py-1.5">{p.categoryName} · {p.paymentStage}</td>
                                            <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fmtMoney(p.amount)}</td>
                                            <td className="whitespace-nowrap px-2 py-1.5">{fmtMoney(p.tenderedAmount, p.tenderedCurrency)}</td>
                                            <td className="px-2 py-1.5">{p.method}</td>
                                            <td className="break-all px-2 py-1.5 font-mono">{p.reference}</td>
                                            <td className="px-2 py-1.5">{p.verifiedByName || "—"}</td>
                                            <td className="px-2 py-1.5">{p.receiptId && <Button size="sm" variant="outline" className="h-6 px-1.5 text-[10px]" onClick={() => void viewFinancePdf("receipt", p.receiptId as string).catch((err) => toast.error(err instanceof Error ? err.message : "Receipt could not be opened."))}><Download className="mr-0.5 h-3 w-3" /> PDF</Button>}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </FragmentRow>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 text-xs text-slate-600">
              <span>Page {page} of {totalPages} · {filteredStudents.length} student(s)</span>
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                <Button size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</Button>
              </div>
            </div>
          </section>
        </>
      )}

      {section === "setup" && (
        <>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
            <p className="text-sm font-bold">Approved fee categories only</p>
            <p className="mt-1">Tuition is completely FREE. Students are never invoiced for tuition, examination fees or certificate processing fees. The five approved categories are Registration Fee, Dinner Fee, Graduation Fee, Internship/Practical Fee and Other Admin-Approved Fees. Each student has one Registration Fee obligation for all active programmes; its amount is the sum of programme registration fees.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Fee category setup</h2>
            <Button size="sm" className="bg-emerald-800 text-white hover:bg-emerald-900" onClick={() => setAssignOpen(true)}><Plus className="mr-1 h-4 w-4" /> Assign optional fee</Button>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {categories.map((c) => <CategoryEditor key={c.id} category={c} onSaved={reload} />)}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Payment channels</h2>
              <p className="text-xs text-slate-500">Both MTN MoMo and Orange Money channels are available. The administration chooses which channels are allowed before issuing a fee or invoice.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => { setNewChannel({ provider: "mtn_momo", label: "", accountName: "", accountNumber: "", instructions: "" }); setAssignChannelOpen(true); }}><Plus className="mr-1 h-4 w-4" /> Add channel</Button>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {channels.map((c) => <ChannelEditor key={c.id} channel={c} onSaved={reload} />)}
            {channels.length === 0 && <p className="text-sm text-slate-500">No payment channels are loaded. Add MTN MoMo and Orange Money channels.</p>}
          </div>

          <div className={cn(panelClass, "p-4")}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Settings2 className="h-4 w-4 text-emerald-700" /> Registration Fee obligations</h2>
            <p className="mt-1 text-xs text-slate-600">There are {students.filter((s) => (s.obligations ?? []).some((o) => o.categoryName === "Registration Fee")).length} student(s) with a Registration Fee obligation. Total expected registration fees: {fmtMoney(students.reduce((sum, s) => sum + (s.obligations ?? []).filter((o) => o.categoryName === "Registration Fee").reduce((a, o) => a + Number(o.expectedAmount) * Number(o.currency === "LRD" ? 1 / Number(o.exchangeRate || 1) : 1), 0), 0))}. Registration Fee obligations update automatically when a student becomes active or their active programmes change; the registration invoice is created automatically.</p>
          </div>
        </>
      )}

      {section === "payments" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={Clock} label="Pending reports" value={register?.pending.length ?? 0} tone="amber" hint="Not counted until verified" />
            <StatCard icon={XCircle} label="Failed / rejected" value={register?.failed.length ?? 0} tone="slate" hint="Never counted" />
            <StatCard icon={CheckCircle2} label="Verified payments" value={summary?.transactionsCount ?? 0} tone="emerald" hint="Immutable ledger entries" />
            <StatCard icon={Wallet} label="Total collected" value={fmtMoney(summary?.totalCollected ?? 0)} tone="emerald" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Pending payment reports ({register?.pending.length ?? 0})</h2>
            <Button size="sm" className="bg-emerald-800 text-white hover:bg-emerald-900" onClick={() => { setOfflinePrefill(null); setOfflineOpen(true); }}><Plus className="mr-1 h-4 w-4" /> Record authorized offline payment</Button>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <b>Verification rules.</b> Confirm only money you can see in the school account or provider statement. Pending, failed, cancelled and unverified online payments never count. Online collections must be provider-verified before confirmation. Verified payments cannot be edited or deleted. Every verified payment creates an official receipt and queues the receipt email automatically.
          </div>

          {(register?.pending.length ?? 0) === 0 ? (
            <div className="p-4"><EmptyState icon={CheckCircle2} title="No pending payment reports" hint="Student-reported transfers and online payments waiting for verification appear here." /></div>
          ) : (
            <div className="space-y-3">
              {register?.pending.map((sub) => <PendingSubmissionCard key={sub.id} sub={sub} obligation={(sub.obligationId ? obligationById.get(sub.obligationId) : null) ?? null} onDone={reload} />)}
            </div>
          )}

          <section className={cn(panelClass, "overflow-hidden")}>
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-bold text-slate-900">Failed, rejected and cancelled reports ({register?.failed.length ?? 0})</h2>
              <p className="text-xs text-slate-500">These records stay for audit history and never count toward paid amounts or balances.</p>
            </div>
            {(register?.failed.length ?? 0) === 0 ? <p className="p-4 text-sm text-slate-500">No failed or rejected payment reports.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-xs">
                  <thead className="bg-slate-50 text-slate-500"><tr>{["Created", "Student", "Fee / stage", "Amount", "Provider / reference", "Provider status", "Status", "Reviewed by", "Note"].map((h) => <th key={h} className="px-2.5 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
                  <tbody>
                    {register?.failed.map((s) => (
                      <tr key={s.id} className="border-t border-slate-100 align-top">
                        <td className="whitespace-nowrap px-2.5 py-1.5">{fmtDate(s.createdAt)}</td>
                        <td className="px-2.5 py-1.5">{s.studentName}<p className="text-[10px] text-slate-500">{s.studentNumber || "—"}</p></td>
                        <td className="px-2.5 py-1.5">{s.categoryName} · {s.paymentStage || "—"}</td>
                        <td className="whitespace-nowrap px-2.5 py-1.5">{fmtMoney(s.amount, s.currency)}</td>
                        <td className="px-2.5 py-1.5">{PAYMENT_PROVIDER_LABELS[s.provider as PaymentProvider] ?? s.provider}<p className="break-all font-mono text-[10px] text-slate-500">{s.transactionReference}</p></td>
                        <td className="px-2.5 py-1.5">{s.providerStatus || "—"}</td>
                        <td className="px-2.5 py-1.5"><Badge className={s.status === "rejected" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}>{s.status === "rejected" ? "Rejected" : "Failed / cancelled"}</Badge></td>
                        <td className="px-2.5 py-1.5">{s.reviewedByName || "—"}<p className="text-[10px] text-slate-500">{fmtDate(s.reviewedAt)}</p></td>
                        <td className="max-w-[220px] px-2.5 py-1.5 text-slate-600">{s.reviewNote || s.providerError || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={cn(panelClass, "p-4")}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><ShieldAlert className="h-4 w-4 text-emerald-700" /> Authorized offline payments</h2>
            <p className="mt-1 text-xs text-slate-600">Use Record authorized offline payment for cash, bank transfers, cheques or mobile money paid at the office. The record keeps the staff member, date, method, reference and reason, creates an immutable transaction and issues an official receipt.</p>
          </section>
        </>
      )}

      {section === "reports" && (
        <>
          <div className={cn(panelClass, "p-4")}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Report</span>
                <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={reportKey} onChange={(e) => setReportKey(e.currentTarget.value)}>
                  <option value="consolidated">Consolidated financial register</option>
                  <option value="statement">Individual student statement</option>
                  <option value="category">Collection by approved fee category</option>
                  <option value="first">1st Payment collections</option>
                  <option value="second">2nd Payment collections</option>
                  <option value="outstanding">Outstanding balances</option>
                  <option value="fully">Fully paid students</option>
                  <option value="partially">Partially paid students</option>
                  <option value="unpaid">Unpaid students</option>
                  <option value="daily">Daily collections</option>
                  <option value="monthly">Monthly collections</option>
                </select>
              </label>
              {reportKey === "statement" && (
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-slate-600">Student</span>
                  <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={reportStudentId} onChange={(e) => setReportStudentId(e.currentTarget.value)}>
                    {students.map((s) => <option key={s.studentId} value={s.studentId}>{s.name} · ID {s.studentNumber || "—"}</option>)}
                  </select>
                </label>
              )}
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">From date (payments)</span>
                <Input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">To date (payments)</span>
                <Input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">{reports.subtitle}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busyExport !== null} onClick={() => void runExport("report-xlsx", () => exportReport("xlsx"))}><FileSpreadsheet className="mr-1 h-4 w-4" /> Export Excel</Button>
                <Button size="sm" variant="outline" disabled={busyExport !== null} onClick={() => void runExport("report-pdf", () => exportReport("pdf"))}><FileText className="mr-1 h-4 w-4" /> Export PDF</Button>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {reports.blocks.map((block, idx) => <BlockPreview key={idx} block={block} />)}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <b>Report notes.</b> The consolidated register is one row per student across all active programmes. Category reports include the approved categories only. Stage reports use verified payments and never combine the 1st and 2nd Payment. Outstanding reports use Balance = Expected − Total Paid. Daily and monthly reports use the payment date and the USD ledger amount. All exports include the official school name, “{OFFICIAL_PARENT_NAME}”, the motto “{OFFICIAL_MOTTO}” and the official colours; PDF exports include the official logo.
          </div>
        </>
      )}

      {section === "audit" && (
        <section className={cn(panelClass, "overflow-hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><History className="h-4 w-4 text-emerald-700" /> Finance audit history</h2>
            <span className="text-xs text-slate-500">{audit.length} recent entries</span>
          </div>
          {audit.length === 0 ? <p className="p-4 text-sm text-slate-500">No finance audit entries yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr>{["Date", "Action", "Staff", "Student", "Summary", "Details"].map((h) => <th key={h} className="px-2.5 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id} className="border-t border-slate-100 align-top">
                      <td className="whitespace-nowrap px-2.5 py-1.5">{fmtDate(a.createdAt)}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[10px] text-slate-600">{a.action}</td>
                      <td className="px-2.5 py-1.5">{a.actorName || "System"}</td>
                      <td className="px-2.5 py-1.5">{a.studentName || "—"}</td>
                      <td className="px-2.5 py-1.5 text-slate-800">{a.summary}</td>
                      <td className="max-w-[300px] break-words px-2.5 py-1.5 font-mono text-[10px] text-slate-500">{JSON.stringify(a.details)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <AssignObligationDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        register={register}
        categories={categories}
        channels={channels}
        programs={state.programs.map((p) => ({ id: p.id, title: p.title }))}
        cohorts={state.cohorts.map((c) => ({ id: c.id, name: c.name, programId: c.programId }))}
        onSaved={reload}
      />
      <OfflinePaymentDialog open={offlineOpen} onOpenChange={(next) => { setOfflineOpen(next); if (!next) setOfflinePrefill(null); }} register={register} prefillObligationId={offlinePrefill} onRecorded={reload} />
      <AdjustmentDialog open={!!adjustTarget} onOpenChange={(next) => { if (!next) setAdjustTarget(null); }} obligation={adjustTarget?.obligation ?? null} studentName={adjustTarget?.studentName ?? ""} onSaved={reload} />

      <Dialog open={assignChannelOpen} onOpenChange={(next) => { if (!channelBusy) setAssignChannelOpen(next); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add a payment channel</DialogTitle>
            <DialogDescription>Add an MTN MoMo or Orange Money account that students can use when it is selected for a fee.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Provider</span>
              <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={newChannel.provider} onChange={(e) => setNewChannel({ ...newChannel, provider: e.currentTarget.value as PaymentProvider })}>
                <option value="mtn_momo">MTN MoMo</option>
                <option value="orange_money">Orange Money</option>
              </select>
            </label>
            {(["label", "accountName", "accountNumber", "instructions"] as const).map((field) => (
              <label key={field} className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">{field === "label" ? "Display label" : field === "accountName" ? "Account name" : field === "accountNumber" ? "Account / wallet number" : "Payment instructions"}</span>
                <Input value={newChannel[field]} onChange={(e) => setNewChannel({ ...newChannel, [field]: e.target.value })} placeholder={field === "accountNumber" ? "e.g. 0888061379" : field === "accountName" ? "Account holder name" : field === "label" ? "e.g. MTN MoMo" : "Instructions for students"} />
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={channelBusy} onClick={() => setAssignChannelOpen(false)}>Cancel</Button>
            <Button className="bg-emerald-800 text-white hover:bg-emerald-900" disabled={channelBusy} onClick={() => void addChannel()}>{channelBusy ? "Adding…" : "Add channel"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

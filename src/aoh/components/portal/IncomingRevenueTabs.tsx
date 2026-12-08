import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Clock, Download, Gift, HeartHandshake, Loader2, Printer, Receipt, X } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { PAYMENT_PROVIDER_LABELS } from "@/aoh/lib/payments";
import {
  donationsApi, revenueCsv,
  type DonationRecord, type DonationStream, type RevenueRow,
} from "@/aoh/lib/donations";
import { Button } from "@/aoh/components/ui/button";
import { Badge } from "@/aoh/components/ui/badge";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { EmptyState, Reveal, SectionHeader, StatCard, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import { money } from "./paymentFormat";
import PaymentStatusBadge from "./PaymentStatusBadge";

const STATUS_FILTERS = ["pending", "confirmed", "rejected", "all"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

/**
 * Gifts, sponsorships and other incoming revenue. Confirming a gift issues its
 * receipt and emails the donor; it never disburses anything.
 */
export function DonationsTab() {
  const { reloadKey } = useApp();
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("pending");
  const [review, setReview] = useState<{ donation: DonationRecord; decision: "confirm" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setDonations(await donationsApi.all());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [reloadKey]);

  const visible = useMemo(() => {
    const rows = filter === "all" ? donations : donations.filter((d) => d.status === filter);
    return rows.slice().sort((a, b) => {
      if (a.status === "pending" && b.status !== "pending") return -1;
      if (a.status !== "pending" && b.status === "pending") return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [donations, filter]);

  const receipt = donations.find((d) => d.id === receiptId) ?? null;

  const submitReview = async () => {
    if (!review) return;
    if (review.decision === "reject" && !note.trim()) { toast.error("Add a note explaining the rejection."); return; }
    setBusy(true);
    try {
      const result = await donationsApi.review(review.donation.id, review.decision, note);
      toast.success(
        review.decision === "confirm"
          ? `Gift confirmed. Receipt ${result.receipt_number ?? ""}`
          : "Gift rejected.",
      );
      setReview(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard icon={Clock} label="Pending review" value={donations.filter((d) => d.status === "pending").length} tone="amber" />
        <StatCard icon={Check} label="Confirmed gifts" value={donations.filter((d) => d.status === "confirmed").length} />
        <StatCard icon={X} label="Rejected" value={donations.filter((d) => d.status === "rejected").length} tone="rose" />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)}
            className={cn("rounded-full px-3 py-1.5 text-xs font-medium capitalize", filter === f ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600")}>
            {f}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      ) : visible.length === 0 ? (
        <EmptyState icon={Gift} title="No gifts here" hint="Online gifts, sponsorships and other revenue appear in this list." />
      ) : (
        <div className="space-y-3">
          {visible.map((d) => (
            <Reveal key={d.id} className={cn(panelClass, "p-4")}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{d.donorName}</p>
                    <PaymentStatusBadge status={d.status} />
                    {d.providerVerified && <Badge variant="secondary" className="bg-emerald-50 text-emerald-800">Provider verified</Badge>}
                    {d.revenueStream === "sponsorship" && <Badge variant="secondary" className="bg-amber-50 text-amber-800">Sponsorship</Badge>}
                    {d.revenueStream === "other_revenue" && <Badge variant="secondary" className="bg-slate-100 text-slate-700">Other revenue</Badge>}
                  </div>
                  <p className="mt-1 text-sm font-medium text-emerald-800">{money(d.amount, d.currency)} · {d.purpose}</p>
                  <p className="mt-1 text-xs text-slate-500">{d.donorEmail} · {PAYMENT_PROVIDER_LABELS[d.provider]}</p>
                  <p className="text-xs text-slate-500">
                    Ref {d.externalReference}{d.campaignTitle ? ` · ${d.campaignTitle}` : ""} · Paid {d.paidOn}
                  </p>
                  {d.providerError && <p className="mt-1 text-xs text-amber-700">Provider note: {d.providerError}</p>}
                  {d.status === "rejected" && d.reviewNote && <p className="mt-1 text-xs text-rose-700">Reason: {d.reviewNote}</p>}
                  {d.status === "confirmed" && d.receiptNumber && <p className="mt-1 text-xs text-emerald-700">Receipt {d.receiptNumber}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {d.status === "pending" && (
                    <>
                      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => { setReview({ donation: d, decision: "confirm" }); setNote(""); }}>
                        <Check className="mr-1 h-3.5 w-3.5" /> Confirm
                      </Button>
                      <Button size="sm" variant="outline" className="text-rose-600" onClick={() => { setReview({ donation: d, decision: "reject" }); setNote(""); }}>
                        <X className="mr-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  {d.status === "confirmed" && (
                    <Button size="sm" variant="outline" onClick={() => setReceiptId(d.id)}>
                      <Printer className="mr-1 h-3.5 w-3.5" /> Receipt
                    </Button>
                  )}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      )}

      <Dialog open={!!review} onOpenChange={(o) => !o && setReview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{review?.decision === "confirm" ? "Confirm gift" : "Reject gift"}</DialogTitle>
            <DialogDescription>
              {review?.decision === "confirm"
                ? "A receipt number is issued and emailed to the donor. Nothing is disbursed."
                : "A note is required so the record explains why it was not accepted."}
            </DialogDescription>
          </DialogHeader>
          {review && (
            <div className="space-y-2 text-sm text-slate-600">
              <p><span className="text-slate-400">Donor:</span> {review.donation.donorName} ({review.donation.donorEmail})</p>
              <p><span className="text-slate-400">Amount:</span> {money(review.donation.amount, review.donation.currency)}</p>
              <p><span className="text-slate-400">For:</span> {review.donation.purpose}</p>
              <p><span className="text-slate-400">Reference:</span> {review.donation.externalReference}</p>
              <p><span className="text-slate-400">Provider status:</span> {review.donation.providerStatus ?? "—"} {review.donation.providerVerified ? "(verified)" : "(unverified)"}</p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="donation-note">Note {review?.decision === "reject" && "(required)"}</Label>
            <Textarea id="donation-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={review?.decision === "reject" ? "e.g. No matching receipt in the provider statement." : "Optional"} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReview(null)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void submitReview()}
              className={review?.decision === "confirm" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-rose-600 hover:bg-rose-700"}>
              {busy ? "Saving…" : review?.decision === "confirm" ? "Confirm gift" : "Reject gift"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!receiptId} onOpenChange={(o) => !o && setReceiptId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Donation receipt</DialogTitle>
            <DialogDescription>Acknowledgement of a confirmed gift.</DialogDescription>
          </DialogHeader>
          {receipt && (
            <div className="print-area rounded-2xl border border-emerald-900/10 bg-white p-5">
              <div className="flex items-center justify-between border-b border-dashed border-slate-200 pb-3">
                <div>
                  <p className="text-sm font-bold uppercase tracking-widest text-emerald-900">AFRICA OF HOPE</p>
                  <p className="text-[11px] text-slate-500">School of Professional Studies</p>
                </div>
                <HeartHandshake className="h-6 w-6 text-amber-500" />
              </div>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Donor</dt><dd className="font-medium text-slate-800">{receipt.donorName}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Receipt no.</dt><dd className="font-medium text-slate-800">{receipt.receiptNumber ?? "-"}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">For</dt><dd className="font-medium text-slate-800">{receipt.purpose}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Method</dt><dd className="font-medium text-slate-800">{PAYMENT_PROVIDER_LABELS[receipt.provider]}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Reference</dt><dd className="font-medium text-slate-800">{receipt.externalReference}</dd></div>
                <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base">
                  <dt className="font-semibold text-slate-700">Gift received</dt>
                  <dd className="font-bold text-emerald-800">{money(receipt.amount, receipt.currency)}</dd>
                </div>
              </dl>
              <p className="mt-4 text-center text-[10px] text-slate-400">System generated. No signature required.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiptId(null)}>Close</Button>
            <Button onClick={() => window.print()} className="bg-emerald-700 hover:bg-emerald-800"><Printer className="mr-1 h-4 w-4" /> Print</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const STREAMS: Array<{ value: DonationStream | "student_fee" | "all"; label: string }> = [
  { value: "all", label: "All income" },
  { value: "student_fee", label: "Student fees" },
  { value: "donation", label: "Donations" },
  { value: "sponsorship", label: "Sponsorships" },
  { value: "other_revenue", label: "Other revenue" },
];

/** Financial dashboard: incoming money only, filterable, exportable as CSV. */
export function RevenueReportsTab() {
  const { reloadKey } = useApp();
  const [rows, setRows] = useState<RevenueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stream, setStream] = useState<(typeof STREAMS)[number]["value"]>("all");

  useEffect(() => {
    let live = true;
    setLoading(true);
    donationsApi
      .report()
      .then((data) => { if (live) setRows(data); })
      .catch((err) => { if (live) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [reloadKey]);

  const visible = useMemo(
    () => (stream === "all" ? rows : rows.filter((r) => r.stream === stream)),
    [rows, stream],
  );

  const totals = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of visible) {
      const key = `${row.currency}:${row.stream}`;
      map.set(key, (map.get(key) ?? 0) + row.amount);
    }
    return Array.from(map.entries())
      .map(([key, amount]) => {
        const [currency, streamKey] = key.split(":");
        return { currency, stream: streamKey, amount };
      })
      .sort((a, b) => a.stream.localeCompare(b.stream) || a.currency.localeCompare(b.currency));
  }, [visible]);

  const confirmed = visible.filter((r) => r.status === "confirmed");
  const unverified = visible.filter((r) => r.status === "confirmed" && !r.providerVerified);

  // Campaign reporting: gifts grouped by appeal, in the currency they were given.
  const byCampaign = useMemo(() => {
    const map = new Map<string, { campaign: string; currency: string; amount: number; count: number }>();
    for (const row of visible) {
      if (row.source !== "donation") continue;
      const campaign = row.campaignTitle ?? "No specific appeal";
      const key = `${campaign}|${row.currency}`;
      const entry = map.get(key) ?? { campaign, currency: row.currency, amount: 0, count: 0 };
      entry.amount += row.amount;
      entry.count += 1;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [visible]);

  const download = () => {
    const csv = revenueCsv(visible);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aoh-incoming-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Incoming revenue"
        subtitle="Student fees, donations, sponsorships and other revenue collected by the school. Outgoing disbursements are handled in the WinAggregator dashboard."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard icon={Receipt} label="Confirmed entries" value={confirmed.length} />
        <StatCard icon={Clock} label="Awaiting review" value={visible.filter((r) => r.status === "pending").length} tone="amber" />
        <StatCard icon={Gift} label="Confirmed, provider unverified" value={unverified.length} tone={unverified.length > 0 ? "rose" : "slate"} />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STREAMS.map((s) => (
            <button key={s.value} type="button" onClick={() => setStream(s.value)}
              className={cn("rounded-full px-3 py-1.5 text-xs font-medium", stream === s.value ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600")}>
              {s.label}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={download} disabled={visible.length === 0}>
          <Download className="mr-1 h-4 w-4" /> Download CSV
        </Button>
      </div>

      {totals.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {totals.map((t) => (
            <div key={`${t.currency}-${t.stream}`} className={cn(panelClass, "p-4")}>
              <p className="text-xs uppercase tracking-wider text-slate-500">{t.stream.replace("_", " ")}</p>
              <p className="mt-1 text-lg font-bold text-emerald-900">{money(t.amount, t.currency as "USD" | "LRD")}</p>
            </div>
          ))}
        </div>
      )}

      {byCampaign.length > 0 && (
        <div className={cn(panelClass, "p-4")}>
          <p className="text-sm font-semibold text-slate-800">Gifts by appeal</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {byCampaign.map((c) => (
              <div key={`${c.campaign}-${c.currency}`} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{c.campaign}</p>
                <p className="mt-0.5 text-sm font-bold text-emerald-900">{money(c.amount, c.currency as "USD" | "LRD")}</p>
                <p className="text-[11px] text-slate-500">{c.count} gift{c.count === 1 ? "" : "s"}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      ) : visible.length === 0 ? (
        <EmptyState icon={Receipt} title="No income recorded" hint="Confirmed payments and gifts appear here." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Payer</th>
                <th className="px-3 py-2">Purpose</th>
                <th className="px-3 py-2">Stream</th>
                <th className="px-3 py-2">Method</th>
                <th className="px-3 py-2">Reference</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, 500).map((r) => (
                <tr key={`${r.source}-${r.id}`} className="border-t border-slate-100">
                  <td className="px-3 py-2 text-slate-600">{r.createdAt.slice(0, 10)}</td>
                  <td className="px-3 py-2 text-slate-800">{r.payerName}</td>
                  <td className="px-3 py-2 text-slate-600">{r.purpose}</td>
                  <td className="px-3 py-2 capitalize text-slate-600">{r.stream.replace("_", " ")}</td>
                  <td className="px-3 py-2 text-slate-600">{PAYMENT_PROVIDER_LABELS[r.provider]}</td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">{r.reference}</td>
                  <td className="px-3 py-2">
                    <span className={cn("text-xs font-medium", r.status === "confirmed" ? "text-emerald-700" : r.status === "rejected" ? "text-rose-700" : "text-amber-700")}>
                      {r.status}
                    </span>
                    {r.providerVerified && <span className="ml-1 text-[10px] uppercase text-emerald-600">verified</span>}
                  </td>
                  <td className="px-3 py-2 text-right font-medium text-slate-800">{money(r.amount, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

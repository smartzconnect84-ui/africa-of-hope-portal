import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, CheckCircle2, Clock, CreditCard, ExternalLink, HeartHandshake, Loader2, Lock,
  Printer, RefreshCw, ShieldCheck, Smartphone, XCircle,
} from "lucide-react";
import { PAYMENT_PROVIDER_LABELS } from "@/aoh/lib/payments";
import { donationsApi, newDonationKey, type OnlineDonation } from "@/aoh/lib/donations";
import { clearDonationDraft, loadDonationDraft } from "@/aoh/lib/donationDraft";

/**
 * Donation checkout steps: /donate/checkout (review + pay), /donate/success
 * (pending or confirmed), /donate/cancelled (nothing charged).
 *
 * A gift is only ever shown as successful after the provider confirms it (and
 * finance issues the receipt). The pages never infer success from navigation.
 */

const money = (amount: number, currency: string) =>
  `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7] py-10 sm:py-14">
      <div className="mx-auto max-w-3xl px-4">{children}</div>
    </div>
  );
}

function BrandMark() {
  return (
    <div className="flex items-center gap-2 border-b border-dashed border-slate-200 pb-3">
      <HeartHandshake className="h-5 w-5 text-amber-500" aria-hidden="true" />
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#16803C]">Africa of Hope</p>
    </div>
  );
}

export function DonationCheckoutPage() {
  const draft = useMemo(() => loadDonationDraft(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState<OnlineDonation | null>(null);
  const [key, setKey] = useState(newDonationKey);

  if (!draft) {
    return (
      <Shell>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center sm:p-10">
          <h1 className="text-2xl font-bold text-slate-900">Start with a donation</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
            Choose an amount and an appeal first, then you can review everything here before paying.
          </p>
          <a
            href="/donate"
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-[#16803C] px-5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" /> Go to the giving page
          </a>
        </div>
      </Shell>
    );
  }

  const pay = async () => {
    setError("");
    setBusy(true);
    try {
      const donation = await donationsApi.initiate({
        donorName: draft.donorName,
        donorEmail: draft.donorEmail,
        donorPhone: draft.donorPhone || undefined,
        anonymous: draft.anonymous,
        campaignSlug: draft.campaignSlug || undefined,
        purpose: draft.purpose,
        amount: draft.amount,
        currency: draft.currency,
        provider: draft.provider,
        idempotencyKey: key,
      });
      if (donation.state === "failed") {
        setFailed(donation);
        setKey(newDonationKey());
        setBusy(false);
        return;
      }
      clearDonationDraft();
      window.location.assign(`/donate/success?reference=${encodeURIComponent(donation.reference)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The gift could not be started. Please try again.");
      setKey(newDonationKey());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <div className="overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-sm">
        <div className="bg-[#16803C] px-6 py-5 text-white sm:px-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">Secure checkout</p>
          <h1 className="mt-1 text-2xl font-bold">Review your gift</h1>
          <p className="mt-1 text-sm text-emerald-50/90">Nothing is charged until you approve it on your phone or in the card checkout.</p>
        </div>

        <div className="px-6 py-6 sm:px-8">
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Amount</dt>
              <dd className="font-semibold text-slate-900">{money(draft.amount, draft.currency)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">For</dt>
              <dd className="text-right font-medium text-slate-800">{draft.campaignTitle || draft.purpose}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Method</dt>
              <dd className="flex items-center gap-1.5 font-medium text-slate-800">
                {draft.provider === "stripe" ? <CreditCard className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
                {PAYMENT_PROVIDER_LABELS[draft.provider]}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Donor</dt>
              <dd className="text-right font-medium text-slate-800">
                {draft.anonymous ? "Anonymous" : draft.donorName}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Receipt to</dt>
              <dd className="break-all text-right font-medium text-slate-800">{draft.donorEmail}</dd>
            </div>
            {draft.donorPhone && draft.provider !== "stripe" && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Wallet</dt>
                <dd className="font-medium text-slate-800">{draft.donorPhone}</dd>
              </div>
            )}
          </dl>

          {error && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>
          )}

          {failed && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <p className="font-semibold">The gift did not complete</p>
              <p className="mt-1 leading-6">{failed.message}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => { setFailed(null); void pay(); }} className="inline-flex h-10 items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700">
                  <RefreshCw className="h-4 w-4" /> Try again
                </button>
                <a href="/donate/cancelled" className="inline-flex h-10 items-center rounded-xl border border-rose-200 bg-white px-4 text-sm font-semibold text-rose-700">
                  Cancel
                </a>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy || !!failed}
            onClick={() => void pay()}
            className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16803C] text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            {busy ? "Starting your gift…" : `Give ${money(draft.amount, draft.currency)}`}
          </button>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <a href="/donate" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Change amount or details
            </a>
            <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" /> Never a real card number here</span>
          </div>

          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
            Africa of Hope only collects funds. Staff salaries, vendor payments and any other disbursement are handled
            in the WinAggregator dashboard and cannot be started from this website.
          </p>
        </div>
      </div>
    </Shell>
  );
}

export function DonationSuccessPage({ reference }: { reference: string | null }) {
  const [donation, setDonation] = useState<OnlineDonation | null>(null);
  const [loading, setLoading] = useState(Boolean(reference));
  const [error, setError] = useState("");

  const check = async () => {
    if (!reference) return;
    setLoading(true);
    try {
      setDonation(await donationsApi.status(reference));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The gift status could not be read.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void check(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reference]);

  if (!reference) {
    return (
      <Shell>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center sm:p-10">
          <h1 className="text-2xl font-bold text-slate-900">No reference to check</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            A confirmation reference is needed to show a gift's status. If you just gave, check your email for the
            reference, or start again.
          </p>
          <a href="/donate" className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#16803C] px-5 text-sm font-semibold text-white hover:bg-emerald-800">
            Go to the giving page
          </a>
        </div>
      </Shell>
    );
  }

  const confirmed = donation?.confirmed === true;
  const failed = donation?.state === "failed" || donation?.rejected === true;
  const successState = donation?.state === "successful";

  return (
    <Shell>
      <div className="overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-sm">
        <div className={`px-6 py-6 text-white sm:px-8 ${failed ? "bg-rose-700" : confirmed ? "bg-[#16803C]" : "bg-[#16803C]"}`}>
          <div className="flex items-center gap-2">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" />
              : failed ? <XCircle className="h-5 w-5 text-white" />
                : confirmed ? <CheckCircle2 className="h-5 w-5 text-amber-300" />
                  : <Clock className="h-5 w-5 text-amber-300" />}
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
              {loading ? "Checking…" : confirmed ? "Gift confirmed" : failed ? "Gift not completed" : "Payment pending"}
            </p>
          </div>
          <h1 className="mt-2 text-2xl font-bold">
            {loading ? "Reading your gift status" : confirmed ? "Thank you — your receipt is ready" : failed ? "This gift did not go through" : "Waiting for the provider"}
          </h1>
          <p className="mt-1 font-mono text-xs text-emerald-50/90">Reference {reference}</p>
        </div>

        <div className="px-6 py-6 sm:px-8">
          {error && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}

          {donation && (
            <>
              <p className="text-sm leading-6 text-slate-700">{donation.message}</p>

              <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Amount</dt><dd className="font-semibold text-slate-900">{money(donation.amount, donation.currency)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">For</dt><dd className="text-right text-slate-800">{donation.campaign || donation.purpose}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Method</dt><dd className="text-slate-800">{donation.providerLabel}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Provider status</dt><dd className="text-slate-800">{donation.providerStatus ?? "—"}{donation.providerVerified ? " · verified" : ""}</dd></div>
                {donation.receiptNumber && (
                  <div className="flex justify-between gap-4"><dt className="text-slate-500">Receipt</dt><dd className="font-semibold text-[#16803C]">{donation.receiptNumber}</dd></div>
                )}
              </dl>

              {donation.checkoutUrl && !successState && !confirmed && (
                <a
                  href={donation.checkoutUrl}
                  className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-[#16803C] px-5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  <CreditCard className="h-4 w-4" /> Open secure card checkout
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

              {!confirmed && !failed && (
                <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                  Keep this page. A gift only counts once the network confirms it; then the finance office posts it and
                  emails your receipt.
                </p>
              )}

              {confirmed && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-slate-300"
                >
                  <Printer className="h-4 w-4" /> Print receipt
                </button>
              )}

              <div className="mt-3 print-area hidden" aria-hidden="true">
                <BrandMark />
                <p className="mt-2 text-sm">Receipt {donation.receiptNumber}</p>
                <p className="text-sm">Gift of {money(donation.amount, donation.currency)} for {donation.campaign || donation.purpose}</p>
                <p className="text-sm">Via {donation.providerLabel} · reference {donation.reference}</p>
              </div>

              <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void check()}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-slate-300 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Check status
                </button>
                {failed && (
                  <a href="/donate/checkout" className="inline-flex h-10 items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700">
                    <RefreshCw className="h-4 w-4" /> Retry this gift
                  </a>
                )}
                <a href="/donate" className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-[#16803C] hover:underline">
                  Make another gift
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}

export function DonationCancelledPage() {
  const draft = loadDonationDraft();
  return (
    <Shell>
      <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center sm:p-10">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-slate-100">
          <XCircle className="h-6 w-6 text-slate-500" />
        </span>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Gift cancelled</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
          Nothing was charged. If a payment prompt appears on your phone, decline it — no gift was recorded from this
          visit.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {draft && (
            <a href="/donate/checkout" className="inline-flex h-11 items-center rounded-xl bg-[#16803C] px-5 text-sm font-semibold text-white hover:bg-emerald-800">
              Return to checkout
            </a>
          )}
          <a href="/donate" className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:border-slate-300">
            Start again
          </a>
        </div>
      </div>
    </Shell>
  );
}

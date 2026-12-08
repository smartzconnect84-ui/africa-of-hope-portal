import { useState } from "react";
import { ArrowRight, CreditCard, HeartHandshake, ShieldCheck, Smartphone } from "lucide-react";
import {
  defaultCurrencyFor, isMobileMoneyProvider, PAYMENT_PROVIDER_LABELS, PROVIDER_CURRENCIES,
  validateProviderPhone, type PaymentCurrency, type PaymentProvider,
} from "@/aoh/lib/payments";
import { PUBLIC_DONATION_PURPOSES, type DonationCampaign } from "@/aoh/lib/donations";
import { saveDonationDraft } from "@/aoh/lib/donationDraft";

const PRESETS = [500, 1000, 2500, 5000, 10000];

/**
 * Step one of online giving: choose amount, appeal, method and donor details.
 * Nothing is charged here — the donor is taken to /donate/checkout to review
 * and pay, and the gift only appears as successful after provider verification.
 */
export default function OnlineGivingPanel({ campaigns }: { campaigns: DonationCampaign[] }) {
  const [form, setForm] = useState({
    donorName: "",
    donorEmail: "",
    donorPhone: "",
    anonymous: false,
    purpose: PUBLIC_DONATION_PURPOSES[0].value,
    campaignSlug: "",
    amount: "1000",
    currency: defaultCurrencyFor("mtn_momo") as PaymentCurrency,
    provider: "mtn_momo" as PaymentProvider,
  });
  const [error, setError] = useState("");

  const chooseCampaign = (slug: string) => {
    const campaign = campaigns.find((c) => c.slug === slug);
    setForm((f) => ({ ...f, campaignSlug: slug, purpose: campaign?.purpose ?? f.purpose }));
  };

  const goToCheckout = () => {
    setError("");
    if (!form.donorName.trim() || form.donorName.trim().length < 2) {
      setError("Enter the name the receipt should show, or tick anonymous.");
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.donorEmail.trim())) {
      setError("Enter a valid email so we can send your receipt.");
      return;
    }
    if (!(Number(form.amount) >= 1)) {
      setError("Enter the amount you want to give.");
      return;
    }
    if (isMobileMoneyProvider(form.provider)) {
      const phone = validateProviderPhone(form.provider, form.donorPhone);
      if (!phone.ok) { setError(phone.error); return; }
    }
    const campaign = campaigns.find((c) => c.slug === form.campaignSlug);
    saveDonationDraft({
      donorName: form.donorName.trim(),
      donorEmail: form.donorEmail.trim(),
      donorPhone: form.donorPhone.trim(),
      anonymous: form.anonymous,
      campaignSlug: form.campaignSlug,
      campaignTitle: campaign?.title ?? "",
      purpose: form.purpose,
      amount: Number(form.amount),
      currency: form.currency,
      provider: form.provider,
    });
    // Full navigation so the checkout works from the public site and the portal alike.
    window.location.assign("/donate/checkout");
  };

  const currencies = PROVIDER_CURRENCIES[form.provider];

  return (
    <div className="mt-6 overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-sm" id="give">
      <div className="grid gap-0 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="p-6 sm:p-8">
          <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-[#16803C]">
            <HeartHandshake className="h-4 w-4" aria-hidden="true" /> Give online
          </p>
          <h2 className="mt-4 text-xl font-bold text-slate-900">Give now, from your phone or card</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Choose an appeal and a payment method, then review the details before paying. You approve the payment on
            your handset, or finish it in a secure card checkout.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {campaigns.length > 0 && (
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="give-campaign" className="text-sm font-medium text-slate-700">Appeal</label>
                <select
                  id="give-campaign"
                  value={form.campaignSlug}
                  onChange={(e) => chooseCampaign(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
                >
                  <option value="">No specific appeal (general fund)</option>
                  {campaigns.map((c) => <option key={c.id} value={c.slug}>{c.title}</option>)}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="give-purpose" className="text-sm font-medium text-slate-700">What is it for?</label>
              <select
                id="give-purpose"
                value={form.purpose}
                onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                {PUBLIC_DONATION_PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.value}</option>)}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="give-method" className="text-sm font-medium text-slate-700">Payment method</label>
              <select
                id="give-method"
                value={form.provider}
                onChange={(e) => {
                  const provider = e.target.value as PaymentProvider;
                  setForm((f) => ({ ...f, provider, currency: defaultCurrencyFor(provider) }));
                }}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="mtn_momo">MTN MoMo (055 / 088)</option>
                <option value="orange_money">Orange Money (077)</option>
                <option value="stripe">Card (Stripe)</option>
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-slate-700">Amount</span>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, amount: String(preset) }))}
                    aria-pressed={Number(form.amount) === preset}
                    className={`h-9 rounded-lg border px-3 text-sm font-semibold transition ${
                      Number(form.amount) === preset
                        ? "border-[#16803C] bg-emerald-50 text-[#16803C]"
                        : "border-slate-200 text-slate-600 hover:border-emerald-300"
                    }`}
                  >
                    {form.currency} {preset.toLocaleString()}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  id="give-amount"
                  aria-label="Donation amount"
                  type="number"
                  min="1"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="Other amount"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
                <select
                  aria-label="Currency"
                  value={form.currency}
                  onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value as PaymentCurrency }))}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm"
                >
                  {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="give-name" className="text-sm font-medium text-slate-700">Your name</label>
              <input
                id="give-name"
                value={form.donorName}
                onChange={(e) => setForm((f) => ({ ...f, donorName: e.target.value }))}
                placeholder="Name for the receipt"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                autoComplete="name"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="give-email" className="text-sm font-medium text-slate-700">Email for your receipt</label>
              <input
                id="give-email"
                type="email"
                value={form.donorEmail}
                onChange={(e) => setForm((f) => ({ ...f, donorEmail: e.target.value }))}
                placeholder="you@example.com"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                autoComplete="email"
              />
            </div>

            {isMobileMoneyProvider(form.provider) ? (
              <div className="space-y-1.5">
                <label htmlFor="give-phone" className="text-sm font-medium text-slate-700">Mobile money number</label>
                <input
                  id="give-phone"
                  inputMode="tel"
                  value={form.donorPhone}
                  onChange={(e) => setForm((f) => ({ ...f, donorPhone: e.target.value }))}
                  placeholder={form.provider === "mtn_momo" ? "+231 88 123 4567" : "+231 77 123 4567"}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  autoComplete="tel"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <span className="text-sm font-medium text-slate-700">Card payment</span>
                <p className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
                  Charged in USD in a secure Stripe checkout.
                </p>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.anonymous}
                onChange={(e) => setForm((f) => ({ ...f, anonymous: e.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#16803C] focus:ring-emerald-600"
              />
              <span>
                Give anonymously
                <span className="mt-0.5 block text-xs text-slate-500">Public records show “Anonymous donor”. We still need your name and email for the receipt.</span>
              </span>
            </label>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>
          )}

          <button
            type="button"
            onClick={goToCheckout}
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16803C] px-5 text-sm font-bold text-white transition hover:bg-emerald-800 sm:w-auto"
          >
            Review and pay
            {isMobileMoneyProvider(form.provider) ? <Smartphone className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
            <ArrowRight className="h-4 w-4" />
          </button>
          <p className="mt-2 text-xs text-slate-500">
            Next step: review your gift, then pay with {PAYMENT_PROVIDER_LABELS[form.provider]}.
          </p>
        </div>

        <div className="border-t border-slate-100 bg-[#f6f8f7] p-6 sm:p-8 lg:border-l lg:border-t-0">
          <h3 className="text-base font-semibold text-slate-900">Every gift is receipted</h3>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
            <li>• Pay in LRD from MTN or Orange Money, or by card in USD.</li>
            <li>• Choose the appeal your gift should support.</li>
            <li>• Your email receives the receipt once finance confirms the money.</li>
            <li>• Nothing leaves any account except the amount you approve.</li>
          </ul>
          <div className="mt-4 rounded-xl bg-white p-3">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#16803C]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Confirmed, then receipted
            </p>
            <p className="mt-1.5 text-xs leading-5 text-slate-600">
              A gift is never marked successful from the browser alone. The provider must confirm it, and the finance
              office then issues your receipt.
            </p>
          </div>
          <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">
            Africa of Hope only collects funds. Staff payments, salaries and other disbursements are handled separately
            in the WinAggregator dashboard and are never available from this website.
          </p>
        </div>
      </div>
    </div>
  );
}

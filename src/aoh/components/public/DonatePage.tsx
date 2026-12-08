import { useEffect, useMemo, useState } from "react";
import { ArrowRight, HeartHandshake, ShieldCheck, Smartphone } from "lucide-react";
import { PAYMENT_PROVIDER_LABELS, paymentsApi, type PaymentChannel } from "@/aoh/lib/payments";
import { donationsApi, type DonationCampaign } from "@/aoh/lib/donations";
import OnlineGivingPanel from "./OnlineGivingPanel";

/**
 * Published giving details, used until the live channels arrive (and whenever
 * the school has not configured any). Finance edits the real values in the
 * admin panel's Payment channels screen — no deploy needed.
 */
const FALLBACK_CHANNELS: PaymentChannel[] = [
  {
    id: "fallback-mtn-momo",
    provider: "mtn_momo",
    label: "MTN MoMo",
    accountName: "Shedrick K. Nungehn",
    accountNumber: "0776679963",
    instructions: "Send from any MTN Mobile Money wallet.",
    active: true,
    sort: 0,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-orange-money",
    provider: "orange_money",
    label: "Orange Money",
    accountName: "Shedrick K. Nungehn",
    accountNumber: "0888061379",
    instructions: "Send from any Orange Money wallet.",
    active: true,
    sort: 1,
    createdAt: "",
    updatedAt: "",
  },
];

const PROVIDER_ACCENT: Record<string, string> = {
  mtn_momo: "bg-amber-400 text-emerald-950",
  orange_money: "bg-orange-500 text-white",
};

export default function DonatePage({ onLogin }: { onLogin: () => void }) {
  const [channels, setChannels] = useState<PaymentChannel[]>(FALLBACK_CHANNELS);
  const [campaigns, setCampaigns] = useState<DonationCampaign[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let live = true;
    donationsApi
      .campaigns()
      .then((rows) => {
        if (live) setCampaigns(rows);
      })
      .catch(() => {
        /* Campaigns are optional: the form still accepts a purpose. */
      });
    paymentsApi
      .channels()
      .then((rows) => {
        if (!live) return;
        setChannels(rows);
        setStatus("ready");
      })
      .catch(() => {
        /* Keep the fallback only when the request fails. */
        if (live) setStatus("error");
      });
    return () => {
      live = false;
    };
  }, []);

  // The request succeeded with no active channels: finance has withdrawn every
  // account, so do not fall back to the published numbers.
  const noChannels = status === "ready" && channels.length === 0;

  const recipients = useMemo(
    () => Array.from(new Set(channels.map((channel) => channel.accountName.trim()).filter(Boolean))),
    [channels],
  );

  return (
    <section className="bg-[#f6f8f7] py-14 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">Giving</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-emerald-950 sm:text-4xl">Support Africa of Hope</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">
            Every gift keeps a learner in class. Give online with MTN Mobile Money, Orange Money or a card — no account
            or sign-up needed, and you get a receipt.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="overflow-hidden rounded-3xl bg-emerald-950 p-6 text-white shadow-xl sm:p-8">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-amber-300">
              <HeartHandshake className="h-4 w-4" aria-hidden="true" />
              Mobile money giving
            </p>

            {noChannels ? (
              <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
                <p className="text-base font-semibold text-white">No giving account is currently published</p>
                <p className="mt-2 text-sm leading-6 text-emerald-100">
                  Please contact the school office for the current MTN MoMo or Orange Money details before sending any
                  money.
                </p>
              </div>
            ) : (
              <>
                <h2 className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/80">Recipient</h2>
                <p className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {recipients.length > 0 ? recipients.join(" · ") : "Confirm with the school office"}
                </p>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {channels.map((channel) => (
                    <div key={channel.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                          PROVIDER_ACCENT[channel.provider] ?? "bg-white/15 text-white"
                        }`}
                      >
                        <Smartphone className="h-3 w-3" aria-hidden="true" />
                        {channel.label || PAYMENT_PROVIDER_LABELS[channel.provider]}
                      </span>
                      <p className="mt-3 select-all text-xl font-bold tabular-nums tracking-wide text-white">
                        {channel.accountNumber}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-emerald-100/80">
                        {channel.instructions || `Send to ${channel.accountName || "the recipient above"}.`}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="mt-6 text-sm leading-6 text-emerald-100">
                  These numbers belong to the recipient named above. Please check the name on your phone screen before
                  you confirm the transfer.
                </p>
              </>
            )}
          </div>

          <div className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm sm:p-8" id="give-now">
            <h2 className="text-xl font-bold text-emerald-950">{noChannels ? "Contact the school office" : "How to give"}</h2>
            <ol className={`mt-4 space-y-3 ${noChannels ? "hidden" : ""}`}>
              <li className="flex gap-3 text-sm leading-6 text-slate-700">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">1</span>
                <span>Open your MTN MoMo or Orange Money menu and choose Send Money.</span>
              </li>
              <li className="flex gap-3 text-sm leading-6 text-slate-700">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">2</span>
                <span>Enter the number for your network and confirm the recipient name shown here.</span>
              </li>
              <li className="flex gap-3 text-sm leading-6 text-slate-700">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">3</span>
                <span>Keep the transaction ID from your confirmation message and share it with the school office for your receipt.</span>
              </li>
            </ol>

            <div className="mt-6 rounded-2xl bg-emerald-50 p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-800">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Verified giving information
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                Only the mobile money accounts listed on this page are official. Online gifts go through the method
                you choose below and are confirmed by the provider before the finance office receipts them. Confirm
                anything different with the school office before sending money.
              </p>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={onLogin}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white transition hover:bg-emerald-900"
              >
                Student portal sign in
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                Students can sign in to access their account-specific fee and receipt information.
              </p>
            </div>
          </div>
        </div>

        <OnlineGivingPanel campaigns={campaigns} />
      </div>
    </section>
  );
}

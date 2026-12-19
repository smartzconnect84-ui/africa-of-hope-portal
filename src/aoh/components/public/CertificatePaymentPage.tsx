import { Link } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import {
  CRASH_COURSE_CERTIFICATE_FEES,
  CRASH_COURSE_CERTIFICATE_PAYMENT_URL,
} from "@/aoh/lib/certificatePayment";

const METHODS = [
  { label: "MTN MoMo", detail: "Mobile money", icon: Smartphone },
  { label: "Orange Money", detail: "Mobile money", icon: Smartphone },
  { label: "Card", detail: "Debit or credit card", icon: CreditCard },
];

/** Public checkout page for the Crash Course certificate fee. */
export default function CertificatePaymentPage() {
  const { state } = useApp();
  const phone = state.websiteSettings.contactPhone || state.settings.contactPhone || "+231 776 679 963";
  const email = state.websiteSettings.contactEmail || state.settings.contactEmail || "afrohope033@gmail.com";
  const phoneHref = phone.split("|")[0].replace(/[^+\d]/g, "");

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <section className="relative overflow-hidden border-b border-black bg-black py-14 text-white sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[#16803C]/40 blur-3xl"
        />
        <div className="relative mx-auto max-w-5xl px-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 transition hover:text-amber-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to home
          </Link>
          <p className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-black">
            <Award className="h-3.5 w-3.5" aria-hidden="true" /> Crash Course · Certificate fee
          </p>
          <h1 className="mt-4 max-w-3xl text-3xl font-bold leading-tight sm:text-4xl">
            Pay your Crash Course certificate fee
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/85 sm:text-base">
            Finished your 3–7 day Crash Course? Pay the certificate fee securely to receive your
            verifiable certificate. Payment is handled by WINLIBERIA Aggregator.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-10 sm:py-12">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                  Certificate fee
                </p>
                <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-3xl font-bold text-emerald-950">
                  <span>USD {CRASH_COURSE_CERTIFICATE_FEES.usd.toFixed(2)}</span>
                  <span className="text-base font-medium text-slate-400">or</span>
                  <span>LRD {CRASH_COURSE_CERTIFICATE_FEES.lrd.toFixed(2)}</span>
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  One certificate fee per Crash Course certificate. Choose USD or Liberian dollars
                  on the secure checkout page.
                </p>
              </div>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-[#16803C] ring-1 ring-emerald-900/10">
                <BadgeCheck className="h-6 w-6" aria-hidden="true" />
              </span>
            </div>

            <dl className="mt-6 grid gap-3 rounded-2xl bg-[#f6f8f7] p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Pay to</dt>
                <dd className="mt-1 font-semibold text-emerald-950">AFRICA OF HOPE INC.</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Secure checkout</dt>
                <dd className="mt-1 font-semibold text-emerald-950">WINLIBERIA Aggregator</dd>
              </div>
            </dl>

            <p className="mt-6 text-sm font-semibold text-emerald-950">Accepted payment methods</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {METHODS.map((method) => {
                const Icon = method.icon;
                return (
                  <div
                    key={method.label}
                    className="flex items-center gap-2.5 rounded-xl border border-emerald-900/10 bg-white px-3 py-3"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-emerald-950">{method.label}</span>
                      <span className="block text-[11px] text-slate-500">{method.detail}</span>
                    </span>
                  </div>
                );
              })}
            </div>

            <a
              href={CRASH_COURSE_CERTIFICATE_PAYMENT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16803C] px-5 py-3 text-center text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
            >
              Pay certificate fee securely
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16803C]" aria-hidden="true" />
              Secure checkout opens in a new tab on WINLIBERIA Aggregator. Enter your details and pay
              there. This site does not collect card or mobile money details.
            </p>
          </div>

          <div className="space-y-4">
            <div className="rounded-3xl border border-emerald-900/10 bg-white p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-emerald-950">
                <CheckCircle2 className="h-5 w-5 text-[#16803C]" aria-hidden="true" /> Before you pay
              </h2>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#16803C]" aria-hidden="true" />
                  Confirm that you completed your Crash Course.
                </li>
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#16803C]" aria-hidden="true" />
                  Use your full name exactly as you want it on your certificate.
                </li>
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#16803C]" aria-hidden="true" />
                  Keep your payment receipt and reference number.
                </li>
              </ul>
            </div>

            <div className="rounded-3xl bg-emerald-950 p-6 text-white">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <BadgeCheck className="h-5 w-5 text-amber-400" aria-hidden="true" /> After you pay
              </h2>
              <p className="mt-3 text-sm leading-6 text-white/85">
                Send your payment receipt or reference number to the school office. We will confirm
                your payment and process your certificate.
              </p>
              <div className="mt-4 space-y-2 text-sm">
                <a href={`tel:${phoneHref}`} className="flex items-center gap-2 font-semibold text-amber-300 hover:text-amber-200">
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" /> {phone}
                </a>
                <a href={`mailto:${email}`} className="flex items-center gap-2 break-all font-semibold text-amber-300 hover:text-amber-200">
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" /> {email}
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
              If the checkout page does not open, contact the school office before sending money to
              any other account.
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-emerald-800">
          <Link to="/" className="inline-flex items-center gap-1.5 hover:text-emerald-950">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Home
          </Link>
          <Link to="/verify" className="inline-flex items-center gap-1.5 hover:text-emerald-950">
            Verify a certificate <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}

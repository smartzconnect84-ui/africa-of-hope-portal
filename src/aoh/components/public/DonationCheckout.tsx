import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, XCircle2, HeartHandshake, HandHeart } from "lucide-react";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Button } from "@/aoh/components/ui/button";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";

type Provider = "mtn_momo" | "orange_money";

const PROVIDER_LABEL: Record<Provider, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
};

function normalizeMsisdn(input: string): string | null {
  let digits = input.trim().replace(/\s|\(|\)|\-/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("231")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return /^\d{9}$/.test(digits) ? digits : null;
}

interface DonationFormState {
  donorName: string;
  donorEmail: string;
  donorPhone: string;
  amount: number;
  purpose: string;
  provider: Provider;
  idempotencyKey: string;
  busy: boolean;
  error: string | null;
  done: boolean;
  reference: string | null;
}

export default function DonationCheckout({ onClose }: { onClose: () => void }) {
  const { state } = useApp();
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearPollingInterval = () => {
    if (pollingIntervalRef.current !== null) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearPollingInterval();
    };
  }, []);

  const [form, setForm] = useState<DonationFormState>({
    donorName: "",
    donorEmail: "",
    donorPhone: "",
    amount: 1000,
    purpose: "General donation",
    provider: "mtn_momo",
    idempotencyKey: "",
    busy: false,
    error: null,
    done: false,
    reference: null,
  });

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForm((prev) => ({ ...prev, busy: true, error: null }));
    const msisdn = normalizeMsisdn(form.donorPhone);
    if (!msisdn)
      return setForm((prev) => ({ ...prev, busy: false, error: "Enter a valid Liberian phone number." }));
    const payload = {
      action: "initiate" as const,
      donorName: form.donorName,
      donorEmail: form.donorEmail,
      donorPhone: msisdn,
      anonymous: false,
      purpose: form.purpose,
      amount: form.amount,
      currency: "LRD",
      provider: form.provider,
      idempotencyKey: form.idempotencyKey || `donation-${Date.now()}`,
    };
    try {
      const resp = await fetch(
        `${state.websiteSettings?.apiBase ?? "https://gatnzfjpuokopqyksqoy.supabase.co"}/functions/v1/winaggregator-donations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = (await resp.json()) as { reference?: string; donation?: { reference?: string }; error?: string } | null;
      if (!resp.ok || data?.error) {
        const msg = data?.error ?? `Provider error (${resp.status})`;
        return setForm((prev) => ({ ...prev, busy: false, error: msg }));
      }
      const reference = data?.donation?.reference ?? data?.reference ?? payload.idempotencyKey ?? "";
      setForm((prev) => ({ ...prev, reference }));
      // Clear any existing polling interval before starting a new one.
      clearPollingInterval();
      // Keep polling until the payment reaches a terminal state.
      let attempts = 0;
      pollingIntervalRef.current = setInterval(async () => {
        attempts++;
        const statusResp = await fetch(
          `${state.websiteSettings?.apiBase ?? "https://gatnzfjpuokopqyksqoy.supabase.co"}/functions/v1/winaggregator-donations`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "status", reference }),
          }
        );
        const statusData = (await statusResp.json()) as {
          ok: boolean;
          donation?: {
            state?: string;
            providerStatus?: string;
            providerError?: string;
            confirmed?: boolean;
            rejected?: boolean;
          };
          error?: string;
        };
        if (!statusData.ok || !statusData.donation) return;
        const donation = statusData.donation;
        const stateValue = String(donation.state ?? "").toLowerCase();
        const providerStatus = String(donation.providerStatus ?? "").toUpperCase();
        const isTerminal =
          stateValue === "successful" ||
          stateValue === "failed" ||
          donation.confirmed === true ||
          donation.rejected === true ||
          ["FAILED", "EXPIRED", "CANCELED", "CANCELLED"].includes(providerStatus);
        if (!isTerminal) {
          setForm((prev) => ({ ...prev, busy: true }));
          return;
        }
        clearPollingInterval();
        if (
          stateValue === "successful" ||
          donation.confirmed === true ||
          providerStatus === "SUCCEEDED" ||
          providerStatus === "SUCCESSFUL"
        ) {
          setForm((prev) => ({ ...prev, busy: false, done: true }));
          toast.success("Donation recorded — thank you!");
          onClose();
        } else {
          setForm((prev) => ({
            ...prev,
            busy: false,
            error: donation.providerError || "Donation failed. Please try again.",
          }));
          toast.error("Donation failed. Please try again.");
        }
      }, 2000);
      setTimeout(() => clearPollingInterval(), 120000);
    } catch (err: any) {
      setForm((prev) => ({ ...prev, busy: false, error: err.message ?? "Network error" }));
    }
  };

  if (form.done) {
    return (
      <motion.div
        className="border rounded-xl p-6 bg-emerald-50 text-center"
        transition={{ duration: 0.3 }}
      >
        <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto mb-4" />
        <h3 className="text-xl font-semibold">Thank you!</h3>
        <p className="text-base text-slate-600">
          Your donation has been recorded. Our team will be in touch.
        </p>
        <Button onClick={onClose} variant="outline">
          Close
        </Button>
      </motion.div>
    );
  }

  return (
    <motion.section
      className="max-w-2xl mx-auto p-6 bg-white rounded-xl shadow-md"
      transition={{ duration: 0.3 }}
    >
      <h2 className="text-2xl font-bold text-slate-800 mb-4">Donate Now</h2>
      {form.error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs font-medium text-rose-700 mb-4">
          {form.error}
        </p>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="donor-name">Full name (as on receipt)</Label>
          <Input
            id="donor-name"
            name="donorName"
            value={form.donorName}
            onChange={handleChange}
            placeholder="e.g. John Doe"
            autoComplete="name"
            required
          />
        </div>
        <div>
          <Label htmlFor="donor-email">Email address</Label>
          <Input
            id="donor-email"
            name="donorEmail"
            type="email"
            value={form.donorEmail}
            onChange={handleChange}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />
        </div>
        <div>
          <Label htmlFor="donor-phone">Phone / WhatsApp (Liberia)</Label>
          <Input
            id="donor-phone"
            name="donorPhone"
            value={form.donorPhone}
            onChange={handleChange}
            placeholder="+231 77 000 0000"
            autoComplete="tel"
            required
          />
          <p className="text-sm text-slate-500">
            Enter a Liberian mobile number (e.g. +231 77 000 0000).
          </p>
        </div>
        <div>
          <Label htmlFor="donation-amount">Amount (LRD)</Label>
          <Input
            id="donation-amount"
            name="amount"
            type="number"
            value={form.amount}
            onChange={handleChange}
            min="1000"
            step="1000"
            placeholder="1000"
            required
          />
          <p className="text-sm text-slate-500">
            Minimum LRD 1,000. Amount is in local currency minor units.
          </p>
        </div>
        <div>
          <Label>Purpose</Label>
          <select
            name="purpose"
            value={form.purpose}
            onChange={handleChange}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:outline-none focus:ring-emerald-500 focus:border-emerald-500"
          >
            <option value="General donation">General donation</option>
            <option value="Project donation">Project donation</option>
            <option value="Scholarship">Scholarship</option>
          </select>
        </div>
        <div>
          <Label>Provider</Label>
          <select
            name="provider"
            value={form.provider}
            onChange={handleChange}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:outline-none focus:ring-emerald-500 focus:border-emerald-500"
          >
            <option value="mtn_momo">MTN MoMo</option>
            <option value="orange_money">Orange Money</option>
          </select>
        </div>
        <Button type="submit" disabled={form.busy} className="w-full">
          {form.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Pay Now"}
        </Button>
      </form>
      {form.error && (
        <p role="alert" className="mt-3 text-sm text-rose-600">
          {form.error}
        </p>
      )}
    </motion.section>
  );
}
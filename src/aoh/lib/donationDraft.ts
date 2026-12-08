import type { PaymentCurrency, PaymentProvider } from "./payments.ts";

/**
 * The donor's choices, carried from /donate to /donate/checkout for review.
 * Session storage only: no card data, no credentials, and nothing here starts
 * a payment on its own.
 */
export interface DonationDraft {
  donorName: string;
  donorEmail: string;
  donorPhone: string;
  anonymous: boolean;
  campaignSlug: string;
  campaignTitle: string;
  purpose: string;
  amount: number;
  currency: PaymentCurrency;
  provider: PaymentProvider;
}

const KEY = "aoh-donation-draft";

export function saveDonationDraft(draft: DonationDraft): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadDonationDraft(): DonationDraft | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DonationDraft> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.purpose || !(Number(parsed.amount) >= 1)) return null;
    return {
      donorName: String(parsed.donorName ?? ""),
      donorEmail: String(parsed.donorEmail ?? ""),
      donorPhone: String(parsed.donorPhone ?? ""),
      anonymous: parsed.anonymous === true,
      campaignSlug: String(parsed.campaignSlug ?? ""),
      campaignTitle: String(parsed.campaignTitle ?? ""),
      purpose: String(parsed.purpose),
      amount: Number(parsed.amount),
      currency: (parsed.currency === "USD" ? "USD" : "LRD") as PaymentCurrency,
      provider: (["mtn_momo", "orange_money", "stripe"].includes(String(parsed.provider))
        ? parsed.provider
        : "mtn_momo") as PaymentProvider,
    };
  } catch {
    return null;
  }
}

export function clearDonationDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* sessionStorage may be blocked */
  }
}

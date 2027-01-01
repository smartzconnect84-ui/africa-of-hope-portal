import { supabase } from "@/aoh/integrations/supabase/client";

export type TotpFactor = {
  id: string;
  status: "verified" | "unverified";
  friendlyName: string;
  createdAt: string;
};

export type Assurance = {
  currentLevel: string | null;
  nextLevel: string | null;
  methods: string[];
};

/** Staff and admin roles must use a second step once they enroll one. */
export function mfaRequiredForRole(role?: string | null): boolean {
  return !!role && role !== "Student" && role !== "Parent/Guardian";
}

function mapFactor(raw: { id: string; status?: string; friendly_name?: string; created_at?: string }): TotpFactor {
  return {
    id: raw.id,
    status: raw.status === "verified" ? "verified" : "unverified",
    friendlyName: raw.friendly_name || "Authenticator app",
    createdAt: raw.created_at || "",
  };
}

export async function listTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const all = data?.all ?? [];
  return all.filter((factor) => factor.factor_type === "totp").map((factor) => mapFactor(factor));
}

export async function getAssurance(): Promise<Assurance> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  const methods = (data?.currentAuthenticationMethods ?? []).map((method) =>
    typeof method === "string" ? method : method.method,
  );
  return {
    currentLevel: data?.currentLevel ?? null,
    nextLevel: data?.nextLevel ?? null,
    methods,
  };
}

export async function enrollTotp(friendlyName: string): Promise<{ factorId: string; qrCode: string; secret: string }> {
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName });
  if (error) throw error;
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function verifyTotp(factorId: string, code: string) {
  const clean = code.replace(/\s+/g, "");
  const { data, error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
  if (error) throw error;
  return data;
}

export async function unenrollFactor(factorId: string) {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

export async function sessionSecurityInfo(): Promise<{
  lastSignInAt: string | null;
  expiresAt: number | null;
}> {
  const { data } = await supabase.auth.getSession();
  return {
    lastSignInAt: data.session?.user.last_sign_in_at ?? null,
    expiresAt: data.session?.expires_at ?? null,
  };
}

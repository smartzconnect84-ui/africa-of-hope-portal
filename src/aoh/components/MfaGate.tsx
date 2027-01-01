import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { getAssurance, listTotpFactors, mfaRequiredForRole, verifyTotp, type TotpFactor } from "@/aoh/lib/mfa";
import { logActivity } from "@/aoh/lib/activityLog";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";

/**
 * Blocks the portal for staff accounts that have turned on two-factor sign-in
 * until the current session reaches aal2. The database has_permission gate
 * also refuses staff permissions on an aal1 session.
 */
export default function MfaGate({ children }: { children: ReactNode }) {
  const { currentUser, logout, refresh } = useApp();
  const userId = currentUser?.id ?? "";
  const role = currentUser?.role ?? null;
  const email = currentUser?.email ?? "";
  const [status, setStatus] = useState<"checking" | "ok" | "challenge">("checking");
  const [factor, setFactor] = useState<TotpFactor | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    if (!userId || !mfaRequiredForRole(role)) {
      setStatus("ok");
      return;
    }
    setStatus("checking");
    setError("");
    try {
      const [assurance, factors] = await Promise.all([getAssurance(), listTotpFactors()]);
      const verified = factors.find((item) => item.status === "verified");
      if (!verified || assurance.currentLevel === "aal2") {
        setStatus("ok");
        return;
      }
      setFactor(verified);
      setStatus("challenge");
    } catch (err) {
      // Do not lock staff out when the check cannot run. The database gate
      // still requires aal2 before any staff permission is granted.
      console.warn("Two-factor status unavailable", err);
      setStatus("ok");
    }
  }, [userId, role]);

  useEffect(() => {
    void check();
  }, [check]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!factor) return;
    if (!/^\d{6}$/.test(code.replace(/\s+/g, ""))) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await verifyTotp(factor.id, code);
      void logActivity("mfa_verified", "session", userId, "Completed two-factor verification");
      setCode("");
      setStatus("ok");
      toast.success("Two-factor verification complete.");
      await refresh(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err ?? "");
      setError(/invalid|incorrect|code/i.test(message)
        ? "That code is not correct or has expired. Try the newest code from your app."
        : message || "Could not verify the code. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (status === "ok") return <>{children}</>;

  if (status === "checking") {
    return (
      <div role="status" aria-live="polite" className="grid min-h-[100dvh] place-items-center bg-[#f7f3e8] p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Checking two-factor sign-in…
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-[#f7f3e8] p-4">
      <form onSubmit={submit} noValidate className="w-full max-w-md rounded-3xl border-2 border-[#D4AF37] bg-white p-6 shadow-xl">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
          <ShieldCheck className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-center text-xl font-bold text-emerald-950">Two-factor verification</h1>
        <p className="mt-2 text-center text-sm leading-6 text-slate-600">
          Enter the 6-digit code from your authenticator app to finish signing in as{" "}
          <span className="font-semibold text-slate-800">{email}</span>.
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </p>
        )}
        <label htmlFor="mfa-gate-code" className="mt-4 block text-sm font-medium text-slate-700">
          Verification code
        </label>
        <Input
          id="mfa-gate-code"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/[^\d\s]/g, "").slice(0, 7))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          autoFocus
          className="mt-1.5 h-12 text-center text-lg tracking-[0.4em]"
        />
        <Button type="submit" disabled={busy} className="mt-4 h-11 w-full rounded-xl bg-emerald-700 text-white hover:bg-emerald-800">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {busy ? "Verifying…" : "Verify and continue"}
        </Button>
        <button
          type="button"
          onClick={logout}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
        </button>
      </form>
    </div>
  );
}

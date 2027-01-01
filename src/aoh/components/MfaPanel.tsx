import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Clipboard, Loader2, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import type { User } from "@/aoh/types";
import { cn } from "@/aoh/lib/utils";
import {
  enrollTotp,
  getAssurance,
  listTotpFactors,
  mfaRequiredForRole,
  sessionSecurityInfo,
  unenrollFactor,
  verifyTotp,
  type TotpFactor,
} from "@/aoh/lib/mfa";
import { logActivity } from "@/aoh/lib/activityLog";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/aoh/components/ui/alert-dialog";
import { panelClass } from "./Navigation";

type Enrollment = { factorId: string; qrCode: string; secret: string };

/** Two-factor authenticator enrollment for staff and admin accounts. */
export default function MfaPanel({ user }: { user: User }) {
  const isStaff = mfaRequiredForRole(user.role);
  const [loading, setLoading] = useState(isStaff);
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<TotpFactor | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [session, setSession] = useState<{ lastSignInAt: string | null; expiresAt: number | null }>({
    lastSignInAt: null,
    expiresAt: null,
  });

  const load = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    setError("");
    try {
      const [list, assurance, info] = await Promise.all([listTotpFactors(), getAssurance(), sessionSecurityInfo()]);
      setFactors(list);
      setLevel(assurance.currentLevel);
      setSession(info);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load two-factor status.");
    } finally {
      setLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isStaff) return null;

  const verified = factors.find((factor) => factor.status === "verified");

  const startEnroll = async () => {
    setBusy(true);
    setError("");
    try {
      // Clear any abandoned unverified factor so the new QR code is the only one.
      for (const factor of factors.filter((item) => item.status === "unverified")) {
        try {
          await unenrollFactor(factor.id);
        } catch {
          /* ignore an already removed factor */
        }
      }
      const next = await enrollTotp("Africa of Hope portal");
      setEnrollment(next);
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start two-factor setup.");
    } finally {
      setBusy(false);
    }
  };

  const cancelEnroll = async () => {
    if (enrollment) {
      try {
        await unenrollFactor(enrollment.factorId);
      } catch {
        /* ignore */
      }
    }
    setEnrollment(null);
    setCode("");
    setError("");
    void load();
  };

  const verifyEnrollment = async (event: FormEvent) => {
    event.preventDefault();
    if (!enrollment) return;
    if (!/^\d{6}$/.test(code.replace(/\s+/g, ""))) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await verifyTotp(enrollment.factorId, code);
      void logActivity("mfa_enrolled", "security", enrollment.factorId, "Turned on two-factor sign-in");
      setEnrollment(null);
      setCode("");
      toast.success("Two-factor sign-in is on.");
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setError(/invalid|incorrect|code/i.test(message)
        ? "That code is not correct. Check that your phone clock is correct and use the newest code."
        : message || "Could not verify the code.");
    } finally {
      setBusy(false);
    }
  };

  const removeFactor = async () => {
    if (!confirmRemove) return;
    setBusy(true);
    setError("");
    try {
      await unenrollFactor(confirmRemove.id);
      void logActivity("mfa_removed", "security", confirmRemove.id, "Turned off two-factor sign-in");
      toast.success("Two-factor sign-in is off.");
      setConfirmRemove(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove two-factor sign-in.");
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async () => {
    if (!enrollment) return;
    try {
      await navigator.clipboard.writeText(enrollment.secret);
      toast.success("Setup key copied.");
    } catch {
      toast.info("Select the setup key and copy it manually.");
    }
  };

  return (
    <section className={cn(panelClass, "space-y-4 p-5 sm:p-6")} aria-label="Two-factor sign-in">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
          <Smartphone className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-slate-900">Two-factor sign-in</h3>
          <p className="mt-0.5 text-sm leading-6 text-slate-500">
            Add a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy) to
            protect this staff account. When it is on, each new sign-in asks for the code.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Checking two-factor status…
        </p>
      ) : enrollment ? (
        <form onSubmit={verifyEnrollment} className="space-y-4 rounded-2xl border border-emerald-900/10 bg-emerald-50/40 p-4">
          <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
            <img src={enrollment.qrCode} alt="QR code for the authenticator app" className="mx-auto h-36 w-36 rounded-xl border bg-white p-2" />
            <div className="space-y-2 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">1. Scan this QR code</p>
              <p className="text-xs leading-5 text-slate-600">Open your authenticator app, choose “Add account”, then scan the code.</p>
              <p className="pt-1 font-semibold text-slate-900">Or enter this setup key</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded-lg bg-white px-2 py-1 font-mono text-xs text-slate-800 ring-1 ring-slate-200">{enrollment.secret}</code>
                <Button type="button" size="sm" variant="outline" onClick={() => void copySecret()}>
                  <Clipboard className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Copy
                </Button>
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="mfa-setup-code" className="text-sm font-medium text-slate-700">2. Enter the 6-digit code shown in the app</label>
            <Input
              id="mfa-setup-code"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/[^\d\s]/g, "").slice(0, 7))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className="mt-1.5 h-11 max-w-[180px] text-center text-lg tracking-[0.3em]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} className="bg-emerald-700 text-white hover:bg-emerald-800">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {busy ? "Checking…" : "Verify and turn on"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void cancelEnroll()}>
              Cancel
            </Button>
          </div>
        </form>
      ) : verified ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">On</span>
            <span>· {verified.friendlyName}</span>
            {verified.createdAt && <span className="text-emerald-700">· added {new Date(verified.createdAt).toLocaleDateString()}</span>}
          </div>
          <p className="text-xs leading-5 text-slate-500">
            This session is {level === "aal2" ? "verified with two-factor" : "waiting for its two-factor code"}.
          </p>
          <Button type="button" variant="outline" disabled={busy} className="border-rose-200 text-rose-700 hover:bg-rose-50" onClick={() => setConfirmRemove(verified)}>
            Remove two-factor
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Two-factor sign-in is not set up for this account yet.</p>
          <Button type="button" disabled={busy} onClick={() => void startEnroll()} className="bg-emerald-700 text-white hover:bg-emerald-800">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
            {busy ? "Preparing…" : "Set up authenticator app"}
          </Button>
        </div>
      )}

      <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
        <p className="font-semibold text-slate-700">Current session</p>
        <p>
          Last sign-in: {session.lastSignInAt ? new Date(session.lastSignInAt).toLocaleString() : "—"}
          {session.expiresAt ? ` · Session ends: ${new Date(session.expiresAt * 1000).toLocaleString()}` : ""}
        </p>
        <p className="mt-1">Keep your authenticator app and this account password separate. If you lose the app, ask a Super Admin to reset your account.</p>
      </div>

      <AlertDialog open={Boolean(confirmRemove)} onOpenChange={(open) => !open && setConfirmRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove two-factor sign-in?</AlertDialogTitle>
            <AlertDialogDescription>
              Your account will use only the password again. You can set up the authenticator app again at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it on</AlertDialogCancel>
            <AlertDialogAction className="bg-rose-600 hover:bg-rose-700" onClick={() => void removeFactor()}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Loader2, Search, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { panelClass } from "./Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  formatLongDate, verifyPublicReportCard, type PublicReportCardVerification,
} from "@/aoh/lib/gradeManagement";

/**
 * Public report-card verification. Returns only authenticity and basic
 * non-sensitive programme/period information — never scores, remarks,
 * attendance, student ID, or other private academic data.
 */
export default function ReportCardVerification({
  initialReportId = "",
  initialCode = "",
}: {
  initialReportId?: string;
  initialCode?: string;
}) {
  const [reportId, setReportId] = useState(initialReportId);
  const [code, setCode] = useState(initialCode);
  const [result, setResult] = useState<PublicReportCardVerification | null>(null);
  const [checkedReportId, setCheckedReportId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const verify = async (suppliedReportId?: string, suppliedCode?: string) => {
    const id = (suppliedReportId ?? reportId).trim();
    const supplied = (suppliedCode ?? code).trim();
    if (!id || !supplied) {
      setError("Enter both the Report ID and the Verification Code printed on the report card.");
      return;
    }
    if (busy) return;
    const current = ++requestId.current;
    setError("");
    setResult(null);
    setCheckedReportId(id);
    setBusy(true);
    try {
      const data = await verifyPublicReportCard(id, supplied);
      if (requestId.current === current) setResult(data);
    } catch (err) {
      if (requestId.current === current) {
        setError(err instanceof Error ? err.message : "Report card verification failed. Try again.");
      }
    } finally {
      if (requestId.current === current) setBusy(false);
    }
  };

  useEffect(() => {
    if (initialReportId && initialCode) {
      setReportId(initialReportId);
      setCode(initialCode);
      void verify(initialReportId, initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReportId, initialCode]);

  const status = result?.status ?? "";
  const notFound = result && status === "not_found";

  return (
    <section className={cn(panelClass, "p-5 sm:p-6")} aria-label="Verify a report card">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-800/10">
          <FileText className="h-5 w-5 text-emerald-800" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-900">Verify a student report card</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Enter the Report ID and Verification Code printed on an official AFRICA OF HOPE report card. This check confirms authenticity without showing scores, remarks, or other private academic information.
          </p>
        </div>
      </div>

      <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="verify-report-id">Report ID</Label>
          <Input
            id="verify-report-id"
            value={reportId}
            onChange={(event) => { setReportId(event.target.value.toUpperCase()); setResult(null); setError(""); }}
            placeholder="AOH-RPT-2027-000001"
            maxLength={60}
            className="font-mono text-sm"
          />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="verify-report-code">Verification Code</Label>
          <Input
            id="verify-report-code"
            value={code}
            onChange={(event) => { setCode(event.target.value.toUpperCase()); setResult(null); setError(""); }}
            placeholder="10-character code"
            maxLength={20}
            className="font-mono text-sm uppercase"
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          className="bg-emerald-700 hover:bg-emerald-800"
          disabled={busy || !reportId.trim() || !code.trim()}
          onClick={() => void verify()}
        >
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Search className="mr-1.5 h-4 w-4" />}
          {busy ? "Checking…" : "Verify report card"}
        </Button>
        <p className="text-[11px] text-slate-500">Both values must match the same official record.</p>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      {result && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4" role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className={cn(
                "grid h-9 w-9 place-items-center rounded-xl",
                status === "issued" ? "bg-emerald-100" : status === "superseded" ? "bg-amber-100" : "bg-rose-100",
              )}>
                {status === "issued" ? <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                  : status === "superseded" || status === "not_issued" ? <AlertTriangle className="h-5 w-5 text-amber-700" />
                    : <XCircle className="h-5 w-5 text-rose-600" />}
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {status === "issued" && "Authentic official report card"}
                  {status === "superseded" && "Authentic, but superseded"}
                  {status === "revoked" && "Report card revoked"}
                  {status === "not_issued" && "Report card is not yet issued"}
                  {notFound && "No matching report card record"}
                </p>
                <p className="text-[11px] text-slate-500">
                  {status === "issued" && "This report card is current and issued in the institutional register."}
                  {status === "superseded" && "A newer official report card replaced this version. Treat this copy as a historical record."}
                  {status === "revoked" && "This report card was revoked. Contact the registrar for details."}
                  {status === "not_issued" && "A pending, unsigned, or unapproved report card is not official. Ask the registrar for the issued copy."}
                  {notFound && "The Report ID and Verification Code do not match any record. Check both values and try again."}
                </p>
              </div>
            </div>
            <span className={cn(
              "rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase",
              status === "issued" ? "bg-emerald-100 text-emerald-800" : status === "superseded" || status === "not_issued" ? "bg-amber-100 text-amber-900" : "bg-rose-100 text-rose-700",
            )}>
              {status.replace(/_/g, " ")}
            </span>
          </div>

          {result.authentic && (
            <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-white p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Report ID</dt>
                <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-slate-800">{result.report_id}</dd>
              </div>
              <div className="rounded-lg bg-white p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Programme</dt>
                <dd className="mt-0.5 break-words text-xs font-semibold text-slate-800">{result.programme_title || "—"}</dd>
              </div>
              <div className="rounded-lg bg-white p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session / Period</dt>
                <dd className="mt-0.5 break-words text-xs font-semibold text-slate-800">
                  {[result.session_name, result.period_name].filter(Boolean).join(" · ") || "—"}
                </dd>
              </div>
              <div className="rounded-lg bg-white p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Date Issued</dt>
                <dd className="mt-0.5 text-xs font-semibold text-slate-800">{result.issue_date ? formatLongDate(result.issue_date) : "—"}</dd>
              </div>
            </dl>
          )}

          {status === "superseded" && result.superseded_by_report_id && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Current report card ID: <span className="font-mono font-bold">{result.superseded_by_report_id}</span>. Ask the student or registrar for the current copy.
            </p>
          )}
        </div>
      )}

      <p className="mt-4 flex items-start gap-1.5 text-[11px] text-slate-500">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Only Report ID, verification status, programme, session/period, version, and issue date are shown. Private scores, remarks, attendance, and student details are never returned by public verification.
      </p>
    </section>
  );
}

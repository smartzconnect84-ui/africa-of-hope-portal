import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award, Download, ExternalLink, FileText, Loader2, Printer, RefreshCw, ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { Button } from "@/aoh/components/ui/button";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  REPORT_CARD_STATUS_LABELS, formatLongDate, getMyReportCards, reportVerificationUrl,
  type ReportCardRecord,
} from "@/aoh/lib/gradeManagement";
import { downloadReportCardPdf } from "@/aoh/lib/reportCardPdf";
import ReportCardDocument, { printReportCardElement, reportCardBranding } from "./ReportCardDocument";

export default function StudentReportCards() {
  const { state } = useApp();
  const [cards, setCards] = useState<ReportCardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await getMyReportCards();
      setCards(rows);
      setSelectedId((prev) => {
        if (prev && rows.some((card) => card.id === prev)) return prev;
        return rows.find((card) => card.status === "issued")?.id ?? rows[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your report cards.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selected = useMemo(
    () => (selectedId ? cards.find((card) => card.id === selectedId) ?? null : null),
    [cards, selectedId],
  );

  const downloadPdf = async (report: ReportCardRecord) => {
    setDownloadingId(report.id);
    try {
      await downloadReportCardPdf(report, {
        websiteSettings: state.websiteSettings,
        logoUrl: state.websiteSettings.logoUrl,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not build your report card PDF.");
    } finally {
      setDownloadingId(null);
    }
  };

  const printReport = (report: ReportCardRecord) => {
    const ok = printReportCardElement("student-report-card-print", `Report card ${report.report_id}`);
    if (!ok) toast.error("Allow pop-ups in your browser to print your report card.");
  };

  const verifyReport = (report: ReportCardRecord) => {
    const branding = reportCardBranding(report, state.websiteSettings);
    window.open(reportVerificationUrl(report, branding), "_blank", "noopener,noreferrer");
  };

  if (loading) {
    return <div className="grid min-h-[30vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>;
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="MY GRADES & REPORT CARDS"
        subtitle="Your approved and issued official results, component scores, instructor remarks, attendance/progress where recorded, and previous report cards."
        action={<Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>}
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      {cards.length === 0 ? (
        <EmptyState
          icon={Award}
          title="No official report cards issued yet"
          hint="Pending, unapproved, and unsigned results are kept private. Your report card will appear here after your grade sheet is approved, all three signatures are complete, and administration authorizes issuance."
        />
      ) : (
        <>
          <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="My report cards">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Official Report Cards</h3>
                <p className="text-xs text-slate-500">
                  Only your issued report cards (and older superseded versions kept for history) are shown. Pending cards are never visible here.
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                {cards.length} report card version{cards.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedId(card.id)}
                  className={cn(
                    "min-w-0 rounded-xl border p-3 text-left transition",
                    selectedId === card.id
                      ? "border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700/20"
                      : "border-slate-200 bg-white hover:bg-slate-50",
                  )}
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-xs font-bold text-slate-900">
                        {card.student_snapshot?.session_name} · {card.student_snapshot?.period_name}
                      </p>
                      <p className="mt-0.5 break-words text-[11px] text-slate-500">
                        {card.student_snapshot?.programme_title}
                      </p>
                    </div>
                    <span className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase",
                      card.status === "issued" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                    )}>
                      {REPORT_CARD_STATUS_LABELS[card.status]}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    <span>Total: <strong>{Number(card.total_score).toFixed(2).replace(/\.00$/, "")}/100</strong></span>
                    <span>{Number(card.percentage).toFixed(1)}%</span>
                    <span className="font-bold text-[#0F5F2E]">Grade {card.final_grade || "—"}</span>
                  </div>
                  <p className="mt-1.5 break-all font-mono text-[10px] text-slate-400">{card.report_id}</p>
                  <p className="text-[10px] text-slate-500">
                    {card.issue_date ? `Issued ${formatLongDate(card.issue_date)}` : "Not issued"} · Version {card.version}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {selected && (
            <>
              <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Selected report card actions">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words text-base font-bold text-slate-900">
                        {selected.student_snapshot?.programme_title}
                      </h3>
                      <span className={cn(
                        "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                        selected.status === "issued" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                      )}>
                        {REPORT_CARD_STATUS_LABELS[selected.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-xs text-slate-500">
                      {selected.student_snapshot?.student_name} · {selected.student_snapshot?.session_name} · {selected.student_snapshot?.period_name} · Report ID {selected.report_id}
                    </p>
                    <p className="mt-0.5 break-words text-[11px] text-slate-500">
                      Verification Code: <span className="font-mono font-semibold text-slate-700">{selected.verification_code}</span>
                      {selected.issue_date ? ` · Issued ${formatLongDate(selected.issue_date)}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      className="bg-emerald-700 hover:bg-emerald-800"
                      size="sm"
                      disabled={downloadingId === selected.id}
                      onClick={() => void downloadPdf(selected)}
                    >
                      {downloadingId === selected.id ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />} Download PDF
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => printReport(selected)}>
                      <Printer className="mr-1.5 h-3.5 w-3.5" /> Print
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => verifyReport(selected)}>
                      <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Verify authenticity <ExternalLink className="ml-1 h-3 w-3" />
                    </Button>
                  </div>
                </div>
                {selected.status === "superseded" && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    This version was superseded by a newer official report card. You can still view it for your records. Reason: {selected.correction_reason || "see the registrar for details"}.
                  </div>
                )}
                {selected.correction_reason && selected.status === "issued" && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    This official report card is a corrected version. Reason for correction: {selected.correction_reason}
                  </div>
                )}
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <FileText className="h-3.5 w-3.5" /> The PDF is built from your stored report-card data and includes your component scores, remarks, attendance/progress where recorded, three signatures, report ID, verification code, and QR link.
                </p>
              </section>

              <div className="min-w-0">
                <ReportCardDocument
                  report={selected}
                  websiteSettings={state.websiteSettings}
                  logoUrl={state.websiteSettings.logoUrl}
                  id="student-report-card-print"
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

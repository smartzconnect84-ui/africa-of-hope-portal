import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, Download, FileSignature, History, Loader2, Pencil, Printer,
  RefreshCw, Search, Send, ShieldCheck, Upload, X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/aoh/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  REPORT_CARD_STATUS_LABELS, SIGNATURE_AREAS, canSignArea, formatDateTime, formatLongDate,
  issueReportCard, listReportCards, reportVerificationUrl, signReportCard, supersedeReportCard,
  uploadReportCardPdf,
  type ReportCardRecord, type ReportCardStatus, type SignatureRoleKey,
} from "@/aoh/lib/gradeManagement";
import { downloadReportCardPdf, reportCardPdfBytes } from "@/aoh/lib/reportCardPdf";
import ReportCardDocument, { printReportCardElement, reportCardBranding } from "./ReportCardDocument";

function reportTone(status: ReportCardStatus): string {
  switch (status) {
    case "pending_signatures": return "bg-amber-100 text-amber-900";
    case "issued": return "bg-emerald-100 text-emerald-800";
    case "superseded": return "bg-slate-200 text-slate-700";
    case "revoked": return "bg-rose-100 text-rose-800";
  }
}

function ReportStatusBadge({ status }: { status: ReportCardStatus }) {
  return (
    <span className={cn("inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold", reportTone(status))}>
      {REPORT_CARD_STATUS_LABELS[status]}
    </span>
  );
}

function signedCount(report: ReportCardRecord): number {
  return (report.signatures ?? []).filter((signature) => signature.status === "signed" && signature.signed_at).length;
}

function signatureAreaLabel(roleKey: SignatureRoleKey): string {
  return SIGNATURE_AREAS.find((area) => area.key === roleKey)?.label ?? roleKey;
}

function eventLabel(action: string): string {
  return action.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function AdminReportCards() {
  const { state, currentUser } = useApp();
  const { can } = usePermissions();
  const canIssue = can("grades.issue");

  const [cards, setCards] = useState<ReportCardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [programFilter, setProgramFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [signingRole, setSigningRole] = useState<SignatureRoleKey | null>(null);
  const [signMethod, setSignMethod] = useState<"digital" | "upload">("digital");
  const [signData, setSignData] = useState("");
  const [signFileName, setSignFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [correctOpen, setCorrectOpen] = useState(false);
  const [correctReason, setCorrectReason] = useState("");
  const [correctScores, setCorrectScores] = useState<Record<string, string>>({});
  const [correctRemarks, setCorrectRemarks] = useState({
    observations: "", strengths: "", improvement_areas: "", recommendations: "", class_remarks: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setCards(await listReportCards());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load report cards.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const programs = useMemo(
    () => Array.from(new Map(cards.map((card) => [card.program_id, card.student_snapshot?.programme_title ?? "Programme"])).entries()),
    [cards],
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return cards.filter((card) => {
      if (statusFilter !== "all" && card.status !== statusFilter) return false;
      if (programFilter !== "all" && card.program_id !== programFilter) return false;
      if (term) {
        const haystack = [
          card.student_snapshot?.student_name ?? "",
          card.student_snapshot?.student_number ?? "",
          card.report_id,
          card.verification_code,
          card.student_snapshot?.cohort_name ?? "",
          card.student_snapshot?.session_name ?? "",
          card.student_snapshot?.period_name ?? "",
        ].join(" ").toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [cards, statusFilter, programFilter, query]);

  const selected = selectedId ? cards.find((card) => card.id === selectedId) ?? null : null;

  const openSignDialog = (roleKey: SignatureRoleKey) => {
    setSigningRole(roleKey);
    setSignMethod("digital");
    setSignData("");
    setSignFileName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSignatureFile = (file: File | null) => {
    if (!file) { setSignData(""); setSignFileName(""); return; }
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      toast.error("Upload a PNG, JPEG, or WebP signature image.");
      return;
    }
    if (file.size > 500 * 1024) {
      toast.error("The signature image must be 500 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(result)) {
        toast.error("Could not read that signature image.");
        return;
      }
      setSignData(result);
      setSignFileName(file.name);
    };
    reader.onerror = () => toast.error("Could not read that signature image.");
    reader.readAsDataURL(file);
  };

  const saveSignature = async () => {
    if (!selected || !signingRole) return;
    if (signMethod === "upload" && !signData) {
      toast.error("Upload a signature image first.");
      return;
    }
    setBusyAction(`sign-${signingRole}`);
    try {
      await signReportCard({
        reportId: selected.id,
        roleKey: signingRole,
        method: signMethod,
        signatureData: signMethod === "upload" ? signData : "",
      });
      toast.success(`${signatureAreaLabel(signingRole)} recorded.`);
      setSigningRole(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the signature.");
    } finally {
      setBusyAction("");
    }
  };

  const issueSelected = async () => {
    if (!selected) return;
    if (signedCount(selected) < 3) {
      toast.error("All three required signatures must be completed before issuance.");
      return;
    }
    setBusyAction("issue");
    try {
      const bytes = await reportCardPdfBytes(selected, {
        websiteSettings: state.websiteSettings,
        logoUrl: state.websiteSettings.logoUrl,
      });
      const path = await uploadReportCardPdf(selected.id, bytes);
      await issueReportCard(selected.id, path);
      toast.success("Official report card issued. The student was notified and the email with PDF attachment was queued.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not issue the report card.");
    } finally {
      setBusyAction("");
    }
  };

  const downloadPdf = async (report: ReportCardRecord) => {
    setDownloadingId(report.id);
    try {
      await downloadReportCardPdf(report, {
        websiteSettings: state.websiteSettings,
        logoUrl: state.websiteSettings.logoUrl,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not build the report card PDF.");
    } finally {
      setDownloadingId(null);
    }
  };

  const openCorrection = () => {
    if (!selected) return;
    setCorrectReason("");
    setCorrectScores(Object.fromEntries((selected.scores_snapshot ?? []).map((row) => [
      row.key, row.score === null || row.score === undefined ? "" : String(row.score),
    ])));
    setCorrectRemarks({
      observations: selected.remarks_snapshot?.observations ?? "",
      strengths: selected.remarks_snapshot?.strengths ?? "",
      improvement_areas: selected.remarks_snapshot?.improvement_areas ?? "",
      recommendations: selected.remarks_snapshot?.recommendations ?? "",
      class_remarks: selected.class_remarks ?? "",
    });
    setCorrectOpen(true);
  };

  const saveCorrection = async () => {
    if (!selected) return;
    if (correctReason.trim().length < 5) {
      toast.error("Give a clear reason for correcting this report card.");
      return;
    }
    for (const row of selected.scores_snapshot ?? []) {
      const raw = (correctScores[row.key] ?? "").trim();
      if (raw === "") continue;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > Number(row.max_points)) {
        toast.error(`${row.name} must be between 0 and ${row.max_points}.`);
        return;
      }
    }
    setBusyAction("correct");
    try {
      const revised = await supersedeReportCard({
        reportId: selected.id,
        reason: correctReason.trim(),
        scores: correctScores,
        remarks: correctRemarks,
      });
      toast.success("Corrected version created. The previous report card is preserved as superseded and needs three new signatures before issuance.");
      setCorrectOpen(false);
      await load();
      setSelectedId(revised.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the corrected report card.");
    } finally {
      setBusyAction("");
    }
  };

  const verifySelected = () => {
    if (!selected) return;
    const branding = reportCardBranding(selected, state.websiteSettings);
    window.open(reportVerificationUrl(selected, branding), "_blank", "noopener,noreferrer");
  };

  const printSelected = () => {
    if (!selected) return;
    const ok = printReportCardElement("admin-report-card-print", `Report card ${selected.report_id}`);
    if (!ok) toast.error("Allow pop-ups to print the report card.");
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Official Report Cards"
        subtitle="Review report cards, manage the three required signatures, authorize issuance, download or print official cards, and supersede issued results through an audited correction."
        action={<Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>}
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Report card filters">
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-1.5">
            <Label>Status</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {(["pending_signatures", "issued", "superseded", "revoked"] as ReportCardStatus[]).map((status) => (
                  <SelectItem key={status} value={status}>{REPORT_CARD_STATUS_LABELS[status]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Programme</Label>
            <Select value={programFilter} onValueChange={setProgramFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All programmes</SelectItem>
                {programs.map(([id, title]) => <SelectItem key={id} value={id}>{title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5 sm:col-span-2">
            <Label htmlFor="report-card-search">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="report-card-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Student, student ID, report ID, cohort, session, or period"
                className="pl-8"
              />
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">{filtered.length} of {cards.length} report card version(s) match the filters.</p>
      </section>

      {loading ? (
        <div className="grid min-h-[25vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>
      ) : cards.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title="No report cards generated yet"
          hint="Approve a grade sheet in Gradebooks & Submissions, then generate official report cards. They will wait here for the three signatures and authorized issuance."
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title="No report cards match these filters" hint="Clear a filter or search for another student." />
      ) : (
        <div className="space-y-2">
          {filtered.map((card) => {
            const signed = signedCount(card);
            return (
              <article key={card.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="break-words text-sm font-bold text-slate-900">{card.student_snapshot?.student_name ?? "Student"}</h4>
                    <ReportStatusBadge status={card.status} />
                    {card.version > 1 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">v{card.version}</span>}
                    <span className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                      signed === 3 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
                    )}>
                      <FileSignature className="h-3 w-3" /> {signed}/3 signatures
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-[11px] text-slate-500">
                    {card.student_snapshot?.programme_title} · {card.student_snapshot?.cohort_name} · {card.student_snapshot?.session_name} · {card.student_snapshot?.period_name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {card.report_id} · {Number(card.percentage).toFixed(1)}% · Grade {card.final_grade || "—"} · {card.result_status}
                    {card.issue_date ? ` · Issued ${formatLongDate(card.issue_date)}` : ""}
                  </p>
                  {card.supersedes_id && <p className="text-[11px] font-medium text-amber-800">Corrected version — replaces an earlier issued report card.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSelectedId(card.id)}>
                    Review &amp; Sign
                  </Button>
                  {(card.status === "issued" || card.status === "superseded") && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={downloadingId === card.id}
                      onClick={() => void downloadPdf(card)}
                    >
                      {downloadingId === card.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1 h-3.5 w-3.5" />} PDF
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={!!selectedId} onOpenChange={(open) => { if (!open) { setSelectedId(null); setCorrectOpen(false); } }}>
        <DialogContent className="max-h-[95dvh] w-[calc(100%-0.75rem)] max-w-6xl overflow-y-auto p-3 sm:p-5">
          <DialogHeader>
            <DialogTitle>Report card review &amp; authorization</DialogTitle>
            <DialogDescription>
              {selected ? `${selected.report_id} · ${selected.student_snapshot?.student_name ?? "Student"} · ${REPORT_CARD_STATUS_LABELS[selected.status]}` : "Report card"}
            </DialogDescription>
          </DialogHeader>

          {selected && (
            <div className="space-y-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ReportStatusBadge status={selected.status} />
                    <span className="text-xs text-slate-500">Version {selected.version}</span>
                    <span className="text-xs text-slate-500">Verification code {selected.verification_code}</span>
                  </div>
                  <p className="mt-0.5 break-words text-xs text-slate-600">
                    {selected.student_snapshot?.programme_title} · {selected.student_snapshot?.session_name} · {selected.student_snapshot?.period_name}
                    {selected.issue_date ? ` · Issued ${formatLongDate(selected.issue_date)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(selected.status === "issued" || selected.status === "superseded") && (
                    <>
                      <Button variant="outline" size="sm" disabled={downloadingId === selected.id} onClick={() => void downloadPdf(selected)}>
                        {downloadingId === selected.id ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />} Download PDF
                      </Button>
                      <Button variant="outline" size="sm" onClick={printSelected}><Printer className="mr-1.5 h-3.5 w-3.5" /> Print</Button>
                      <Button variant="outline" size="sm" onClick={verifySelected}><ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Verify page</Button>
                    </>
                  )}
                  {selected.status === "issued" && canIssue && (
                    <Button variant="outline" size="sm" className="text-amber-800" onClick={openCorrection}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" /> Correct / Supersede
                    </Button>
                  )}
                </div>
              </div>

              {selected.status === "pending_signatures" && (
                <section className="rounded-xl border border-emerald-900/15 bg-white p-3 sm:p-4" aria-label="Signature authorization">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Three-Signature Authorization</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Each area must be signed by an authorized person. A pending area is never shown as signed. The report card becomes official only after all three signatures and admin-authorized issuance.
                      </p>
                    </div>
                    <span className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                      signedCount(selected) === 3 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
                    )}>
                      {signedCount(selected)} of 3 signed
                    </span>
                  </div>
                  <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
                    {SIGNATURE_AREAS.map((area) => {
                      const signature = (selected.signatures ?? []).find((item) => item.role_key === area.key);
                      const signed = signature?.status === "signed" && !!signature.signed_at;
                      const allowed = canSignArea(currentUser?.role, can, area.key);
                      return (
                        <div key={area.key} className={cn(
                          "min-w-0 rounded-lg border p-3",
                          signed ? "border-emerald-200 bg-emerald-50/40" : "border-amber-200 bg-amber-50/40",
                        )}>
                          <p className="text-[11px] font-bold text-slate-900">{area.label}</p>
                          <div className="mt-2 flex min-h-14 items-center justify-center overflow-hidden rounded-md border border-dashed border-slate-200 bg-white p-1.5">
                            {signed && signature?.signature_method === "upload" && signature.signature_data ? (
                              <img src={signature.signature_data} alt={`Signature of ${signature.signer_name ?? "signer"}`} className="max-h-14 max-w-full object-contain" />
                            ) : signed ? (
                              <span className="break-words text-center text-sm font-semibold italic text-slate-800">{signature?.signer_name ?? "Signed"}</span>
                            ) : (
                              <span className="text-[11px] italic text-amber-800">Pending signature</span>
                            )}
                          </div>
                          {signed ? (
                            <div className="mt-2 text-[11px] text-slate-600">
                              <p className="break-words font-bold text-slate-900">{signature?.signer_name}</p>
                              <p className="break-words">{signature?.signer_title || "Authorized signer"}</p>
                              <p>{formatDateTime(signature?.signed_at)}</p>
                              <p className="text-[10px] font-semibold text-[#A9822A]">
                                {signature?.signature_method === "upload" ? "Handwritten signature uploaded" : "Signed digitally"}
                              </p>
                            </div>
                          ) : (
                            <div className="mt-2 space-y-2">
                              <p className="text-[10px] text-amber-800">
                                {allowed ? "You are authorized to sign this area." : "Waiting for an authorized signer."}
                              </p>
                              <Button
                                size="sm"
                                className="w-full bg-emerald-700 hover:bg-emerald-800"
                                disabled={!allowed || !!busyAction || selected.status !== "pending_signatures"}
                                onClick={() => openSignDialog(area.key)}
                              >
                                <FileSignature className="mr-1.5 h-3.5 w-3.5" /> Sign this area
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {selected.status === "pending_signatures" && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900">Authorize official issuance</p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {signedCount(selected) < 3
                            ? "All three signatures must be completed first."
                            : "Issuance publishes the report card to the student, queues the notification, and sends the report card PDF by email."}
                        </p>
                      </div>
                      {canIssue ? (
                        <Button
                          className="bg-[#16803C] hover:bg-[#0F5F2E]"
                          disabled={signedCount(selected) < 3 || !!busyAction}
                          onClick={() => void issueSelected()}
                        >
                          {busyAction === "issue" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                          {busyAction === "issue" ? "Issuing…" : "Authorize & Issue Report Card"}
                        </Button>
                      ) : (
                        <p className="text-[11px] font-semibold text-slate-500">Your role cannot authorize issuance.</p>
                      )}
                    </div>
                  )}
                </section>
              )}

              {selected.status === "issued" && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Official report card issued</p>
                    <p className="mt-0.5 text-xs">
                      Issued on {formatLongDate(selected.issue_date)}. It is visible on the student dashboard and all three signatures are preserved on the record.
                    </p>
                  </div>
                </div>
              )}

              {selected.status === "superseded" && (
                <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  <History className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="text-xs">
                    This version was superseded and is preserved for history. It is not the current official report card. Reason: {selected.correction_reason || "see audit history"}.
                  </p>
                </div>
              )}

              {selected.correction_reason && selected.status === "pending_signatures" && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <span className="font-bold">Correction reason:</span> {selected.correction_reason}
                </div>
              )}

              <ReportCardDocument
                report={selected}
                websiteSettings={state.websiteSettings}
                logoUrl={state.websiteSettings.logoUrl}
                id="admin-report-card-print"
              />

              {selected.events?.length > 0 && (
                <details className="rounded-xl border border-slate-200 bg-white p-3">
                  <summary className="cursor-pointer text-xs font-bold text-slate-700">Report card audit history ({selected.events.length})</summary>
                  <div className="mt-2 space-y-1.5">
                    {selected.events.map((event) => (
                      <p key={event.id} className="break-words text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{eventLabel(event.action)}</span> by {event.actor_name || "System"} ({event.actor_role || "—"}) · {formatDateTime(event.created_at)}
                        {event.note ? ` · ${event.note}` : ""}
                      </p>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!signingRole} onOpenChange={(open) => { if (!open) setSigningRole(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Sign report card area</DialogTitle>
            <DialogDescription>
              {signingRole ? signatureAreaLabel(signingRole) : ""} — {selected?.student_snapshot?.student_name ?? "Student"} ({selected?.report_id})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Signature method</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSignMethod("digital")}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold",
                    signMethod === "digital" ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-600",
                  )}
                >
                  <FileSignature className="h-4 w-4" /> Digital signature
                </button>
                <button
                  type="button"
                  onClick={() => setSignMethod("upload")}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold",
                    signMethod === "upload" ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-600",
                  )}
                >
                  <Upload className="h-4 w-4" /> Upload handwritten signature
                </button>
              </div>
            </div>

            {signMethod === "digital" ? (
              <div className="rounded-lg border border-emerald-900/10 bg-emerald-50/50 p-3 text-xs text-slate-700">
                <p>Signing as <strong>{currentUser?.name}</strong>{currentUser?.title ? `, ${currentUser.title}` : ""}.</p>
                <p className="mt-1">A digital signature records your account identity, title, role, signature method, and the exact date and time. It does not draw or invent a signature image.</p>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="signature-file">Signature image (PNG, JPEG, or WebP, max 500 KB)</Label>
                <Input
                  id="signature-file"
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => handleSignatureFile(event.target.files?.[0] ?? null)}
                />
                {signData && (
                  <div className="relative rounded-lg border border-slate-200 bg-white p-3">
                    <img src={signData} alt="Uploaded handwritten signature preview" className="mx-auto max-h-24 max-w-full object-contain" />
                    <button
                      type="button"
                      aria-label="Remove uploaded signature"
                      onClick={() => { setSignData(""); setSignFileName(""); if (fileInputRef.current) fileInputRef.current.value = ""; }}
                      className="absolute right-2 top-2 rounded-full bg-white p-1 text-slate-500 shadow-sm hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <p className="mt-1 truncate text-center text-[10px] text-slate-500">{signFileName}</p>
                  </div>
                )}
              </div>
            )}

            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              By signing, you confirm that you are authorized to sign this area and that the signature is yours. This action is recorded permanently and cannot be silently changed.
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setSigningRole(null)} disabled={!!busyAction}>Cancel</Button>
            <Button
              className="bg-emerald-700 hover:bg-emerald-800"
              disabled={!!busyAction || (signMethod === "upload" && !signData)}
              onClick={() => void saveSignature()}
            >
              {busyAction.startsWith("sign-") ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileSignature className="mr-1.5 h-4 w-4" />}
              Sign this area
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={correctOpen} onOpenChange={(open) => { if (!open) setCorrectOpen(false); }}>
        <DialogContent className="max-h-[94dvh] w-[calc(100%-0.75rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Correct / supersede issued report card</DialogTitle>
            <DialogDescription>
              This creates a new version pending three new signatures. The original issued report card is preserved forever as superseded, and the new version becomes official only after signatures and issuance.
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Correcting <strong>{selected.report_id}</strong> for <strong>{selected.student_snapshot?.student_name}</strong>. Current status: {REPORT_CARD_STATUS_LABELS[selected.status]}.
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="correction-reason">Reason for correction (required)</Label>
                <Textarea id="correction-reason" rows={3} value={correctReason} onChange={(event) => setCorrectReason(event.target.value)} placeholder="Explain why the issued result needs correction." maxLength={1000} />
              </div>
              <section aria-label="Corrected component scores">
                <h3 className="mb-2 text-sm font-bold text-slate-900">Component Scores</h3>
                <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                  {(selected.scores_snapshot ?? []).map((row) => (
                    <label key={row.key} className="min-w-0 rounded-lg border border-slate-200 p-2.5">
                      <span className="block break-words text-xs font-semibold text-slate-700">{row.name} <span className="font-normal text-slate-400">/ {row.max_points}</span></span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        max={row.max_points}
                        value={correctScores[row.key] ?? ""}
                        onChange={(event) => setCorrectScores((prev) => ({ ...prev, [row.key]: event.target.value }))}
                        className="mt-1 h-8 text-sm"
                      />
                    </label>
                  ))}
                </div>
              </section>
              <section aria-label="Corrected remarks">
                <h3 className="mb-2 text-sm font-bold text-slate-900">Instructor Remarks</h3>
                <div className="space-y-2">
                  {([
                    ["observations", "Observations"],
                    ["strengths", "Strengths"],
                    ["improvement_areas", "Areas to Improve"],
                    ["recommendations", "Recommendations"],
                    ["class_remarks", "Class Remarks"],
                  ] as const).map(([field, label]) => (
                    <div key={field} className="space-y-1">
                      <Label htmlFor={`correction-${field}`} className="text-xs">{label}</Label>
                      <Textarea
                        id={`correction-${field}`}
                        rows={2}
                        value={correctRemarks[field]}
                        onChange={(event) => setCorrectRemarks((prev) => ({ ...prev, [field]: event.target.value }))}
                        maxLength={1500}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setCorrectOpen(false)} disabled={busyAction === "correct"}>Cancel</Button>
            <Button className="bg-amber-700 hover:bg-amber-800" disabled={busyAction === "correct" || correctReason.trim().length < 5} onClick={() => void saveCorrection()}>
              {busyAction === "correct" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <AlertTriangle className="mr-1.5 h-4 w-4" />}
              Create corrected version
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/aoh/integrations/supabase/client";
import { toast } from "sonner";
import {
  Award, Printer, Plus, Check, X, Search, Clock, Download, FileDown,
  FileSpreadsheet, Loader2, ShieldX, AlertTriangle, MoreHorizontal, Trash2,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { usePermission } from "../hooks/usePermission";
import type { Certificate, CertificateOverrides } from "../types";
import { Button } from "@/aoh/components/ui/button";
import { Badge } from "@/aoh/components/ui/badge";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/aoh/components/ui/dropdown-menu";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/aoh/components/ui/select";
import { EmptyState, Reveal, SectionHeader, StatCard, panelClass } from "./Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  downloadCertificateRegisterPdf, downloadCertificatesCsv, type CertificateLookup,
} from "@/aoh/lib/certificateDownloads";
import { downloadCertificatePdf, downloadCertificatesPdfBatch, viewFor } from "@/aoh/lib/certificatePdf";
import { certificateViewFor, formatCertificateDate } from "@/aoh/lib/certificateBrand";
import CertificateDocument, { printCertificateElement } from "@/aoh/components/certificate/CertificateDocument";
import CertificateSettingsEditor from "@/aoh/components/certificate/CertificateSettingsEditor";
import { CERTIFICATE_TYPES } from "@/aoh/lib/certificateBrand";
import { normalizeCertificateSerial, serialFromLocation } from "@/aoh/lib/verifyCertificate";
import ReportCardVerification from "./ReportCardVerification";

const HONORS = ["Pass", "Merit", "Distinction"];

const statusPill = (status: string) => (
  <span
    className={cn(
      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
      status === "Valid"
        ? "bg-emerald-100 text-emerald-800"
        : status === "Pending Approval"
          ? "bg-amber-100 text-amber-900"
          : "bg-rose-100 text-rose-700",
    )}
  >
    {status}
  </span>
);

export function CertificateStudio() {
  const { state, currentUser, issueCertificate, approveCertificate, revokeCertificate, deleteRevokedCertificates } = useApp();
  const canManage = usePermission("certificates.manage");
  const role = currentUser?.role;
  // Revocation/deletion roles are re-checked by the database.
  const isAdministrator = role === "Super Admin" || role === "School Admin" || role === "CEO" || role === "Founder";
  const isCeoApprover = canManage && (role === "Super Admin" || role === "CEO" || role === "Founder");
  const isDirectorApprover = canManage && role === "Director of Education";
  const isDirectIssuer = role === "Super Admin" || role === "CEO" || role === "Founder" || role === "Director of Education";
  const [studentId, setStudentId] = useState("");
  const [programId, setProgramId] = useState("");
  const [honors, setHonors] = useState("Pass");
  const [certificateType, setCertificateType] = useState<string>(CERTIFICATE_TYPES[0]);
  const [completionDate, setCompletionDate] = useState("");
  // Per-certificate text edits made when issuing. Blank fields use the auto text.
  const [holderName, setHolderName] = useState("");
  const [certTitle, setCertTitle] = useState("");
  const [awardTitle, setAwardTitle] = useState("");
  const [durationText, setDurationText] = useState("");
  const [wording, setWording] = useState("");
  const [query, setQuery] = useState("");
  const [designOpen, setDesignOpen] = useState(false);
  const [draftPreview, setDraftPreview] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Certificate | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeError, setRevokeError] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Every active account can hold a certificate: students first, then staff roles.
  const students = state.users
    .filter((u) => u.status === "Active")
    .sort((a, b) => Number(b.role === "Student") - Number(a.role === "Student") || a.name.localeCompare(b.name));
  const certs = canManage
    ? state.certificates
    : state.certificates.filter((c) => c.studentId === currentUser?.id);
  const myCerts = state.certificates.filter((c) => c.studentId === currentUser?.id);

  const lookup: CertificateLookup = {
    users: state.users,
    programs: state.programs,
    academyName: state.websiteSettings.academyName || state.settings.academyName || "AFRICA OF HOPE",
    academicYear: state.settings.academicYear,
  };

  const viewOf = (cert: Certificate) =>
    viewFor(
      cert,
      state.users.find((u) => u.id === cert.studentId),
      state.programs.find((p) => p.id === cert.programId),
      state.websiteSettings,
    );

  const selectedStudent = students.find((s) => s.id === studentId);
  // Every active programme is selectable for any chosen account, whether or not
  // the applicant applied for it.
  const eligiblePrograms = selectedStudent ? state.programs : [];
  const selectedProgram = eligiblePrograms.find((p) => p.id === programId);
  const draftOverrides: CertificateOverrides = {
    holderName: holderName.trim() || undefined,
    title: certTitle.trim() || undefined,
    awardTitle: awardTitle.trim() || undefined,
    duration: durationText.trim() || undefined,
    completionWording: wording.trim() || undefined,
  };
  const draftCert = {
    serial: "AOH-CERT-PREVIEW",
    issueDate: new Date().toISOString().slice(0, 10),
    honors,
    grade: "",
    status: "Valid" as const,
    certificateType,
    completionDate: completionDate || undefined,
  };
  const draftAutoView = selectedStudent && selectedProgram
    ? certificateViewFor(draftCert, selectedStudent, selectedProgram, state.websiteSettings)
    : null;
  const draftView = selectedStudent && selectedProgram
    ? certificateViewFor({ ...draftCert, overrides: draftOverrides }, selectedStudent, selectedProgram, state.websiteSettings)
    : null;

  const issue = async () => {
    if (!studentId || !programId) {
      toast.error("Select an account and a programme before issuing");
      return;
    }
    setIssuing(true);
    try {
      const cert = await issueCertificate(
        studentId,
        programId,
        honors,
        certificateType,
        completionDate || undefined,
        draftOverrides,
      );
      toast.success(cert.status === "Pending Approval"
        ? `Certificate ${cert.serial} submitted for CEO and Director of Education approval`
        : `Certificate ${cert.serial} issued and released to the student portal`);
      setStudentId("");
      setProgramId("");
      setCompletionDate("");
      setHolderName("");
      setCertTitle("");
      setAwardTitle("");
      setDurationText("");
      setWording("");
      setPreview(cert.status === "Valid" ? cert.id : null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setIssuing(false);
    }
  };

  const approve = async (cert: Certificate) => {
    setApprovingId(cert.id);
    try {
      const updated = await approveCertificate(cert.id);
      toast.success(updated.status === "Valid"
        ? `Certificate ${updated.serial} approved and released to the student portal`
        : `Approval recorded for ${updated.serial}. ${isDirectorApprover ? "Waiting for CEO-side approval." : "Waiting for Director of Education approval."}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setApprovingId(null);
    }
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setRevokeError("");
    try {
      const updated = await revokeCertificate(revokeTarget.id, revokeReason);
      toast.success(`Certificate ${updated.serial} revoked`);
      setRevokeTarget(null);
      setRevokeReason("");
    } catch (err) {
      setRevokeError(err instanceof Error ? err.message : String(err));
    } finally {
      setRevoking(false);
    }
  };

  const revokedCerts = certs.filter((c) => c.status === "Revoked");
  const pendingCerts = certs.filter((c) => c.status === "Pending Approval");

  /** Permanently removes revoked records only; valid certificates must be revoked first. */
  const deleteRevoked = async (rows: Certificate[]) => {
    const targets = rows.filter((c) => c.status === "Revoked");
    if (!targets.length) return;
    const message = targets.length === 1
      ? `Delete revoked certificate ${targets[0].serial}? This cannot be undone.`
      : `Delete all ${targets.length} revoked certificates? This cannot be undone.`;
    if (!window.confirm(message)) return;
    setDeleting(true);
    try {
      const count = await deleteRevokedCertificates(targets.map((c) => c.id));
      if (!count) throw new Error("Nothing was deleted. Your account may not have permission to delete certificates.");
      toast.success(`${count} revoked certificate${count === 1 ? "" : "s"} deleted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the certificate.");
    } finally {
      setDeleting(false);
    }
  };

  const downloadPdf = async (cert: Certificate) => {
    if (cert.status === "Pending Approval") {
      toast.info("This certificate is waiting for approval and cannot be downloaded yet.");
      return;
    }
    if (cert.status !== "Valid") {
      toast.error("Revoked certificates cannot be downloaded as certificates.");
      return;
    }
    try {
      await downloadCertificatePdf(viewOf(cert));
      toast.success(`PDF certificate ${cert.serial} downloaded.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The PDF could not be generated. Try printing the certificate instead.");
    }
  };

  const downloadBatch = async () => {
    const valid = (canManage ? certs : myCerts).filter((c) => c.status === "Valid");
    if (!valid.length) {
      toast.info("There are no valid certificates to download yet.");
      return;
    }
    try {
      const count = await downloadCertificatesPdfBatch(valid.map(viewOf));
      toast.success(`${count} certificate${count === 1 ? "" : "s"} downloaded as one PDF.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The batch PDF could not be generated.");
    }
  };

  const printCert = (cert: Certificate) => {
    if (cert.status === "Pending Approval") {
      toast.info("This certificate is waiting for approval and cannot be printed yet.");
      return;
    }
    if (cert.status !== "Valid") {
      toast.error("Revoked certificates cannot be printed as certificates.");
      return;
    }
    if (!printCertificateElement(`certificate-${cert.serial}`, `Certificate ${cert.serial}`)) {
      toast.error("Allow pop-ups to print this certificate.");
    }
  };

  const visibleCerts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return certs;
    return certs.filter((c) => {
      const holder = state.users.find((u) => u.id === c.studentId);
      const program = state.programs.find((p) => p.id === c.programId);
      return [c.serial, c.issueDate, c.status, holder?.name ?? "", program?.title ?? "", program?.courseNumber ?? ""]
        .some((value) => value.toLowerCase().includes(q));
    });
  }, [certs, query, state.users, state.programs]);

  const downloadRows = (rows: Certificate[], format: "csv" | "pdf") => {
    if (!rows.length) {
      toast.info("There are no certificate records to export yet.");
      return;
    }
    try {
      const count = format === "csv"
        ? downloadCertificatesCsv(rows, lookup)
        : downloadCertificateRegisterPdf(rows, lookup);
      toast.success(`${count} certificate record${count === 1 ? "" : "s"} exported as ${format.toUpperCase()}.`);
    } catch {
      toast.error(`The ${format.toUpperCase()} export failed. Try again or use another format.`);
    }
  };

  const downloadSingle = (cert: Certificate) => {
    downloadCertificatesCsv([cert], lookup, `certificate-${cert.serial}.csv`);
    toast.success(`CSV record for ${cert.serial} downloaded.`);
  };

  const previewCert = certs.find((c) => c.id === preview) ?? null;
  const previewStudent = previewCert ? state.users.find((u) => u.id === previewCert.studentId) : null;
  const previewProgram = previewCert ? state.programs.find((p) => p.id === previewCert.programId) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader
          title="Certificate Studio"
          subtitle={canManage ? "Issue accredited credentials, revoke invalid ones and export the register" : "Your earned credentials, downloads and printable certificates"}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => downloadRows(canManage ? certs : myCerts, "csv")}>
            <FileSpreadsheet className="mr-1.5 h-4 w-4" /> CSV
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => downloadRows(canManage ? certs : myCerts, "pdf")}>
            <FileDown className="mr-1.5 h-4 w-4" /> {canManage ? "Register PDF" : "PDF list"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Award} label="Certificates issued" value={certs.length} />
        <StatCard icon={Check} label="Valid credentials" value={certs.filter((c) => c.status === "Valid").length} tone="emerald" />
        <StatCard icon={Clock} label="Pending approval" value={pendingCerts.length} tone="amber" />
        <StatCard icon={X} label="Revoked" value={certs.filter((c) => c.status === "Revoked").length} tone="amber" />
      </div>

      {canManage && (
        <Reveal className={cn(panelClass, "p-5")}>
          <SectionHeader title="Issue a certificate" subtitle="The register assigns the certificate ID; existing records keep theirs" />
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Account / holder</Label>
              <Select value={studentId} onValueChange={(v) => { setStudentId(v); setProgramId(""); setHolderName(""); setWording(""); setAwardTitle(""); setDurationText(""); }}>
                <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                <SelectContent>
                  {students.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name} · {s.role}</SelectItem>))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-500">All active user accounts are listed.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Programme</Label>
              <Select value={programId} onValueChange={(v) => { setProgramId(v); setWording(""); setAwardTitle(""); setDurationText(""); }} disabled={!selectedStudent}>
                <SelectTrigger><SelectValue placeholder={selectedStudent ? "Select programme" : "Pick an account first"} /></SelectTrigger>
                <SelectContent>
                  {eligiblePrograms.map((p) => (<SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Certificate type</Label>
              <Select value={certificateType} onValueChange={setCertificateType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CERTIFICATE_TYPES.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-500">A diploma needs administrator authority.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Award class</Label>
              <Select value={honors} onValueChange={setHonors}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {HONORS.map((h) => (<SelectItem key={h} value={h}>{h}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-completion-date">Completion date</Label>
              <Input
                id="cert-completion-date"
                type="date"
                value={completionDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setCompletionDate(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">Leave blank to use today.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-holder-name">Name on certificate</Label>
              <Input
                id="cert-holder-name"
                value={holderName}
                placeholder={selectedStudent?.name || "From the selected account"}
                onChange={(e) => setHolderName(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">Leave blank to print the account name.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-title">Title on certificate</Label>
              <Input
                id="cert-title"
                value={certTitle}
                placeholder={certificateType}
                onChange={(e) => setCertTitle(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">Leave blank to print the certificate type above.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-award">Award name on certificate</Label>
              <Input
                id="cert-award"
                value={awardTitle}
                placeholder={draftAutoView?.awardTitle || "Generated from the programme"}
                onChange={(e) => setAwardTitle(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">Leave blank to use the course-based award name.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-duration">Course duration on certificate</Label>
              <Input
                id="cert-duration"
                value={durationText}
                placeholder={draftAutoView?.durationDisplay || "From the programme"}
                onChange={(e) => setDurationText(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">For example: 13 Weeks. Leave blank to use the programme duration.</p>
            </div>
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="cert-wording">Completion wording on certificate</Label>
              <textarea
                id="cert-wording"
                value={wording}
                rows={3}
                placeholder={draftAutoView?.completionWording || "Generated completion sentence for this course"}
                onChange={(e) => setWording(e.target.value)}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
              <p className="text-[11px] text-slate-500">
                Leave blank to use the studio wording. You can also use tokens: {"{course}"}, {"{award}"}, {"{duration}"}, {"{weeks}"},{" "}
                {"{institution}"}, {"{parent}"}, {"{type}"}, {"{honors}"}.
              </p>
            </div>
            <div className="flex items-end">
              <Button onClick={issue} disabled={issuing} className="w-full bg-emerald-700 hover:bg-emerald-800">
                {issuing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}
                {issuing ? "Issuing…" : "Issue certificate"}
              </Button>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            {isDirectIssuer
              ? "Your role can issue certificates directly; new certificates are valid and reach the student portal immediately."
              : "Certificates you issue go to the CEO and Director of Education for approval. Both must approve before the student can view or download the certificate."}{" "}
            Issuing again for the same holder and programme returns the existing record — that is the authorised reissue path and it never changes a serial. Issuing is confirmed by the database register. If the certificate service is not deployed yet, the error explains what is missing — nothing is saved locally as a stand-in.
          </p>
          {draftView && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-800">
                  Preview before issuing: {selectedStudent?.name} · {draftView.awardTitle}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => setDraftPreview((v) => !v)}>
                  <Printer className="mr-1.5 h-3.5 w-3.5" /> {draftPreview ? "Hide preview" : "Show certificate preview"}
                </Button>
              </div>
              {draftPreview && (
                <div className="mt-3 max-h-[76vh] overflow-auto rounded-xl border border-amber-200/70 bg-white p-2">
                  <CertificateDocument view={draftView} />
                </div>
              )}
            </div>
          )}
        </Reveal>
      )}

      {canManage && (
        <Reveal className={cn(panelClass, "p-5")}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <SectionHeader
              title="Certificate design, wording & signatures"
              subtitle="Edit the logo, wording and signatories before issuing. Changes print on every certificate for the course being issued."
            />
            <Button type="button" variant="outline" size="sm" onClick={() => setDesignOpen((open) => !open)}>
              {designOpen ? "Hide editor" : "Edit design & signatures"}
            </Button>
          </div>
          {designOpen && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <CertificateSettingsEditor />
            </div>
          )}
        </Reveal>
      )}

      {canManage && pendingCerts.length > 0 && (
        <Reveal className={cn(panelClass, "p-5")}>
          <SectionHeader
            title="Pending approval"
            subtitle="CEO-side approval and Director of Education approval are both required before the student can view or download the certificate."
          />
          <div className="mt-4 space-y-3">
            {pendingCerts.map((c) => {
              const holder = state.users.find((u) => u.id === c.studentId);
              const program = state.programs.find((p) => p.id === c.programId);
              const issuer = state.users.find((u) => u.id === c.issuedBy);
              const ceoApproved = !!c.ceoApprovedAt;
              const directorApproved = !!c.directorApprovedAt;
              return (
                <div key={c.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{holder?.name ?? "Student"} · {program?.title ?? "Programme"}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{c.serial} · {c.certificateType || "Certificate of Completion"} · Issued {c.issueDate}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Submitted by {issuer?.name ?? "Staff"}{c.issuedByRole ? ` (${c.issuedByRole})` : ""}
                      </p>
                    </div>
                    {statusPill(c.status)}
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className={cn("rounded-lg border px-3 py-2 text-xs", ceoApproved ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-white text-slate-700")}>
                      <span className="font-semibold">CEO side:</span>{" "}
                      {ceoApproved
                        ? `Approved ${c.ceoApprovedAt?.slice(0, 10)}${c.ceoApprovedBy ? ` by ${state.users.find((u) => u.id === c.ceoApprovedBy)?.name ?? "leadership"}` : ""}`
                        : "Waiting for CEO, Founder or Super Admin"}
                    </div>
                    <div className={cn("rounded-lg border px-3 py-2 text-xs", directorApproved ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-white text-slate-700")}>
                      <span className="font-semibold">Director of Education:</span>{" "}
                      {directorApproved ? `Approved ${c.directorApprovedAt?.slice(0, 10)}` : "Waiting for Director of Education"}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {isCeoApprover && (ceoApproved
                      ? <span className="text-xs font-semibold text-emerald-700">CEO-side approval recorded</span>
                      : (
                        <Button size="sm" disabled={approvingId === c.id} onClick={() => void approve(c)} className="bg-emerald-700 hover:bg-emerald-800">
                          {approvingId === c.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
                          Approve (CEO side)
                        </Button>
                      ))}
                    {isDirectorApprover && (directorApproved
                      ? <span className="text-xs font-semibold text-emerald-700">Director approval recorded</span>
                      : (
                        <Button size="sm" disabled={approvingId === c.id} onClick={() => void approve(c)} className="bg-emerald-700 hover:bg-emerald-800">
                          {approvingId === c.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
                          Approve as Director of Education
                        </Button>
                      ))}
                    {!isCeoApprover && !isDirectorApprover && (
                      <span className="text-xs text-slate-500">Waiting for leadership approval. Only the CEO side and the Director of Education can approve.</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Reveal>
      )}

      {certs.length === 0 ? (
        <EmptyState icon={Award} title="No certificates yet" hint={canManage ? "Issue a certificate to populate the register." : "Certificates appear here once your programme is completed."} />
      ) : (
        <div className={cn(panelClass, "overflow-hidden")}>
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by certificate ID, holder, programme, award or date"
                aria-label="Search the certificate register"
                className="pl-9"
              />
            </div>
            <span className="text-xs text-slate-500">{visibleCerts.length} of {certs.length} shown</span>
            {isAdministrator && revokedCerts.length > 0 && (
              <Button size="sm" variant="outline" disabled={deleting} className="border-rose-200 text-rose-700 hover:bg-rose-50" onClick={() => void deleteRevoked(revokedCerts)}>
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Clear all revoked ({revokedCerts.length})
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px]">
              <thead className="border-b border-slate-100 bg-slate-50/70">
                <tr>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Certificate ID</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Holder</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Programme</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Type</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Issued</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Award</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {visibleCerts.map((c) => (
                  <tr key={c.id} className="border-b border-slate-50 last:border-0 hover:bg-emerald-50/40">
                    <td className="px-3 py-2 text-xs font-semibold text-emerald-800">{c.serial}</td>
                    <td className="px-3 py-2 text-sm text-slate-700">{state.users.find((u) => u.id === c.studentId)?.name ?? "-"}</td>
                    <td className="px-3 py-2 text-sm text-slate-700">{state.programs.find((p) => p.id === c.programId)?.title ?? "-"}</td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">{c.certificateType || "Certificate of Completion"}</td>
                    <td className="px-3 py-2 text-sm text-slate-500">{c.issueDate}</td>
                    <td className="px-3 py-2 text-sm">
                      <Badge variant="secondary" className="bg-amber-50 text-amber-800">{c.honors}</Badge>
                    </td>
                    <td className="px-3 py-2">
                      <span title={c.revocationReason ?? undefined}>{statusPill(c.status)}</span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button size="sm" variant="outline" disabled={c.status === "Pending Approval"} title={c.status === "Pending Approval" ? "Available after approval" : undefined} onClick={() => setPreview(c.id)}>
                          <Printer className="mr-1 h-3.5 w-3.5" /> View
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="sm" variant="ghost" aria-label={`Download options for ${c.serial}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-slate-400">Download</DropdownMenuLabel>
                            <DropdownMenuItem disabled={c.status !== "Valid"} onClick={() => downloadPdf(c)}>
                              <Download className="mr-2 h-4 w-4" /> PDF certificate
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => downloadSingle(c)}>
                              <FileSpreadsheet className="mr-2 h-4 w-4" /> CSV record
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        {isAdministrator && (c.status === "Valid" || c.status === "Pending Approval") && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-rose-200 text-rose-700 hover:bg-rose-50"
                            onClick={() => { setRevokeTarget(c); setRevokeReason(""); setRevokeError(""); }}
                          >
                            <ShieldX className="mr-1 h-3.5 w-3.5" /> Revoke
                          </Button>
                        )}
                        {isAdministrator && c.status === "Revoked" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={deleting}
                            className="border-rose-200 text-rose-700 hover:bg-rose-50"
                            onClick={() => void deleteRevoked([c])}
                          >
                            <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {visibleCerts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-sm text-slate-500">
                      No certificate matches “{query}”. Clear the search to see the full register.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Certificate preview</DialogTitle>
            <DialogDescription>
              {previewCert?.status === "Valid"
                ? "Download the official PDF or print it for framing."
                : previewCert?.status === "Pending Approval"
                  ? "This certificate is waiting for CEO-side and Director of Education approval. It is not available to the student yet."
                  : "This credential is revoked — downloads show its revoked status."}
            </DialogDescription>
          </DialogHeader>
          {previewCert && previewCert.status !== "Pending Approval" && (
            <div
              id={`certificate-${previewCert.serial}`}
              className="max-h-[76vh] overflow-auto rounded-xl border border-amber-200/70 bg-white p-2"
            >
              <CertificateDocument view={viewOf(previewCert)} />
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPreview(null)}>Close</Button>
            {previewCert && previewCert.status !== "Pending Approval" && (
              <>
                <Button variant="outline" onClick={() => downloadPdf(previewCert)}>
                  <Download className="mr-1 h-4 w-4" /> PDF
                </Button>
              </>
            )}
            <Button
              disabled={!previewCert || previewCert.status !== "Valid"}
              onClick={() => previewCert && printCert(previewCert)}
              className="bg-emerald-700 hover:bg-emerald-800"
            >
              <Printer className="mr-1 h-4 w-4" /> Print certificate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!revokeTarget} onOpenChange={(o) => { if (!o && !revoking) { setRevokeTarget(null); setRevokeError(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <AlertTriangle className="h-5 w-5" /> Revoke certificate
            </DialogTitle>
            <DialogDescription>
              {revokeTarget?.serial} will be marked revoked in the public register. Revoked credentials cannot be reinstated, and their downloads will show the revoked status.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="revoke-reason">Reason (required)</Label>
            <Input
              id="revoke-reason"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="e.g. Issued in error for an incomplete programme"
              maxLength={1000}
            />
            <p className="text-[11px] text-slate-500">5–1000 characters. The reason is stored with your account and the date.</p>
          </div>
          {revokeError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{revokeError}</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeTarget(null)} disabled={revoking}>Cancel</Button>
            <Button
              onClick={confirmRevoke}
              disabled={revoking || revokeReason.trim().length < 5}
              className="bg-rose-700 hover:bg-rose-800"
            >
              {revoking ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ShieldX className="mr-1 h-4 w-4" />}
              {revoking ? "Revoking…" : "Revoke certificate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type PublicCertificate = Pick<Certificate, "serial" | "issueDate" | "honors" | "grade" | "status" | "revokedAt"> & {
  holderName: string;
  programTitle: string;
  certificateType?: string;
  completionDate?: string | null;
};

export function VerificationPortal({
  initialSerial = "",
  initialReportId = "",
  initialCode = "",
}: {
  initialSerial?: string;
  initialReportId?: string;
  initialCode?: string;
}) {
  const [query, setQuery] = useState(() => normalizeCertificateSerial(initialSerial));
  const [checkedSerial, setCheckedSerial] = useState("");
  const [result, setResult] = useState<PublicCertificate | "none" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  // A printed QR code or a shared link opens /verify?serial=… — that serial is looked
  // up immediately so scanning the certificate always lands on its own record.
  useEffect(() => {
    // A prop (public /verify page) wins, then ?serial= in the search string or hash route.
    const serial = normalizeCertificateSerial(initialSerial) || serialFromLocation();
    if (!serial) return;
    setQuery(serial);
    void verify(serial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verify = async (supplied?: string) => {
    const q = (supplied ?? query).trim();
    if (!q || q.length > 80 || busy) return;
    const id = ++requestId.current;
    setResult(null);
    setError("");
    setBusy(true);
    setCheckedSerial(q);
    try {
      const { data, error: lookupError } = await supabase.functions.invoke("verify-certificate", { body: { serial: q } });
      if (lookupError || data?.error) throw new Error(data?.error || "The register is unavailable. Try again or contact the registrar.");
      if (!data || !("certificate" in data)) throw new Error("The server did not confirm a lookup result.");
      if (requestId.current === id) setResult(data.certificate ?? "none");
    } catch (err) {
      if (requestId.current === id) setError(err instanceof Error ? err.message : "Verification failed. Try again.");
    } finally {
      if (requestId.current === id) setBusy(false);
    }
  };

  const found = result && result !== "none" ? result : null;

  return (
    <div className="space-y-5">
      <Reveal className={cn(panelClass, "p-6")}>
        <div className="mx-auto max-w-xl text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-800/10">
            <Search className="h-5 w-5 text-emerald-800" />
          </span>
          <h3 className="mt-3 text-lg font-semibold text-slate-900">Enter a certificate serial</h3>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Input
              value={query}
              onChange={(e) => { setQuery(e.target.value); requestId.current += 1; setBusy(false); setResult(null); setError(""); }}
              maxLength={80}
              onKeyDown={(e) => e.key === "Enter" && void verify()}
              placeholder="AOH-CERT-2026-0000000010"
              className="uppercase"
            />
            <Button onClick={() => void verify()} disabled={busy || !query.trim()} className="bg-emerald-700 hover:bg-emerald-800">
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Search className="mr-1 h-4 w-4" />} {busy ? "Checking…" : "Verify"}
            </Button>
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        </div>
      </Reveal>

      {result === "none" && (
        <Reveal className={cn(panelClass, "p-6 text-center")}>
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-100">
            <X className="h-5 w-5 text-rose-600" />
          </span>
          <h3 className="mt-3 text-lg font-semibold text-slate-900">No matching record</h3>
          <p className="mt-1 text-sm text-slate-500">
            No certificate in the academy register carries the serial <strong>{checkedSerial}</strong>. Check the digits and try again, or contact the registrar.
          </p>
        </Reveal>
      )}

      {found && (
        <Reveal className={cn(panelClass, "p-6")}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <span className={cn("grid h-11 w-11 place-items-center rounded-2xl", found.status === "Valid" ? "bg-emerald-100" : "bg-rose-100")}>
                {found.status === "Valid" ? <Check className="h-5 w-5 text-emerald-700" /> : <X className="h-5 w-5 text-rose-600" />}
              </span>
              <div>
                <p className="text-base font-semibold text-slate-900">
                  {found.status === "Valid" ? "Authentic credential" : "Credential revoked"}
                </p>
                <p className="text-xs text-slate-500">Verified against the institutional register</p>
              </div>
            </div>
            {statusPill(found.status)}
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Holder</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">{found.holderName}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Programme</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">{found.programTitle}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Certificate type</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">{found.certificateType || "Certificate of Completion"}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Certificate ID</dt>
              <dd className="mt-1 font-mono text-sm font-medium text-slate-800">{found.serial}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Award class</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">{found.honors} (Grade {found.grade || "-"})</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Date of completion</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">
                {found.completionDate ? formatCertificateDate(found.completionDate) : formatCertificateDate(found.issueDate)}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Date of issue</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">{formatCertificateDate(found.issueDate)}</dd>
            </div>
          </dl>
          {found.status !== "Valid" && (
            <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              This credential was revoked{found.revokedAt ? ` on ${found.revokedAt.slice(0, 10)}` : ""}.{" "}
              Contact the registrar for details.
            </p>
          )}
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
            <Award className="h-4 w-4 text-amber-500" /> Serial {found.serial} · AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
          </p>
        </Reveal>
      )}

      <ReportCardVerification
        key={`${initialReportId}:${initialCode}`}
        initialReportId={initialReportId}
        initialCode={initialCode}
      />
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/aoh/components/ui/button";
import { Field, Area } from "../CmsPrimitives";
import { panelClass } from "../Navigation";
import { emailOutboxApi, type EmailRecipient } from "@/aoh/lib/emailOutbox";
import { newUuid } from "@/aoh/lib/ids";

type Mode = "individual" | "staff" | "students";
const MODES: { key: Mode; label: string }[] = [
  { key: "individual", label: "Individual" },
  { key: "staff", label: "All staff" },
  { key: "students", label: "All students" },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EmailComposer({ onQueued }: { onQueued: () => void | Promise<void> }) {
  const [recipients, setRecipients] = useState<EmailRecipient[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [directoryError, setDirectoryError] = useState("");
  const [mode, setMode] = useState<Mode>("individual");
  const [selectedId, setSelectedId] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [campaignId, setCampaignId] = useState(() => newUuid());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");

  useEffect(() => {
    let active = true;
    emailOutboxApi.listRecipients("all").then(list => {
      if (active) setRecipients(list);
    }).catch(err => {
      if (active) setDirectoryError(err instanceof Error ? err.message : "Could not load staff and student recipients.");
    }).finally(() => {
      if (active) setLoadingRecipients(false);
    });
    return () => { active = false; };
  }, []);

  const staffCount = useMemo(() => recipients.filter(r => !/student|applicant/i.test(r.role)).length, [recipients]);
  const studentCount = useMemo(() => recipients.filter(r => /student/i.test(r.role)).length, [recipients]);
  const resetCampaign = () => setCampaignId(newUuid());

  const choosePerson = (id: string) => {
    setSelectedId(id);
    const person = recipients.find(r => r.id === id);
    setEmail(person?.email ?? "");
    setName(person?.name ?? "");
    setReceipt("");
    resetCampaign();
  };

  const send = async () => {
    setError("");
    setReceipt("");
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (!cleanSubject || /[\r\n]/.test(cleanSubject)) { setError("Enter a one-line subject."); return; }
    if (cleanSubject.length > 200) { setError("Keep the subject to 200 characters or fewer."); return; }
    if (!cleanBody) { setError("Enter a message."); return; }

    if (mode === "individual") {
      const cleanEmail = email.trim().toLowerCase();
      if (!EMAIL_RE.test(cleanEmail)) { setError("Enter a valid recipient email address."); return; }
      setBusy(true);
      try {
        const queued = await emailOutboxApi.queueDirect({ email: cleanEmail, name: name.trim(), subject: cleanSubject, body: cleanBody, campaignId });
        setReceipt(queued
          ? `Email queued for ${name.trim() ? `${name.trim()} <${cleanEmail}>` : cleanEmail}. It sends automatically at the next 10-minute run, or press Send queued now.`
          : "This email is already queued. No duplicate was added.");
        setCampaignId(newUuid());
        if (queued) toast.success("Email queued.");
        await onQueued();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not queue this email.";
        setError(message);
        toast.error(message);
      } finally { setBusy(false); }
      return;
    }

    const count = mode === "staff" ? staffCount : studentCount;
    const label = mode === "staff" ? "staff" : "students";
    if (!count) { setError(`No active ${label} with an email address were found.`); return; }
    if (!window.confirm(`Send this email to all ${count} active ${label}? Each person receives their own message from AFRICA OF HOPE, INC.`)) return;
    setBusy(true);
    try {
      const queued = await emailOutboxApi.queueBulk({ audience: mode, subject: cleanSubject, body: cleanBody, campaignId });
      setReceipt(queued > 0
        ? `Queued for ${queued} active ${label}. Emails send automatically at the next 10-minute run, or press Send queued now.`
        : `This campaign was already queued for these ${label}. No duplicates were added.`);
      setCampaignId(newUuid());
      if (queued > 0) toast.success(`${queued} email(s) queued.`);
      await onQueued();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not queue this email.";
      setError(message);
      toast.error(message);
    } finally { setBusy(false); }
  };

  return (
    <section className={`${panelClass} space-y-4 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Send email as AFRICA OF HOPE, INC.</h2>
          <p className="mt-1 text-sm text-slate-500">
            Send one email to a staff member, a student or any address, or send a bulk email to the active staff or student list.
            Queued emails are delivered automatically by the scheduled worker.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          <Mail className="h-3.5 w-3.5" /> Branded sender
        </span>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Email recipient type">
        {MODES.map(item => {
          const active = mode === item.key;
          const count = item.key === "staff" ? staffCount : item.key === "students" ? studentCount : null;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => { setMode(item.key); setError(""); setReceipt(""); resetCampaign(); }}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition ${active ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {item.key !== "individual" && <Users className="h-4 w-4" />}
              {item.label}{count !== null ? ` (${count})` : ""}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => { setCampaignId(newUuid()); setReceipt("Ready for a new message."); }}
          className="ml-auto inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          New message
        </button>
      </div>

      {directoryError && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{directoryError}</p>}

      {mode === "individual" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Choose a staff member or student (optional)
            <select
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal normal-case tracking-normal text-slate-900"
              value={selectedId}
              onChange={event => choosePerson(event.target.value)}
              disabled={busy || loadingRecipients}
            >
              <option value="">{loadingRecipients ? "Loading people…" : "Type an email address below, or choose a person"}</option>
              {recipients.map(person => (
                <option key={person.id} value={person.id}>{person.name ? `${person.name} — ` : ""}{person.email} ({person.role})</option>
              ))}
            </select>
          </label>
          <Field label="Recipient email" value={email} onChange={value => { setEmail(value); setReceipt(""); resetCampaign(); }} placeholder="name@example.com" />
          <div className="lg:col-span-2">
            <Field label="Recipient name (optional)" value={name} onChange={value => { setName(value); setReceipt(""); resetCampaign(); }} placeholder="Shown with the email address" />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="font-semibold">
            {loadingRecipients ? "Loading recipients…" : mode === "staff" ? `${staffCount} active staff recipient(s)` : `${studentCount} active student recipient(s)`}
          </p>
          <p className="mt-1 text-xs leading-5 text-emerald-900">
            Each active {mode === "staff" ? "staff member" : "student"} with an email address receives one personal copy. Suspended accounts and records without an email are skipped. Use a new message to send an updated announcement later.
          </p>
          <div className="mt-2 max-h-24 overflow-y-auto text-xs leading-5 text-emerald-900">
            {recipients
              .filter(r => mode === "staff" ? !/student|applicant/i.test(r.role) : /student/i.test(r.role))
              .slice(0, 60)
              .map(r => <span key={r.id} className="mr-2 inline-block">{r.name || r.email};</span>)}
          </div>
        </div>
      )}

      <Field label="Subject (max 200 characters)" value={subject} maxLength={200} onChange={value => { setSubject(value); setReceipt(""); resetCampaign(); }} placeholder="Important update from AFRICA OF HOPE, INC." />
      <Area label="Message (max 20,000 characters)" rows={7} value={body} maxLength={20000} onChange={value => { setBody(value); setReceipt(""); resetCampaign(); }} placeholder={"Hello,\n\nWrite your message here. Each recipient gets a branded email from AFRICA OF HOPE, INC."} />

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void send()} disabled={busy || (mode !== "individual" && loadingRecipients)} className="bg-emerald-700 hover:bg-emerald-800">
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
          {busy ? "Queueing…" : mode === "individual" ? "Send email" : mode === "staff" ? `Send to all staff (${staffCount})` : `Send to all students (${studentCount})`}
        </Button>
        <p className="text-xs text-slate-500">Signed as AFRICA OF HOPE, INC. Replies go to the configured sender address.</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {receipt && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{receipt}</p>}
    </section>
  );
}

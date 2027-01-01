import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, FileDown, FileText, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { listActivity, type ActivityEntry } from "@/aoh/lib/activityLog";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { cn } from "@/aoh/lib/utils";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";

function downloadText(filename: string, content: string, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportActivityCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) {
    toast.info("There is nothing to export yet.");
    return;
  }
  const headers = Object.keys(rows[0]);
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(cell).join(","), ...rows.map((row) => headers.map((key) => cell(row[key])).join(","))].join("\r\n");
  downloadText(`activity-log-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
}

function exportActivityPdf(rows: Record<string, unknown>[]) {
  if (!rows.length) {
    toast.info("There is nothing to export yet.");
    return;
  }
  const headers = Object.keys(rows[0]);
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text("Portal activity log", 14, 16);
  autoTable(doc, {
    startY: 22,
    head: [headers],
    body: rows.map((row) => headers.map((key) => String(row[key] ?? ""))),
    styles: { fontSize: 7 },
    headStyles: { fillColor: [6, 95, 70] },
  });
  doc.save(`activity-log-${new Date().toISOString().slice(0, 10)}.pdf`);
}

function actionTone(action: string): string {
  switch (action) {
    case "insert":
    case "login":
    case "mfa_enrolled":
      return "bg-emerald-100 text-emerald-800";
    case "delete":
    case "logout":
    case "mfa_removed":
      return "bg-rose-100 text-rose-700";
    case "update":
    case "mfa_verified":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatAction(action: string): string {
  return action.replaceAll("_", " ");
}

export default function AuditLogPanel() {
  const { canAny } = usePermissions();
  const canRead = canAny("settings.manage", "operations.manage");
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      setEntries([]);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    const result = await listActivity(300);
    setEntries(result.entries);
    setError(result.error ?? "");
    setLoading(false);
  }, [canRead]);

  useEffect(() => {
    void load();
  }, [load, reload]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) =>
      `${entry.actorName} ${entry.actorRole} ${entry.action} ${entry.entityType} ${entry.summary} ${entry.entityId}`
        .toLowerCase()
        .includes(q),
    );
  }, [entries, query]);

  const exportRows = filtered.map((entry) => ({
    time: entry.createdAt,
    actor: entry.actorName,
    role: entry.actorRole,
    action: entry.action,
    entity: entry.entityType,
    entityId: entry.entityId,
    summary: entry.summary,
  }));

  if (!canRead) {
    return (
      <section className={cn(panelClass, "p-4 sm:p-6")}>
        <SectionHeader title="Activity log" subtitle="Who changed what, and when." />
        <div className="mt-5">
          <EmptyState
            icon={ShieldCheck}
            title="Activity log access required"
            hint="Your role needs the Manage system settings or Manage operations files permission to read the activity log."
          />
        </div>
      </section>
    );
  }

  return (
    <section className={cn(panelClass, "p-4 sm:p-6")}>
      <SectionHeader
        title="Activity log"
        subtitle="Real record of who changed programmes, cohorts, certificates, fees, roles, announcements and settings, plus sign-in events."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setReload((value) => value + 1)} disabled={loading}>
              <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
            </Button>
            <Button variant="outline" size="sm" disabled={!filtered.length} onClick={() => exportActivityCsv(exportRows)}>
              <FileDown className="mr-1.5 h-3.5 w-3.5" /> CSV
            </Button>
            <Button variant="outline" size="sm" disabled={!filtered.length} onClick={() => exportActivityPdf(exportRows)}>
              <FileText className="mr-1.5 h-3.5 w-3.5" /> PDF
            </Button>
          </div>
        }
      />

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by person, role, action, record or text"
          className="pl-9"
          aria-label="Search activity log"
        />
      </div>

      {loading ? (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-slate-600">
          <Activity className="h-4 w-4 animate-pulse text-emerald-700" /> Loading recent activity…
        </p>
      ) : error ? (
        <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
          <Button variant="outline" size="sm" className="ml-2" onClick={() => setReload((value) => value + 1)}>
            Retry
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon={Activity}
            title={entries.length ? "No entries match this search" : "No activity recorded yet"}
            hint={entries.length ? "Try a different search." : "Changes to records and sign-in events will appear here."}
          />
        </div>
      ) : (
        <>
          <p className="mt-3 text-xs text-slate-500">
            Showing {filtered.length} of {entries.length} recent entries. Newest first.
          </p>
          <div className="mt-3 overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2">Time</th>
                  <th className="px-2 py-2">Person</th>
                  <th className="px-2 py-2">Action</th>
                  <th className="px-2 py-2">Record</th>
                  <th className="px-2 py-2">Summary</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((entry) => (
                  <tr key={entry.id} className="border-b border-slate-100 align-top">
                    <td className="whitespace-nowrap px-2 py-2.5 text-xs text-slate-500">{formatTime(entry.createdAt)}</td>
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-slate-800">{entry.actorName || "System"}</p>
                      {entry.actorRole && <p className="text-[11px] text-slate-500">{entry.actorRole}</p>}
                    </td>
                    <td className="px-2 py-2.5">
                      <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize", actionTone(entry.action))}>
                        {formatAction(entry.action || "event")}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-xs text-slate-600">
                      <span className="capitalize">{entry.entityType.replaceAll("_", " ")}</span>
                      {entry.entityId && <span className="block max-w-[180px] truncate font-mono text-[10px] text-slate-400" title={entry.entityId}>{entry.entityId}</span>}
                    </td>
                    <td className="px-2 py-2.5 text-slate-700">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import { DatabaseBackup, RefreshCw } from "lucide-react";
import { supabase } from "@/aoh/integrations/supabase/client";
import { Button } from "@/aoh/components/ui/button";
import { cn } from "@/aoh/lib/utils";

type BackupRun = {
  id: string;
  created_at: string;
  kind: string;
  status: string;
  table_counts: Record<string, number> | null;
  file_bytes: number;
  file_name: string;
  note: string;
};

function formatBytes(value: number): string {
  if (!value) return "0 B";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} kB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

const kindLabels: Record<string, string> = {
  manual: "Manual backup",
  scheduled: "Scheduled backup",
  restore_test: "Restore test",
};

/** Shows the latest database backup and restore-test runs recorded by scripts/backup-portal.mjs. */
export default function BackupStatusCard() {
  const [runs, setRuns] = useState<BackupRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: readError } = await supabase
        .from("backup_runs")
        .select("id,created_at,kind,status,table_counts,file_bytes,file_name,note")
        .order("created_at", { ascending: false })
        .limit(6);
      if (readError) {
        const message = /does not exist|schema cache/i.test(readError.message)
          ? "Backup status is not set up yet. Ask an administrator to apply the latest database migration."
          : /permission|row-level security|42501/i.test(readError.message)
            ? "Your account does not have permission to read backup status."
            : readError.message;
        throw new Error(message);
      }
      setRuns((data ?? []) as BackupRun[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load backup status.");
      setRuns([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reload]);

  const latestBackup = runs.find((run) => run.kind !== "restore_test");
  const latestRestoreTest = runs.find((run) => run.kind === "restore_test");

  return (
    <div className="rounded-2xl border border-emerald-900/10 bg-white p-3.5 sm:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
            <DatabaseBackup className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-medium text-slate-800">Backup &amp; restore</p>
            <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
              <code className="rounded bg-slate-100 px-1">npm run backup</code> saves a full copy of the portal tables
              and the file register to <code className="rounded bg-slate-100 px-1">.local/backups</code>. Run it on a
              schedule. <code className="rounded bg-slate-100 px-1">npm run test:restore</code> proves a backup can be
              restored without touching live data.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => setReload((value) => value + 1)} disabled={loading}>
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      {loading ? (
        <p role="status" className="mt-3 text-xs text-slate-500">Loading backup status…</p>
      ) : error ? (
        <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>
      ) : runs.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
          No backup runs recorded yet. Run <code className="rounded bg-slate-100 px-1">npm run backup</code> to create
          the first backup.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          <div className="grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Last backup</p>
              {latestBackup ? (
                <p className="mt-1 text-slate-700">
                  {new Date(latestBackup.created_at).toLocaleString()} ·{" "}
                  <span className={latestBackup.status === "success" ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                    {latestBackup.status}
                  </span>
                  {latestBackup.file_name ? ` · ${latestBackup.file_name}` : ""}
                </p>
              ) : (
                <p className="mt-1 text-slate-500">No backup yet.</p>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Last restore test</p>
              {latestRestoreTest ? (
                <p className="mt-1 text-slate-700">
                  {new Date(latestRestoreTest.created_at).toLocaleString()} ·{" "}
                  <span className={latestRestoreTest.status === "success" ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                    {latestRestoreTest.status}
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-slate-500">No restore test recorded yet.</p>
              )}
            </div>
          </div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {runs.map((run) => {
              const tables = run.table_counts ? Object.keys(run.table_counts).length : 0;
              return (
                <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] text-slate-600">
                  <span>
                    <span className="font-semibold text-slate-800">{kindLabels[run.kind] ?? run.kind}</span> ·{" "}
                    {new Date(run.created_at).toLocaleString()}
                  </span>
                  <span className={run.status === "success" ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                    {run.status}
                    {tables ? ` · ${tables} tables` : ""}
                    {run.file_bytes ? ` · ${formatBytes(run.file_bytes)}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

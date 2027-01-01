import { useCallback, useEffect, useState } from "react";
import { Award, BookOpen, CalendarCheck, Loader2, RefreshCw, ShieldCheck, Users, Wallet } from "lucide-react";
import { supabase } from "@/aoh/integrations/supabase/client";
import { useApp } from "@/aoh/context/AppContext";
import { Button } from "@/aoh/components/ui/button";
import { cn } from "@/aoh/lib/utils";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";

type ChildSummary = {
  id: string;
  name: string;
  status: string;
  relationship: string;
  programmes: string[];
  cohorts: string[];
  attendance: { present: number; late: number; absent: number; total: number };
  payments: {
    recorded: number;
    count: number;
    recent: { category?: string; amount?: number | string; date?: string }[];
  };
  certificates: { serial?: string; status?: string; issueDate?: string; type?: string }[];
};

function asNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function formatMoney(value: unknown): string {
  const n = asNumber(value);
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function normaliseChild(raw: unknown): ChildSummary {
  const row = (raw ?? {}) as Record<string, unknown>;
  const attendance = (row.attendance ?? {}) as Record<string, unknown>;
  const payments = (row.payments ?? {}) as Record<string, unknown>;
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? "Student"),
    status: String(row.status ?? ""),
    relationship: String(row.relationship ?? "Guardian"),
    programmes: Array.isArray(row.programmes) ? row.programmes.map(String) : [],
    cohorts: Array.isArray(row.cohorts) ? row.cohorts.map(String) : [],
    attendance: {
      present: asNumber(attendance.present),
      late: asNumber(attendance.late),
      absent: asNumber(attendance.absent),
      total: asNumber(attendance.total),
    },
    payments: {
      recorded: asNumber(payments.recorded),
      count: asNumber(payments.count),
      recent: Array.isArray(payments.recent) ? (payments.recent as ChildSummary["payments"]["recent"]) : [],
    },
    certificates: Array.isArray(row.certificates) ? (row.certificates as ChildSummary["certificates"]) : [],
  };
}

/**
 * Read-only linked guardian view. Data comes from the database function
 * parent_children_summary(), which only returns students linked to the
 * signed-in Parent/Guardian account.
 */
export default function ParentDashboard() {
  const { currentUser } = useApp();
  const [children, setChildren] = useState<ChildSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: rpcError } = await supabase.rpc("parent_children_summary");
      if (rpcError) {
        const message = /does not exist|schema cache/i.test(rpcError.message)
          ? "The parent view is not set up yet. Ask the school office to apply the latest database update."
          : rpcError.message;
        throw new Error(message);
      }
      const rows = typeof data === "string" ? JSON.parse(data) : data;
      setChildren(Array.isArray(rows) ? rows.map(normaliseChild) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load linked students.");
      setChildren([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (currentUser && currentUser.status !== "Active") {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={ShieldCheck}
          title="Account not active"
          hint="This parent/guardian account is not active. Contact the school office for help."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="My children"
        subtitle="Read-only view of the students linked to your account."
        action={
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} aria-hidden="true" /> Refresh
          </Button>
        }
      />

      <p className="flex items-start gap-2 rounded-2xl border border-emerald-900/10 bg-emerald-50/60 p-3.5 text-sm leading-6 text-emerald-950">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        This view only shows students linked to your account by the school office. You cannot change records here. For
        changes, contact the school office or use Help &amp; Support.
      </p>

      {loading ? (
        <div role="status" className="grid place-items-center rounded-2xl border border-slate-200 bg-white p-10">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" aria-hidden="true" />
          <p className="mt-2 text-sm text-slate-600">Loading linked students…</p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
          <Button variant="outline" size="sm" className="ml-2" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : children.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No student is linked yet"
          hint="Contact the school office to link your child to this account. Once linked, attendance, programmes, certificates and recorded payments appear here."
        />
      ) : (
        <div className="space-y-4">
          {children.map((child) => {
            const attended = child.attendance.present + child.attendance.late;
            const rate = child.attendance.total > 0 ? Math.round((attended / child.attendance.total) * 100) : null;
            return (
              <article key={child.id} className={cn(panelClass, "overflow-hidden")}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50 to-white p-4 sm:p-5">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold text-emerald-950">{child.name}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {child.relationship} · Status: <span className="font-semibold text-slate-700">{child.status || "—"}</span>
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                    Read-only
                  </span>
                </div>

                <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                  <section className="rounded-2xl border border-slate-200 p-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                      <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Programmes &amp; cohorts
                    </h3>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Programmes</p>
                    <p className="mt-0.5 text-sm text-slate-700">{child.programmes.length ? child.programmes.join(", ") : "None recorded yet"}</p>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Cohorts</p>
                    <p className="mt-0.5 text-sm text-slate-700">{child.cohorts.length ? child.cohorts.join(", ") : "None recorded yet"}</p>
                  </section>

                  <section className="rounded-2xl border border-slate-200 p-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                      <CalendarCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Attendance summary
                    </h3>
                    {child.attendance.total === 0 ? (
                      <p className="mt-2 text-sm text-slate-600">No attendance has been recorded yet.</p>
                    ) : (
                      <>
                        <p className="mt-2 text-sm text-slate-700">
                          Present: <span className="font-semibold">{child.attendance.present}</span> · Late:{" "}
                          <span className="font-semibold">{child.attendance.late}</span> · Absent:{" "}
                          <span className="font-semibold">{child.attendance.absent}</span> · Total:{" "}
                          <span className="font-semibold">{child.attendance.total}</span>
                        </p>
                        {rate !== null && (
                          <p className="mt-1 text-sm text-slate-600">
                            Attendance rate: <span className="font-semibold text-emerald-800">{rate}%</span>
                          </p>
                        )}
                      </>
                    )}
                  </section>

                  <section className="rounded-2xl border border-slate-200 p-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                      <Wallet className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Recorded payments
                    </h3>
                    <p className="mt-2 text-sm text-slate-700">
                      Total recorded: <span className="font-semibold">{formatMoney(child.payments.recorded)}</span> across{" "}
                      {child.payments.count} transaction{child.payments.count === 1 ? "" : "s"}.
                    </p>
                    {child.payments.recent.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-slate-600">
                        {child.payments.recent.slice(0, 5).map((payment, index) => (
                          <li key={`${payment.date ?? "date"}-${index}`} className="flex items-center justify-between gap-2">
                            <span>{payment.category || "Payment"}</span>
                            <span className="whitespace-nowrap font-medium text-slate-800">
                              {formatMoney(payment.amount)} {payment.date ? `· ${payment.date}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 text-[11px] text-slate-500">This is a record of payments received, not a full bill.</p>
                  </section>

                  <section className="rounded-2xl border border-slate-200 p-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                      <Award className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Certificates
                    </h3>
                    {child.certificates.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-600">No certificates issued yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                        {child.certificates.map((certificate, index) => (
                          <li key={`${certificate.serial ?? "serial"}-${index}`} className="flex flex-wrap items-center justify-between gap-2">
                            <span>{certificate.type || "Certificate"}</span>
                            <span className="text-xs text-slate-500">
                              {certificate.serial ? `${certificate.serial} · ` : ""}
                              {certificate.status || ""} {certificate.issueDate ? `· ${certificate.issueDate}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

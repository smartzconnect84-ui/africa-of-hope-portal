import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award, Bell, BookOpen, CalendarCheck, CheckCheck, ClipboardList, FileQuestion,
  GraduationCap, HeartHandshake, Loader2, Megaphone, MessageSquare, RefreshCw,
  Settings, ShieldCheck, Users, Wallet, Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { supabase } from "@/aoh/integrations/supabase/client";
import { dispatchPushNavigate } from "@/aoh/lib/androidPush";
import { NOTIFICATION_CATEGORIES } from "@/aoh/lib/notifications";
import { useKnock, useKnockFeedState } from "./KnockProviderShell";
import { panelClass, SectionHeader } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

interface Row {
  id: string;
  title: string;
  body: string;
  kind: string;
  category: string;
  url: string;
  read_at: string | null;
  created_at: string;
  origin: "knock" | "db";
}

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  NOTIFICATION_CATEGORIES.map((c) => [c.key, c.label]),
);

const CATEGORY_VIEW: Record<string, string> = {
  account: "profile", admission: "dashboard", academic: "academic-planning",
  courses: "course-player", assignments: "assignments", discussions: "course-player", exams: "quizzes",
  attendance: "attendance", finance: "fees", certificates: "certificates",
  announcements: "announcements", messaging: "messages", parents: "dashboard",
  admin: "dashboard", system: "dashboard", alumni: "dashboard",
};

const ICONS: Record<string, typeof Bell> = {
  account: ShieldCheck, admission: Users, academic: CalendarCheck, courses: BookOpen,
  assignments: ClipboardList, discussions: MessageSquare, exams: FileQuestion, attendance: CalendarCheck,
  finance: Wallet, certificates: Award, announcements: Megaphone,
  messaging: MessageSquare, parents: HeartHandshake, admin: Settings,
  system: Wrench, alumni: GraduationCap,
};

function categoryOf(kind: string): string {
  const k = kind.toLowerCase();
  if (/^account|security|password|login/.test(k)) return "account";
  if (/^admission|enrol/.test(k)) return "admission";
  if (/^certificate/.test(k)) return "certificates";
  if (/^finance|payment|invoice|tuition/.test(k)) return "finance";
  if (/^exam|result/.test(k)) return "exams";
  if (/^attendance/.test(k)) return "attendance";
  if (/^message|mention|dm/.test(k)) return "messaging";
  if (/^parent/.test(k)) return "parents";
  if (/^alumni/.test(k)) return "alumni";
  if (/^admin|approval|task/.test(k)) return "admin";
  if (/^system-maintenance/.test(k)) return "system";
  if (/^system|announcement/.test(k)) return "announcements";
  if (/material|course|lesson|training/.test(k)) return "courses";
  if (/^assignment|assessment/.test(k)) return "assignments";
  if (/^academic|week/.test(k)) return "academic";
  return "announcements";
}

function plain(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export default function NotificationCenter() {
  const { currentUser } = useApp();
  const ctx = useKnock();
  const feedState = useKnockFeedState(ctx?.feed);
  const [dbRows, setDbRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);

  const loadDb = useCallback(async () => {
    if (!currentUser?.id) { setLoading(false); return; }
    const { data, error } = await supabase
      .from("notifications")
      .select("id, kind, title, body, url, read_at, created_at")
      .eq("recipient_id", currentUser.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message || "Could not load notifications.");
    setDbRows((data ?? []).map((r) => {
      const row = r as { id: string; kind: string; title: string; body: string | null; url: string | null; read_at: string | null; created_at: string };
      return {
        id: row.id,
        title: row.title,
        body: row.body ?? "",
        kind: row.kind,
        category: categoryOf(row.kind),
        url: row.url ?? "",
        read_at: row.read_at,
        created_at: row.created_at,
        origin: "db" as const,
      };
    }));
    setLoadError("");
    setLoading(false);
  }, [currentUser?.id]);

  useEffect(() => {
    void loadDb().catch((err) => {
      setLoadError(err instanceof Error ? err.message : "Could not load notifications.");
      setLoading(false);
    });
  }, [loadDb]);

  const refreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const tasks: Promise<unknown>[] = [loadDb()];
      if (ctx?.feed) tasks.push(Promise.resolve(ctx.feed.fetch()));
      const results = await Promise.allSettled(tasks);
      if (results.some((result) => result.status === "rejected")) {
        throw new Error("Some notifications could not be refreshed. Try again.");
      }
      toast.success("Notifications refreshed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not refresh notifications.");
    } finally {
      setRefreshing(false);
    }
  };

  const rows = useMemo<Row[]>(() => {
    if (!ctx || !feedState) return dbRows;
    const items = (feedState.items ?? []) as unknown as {
      id: string; read_at: string | null; inserted_at: string;
      data?: Record<string, unknown> | null;
      blocks?: { name: string; rendered?: string }[];
      source?: { key?: string };
    }[];
    const knockRows = items.map((item) => {
      const data = item.data ?? {};
      const kind = String(data.kind ?? item.source?.key ?? "notification");
      const head = item.blocks?.find((b) => b.name === "title" || b.name === "headline")?.rendered;
      const bodyBlock = item.blocks?.find((b) => b.name === "body")?.rendered;
      return {
        id: item.id,
        title: plain(head ?? String(data.title ?? kind)),
        body: plain(data.message ? String(data.message) : (bodyBlock ?? "")),
        kind,
        category: typeof data.category === "string" ? data.category : categoryOf(kind),
        url: typeof data.url === "string" ? data.url : "",
        read_at: item.read_at,
        created_at: item.inserted_at,
        origin: "knock" as const,
      };
    });
    // The Knock feed is the live source; fall back to the table only when it is
    // empty so history is never lost while the feed loads.
    return knockRows.length ? knockRows : dbRows;
  }, [ctx, feedState, dbRows]);

  const unread = rows.filter((r) => !r.read_at).length;
  const categories = useMemo(() => {
    const present = new Set(rows.map((r) => r.category));
    return NOTIFICATION_CATEGORIES.filter((c) => present.has(c.key));
  }, [rows]);
  const visible = filter === "all" ? rows : rows.filter((r) => r.category === filter);

  async function markRead(row: Row) {
    if (row.read_at) return;
    if (row.origin === "knock" && ctx) {
      const item = (feedState?.items ?? []).find((i) => (i as { id?: string }).id === row.id);
      if (item) void ctx.feed.markAsRead(item as never);
    }
    const now = new Date().toISOString();
    setDbRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, read_at: r.read_at ?? now } : r)));
    if (row.origin === "db" && currentUser?.id) {
      await supabase.from("notifications").update({ read_at: now, read: true }).eq("id", row.id).eq("recipient_id", currentUser.id);
    }
  }

  async function markAll() {
    setBusy(true);
    if (ctx) void ctx.feed.markAllAsRead();
    if (currentUser?.id) {
      const now = new Date().toISOString();
      await supabase.from("notifications").update({ read_at: now, read: true }).eq("recipient_id", currentUser.id).is("read_at", null);
      setDbRows((prev) => prev.map((r) => ({ ...r, read_at: r.read_at ?? now })));
    }
    setBusy(false);
  }

  function open(row: Row) {
    void markRead(row);
    if (row.url) { dispatchPushNavigate(row.url); return; }
    const view = CATEGORY_VIEW[row.category] ?? "dashboard";
    window.dispatchEvent(new CustomEvent<string>("aoh-open-view", { detail: view }));
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Notifications"
        subtitle="Everything the school has sent you, across every category."
        action={
          <div className="flex gap-2">
            <button type="button" onClick={() => void refreshAll()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <button type="button" disabled={busy || unread === 0} onClick={() => void markAll()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          </div>
        }
      />

      {loadError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{loadError} Use Refresh to retry.</p>}

      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setFilter("all")} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", filter === "all" ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
          All ({rows.length})
        </button>
        {categories.map((c) => (
          <button key={c.key} type="button" onClick={() => setFilter(c.key)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", filter === c.key ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
            {c.label}
          </button>
        ))}
      </div>

      <div className={cn(panelClass, "overflow-hidden")}>
        {loading && rows.length === 0 ? (
          <div className="grid place-items-center py-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : visible.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            <Bell className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            Nothing in this category yet.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((row) => {
              const Icon = ICONS[row.category] ?? Bell;
              return (
                <li key={`${row.origin}-${row.id}`}>
                  <button type="button" onClick={() => open(row)} className={cn("flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-emerald-50/60", !row.read_at && "bg-emerald-50/40")}>
                    <span className={cn("mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl", row.read_at ? "bg-slate-100 text-slate-500" : "bg-emerald-100 text-emerald-800")}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-800">{row.title}</span>
                        {!row.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-label="Unread" />}
                      </span>
                      {row.body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600">{row.body}</span>}
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{CATEGORY_LABEL[row.category] ?? "Notification"}</span>
                        <span>{new Date(row.created_at).toLocaleString()}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

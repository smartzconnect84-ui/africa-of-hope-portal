import { useEffect, useRef, useState } from "react";
import {
  Award, Bell, BookOpen, CalendarCheck, CheckCheck, ClipboardList, FileQuestion,
  GraduationCap, HeartHandshake, Loader2, Megaphone, MessageSquare, Settings,
  ShieldCheck, Trash2, Users, Wallet, Wrench,
} from "lucide-react";
import { useKnock, useKnockFeedState } from "./KnockProviderShell";
import { dispatchPushNavigate } from "@/aoh/lib/androidPush";

function plain(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

interface FeedItem {
  id: string;
  read_at: string | null;
  inserted_at: string;
  data?: Record<string, unknown> | null;
  blocks?: { name: string; rendered?: string }[];
  source?: { key?: string };
}

/** Which portal view a notification opens when it has no explicit url. */
const CATEGORY_VIEW: Record<string, string> = {
  account: "profile",
  admission: "dashboard",
  academic: "academic-planning",
  courses: "course-player",
  assignments: "assignments",
  discussions: "course-player",
  exams: "quizzes",
  attendance: "attendance",
  finance: "fees",
  certificates: "certificates",
  announcements: "announcements",
  messaging: "messages",
  parents: "dashboard",
  admin: "dashboard",
  system: "dashboard",
  alumni: "dashboard",
};

/** Map a stored notification kind (e.g. `finance-payment-received`) to a category. */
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
  if (/^discussion/.test(k)) return "discussions";
  if (/material|course|lesson|training/.test(k)) return "courses";
  if (/assignment|assessment|peer.review|submission/.test(k)) return "assignments";
  if (/academic|week/.test(k)) return "academic";
  return "announcements";
}

const CATEGORY_ICON: Record<string, typeof Bell> = {
  account: ShieldCheck,
  admission: Users,
  academic: CalendarCheck,
  courses: BookOpen,
  assignments: ClipboardList,
  discussions: MessageSquare,
  exams: FileQuestion,
  attendance: CalendarCheck,
  finance: Wallet,
  certificates: Award,
  announcements: Megaphone,
  messaging: MessageSquare,
  parents: HeartHandshake,
  admin: Settings,
  system: Wrench,
  alumni: GraduationCap,
};

function itemText(item: FeedItem): { title: string; body: string; kind: string; category: string } {
  const body = item.blocks?.find((b) => b.name === "body")?.rendered;
  const head = item.blocks?.find((b) => b.name === "title" || b.name === "headline")?.rendered;
  const data = item.data ?? {};
  const kind = String(data.kind ?? item.source?.key ?? "notification");
  const declared = typeof data.category === "string" ? data.category : "";
  return {
    title: plain(head ?? String(data.title ?? kind)),
    body: plain(data.message ? String(data.message) : (body ?? "")),
    kind,
    category: declared || categoryOf(kind),
  };
}

function destinationOf(item: FeedItem): string {
  const url = item.data?.url;
  return typeof url === "string" && url ? url : "";
}

export default function KnockNotificationBell() {
  const ctx = useKnock();
  const state = useKnockFeedState(ctx?.feed);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onClick); };
  }, [open]);

  const unreadCount = state?.metadata?.unread_count ?? 0;
  useEffect(() => {
    // Installed app icon count (Android, desktop and iOS home-screen apps).
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    try {
      if (unreadCount > 0) void nav.setAppBadge?.(unreadCount)?.catch?.(() => undefined);
      else void nav.clearAppBadge?.()?.catch?.(() => undefined);
    } catch { /* badge unsupported */ }
  }, [unreadCount]);

  if (!ctx) return null;
  const items = (state?.items ?? []) as unknown as FeedItem[];
  const unread = state?.metadata?.unread_count ?? 0;
  const hasMore = Boolean(state?.pageInfo?.after);
  const loading = state?.networkStatus === "loading" || state?.networkStatus === "fetchMore";

  function openItem(item: FeedItem) {
    if (!item.read_at) void ctx!.feed.markAsRead(item as never);
    const dest = destinationOf(item);
    if (dest) {
      // The service worker and the APK both use this same router, so a tap
      // always lands on the page the notification describes.
      dispatchPushNavigate(dest);
    } else {
      const { category } = itemText(item);
      const view = CATEGORY_VIEW[category] ?? "notifications";
      window.dispatchEvent(new CustomEvent<string>("aoh-open-view", { detail: view }));
    }
    setOpen(false);
  }

  function viewAll() {
    window.dispatchEvent(new CustomEvent<string>("aoh-open-view", { detail: "notifications" }));
    setOpen(false);
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 sm:h-11 sm:w-11"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-[20px] place-items-center rounded-full bg-amber-500 px-1 text-[11px] font-bold text-black ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top,0px))] z-50 max-h-[70vh] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96 sm:max-w-[calc(100vw-2rem)]">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => void ctx.feed.markAllAsArchived()}
              className="ml-auto mr-3 inline-flex items-center gap-1 text-xs font-medium text-rose-600 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear all
            </button>
            <button type="button" disabled={unread === 0} onClick={() => void ctx.feed.markAllAsRead()} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 disabled:opacity-40">
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          </div>
          <ul className="max-h-[56vh] divide-y divide-slate-100 overflow-y-auto">
            {items.length === 0 && !loading && <li className="px-4 py-8 text-center text-sm text-slate-500">You are all caught up.</li>}
            {items.map((item) => {
              const { title, body, category } = itemText(item);
              const Icon = CATEGORY_ICON[category] ?? Bell;
              return (
                <li key={item.id}>
                  <button type="button" onClick={() => openItem(item)} className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-emerald-50 ${item.read_at ? "" : "bg-emerald-50/50"}`}>
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        {!item.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-label="Unread" />}
                        <span className="block text-sm font-medium">{title}</span>
                      </span>
                      {body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600">{body}</span>}
                      <span className="mt-1 block text-[11px] text-slate-400">{new Date(item.inserted_at).toLocaleString()}</span>
                    </span>
                  </button>
                </li>
              );
            })}
            {loading && <li className="grid place-items-center py-4"><Loader2 className="h-4 w-4 animate-spin text-slate-400" /></li>}
          </ul>
          {hasMore && !loading && (
            <button type="button" onClick={() => void ctx.feed.fetchNextPage()} className="w-full border-t border-slate-100 py-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50">
              Load older notifications
            </button>
          )}
          <button type="button" onClick={viewAll} className="w-full border-t border-slate-100 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">
            View all notifications
          </button>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle, ChevronDown, LogOut, Menu, Search, X,
  RefreshCw, Globe, Loader2, Sparkles, type LucideIcon,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { cn } from "@/aoh/lib/utils";
import PortalInbox from "./portal/PortalInbox";
import KnockNotificationBell from "./notifications/KnockNotificationBell";
import { portalViewLabel, PORTAL_NAV_GROUPS, PORTAL_VIEWS, usePortalViewContext } from "../portalViews";
import { NAV_PARENT_VIEW, NAV_RELEVANCE_RANK } from "../portalViews";
import { LanguageSwitcher, useLocale } from "@/aoh/lib/locale";
import UserAvatar from "./UserAvatar";
import BrandLockup from "./brand/BrandLockup";
import { displayRole } from "@/aoh/lib/roleDisplay";
import { Button } from "@/aoh/components/ui/button";
import { useAssistantVisibility } from "../context/AssistantVisibility";
import { sidebarPalette } from "@/aoh/lib/portalTheme";

/** Extra words so searching natural terms finds the right module. */
const SEARCH_HINTS: Record<string, string> = {
  dashboard: "home overview my portal workspace",
  messages: "chat inbox dm direct group typing live",
  people: "students staff teachers users directory accounts",
  "admissions-inbox": "applications applicants enquiries apply",
  "course-player": "my learning courses lessons course player lesson builder study materials training library self paced course plan academic approvals",
  assignments: "assessments assignments grade evaluation quizzes exams report card grade appeals grade sheets results",
  "cohort-learning": "classes schedule cohorts timetable study calendar study plan virtual classroom",
  fees: "finance fees receipts pay payments invoices payment confirmations",
  "certificates": "certificates awards diploma verification credentials",
  helpdesk: "help support helpdesk tickets reference letters policies portal guide",
  "notifications": "notifications alerts settings notification centre",
  programs: "programmes programs cohorts attendance coordinator builder",
  website: "website cms blog promotions pop-ups opportunities vacancies businesses",
  "announcements": "notices bulletin news",
  insights: "analytics reports charts",
  "entrance-control": "aptitude entrance test exam",
  operations: "operations resources enquiries audit hub",
  "email-outbox": "emails sent queue failed",
  settings: "system configuration branding roles permissions",
};

export const panelClass =
  "aoh-gold-border rounded-2xl border border-emerald-900/10 bg-white shadow-sm shadow-emerald-900/5 dark:border-white/10 dark:bg-slate-900 dark:shadow-none";

const toneMap = {
  emerald: "from-emerald-600 to-emerald-800 text-emerald-50",
  amber: "from-amber-500 to-amber-600 text-amber-950",
  slate: "from-slate-700 to-slate-900 text-slate-50",
  rose: "from-rose-500 to-rose-700 text-rose-50",
} as const;

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="break-words text-xl font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 break-words text-sm text-slate-500 dark:text-slate-300">{subtitle}</p>}
      </div>
      {action && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "emerald",
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  tone?: keyof typeof toneMap;
}) {
  return (
    <div className={cn(panelClass, "min-w-0 p-3 sm:p-4")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-300">
            {label}
          </p>
          <p className="mt-2 break-words text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{value}</p>
        </div>
        <span
          className={cn(
            "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br",
            toneMap[tone],
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
      </div>
      {hint && <p className="mt-3 text-xs text-slate-500 dark:text-slate-300">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  icon: Icon,
}: {
  title: string;
  hint?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-emerald-900/15 bg-white/60 px-4 py-12 text-center dark:border-white/15 dark:bg-slate-900/60">
      {Icon && <Icon className="mb-3 h-8 w-8 text-emerald-700/60 dark:text-emerald-300/80" />}
      <p className="text-sm font-medium text-slate-700 dark:text-slate-100">{title}</p>
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">{hint}</p>}
    </div>
  );
}

const statusTone: Record<string, string> = {
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-100",
  active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-100",
  completed: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-100",
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-100",
  submitted: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-100",
  draft: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-100",
  revision_requested: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-100",
  rejected: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-100",
  cancelled: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-100",
};

/** Capitalised status chip reused across academic planning, the learning path and progress views. */
export function Status({ value }: { value: string }) {
  return <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize", statusTone[value] ?? "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-100")}>{value.replaceAll("_", " ")}</span>;
}

/** Shared "the backend migration isn't applied yet" / fetch-failed panel with a retry action. */
export function SetupError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Academic planning is unavailable</p>
          <p className="mt-1 text-sm text-amber-900/80">{message}</p>
        </div>
        <Button size="sm" variant="outline" onClick={retry}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Retry</Button>
      </div>
    </div>
  );
}

const GROUP_BG: Record<string, string> = {
  overview: "bg-[#51865f]",
  administration: "bg-[#46744c]",
  learning: "bg-[#377043]",
  finance: "bg-[#428651]",
  community: "bg-[#549d61]",
  system: "bg-[#348d4c]",
};

function sidebarGroupLabel(role: string | null): string {
  if (role === "Student") return "Student Desk";
  if (role === "Teacher-Instructor" || role === "Teacher") return "Instructor Desk";
  if (role === "Super Admin" || role === "School Admin") return "Administration";
  return "Staff Desk";
}
function Pop({
  trigger,
  align = "right",
  children,
}: {
  trigger: ReactNode;
  align?: "right" | "left";
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
      >
        {trigger}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            data-assistant-cover
            className={cn(
              "fixed inset-x-3 top-16 z-50 mt-2 max-h-[70vh] overflow-auto rounded-2xl border border-emerald-900/10 bg-white p-2 shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:w-72",
              align === "right" ? "sm:right-0" : "sm:left-0",
            )}
          >
            {children(() => setOpen(false))}
          </div>
        </>
      )}
    </div>
  );
}

export default function Navigation({
  view,
  onNavigate,
  onExitToPublic,
  banner,
  children,
}: {
  view: string;
  onNavigate: (v: string) => void;
  onExitToPublic?: () => void;
  /** Sticky strip rendered inside the header, directly under the top bar. */
  banner?: ReactNode;
  children: ReactNode;
}) {
  const { state, currentUser, logout, resetDemoData } = useApp();
  const [reloading, setReloading] = useState(false);
  // Build the visible views list directly from the static registry using the
  // current user context. This avoids calling useVisiblePortalViews() here
  // (which internally calls useApp() again) to keep the hook chain simple.
  const ctx = usePortalViewContext();
  const views = PORTAL_VIEWS.filter((v) => v.visible(ctx) && v.sidebar !== false).sort((a, b) => {
    const ra = NAV_RELEVANCE_RANK.get(a.key) ?? 999;
    const rb = NAV_RELEVANCE_RANK.get(b.key) ?? 999;
    return ra - rb;
  });
  const activeNavKey = NAV_PARENT_VIEW[view] ?? view;
  const [drawer, setDrawer] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    administration: true,
    learning: true,
    finance: true,
    community: true,
    system: true,
    more: true,
  });
  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => ({ ...prev, [id]: prev[id] === false ? true : false }));
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Mobile drawer: lock the page behind it, close on Escape or when the
  // viewport grows to the desktop sidebar, keep Tab inside the sheet and hand
  // focus back to the menu button on close.
  useEffect(() => {
    if (!drawer) return;
    const root = document.documentElement;
    const previousBody = document.body.style.overflow;
    const previousRoot = root.style.overflow;
    document.body.style.overflow = "hidden";
    root.style.overflow = "hidden";

    const focusables = () =>
      Array.from(
        drawerRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.offsetParent !== null);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(false);
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = !!drawerRef.current?.contains(active);
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };

    const desktop = window.matchMedia("(min-width: 1024px)");
    const onDesktop = () => setDrawer(false);

    document.addEventListener("keydown", onKeyDown);
    desktop.addEventListener("change", onDesktop);
    const raf = window.requestAnimationFrame(() => focusables()[0]?.focus());

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      desktop.removeEventListener("change", onDesktop);
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = previousBody;
      root.style.overflow = previousRoot;
      menuButtonRef.current?.focus();
    };
  }, [drawer]);

  // Measures the real header height so the sticky sidebar's offset/height
  // stays in sync with it (instead of assuming a fixed 4rem header).
  // The public site's scrolling announcement bar is not repeated in the portal.
  const headerRef = useRef<HTMLElement>(null);
  const [topOffset, setTopOffset] = useState(64);

  useEffect(() => {
    const recompute = () => setTopOffset(headerRef.current?.offsetHeight ?? 64);
    recompute();
    const observer = new ResizeObserver(recompute);
    if (headerRef.current) observer.observe(headerRef.current);
    return () => observer.disconnect();
  }, []);

  // Tag every portal table with its column names so phones can show each row
  // as a card with clear labels instead of a sideways-scrolling table.
  useEffect(() => {
    const labelTables = () => {
      document.querySelectorAll<HTMLTableElement>(".portal-main table").forEach((table) => {
        const headers = Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent ?? "").replace(/\s+/g, " ").trim());
        if (headers.length === 0) return;
        if (table.getAttribute("data-aoh-cards") !== "true") table.setAttribute("data-aoh-cards", "true");
        table.querySelectorAll("tbody tr").forEach((row) => {
          Array.from(row.children).forEach((cell) => {
            if (cell.tagName !== "TD") return;
            const td = cell as HTMLTableCellElement;
            const span = Number(td.getAttribute("colspan") ?? "1");
            const label = span > 1 ? "" : (headers[td.cellIndex] ?? "");
            if (td.getAttribute("data-label") !== label) td.setAttribute("data-label", label);
          });
        });
      });
    };
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        labelTables();
      });
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);
  const { t } = useLocale();

  const { setHidden: hideAssistant } = useAssistantVisibility();
  // The messaging workspace is a full working surface: keep the assistant out of its way.
  useEffect(() => {
    if (view !== "messages") return;
    hideAssistant(true);
    return () => hideAssistant(false);
  }, [view, hideAssistant]);

  const go = (v: string) => {
    onNavigate(v);
    setDrawer(false);
    setMobileSearchOpen(false);
    setQuery("");
  };

  const viewByKey = useMemo(() => new Map(views.map((v) => [v.key, v])), [views]);
  const groupedNav = useMemo(() => {
    const seen = new Set<string>();
    const groups: { id: string; label: string; items: string[] }[] = PORTAL_NAV_GROUPS.map((g) => {
      const items = g.keys.filter((key) => viewByKey.has(key));
      items.forEach((key) => seen.add(key));
      return { id: g.id, label: g.label, items };
    }).filter((g) => g.items.length > 0);
    const leftover = views.filter((v) => !seen.has(v.key));
    if (leftover.length > 0) {
      groups.push({ id: "more", label: "More", items: leftover.map((v) => v.key) });
    }
    return groups;
  }, [viewByKey, views]);

  const palette = sidebarPalette(state.themeSettings);
  const light = state.themeSettings.sidebarTheme === "light";

  type SearchHit = { id: string; label: string; sub: string; go: string; Icon?: LucideIcon; avatarUrl?: string };
  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const groupOf = (key: string) => PORTAL_NAV_GROUPS.find((g) => g.keys.includes(key))?.label ?? "More";
    const modules = views
      .map((v) => {
        const label = portalViewLabel(v, ctx);
        const group = groupOf(v.key);
        const hay = `${label} ${group} ${v.key.replace(/-/g, " ")} ${SEARCH_HINTS[v.key] ?? ""}`.toLowerCase();
        const rank = label.toLowerCase().startsWith(q) ? 0 : label.toLowerCase().includes(q) ? 1 : hay.includes(q) ? 2 : 9;
        return { rank, hit: { id: `m-${v.key}`, label, sub: group, go: v.key, Icon: v.icon } as SearchHit };
      })
      .filter((m) => m.rank < 9)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 8)
      .map((m) => m.hit);
    const target = viewByKey.has("people") ? "people" : "messages";
    const people = state.users
      .filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 4)
      .map((u) => ({ id: u.id, label: u.name, sub: displayRole(u.role), avatarUrl: u.avatarUrl, go: target }));
    return [...modules, ...people];
  }, [query, state.users, views, viewByKey, ctx]);

  // Ctrl/Cmd+K or "/" focuses whichever search box is visible. On phones the
  // top-bar search panel opens first if it is closed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement | null)?.isContentEditable;
      if (!((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing))) return;
      const box = Array.from(document.querySelectorAll<HTMLInputElement>("[data-portal-search]")).find((el) => el.offsetParent !== null);
      if (box) {
        e.preventDefault();
        box.focus();
        return;
      }
      if (window.matchMedia("(max-width: 767px)").matches) {
        e.preventDefault();
        setMobileSearchOpen(true);
        window.setTimeout(() => {
          document.querySelector<HTMLInputElement>("#portal-mobile-search [data-portal-search]")?.focus();
        }, 60);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The mobile top-bar search panel takes focus when it opens and closes on Escape.
  useEffect(() => {
    if (!mobileSearchOpen) return;
    const field = document.querySelector<HTMLInputElement>("#portal-mobile-search [data-portal-search]");
    field?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSearchOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileSearchOpen]);

  const renderSearch = (wrap: string, panel: string, input: string) => (
    <div className={cn("relative", wrap)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        data-portal-search
        type="search"
        role="combobox"
        aria-label="Search modules and people"
        aria-expanded={query.trim().length > 0}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && results[0]) { e.preventDefault(); go(results[0].go); }
          else if (e.key === "Escape") setQuery("");
        }}
        placeholder="Search modules, people…  ( / )"
        className={cn("rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15", input)}
      />
      {query.trim() && (
        <div data-assistant-cover role="listbox" className={cn("absolute top-full z-50 mt-2 max-h-80 overflow-auto rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl", panel)}>
          {results.length === 0 ? (
            <p className="px-3 py-3 text-sm text-slate-500">No matching module or person.</p>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => go(r.go)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-100"
              >
                {r.Icon ? (
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-black text-white"><r.Icon className="h-4 w-4" /></span>
                ) : (
                  <UserAvatar user={{ id: r.id, name: r.label, avatarUrl: r.avatarUrl }} className="h-8 w-8 text-[11px]" />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">{r.label}</span>
                  <span className="block truncate text-[11px] text-slate-500">{r.Icon ? `Module · ${r.sub}` : r.sub}</span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );

  const renderNavButton = (key: string) => {
    const v = viewByKey.get(key);
    if (!v) return null;
    const Icon = v.icon;
    const label = portalViewLabel(v, ctx);
    const active = activeNavKey === v.key;
    return (
      <button
        key={v.key}
        type="button"
        onClick={() => go(v.key)}
        data-component-id={`nav-${v.key}`}
        aria-current={active ? "page" : undefined}
        title={t(label)}
        className={cn(
          "group flex min-h-[44px] w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] font-medium leading-tight transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 lg:min-h-[38px] lg:py-1",
          palette.item,
          palette.itemHover,
          active && palette.active,
          active && (light ? "bg-emerald-800 text-white" : "bg-white/15"),
        )}
      >
        <span
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-colors",
            active ? palette.iconActive : palette.icon,
            !active && palette.iconHover,
          )}
        >
          <Icon className="h-4 w-4 shrink-0" />
        </span>
        <span className="min-w-0 flex-1 truncate">{t(label)}</span>
        {active && <span className="h-5 w-1 shrink-0 rounded-full bg-white/70" aria-hidden="true" />}
      </button>
    );
  };

  const sidebar = (
    <nav
      aria-label="Portal sections"
      className={cn("flex h-full min-h-0 flex-1 touch-pan-y flex-col gap-1.5 overflow-y-auto overscroll-contain px-2 pb-2 pt-2.5 [-webkit-overflow-scrolling:touch] [scrollbar-color:rgba(148,163,184,.45)_transparent] [scrollbar-width:thin]", palette.shell)}
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
    >
      <p className="mx-1 mb-1 hidden items-center gap-2 rounded-xl bg-transparent px-3 py-2 text-[13px] font-bold uppercase tracking-[0.14em] text-white shadow-sm shadow-black/20 lg:flex">
        <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        <span className="truncate">{sidebarGroupLabel(ctx.role)}</span>
      </p>
      {groupedNav.map((group) => {
        const isOpen = openGroups[group.id] !== false;
        return (
          <div key={group.id} className={cn("flex flex-col gap-1 rounded-2xl p-1", palette.panel)}>
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              aria-expanded={isOpen}
              aria-controls={`portal-nav-group-${group.id}`}
              className={cn("flex min-h-[44px] items-center gap-1.5 rounded-none px-2 py-1 text-left text-[12px] font-bold uppercase tracking-wider text-white ring-1 ring-white/10 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50 lg:min-h-[36px]", GROUP_BG[group.id] ?? "bg-black")}
            >
              <span className="flex-1 truncate">{group.label}</span>
              <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-white">
                {group.items.length}
              </span>
              <ChevronDown className={cn("h-4 w-4 shrink-0 text-white transition-transform", isOpen ? "rotate-180" : "rotate-0")} />
            </button>
            {isOpen && (
              <div id={`portal-nav-group-${group.id}`} className={cn("ml-2 flex flex-col gap-1 border-l-2 py-1 pl-2", palette.divider)}>
                {group.items.map((key) => renderNavButton(key))}
              </div>
            )}
          </div>
        );
      })}
      <div className="mt-1 flex flex-wrap gap-1.5 border-t border-slate-100 pt-1.5 dark:border-white/10">
        {onExitToPublic && (
          <button
            type="button"
            onClick={onExitToPublic}
            title="View public website"
            aria-label="View public website"
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#575757] px-2 py-1.5 text-white shadow-sm shadow-emerald-900/20 transition hover:brightness-110 lg:min-h-[40px]"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/15 ring-1 ring-white/25">
              <Globe className="h-[20px] w-[20px] shrink-0" />
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (reloading) return;
            setReloading(true);
            setDrawer(false);
            void resetDemoData().finally(() => setReloading(false));
          }}
          disabled={reloading}
          aria-busy={reloading}
          title={reloading ? "Reloading live data" : "Reload live data"}
          aria-label={reloading ? "Reloading live data" : "Reload live data"}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-2 py-1.5 text-slate-500 shadow-sm transition hover:border-emerald-200 hover:bg-emerald-50/60 hover:text-slate-700 disabled:opacity-70 lg:min-h-[40px]"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-slate-100 to-emerald-100/60 text-emerald-700 ring-1 ring-emerald-900/10">
            {reloading ? <Loader2 className="h-[20px] w-[20px] shrink-0 animate-spin" /> : <RefreshCw className="h-[20px] w-[20px] shrink-0" />}
          </span>
        </button>
        <button
          type="button"
          onClick={logout}
          className="mt-1 hidden min-h-[40px] w-full items-center gap-1.5 rounded-full border border-rose-200/80 bg-white/80 px-2.5 py-1.5 text-[13px] font-medium leading-snug text-rose-700 shadow-sm transition hover:border-rose-300 hover:bg-rose-50 lg:flex"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-900/10">
            <LogOut className="h-[20px] w-[20px] shrink-0" />
          </span>
          Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-[100dvh] bg-[#f6f8f7] text-slate-900">
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-slate-800 bg-black/95 pt-[env(safe-area-inset-top)] text-white backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-2 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:gap-3 sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] lg:gap-4 lg:pl-[max(1.25rem,env(safe-area-inset-left))] lg:pr-[max(1.25rem,env(safe-area-inset-right))]">
          <button
            ref={menuButtonRef}
            type="button"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 sm:h-11 sm:w-11 lg:hidden"
            onClick={() => setDrawer(true)}
            aria-label="Open navigation"
            aria-haspopup="dialog"
            aria-expanded={drawer}
            aria-controls="portal-mobile-drawer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex min-w-0 shrink-0 items-center">
            <BrandLockup
              logoUrl={state.websiteSettings.logos?.portal || state.websiteSettings.logoUrl}
              academyName={state.websiteSettings.academyName || state.settings.academyName}
              displayName="AFRICA OF HOPE"
              tagline={state.websiteSettings.tagline || "Institutional Training Academy"}
              tone="dark"
              size="md"
              logoClassName="h-8 w-auto max-w-[48px] sm:h-10 sm:max-w-[110px] md:h-11 md:max-w-[150px] lg:h-12 lg:max-w-[180px] xl:h-[52px] xl:max-w-[200px]"
              nameClassName="hidden max-w-[150px] lg:block xl:max-w-[190px]"
              taglineClassName="hidden xl:block"
            />
          </div>

          {renderSearch("mx-auto hidden w-full max-w-[22rem] min-w-0 md:block", "left-0 right-0 w-full", "h-10 w-full")}

          <div className="flex min-w-0 flex-1 flex-nowrap items-center justify-between gap-2 md:flex-none md:justify-end md:gap-3 lg:gap-4">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((open) => !open)}
              aria-label={mobileSearchOpen ? "Close search" : "Search modules and people"}
              aria-expanded={mobileSearchOpen}
              aria-controls="portal-mobile-search"
              className={cn(
                "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 sm:h-11 sm:w-11 md:hidden",
                mobileSearchOpen && "bg-white/15",
              )}
            >
              {mobileSearchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
            </button>
            <PortalInbox />
            <div className="shrink-0 text-white"><KnockNotificationBell /></div>
            <LanguageSwitcher tone="dark" className="hidden shrink-0 items-center sm:flex" />
            {onExitToPublic && (
              <button
                type="button"
                onClick={onExitToPublic}
                className="hidden h-10 shrink-0 items-center gap-2 rounded-xl border border-emerald-900/10 bg-white px-3 text-sm font-medium text-emerald-800 transition hover:bg-emerald-50 xl:flex xl:h-11"
              >
                <Globe className="h-4 w-4" /> Website
              </button>
            )}

            <button
              type="button"
              onClick={() => go("profile")}
              title="My profile"
              aria-label="Open my profile"
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl p-0 text-left transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 sm:h-11 sm:w-auto sm:justify-start sm:gap-2 sm:px-2",
                view === "profile" && "bg-white/10",
              )}
            >
              {currentUser ? (
                <UserAvatar noProfile user={currentUser} className="h-8 w-8 text-xs ring-2 ring-white/20 sm:h-9 sm:w-9" />
              ) : (
                <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-800 text-xs font-semibold text-amber-400 sm:h-9 sm:w-9">AO</span>
              )}
              <span className="hidden min-w-0 leading-tight xl:block">
                <span className="block max-w-[110px] truncate text-sm font-medium text-white 2xl:max-w-[140px]">
                  {currentUser?.name}
                </span>
                <span className="block max-w-[110px] truncate text-[11px] text-white/70 2xl:max-w-[140px]">{currentUser?.title ?? currentUser?.email}</span>
              </span>
            </button>

          </div>
        </div>
        {mobileSearchOpen && (
          <div id="portal-mobile-search" className="border-t border-white/10 px-3 pb-3 pt-2 md:hidden">
            {renderSearch("w-full", "left-0 right-0 w-full", "h-11 w-full")}
          </div>
        )}
        {banner}
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        <aside
          className="sticky hidden w-72 shrink-0 overflow-hidden border-r border-emerald-100/70 bg-gradient-to-b from-white via-emerald-50/50 to-amber-50/40 shadow-[4px_0_24px_-12px_rgba(6,78,59,0.25)] lg:block print:hidden dark:border-white/10 dark:from-slate-950 dark:via-emerald-950/30 dark:to-slate-950"
          style={{ top: topOffset, height: `calc(100dvh - ${topOffset}px)` }}
        >
          <div className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 border-b border-slate-100 p-3">
              <BrandLockup logoUrl={state.websiteSettings.logos?.portal || state.websiteSettings.logoUrl} academyName={state.websiteSettings.academyName} displayName="AOH-PORTAL" size="sm" showTagline={false} className="w-full min-w-0 items-center gap-2" logoClassName="h-7 w-auto shrink-0" nameClassName="min-w-0 flex-1 truncate whitespace-nowrap text-xs leading-none tracking-[0.12em]" />
            </div>
            {sidebar}
          </div>
        </aside>
        <main
          className={cn(
            "portal-main min-w-0 max-w-full flex-1",
            view === "messages"
              ? "flex min-h-0 flex-col overflow-hidden p-0"
              : "overflow-x-clip p-3 sm:p-5 lg:p-6 xl:p-8",
          )}
          style={view === "messages" ? { height: `calc(100dvh - ${topOffset}px)` } : undefined}
        >
          {children}
        </main>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px]" onClick={() => setDrawer(false)} aria-hidden="true" />
          <div
            ref={drawerRef}
            id="portal-mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Portal navigation"
            className="aoh-drawer absolute inset-y-0 left-0 flex max-h-[100dvh] w-[min(19rem,92vw)] flex-col overflow-hidden rounded-r-3xl border-r-[3px] border-[#D4AF37] bg-gradient-to-b from-white via-emerald-50/40 to-amber-50/50 shadow-2xl shadow-emerald-950/30 dark:from-slate-950 dark:via-emerald-950/40 dark:to-slate-950"
          >
            <div className="shrink-0 border-b border-white/10 bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-800 px-3 py-3 text-white shadow-md shadow-emerald-950/20">
              <div className="flex items-start gap-2.5">
                <UserAvatar
                  noProfile
                  user={currentUser ?? { name: "Guest" }}
                  className="h-11 w-11 shrink-0 text-sm ring-2 ring-white/25"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{currentUser?.name ?? "Portal member"}</p>
                  <p className="truncate text-[11px] text-white/70">
                    {currentUser?.title ?? (currentUser ? displayRole(currentUser.role) : "")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawer(false)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-white outline-none transition hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300/70"
                  aria-label="Close navigation"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-3 flex flex-nowrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => go("profile")}
                  className="inline-flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-white px-3 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                >
                  My profile
                </button>
                <button
                  type="button"
                  onClick={() => { setDrawer(false); logout(); }}
                  className="inline-flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-[#D4AF37] px-3 text-xs font-semibold text-white shadow-sm shadow-black/20 transition hover:bg-[#C19A2B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                >
                  Sign out
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">{sidebar}</div>
          </div>
        </div>
      )}
    </div>
  );
}

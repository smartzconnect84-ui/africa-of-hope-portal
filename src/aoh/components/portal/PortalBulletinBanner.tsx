import { useMemo } from "react";
import { ArrowRight, Megaphone } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { isAnnouncementLiveFor } from "@/aoh/lib/announcements";
import { cn } from "@/aoh/lib/utils";

const MAX_ITEMS = 2;

/**
 * Static bulletin banner at the top of the portal. It lists the newest live
 * bulletins and never scrolls or animates, so every notice stays readable.
 */
export default function PortalBulletinBanner({ onOpen }: { onOpen: () => void }) {
  const { state, currentUser } = useApp();
  const role = currentUser?.role;

  const items = useMemo(() => {
    const now = Date.now();
    return state.announcements
      .filter((a) => {
        if (a.status === "scheduled" && !a.scheduledAt) return false;
        return isAnnouncementLiveFor(a, role, now);
      })
      .map((a) => ({
        id: a.id,
        urgent: a.category === "Urgent",
        category: a.category,
        title: a.title,
        body: a.body,
      }));
  }, [state.announcements, role]);

  if (items.length === 0) return null;

  const shown = items.slice(0, MAX_ITEMS);
  const remaining = items.length - shown.length;

  return (
    <section
      aria-label="Bulletin banner"
      className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-emerald-950 shadow-sm sm:px-4"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-400">
          <Megaphone className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-800">Bulletin</p>
          <ul className="mt-1 space-y-1">
            {shown.map((item) => (
              <li key={item.id} className="text-xs leading-snug">
                <span
                  className={cn(
                    "mr-1.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase",
                    item.urgent ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-800",
                  )}
                >
                  {item.category}
                </span>
                <span className="font-semibold">{item.title}</span>
                {item.body ? <span className="text-emerald-900/80"> — {item.body}</span> : null}
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex shrink-0 items-center gap-1 self-center rounded-lg px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          {remaining > 0 ? `View all (${items.length})` : "View all"}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

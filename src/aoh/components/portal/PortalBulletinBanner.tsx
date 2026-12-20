import { useMemo } from "react";
import { ArrowRight, Megaphone } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { isAnnouncementLiveFor } from "@/aoh/lib/announcements";
import Marquee from "@/aoh/components/animata/container/marquee";

/**
 * Bulletin banner for the portal. Navigation renders it inside the sticky
 * header, directly under the top bar, so it stays visible on every portal
 * page from top to bottom of the scroll. The newest live bulletins scroll
 * across the strip, pause on hover, and stay still for users who prefer
 * reduced motion. "View all" opens the Bulletin Board.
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
      }));
  }, [state.announcements, role]);

  if (items.length === 0) return null;

  return (
    <section
      aria-label="Bulletin banner"
      className="flex w-full min-w-0 items-center gap-2 border-0 border-b border-amber-300 bg-amber-50 px-3 py-2 text-emerald-950 shadow-md sm:px-4 print:hidden"
    >
      <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only" aria-live="polite">{items.map((i) => i.title).join(". ")}</span>
      <div className="min-w-0 flex-1 overflow-hidden">
        <Marquee
          repeat={2}
          pauseOnHover
          applyMask={false}
          className="min-w-0 overflow-hidden p-0 text-xs font-semibold [--duration:40s] [--gap:3rem]"
        >
          {items.map((item) => (
            <span key={item.id} className="whitespace-nowrap" aria-hidden="true">
              <span
                className={
                  item.urgent
                    ? "mr-1.5 inline-block rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700"
                    : "mr-1.5 inline-block rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-800"
                }
              >
                {item.category}
              </span>
              {item.title}
            </span>
          ))}
        </Marquee>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
      >
        View all
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </section>
  );
}

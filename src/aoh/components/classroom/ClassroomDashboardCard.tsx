import { useEffect, useState } from "react";
import { CalendarClock, Radio, Video } from "lucide-react";
import { supabase } from "@/aoh/integrations/supabase/client";
import { rememberClassroomTarget, type VirtualClassRow } from "@/aoh/lib/virtualClassroom";
import { Button } from "@/aoh/components/ui/button";
import { panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

function formatWhen(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short", day: "numeric", month: "short",
      hour: "2-digit", minute: "2-digit", timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

/**
 * Compact dashboard entry point for the Virtual Classroom. Students see the
 * live class or next scheduled class and can join without leaving the portal.
 * Instructors get a direct link to start or manage their classes.
 */
export default function ClassroomDashboardCard({ mode }: { mode: "student" | "instructor" }) {
  const [classes, setClasses] = useState<VirtualClassRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase
        .from("virtual_classes")
        .select("id, cohort_id, program_id, instructor_id, created_by, title, description, scheduled_start, duration_minutes, timezone, status, allow_chat, recording_available_to_students, started_at, ended_at, cancelled_at, created_at, updated_at")
        .in("status", ["scheduled", "live"])
        .order("scheduled_start", { ascending: true })
        .limit(20);
      if (!alive) return;
      if (!error) setClasses((data ?? []) as VirtualClassRow[]);
      setLoading(false);
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 30_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  const live = classes.find((c) => c.status === "live");
  const next = live ?? classes
    .filter((c) => c.status === "scheduled" && new Date(c.scheduled_start).getTime() + c.duration_minutes * 60_000 > Date.now())
    .sort((a, b) => new Date(a.scheduled_start).getTime() - new Date(b.scheduled_start).getTime())[0];

  function open(target?: VirtualClassRow) {
    if (target) rememberClassroomTarget(target.id);
    window.dispatchEvent(new CustomEvent<string>("aoh-open-view", { detail: "virtual-classroom" }));
  }

  if (loading) return null;

  return (
    <section className={cn(panelClass, "overflow-hidden")}>
      <div className="portal-on-dark flex flex-col gap-3 bg-gradient-to-r from-[#042417] via-[#06351f] to-[#0b4a2c] p-3 text-white sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-[#D4AF37]/50">
            {live ? <Radio className="h-5 w-5 animate-pulse text-rose-300" /> : <Video className="h-5 w-5 text-[#D4AF37]" />}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">AFRICA OF HOPE Virtual Classroom</p>
            {live ? (
              <>
                <h3 className="mt-1 break-words text-base font-semibold sm:text-lg">
                  <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-100">Live</span>
                  {live.title}
                </h3>
                <p className="mt-0.5 text-xs text-emerald-100/80">Your instructor has started this class. Join now inside the portal.</p>
              </>
            ) : next ? (
              <>
                <h3 className="mt-1 break-words text-base font-semibold sm:text-lg">Next live class: {next.title}</h3>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-emerald-100/80">
                  <CalendarClock className="h-3.5 w-3.5 text-[#D4AF37]" />
                  {formatWhen(next.scheduled_start, next.timezone)} · {next.duration_minutes} min
                </p>
              </>
            ) : (
              <>
                <h3 className="mt-1 text-base font-semibold sm:text-lg">No live class is scheduled yet</h3>
                <p className="mt-0.5 text-xs text-emerald-100/80">
                  {mode === "instructor"
                    ? "Schedule a class for one of your cohorts from Virtual Classroom."
                    : "When your instructor schedules a class, it will appear here with a join button."}
                </p>
              </>
            )}
          </div>
        </div>
        <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto">
          {live ? (
            <Button size="sm" className="w-full justify-center bg-[#D4AF37] text-emerald-950 hover:bg-[#c29f2e] sm:w-auto" onClick={() => open(live)}>
              <Video className="h-4 w-4" /> {mode === "instructor" ? "Enter classroom" : "Join class now"}
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="w-full justify-center border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white sm:w-auto" onClick={() => open()}>
              {mode === "instructor" ? "Open Virtual Classroom" : "View class schedule"}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

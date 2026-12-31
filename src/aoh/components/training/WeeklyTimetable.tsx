import { CalendarDays, Lock } from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { DAY_NAMES, prettyTime, type SlotKind, type TimetableSlot } from "@/aoh/lib/trainingPlans";

export interface TimetableEntry extends TimetableSlot {
  course?: string;
  mode?: string;
}

const KIND_STYLE: Record<SlotKind, { card: string; label: string }> = {
  online: { card: "border-emerald-200 bg-emerald-50 text-emerald-900", label: "Online cohort" },
  physical: { card: "border-amber-300 bg-amber-50 text-amber-950", label: "Physical / on-site" },
  self_paced: { card: "border-slate-300 bg-slate-50 text-slate-800", label: "Self-paced block" },
};

/** Weekly timetable preview / approved-schedule board (Monday to Saturday). */
export default function WeeklyTimetable({
  slots,
  emptyHint = "Your selected days and times will appear here before you submit.",
  compact = false,
}: {
  slots: TimetableEntry[];
  emptyHint?: string;
  compact?: boolean;
}) {
  const days = [1, 2, 3, 4, 5, 6].filter((d) => slots.some((s) => s.day_of_week === d) || !compact);
  if (slots.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-sm text-slate-500">
        <CalendarDays className="h-4 w-4 shrink-0" /> {emptyHint}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {days.map((d) => {
        const list = slots.filter((s) => s.day_of_week === d).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        return (
          <div key={d} className={cn("min-w-0 rounded-xl border p-2.5", list.length ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50/60")}>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{DAY_NAMES[d]}</p>
            <div className="mt-2 space-y-2">
              {list.length === 0 && <p className="text-[11px] text-slate-400">Free</p>}
              {list.map((s, i) => (
                <div key={`${s.day_of_week}-${s.starts_at}-${i}`} className={cn("rounded-lg border px-2 py-1.5", KIND_STYLE[s.kind].card)}>
                  <p className="text-xs font-semibold leading-tight">{prettyTime(s.starts_at)} – {prettyTime(s.ends_at)}</p>
                  <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wide opacity-80">{KIND_STYLE[s.kind].label}{s.kind === "physical" ? <Lock className="ml-1 inline h-2.5 w-2.5" /> : null}</p>
                  {s.course && <p className="mt-0.5 truncate text-[11px]" title={s.course}>{s.course}</p>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

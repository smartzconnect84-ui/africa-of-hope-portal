import { useEffect, useMemo, useState } from "react";
import { Bookmark, PlayCircle } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { academicApi } from "@/aoh/lib/academics";
import { trainingPlansApi } from "@/aoh/lib/trainingPlans";
import { requestLearningResume, useLearningMemory, type LearningMemory } from "@/aoh/lib/learningMemory";
import { useRealtimeRefresh } from "@/aoh/lib/useRealtimeRefresh";
import { Button } from "@/aoh/components/ui/button";
import { panelClass } from "../Navigation";

export function SavedLearningList({ rows, onResume }: { rows: LearningMemory[]; onResume: (row: LearningMemory) => void }) {
  const { state } = useApp();
  const [bookmarksOnly, setBookmarksOnly] = useState(false);
  const sorted = rows.filter((r) => bookmarksOnly ? r.bookmarked : r.last_opened_at).sort((a, b) => (b.last_opened_at || b.updated_at).localeCompare(a.last_opened_at || a.updated_at));
  return <div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-slate-900">{bookmarksOnly ? "Bookmarked lessons" : "Continue Learning"}</h2>
      <Button size="sm" variant="outline" aria-pressed={bookmarksOnly} onClick={() => setBookmarksOnly((v) => !v)}><Bookmark className="mr-1.5 h-4 w-4" />{bookmarksOnly ? "Show recent" : "Show bookmarks"}</Button>
    </div>
    {sorted.length ? <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{sorted.map((row) => <button type="button" key={row.unit_id} onClick={() => onResume(row)} className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-left transition hover:bg-emerald-100 focus-visible:outline-emerald-700">
      <p className="truncate text-xs font-semibold text-emerald-800">{state.programs.find((p) => p.id === row.program_id)?.title || "Your programme"}</p>
      <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900">{row.lesson_title}</p>
      <span className="mt-2 flex items-center gap-1.5 text-xs text-slate-600"><PlayCircle className="h-4 w-4" />Resume lesson{row.position_seconds > 0 ? ` · ${Math.floor(row.position_seconds / 60)}:${String(Math.floor(row.position_seconds % 60)).padStart(2, "0")}` : ""}{row.bookmarked && <Bookmark className="ml-auto h-3.5 w-3.5 fill-amber-400 text-amber-700" />}</span>
    </button>)}</div> : <p className="mt-3 text-sm text-slate-500">{bookmarksOnly ? "Use Bookmark lesson in My Courses to save a lesson here." : "Open a lesson in My Courses to start building your Continue Learning list."}</p>}
  </div>;
}

export default function ContinueLearning() {
  const { currentUser } = useApp();
  const memory = useLearningMemory(currentUser?.id);
  const [unitIds, setUnitIds] = useState<Set<string> | null>(null);
  const [unitTitles, setUnitTitles] = useState<Map<string, string> | null>(null);
  const [checked, setChecked] = useState(false);
  const [liveTick, setLiveTick] = useState(0);

  const accessKey = currentUser ? `${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}` : "";
  useRealtimeRefresh(
    "continue-learning",
    ["learning_units", ...(currentUser ? [{ table: "training_plans", filter: `student_id=eq.${currentUser.id}` }] : [])],
    () => setLiveTick((v) => v + 1),
    !!currentUser,
  );
  useEffect(() => {
    if (!currentUser) { setUnitIds(new Set()); setChecked(true); return; }
    let active = true;
    setChecked(false);
    const staff = currentUser.role !== "Student";
    const plansLoader = staff ? Promise.resolve([]) : trainingPlansApi.myPlans(currentUser.id).catch(() => []);
    void Promise.all([
      staff ? academicApi.units() : academicApi.units(currentUser.programIds, currentUser.cohortIds),
      plansLoader,
    ])
      .then(([list, plans]) => {
        if (!active) return;
        const approved = staff ? null : new Set(plans.filter((plan) => plan.status === "approved").map((plan) => plan.program_id));
        const visibleUnits = list.filter((u) => u.status === "approved" && !u.archived_at && (!approved || approved.has(u.program_id)));
        setUnitIds(new Set(visibleUnits.map((u) => u.id)));
        setUnitTitles(new Map(visibleUnits.map((u) => [u.id, u.title])));
        setChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setUnitIds(null);
        setChecked(true);
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, accessKey, liveTick]);

  // Drop saved rows for lessons that no longer exist or are no longer available.
  useEffect(() => {
    if (!memory.ready || !unitIds) return;
    const stale = memory.rows.filter((r) => !unitIds.has(r.unit_id)).map((r) => r.unit_id);
    if (stale.length) void memory.forget(stale);
  }, [memory.ready, memory.rows, memory.forget, unitIds]);

  // Keep saved lesson titles in step when an administrator renames a lesson.
  useEffect(() => {
    if (!memory.ready || !unitTitles) return;
    for (const row of memory.rows) {
      const title = unitTitles.get(row.unit_id);
      if (title && row.lesson_title !== title) {
        memory.save({ id: row.unit_id, program_id: row.program_id, title }, {});
      }
    }
  }, [memory.ready, memory.rows, memory.save, unitTitles]);

  const visibleRows = useMemo(
    () => (unitIds ? memory.rows.filter((r) => unitIds.has(r.unit_id)) : checked ? memory.rows : []),
    [memory.rows, unitIds, checked],
  );

  return <section className={`${panelClass} p-5`}>
    {!checked ? <p className="text-sm text-slate-500">Checking saved lessons…</p> : <SavedLearningList rows={visibleRows} onResume={requestLearningResume} />}
    <p className="mt-3 text-xs text-slate-500" role="status">{memory.ready ? memory.notice : "Loading saved learning…"}</p>
    {memory.notice.includes("only") && <Button variant="link" size="sm" onClick={() => void memory.retry()}>Retry sync</Button>}
  </section>;
}

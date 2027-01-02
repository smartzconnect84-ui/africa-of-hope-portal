import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  Headphones,
  Image as ImageIcon,
  Info,
  Layers,
  ListVideo,
  Loader2,
  Lock,
  PanelRight,
  PlayCircle,
  Presentation,
  Settings,
  Sparkles,
  StickyNote,
  Target,
  WifiOff,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { academicApi, type CohortSettings, type LearningUnit, type StudentProgressRow, type TrainingMaterial } from "@/aoh/lib/academics";
import { computeLeafLocks, settingsMap } from "@/aoh/lib/cohorts";
import { useLearningMemory, type LearningMemory } from "@/aoh/lib/learningMemory";
import { useRealtimeRefresh } from "@/aoh/lib/useRealtimeRefresh";
import { trainingPlansApi } from "@/aoh/lib/trainingPlans";
import {
  LESSON_TYPE_LABEL,
  buildUnitTree,
  flattenLeaves,
  formatBytesLabel,
  formatTime,
  materialFileName,
  materialIconLabel,
  materialKind,
  readViewerState,
  resolveLessonType,
  type MediaKind,
  type UnitNode,
  type ViewerState,
} from "@/aoh/lib/multimedia";
import { useLocale } from "@/aoh/lib/locale";
import { cn } from "@/aoh/lib/utils";
import { Badge } from "@/aoh/components/ui/badge";
import { Button } from "@/aoh/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { EmptyState, panelClass } from "../Navigation";
import { SavedLearningList } from "./ContinueLearning";
import MultimediaViewer from "../lms/MultimediaViewer";

const LOW_DATA_KEY = "aoh-course-player-low-data";

const KIND_ICON: Record<MediaKind, typeof PlayCircle> = {
  video: PlayCircle,
  image: ImageIcon,
  audio: Headphones,
  document: FileText,
  flipbook: BookOpen,
  epub: BookOpen,
  word: FileText,
  presentation: Presentation,
  interactive: Sparkles,
  link: FileText,
  unsupported: FileText,
};

function branchStats(node: UnitNode, completedIds: Set<string>): { total: number; done: number } {
  if (node.children.length === 0) return { total: 1, done: completedIds.has(node.unit.id) ? 1 : 0 };
  let total = 0;
  let done = 0;
  for (const child of node.children) {
    const stats = branchStats(child, completedIds);
    total += stats.total;
    done += stats.done;
  }
  return { total, done };
}

function OutlineNode({
  node,
  depth,
  expanded,
  onToggle,
  activeUnitId,
  completedIds,
  leafInfo,
  onSelect,
}: {
  node: UnitNode;
  depth: number;
  expanded: Record<string, boolean>;
  onToggle: (id: string) => void;
  activeUnitId: string | null;
  completedIds: Set<string>;
  leafInfo: Map<string, { locked: boolean; lockReason: string; index: number }>;
  onSelect: (unitId: string) => void;
}) {
  if (node.children.length > 0) {
    const open = expanded[node.unit.id] ?? true;
    const stats = branchStats(node, completedIds);
    const complete = stats.total > 0 && stats.done === stats.total;
    return (
      <div>
        <button
          type="button"
          onClick={() => onToggle(node.unit.id)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left transition hover:bg-emerald-50/70"
        >
          <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold", complete ? "bg-emerald-600 text-white" : "bg-emerald-100 text-emerald-800")}>
            {complete ? <CheckCircle2 className="h-4 w-4" /> : <Layers className="h-3.5 w-3.5" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-slate-900">{node.unit.title}</span>
            <span className="block text-[11px] font-medium text-slate-500">{stats.done}/{stats.total} lessons complete</span>
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", !open && "-rotate-90")} />
        </button>
        {open && (
          <div className="ml-5 space-y-0.5 border-l border-emerald-900/10 pl-2">
            {node.children.map((child) => (
              <OutlineNode
                key={child.unit.id}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                onToggle={onToggle}
                activeUnitId={activeUnitId}
                completedIds={completedIds}
                leafInfo={leafInfo}
                onSelect={onSelect}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const unit = node.unit;
  const done = completedIds.has(unit.id);
  const info = leafInfo.get(unit.id);
  const locked = Boolean(info?.locked);
  const isActive = activeUnitId === unit.id;
  const lessonType = unit.lesson_type ?? "mixed";
  const TypeIcon = KIND_ICON[lessonType === "flipbook" ? "flipbook" : lessonType === "video" ? "video" : lessonType === "image" ? "image" : lessonType === "audio" ? "audio" : "document"];
  return (
    <button
      type="button"
      disabled={locked}
      onClick={() => onSelect(unit.id)}
      aria-current={isActive ? "page" : undefined}
      title={locked ? info?.lockReason : unit.title}
      className={cn(
        "flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm transition",
        isActive ? "border-emerald-300 bg-emerald-50 shadow-sm" : "border-transparent hover:border-emerald-100 hover:bg-emerald-50/50",
        locked && "cursor-not-allowed opacity-55",
      )}
    >
      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", done ? "bg-emerald-600 text-white" : isActive ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600")}>
        {done ? <CheckCircle2 className="h-4 w-4" /> : locked ? <Lock className="h-3.5 w-3.5" /> : info?.index !== undefined ? info.index + 1 : <TypeIcon className="h-3.5 w-3.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-slate-800">{unit.title}</span>
        <span className="block truncate text-[11px] text-slate-400">
          {locked ? info?.lockReason : `${LESSON_TYPE_LABEL[lessonType] ?? "Lesson"}${unit.estimated_minutes ? ` · ${unit.estimated_minutes} min` : ""}`}
        </span>
      </span>
      {done && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Completed" />}
    </button>
  );
}

/**
 * Professional three-panel learning experience: course outline on the left,
 * multimedia viewer in the centre, lesson details/notes/progress on the right.
 * Students follow approved lessons in order; staff can preview every lesson.
 */
export default function CoursePlayer() {
  const { state, currentUser } = useApp();
  const { t } = useLocale();
  const isStudent = currentUser?.role === "Student";

  const [units, setUnits] = useState<LearningUnit[]>([]);
  const [materials, setMaterials] = useState<TrainingMaterial[]>([]);
  const [progress, setProgress] = useState<StudentProgressRow[]>([]);
  const [cohortSettingMap, setCohortSettingMap] = useState<Record<string, CohortSettings>>({});
  const [approvedProgramIds, setApprovedProgramIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cohortId, setCohortId] = useState("");
  const [activeUnitId, setActiveUnitId] = useState("");
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null);
  const [busyUnitId, setBusyUnitId] = useState("");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [notesDraft, setNotesDraft] = useState("");
  const [lowData, setLowData] = useState(() => { try { return localStorage.getItem(LOW_DATA_KEY) === "1"; } catch { return false; } });
  const [detailsOpen, setDetailsOpen] = useState(() => { try { return window.innerWidth >= 1280; } catch { return true; } });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const lastCohortKey = currentUser ? `aoh-course-player-last-cohort:${currentUser.id}` : "";
  const rememberCohort = useCallback((id: string) => {
    if (!lastCohortKey || !id) return;
    try { localStorage.setItem(lastCohortKey, id); } catch { /* storage unavailable */ }
  }, [lastCohortKey]);

  const accessKey = currentUser ? `${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}` : "";
  const memory = useLearningMemory(currentUser?.id);
  const memoryRowsRef = useRef<LearningMemory[]>([]);
  memoryRowsRef.current = memory.rows;
  const restoredUser = useRef<string | null>(null);
  const restoreTargetRef = useRef<string | null>(null);
  const allowOpenStampRef = useRef(false);
  const recordedInProgress = useRef<Set<string>>(new Set());
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [liveTick, setLiveTick] = useState(0);
  const liveRefreshRef = useRef(false);

  useRealtimeRefresh(
    "course-player",
    ["learning_units", "training_materials", "student_learning_progress", "cohort_settings"],
    () => { liveRefreshRef.current = true; setLiveTick((v) => v + 1); },
    !!currentUser,
  );

  const resume = useCallback((row: LearningMemory) => {
    const unit = units.find((u) => u.id === row.unit_id);
    if (!unit) {
      toast.info("That saved lesson is no longer in this course. Select a lesson from Course contents.");
      return;
    }
    if (unit.cohort_id) { setCohortId(unit.cohort_id); rememberCohort(unit.cohort_id); }
    setActiveUnitId(unit.id);
    setOutlineOpen(false);
  }, [units, rememberCohort]);

  // Load approved lessons, their multimedia attachments and the student's progress.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!currentUser) return;
      if (!liveRefreshRef.current) setLoading(true);
      setError("");
      try {
        const staff = currentUser.role !== "Student";
        const plans = staff ? [] : await trainingPlansApi.myPlans(currentUser.id).catch(() => []);
        const approved = new Set(plans.filter((plan) => plan.status === "approved").map((plan) => plan.program_id));
        const [u, m, p, cs] = await Promise.all([
          staff ? academicApi.units() : academicApi.units(currentUser.programIds, currentUser.cohortIds),
          staff ? academicApi.materials() : academicApi.materials(currentUser.programIds, currentUser.cohortIds),
          academicApi.myProgress(currentUser.cohortIds).catch(() => [] as StudentProgressRow[]),
          academicApi.cohortSettings().catch(() => [] as CohortSettings[]),
        ]);
        if (cancelled) return;
        const allowed = (programId: string) => staff || approved.has(programId);
        setApprovedProgramIds([...approved]);
        setUnits(u.filter((row) => row.status === "approved" && !row.archived_at && allowed(row.program_id)));
        setMaterials(m.filter((row) => row.status === "approved" && !row.archived_at && allowed(row.program_id)));
        setProgress(p);
        setCohortSettingMap(settingsMap(cs));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
        liveRefreshRef.current = false;
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, accessKey, liveTick]);

  useEffect(() => { try { localStorage.setItem(LOW_DATA_KEY, lowData ? "1" : "0"); } catch { /* storage unavailable */ } }, [lowData]);

  const availableCohorts = useMemo(() => {
    const list = state.cohorts.filter((c) => (isStudent ? Boolean(currentUser?.cohortIds.includes(c.id)) && approvedProgramIds.includes(c.programId) : true));
    return [...list].sort((a, b) => {
      const aHas = units.some((u) => u.cohort_id === a.id) ? 0 : 1;
      const bHas = units.some((u) => u.cohort_id === b.id) ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.name.localeCompare(b.name);
    });
  }, [state.cohorts, isStudent, currentUser?.cohortIds, units, approvedProgramIds]);

  // Restore the last opened course when the student returns, unless a lesson resume already chose one.
  useEffect(() => {
    if (cohortId || !lastCohortKey || availableCohorts.length === 0) return;
    let saved = "";
    try { saved = localStorage.getItem(lastCohortKey) || ""; } catch { /* ignore */ }
    if (saved && availableCohorts.some((c) => c.id === saved)) setCohortId(saved);
  }, [availableCohorts, cohortId, lastCohortKey]);

  const selectedCohort = availableCohorts.find((c) => c.id === cohortId) ?? availableCohorts[0] ?? null;
  const effectiveCohortId = selectedCohort?.id ?? "";
  const selectedProgram = state.programs.find((p) => p.id === selectedCohort?.programId);
  const cohortEnded = selectedCohort ? new Date(selectedCohort.endDate).getTime() < Date.now() : false;

  const cohortUnits = useMemo(
    () => units.filter((u) => u.cohort_id === effectiveCohortId || (!u.cohort_id && u.program_id === selectedCohort?.programId)),
    [units, effectiveCohortId, selectedCohort?.programId],
  );
  const tree = useMemo(() => buildUnitTree(cohortUnits), [cohortUnits]);
  const leaves = useMemo(() => flattenLeaves(tree), [tree]);
  const progressByUnit = useMemo(() => new Map(progress.map((r) => [r.learning_unit_id, r])), [progress]);
  const completedIds = useMemo(() => new Set(progress.filter((r) => r.status === "completed").map((r) => r.learning_unit_id)), [progress]);

  // Locks follow the cohort's progression + release settings (same rules the database enforces).
  const withLocks = useMemo(() => {
    const settings = effectiveCohortId ? cohortSettingMap[effectiveCohortId] : null;
    const locks = computeLeafLocks(cohortUnits, leaves, completedIds, settings);
    return leaves.map((leaf) => {
      const info = locks.get(leaf.unit.id);
      const locked = isStudent ? Boolean(info?.locked) : false;
      return { leaf, locked, lockReason: isStudent ? (info?.lockReason ?? "") : "" };
    });
  }, [leaves, cohortUnits, completedIds, isStudent, effectiveCohortId, cohortSettingMap]);

  const leafInfo = useMemo(() => new Map(withLocks.map((entry, index) => [entry.leaf.unit.id, { locked: entry.locked, lockReason: entry.lockReason, index }])), [withLocks]);

  const activeEntry = useMemo(() => {
    return (
      withLocks.find((entry) => entry.leaf.unit.id === activeUnitId && !entry.locked)
      ?? withLocks.find((entry) => !entry.locked && !completedIds.has(entry.leaf.unit.id))
      ?? withLocks.find((entry) => !entry.locked)
      ?? null
    );
  }, [withLocks, activeUnitId, completedIds]);

  const active = activeEntry?.leaf.unit ?? null;
  const activeIndex = active ? withLocks.findIndex((entry) => entry.leaf.unit.id === active.id) : -1;
  const activeRoot = activeEntry ? tree.find((node) => node.unit.id === activeEntry.leaf.rootId) : undefined;
  const currentChapter = active ? (units.find((u) => u.id === active.parent_id && u.id !== activeRoot?.unit.id) ?? activeRoot?.unit ?? null) : null;

  // Restore the last opened lesson once per signed-in account, after the course
  // tree and cloud memory are both available. Do not write a "last opened"
  // timestamp for the default lesson while the saved lesson is still loading.
  useEffect(() => {
    const userKey = currentUser?.id ?? "anon";
    if (!memory.ready || loading || restoredUser.current === userKey) return;
    restoredUser.current = userKey;
    let requested = "";
    try {
      const entry = JSON.parse(sessionStorage.getItem("aoh-resume-lesson") || "null");
      if (entry?.userId === currentUser?.id) requested = entry.unitId;
      sessionStorage.removeItem("aoh-resume-lesson");
    } catch { /* browser storage unavailable */ }
    const row = requested
      ? memory.rows.find((r) => r.unit_id === requested)
      : [...memory.rows]
        .filter((r) => r.last_opened_at && units.some((u) => u.id === r.unit_id))
        .sort((a, b) => (b.last_opened_at || "").localeCompare(a.last_opened_at || ""))[0];
    const selectable = row ? withLocks.some((entry) => entry.leaf.unit.id === row.unit_id && !entry.locked) : false;
    if (row && selectable) {
      restoreTargetRef.current = row.unit_id;
      allowOpenStampRef.current = false;
      resume(row);
      return;
    }
    restoreTargetRef.current = null;
    allowOpenStampRef.current = true;
    // Restore once per account, not after every autosave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memory.ready, loading, currentUser?.id]);

  // Enable last-opened stamps only after the restored lesson is on screen.
  useEffect(() => {
    if (restoreTargetRef.current && active?.id === restoreTargetRef.current) {
      restoreTargetRef.current = null;
      allowOpenStampRef.current = true;
    }
  }, [active?.id]);

  useEffect(() => {
    // A saved lesson restore is queued; do not replace it with the default lesson.
    if (restoreTargetRef.current) return;
    if (active && active.id !== activeUnitId) setActiveUnitId(active.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  const savedRows = useMemo(() => {
    const available = new Set(units.map((u) => u.id));
    return memory.rows.filter((r) => available.has(r.unit_id));
  }, [memory.rows, units]);

  // Saved rows for removed lessons must not keep failing account sync.
  useEffect(() => {
    if (loading || error || !memory.ready) return;
    const available = new Set(units.map((u) => u.id));
    const stale = memory.rows.filter((r) => !available.has(r.unit_id)).map((r) => r.unit_id);
    if (stale.length) void memory.forget(stale);
  }, [loading, error, memory.ready, memory.rows, memory.forget, units]);

  // Keep saved lesson titles in step when an administrator renames a lesson.
  useEffect(() => {
    if (loading || !memory.ready) return;
    for (const row of memory.rows) {
      const unit = units.find((u) => u.id === row.unit_id);
      if (unit && row.lesson_title !== unit.title) memory.save(unit, {});
    }
  }, [loading, memory.ready, memory.rows, memory.save, units]);

  const activeMaterials = useMemo(() => materials.filter((m) => active && m.learning_unit_id === active.id), [materials, active]);
  const activeMaterialKey = activeMaterials.map((m) => m.id).join("|");

  // Select the saved resource for the lesson when it opens and after cloud memory loads.
  useEffect(() => {
    if (!active) { setActiveMaterialId(null); return; }
    const savedResource = memoryRowsRef.current.find((r) => r.unit_id === active.id)?.resource_id;
    const preferred = activeMaterials.find((m) => m.id === savedResource)?.id ?? activeMaterials[0]?.id ?? null;
    setActiveMaterialId(preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, activeMaterialKey, memory.ready]);

  // Save last-opened time when a lesson is opened, after restore has settled.
  useEffect(() => {
    if (!active || !memory.ready || !restoredUser.current || !allowOpenStampRef.current) return;
    memory.save(active, { last_opened_at: new Date().toISOString() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, memory.ready]);

  // Load the saved notes when the lesson changes; drop unsaved timers from the previous lesson.
  useEffect(() => {
    if (notesTimer.current) { clearTimeout(notesTimer.current); notesTimer.current = null; }
    const row = memoryRowsRef.current.find((r) => r.unit_id === active?.id);
    setNotesDraft(readViewerState(row).notes ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, memory.ready]);

  // Mark a lesson as in progress when a student opens it.
  useEffect(() => {
    if (!isStudent || !active || cohortEnded || completedIds.has(active.id)) return;
    if (recordedInProgress.current.has(active.id)) return;
    recordedInProgress.current.add(active.id);
    let cancelled = false;
    academicApi.recordProgress(active.id, "in_progress").then(() => {
      if (cancelled) return;
      setProgress((prev) => prev.some((r) => r.learning_unit_id === active.id)
        ? prev.map((r) => r.learning_unit_id === active.id && r.status !== "completed" ? { ...r, status: "in_progress", progress_percent: Math.max(r.progress_percent, 50) } : r)
        : [...prev, { id: `local-${active.id}`, student_id: currentUser?.id ?? "", cohort_id: active.cohort_id ?? "", learning_unit_id: active.id, status: "in_progress", progress_percent: 50 } as StudentProgressRow]);
    }).catch(() => { recordedInProgress.current.delete(active.id); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, isStudent, cohortEnded]);

  useEffect(() => () => { if (notesTimer.current) clearTimeout(notesTimer.current); }, []);

  const markComplete = useCallback(async (unit: LearningUnit, auto = false) => {
    if (!isStudent || busyUnitId === unit.id) return;
    setBusyUnitId(unit.id);
    try {
      await academicApi.recordProgress(unit.id, "completed");
      setProgress((prev) => [
        ...prev.filter((r) => r.learning_unit_id !== unit.id),
        { id: `local-${unit.id}`, student_id: currentUser?.id ?? "", cohort_id: unit.cohort_id ?? "", learning_unit_id: unit.id, status: "completed", progress_percent: 100, completed_at: new Date().toISOString() } as StudentProgressRow,
      ]);
      toast.success(auto ? `"${unit.title}" complete!` : `"${unit.title}" marked complete.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUnitId("");
    }
  }, [isStudent, busyUnitId, currentUser?.id]);

  const savedPosition = active ? memory.rows.find((r) => r.unit_id === active.id) : undefined;

  const updateViewerState = useCallback((patch: Partial<ViewerState>, materialId?: string) => {
    if (!active) return;
    const latest = memoryRowsRef.current.find((r) => r.unit_id === active.id);
    const latestState = readViewerState(latest);
    const nextViewerState: Record<string, unknown> = { ...latestState, ...patch };
    if (materialId) {
      const previousByMaterial = (latestState.byMaterial ?? {}) as Record<string, Record<string, unknown>>;
      nextViewerState.byMaterial = {
        ...previousByMaterial,
        [materialId]: { ...(previousByMaterial[materialId] ?? {}), ...patch },
      };
    }
    memory.save(active, {
      viewer_state: nextViewerState,
      ...(materialId ? { resource_id: materialId } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  const savePosition = useCallback((seconds: number, materialId?: string) => {
    if (!active) return;
    const targetId = materialId ?? activeMaterialId ?? null;
    const position = Math.max(0, seconds);
    const latest = memoryRowsRef.current.find((r) => r.unit_id === active.id);
    const latestState = readViewerState(latest);
    const previousByMaterial = (latestState.byMaterial ?? {}) as Record<string, Record<string, unknown>>;
    const nextByMaterial = targetId
      ? { ...previousByMaterial, [targetId]: { ...(previousByMaterial[targetId] ?? {}), positionSeconds: position } }
      : previousByMaterial;
    memory.save(active, {
      resource_id: targetId,
      position_seconds: position,
      last_opened_at: new Date().toISOString(),
      ...(targetId ? { viewer_state: { ...latestState, positionSeconds: position, byMaterial: nextByMaterial } } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, activeMaterialId]);

  const selectMaterial = (id: string) => {
    setActiveMaterialId(id);
    if (!active) return;
    const latest = memoryRowsRef.current.find((r) => r.unit_id === active.id);
    const latestState = readViewerState(latest);
    const byMaterial = (latestState.byMaterial ?? {}) as Record<string, Record<string, unknown>>;
    const savedSeconds = typeof byMaterial[id]?.positionSeconds === "number" ? byMaterial[id].positionSeconds as number : 0;
    memory.save(active, { resource_id: id, position_seconds: savedSeconds, last_opened_at: new Date().toISOString() });
  };

  const selectLesson = (unitId: string) => {
    setActiveUnitId(unitId);
    setOutlineOpen(false);
  };

  const saveNotesNow = (value: string) => {
    if (!active) return;
    const latest = memoryRowsRef.current.find((r) => r.unit_id === active.id);
    memory.save(active, { viewer_state: { ...readViewerState(latest), notes: value } });
  };

  const goRelative = (delta: number) => {
    if (activeIndex < 0) return;
    const target = withLocks[activeIndex + delta];
    if (!target || target.locked) return;
    selectLesson(target.leaf.unit.id);
  };

  if (loading) {
    return <div className={cn(panelClass, "p-10 text-center")}><Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-700" /></div>;
  }
  if (error) {
    return (
      <div className={cn(panelClass, "p-6")}>
        <p className="text-sm text-rose-700">{error}</p>
        <Button variant="outline" className="mt-3" onClick={() => window.location.reload()}>Retry</Button>
      </div>
    );
  }

  const totalLeaves = withLocks.length;
  const doneLeaves = withLocks.filter((entry) => completedIds.has(entry.leaf.unit.id)).length;
  const coursePercent = totalLeaves ? Math.round((doneLeaves / totalLeaves) * 100) : 0;
  const moduleStats = activeRoot ? branchStats(activeRoot, completedIds) : { total: 0, done: 0 };
  const modulePercent = moduleStats.total ? Math.round((moduleStats.done / moduleStats.total) * 100) : 0;
  const lessonStatus = active ? (completedIds.has(active.id) ? "completed" : progressByUnit.get(active.id)?.status === "in_progress" ? "in_progress" : "not_started") : "not_started";
  const lessonPercent = lessonStatus === "completed" ? 100 : lessonStatus === "in_progress" ? 50 : 0;
  const activeLessonType = active ? resolveLessonType(active, activeMaterials) : "mixed";
  const activeTypeLabel = active ? (active.lesson_type && active.lesson_type !== "mixed" ? LESSON_TYPE_LABEL[active.lesson_type] ?? "Lesson" : LESSON_TYPE_LABEL[activeLessonType]) : "";
  const savedSeconds = savedPosition?.position_seconds ?? 0;
  const nextEntry = activeIndex >= 0 ? withLocks[activeIndex + 1] : undefined;
  const prevEntry = activeIndex > 0 ? withLocks[activeIndex - 1] : undefined;

  const courseSelect = (
    <Select
      value={effectiveCohortId}
      onValueChange={(v) => {
        setCohortId(v);
        rememberCohort(v);
        setActiveUnitId("");
        setActiveMaterialId(null);
        setOutlineOpen(false);
      }}
    >
      <SelectTrigger aria-label="Choose course"><SelectValue placeholder="Choose course" /></SelectTrigger>
      <SelectContent>
        {availableCohorts.map((cohort) => {
          const program = state.programs.find((p) => p.id === cohort.programId);
          return <SelectItem key={cohort.id} value={cohort.id}>{program?.title ?? cohort.programId} — {cohort.name}</SelectItem>;
        })}
      </SelectContent>
    </Select>
  );

  return (
    <div className="space-y-4">
      <section className={cn(panelClass, "p-4 sm:p-5")}>
        <SavedLearningList rows={savedRows} onResume={resume} />
        <p className="mt-2 text-xs text-slate-500" role="status">{memory.notice || "Loading saved learning…"}</p>
        {memory.notice.includes("only") && <Button variant="link" size="sm" onClick={() => void memory.retry()}>Retry sync</Button>}
      </section>

      {/* Mobile course controls */}
      <section className={cn(panelClass, "p-3 xl:hidden")}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">{courseSelect}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" aria-expanded={outlineOpen} onClick={() => setOutlineOpen((v) => !v)}>
              <ListVideo className="mr-1.5 h-4 w-4" /> {outlineOpen ? "Hide contents" : "Course contents"}
            </Button>
            <Button variant={lowData ? "default" : "outline"} size="sm" className={cn(lowData && "bg-amber-600 hover:bg-amber-700")} onClick={() => setLowData((v) => !v)} aria-pressed={lowData}>
              <WifiOff className="mr-1 h-4 w-4" /> {lowData ? "Low-data ON" : "Low-data OFF"}
            </Button>
          </div>
        </div>
        {selectedCohort && (
          <div className="mt-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600"><span>{doneLeaves}/{totalLeaves} {t("Lessons")} complete</span><span>{coursePercent}%</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${coursePercent}%` }} /></div>
          </div>
        )}
      </section>

      <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4", detailsOpen ? "xl:grid-cols-[290px_minmax(0,1fr)_320px]" : "xl:grid-cols-[290px_minmax(0,1fr)]")}>
        {/* LEFT: course outline */}
        <aside className={cn(panelClass, "h-fit min-w-0 p-4 xl:sticky xl:top-4 xl:block", !outlineOpen && "hidden")} aria-label="Course navigation">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-emerald-900">Course contents</h2>
            <button type="button" onClick={() => setOutlineOpen(false)} className="text-xs font-semibold text-slate-500 xl:hidden">Close</button>
          </div>
          <div className="mt-3 hidden xl:block">{courseSelect}</div>
          {selectedProgram && selectedCohort && (
            <p className="mt-2 text-xs text-slate-500">{selectedProgram.category} · {selectedCohort.name}</p>
          )}
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700"><span>{doneLeaves}/{totalLeaves} {t("Lessons")}</span><span>{coursePercent}%</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${coursePercent}%` }} /></div>
          </div>
          <Button variant={lowData ? "default" : "outline"} size="sm" className={cn("mt-3 hidden w-full xl:inline-flex", lowData && "bg-amber-600 hover:bg-amber-700")} onClick={() => setLowData((v) => !v)} aria-pressed={lowData}>
            <WifiOff className="mr-1 h-4 w-4" /> {lowData ? `${t("Low-data mode")}: ON` : `${t("Low-data mode")}: OFF`}
          </Button>
          {lowData && <p className="mt-1.5 text-[11px] leading-4 text-amber-700">Videos and audio load only when you press Load.</p>}

          <nav className="mt-4 max-h-[55vh] space-y-1 overflow-y-auto pr-1 xl:max-h-[calc(100vh-22rem)]" aria-label="Modules and lessons">
            {tree.length === 0 && <EmptyState icon={ListVideo} title="No lessons yet" hint="Approved lessons for this course will appear here." />}
            {tree.map((node) => (
              <OutlineNode
                key={node.unit.id}
                node={node}
                depth={0}
                expanded={expanded}
                onToggle={(id) => setExpanded((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }))}
                activeUnitId={active?.id ?? null}
                completedIds={completedIds}
                leafInfo={leafInfo}
                onSelect={selectLesson}
              />
            ))}
          </nav>
        </aside>

        {/* CENTRE: professional reader */}
        <main className="min-w-0">
          {/* Reader toolbar: course, module/chapter/lesson, progress, bookmarks and reading settings */}
          <div className="relative z-30 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-900/15 bg-gradient-to-r from-emerald-950 to-emerald-900 px-3 py-2.5 text-white shadow-lg sm:px-4" data-aoh-reader-toolbar>
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">{selectedProgram?.title ?? "AFRICA OF HOPE"}</p>
              <p className="truncate text-sm font-bold">{active ? (currentChapter?.title ?? active.title) : (selectedCohort?.name ?? "Choose a course")}</p>
              {active && (
                <p className="truncate text-[11px] text-emerald-100/75">
                  {activeRoot && currentChapter && activeRoot.unit.id !== currentChapter.id ? `${activeRoot.unit.title} · ` : ""}{active.title}
                </p>
              )}
            </div>
            {active && (
              <div className="flex items-center gap-1.5">
                <div className="hidden min-w-[118px] sm:block">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-emerald-100/80"><span>Course progress</span><span>{coursePercent}%</span></div>
                  <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all" style={{ width: `${coursePercent}%` }} /></div>
                </div>
                <button
                  type="button"
                  onClick={() => memory.save(active, { bookmarked: !savedPosition?.bookmarked })}
                  disabled={!memory.ready}
                  aria-pressed={!!savedPosition?.bookmarked}
                  aria-label={savedPosition?.bookmarked ? "Remove lesson bookmark" : "Bookmark lesson"}
                  title={savedPosition?.bookmarked ? "Remove lesson bookmark" : "Bookmark lesson"}
                  className={cn("rounded-lg p-2 transition hover:bg-white/10 disabled:opacity-40", savedPosition?.bookmarked ? "text-amber-300" : "text-white/85")}
                >
                  <Bookmark className={cn("h-4 w-4", savedPosition?.bookmarked && "fill-current")} />
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen((open) => !open)}
                  aria-expanded={settingsOpen}
                  aria-label="Reading settings"
                  title="Reading settings"
                  className={cn("rounded-lg p-2 transition hover:bg-white/10", settingsOpen ? "bg-amber-400 text-emerald-950" : "text-white/85")}
                >
                  <Settings className="h-4 w-4" />
                </button>
              </div>
            )}
            {settingsOpen && (
              <>
                <button type="button" aria-label="Close reading settings" className="fixed inset-0 z-20 cursor-default" onClick={() => setSettingsOpen(false)} />
                <div className="absolute right-2 top-[calc(100%+0.45rem)] z-40 w-64 rounded-2xl border border-emerald-900/15 bg-white p-3 text-slate-800 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-900">Reading settings</p>
                    <button type="button" onClick={() => setSettingsOpen(false)} className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100">Close</button>
                  </div>
                  <div className="mt-2.5 space-y-2">
                    <button
                      type="button"
                      aria-pressed={lowData}
                      onClick={() => setLowData((value) => !value)}
                      className={cn("flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition", lowData ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-200")}
                    >
                      <span className="flex items-center gap-2"><WifiOff className="h-4 w-4" /> Low-data mode</span>
                      <span>{lowData ? "On" : "Off"}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={detailsOpen}
                      onClick={() => setDetailsOpen((value) => !value)}
                      className={cn("flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition", detailsOpen ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-200")}
                    >
                      <span className="flex items-center gap-2"><PanelRight className="h-4 w-4" /> Lesson details panel</span>
                      <span>{detailsOpen ? "Shown" : "Hidden"}</span>
                    </button>
                  </div>
                  <p className="mt-2.5 text-[11px] leading-4 text-slate-500">PDF zoom, EPUB text and themes, DOCX text size and presentation controls are inside each reader.</p>
                </div>
              </>
            )}
          </div>

          <div className={cn(panelClass, "min-w-0 p-3 sm:p-6")}>
            {!active ? (
              <EmptyState
                icon={tree.length ? Lock : PlayCircle}
                title={tree.length ? "No lesson is available yet" : "Select a course"}
                hint={tree.length ? "Lessons open in order or on their release date. Complete earlier lessons to unlock the next one." : "Choose an enrolled course to start learning."}
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {activeRoot && activeRoot.unit.id !== active.id && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800"><Layers className="mr-1 h-3 w-3" /> {activeRoot.unit.title}</Badge>}
                  <Badge className="bg-emerald-100 text-emerald-800">{activeTypeLabel}</Badge>
                  {active.estimated_minutes ? <Badge variant="outline"><Clock className="mr-1 h-3 w-3" /> {active.estimated_minutes} min</Badge> : null}
                  {active.due_at && <Badge variant="outline">Due {new Date(active.due_at).toLocaleDateString()}</Badge>}
                  {lessonStatus === "completed" && <Badge className="bg-sky-100 text-sky-800"><CheckCircle2 className="mr-1 h-3 w-3" /> Completed</Badge>}
                  {!isStudent && <Badge className="bg-amber-100 text-amber-900">Preview mode</Badge>}
                </div>
                <h1 className="mt-2 text-xl font-bold leading-tight text-slate-900 sm:text-2xl">{active.title}</h1>
                {active.summary && <p className="mt-1 text-sm leading-6 text-slate-600">{active.summary}</p>}

                {cohortEnded && isStudent && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" /> This course's schedule has ended. Lessons can be viewed, but completion can no longer be recorded.
                  </div>
                )}

                <div className="mt-4">
                  {memory.ready ? (
                    <MultimediaViewer
                      title={active.title}
                      lessonType={activeLessonType}
                      contentBody={active.content_body ?? ""}
                      contentFormat={active.content_format === "html" ? "html" : "markdown"}
                      studentMode={isStudent}
                      materials={activeMaterials}
                      activeMaterialId={activeMaterialId}
                      onActiveMaterialChange={selectMaterial}
                      memory={savedPosition ?? null}
                      onViewerStateChange={updateViewerState}
                      onSavePosition={savePosition}
                      lowData={lowData}
                    />
                  ) : (
                    <div className="flex min-h-[240px] items-center justify-center gap-2 rounded-2xl bg-slate-50 text-xs font-semibold text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" /> Loading your saved position…
                    </div>
                  )}
                </div>

                {activeMaterials.length > 0 && savedSeconds > 0 && savedPosition?.resource_id === activeMaterialId && lessonStatus !== "completed" && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                    <PlayCircle className="h-3.5 w-3.5" /> Resume saved at {formatTime(savedSeconds)}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-emerald-900/5 pt-4">
                  <Button variant="outline" disabled={!prevEntry || prevEntry.locked} onClick={() => goRelative(-1)}>
                    <ChevronLeft className="mr-1 h-4 w-4" /> Previous
                  </Button>
                  {isStudent && lessonStatus !== "completed" && (
                    <Button
                      disabled={busyUnitId === active.id || cohortEnded}
                      onClick={() => void markComplete(active)}
                      className="bg-emerald-700 hover:bg-emerald-800"
                    >
                      {busyUnitId === active.id ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
                      {t("Mark complete")}
                    </Button>
                  )}
                  <Button
                    variant={nextEntry && !nextEntry.locked && lessonStatus === "completed" ? "default" : "outline"}
                    className={cn(nextEntry && !nextEntry.locked && lessonStatus === "completed" && "bg-emerald-700 hover:bg-emerald-800")}
                    disabled={!nextEntry || nextEntry.locked}
                    title={nextEntry?.locked ? nextEntry.lockReason : undefined}
                    onClick={() => goRelative(1)}
                  >
                    Next lesson <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                  {nextEntry?.locked && <span className="text-xs text-slate-500"><Lock className="mr-1 inline h-3 w-3" />{nextEntry.lockReason}</span>}
                </div>
              </>
            )}
          </div>
        </main>

        {/* RIGHT: lesson details, resources, notes, progress */}
        <aside className={cn(panelClass, "h-fit min-w-0 space-y-5 p-4 xl:sticky xl:top-4", !detailsOpen && "hidden")} aria-label="Lesson details">
          {!active ? (
            <p className="text-sm text-slate-500">Lesson details, resources, notes and progress will appear here.</p>
          ) : (
            <>
              <section>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><Info className="h-4 w-4" /> Lesson description</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{active.summary || "No description has been added to this lesson yet."}</p>
              </section>

              <section>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><Target className="h-4 w-4" /> Learning objectives</h2>
                {(active.learning_objectives ?? []).length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {(active.learning_objectives ?? []).map((objective, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm leading-5 text-slate-700">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                        <span>{objective}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No objectives listed for this lesson.</p>
                )}
              </section>

              <section>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><FolderOpen className="h-4 w-4" /> Resources <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">{activeMaterials.length}</span></h2>
                {activeMaterials.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">{active.content_body?.trim() ? "This is a reading lesson. See the main panel." : "No resources attached to this lesson."}</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {activeMaterials.map((mat) => {
                      const k = materialKind(mat, activeLessonType);
                      const Icon = KIND_ICON[k];
                      const selected = mat.id === activeMaterialId;
                      return (
                        <button
                          key={mat.id}
                          type="button"
                          onClick={() => selectMaterial(mat.id)}
                          aria-pressed={selected}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-xl border p-2.5 text-left transition",
                            selected ? "border-emerald-400 bg-emerald-50" : "border-slate-100 bg-white hover:border-emerald-200",
                          )}
                        >
                          <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", selected ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-500")}><Icon className="h-4 w-4" /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-slate-800">{mat.title}</span>
                            <span className="block truncate text-[11px] text-slate-500">{materialIconLabel(k)}{mat.file_size ? ` · ${formatBytesLabel(mat.file_size)}` : ""}{mat.file_name ? ` · ${materialFileName(mat)}` : ""}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><StickyNote className="h-4 w-4" /> Learning notes</h2>
                <textarea
                  aria-label="My learning notes for this lesson"
                  value={notesDraft}
                  onChange={(e) => {
                    const value = e.target.value;
                    setNotesDraft(value);
                    if (notesTimer.current) clearTimeout(notesTimer.current);
                    notesTimer.current = setTimeout(() => saveNotesNow(value), 900);
                  }}
                  onBlur={() => {
                    if (notesTimer.current) clearTimeout(notesTimer.current);
                    saveNotesNow(notesDraft);
                  }}
                  placeholder="Write your notes for this lesson. They save to your account."
                  rows={4}
                  className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6 text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
                <p className="mt-1 text-[11px] text-slate-400">Notes save automatically to your account.</p>
              </section>

              <section>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><Target className="h-4 w-4" /> Progress</h2>
                <div className="mt-3 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-600"><span>Lesson progress</span><span>{lessonPercent}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${lessonPercent}%` }} /></div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {lessonStatus === "completed" ? "Completed" : lessonStatus === "in_progress" ? "In progress" : "Not started"}
                      {savedSeconds > 0 && savedPosition?.resource_id === activeMaterialId ? ` · Resume at ${formatTime(savedSeconds)}` : ""}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-600"><span>Module completion</span><span>{moduleStats.done}/{moduleStats.total} · {modulePercent}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${modulePercent}%` }} /></div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-600"><span>Course completion</span><span>{doneLeaves}/{totalLeaves} · {coursePercent}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-700 transition-all" style={{ width: `${coursePercent}%` }} /></div>
                  </div>
                </div>
                                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3 hidden w-full xl:inline-flex"
                    disabled={!memory.ready}
                    aria-pressed={!!savedPosition?.bookmarked}
                    onClick={() => memory.save(active, { bookmarked: !savedPosition?.bookmarked })}
                  >
                  <Bookmark className={cn("mr-1.5 h-4 w-4", savedPosition?.bookmarked && "fill-amber-400 text-amber-700")} />
                  {savedPosition?.bookmarked ? "Bookmarked" : "Bookmark lesson"}
                </Button>
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

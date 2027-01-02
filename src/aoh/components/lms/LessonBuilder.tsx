import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  FilePlus2,
  FileText,
  FolderPlus,
  GripVertical,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  Presentation,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { useUploadPercent } from "@/aoh/lib/uploadProgress";
import {
  academicApi,
  MAX_TRAINING_MATERIAL_BYTES,
  TRAINING_MATERIAL_ACCEPT,
  validateTrainingMaterialFile,
  type ApprovalItem,
  type ApprovalStatus,
  type LearningUnit,
  type LessonType,
  type StudentProgressRow,
  type TrainingMaterial,
} from "@/aoh/lib/academics";
import {
  LESSON_TYPE_LABEL,
  buildUnitTree,
  compareUnits,
  flattenLeaves,
  formatBytesLabel,
  isPdfMaterial,
  materialFileName,
  materialIconLabel,
  materialKind,
  materialTypeForUpload,
  parseObjectives,
  preferFlipbook,
  resolveLessonType,
  type MediaKind,
  type UnitNode,
} from "@/aoh/lib/multimedia";
import type { DeliveryMode } from "@/aoh/types";
import { cn } from "@/aoh/lib/utils";
import { Badge } from "@/aoh/components/ui/badge";
import { Button } from "@/aoh/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { Textarea } from "@/aoh/components/ui/textarea";
import { EmptyState, panelClass } from "../Navigation";
import MultimediaViewer from "./MultimediaViewer";
import LessonEditor, { type LessonEditorFormat } from "./LessonEditor";
import InteractiveBuilder from "./InteractiveBuilder";
import { INTERACTIVE_TYPE_META, readActivityFromMetadata, type InteractiveActivity } from "@/aoh/lib/interactive";
import { createLesson, listWeeks } from "@/aoh/lib/selfPaced";
import {
  deleteAssistantResearchDraft,
  listAssistantResearchDrafts,
  updateAssistantResearchDraft,
  type AssistantResearchDraft,
} from "@/aoh/lib/assistantResearch";

type BuilderTab = "builder" | "approvals" | "progress";
type UnitType = LearningUnit["unit_type"];

const UNIT_TYPE_LABEL: Record<UnitType, string> = { module: "Module", chapter: "Chapter", topic: "Lesson" };
const LESSON_TYPE_OPTIONS: { value: LessonType; label: string }[] = [
  { value: "mixed", label: "Multimedia lesson" },
  { value: "video", label: "Video lesson" },
  { value: "image", label: "Image lesson" },
  { value: "document", label: "Document lesson" },
  { value: "flipbook", label: "Digital manual / flipbook" },
  { value: "audio", label: "Audio lesson" },
  { value: "text", label: "Reading lesson" },
];
const STATUS_LABEL: Record<ApprovalStatus, string> = {
  draft: "Draft",
  pending: "Pending",
  submitted: "Submitted",
  approved: "Published",
  rejected: "Rejected",
  revision_requested: "Revision",
};
const STATUS_STYLE: Record<ApprovalStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  pending: "bg-amber-100 text-amber-800",
  submitted: "bg-sky-100 text-sky-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-700",
  revision_requested: "bg-violet-100 text-violet-800",
};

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

interface UnitFormState {
  title: string;
  summary: string;
  unit_type: UnitType;
  parent_id: string;
  lesson_type: LessonType;
  estimated_minutes: string;
  objectivesText: string;
  content_body: string;
  content_format: LessonEditorFormat;
  available_from: string;
  due_at: string;
}

interface MaterialEditState {
  title: string;
  description: string;
  captions_url: string;
  flipbook: boolean;
}

function emptyUnitForm(unitType: UnitType = "topic", parentId = ""): UnitFormState {
  return {
    title: "",
    summary: "",
    unit_type: unitType,
    parent_id: parentId,
    lesson_type: unitType === "topic" ? "mixed" : "mixed",
    estimated_minutes: "",
    objectivesText: "",
    content_body: "",
    content_format: "markdown",
    available_from: "",
    due_at: "",
  };
}

function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formFromUnit(unit: LearningUnit): UnitFormState {
  return {
    title: unit.title,
    summary: unit.summary ?? "",
    unit_type: unit.unit_type,
    parent_id: unit.parent_id ?? "",
    lesson_type: unit.lesson_type ?? "mixed",
    estimated_minutes: unit.estimated_minutes != null ? String(unit.estimated_minutes) : "",
    objectivesText: (unit.learning_objectives ?? []).join("\n"),
    content_body: unit.content_body ?? "",
    content_format: unit.content_format === "html" ? "html" : "markdown",
    available_from: toLocalInput(unit.available_from),
    due_at: toLocalInput(unit.due_at),
  };
}

function collectDescendantIds(units: LearningUnit[], unitId: string): Set<string> {
  const result = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const unit of units) {
      if (unit.parent_id && (unit.parent_id === unitId || result.has(unit.parent_id)) && !result.has(unit.id)) {
        result.add(unit.id);
        changed = true;
      }
    }
  }
  return result;
}

function StatusBadge({ status }: { status: ApprovalStatus }) {
  return <span className={cn("inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", STATUS_STYLE[status])}>{STATUS_LABEL[status]}</span>;
}

function SortableItem({ id, disabled, children }: { id: string; disabled?: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-start gap-1 rounded-xl", isDragging && "relative z-30 opacity-80")}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        disabled={disabled}
        aria-label="Drag to reorder"
        title="Drag to reorder"
        className="mt-1.5 shrink-0 cursor-grab touch-none rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-700 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

interface OutlineContext {
  selectedId: string | null;
  collapsed: Set<string>;
  onToggleCollapse: (id: string) => void;
  onSelect: (id: string) => void;
  materialCounts: Map<string, number>;
  canEditUnits: boolean;
  canApproveUnits: boolean;
  saving: boolean;
  onDuplicate: (unit: LearningUnit) => void;
  onArchive: (unit: LearningUnit, archive: boolean) => void;
  onDelete: (unit: LearningUnit) => void;
  onTogglePublish: (unit: LearningUnit, publish: boolean) => void;
}

function SortableUnitNode({ node, ctx }: { node: UnitNode; ctx: OutlineContext }) {
  const unit = node.unit;
  const isContainer = node.children.length > 0;
  const open = !ctx.collapsed.has(unit.id);
  const selected = ctx.selectedId === unit.id;
  const lessonType = unit.lesson_type ?? "mixed";
  const isLesson = unit.unit_type === "topic";
  const TypeIcon = isLesson ? KIND_ICON[lessonType === "video" ? "video" : lessonType === "image" ? "image" : lessonType === "audio" ? "audio" : lessonType === "flipbook" ? "flipbook" : "document"] : unit.unit_type === "module" ? Layers : BookOpen;
  const materialCount = ctx.materialCounts.get(unit.id) ?? 0;
  return (
    <SortableItem id={unit.id} disabled={!ctx.canEditUnits || ctx.saving}>
      <div className={cn("rounded-xl border transition", selected ? "border-emerald-300 bg-emerald-50/70" : "border-transparent bg-white hover:border-emerald-100")}>
        <div className="flex items-center gap-1.5 p-1.5">
          {isContainer ? (
            <button
              type="button"
              onClick={() => ctx.onToggleCollapse(unit.id)}
              aria-expanded={open}
              aria-label={open ? `Collapse ${unit.title}` : `Expand ${unit.title}`}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-emerald-100 hover:text-emerald-800"
            >
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          ) : (
            <span className="w-6 shrink-0 text-center"><TypeIcon className="mx-auto h-3.5 w-3.5 text-emerald-700" /></span>
          )}
          <button type="button" onClick={() => ctx.onSelect(unit.id)} className="min-w-0 flex-1 text-left">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-slate-900">{unit.title}</span>
              {isContainer && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500">{UNIT_TYPE_LABEL[unit.unit_type]} · {node.children.length}</span>}
              <StatusBadge status={unit.status} />
            </span>
            {!isContainer && (
              <span className="mt-0.5 block text-[11px] text-slate-500">
                {LESSON_TYPE_LABEL[lessonType] ?? "Lesson"}
                {unit.estimated_minutes ? ` · ${unit.estimated_minutes} min` : ""}
                {materialCount > 0 ? ` · ${materialCount} resource${materialCount === 1 ? "" : "s"}` : ""}
              </span>
            )}
          </button>
          <div className="flex shrink-0 items-center">
            {ctx.canApproveUnits && (
              <button
                type="button"
                onClick={() => ctx.onTogglePublish(unit, unit.status !== "approved")}
                disabled={ctx.saving}
                title={unit.status === "approved" ? "Unpublish" : "Publish"}
                aria-label={unit.status === "approved" ? `Unpublish ${unit.title}` : `Publish ${unit.title}`}
                className={cn("rounded-lg p-1.5 transition hover:bg-emerald-100", unit.status === "approved" ? "text-emerald-700" : "text-slate-400 hover:text-emerald-700")}
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            )}
            {ctx.canEditUnits && (
              <>
                <button type="button" onClick={() => ctx.onDuplicate(unit)} disabled={ctx.saving} title="Duplicate" aria-label={`Duplicate ${unit.title}`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-100 hover:text-emerald-700">
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => ctx.onArchive(unit, true)} disabled={ctx.saving} title="Archive" aria-label={`Archive ${unit.title}`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-amber-100 hover:text-amber-700">
                  <Archive className="h-3.5 w-3.5" />
                </button>
                {unit.status !== "approved" && (
                  <button type="button" onClick={() => ctx.onDelete(unit)} disabled={ctx.saving} title="Delete" aria-label={`Delete ${unit.title}`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-100 hover:text-rose-700">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        {isContainer && open && (
          <div className="ml-5 space-y-0.5 border-l border-emerald-900/10 pb-1 pl-1.5">
            <SortableContext items={node.children.map((child) => child.unit.id)} strategy={verticalListSortingStrategy}>
              {node.children.map((child) => <SortableUnitNode key={child.unit.id} node={child} ctx={ctx} />)}
            </SortableContext>
          </div>
        )}
      </div>
    </SortableItem>
  );
}

/** Central Lesson Builder for instructors and administrators. */
export default function LessonBuilder() {
  const { state, currentUser, addProgram, addCohort } = useApp();
  const { can } = usePermissions();

  const canEditUnits = can("lessons.manage") || can("academic_plans.manage");
  const canEditMaterials = can("materials.manage") || can("academic_plans.manage");
  const canApproveUnits = can("academic_plans.approve");
  const canApproveMaterials = can("materials.approve") || can("academic_plans.approve");
  const canApproveAny = canApproveUnits || canApproveMaterials;
  const canPrograms = can("programs.manage");
  const canCohorts = can("cohorts.manage");
  const canUseBuilder = canEditUnits || canEditMaterials || canApproveAny || canPrograms || canCohorts;

  const [tab, setTab] = useState<BuilderTab>("builder");
  const [units, setUnits] = useState<LearningUnit[]>([]);
  const [materials, setMaterials] = useState<TrainingMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [progressKey, setProgressKey] = useState(0);
  const [refreshingData, setRefreshingData] = useState(false);
  const [cohortId, setCohortId] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [unitForm, setUnitForm] = useState<UnitFormState>(emptyUnitForm());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // Unit create dialog
  const [unitDialogOpen, setUnitDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState<UnitFormState>(emptyUnitForm());

  // Materials
  const [uploading, setUploading] = useState<{ current: number; total: number; name: string } | null>(null);
  const uploadPercent = useUploadPercent();
  const [materialBusyId, setMaterialBusyId] = useState<string | null>(null);
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [materialEdit, setMaterialEdit] = useState<MaterialEditState>({ title: "", description: "", captions_url: "", flipbook: false });
  const [preview, setPreview] = useState<{ open: boolean; materialId: string | null }>({ open: false, materialId: null });
  const [activityEditor, setActivityEditor] = useState<{ open: boolean; material: TrainingMaterial | null }>({ open: false, material: null });
  const [activitySaving, setActivitySaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<TrainingMaterial | null>(null);

  // Approvals
  const [queue, setQueue] = useState<ApprovalItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState("");

  // AI research drafts saved from the AOH AI assistant
  const [researchOpen, setResearchOpen] = useState(false);
  const [researchDrafts, setResearchDrafts] = useState<AssistantResearchDraft[]>([]);
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchNotice, setResearchNotice] = useState<"" | "success" | "error">("");
  const [researchSelectedId, setResearchSelectedId] = useState("");
  const [researchTitle, setResearchTitle] = useState("");
  const [researchContent, setResearchContent] = useState("");
  const [researchTarget, setResearchTarget] = useState<"cohort" | "self_paced">("cohort");
  const [researchBusy, setResearchBusy] = useState(false);
  const [spProgramId, setSpProgramId] = useState("");
  const [spWeekId, setSpWeekId] = useState("");
  const [spWeeks, setSpWeeks] = useState<{ id: string; weekNumber: number; title: string; published: boolean }[]>([]);
  const [spWeeksLoading, setSpWeeksLoading] = useState(false);

  // Progress monitoring
  const [progressRows, setProgressRows] = useState<StudentProgressRow[]>([]);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [progressNotice, setProgressNotice] = useState("");
  const progressRequest = useRef(0);
  const progressCancel = useRef(false);
  const progressIsRefresh = useRef(false);

  // Programme + cohort dialogs
  const [programDialogOpen, setProgramDialogOpen] = useState(false);
  const [programSaving, setProgramSaving] = useState(false);
  const [programForm, setProgramForm] = useState({
    title: "",
    category: "Short Certificate Programmes",
    skillCategory: "Professional Skills",
    durationWeeks: "4",
    registrationFee: "0",
    certification: "Certificate of Completion",
    awardType: "Certificate of Completion",
    description: "",
    entryRequirements: "",
    modulesRaw: "",
    studyPlan: "",
    deliveryModes: ["online"] as DeliveryMode[],
  });
  const [cohortDialogOpen, setCohortDialogOpen] = useState(false);
  const [cohortSaving, setCohortSaving] = useState(false);
  const [cohortForm, setCohortForm] = useState({ name: "", programId: "", teacherId: "", startDate: "", endDate: "", room: "" });
  const [pendingCohortName, setPendingCohortName] = useState("");

  const userScopeKey = currentUser ? `${currentUser.id}:${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}` : "";

  const loadData = useCallback(async (silent = false): Promise<{ units: LearningUnit[]; materials: TrainingMaterial[] } | null> => {
    if (!currentUser) return null;
    if (!silent) setLoading(true);
    setLoadError("");
    try {
      const [u, m] = await Promise.all([
        canApproveAny ? academicApi.units() : academicApi.units(currentUser.programIds, currentUser.cohortIds),
        canApproveAny ? academicApi.materials() : academicApi.materials(currentUser.programIds, currentUser.cohortIds),
      ]);
      setUnits(u);
      setMaterials(m);
      return { units: u, materials: m };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setLoadError(message);
      if (silent) toast.error(message);
      return null;
    } finally {
      if (!silent) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userScopeKey, canApproveAny]);

  useEffect(() => {
    if (!canUseBuilder) { setLoading(false); return; }
    void loadData();
  }, [canUseBuilder, loadData, reloadKey]);

  const loadResearchDrafts = useCallback(async (announce = false): Promise<boolean> => {
    if (!currentUser) return false;
    setResearchLoading(true);
    setResearchNotice("");
    try {
      const rows = await listAssistantResearchDrafts();
      setResearchDrafts(rows);
      setResearchSelectedId((prev) => (rows.some((d) => d.id === prev) ? prev : (rows[0]?.id ?? "")));
      if (announce) {
        setResearchNotice("success");
        toast.success("AI research drafts refreshed.");
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load AI research drafts.";
      if (announce) setResearchNotice("error");
      toast.error(announce ? "Could not refresh AI research drafts. Saved drafts stay visible." : msg);
      return false;
    } finally {
      setResearchLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (!canUseBuilder) return;
    void loadResearchDrafts();
    const refresh = () => { void loadResearchDrafts(); };
    window.addEventListener("aoh:assistant-lesson-draft", refresh);
    return () => window.removeEventListener("aoh:assistant-lesson-draft", refresh);
  }, [canUseBuilder, loadResearchDrafts]);

  useEffect(() => {
    const draft = researchDrafts.find((d) => d.id === researchSelectedId);
    if (draft) { setResearchTitle(draft.title); setResearchContent(draft.content); }
    else { setResearchTitle(""); setResearchContent(""); }
  }, [researchSelectedId, researchDrafts]);

  useEffect(() => {
    if (!researchOpen || researchTarget !== "self_paced" || !spProgramId) { setSpWeeks([]); setSpWeekId(""); return; }
    let active = true;
    setSpWeeksLoading(true);
    void listWeeks(spProgramId)
      .then((ws) => {
        if (!active) return;
        setSpWeeks(ws.map((w) => ({ id: w.id, weekNumber: w.weekNumber, title: w.title, published: w.published })));
        setSpWeekId((prev) => (ws.some((w) => w.id === prev) ? prev : (ws[0]?.id ?? "")));
      })
      .catch(() => { if (active) { setSpWeeks([]); setSpWeekId(""); } })
      .finally(() => { if (active) setSpWeeksLoading(false); });
    return () => { active = false; };
  }, [researchOpen, researchTarget, spProgramId]);

  const manageableCohorts = useMemo(() => {
    const list = state.cohorts.filter((c) => (canApproveAny ? true : c.teacherId === currentUser?.id || Boolean(currentUser?.cohortIds.includes(c.id))));
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [state.cohorts, canApproveAny, currentUser]);

  useEffect(() => {
    if (!pendingCohortName) return;
    const found = manageableCohorts.find((c) => c.name === pendingCohortName);
    if (found) {
      setCohortId(found.id);
      setSelectedUnitId("");
      setPendingCohortName("");
    }
  }, [manageableCohorts, pendingCohortName]);

  const selectedCohort = manageableCohorts.find((c) => c.id === cohortId) ?? manageableCohorts[0] ?? null;
  const effectiveCohortId = selectedCohort?.id ?? "";
  const selectedProgram = state.programs.find((p) => p.id === selectedCohort?.programId);

  const cohortUnitsAll = useMemo(() => units.filter((u) => u.cohort_id === effectiveCohortId), [units, effectiveCohortId]);
  const activeUnits = useMemo(() => cohortUnitsAll.filter((u) => !u.archived_at), [cohortUnitsAll]);
  const archivedUnits = useMemo(() => cohortUnitsAll.filter((u) => u.archived_at), [cohortUnitsAll]);
  const tree = useMemo(() => buildUnitTree(activeUnits), [activeUnits]);
  const selectedUnit = units.find((u) => u.id === selectedUnitId) ?? null;
  const selectedHasChildren = units.some((u) => u.parent_id === selectedUnitId && !u.archived_at);
  const selectedMaterials = useMemo(
    () => materials.filter((m) => m.learning_unit_id === selectedUnitId).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.created_at ?? "").localeCompare(b.created_at ?? "")),
    [materials, selectedUnitId],
  );
  const selectedActiveMaterials = selectedMaterials.filter((m) => !m.archived_at);
  const selectedArchivedMaterials = selectedMaterials.filter((m) => m.archived_at);
  const selectedMaterialIds = selectedActiveMaterials.map((m) => m.id);

  // Pick a valid unit for the current cohort and load its form.
  useEffect(() => {
    if (!effectiveCohortId) return;
    const current = units.find((u) => u.id === selectedUnitId && u.cohort_id === effectiveCohortId && !u.archived_at);
    if (current) return;
    const first = [...activeUnits].sort(compareUnits)[0];
    setEditingMaterialId(null);
    if (first) {
      setSelectedUnitId(first.id);
      setUnitForm(formFromUnit(first));
    } else {
      setSelectedUnitId("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveCohortId, selectedUnitId, activeUnits.length]);

  // Load the approval queue whenever data changes.
  const loadQueue = useCallback(async () => {
    if (!canApproveAny) { setQueue([]); return; }
    setQueueLoading(true);
    setQueueError("");
    try {
      const items = await academicApi.approvalQueue();
      setQueue(items.filter((item) => (item.entity_type === "learning_unit" ? canApproveUnits : item.entity_type === "training_material" ? canApproveMaterials : false)));
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : String(err));
    } finally {
      setQueueLoading(false);
    }
  }, [canApproveAny, canApproveUnits, canApproveMaterials]);

  useEffect(() => {
    if (canApproveAny && !loading) void loadQueue();
  }, [canApproveAny, loading, reloadKey, loadQueue]);

  const refreshData = async () => {
    if (refreshingData) return;
    setRefreshingData(true);
    try {
      const result = await loadData(true);
      if (result) {
        toast.success("Course data refreshed.");
        if (canApproveAny) void loadQueue();
      }
    } finally {
      setRefreshingData(false);
    }
  };

  const manageableIdsKey = manageableCohorts.map((c) => c.id).join(",");
  useEffect(() => {
    progressCancel.current = false;
    if (tab !== "progress" || !manageableCohorts.length) { setProgressRows([]); setProgressLoading(false); return; }
    const token = ++progressRequest.current;
    const refreshing = progressIsRefresh.current;
    progressIsRefresh.current = false;
    setProgressLoading(true);
    setProgressError("");
    setProgressNotice("");
    academicApi.cohortProgress(manageableCohorts.map((c) => c.id))
      .then((rows) => {
        if (progressCancel.current || token !== progressRequest.current) return;
        setProgressRows(rows);
        if (refreshing) {
          setProgressNotice("Student progress refreshed.");
          toast.success("Student progress refreshed.");
        }
      })
      .catch((err) => {
        if (progressCancel.current || token !== progressRequest.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        setProgressError(msg);
        if (refreshing) toast.error(`Could not refresh student progress. ${msg}`);
      })
      .finally(() => { if (!progressCancel.current && token === progressRequest.current) setProgressLoading(false); });
    return () => { progressCancel.current = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, manageableIdsKey, progressKey]);
  const refreshProgress = () => {
    progressIsRefresh.current = true;
    setProgressKey((k) => k + 1);
  };

  // Sibling ordering map for drag-and-drop.
  const siblingMap = useMemo(() => {
    const groups = new Map<string, LearningUnit[]>();
    for (const unit of activeUnits) {
      const key = unit.parent_id ?? "__root__";
      const list = groups.get(key) ?? [];
      list.push(unit);
      groups.set(key, list);
    }
    const result = new Map<string, string[]>();
    for (const [key, list] of groups) result.set(key, [...list].sort(compareUnits).map((u) => u.id));
    return result;
  }, [activeUnits]);

  const materialCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const mat of materials) {
      if (!mat.learning_unit_id || mat.archived_at) continue;
      map.set(mat.learning_unit_id, (map.get(mat.learning_unit_id) ?? 0) + 1);
    }
    return map;
  }, [materials]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // ---- Unit actions ---------------------------------------------------------

  const pickUnit = (id: string) => {
    if (selectedUnitId === id) return;
    setSelectedUnitId(id);
    setEditingMaterialId(null);
    const unit = units.find((u) => u.id === id);
    if (unit) setUnitForm(formFromUnit(unit));
  };

  const openCreateUnit = (type: UnitType) => {
    let parent = "";
    if (selectedUnit) {
      if (type === "topic") {
        if (selectedUnit.unit_type === "topic") parent = selectedUnit.parent_id ?? "";
        else parent = selectedUnit.id;
      } else if (type === "chapter") {
        if (selectedUnit.unit_type === "module") parent = selectedUnit.id;
        else if (selectedUnit.parent_id) {
          const parentUnit = units.find((u) => u.id === selectedUnit.parent_id);
          parent = parentUnit?.unit_type === "module" ? parentUnit.id : "";
        }
      }
    }
    setCreateForm(emptyUnitForm(type, parent));
    setUnitDialogOpen(true);
  };

  const submitCreateUnit = async () => {
    if (!selectedCohort) return;
    if (!canEditUnits) { toast.error("You do not have permission to create lessons."); return; }
    const title = createForm.title.trim();
    if (!title) { toast.error("Enter a title first."); return; }
    const isTopic = createForm.unit_type === "topic";
    const parentId = createForm.unit_type === "module" ? null : (createForm.parent_id || null);
    if (parentId) {
      const parentUnit = units.find((u) => u.id === parentId);
      if (!parentUnit || parentUnit.cohort_id !== selectedCohort.id) { toast.error("Choose a parent from this course."); return; }
    }
    const siblings = units.filter((u) => u.cohort_id === selectedCohort.id && (u.parent_id ?? null) === parentId && !u.archived_at);
    const position = siblings.reduce((max, u) => Math.max(max, u.position), 0) + 1;
    const minutes = createForm.estimated_minutes.trim() === "" ? null : Math.max(0, Math.min(100000, Math.round(Number(createForm.estimated_minutes) || 0)));
    setSaving(true);
    try {
      const created = await academicApi.createUnit({
        program_id: selectedCohort.programId,
        cohort_id: selectedCohort.id,
        course_plan_id: null,
        parent_id: parentId,
        title,
        summary: createForm.summary.trim(),
        unit_type: createForm.unit_type,
        position,
        available_from: fromLocalInput(createForm.available_from),
        due_at: fromLocalInput(createForm.due_at),
        learning_objectives: isTopic ? parseObjectives(createForm.objectivesText) : [],
        lesson_type: isTopic ? createForm.lesson_type : "mixed",
        content_body: isTopic ? createForm.content_body : "",
        content_format: isTopic ? createForm.content_format : "markdown",
        estimated_minutes: isTopic ? minutes : null,
        status: "draft",
      });
      setUnits((prev) => [...prev, created]);
      setSelectedUnitId(created.id);
      setUnitForm(formFromUnit(created));
      setUnitDialogOpen(false);
      toast.success(`${UNIT_TYPE_LABEL[created.unit_type]} saved as draft.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create this unit.");
    } finally {
      setSaving(false);
    }
  };

  const saveUnit = async (extraPatch: Record<string, unknown> = {}): Promise<boolean> => {
    if (!selectedUnit) return false;
    if (!canEditUnits) { toast.error("You do not have permission to edit lessons."); return false; }
    const title = unitForm.title.trim();
    if (!title) { toast.error("Title is required."); return false; }
    setSaving(true);
    try {
      const newParent = unitForm.parent_id || null;
      const parentChanged = newParent !== (selectedUnit.parent_id ?? null);
      let position = selectedUnit.position;
      if (parentChanged) {
        const siblings = units.filter((u) => u.id !== selectedUnit.id && u.cohort_id === selectedUnit.cohort_id && (u.parent_id ?? null) === newParent && !u.archived_at);
        position = siblings.reduce((max, u) => Math.max(max, u.position), 0) + 1;
      }
      const minutes = unitForm.estimated_minutes.trim() === "" ? null : Math.max(0, Math.min(100000, Math.round(Number(unitForm.estimated_minutes) || 0)));
      const patch: Record<string, unknown> = {
        title,
        summary: unitForm.summary.trim(),
        parent_id: newParent,
        lesson_type: unitForm.lesson_type,
        estimated_minutes: minutes,
        learning_objectives: parseObjectives(unitForm.objectivesText),
        content_body: unitForm.content_body,
        content_format: unitForm.content_format,
        available_from: fromLocalInput(unitForm.available_from),
        due_at: fromLocalInput(unitForm.due_at),
        position,
        ...extraPatch,
      };
      const updated = await academicApi.updateUnit(selectedUnit.id, patch);
      setUnits((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setUnitForm(formFromUnit(updated));
      if (!("status" in extraPatch)) toast.success("Lesson details saved.");
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save this lesson.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submitUnit = async () => {
    if (!selectedUnit) return;
    const ok = await saveUnit();
    if (!ok) return;
    setSaving(true);
    try {
      await academicApi.submit("learning_unit", selectedUnit.id);
      setUnits((prev) => prev.map((u) => (u.id === selectedUnit.id ? { ...u, status: "submitted" } : u)));
      toast.success("Lesson submitted for approval.");
      void loadQueue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit this lesson.");
    } finally {
      setSaving(false);
    }
  };

  const togglePublishUnit = async (unit: LearningUnit, publish: boolean) => {
    if (!canApproveUnits) { toast.error("You do not have permission to publish lessons."); return; }
    setSaving(true);
    try {
      await academicApi.publishUnit(unit.id, publish);
      const stamp = new Date().toISOString();
      setUnits((prev) => prev.map((u) => (u.id === unit.id ? { ...u, status: publish ? "approved" : "draft", published_at: publish ? stamp : null, reviewed_at: publish ? stamp : u.reviewed_at } : u)));
      toast.success(publish ? `"${unit.title}" is now published to students.` : `"${unit.title}" unpublished and moved to draft.`);
      void loadQueue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change publication state.");
    } finally {
      setSaving(false);
    }
  };

  const archiveUnit = async (unit: LearningUnit, archive: boolean) => {
    if (!canEditUnits) { toast.error("You do not have permission to archive lessons."); return; }
    if (archive && !window.confirm(`Archive "${unit.title}"? Students will no longer see it.`)) return;
    setSaving(true);
    try {
      await academicApi.archiveItem("learning_unit", unit.id, archive);
      setUnits((prev) => prev.map((u) => (u.id === unit.id ? { ...u, archived_at: archive ? new Date().toISOString() : null } : u)));
      if (archive && selectedUnitId === unit.id) setSelectedUnitId("");
      toast.success(archive ? "Unit archived. You can restore it from the Archived list." : "Unit restored.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not archive this unit.");
    } finally {
      setSaving(false);
    }
  };

  const duplicateUnit = async (unit: LearningUnit) => {
    if (!canEditUnits) { toast.error("You do not have permission to duplicate lessons."); return; }
    setSaving(true);
    try {
      const result = await academicApi.duplicateUnit(unit.id);
      const data = await loadData(true);
      const created = data?.units.find((u) => u.id === result.entity_id);
      toast.success(`Duplicated as draft${result.copied_materials ? ` with ${result.copied_materials} resource${result.copied_materials === 1 ? "" : "s"}` : ""}.`);
      if (created) {
        if (created.cohort_id) setCohortId(created.cohort_id);
        setSelectedUnitId(created.id);
        setUnitForm(formFromUnit(created));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not duplicate this unit.");
    } finally {
      setSaving(false);
    }
  };

  const deleteUnit = async (unit: LearningUnit) => {
    if (!canEditUnits) { toast.error("You do not have permission to delete lessons."); return; }
    if (unit.status === "approved") { toast.error("Unpublish this unit before deleting it."); return; }
    if (units.some((u) => u.parent_id === unit.id && !u.archived_at)) { toast.error("Move or delete the units inside this container first."); return; }
    const attached = materials.filter((m) => m.learning_unit_id === unit.id);
    if (attached.some((m) => m.status === "approved")) { toast.error("Unpublish or archive the approved resources before deleting this lesson."); return; }
    if (!window.confirm(`Delete "${unit.title}"${attached.length ? " and its resources" : ""}? This cannot be undone.`)) return;
    setSaving(true);
    try {
      for (const mat of attached) await academicApi.deleteMaterial(mat.id).catch(() => undefined);
      await academicApi.deleteUnit(unit.id);
      for (const mat of attached) {
        const path = mat.file_path;
        if (path && !materials.some((other) => other.learning_unit_id !== unit.id && other.file_path === path)) {
          void academicApi.deleteMaterialUpload(path).catch(() => undefined);
        }
      }
      setMaterials((prev) => prev.filter((m) => m.learning_unit_id !== unit.id));
      setUnits((prev) => prev.filter((u) => u.id !== unit.id));
      if (selectedUnitId === unit.id) setSelectedUnitId("");
      toast.success("Lesson deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete this lesson.");
    } finally {
      setSaving(false);
    }
  };

  // ---- Drag and drop --------------------------------------------------------

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    // Resource reorder inside the selected lesson.
    if (selectedMaterialIds.includes(activeId) && selectedMaterialIds.includes(overId)) {
      const oldIndex = selectedMaterialIds.indexOf(activeId);
      const newIndex = selectedMaterialIds.indexOf(overId);
      if (oldIndex < 0 || newIndex < 0) return;
      const ordered = arrayMove(selectedMaterialIds, oldIndex, newIndex);
      setMaterials((prev) => prev.map((m) => {
        const idx = ordered.indexOf(m.id);
        return idx >= 0 ? { ...m, sort_order: idx + 1 } : m;
      }));
      try {
        await academicApi.reorderMaterials(ordered.map((id, index) => ({ id, sort_order: index + 1 })));
        toast.success("Resource order saved.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not save resource order.");
        void loadData(true);
      }
      return;
    }

    // Unit reorder among siblings (modules/chapters at a level, or lessons in the same container).
    let siblings: string[] | undefined;
    for (const list of siblingMap.values()) {
      if (list.includes(activeId) && list.includes(overId)) { siblings = list; break; }
    }
    if (!siblings) {
      toast.info("To move a lesson into another module or chapter, change its Parent in the editor.");
      return;
    }
    const oldIndex = siblings.indexOf(activeId);
    const newIndex = siblings.indexOf(overId);
    const ordered = arrayMove(siblings, oldIndex, newIndex);
    setUnits((prev) => prev.map((u) => {
      const idx = ordered.indexOf(u.id);
      return idx >= 0 ? { ...u, position: idx + 1 } : u;
    }));
    try {
      await academicApi.reorderUnits(ordered.map((id, index) => ({ id, position: index + 1 })));
      toast.success("Lesson order saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save lesson order.");
      void loadData(true);
    }
  };

  // ---- Resource actions -----------------------------------------------------

  const validateUpload = (file: File): { mime: string; ext?: string } | string => {
    const valid = validateTrainingMaterialFile(file);
    if (typeof valid === "string") return valid;
    if (file.size > MAX_TRAINING_MATERIAL_BYTES) return `"${file.name}" is larger than 100 MB.`;
    return valid;
  };

  const uploadFiles = async (fileList: FileList | File[]) => {
    if (!selectedUnit || !selectedCohort || !currentUser) return;
    if (!canEditMaterials) { toast.error("You do not have permission to upload learning resources."); return; }
    if (selectedHasChildren) { toast.error("Select a lesson (not a module or chapter) to upload resources."); return; }
    const files = Array.from(fileList);
    if (!files.length) return;
    let sort = selectedMaterials.reduce((max, mat) => Math.max(max, mat.sort_order ?? 0), 0);
    const created: TrainingMaterial[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setUploading({ current: i + 1, total: files.length, name: file.name });
      const valid = validateUpload(file);
      if (typeof valid === "string") { toast.error(valid); continue; }
      let uploaded: { path: string; mime: string } | null = null;
      try {
        uploaded = await academicApi.uploadMaterial(file, selectedCohort.id, currentUser.id);
        sort += 1;
        const title = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || file.name;
        const material = await academicApi.createMaterial({
          program_id: selectedCohort.programId,
          cohort_id: selectedCohort.id,
          learning_unit_id: selectedUnit.id,
          created_by: currentUser.id,
          title,
          description: "",
          material_type: materialTypeForUpload(uploaded.mime, file.name),
          file_path: uploaded.path,
          external_url: null,
          mime_type: uploaded.mime,
          status: "draft",
          file_name: file.name,
          file_size: file.size,
          sort_order: sort,
          captions_url: null,
          metadata: {},
        });
        created.push(material);
      } catch (err) {
        if (uploaded) void academicApi.deleteMaterialUpload(uploaded.path).catch(() => undefined);
        toast.error(err instanceof Error ? err.message : `Could not upload "${file.name}".`);
      }
    }
    if (created.length) {
      setMaterials((prev) => [...prev, ...created]);
      toast.success(`${created.length} resource${created.length === 1 ? "" : "s"} uploaded as draft. Submit each resource for approval when ready.`);
    }
    setUploading(null);
  };

  const saveInteractiveActivity = async (activity: InteractiveActivity) => {
    if (!selectedUnit || !selectedCohort || !currentUser) return;
    if (!canEditMaterials) { toast.error("You do not have permission to build interactive activities."); return; }
    setActivitySaving(true);
    try {
      const metadata = { ...(activityEditor.material?.metadata ?? {}), activity };
      const title = activity.title?.trim() || activityEditor.material?.title || INTERACTIVE_TYPE_META[activity.activity_type].label;
      if (activityEditor.material) {
        const updated = await academicApi.updateMaterial(activityEditor.material.id, { title, description: activity.instructions ?? "", metadata, material_type: "interactive" });
        setMaterials((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        toast.success("Interactive activity updated.");
      } else {
        let sort = selectedMaterials.reduce((max, mat) => Math.max(max, mat.sort_order ?? 0), 0) + 1;
        const material = await academicApi.createMaterial({
          program_id: selectedCohort.programId,
          cohort_id: selectedCohort.id,
          learning_unit_id: selectedUnit.id,
          created_by: currentUser.id,
          title,
          description: activity.instructions ?? "",
          material_type: "interactive",
          file_path: null,
          external_url: null,
          mime_type: null,
          status: "draft",
          file_name: null,
          file_size: null,
          sort_order: sort,
          captions_url: null,
          metadata,
        });
        setMaterials((prev) => [...prev, material]);
        sort += 1;
        toast.success("Interactive activity saved as draft. Submit it for approval when ready.");
      }
      setActivityEditor({ open: false, material: null });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save this interactive activity.");
    } finally {
      setActivitySaving(false);
    }
  };

  const startEditMaterial = (mat: TrainingMaterial) => {
    setEditingMaterialId(mat.id);
    setMaterialEdit({
      title: mat.title,
      description: mat.description ?? "",
      captions_url: mat.captions_url ?? "",
      flipbook: preferFlipbook(mat),
    });
  };

  const saveMaterialEdit = async (mat: TrainingMaterial) => {
    if (!canEditMaterials) { toast.error("You do not have permission to edit resources."); return; }
    const title = materialEdit.title.trim();
    if (!title) { toast.error("Resource title is required."); return; }
    const captions = materialEdit.captions_url.trim();
    if (captions && !/^https:\/\//i.test(captions)) { toast.error("Captions URL must start with https://"); return; }
    setMaterialBusyId(mat.id);
    try {
      const meta = { ...(mat.metadata ?? {}) } as Record<string, unknown>;
      let materialType = mat.material_type;
      if (isPdfMaterial(mat)) {
        meta.viewer = materialEdit.flipbook ? "flipbook" : "pdf";
        materialType = materialEdit.flipbook ? "flipbook" : "pdf";
      }
      const updated = await academicApi.updateMaterial(mat.id, {
        title,
        description: materialEdit.description.trim(),
        captions_url: captions || null,
        material_type: materialType,
        metadata: meta,
      });
      setMaterials((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingMaterialId(null);
      toast.success("Resource details saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save this resource.");
    } finally {
      setMaterialBusyId(null);
    }
  };

  const triggerReplace = (mat: TrainingMaterial) => {
    if (!canEditMaterials) { toast.error("You do not have permission to replace files."); return; }
    replaceTargetRef.current = mat;
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (file: File) => {
    const mat = replaceTargetRef.current;
    replaceTargetRef.current = null;
    if (!mat || !selectedCohort || !currentUser) return;
    const valid = validateUpload(file);
    if (typeof valid === "string") { toast.error(valid); return; }
    setMaterialBusyId(mat.id);
    let uploaded: { path: string; mime: string } | null = null;
    try {
      uploaded = await academicApi.uploadMaterial(file, selectedCohort.id, currentUser.id);
      const newType = materialTypeForUpload(uploaded.mime, file.name);
      const meta = { ...(mat.metadata ?? {}) } as Record<string, unknown>;
      if (newType === "pdf" || newType === "flipbook") meta.viewer = "pdf"; else delete meta.viewer;
      const updated = await academicApi.updateMaterial(mat.id, {
        file_path: uploaded.path,
        mime_type: uploaded.mime,
        file_name: file.name,
        file_size: file.size,
        material_type: newType,
        metadata: meta,
        captions_url: newType === "video" ? mat.captions_url ?? null : null,
      });
      const oldPath = mat.file_path;
      setMaterials((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      if (oldPath && oldPath !== uploaded.path && !materials.some((other) => other.id !== mat.id && other.file_path === oldPath)) {
        void academicApi.deleteMaterialUpload(oldPath).catch(() => undefined);
      }
      toast.success("File replaced.");
    } catch (err) {
      if (uploaded) void academicApi.deleteMaterialUpload(uploaded.path).catch(() => undefined);
      toast.error(err instanceof Error ? err.message : "Could not replace this file.");
    } finally {
      setMaterialBusyId(null);
    }
  };

  const submitMaterial = async (mat: TrainingMaterial) => {
    if (mat.created_by !== currentUser?.id) { toast.error("Only the staff member who uploaded this resource can submit it."); return; }
    setMaterialBusyId(mat.id);
    try {
      await academicApi.submit("training_material", mat.id);
      setMaterials((prev) => prev.map((m) => (m.id === mat.id ? { ...m, status: "submitted" } : m)));
      toast.success("Resource submitted for approval.");
      void loadQueue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit this resource.");
    } finally {
      setMaterialBusyId(null);
    }
  };

  const togglePublishMaterial = async (mat: TrainingMaterial, publish: boolean) => {
    if (!canApproveMaterials) { toast.error("You do not have permission to publish resources."); return; }
    setMaterialBusyId(mat.id);
    try {
      await academicApi.publishMaterial(mat.id, publish);
      setMaterials((prev) => prev.map((m) => (m.id === mat.id ? { ...m, status: publish ? "approved" : "draft" } : m)));
      toast.success(publish ? "Resource published to students." : "Resource unpublished and moved to draft.");
      void loadQueue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change publication state.");
    } finally {
      setMaterialBusyId(null);
    }
  };

  const archiveMaterial = async (mat: TrainingMaterial, archive: boolean) => {
    if (!canEditMaterials && !canApproveMaterials) { toast.error("You do not have permission to archive resources."); return; }
    if (archive && !window.confirm(`Archive "${mat.title}"? Students will no longer see it.`)) return;
    setMaterialBusyId(mat.id);
    try {
      await academicApi.archiveItem("training_material", mat.id, archive);
      setMaterials((prev) => prev.map((m) => (m.id === mat.id ? { ...m, archived_at: archive ? new Date().toISOString() : null } : m)));
      if (editingMaterialId === mat.id) setEditingMaterialId(null);
      toast.success(archive ? "Resource archived." : "Resource restored.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not archive this resource.");
    } finally {
      setMaterialBusyId(null);
    }
  };

  const deleteMaterialRow = async (mat: TrainingMaterial) => {
    if (!canEditMaterials) { toast.error("You do not have permission to delete resources."); return; }
    if (mat.status === "approved") { toast.error("Unpublish this resource before deleting it."); return; }
    if (!window.confirm(`Delete "${mat.title}"? This cannot be undone.`)) return;
    setMaterialBusyId(mat.id);
    try {
      await academicApi.deleteMaterial(mat.id);
      setMaterials((prev) => prev.filter((m) => m.id !== mat.id));
      const path = mat.file_path;
      if (path && !materials.some((other) => other.id !== mat.id && other.file_path === path)) {
        void academicApi.deleteMaterialUpload(path).catch(() => undefined);
      }
      if (editingMaterialId === mat.id) setEditingMaterialId(null);
      toast.success("Resource deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete this resource.");
    } finally {
      setMaterialBusyId(null);
    }
  };

  const reviewItem = async (item: ApprovalItem, decision: "approved" | "rejected" | "revision_requested") => {
    const note = (reviewNotes[item.entity_id] ?? "").trim();
    if (decision !== "approved" && note.length < 3) { toast.error("Add a short note for a rejection or revision request."); return; }
    setReviewingId(item.entity_id);
    try {
      await academicApi.review(item.entity_type, item.entity_id, decision, note || "Approved");
      toast.success(decision === "approved" ? `Approved: ${item.title}` : decision === "rejected" ? `Rejected: ${item.title}` : `Revision requested: ${item.title}`);
      setReviewNotes((prev) => { const next = { ...prev }; delete next[item.entity_id]; return next; });
      await loadQueue();
      setReloadKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save this decision.");
    } finally {
      setReviewingId("");
    }
  };

  // ---- Programme and cohort creation ----------------------------------------

  const submitProgram = async (e: FormEvent) => {
    e.preventDefault();
    if (!canPrograms) return;
    if (!programForm.title.trim()) { toast.error("Programme title is required."); return; }
    setProgramSaving(true);
    const error = await addProgram({
      title: programForm.title.trim(),
      category: programForm.category || "Short Certificate Programmes",
      programmeCategory: programForm.category || "Short Certificate Programmes",
      skillCategory: programForm.skillCategory,
      durationWeeks: Math.max(1, Number(programForm.durationWeeks) || 1),
      registrationFee: Math.max(0, Number(programForm.registrationFee) || 0),
      programmeCategory: programForm.category || "Short Certificate Programmes",
      certification: programForm.certification.trim() || "Certificate of Completion",
      awardType: programForm.awardType || "Certificate of Completion",
      description: programForm.description.trim(),
      entryRequirements: programForm.entryRequirements.trim(),
      modulesRaw: programForm.modulesRaw,
      deliveryModes: programForm.deliveryModes.length ? programForm.deliveryModes : ["online"],
      studyPlan: programForm.studyPlan.trim() || undefined,
      published: true,
    });
    setProgramSaving(false);
    if (error) { toast.error(error); return; }
    toast.success("Programme created. Create a cohort for it, then build its lessons.");
    setProgramDialogOpen(false);
    setProgramForm({ title: "", category: "Short Certificate Programmes", skillCategory: "Professional Skills", durationWeeks: "4", registrationFee: "0", certification: "Certificate of Completion", awardType: "Certificate of Completion", description: "", entryRequirements: "", modulesRaw: "", studyPlan: "", deliveryModes: ["online"] });
  };

  const openCohortDialog = () => {
    const today = new Date();
    const end = new Date(today.getTime() + 56 * 86400000);
    setCohortForm({
      name: "",
      programId: selectedCohort?.programId ?? state.programs[0]?.id ?? "",
      teacherId: currentUser?.role === "Teacher-Instructor" ? currentUser.id : selectedCohort?.teacherId ?? "",
      startDate: today.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      room: "",
    });
    setCohortDialogOpen(true);
  };

  const submitCohort = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCohorts) return;
    const name = cohortForm.name.trim();
    if (!name || !cohortForm.programId) { toast.error("Cohort name and programme are required."); return; }
    if (!cohortForm.startDate || !cohortForm.endDate || cohortForm.endDate < cohortForm.startDate) { toast.error("End date must be on or after the start date."); return; }
    setCohortSaving(true);
    const error = await addCohort({
      name,
      programId: cohortForm.programId,
      teacherId: cohortForm.teacherId,
      startDate: cohortForm.startDate,
      endDate: cohortForm.endDate,
      room: cohortForm.room.trim(),
      studentIds: [],
    });
    setCohortSaving(false);
    if (error) { toast.error(error); return; }
    setCohortDialogOpen(false);
    setPendingCohortName(name);
    toast.success("Cohort created. You can now build its lessons.");
  };

  // ---- Derived UI data ------------------------------------------------------

  const openResearchDialog = () => {
    if (selectedCohort?.programId) setSpProgramId((prev) => prev || selectedCohort.programId);
    setResearchOpen(true);
    void loadResearchDrafts();
  };

  const saveResearchDraft = async (): Promise<boolean> => {
    if (!researchSelectedId) return false;
    if (!researchTitle.trim() || !researchContent.trim()) {
      toast.error("Enter a lesson title and research content.");
      return false;
    }
    setResearchBusy(true);
    try {
      const updated = await updateAssistantResearchDraft(researchSelectedId, { title: researchTitle, content: researchContent });
      setResearchDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      toast.success("Research draft saved.");
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the research draft.");
      return false;
    } finally {
      setResearchBusy(false);
    }
  };

  const removeResearchDraft = async (id: string) => {
    if (!window.confirm("Delete this AI research draft?")) return;
    setResearchBusy(true);
    try {
      await deleteAssistantResearchDraft(id);
      const next = researchDrafts.filter((d) => d.id !== id);
      setResearchDrafts(next);
      if (researchSelectedId === id) setResearchSelectedId(next[0]?.id ?? "");
      toast.success("Research draft deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the research draft.");
    } finally {
      setResearchBusy(false);
    }
  };

  const createCohortDraftFromResearch = async () => {
    if (!selectedCohort) { toast.error("Select a cohort first."); return; }
    if (!canEditUnits) { toast.error("You do not have permission to create lessons."); return; }
    if (!researchTitle.trim() || !researchContent.trim()) { toast.error("Enter a lesson title and research content."); return; }
    setResearchBusy(true);
    try {
      if (researchSelectedId) {
        await updateAssistantResearchDraft(researchSelectedId, { title: researchTitle, content: researchContent }).catch(() => undefined);
      }
      const siblings = units.filter((u) => u.cohort_id === selectedCohort.id && (u.parent_id ?? null) === null && !u.archived_at);
      const position = siblings.reduce((max, u) => Math.max(max, u.position), 0) + 1;
      const plain = researchContent.replace(/[#*_>`~\[\]()]/g, " ").replace(/\s+/g, " ").trim();
      const created = await academicApi.createUnit({
        program_id: selectedCohort.programId,
        cohort_id: selectedCohort.id,
        course_plan_id: null,
        parent_id: null,
        title: researchTitle.trim().slice(0, 250),
        summary: plain.slice(0, 240),
        unit_type: "topic",
        position,
        learning_objectives: [],
        lesson_type: "text",
        content_body: researchContent.trim(),
        content_format: "markdown",
        status: "draft",
      });
      setUnits((prev) => [...prev, created]);
      setCohortId(selectedCohort.id);
      setSelectedUnitId(created.id);
      setUnitForm(formFromUnit(created));
      setResearchOpen(false);
      setTab("builder");
      toast.success("Draft lesson created in Lesson Builder. Edit it, then submit or publish.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the draft lesson.");
    } finally {
      setResearchBusy(false);
    }
  };

  const createSelfPacedDraftFromResearch = async () => {
    if (!spProgramId || !spWeekId) { toast.error("Choose a self-paced programme and week first."); return; }
    if (!researchTitle.trim() || !researchContent.trim()) { toast.error("Enter a lesson title and research content."); return; }
    setResearchBusy(true);
    try {
      if (researchSelectedId) {
        await updateAssistantResearchDraft(researchSelectedId, { title: researchTitle, content: researchContent }).catch(() => undefined);
      }
      await createLesson({
        weekId: spWeekId,
        title: researchTitle.trim().slice(0, 250),
        content: researchContent.trim(),
        published: false,
      });
      setResearchOpen(false);
      toast.success("Self-paced lesson saved as draft. Open Self-Paced Learning → Instructor → Manage Self-Paced Content to edit and publish it.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the self-paced draft lesson.");
    } finally {
      setResearchBusy(false);
    }
  };

  const openInBuilder = (item: ApprovalItem) => {
    setTab("builder");
    setEditingMaterialId(null);
    if (item.entity_type === "learning_unit") {
      const unit = units.find((u) => u.id === item.entity_id);
      if (!unit) { toast.error("This unit was not found in your course list."); return; }
      if (unit.cohort_id) setCohortId(unit.cohort_id);
      setSelectedUnitId(unit.id);
      setUnitForm(formFromUnit(unit));
      return;
    }
    const mat = materials.find((m) => m.id === item.entity_id);
    if (!mat) { toast.error("This resource was not found in your course list."); return; }
    if (mat.cohort_id) setCohortId(mat.cohort_id);
    if (mat.learning_unit_id) {
      const unit = units.find((u) => u.id === mat.learning_unit_id);
      if (unit) {
        setSelectedUnitId(unit.id);
        setUnitForm(formFromUnit(unit));
      }
    }
    startEditMaterial(mat);
  };

  const previewMaterials = selectedActiveMaterials;
  const isSelectedLeaf = Boolean(selectedUnit) && !selectedHasChildren;

  const outlineCtx: OutlineContext = {
    selectedId: selectedUnitId,
    collapsed,
    onToggleCollapse: (id) => setCollapsed((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }),
    onSelect: pickUnit,
    materialCounts,
    canEditUnits,
    canApproveUnits,
    saving,
    onDuplicate: (unit) => void duplicateUnit(unit),
    onArchive: (unit, archive) => void archiveUnit(unit, archive),
    onDelete: (unit) => void deleteUnit(unit),
    onTogglePublish: (unit, publish) => void togglePublishUnit(unit, publish),
  };

  const parentOptions = selectedUnit
    ? activeUnits.filter((u) => u.unit_type !== "topic" && u.id !== selectedUnit.id && !collectDescendantIds(activeUnits, selectedUnit.id).has(u.id)).sort(compareUnits)
    : [];
  const createParentOptions = activeUnits
    .filter((u) => (createForm.unit_type === "chapter" ? u.unit_type === "module" || u.unit_type === "chapter" : u.unit_type !== "topic"))
    .sort(compareUnits);

  const cohortSelect = (
    <Select value={effectiveCohortId} onValueChange={(v) => { setCohortId(v); setSelectedUnitId(""); setEditingMaterialId(null); }}>
      <SelectTrigger aria-label="Choose course cohort"><SelectValue placeholder="Choose course" /></SelectTrigger>
      <SelectContent>
        {manageableCohorts.map((cohort) => {
          const program = state.programs.find((p) => p.id === cohort.programId);
          return <SelectItem key={cohort.id} value={cohort.id}>{program?.title ?? cohort.programId} — {cohort.name}</SelectItem>;
        })}
      </SelectContent>
    </Select>
  );

  const cohortProgressData = useMemo(() => {
    if (!selectedCohort) return { students: [] as { id: string; name: string; email: string; completed: number; total: number; percent: number; lastActivity: string }[], totalLeaves: 0, average: 0 };
    const approvedTree = buildUnitTree(activeUnits.filter((u) => u.status === "approved"));
    const leafIds = new Set(flattenLeaves(approvedTree).map((leaf) => leaf.unit.id));
    const students = state.users
      .filter((u) => u.role === "Student" && (selectedCohort.studentIds.includes(u.id) || u.cohortIds.includes(selectedCohort.id)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((student) => {
        const mine = progressRows.filter((row) => row.student_id === student.id && row.cohort_id === selectedCohort.id && leafIds.has(row.learning_unit_id));
        const completed = mine.filter((row) => row.status === "completed").length;
        const last = mine.map((row) => row.completed_at || row.updated_at || "").filter(Boolean).sort().pop() ?? "";
        return { id: student.id, name: student.name, email: student.email, completed, total: leafIds.size, percent: leafIds.size ? Math.round((completed / leafIds.size) * 100) : 0, lastActivity: last };
      });
    const average = students.length ? Math.round(students.reduce((sum, s) => sum + s.percent, 0) / students.length) : 0;
    return { students, totalLeaves: leafIds.size, average };
  }, [selectedCohort, activeUnits, progressRows, state.users]);

  if (!canUseBuilder) {
    return (
      <div className={cn(panelClass, "p-6")}>
        <EmptyState icon={Layers} title="Lesson Builder is for instructors and administrators" hint="Your role does not include lesson or resource management permissions." />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className={cn(panelClass, "p-5")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">AFRICA OF HOPE · Digital learning</p>
            <h1 className="mt-0.5 text-2xl font-bold text-emerald-950">Lesson Builder</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">Build courses, modules, chapters and lessons. Upload videos, images, documents, audio and digital manuals, then publish through the approval workflow.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canPrograms && (
              <Button variant="outline" size="sm" onClick={() => setProgramDialogOpen(true)}><FolderPlus className="mr-1.5 h-4 w-4" /> New programme</Button>
            )}
            {canCohorts && (
              <Button variant="outline" size="sm" onClick={openCohortDialog}><Users className="mr-1.5 h-4 w-4" /> New cohort</Button>
            )}
            <Button variant="outline" size="sm" onClick={openResearchDialog}>
              <Sparkles className="mr-1.5 h-4 w-4" /> AI research drafts{researchDrafts.length ? ` (${researchDrafts.length})` : ""}
            </Button>
            <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => { setTab("builder"); openCreateUnit("topic"); }} disabled={!selectedCohort || !canEditUnits}>
              <Plus className="mr-1.5 h-4 w-4" /> New lesson
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Lesson Builder sections">
          {([
            ["builder", "Course builder"],
            ...(canApproveAny ? [["approvals", `Approval queue${queue.length ? ` (${queue.length})` : ""}`] as [BuilderTab, string]] : []),
            ...(canApproveAny || canEditUnits ? [["progress", "Student progress"] as [BuilderTab, string]] : []),
          ] as [BuilderTab, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn("h-10 rounded-xl px-4 text-sm font-bold transition", tab === key ? "bg-emerald-800 text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {loading && (
        <div className={cn(panelClass, "flex items-center justify-center gap-2 p-10 text-sm text-slate-500")}>
          <Loader2 className="h-5 w-5 animate-spin text-emerald-700" /> Loading lessons and resources…
        </div>
      )}

      {!loading && loadError && (
        <div className={cn(panelClass, "p-5")}>
          <p className="text-sm text-rose-700" role="alert">{loadError}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setReloadKey((k) => k + 1)}><RefreshCw className="mr-1.5 h-4 w-4" /> Retry</Button>
        </div>
      )}

      {!loading && !loadError && tab === "builder" && (
        manageableCohorts.length === 0 ? (
          <div className={cn(panelClass, "p-6")}>
            <EmptyState icon={Users} title="No assigned cohorts yet" hint={canCohorts ? "Create a cohort and assign yourself as instructor, or ask an administrator to assign you." : "Ask an administrator to assign you to a cohort before building lessons."} />
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void handleDragEnd(event)}>
            {!canEditUnits && (
              <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Your role can review or manage resources, but not create lessons.</p>
            )}
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
              {/* LEFT: structure outline */}
              <aside className={cn(panelClass, "h-fit min-w-0 p-4 xl:sticky xl:top-4")}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-emerald-900">Course structure</h2>
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => void refreshData()} disabled={refreshingData} title="Refresh data" aria-label="Refresh course data"><RefreshCw className={cn("h-3.5 w-3.5", refreshingData && "animate-spin")} /></Button>
                </div>
                <div className="mt-2">{cohortSelect}</div>
                {selectedProgram && selectedCohort && (
                  <p className="mt-1.5 text-xs text-slate-500">{selectedProgram.code ? `${selectedProgram.code} · ` : ""}{selectedCohort.name} · {selectedCohort.startDate} → {selectedCohort.endDate}</p>
                )}
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  <Button variant="outline" size="sm" className="h-9 px-1.5 text-[11px]" disabled={!selectedCohort || !canEditUnits} onClick={() => openCreateUnit("module")}><Layers className="mr-1 h-3.5 w-3.5" /> Module</Button>
                  <Button variant="outline" size="sm" className="h-9 px-1.5 text-[11px]" disabled={!selectedCohort || !canEditUnits} onClick={() => openCreateUnit("chapter")}><BookOpen className="mr-1 h-3.5 w-3.5" /> Chapter</Button>
                  <Button variant="outline" size="sm" className="h-9 px-1.5 text-[11px]" disabled={!selectedCohort || !canEditUnits} onClick={() => openCreateUnit("topic")}><FilePlus2 className="mr-1 h-3.5 w-3.5" /> Lesson</Button>
                </div>
                <p className="mt-2 text-[11px] leading-4 text-slate-400">Use the grip handles to reorder modules, chapters and lessons. Drag resources in the editor to reorder them.</p>

                <div className="mt-3 max-h-[58vh] space-y-1 overflow-y-auto pr-1">
                  {tree.length === 0 && (
                    <div className="rounded-xl border border-dashed border-emerald-900/15 p-5 text-center">
                      <Layers className="mx-auto h-6 w-6 text-emerald-700" />
                      <p className="mt-1.5 text-sm font-semibold text-slate-800">Start with a module or lesson</p>
                      <p className="mt-0.5 text-xs text-slate-500">Create a module, chapter or lesson, then upload its multimedia resources.</p>
                    </div>
                  )}
                  <SortableContext items={tree.map((node) => node.unit.id)} strategy={verticalListSortingStrategy}>
                    {tree.map((node) => <SortableUnitNode key={node.unit.id} node={node} ctx={outlineCtx} />)}
                  </SortableContext>
                </div>

                {archivedUnits.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500"><Archive className="h-3.5 w-3.5" /> Archived units ({archivedUnits.length})</p>
                    <div className="mt-2 space-y-1">
                      {archivedUnits.map((unit) => (
                        <div key={unit.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                          <span className="min-w-0 truncate text-slate-600" title={unit.title}>{unit.title}</span>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" disabled={!canEditUnits || saving} onClick={() => void archiveUnit(unit, false)}>
                            <ArchiveRestore className="mr-1 h-3.5 w-3.5" /> Restore
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* RIGHT: selected unit editor */}
              <section className={cn(panelClass, "min-w-0 p-4 sm:p-5")}>
                {!selectedUnit ? (
                  <EmptyState icon={FilePlus2} title="Select a unit to edit" hint="Choose a module, chapter or lesson on the left, or create a new one." />
                ) : (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="bg-emerald-100 text-emerald-800">{UNIT_TYPE_LABEL[selectedUnit.unit_type]}</Badge>
                          <StatusBadge status={selectedUnit.status} />
                          {selectedUnit.archived_at && <Badge variant="outline">Archived</Badge>}
                          {selectedUnit.updated_at && <span className="text-[11px] text-slate-400">Updated {new Date(selectedUnit.updated_at).toLocaleString()}</span>}
                        </div>
                        <h2 className="mt-2 break-words text-xl font-bold text-emerald-950">{selectedUnit.title}</h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {selectedUnit.status === "approved" ? "Published — changes save immediately for students." : selectedUnit.status === "submitted" ? "Submitted — waiting for an academic administrator to review." : selectedUnit.status === "revision_requested" ? "Revision requested — update the content and resubmit." : selectedUnit.status === "rejected" ? "Rejected — duplicate this unit or contact an administrator." : "Draft — only staff can see this content."}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => setPreview({ open: true, materialId: selectedActiveMaterials[0]?.id ?? null })} disabled={selectedHasChildren}>
                          <Eye className="mr-1 h-4 w-4" /> Preview
                        </Button>
                        {canApproveUnits && (
                          <Button
                            size="sm"
                            className={selectedUnit.status === "approved" ? "bg-white text-slate-700 hover:bg-slate-50" : "bg-emerald-700 hover:bg-emerald-800"}
                            variant={selectedUnit.status === "approved" ? "outline" : "default"}
                            disabled={saving}
                            onClick={() => void togglePublishUnit(selectedUnit, selectedUnit.status !== "approved")}
                          >
                            {selectedUnit.status === "approved" ? <><Archive className="mr-1 h-4 w-4" /> Unpublish</> : <><CheckCircle2 className="mr-1 h-4 w-4" /> Publish</>}
                          </Button>
                        )}
                        {canEditUnits && (
                          <>
                            <Button variant="outline" size="sm" disabled={saving} onClick={() => void duplicateUnit(selectedUnit)}><Copy className="mr-1 h-3.5 w-3.5" /> Duplicate</Button>
                            <Button variant="outline" size="sm" disabled={saving} onClick={() => void archiveUnit(selectedUnit, true)}><Archive className="mr-1 h-3.5 w-3.5" /> Archive</Button>
                            {selectedUnit.status !== "approved" && (
                              <Button variant="outline" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={saving} onClick={() => void deleteUnit(selectedUnit)}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {selectedUnit.revision_note && (
                      <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs leading-5 text-violet-900">
                        <strong>Reviewer note:</strong> {selectedUnit.revision_note}
                      </div>
                    )}

                    {/* Unit editor form */}
                    <div className="grid min-w-0 grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <Label htmlFor="unit-title">Title</Label>
                        <Input id="unit-title" className="mt-1" value={unitForm.title} onChange={(e) => setUnitForm({ ...unitForm, title: e.target.value })} placeholder="Lesson or module title" maxLength={250} />
                      </div>
                      <div className="sm:col-span-2">
                        <Label htmlFor="unit-summary">Short description</Label>
                        <Textarea id="unit-summary" className="mt-1" rows={2} value={unitForm.summary} onChange={(e) => setUnitForm({ ...unitForm, summary: e.target.value })} placeholder="What will students learn in this lesson?" />
                      </div>
                      <div>
                        <Label>Parent</Label>
                        <Select value={unitForm.parent_id || "__root__"} onValueChange={(value) => setUnitForm({ ...unitForm, parent_id: value === "__root__" ? "" : value })}>
                          <SelectTrigger className="mt-1"><SelectValue placeholder="Top level" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__root__">Top level (no parent)</SelectItem>
                            {parentOptions.map((option) => (
                              <SelectItem key={option.id} value={option.id}>{UNIT_TYPE_LABEL[option.unit_type]} · {option.title}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="mt-1 text-[11px] text-slate-400">Move this unit under another module or chapter.</p>
                      </div>
                      <div>
                        <Label>Structure</Label>
                        <div className="mt-1 flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">{UNIT_TYPE_LABEL[selectedUnit.unit_type]} <span className="ml-2 text-[11px] text-slate-400">(create a new unit to change type)</span></div>
                      </div>
                      {isSelectedLeaf && (
                        <>
                          <div>
                            <Label>Lesson type</Label>
                            <Select value={unitForm.lesson_type} onValueChange={(value) => setUnitForm({ ...unitForm, lesson_type: value as LessonType })}>
                              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {LESSON_TYPE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label htmlFor="unit-minutes">Estimated minutes</Label>
                            <Input id="unit-minutes" className="mt-1" type="number" min={0} max={100000} value={unitForm.estimated_minutes} onChange={(e) => setUnitForm({ ...unitForm, estimated_minutes: e.target.value })} placeholder="e.g. 20" />
                          </div>
                        </>
                      )}
                      <div>
                        <Label htmlFor="unit-available">Available from (optional)</Label>
                        <Input id="unit-available" className="mt-1" type="datetime-local" value={unitForm.available_from} onChange={(e) => setUnitForm({ ...unitForm, available_from: e.target.value })} />
                      </div>
                      <div>
                        <Label htmlFor="unit-due">Due date (optional)</Label>
                        <Input id="unit-due" className="mt-1" type="datetime-local" value={unitForm.due_at} onChange={(e) => setUnitForm({ ...unitForm, due_at: e.target.value })} />
                      </div>
                      <div className="sm:col-span-2">
                        <Label htmlFor="unit-objectives">Learning objectives <span className="font-normal text-slate-400">(one per line)</span></Label>
                        <Textarea id="unit-objectives" className="mt-1" rows={3} value={unitForm.objectivesText} onChange={(e) => setUnitForm({ ...unitForm, objectivesText: e.target.value })} placeholder={"Explain the main concept\nApply the skill in a real task"} />
                      </div>
                      {isSelectedLeaf && (
                        <div className="sm:col-span-2">
                          <Label htmlFor="unit-content">Lesson notes / reading content</Label>
                          <LessonEditor
                            id="unit-content"
                            value={unitForm.content_body}
                            onChange={(value) => setUnitForm({ ...unitForm, content_body: value })}
                            format={unitForm.content_format}
                            onFormatChange={(format) => setUnitForm({ ...unitForm, content_format: format })}
                            rows={10}
                            placeholder="Write the lesson notes. Use the toolbar to add headings, lists, links, images, tables or equations. Shown in the main reader for reading lessons or below media."
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                      {canEditUnits && (
                        <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={saving} onClick={() => void saveUnit()}>
                          {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />} Save changes
                        </Button>
                      )}
                      {canEditUnits && selectedUnit.created_by === currentUser?.id && ["draft", "revision_requested"].includes(selectedUnit.status) && (
                        <Button variant="outline" disabled={saving} onClick={() => void submitUnit()}><Send className="mr-1.5 h-4 w-4" /> Submit for approval</Button>
                      )}
                      {canApproveUnits && selectedUnit.status === "submitted" && (
                        <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={saving} onClick={() => void togglePublishUnit(selectedUnit, true)}><CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve &amp; publish</Button>
                      )}
                      {selectedUnit.status === "submitted" && <span className="text-xs text-slate-500">Academic administrators can review this in the Approval queue.</span>}
                    </div>

                    {/* Multimedia resources */}
                    <div className="border-t border-slate-100 pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><UploadCloud className="h-4 w-4" /> Multimedia resources</h3>
                          <p className="mt-0.5 text-xs text-slate-500">PDF manuals, EPUB e-books, Word (DOC/DOCX), PowerPoint (PPT/PPTX), Excel, TXT/CSV/VTT, images (JPG/PNG/WEBP/GIF/AVIF/HEIC), audio (MP3/WAV/OGG/M4A/AAC/FLAC) and video (MP4/WEBM/MOV/M4V/OGV). Every upload is checked for a valid extension and matching MIME type. Up to 100 MB each. You can also build an interactive activity.</p>
                        </div>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">{selectedActiveMaterials.length} resource{selectedActiveMaterials.length === 1 ? "" : "s"}</span>
                      </div>

                      {selectedHasChildren ? (
                        <div className="mt-3 rounded-xl border border-dashed border-emerald-900/15 bg-emerald-50/40 p-4 text-sm text-slate-600">
                          This is a container with lessons inside it. Select a lesson to upload and manage its multimedia resources.
                        </div>
                      ) : (
                        <>
                          {canEditMaterials && (
                            <>
                              <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                accept={TRAINING_MATERIAL_ACCEPT}
                                className="hidden"
                                onChange={(e) => {
                                  const files = e.target.files ? Array.from(e.target.files) : [];
                                  e.target.value = "";
                                  if (files.length) void uploadFiles(files);
                                }}
                              />
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => { if (!uploading) fileInputRef.current?.click(); }}
                                onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !uploading) { e.preventDefault(); fileInputRef.current?.click(); } }}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => { e.preventDefault(); if (!uploading && e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files); }}
                                className={cn("mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-6 text-center transition hover:border-emerald-500 hover:bg-emerald-50", uploading && "pointer-events-none opacity-60")}
                              >
                                {uploading ? <Loader2 className="h-7 w-7 animate-spin text-emerald-700" /> : <UploadCloud className="h-7 w-7 text-emerald-700" />}
                                <p className="mt-2 text-sm font-bold text-emerald-950">{uploading ? `Uploading ${uploading.current} of ${uploading.total} (${uploadPercent ?? 0}%): ${uploading.name}` : "Click to upload or drop files here"}</p>
                                <p className="mt-0.5 text-xs text-slate-500">Upload several files at once. Uploads start as drafts so you can check them before students see them.</p>
                              </div>
                              <Button type="button" variant="outline" size="sm" className="mt-2 w-full border-emerald-300 text-emerald-900 hover:bg-emerald-50" disabled={Boolean(uploading)} onClick={() => setActivityEditor({ open: true, material: null })}>
                                <Sparkles className="mr-1.5 h-4 w-4" /> Build interactive activity (quiz, matching, ordering, flashcards, slides)
                              </Button>
                            </>
                          )}

                          <input
                            ref={replaceInputRef}
                            type="file"
                            accept={TRAINING_MATERIAL_ACCEPT}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0] ?? null;
                              e.target.value = "";
                              if (file) void handleReplaceFile(file);
                            }}
                          />

                          {selectedActiveMaterials.length === 0 ? (
                            <p className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">No resources attached yet. Upload a file or add lesson notes above.</p>
                          ) : (
                            <div className="mt-3 space-y-2">
                              <SortableContext items={selectedMaterialIds} strategy={verticalListSortingStrategy}>
                                {selectedActiveMaterials.map((mat) => {
                                  const kind = materialKind(mat, selectedUnit.lesson_type);
                                  const Icon = KIND_ICON[kind];
                                  const busy = materialBusyId === mat.id;
                                  return (
                                    <SortableItem key={mat.id} id={mat.id} disabled={!canEditMaterials || Boolean(uploading) || busy || selectedActiveMaterials.length < 2}>
                                      <div className={cn("rounded-2xl border border-slate-100 bg-white p-3 shadow-sm", busy && "opacity-70")}>
                                        <div className="flex flex-wrap items-start gap-2">
                                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Icon className="h-4 w-4" /></span>
                                          <div className="min-w-0 flex-1">
                                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                                              <span className="break-words">{mat.title}</span>
                                              <StatusBadge status={mat.status} />
                                            </p>
                                            <p className="mt-0.5 break-all text-[11px] text-slate-500">
                                              {materialIconLabel(kind)} · {materialFileName(mat)}{mat.file_size ? ` · ${formatBytesLabel(mat.file_size)}` : ""} · Order {mat.sort_order ?? 0}
                                            </p>
                                            {mat.description && <p className="mt-1 text-xs text-slate-600">{mat.description}</p>}
                                            {mat.revision_note && <p className="mt-1 text-xs text-violet-700">Reviewer note: {mat.revision_note}</p>}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1">
                                            <Button variant="outline" size="sm" className="h-8 px-2 text-xs" onClick={() => setPreview({ open: true, materialId: mat.id })} title="Preview resource"><Eye className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Preview</span></Button>
                                            {canEditMaterials && kind === "interactive" && (
                                              <Button variant="outline" size="sm" className="h-8 px-2 text-xs" disabled={busy} onClick={() => setActivityEditor({ open: true, material: mat })} title="Edit interactive activity"><Sparkles className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Edit activity</span></Button>
                                            )}
                                            {canEditMaterials && (
                                              <>
                                                <Button variant="outline" size="sm" className="h-8 px-2 text-xs" disabled={busy} onClick={() => (editingMaterialId === mat.id ? setEditingMaterialId(null) : startEditMaterial(mat))} title="Edit resource details"><Pencil className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Edit</span></Button>
                                                {kind !== "interactive" && (
                                                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs" disabled={busy || Boolean(uploading)} onClick={() => triggerReplace(mat)} title="Replace uploaded file"><RefreshCw className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Replace</span></Button>
                                                )}
                                              </>
                                            )}
                                            {mat.created_by === currentUser?.id && ["draft", "revision_requested"].includes(mat.status) && (
                                              <Button size="sm" className="h-8 bg-emerald-700 px-2 text-xs hover:bg-emerald-800" disabled={busy} onClick={() => void submitMaterial(mat)} title="Submit for approval"><Send className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Submit</span></Button>
                                            )}
                                            {canApproveMaterials && (
                                              <Button
                                                variant={mat.status === "approved" ? "outline" : "default"}
                                                size="sm"
                                                className={cn("h-8 px-2 text-xs", mat.status !== "approved" && "bg-emerald-700 hover:bg-emerald-800")}
                                                disabled={busy}
                                                onClick={() => void togglePublishMaterial(mat, mat.status !== "approved")}
                                                title={mat.status === "approved" ? "Unpublish resource" : "Publish resource"}
                                              >
                                                {mat.status === "approved" ? <><Archive className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Unpublish</span></> : <><CheckCircle2 className="h-3.5 w-3.5" /><span className="ml-1 hidden sm:inline">Publish</span></>}
                                              </Button>
                                            )}
                                            {(canEditMaterials || canApproveMaterials) && (
                                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-amber-700" disabled={busy} onClick={() => void archiveMaterial(mat, true)} title="Archive resource" aria-label={`Archive ${mat.title}`}><Archive className="h-3.5 w-3.5" /></Button>
                                            )}
                                            {canEditMaterials && mat.status !== "approved" && (
                                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-rose-700" disabled={busy} onClick={() => void deleteMaterialRow(mat)} title="Delete resource" aria-label={`Delete ${mat.title}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                                            )}
                                          </div>
                                        </div>

                                        {editingMaterialId === mat.id && (
                                          <div className="mt-3 grid gap-2 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 sm:grid-cols-2">
                                            <div>
                                              <Label htmlFor={`mat-title-${mat.id}`}>Resource title</Label>
                                              <Input id={`mat-title-${mat.id}`} className="mt-1 bg-white" value={materialEdit.title} onChange={(e) => setMaterialEdit({ ...materialEdit, title: e.target.value })} />
                                            </div>
                                            <div>
                                              <Label htmlFor={`mat-captions-${mat.id}`}>Captions URL (VTT, optional)</Label>
                                              <Input id={`mat-captions-${mat.id}`} className="mt-1 bg-white" placeholder="https://…/captions.vtt" value={materialEdit.captions_url} onChange={(e) => setMaterialEdit({ ...materialEdit, captions_url: e.target.value })} />
                                            </div>
                                            <div className="sm:col-span-2">
                                              <Label htmlFor={`mat-desc-${mat.id}`}>Description</Label>
                                              <Textarea id={`mat-desc-${mat.id}`} className="mt-1 bg-white" rows={2} value={materialEdit.description} onChange={(e) => setMaterialEdit({ ...materialEdit, description: e.target.value })} placeholder="Short note students see with this resource" />
                                            </div>
                                            {isPdfMaterial(mat) && (
                                              <label className="flex items-center gap-2 text-xs font-semibold text-emerald-900 sm:col-span-2">
                                                <input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={materialEdit.flipbook} onChange={(e) => setMaterialEdit({ ...materialEdit, flipbook: e.target.checked })} />
                                                Display as interactive digital flipbook (page turning, chapters, bookmarks). The original PDF is not changed.
                                              </label>
                                            )}
                                            <div className="flex gap-2 sm:col-span-2">
                                              <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={busy} onClick={() => void saveMaterialEdit(mat)}><CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Save resource</Button>
                                              <Button size="sm" variant="outline" onClick={() => setEditingMaterialId(null)}>Cancel</Button>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    </SortableItem>
                                  );
                                })}
                              </SortableContext>
                            </div>
                          )}

                          {selectedArchivedMaterials.length > 0 && (
                            <div className="mt-4 border-t border-slate-100 pt-3">
                              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500"><Archive className="h-3.5 w-3.5" /> Archived resources ({selectedArchivedMaterials.length})</p>
                              <div className="mt-2 space-y-1.5">
                                {selectedArchivedMaterials.map((mat) => (
                                  <div key={mat.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                                    <span className="min-w-0 break-words text-slate-600">{mat.title} <span className="text-slate-400">· {materialFileName(mat)}</span></span>
                                    <div className="flex gap-1.5">
                                      {(canEditMaterials || canApproveMaterials) && (
                                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" disabled={materialBusyId === mat.id} onClick={() => void archiveMaterial(mat, false)}><ArchiveRestore className="mr-1 h-3.5 w-3.5" /> Restore</Button>
                                      )}
                                      {canEditMaterials && (
                                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-rose-700" disabled={materialBusyId === mat.id} onClick={() => void deleteMaterialRow(mat)} title="Delete archived resource" aria-label={`Delete ${mat.title}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </DndContext>
        )
      )}

      {!loading && !loadError && tab === "approvals" && canApproveAny && (
        <div className="space-y-4">
          <section className={cn(panelClass, "flex flex-wrap items-center justify-between gap-3 p-4")}>
            <div>
              <h2 className="text-lg font-bold text-emerald-950">Approval queue</h2>
              <p className="text-xs text-slate-500">Review submitted lessons and learning resources. Rejections and revision requests need a note.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadQueue()} disabled={queueLoading}><RefreshCw className={cn("mr-1.5 h-4 w-4", queueLoading && "animate-spin")} /> Refresh</Button>
          </section>
          {queueError && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">{queueError}</p>}
          {queueLoading && queue.length === 0 && <div className={cn(panelClass, "p-8 text-center")}><Loader2 className="mx-auto h-5 w-5 animate-spin text-emerald-700" /></div>}
          {!queueLoading && queue.length === 0 && (
            <div className={cn(panelClass, "p-6")}><EmptyState icon={CheckCircle2} title="Nothing waiting for approval" hint="Submitted lessons and resources will appear here." /></div>
          )}
          {queue.map((item) => {
            const isUnit = item.entity_type === "learning_unit";
            const canDecide = isUnit ? canApproveUnits : canApproveMaterials;
            const busy = reviewingId === item.entity_id;
            return (
              <article key={`${item.entity_type}-${item.entity_id}`} className={cn(panelClass, "p-4 sm:p-5")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="bg-emerald-100 text-emerald-800">{isUnit ? "Lesson / module" : "Learning resource"}</Badge>
                      <StatusBadge status={item.status} />
                    </div>
                    <h3 className="mt-1.5 break-words font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Submitted by {item.owner_name || "Staff"}{item.submitted_at ? ` · ${new Date(item.submitted_at).toLocaleString()}` : ""}</p>
                    {item.context && Object.keys(item.context).length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        {["program_title", "program_name", "cohort_name", "course_name", "unit_title", "material_type"].map((key) => {
                          const value = item.context[key];
                          return typeof value === "string" || typeof value === "number" ? `${key.replace(/_/g, " ")}: ${value}` : null;
                        }).filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </div>
                {canDecide ? (
                  <div className="mt-3 space-y-2">
                    <Textarea
                      aria-label={`Review note for ${item.title}`}
                      rows={2}
                      placeholder="Decision note (required for revision request or rejection)"
                      value={reviewNotes[item.entity_id] ?? ""}
                      onChange={(e) => setReviewNotes((prev) => ({ ...prev, [item.entity_id]: e.target.value }))}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={busy} onClick={() => void reviewItem(item, "approved")}>{busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1 h-3.5 w-3.5" />} Approve</Button>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void reviewItem(item, "revision_requested")}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Request revision</Button>
                      <Button size="sm" variant="outline" className="text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => void reviewItem(item, "rejected")}><Trash2 className="mr-1 h-3.5 w-3.5" /> Reject</Button>
                      <Button size="sm" variant="ghost" onClick={() => openInBuilder(item)}><Pencil className="mr-1 h-3.5 w-3.5" /> Open in builder</Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Your role cannot review this type of content.</p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!loading && !loadError && tab === "progress" && (canApproveAny || canEditUnits) && (
        <div className="space-y-4">
          <section className={cn(panelClass, "p-4")}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0 flex-1 sm:max-w-md">
                <h2 className="text-lg font-bold text-emerald-950">Student learning progress</h2>
                <p className="mb-2 text-xs text-slate-500">Completion of published lessons in the selected cohort.</p>
                {cohortSelect}
              </div>
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center">
                  <p className="text-lg font-bold text-emerald-900">{cohortProgressData.average}%</p>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Average completion</p>
                </div>
                <Button variant="outline" size="sm" onClick={refreshProgress} disabled={progressLoading}><RefreshCw className={cn("mr-1.5 h-4 w-4", progressLoading && "animate-spin")} /> Refresh</Button>
              </div>
            </div>
            {progressError && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">{progressError}{progressRows.length > 0 ? " The last loaded progress stays visible." : ""}</p>}
            {progressNotice && !progressLoading && !progressError && <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800" role="status">{progressNotice}</p>}
          </section>

          <section className={cn(panelClass, "overflow-hidden")}>
            {progressLoading && <div className="p-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-emerald-700" /></div>}
            {!progressLoading && cohortProgressData.students.length === 0 && (
              <EmptyState icon={Users} title="No students in this cohort yet" hint={cohortProgressData.totalLeaves === 0 ? "Publish lessons in this cohort to start tracking progress." : "Add students to the cohort to monitor their completion."} />
            )}
            {!progressLoading && cohortProgressData.students.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="bg-emerald-50/70 text-[11px] font-bold uppercase tracking-wide text-emerald-900">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Completed lessons</th>
                      <th className="px-4 py-3">Progress</th>
                      <th className="px-4 py-3">Last activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cohortProgressData.students.map((student) => (
                      <tr key={student.id} className="bg-white">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{student.name}</p>
                          <p className="text-xs text-slate-500">{student.email}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{student.completed} / {student.total || cohortProgressData.totalLeaves}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full transition-all", student.percent >= 100 ? "bg-emerald-600" : "bg-amber-500")} style={{ width: `${student.percent}%` }} /></div>
                            <span className="w-9 text-xs font-bold text-slate-700">{student.percent}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">{student.lastActivity ? new Date(student.lastActivity).toLocaleString() : "No activity yet"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Create unit dialog */}
      <Dialog open={unitDialogOpen} onOpenChange={setUnitDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-[min(42rem,calc(100%-1.5rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New {UNIT_TYPE_LABEL[createForm.unit_type].toLowerCase()}</DialogTitle>
            <DialogDescription>Saved as a draft in {selectedProgram?.title ?? "the selected course"}. You can add multimedia resources after saving.</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="create-title">Title</Label>
              <Input id="create-title" className="mt-1" autoFocus value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} placeholder={`${UNIT_TYPE_LABEL[createForm.unit_type]} title`} maxLength={250} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="create-summary">Short description</Label>
              <Textarea id="create-summary" className="mt-1" rows={2} value={createForm.summary} onChange={(e) => setCreateForm({ ...createForm, summary: e.target.value })} />
            </div>
            {createForm.unit_type !== "module" && (
              <div className="sm:col-span-2">
                <Label>Parent</Label>
                <Select value={createForm.parent_id || "__root__"} onValueChange={(value) => setCreateForm({ ...createForm, parent_id: value === "__root__" ? "" : value })}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__root__">Top level (no parent)</SelectItem>
                    {createParentOptions.map((unit) => (
                      <SelectItem key={unit.id} value={unit.id}>{UNIT_TYPE_LABEL[unit.unit_type]} · {unit.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {createForm.unit_type === "topic" && (
              <>
                <div>
                  <Label>Lesson type</Label>
                  <Select value={createForm.lesson_type} onValueChange={(value) => setCreateForm({ ...createForm, lesson_type: value as LessonType })}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LESSON_TYPE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="create-minutes">Estimated minutes</Label>
                  <Input id="create-minutes" className="mt-1" type="number" min={0} max={100000} value={createForm.estimated_minutes} onChange={(e) => setCreateForm({ ...createForm, estimated_minutes: e.target.value })} placeholder="e.g. 20" />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="create-objectives">Learning objectives <span className="font-normal text-slate-400">(one per line)</span></Label>
                  <Textarea id="create-objectives" className="mt-1" rows={2} value={createForm.objectivesText} onChange={(e) => setCreateForm({ ...createForm, objectivesText: e.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="create-content">Lesson notes / reading content</Label>
                  <LessonEditor
                    id="create-content"
                    value={createForm.content_body}
                    onChange={(value) => setCreateForm({ ...createForm, content_body: value })}
                    format={createForm.content_format}
                    onFormatChange={(format) => setCreateForm({ ...createForm, content_format: format })}
                    rows={6}
                    placeholder="Write the lesson notes for students."
                  />
                </div>
              </>
            )}
            <div>
              <Label htmlFor="create-available">Available from (optional)</Label>
              <Input id="create-available" className="mt-1" type="datetime-local" value={createForm.available_from} onChange={(e) => setCreateForm({ ...createForm, available_from: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="create-due">Due date (optional)</Label>
              <Input id="create-due" className="mt-1" type="datetime-local" value={createForm.due_at} onChange={(e) => setCreateForm({ ...createForm, due_at: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUnitDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void submitCreateUnit()} disabled={saving || !canEditUnits}>
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FilePlus2 className="mr-1.5 h-4 w-4" />} Save draft
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <InteractiveBuilder
        open={activityEditor.open}
        onOpenChange={(open) => { if (!open) setActivityEditor({ open: false, material: null }); }}
        initial={activityEditor.material ? readActivityFromMetadata(activityEditor.material.metadata) : null}
        saving={activitySaving}
        onSave={saveInteractiveActivity}
      />

      {/* Preview dialog */}
      <Dialog open={preview.open} onOpenChange={(open) => setPreview((prev) => ({ ...prev, open }))}>
        <DialogContent className="max-h-[92vh] max-w-[min(56rem,calc(100%-1.5rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Preview: {selectedUnit?.title ?? "Lesson"}</DialogTitle>
            <DialogDescription>This preview shows exactly how students will see the lesson. Draft resources open through your staff access.</DialogDescription>
          </DialogHeader>
          {selectedUnit && (
            <MultimediaViewer
              title={selectedUnit.title}
              lessonType={resolveLessonType(selectedUnit, previewMaterials)}
              contentBody={selectedUnit.content_body ?? ""}
              contentFormat={selectedUnit.content_format === "html" ? "html" : "markdown"}
              studentMode={false}
              materials={previewMaterials}
              activeMaterialId={preview.materialId}
              onActiveMaterialChange={(id) => setPreview((prev) => ({ ...prev, materialId: id }))}
              memory={null}
              onViewerStateChange={() => undefined}
              onSavePosition={() => undefined}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* AI research drafts dialog */}
      <Dialog open={researchOpen} onOpenChange={setResearchOpen}>
        <DialogContent className="max-h-[92vh] max-w-[min(64rem,calc(100%-1.5rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-amber-600" /> AI research drafts</DialogTitle>
            <DialogDescription>Save AOH AI answers as research drafts, edit them, then create a cohort draft lesson or a self-paced weekly lesson. Nothing is published until you publish it.</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
            <aside className="min-w-0 rounded-xl border border-slate-200 p-2">
              <div className="flex items-center justify-between gap-2 px-1 pb-1">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Saved research</p>
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => void loadResearchDrafts(true)} disabled={researchLoading} aria-label="Refresh AI research drafts"><RefreshCw className={cn("h-3.5 w-3.5", researchLoading && "animate-spin")} /></Button>
              </div>
              {researchNotice === "success" && !researchLoading && <p role="status" className="px-1 pb-1 text-[11px] font-medium text-emerald-700">Research drafts refreshed.</p>}
              {researchNotice === "error" && !researchLoading && <p role="alert" className="px-1 pb-1 text-[11px] font-medium text-rose-700">Could not refresh research drafts. Saved drafts stay visible.</p>}
              {researchLoading && researchDrafts.length === 0 ? <p className="p-2 text-xs text-slate-500">Loading…</p> : researchDrafts.length === 0 ? <p className="p-2 text-xs text-slate-500">No AI research yet. In AOH AI, press “Save to Lesson Builder” on a completed answer.</p> : (
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {researchDrafts.map((d) => (
                    <button key={d.id} type="button" onClick={() => setResearchSelectedId(d.id)} className={cn("w-full rounded-lg px-2.5 py-2 text-left text-xs", researchSelectedId === d.id ? "bg-emerald-800 text-white" : "text-slate-700 hover:bg-slate-100")}>
                      <span className="block truncate font-semibold">{d.title}</span>
                      <span className={cn("block truncate text-[10px]", researchSelectedId === d.id ? "text-white/75" : "text-slate-400")}>{d.updatedAt ? new Date(d.updatedAt).toLocaleString() : "Saved research"}</span>
                    </button>
                  ))}
                </div>
              )}
            </aside>
            <div className="min-w-0 space-y-3">
              {!researchSelectedId ? <EmptyState icon={Sparkles} title="No research draft selected" hint="Save an answer from AOH AI, then select it here." /> : (
                <>
                  <div>
                    <Label htmlFor="research-title">Lesson title</Label>
                    <Input id="research-title" className="mt-1" value={researchTitle} onChange={(e) => setResearchTitle(e.target.value)} maxLength={250} />
                  </div>
                  <div>
                    <Label htmlFor="research-content">Research content (editable)</Label>
                    <Textarea id="research-content" className="mt-1 font-mono text-xs" rows={9} value={researchContent} onChange={(e) => setResearchContent(e.target.value)} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label>Publish target</Label>
                      <Select value={researchTarget} onValueChange={(v) => setResearchTarget(v as "cohort" | "self_paced")}>
                        <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cohort">Cohort lesson (Lesson Builder)</SelectItem>
                          <SelectItem value="self_paced">Student self-paced weekly lesson</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {researchTarget === "cohort" ? (
                      <div className="min-w-0">
                        <Label>Cohort</Label>
                        <div className="mt-1 break-words rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">{selectedProgram?.title ?? "No programme"}{selectedCohort ? ` — ${selectedCohort.name}` : " — no cohort selected"}</div>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <Label htmlFor="research-sp-program">Self-paced programme</Label>
                        <select id="research-sp-program" className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm" value={spProgramId} onChange={(e) => setSpProgramId(e.target.value)}>
                          <option value="">Select programme…</option>
                          {state.programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                  {researchTarget === "self_paced" && (
                    <div className="min-w-0">
                      <Label htmlFor="research-sp-week">Weekly module</Label>
                      <select id="research-sp-week" className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm" value={spWeekId} onChange={(e) => setSpWeekId(e.target.value)} disabled={spWeeksLoading || !spProgramId}>
                        <option value="">{spWeeksLoading ? "Loading weeks…" : spWeeks.length === 0 ? "No weeks yet — create one in Self-Paced Learning" : "Select week…"}</option>
                        {spWeeks.map((w) => <option key={w.id} value={w.id}>Week {w.weekNumber}: {w.title}{w.published ? "" : " (draft week)"}</option>)}
                      </select>
                      <p className="mt-1 text-[11px] text-slate-500">The lesson is saved as an unpublished draft in the Self-Paced instructor editor.</p>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" disabled={researchBusy} onClick={() => void saveResearchDraft()}><CheckCircle2 className="mr-1.5 h-4 w-4" /> Save research edits</Button>
                    {researchTarget === "cohort" ? (
                      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={researchBusy || !selectedCohort || !canEditUnits} onClick={() => void createCohortDraftFromResearch()}>
                        {researchBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FilePlus2 className="mr-1.5 h-4 w-4" />} Create cohort draft lesson
                      </Button>
                    ) : (
                      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={researchBusy || !spWeekId} onClick={() => void createSelfPacedDraftFromResearch()}>
                        {researchBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />} Create self-paced draft lesson
                      </Button>
                    )}
                    <Button variant="outline" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={researchBusy} onClick={() => void removeResearchDraft(researchSelectedId)}><Trash2 className="mr-1.5 h-4 w-4" /> Delete</Button>
                  </div>
                  <p className="text-[11px] leading-4 text-slate-500">Cohort drafts open in Lesson Builder for editing and publishing. Self-paced drafts open in Self-Paced Learning → Instructor → Manage Self-Paced Content.</p>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* New programme dialog */}
      <Dialog open={programDialogOpen} onOpenChange={setProgramDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-[min(42rem,calc(100%-1.5rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New programme / course</DialogTitle>
            <DialogDescription>Creates a programme in the shared programmes catalogue. The programme code is assigned automatically (AOH-CRS-…).</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitProgram(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="program-title">Programme title</Label>
              <Input id="program-title" className="mt-1" required value={programForm.title} onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="program-category">Programme category</Label>
              <select id="program-category" className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" value={programForm.category} onChange={(e) => setProgramForm({ ...programForm, category: e.target.value })}>
                <option value="Intensive Short Courses">Intensive Short Courses (3–7 days)</option>
                <option value="Short Certificate Programmes">Short Certificate Programmes (2 weeks–3 months)</option>
                <option value="Extended Professional Programmes">Extended Professional Programmes (6–12 months)</option>
              </select>
            </div>
            <div>
              <Label>Skill area</Label>
              <Select value={programForm.skillCategory} onValueChange={(value) => setProgramForm({ ...programForm, skillCategory: value })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Professional Skills">Professional Skills</SelectItem>
                  <SelectItem value="Technical Skills">Technical Skills</SelectItem>
                  <SelectItem value="Vocational Skills">Vocational Skills</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="program-weeks">Duration (weeks)</Label>
              <Input id="program-weeks" className="mt-1" type="number" min={1} value={programForm.durationWeeks} onChange={(e) => setProgramForm({ ...programForm, durationWeeks: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="program-registration-fee">Registration fee (USD)</Label>
              <Input id="program-registration-fee" className="mt-1" type="number" min={0} value={programForm.registrationFee} onChange={(e) => setProgramForm({ ...programForm, registrationFee: e.target.value })} />
              <p className="mt-1 text-[11px] text-slate-500">Approved packages: 5 for 2 weeks, 10 for 1 month, 30 for 3 months, 45 for 6 months. Sponsored tuition is handled separately.</p>
            </div>
            <div>
              <Label htmlFor="program-cert">Certification</Label>
              <Input id="program-cert" className="mt-1" value={programForm.certification} onChange={(e) => setProgramForm({ ...programForm, certification: e.target.value })} />
            </div>
            <div>
              <Label>Delivery modes</Label>
              <div className="mt-2 flex flex-wrap gap-3">
                {(["online", "blended", "onsite"] as DeliveryMode[]).map((mode) => (
                  <label key={mode} className="flex items-center gap-1.5 text-xs font-semibold capitalize text-slate-600">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-emerald-700"
                      checked={programForm.deliveryModes.includes(mode)}
                      onChange={(e) => setProgramForm({
                        ...programForm,
                        deliveryModes: e.target.checked ? [...programForm.deliveryModes, mode] : programForm.deliveryModes.filter((m) => m !== mode),
                      })}
                    />
                    {mode}
                  </label>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="program-desc">Description</Label>
              <Textarea id="program-desc" className="mt-1" rows={3} value={programForm.description} onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="program-entry">Entry requirements</Label>
              <Textarea id="program-entry" className="mt-1" rows={2} value={programForm.entryRequirements} onChange={(e) => setProgramForm({ ...programForm, entryRequirements: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="program-modules">Modules <span className="font-normal text-slate-400">(one per line: Module title | weeks | summary)</span></Label>
              <Textarea id="program-modules" className="mt-1" rows={3} value={programForm.modulesRaw} onChange={(e) => setProgramForm({ ...programForm, modulesRaw: e.target.value })} placeholder="Foundations | 2 | Core concepts and tools" />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setProgramDialogOpen(false)} disabled={programSaving}>Cancel</Button>
              <Button type="submit" className="bg-emerald-700 hover:bg-emerald-800" disabled={programSaving}>
                {programSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FolderPlus className="mr-1.5 h-4 w-4" />} Create programme
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* New cohort dialog */}
      <Dialog open={cohortDialogOpen} onOpenChange={setCohortDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-[min(36rem,calc(100%-1.5rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New cohort / course offering</DialogTitle>
            <DialogDescription>Lessons are attached to a cohort. Create a cohort for the programme, assign an instructor, and set the course schedule.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitCohort(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="cohort-name">Cohort name</Label>
              <Input id="cohort-name" className="mt-1" required value={cohortForm.name} onChange={(e) => setCohortForm({ ...cohortForm, name: e.target.value })} placeholder="e.g. January 2027 Intake" />
            </div>
            <div className="sm:col-span-2">
              <Label>Programme</Label>
              <Select value={cohortForm.programId || "__none__"} onValueChange={(value) => setCohortForm({ ...cohortForm, programId: value === "__none__" ? "" : value })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Choose programme" /></SelectTrigger>
                <SelectContent>
                  {state.programs.map((program) => <SelectItem key={program.id} value={program.id}>{program.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Instructor</Label>
              <Select value={cohortForm.teacherId || "__none__"} onValueChange={(value) => setCohortForm({ ...cohortForm, teacherId: value === "__none__" ? "" : value })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Assign an instructor" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Unassigned</SelectItem>
                  {state.users.filter((u) => u.role === "Teacher-Instructor" && u.status === "Active").map((teacher) => (
                    <SelectItem key={teacher.id} value={teacher.id}>{teacher.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="cohort-start">Start date</Label>
              <Input id="cohort-start" className="mt-1" type="date" required value={cohortForm.startDate} onChange={(e) => setCohortForm({ ...cohortForm, startDate: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="cohort-end">End date</Label>
              <Input id="cohort-end" className="mt-1" type="date" required value={cohortForm.endDate} onChange={(e) => setCohortForm({ ...cohortForm, endDate: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cohort-room">Room / delivery note</Label>
              <Input id="cohort-room" className="mt-1" value={cohortForm.room} onChange={(e) => setCohortForm({ ...cohortForm, room: e.target.value })} placeholder="Online or room name" />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCohortDialogOpen(false)} disabled={cohortSaving}>Cancel</Button>
              <Button type="submit" className="bg-emerald-700 hover:bg-emerald-800" disabled={cohortSaving}>
                {cohortSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Users className="mr-1.5 h-4 w-4" />} Create cohort
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

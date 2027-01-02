import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ExternalLink, Eye, GraduationCap, Link2, Pencil, PlayCircle, Plus, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { supabase } from "@/aoh/integrations/supabase/client";
import { uploadDocument, documentUrl, DOCUMENT_TYPES, isVideoFile } from "@/aoh/lib/storage";
import { academicApi, inferMimeFromName, TRAINING_MATERIAL_ACCEPT, validateTrainingMaterialFile, type TrainingMaterial } from "@/aoh/lib/academics";
import { materialKind, type ViewerState } from "@/aoh/lib/multimedia";
import { useUploadPercent } from "@/aoh/lib/uploadProgress";
import { trainingPlansApi } from "@/aoh/lib/trainingPlans";
import type { LearningMemory } from "@/aoh/lib/learningMemory";
import { useRealtimeRefresh } from "@/aoh/lib/useRealtimeRefresh";
import {
  approveParticipation,
  computeWeekCompletion,
  createActivity,
  createLesson,
  createResource,
  createWeek,
  deleteActivity,
  deleteWeek,
  deleteLesson,
  deleteResource,
  listActivities,
  listAllProgress,
  listLessons,
  listParticipations,
  listResources,
  saveSelfPacedReaderState,
  updateActivity,
  updateLesson,
  updateResource,
  updateWeek,
  listProgress,
  listSubmissions,
  listWeeks,
  selectParticipation,
  submitActivity,
  gradeSubmission,
  upsertProgress,
  type SelfPacedActivity,
  type SelfPacedLesson,
  type SelfPacedResource,
  type SelfPacedSubmission,
  type SelfPacedParticipation,
  type SelfPacedWeek,
} from "@/aoh/lib/selfPaced";
import { Button } from "@/aoh/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { panelClass, SectionHeader, EmptyState } from "./Navigation";
import { toast } from "sonner";
import VideoPlayerDialog from "./VideoPlayerDialog";
import LessonContent from "./lms/LessonContent";
import MultimediaViewer from "./lms/MultimediaViewer";

const isInstructor = (role: string | null | undefined) =>
  role === "Teacher-Instructor" || role === "Instructor" || role === "School Admin" || role === "Super Admin" || role === "Director of Education"
  || role === "Founder" || role === "CEO" || role === "Program Director" || role === "Coordinator";

function selfPacedError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("self_paced_requirements_not_met")) return "Complete the required graded activities before marking this week complete.";
  if (message.includes("self_paced_participation_required")) return "Activate self-paced learning for this course first.";
  if (message.includes("program_enrollment_required")) return "You can only activate self-paced learning for a course you are enrolled in.";
  if (message.includes("self_paced_not_enabled")) return "Self-paced learning is not enabled for this course.";
  return message || fallback;
}

export default function SelfPacedLearning() {
  const uploadPercent = useUploadPercent();
  const { currentUser, state, updateProgram, issueCertificate } = useApp();
  const [participations, setParticipations] = useState<SelfPacedParticipation[]>([]);
  const [approvedPlanPrograms, setApprovedPlanPrograms] = useState<string[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [adminProgramId, setAdminProgramId] = useState("");
  const [weeks, setWeeks] = useState<SelfPacedWeek[]>([]);
  const [activeWeek, setActiveWeek] = useState<SelfPacedWeek | null>(null);
  const [lessons, setLessons] = useState<SelfPacedLesson[]>([]);
  const [activities, setActivities] = useState<SelfPacedActivity[]>([]);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"student" | "instructor" | "admin">("student");

  // new week form
  const [newWeekTitle, setNewWeekTitle] = useState("");
  const [newWeekNumber, setNewWeekNumber] = useState(1);
  const [newWeekObjectives, setNewWeekObjectives] = useState("");
  // new lesson
  const [newLessonTitle, setNewLessonTitle] = useState("");
  const [newLessonContent, setNewLessonContent] = useState("");
  const [editingLessonId, setEditingLessonId] = useState("");
  // new activity
  const [newActivityTitle, setNewActivityTitle] = useState("");
  const [newActivityType, setNewActivityType] = useState<SelfPacedActivity["type"]>("exercise");
  const [newActivityDesc, setNewActivityDesc] = useState("");
  // submission (per-activity text + attached file)
  const [submissionText, setSubmissionText] = useState<Record<string, string>>({});
  const [submissionFiles, setSubmissionFiles] = useState<Record<string, File | null>>({});
  const [uploadingFile, setUploadingFile] = useState<Record<string, boolean>>({});
  // resources (media/documents/links)
  const [resources, setResources] = useState<SelfPacedResource[]>([]);
  const [newResourceTitle, setNewResourceTitle] = useState("");
  const [newResourceUrl, setNewResourceUrl] = useState("");
  const [newResourceType, setNewResourceType] = useState<SelfPacedResource["resourceType"]>("link");
  // unified reader dialog for self-paced resources and lesson materials
  interface ViewerResource { id: string; title: string; url: string; resourceType: string; weekId: string; }
  const [viewerResource, setViewerResource] = useState<ViewerResource | null>(null);
  const [readerStates, setReaderStates] = useState<Record<string, Record<string, unknown>>>({});
  const readerStatesRef = useRef<Record<string, Record<string, unknown>>>(readerStates);
  readerStatesRef.current = readerStates;
  const saveChainsRef = useRef<Record<string, Promise<void>>>({});
  const [newResourceFile, setNewResourceFile] = useState<File | null>(null);
  const [resourceUploading, setResourceUploading] = useState(false);

  const instructor = isInstructor(currentUser?.role);

  function isWeekUnlocked(w: SelfPacedWeek, index: number, list: SelfPacedWeek[] = weeks): boolean {
    if (index === 0) return true;
    const prev = list[index - 1];
    if (!prev) return true;
    if ((progress[prev.id] ?? "not_started") !== "completed") return false;
    if (w.availableFrom) {
      const today = new Date().toISOString().slice(0, 10);
      if (w.availableFrom > today) return false;
    }
    return true;
  }

  const completedWeeks = weeks.filter((w) => (progress[w.id] ?? "") === "completed").length;
  const overallPercent = weeks.length > 0 ? Math.round((completedWeeks / weeks.length) * 100) : 0;

  const readerResources = (state: Record<string, unknown> | undefined): Record<string, Record<string, unknown>> => {
    const resources = state && typeof state.resources === "object" && !Array.isArray(state.resources) ? state.resources as Record<string, unknown> : {};
    const clean: Record<string, Record<string, unknown>> = {};
    for (const [id, value] of Object.entries(resources)) {
      if (value && typeof value === "object" && !Array.isArray(value)) clean[id] = value as Record<string, unknown>;
    }
    return clean;
  };

  const persistReaderState = (weekId: string, updater: (previous: Record<string, unknown>) => Record<string, unknown>) => {
    if (!currentUser) return;
    const next = updater(readerStatesRef.current[weekId] ?? {});
    const nextAll = { ...readerStatesRef.current, [weekId]: next };
    readerStatesRef.current = nextAll;
    setReaderStates(nextAll);
    const userId = currentUser.id;
    const chain = saveChainsRef.current[weekId] ?? Promise.resolve();
    saveChainsRef.current[weekId] = chain.then(async () => {
      try {
        await saveSelfPacedReaderState(userId, weekId, next);
      } catch (err) {
        console.warn("Self-paced reading position was not saved.", err);
      }
    });
  };

  const mergeProgressRows = (rows: { weekId: string; status: string; readerState?: Record<string, unknown> }[]) => {
    const statusMap: Record<string, string> = {};
    const stateMap: Record<string, Record<string, unknown>> = {};
    for (const row of rows) {
      statusMap[row.weekId] = row.status;
      if (row.readerState && Object.keys(row.readerState).length) stateMap[row.weekId] = row.readerState;
    }
    if (Object.keys(statusMap).length) setProgress((prev) => ({ ...prev, ...statusMap }));
    if (Object.keys(stateMap).length) {
      const nextAll = { ...readerStatesRef.current, ...stateMap };
      readerStatesRef.current = nextAll;
      setReaderStates(nextAll);
    }
  };

  const preferredWeekForProgram = (programId: string): string | undefined => {
    let bestWeekId = "";
    let bestAt = "";
    for (const [weekId, state] of Object.entries(readerStatesRef.current)) {
      if (state.programId !== programId) continue;
      const lastWeek = typeof state.lastWeekId === "string" ? state.lastWeekId : weekId;
      const at = typeof state.updatedAt === "string" ? state.updatedAt : "";
      if (!bestWeekId || at > bestAt) { bestWeekId = lastWeek; bestAt = at; }
    }
    if (bestWeekId) return bestWeekId;
    try {
      const local = JSON.parse(localStorage.getItem(`aoh-self-paced-last:${currentUser?.id ?? ""}`) || "null") as { programId?: string; weekId?: string } | null;
      return local?.programId === programId ? local.weekId : undefined;
    } catch { return undefined; }
  };

  const accessKey = currentUser ? `${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}` : "";

  useRealtimeRefresh(
    "self-paced-learning",
    [
      "self_paced_participations",
      "self_paced_weeks",
      "self_paced_lessons",
      "self_paced_activities",
      "self_paced_resources",
      "self_paced_progress",
      ...(currentUser ? [{ table: "training_plans", filter: `student_id=eq.${currentUser.id}` }] : []),
    ],
    () => { void refreshLive(); },
    currentUser?.role === "Student",
  );

  async function refreshLive() {
    if (!currentUser || currentUser.role !== "Student") return;
    try {
      const [items, rows, plans] = await Promise.all([
        listParticipations(currentUser.id),
        listAllProgress(currentUser.id).catch(() => []),
        trainingPlansApi.myPlans(currentUser.id).catch(() => []),
      ]);
      setParticipations(items);
      mergeProgressRows(rows);
      const approved = new Set(plans.filter((plan) => plan.status === "approved").map((plan) => plan.program_id));
      setApprovedPlanPrograms([...approved]);
      const activeParts = items.filter((p) => p.status === "active" && approved.has(p.programId));
      if (!activeParts.length) {
        setSelectedProgramId("");
        setWeeks([]);
        setActiveWeek(null);
        setLessons([]);
        setActivities([]);
        setResources([]);
        return;
      }
      const programId = activeParts.some((p) => p.programId === selectedProgramId) ? selectedProgramId : activeParts[0].programId;
      setSelectedProgramId(programId);
      await loadWeeks(programId, activeWeek?.id);
    } catch { /* keep the current view when a live refresh fails */ }
  }

  useEffect(() => {
    if (!currentUser) { setLoading(false); return; }
    let active = true;
    const staff = isInstructor(currentUser.role);
    const loader = staff ? listParticipations() : listParticipations(currentUser.id);
    const progressLoader = staff ? Promise.resolve([]) : listAllProgress(currentUser.id).catch(() => []);
    const plansLoader = staff ? Promise.resolve([]) : trainingPlansApi.myPlans(currentUser.id).catch(() => []);
    void Promise.all([loader, progressLoader, plansLoader])
      .then(([items, rows, plans]) => {
        if (!active) return;
        setParticipations(items);
        mergeProgressRows(rows);
        if (!staff) {
          const approved = new Set(plans.filter((plan) => plan.status === "approved").map((plan) => plan.program_id));
          setApprovedPlanPrograms([...approved]);
          const activeParts = items.filter((p) => p.status === "active" && approved.has(p.programId));
          if (activeParts.length) {
            let local: { programId?: string; weekId?: string } | null = null;
            try { local = JSON.parse(localStorage.getItem(`aoh-self-paced-last:${currentUser.id}`) || "null") as { programId?: string; weekId?: string } | null; } catch { /* ignore */ }
            const latest = [...rows]
              .filter((p) => p.readerState && typeof p.readerState.updatedAt === "string")
              .sort((a, b) => String((b.readerState as { updatedAt?: string }).updatedAt).localeCompare(String((a.readerState as { updatedAt?: string }).updatedAt)))[0];
            const latestState = (latest?.readerState ?? {}) as Record<string, unknown>;
            const preferredProgram = typeof latestState.programId === "string" ? latestState.programId : local?.programId ?? "";
            const programId = activeParts.some((p) => p.programId === preferredProgram) ? preferredProgram : activeParts[0].programId;
            const preferredWeek = typeof latestState.lastWeekId === "string" ? latestState.lastWeekId : local?.weekId;
            setSelectedProgramId(programId);
            void loadWeeks(programId, preferredWeek);
          } else {
            // The student's last self-paced plan was cancelled or withdrawn.
            setSelectedProgramId("");
            setWeeks([]);
            setActiveWeek(null);
            setLessons([]);
            setActivities([]);
            setResources([]);
          }
        }
      })
      .catch(() => { /* ignore */ })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, accessKey]);

  const eligiblePrograms = useMemo(() => {
    const selfPaced = state.programs.filter((p) => p.selfPacedEnabled === true);
    if (currentUser?.role !== "Student") return selfPaced;
    const enrolledPrograms = new Set(currentUser.programIds ?? []);
    const cohortPrograms = new Set(
      state.cohorts
        .filter((cohort) => cohort.studentIds.includes(currentUser.id))
        .map((cohort) => cohort.programId),
    );
    return selfPaced.filter((p) => approvedPlanPrograms.includes(p.id) && (enrolledPrograms.has(p.id) || cohortPrograms.has(p.id)));
  }, [state.programs, state.cohorts, currentUser, approvedPlanPrograms]);

  // Admin: toggle self-paced on a program
  async function toggleProgramSelfPaced(programId: string, enabled: boolean) {
    setBusy(true);
    try {
      const err = await updateProgram(programId, { selfPacedEnabled: enabled });
      if (err) throw new Error(err);
      toast.success(`Self-paced ${enabled ? "enabled" : "disabled"} for program.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update program.");
    } finally {
      setBusy(false);
    }
  }

  // Load weeks for a program and reopen the last week the student was reading.
  async function loadWeeks(programId: string, preferredWeekId?: string) {
    setBusy(true);
    try {
      const ws = await listWeeks(programId);
      setWeeks(ws);
      if (ws.length > 0) {
        const prog = currentUser ? await listProgress(currentUser.id, ws.map((w) => w.id)) : [];
        mergeProgressRows(prog);
        const activeId = activeWeek && ws.some((w) => w.id === activeWeek.id) ? activeWeek.id : "";
        const wanted = preferredWeekId && ws.some((w) => w.id === preferredWeekId) ? preferredWeekId : activeId;
        const target = (wanted ? ws.find((w) => w.id === wanted) : undefined) ?? ws[0];
        await selectWeek(target);
      } else {
        setActiveWeek(null);
        setLessons([]);
        setActivities([]);
        setResources([]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load weeks.");
    } finally {
      setBusy(false);
    }
  }

  async function selectWeek(w: SelfPacedWeek) {
    setActiveWeek(w);
    setEditingLessonId("");
    setNewLessonTitle("");
    setNewLessonContent("");
    setBusy(true);
    try {
      const [ls, acts, res, prog] = await Promise.all([
        listLessons(w.id),
        listActivities(w.id),
        listResources(w.id),
        currentUser ? listProgress(currentUser.id, [w.id]) : Promise.resolve([]),
      ]);
      setLessons(ls);
      setActivities(acts);
      setResources(res);
      mergeProgressRows(prog);
      if (currentUser && currentUser.role === "Student") {
        try { localStorage.setItem(`aoh-self-paced-last:${currentUser.id}`, JSON.stringify({ programId: w.programId, weekId: w.id })); } catch { /* ignore */ }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load week.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectParticipation(programId: string) {
    if (!currentUser) return;
    const prog = state.programs.find((p) => p.id === programId);
    const requires = prog?.selfPacedRequiresApproval === true;
    if (currentUser.role === "Student") {
      if (!approvedPlanPrograms.includes(programId)) {
        toast.error("Your training plan for this course must be approved before you start self-paced learning.");
        return;
      }
      const enrolledPrograms = new Set(currentUser.programIds ?? []);
      const inActiveCohort = state.cohorts.some(
        (cohort) => cohort.programId === programId && cohort.studentIds.includes(currentUser.id),
      );
      if (!enrolledPrograms.has(programId) && !inActiveCohort) {
        toast.error("You can only activate self-paced learning for a course you are enrolled in.");
        return;
      }
    }
    setBusy(true);
    try {
      const p = await selectParticipation({ userId: currentUser.id, programId, requiresApproval: requires });
      setParticipations((prev) => [p, ...prev.filter((x) => x.programId !== programId)]);
      toast.success(requires ? "Selection submitted for approval." : "Self-paced learning activated.");
    } catch (e) {
      toast.error(selfPacedError(e, "Could not activate."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateWeek(programId: string) {
    if (!currentUser || !newWeekTitle.trim()) return;
    setBusy(true);
    try {
      await createWeek({
        programId,
        weekNumber: newWeekNumber,
        title: newWeekTitle.trim(),
        objectives: newWeekObjectives.trim() || undefined,
        createdBy: currentUser.id,
      });
      setNewWeekTitle("");
      setNewWeekObjectives("");
      // notify active participants
      try {
        const parts = participations.filter((p) => p.programId === programId && p.status === "active");
        if (parts.length) {
          await supabase.from("notifications").insert(parts.map((p) => ({ recipient_id: p.userId, kind: "self_paced_week", title: "New weekly module available", body: `Week ${newWeekNumber}: ${newWeekTitle.trim()}`, url: "/", read: false })));
        }
      } catch { /* best effort */ }
      await loadWeeks(programId);
      toast.success("Week created.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create week.");
    } finally {
      setBusy(false);
    }
  }

  function resetLessonForm() {
    setEditingLessonId("");
    setNewLessonTitle("");
    setNewLessonContent("");
  }

  function startEditLesson(l: SelfPacedLesson) {
    setEditingLessonId(l.id);
    setNewLessonTitle(l.title);
    setNewLessonContent(l.content ?? "");
  }

  async function handleCreateLesson(weekId: string) {
    if (!newLessonTitle.trim()) return;
    setBusy(true);
    try {
      if (editingLessonId) {
        await updateLesson(editingLessonId, {
          title: newLessonTitle.trim(),
          content: newLessonContent.trim() || null,
        });
        toast.success("Lesson updated.");
      } else {
        await createLesson({ weekId, title: newLessonTitle.trim(), content: newLessonContent.trim() || undefined, published: false });
        toast.success("Lesson added as draft. Publish it when it is ready.");
      }
      resetLessonForm();
      const ls = await listLessons(weekId);
      setLessons(ls);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save lesson.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateActivity(weekId: string) {
    if (!newActivityTitle.trim()) return;
    setBusy(true);
    try {
      await createActivity({ weekId, type: newActivityType, title: newActivityTitle.trim(), description: newActivityDesc.trim() || undefined });
      setNewActivityTitle("");
      setNewActivityDesc("");
      const acts = await listActivities(weekId);
      setActivities(acts);
      toast.success("Activity added.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add activity.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateResource(weekId: string) {
    if (!currentUser || !newResourceTitle.trim() || (!newResourceFile && !newResourceUrl.trim())) return;
    setBusy(true);
    setResourceUploading(Boolean(newResourceFile));
    let uploadedPath: string | null = null;
    try {
      let url = newResourceUrl.trim();
      let resourceType = newResourceType;
      if (newResourceFile) {
        const valid = validateTrainingMaterialFile(newResourceFile);
        if (typeof valid === "string") throw new Error(valid);
        const uploaded = await academicApi.uploadMaterial(newResourceFile, weekId, currentUser.id);
        uploadedPath = uploaded.path;
        url = uploaded.path;
        const kind = materialKind({ mime_type: uploaded.mime, material_type: "", file_name: newResourceFile.name } as TrainingMaterial);
        resourceType = kind === "video" || kind === "audio" || kind === "image" ? "media" : "document";
      }
      await createResource({ weekId, title: newResourceTitle.trim(), url, resourceType, createdBy: currentUser.id });
      setNewResourceTitle("");
      setNewResourceUrl("");
      setNewResourceFile(null);
      const res = await listResources(weekId);
      setResources(res);
      toast.success(newResourceFile ? "Resource uploaded and published." : "Resource added.");
    } catch (e) {
      if (uploadedPath) void academicApi.deleteMaterialUpload(uploadedPath).catch(() => undefined);
      toast.error(e instanceof Error ? e.message : "Could not add resource.");
    } finally {
      setResourceUploading(false);
      setBusy(false);
    }
  }

  function openResource(resource: { id: string; title: string; url: string; resourceType: string; weekId: string }) {
    setViewerResource(resource);
    const now = new Date().toISOString();
    persistReaderState(resource.weekId, (previous) => ({
      ...previous,
      programId: activeWeek?.programId ?? selectedProgramId,
      lastWeekId: resource.weekId,
      lastResourceId: resource.id,
      updatedAt: now,
    }));
  }

  function openLessonResource(lesson: SelfPacedLesson, url: string, index: number) {
    if (!activeWeek) return;
    const multiple = lesson.resourceUrls.length > 1;
    openResource({
      id: `lesson:${lesson.id}:${index}`,
      title: `${lesson.title}${multiple ? ` — Resource ${index + 1}` : ""}`,
      url,
      resourceType: "document",
      weekId: activeWeek.id,
    });
  }

  function selfPacedMaterial(): TrainingMaterial | null {
    if (!viewerResource) return null;
    const isExternal = /^https?:\/\//i.test(viewerResource.url);
    let fileName = viewerResource.url.split(/[?#]/)[0].split("/").pop() || viewerResource.title;
    try { fileName = decodeURIComponent(fileName); } catch { /* keep raw name */ }
    const mime = inferMimeFromName(fileName);
    const canonical = mime === "application/octet-stream" ? null : mime;
    let materialType = viewerResource.resourceType;
    if (viewerResource.resourceType === "link" && canonical) {
      materialType = canonical.startsWith("video/") || canonical.startsWith("audio/") || canonical.startsWith("image/") ? "media" : "document";
    }
    return {
      id: viewerResource.id,
      program_id: activeWeek?.programId ?? selectedProgramId,
      cohort_id: null,
      learning_unit_id: null,
      created_by: currentUser?.id ?? "",
      title: viewerResource.title,
      description: "",
      material_type: materialType,
      file_path: isExternal ? null : viewerResource.url,
      external_url: isExternal ? viewerResource.url : null,
      mime_type: canonical,
      status: "approved",
      created_at: "",
      file_name: fileName,
      file_size: null,
      sort_order: 0,
      captions_url: null,
      metadata: {},
    } satisfies TrainingMaterial;
  }

  function handleSelfPacedViewerState(patch: Partial<ViewerState>, materialId?: string) {
    if (!viewerResource || !currentUser) return;
    const targetId = materialId ?? viewerResource.id;
    const weekId = viewerResource.weekId;
    const now = new Date().toISOString();
    persistReaderState(weekId, (previous) => {
      const resources = readerResources(previous);
      const old = resources[targetId] ?? {};
      return {
        ...previous,
        programId: activeWeek?.programId ?? selectedProgramId,
        lastWeekId: weekId,
        lastResourceId: viewerResource.id,
        updatedAt: now,
        resources: { ...resources, [targetId]: { ...old, ...patch, updatedAt: now } },
      };
    });
  }

  async function handleDeleteWeek(w: SelfPacedWeek, programId: string) {
    if (!confirm(`Delete week "${w.title}"?`)) return;
    setBusy(true);
    try {
      await deleteWeek(w.id);
      await loadWeeks(programId);
      toast.success("Week deleted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete week.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteLesson(l: SelfPacedLesson) {
    if (!activeWeek) return;
    if (!confirm(`Delete lesson "${l.title}"?`)) return;
    setBusy(true);
    try {
      await deleteLesson(l.id);
      const ls = await listLessons(activeWeek.id);
      setLessons(ls);
      toast.success("Lesson deleted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete lesson.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteActivity(a: SelfPacedActivity) {
    if (!activeWeek) return;
    if (!confirm(`Delete activity "${a.title}"?`)) return;
    setBusy(true);
    try {
      await deleteActivity(a.id);
      const acts = await listActivities(activeWeek.id);
      setActivities(acts);
      toast.success("Activity deleted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete activity.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteResource(r: SelfPacedResource) {
    if (!activeWeek) return;
    if (!confirm(`Delete resource "${r.title}"?`)) return;
    setBusy(true);
    try {
      await deleteResource(r.id);
      const res = await listResources(activeWeek.id);
      setResources(res);
      toast.success("Resource deleted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete resource.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublishedWeek(w: SelfPacedWeek) {
    setBusy(true);
    try {
      await updateWeek(w.id, { published: !w.published });
      if (adminProgramId) await loadWeeks(adminProgramId);
      toast.success(w.published ? "Week unpublished." : "Week published (live).")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublishedLesson(l: SelfPacedLesson) {
    if (!activeWeek) return;
    setBusy(true);
    try {
      await updateLesson(l.id, { published: !l.published });
      const ls = await listLessons(activeWeek.id);
      setLessons(ls);
      toast.success(l.published ? "Lesson unpublished." : "Lesson published (live).")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublishedActivity(a: SelfPacedActivity) {
    if (!activeWeek) return;
    setBusy(true);
    try {
      await updateActivity(a.id, { published: !a.published });
      const acts = await listActivities(activeWeek.id);
      setActivities(acts);
      toast.success(a.published ? "Activity unpublished." : "Activity published (live).")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublishedResource(r: SelfPacedResource) {
    if (!activeWeek) return;
    setBusy(true);
    try {
      await updateResource(r.id, { published: !r.published });
      const res = await listResources(activeWeek.id);
      setResources(res);
      toast.success(r.published ? "Resource unpublished." : "Resource published (live).")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitActivity(activity: SelfPacedActivity) {
    const text = (submissionText[activity.id] ?? "").trim();
    const file = submissionFiles[activity.id] ?? null;
    if (!currentUser || (!text && !file)) return;
    setBusy(true);
    setUploadingFile((prev) => ({ ...prev, [activity.id]: true }));
    try {
      let fileUrl: string | null = null;
      if (file) {
        const path = await uploadDocument(currentUser.id, file, "Other");
        fileUrl = path;
      }
      await submitActivity({ activityId: activity.id, userId: currentUser.id, content: text || null, fileUrl });
      setSubmissionText((prev) => ({ ...prev, [activity.id]: "" }));
      setSubmissionFiles((prev) => ({ ...prev, [activity.id]: null }));
      toast.success("Submitted.");
    } catch (e) {
      toast.error(selfPacedError(e, "Could not submit."));
    } finally {
      setBusy(false);
      setUploadingFile((prev) => ({ ...prev, [activity.id]: false }));
    }
  }

  async function handleCompleteWeek() {
    if (!currentUser || !activeWeek) return;
    const { completed, percent } = await computeWeekCompletion(currentUser.id, activeWeek);
    setBusy(true);
    try {
      await upsertProgress(currentUser.id, activeWeek.id, completed ? "completed" : "in_progress", percent);
      setProgress((prev) => ({ ...prev, [activeWeek.id]: completed ? "completed" : "in_progress" }));
      try {
        await supabase.from("notifications").insert({ recipient_id: currentUser.id, kind: "self_paced_progress", title: completed ? "Week completed" : "Week progress updated", body: completed ? `Week ${activeWeek.weekNumber} completed. Next week unlocked.` : `Progress ${percent}%.`, url: "/", read: false });
      } catch { /* best effort */ }
      toast.success(completed ? "Week completed. Next week unlocked." : `Progress ${percent}% — complete more activities.`);
    } catch (e) {
      toast.error(selfPacedError(e, "Could not update progress."));
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveParticipation(p: SelfPacedParticipation) {
    if (!currentUser) return;
    setBusy(true);
    try {
      await approveParticipation(p.id, currentUser.id);
      try {
        await supabase.from("notifications").insert({ recipient_id: p.userId, kind: "self_paced_approved", title: "Self-paced learning approved", body: "Your self-paced learning participation has been approved.", url: "/", read: false });
      } catch { /* best effort */ }
      const items = await listParticipations();
      setParticipations(items);
      toast.success("Participation approved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not approve.");
    } finally {
      setBusy(false);
    }
  }

  const userById = useMemo(() => new Map(state.users.map((u) => [u.id, u])), [state.users]);
  const programById = useMemo(() => new Map(state.programs.map((p) => [p.id, p])), [state.programs]);
  const studentParticipations = useMemo(
    () => participations.filter((p) => userById.get(p.userId)?.role === "Student"),
    [participations, userById],
  );
  const learnerName = (userId: string) => userById.get(userId)?.name || "Student";
  const learnerEmail = (userId: string) => userById.get(userId)?.email || "";
  const programTitle = (programId: string) => programById.get(programId)?.title || "Course";
  const statusLabel = (status: string) => status.replace(/_/g, " ");
  const myParticipations = participations.filter((p) => p.userId === currentUser?.id);
  const pendingApprovals = studentParticipations.filter((p) => p.status === "pending_approval");
  const activeStudentGroups = useMemo(() => {
    const map = new Map<string, { key: string; userId: string; name: string; email: string; programs: string[] }>();
    for (const p of studentParticipations) {
      if (p.status !== "active") continue;
      const user = userById.get(p.userId);
      const email = (user?.email ?? "").trim();
      // One row per student email, with every active self-paced course listed.
      const key = email.toLowerCase() || p.userId;
      const name = user?.name || "Student";
      const program = programById.get(p.programId)?.title || "Course";
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { key, userId: p.userId, name, email, programs: [program] });
      } else if (!existing.programs.includes(program)) {
        existing.programs.push(program);
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
  }, [studentParticipations, userById, programById]);
  const viewerMaterial = selfPacedMaterial();
  const viewerState = viewerResource ? (readerResources(readerStates[viewerResource.weekId])[viewerResource.id] ?? {}) : {};
  const viewerMemory: LearningMemory | null = viewerResource && viewerMaterial && currentUser ? {
    user_id: currentUser.id,
    unit_id: viewerResource.weekId,
    program_id: activeWeek?.programId ?? selectedProgramId,
    lesson_title: viewerResource.title,
    bookmarked: false,
    last_opened_at: null,
    resource_id: viewerResource.id,
    position_seconds: typeof viewerState.positionSeconds === "number" ? viewerState.positionSeconds : 0,
    scroll_top: 0,
    updated_at: typeof viewerState.updatedAt === "string" ? viewerState.updatedAt : "",
    viewer_state: { ...viewerState, byMaterial: { [viewerResource.id]: viewerState } },
  } : null;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SectionHeader title="Self-Paced Learning" subtitle="Optional, modular self-paced learning pathway. Existing learning arrangements remain unchanged." />

      {instructor && (
        <div className="flex gap-2">
          <Button variant={tab === "student" ? "default" : "outline"} size="sm" onClick={() => setTab("student")}>Student</Button>
          <Button variant={tab === "instructor" ? "default" : "outline"} size="sm" onClick={() => setTab("instructor")}>Instructor</Button>
          <Button variant={tab === "admin" ? "default" : "outline"} size="sm" onClick={() => setTab("admin")}>Admin</Button>
        </div>
      )}

      {/* STUDENT VIEW */}
      {tab === "student" && (
        <>
          {/* Pathway selection */}
          <section className={panelClass + " p-4 sm:p-6"}>
            <h3 className="font-semibold text-slate-900">Activate Self-Paced Learning</h3>
            <p className="mt-1 text-sm text-slate-500">Optional. Your existing learning arrangement is preserved unless you choose this pathway.</p>
            {eligiblePrograms.length === 0 ? (
              <div className="mt-3"><EmptyState icon={BookOpen} title="No eligible courses" hint="Self-paced learning is not enabled for your courses yet." /></div>
            ) : (
              <div className="mt-3 grid gap-2">
                {eligiblePrograms.map((p) => {
                  const already = myParticipations.find((x) => x.programId === p.id);
                  return (
                    <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{p.title}</p>
                        <p className="text-xs text-slate-500">{already ? `Status: ${already.status}` : "Not activated"}</p>
                      </div>
                      {!already && (
                        <Button size="sm" disabled={busy} onClick={() => void handleSelectParticipation(p.id)}>
                          <Plus className="mr-1 h-4 w-4" /> Activate
                        </Button>
                      )}
                      {already && already.status === "active" && (
                        <span className="flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Active</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* My self-paced courses */}
          {myParticipations.filter((p) => p.status === "active").length > 0 && (
            <section className={panelClass + " p-4 sm:p-6"}>
              <h3 className="font-semibold text-slate-900">My Self-Paced Courses</h3>
              <div className="mt-3 space-y-2">
                {myParticipations.filter((p) => p.status === "active").map((p) => {
                  const prog = state.programs.find((pr) => pr.id === p.programId);
                  const currentWeek = weeks.length > 0 && selectedProgramId === p.programId ? weeks.find((w) => (progress[w.id] ?? "") !== "completed") ?? weeks[weeks.length - 1] : null;
                  return (
                    <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{prog?.title ?? p.programId}</p>
                        <p className="text-xs text-slate-500">
                          {selectedProgramId === p.programId ? `Progress: ${overallPercent}% · ${completedWeeks}/${weeks.length} weeks` : "Click to open"}
                          {currentWeek && selectedProgramId === p.programId ? ` · Current: Week ${currentWeek.weekNumber}` : ""}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => { setSelectedProgramId(p.programId); void loadWeeks(p.programId, preferredWeekForProgram(p.programId)); }}>
                        Open
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Weekly modules */}
          {selectedProgramId && weeks.length > 0 && (
            <section className={panelClass + " p-4 sm:p-6"}>
              <h3 className="font-semibold text-slate-900">Weekly Modules</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {weeks.filter((w) => instructor || w.published).map((w, i, arr) => {
                  const unlocked = isWeekUnlocked(w, i, arr);
                  const done = (progress[w.id] ?? "") === "completed";
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => unlocked && void selectWeek(w)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${!unlocked ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed" : activeWeek?.id === w.id ? "border-emerald-700 bg-emerald-700 text-white" : done ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-700"}`}
                    >
                      {done ? "✓ " : !unlocked ? "🔒 " : ""}Week {w.weekNumber}: {w.title}
                    </button>
                  );
                })}
              </div>

              {activeWeek && (
                <div className="mt-4 space-y-4">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{activeWeek.title}</p>
                    {activeWeek.objectives && <p className="mt-1 text-xs text-slate-500 whitespace-pre-wrap">{activeWeek.objectives}</p>}
                    <p className="mt-1 text-xs text-slate-400">Progress: {progress[activeWeek.id] ?? "not_started"}</p>
                  </div>

                  {/* Lessons */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700">Lessons</h4>
                    {lessons.filter((l) => instructor || l.published).length === 0 ? <p className="text-xs text-slate-500 mt-1">No lessons yet.</p> : (
                      <div className="mt-2 space-y-2">
                        {lessons.filter((l) => instructor || l.published).map((l) => (
                          <div key={l.id} className="rounded-xl border border-slate-200 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-medium text-slate-800">{l.title}</p>
                              {instructor && (
                                <span className={`text-[10px] font-semibold ${l.published ? "text-emerald-700" : "text-amber-600"}`}>{l.published ? "LIVE" : "DRAFT"}</span>
                              )}
                            </div>
                            {l.content && <LessonContent content={l.content} compact className="mt-2" />}
                            {l.resourceUrls.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {l.resourceUrls.map((u, i) => (
                                  <button key={i} type="button" onClick={() => openLessonResource(l, u, i)} className="text-xs font-semibold text-emerald-700 underline hover:text-emerald-900">Resource {i + 1}</button>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Media / documents / links */}
                    {resources.filter((r) => instructor || r.published).length > 0 && (
                      <div className="mt-3">
                        <h4 className="text-sm font-semibold text-slate-700">Media & Documents</h4>
                        <div className="mt-2 space-y-2">
                          {resources.filter((r) => instructor || r.published).map((r) => (
                            <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-800 truncate">{r.title}</p>
                                <p className="text-[10px] uppercase text-slate-500">{r.resourceType}{instructor ? (r.published ? " · LIVE" : " · DRAFT") : ""}</p>
                              </div>
                              <Button size="sm" variant="outline" onClick={() => openResource({ id: r.id, title: r.title, url: r.url, resourceType: r.resourceType, weekId: r.weekId })}>
                                <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Activities */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700">Activities</h4>
                    {activities.filter((a) => instructor || a.published).length === 0 ? <p className="text-xs text-slate-500 mt-1">No activities yet.</p> : (
                      <div className="mt-2 space-y-3">
                        {activities.filter((a) => instructor || a.published).map((a) => (
                          <div key={a.id} className="rounded-xl border border-slate-200 p-3">
                            <div className="flex items-center justify-between">
                              <p className="text-sm font-medium text-slate-800">{a.title}</p>
                              <div className="flex items-center gap-2">
                                {instructor && <span className={`text-[10px] font-semibold ${a.published ? "text-emerald-700" : "text-amber-600"}`}>{a.published ? "LIVE" : "DRAFT"}</span>}
                                <span className="text-[10px] uppercase text-slate-500">{a.type}</span>
                              </div>
                            </div>
                            {a.description && <p className="mt-1 text-xs text-slate-600">{a.description}</p>}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Input
                                placeholder="Your answer / submission"
                                value={submissionText[a.id] ?? ""}
                                onChange={(e) => setSubmissionText((prev) => ({ ...prev, [a.id]: e.target.value }))}
                                className="text-xs flex-1 min-w-[120px]"
                              />
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
                                <Upload className="h-3.5 w-3.5" />
                                {submissionFiles[a.id] ? submissionFiles[a.id]!.name.slice(0, 18) : "Attach file"}
                                <input
                                  type="file"
                                  accept={DOCUMENT_TYPES.join(",")}
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] ?? null;
                                    setSubmissionFiles((prev) => ({ ...prev, [a.id]: f }));
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                              {submissionFiles[a.id] && (
                                <button type="button" className="text-xs text-rose-600" onClick={() => setSubmissionFiles((prev) => ({ ...prev, [a.id]: null }))}>✕</button>
                              )}
                              <Button size="sm" disabled={busy || uploadingFile[a.id]} onClick={() => void handleSubmitActivity(a)}>
                                <Upload className="mr-1 h-3.5 w-3.5" /> {uploadingFile[a.id] ? `Uploading ${uploadPercent ?? 0}%` : "Submit"}
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <Button onClick={() => void handleCompleteWeek()} disabled={busy} className="bg-emerald-700">
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Mark week complete
                  </Button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* INSTRUCTOR VIEW */}
      {tab === "instructor" && instructor && (
        <>
          <section className={panelClass + " p-4 sm:p-6"}>
            <h3 className="font-semibold text-slate-900">Participating Students</h3>
            <p className="mt-1 text-sm text-slate-500">One row per active student email, with all active self-paced courses listed. Pending approvals stay separate.</p>
            {activeStudentGroups.length === 0 && pendingApprovals.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No participants yet.</p>
            ) : (
              <div className="mt-3 grid gap-2">
                {activeStudentGroups.map((g) => (
                  <div key={`active:${g.key}`} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{g.name}</p>
                      <p className="break-words text-xs text-slate-500">{g.programs.join(", ")} · active</p>
                      {g.email && <p className="break-all text-[11px] text-slate-400">{g.email}</p>}
                    </div>
                  </div>
                ))}
                {pendingApprovals.map((p) => (
                  <div key={p.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{learnerName(p.userId)}</p>
                      <p className="break-words text-xs text-slate-500">{programTitle(p.programId)} · {statusLabel(p.status)}</p>
                      {learnerEmail(p.userId) && <p className="break-all text-[11px] text-slate-400">{learnerEmail(p.userId)}</p>}
                    </div>
                    <Button size="sm" className="shrink-0" disabled={busy} onClick={() => void handleApproveParticipation(p)}>
                      <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Approve
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={panelClass + " p-4 sm:p-6"}>
            <h3 className="font-semibold text-slate-900">Manage Self-Paced Content</h3>
            <p className="mt-1 text-sm text-slate-500">Select a program to manage its weekly modules.</p>
            <select
              className="mt-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm"
              value={adminProgramId}
              onChange={(e) => { setAdminProgramId(e.target.value); if (e.target.value) void loadWeeks(e.target.value); }}
            >
              <option value="">Select program…</option>
              {state.programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </section>

          {adminProgramId && (
            <>
              {/* Create week */}
              <section className={panelClass + " p-4 sm:p-6"}>
                <h3 className="font-semibold text-slate-900">Create Weekly Module</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Week number</Label>
                    <Input type="number" className="mt-1" value={newWeekNumber} onChange={(e) => setNewWeekNumber(Number(e.target.value))} />
                  </div>
                  <div>
                    <Label>Title</Label>
                    <Input className="mt-1" value={newWeekTitle} onChange={(e) => setNewWeekTitle(e.target.value)} placeholder="Week 1: Introduction" />
                  </div>
                </div>
                <div className="mt-3">
                  <Label>Objectives</Label>
                  <Textarea className="mt-1" value={newWeekObjectives} onChange={(e) => setNewWeekObjectives(e.target.value)} />
                </div>
                <Button className="mt-3 bg-emerald-700" disabled={busy || !newWeekTitle.trim()} onClick={() => void handleCreateWeek(adminProgramId)}>
                  <Plus className="mr-1 h-4 w-4" /> Create week
                </Button>
              </section>

              {/* Weeks list */}
              {weeks.length > 0 && (
                <section className={panelClass + " p-4 sm:p-6"}>
                  <h3 className="font-semibold text-slate-900">Weeks</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {weeks.map((w) => (
                      <div key={w.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void selectWeek(w)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium ${activeWeek?.id === w.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-700"}`}
                        >
                          Week {w.weekNumber}{w.published ? "" : " (draft)"}
                        </button>
                        <Button size="sm" variant="ghost" className="h-6 px-1 text-[10px]" onClick={() => void togglePublishedWeek(w)} disabled={busy}>
                          {w.published ? "Unpublish" : "Publish"}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-6 px-1 text-rose-600" onClick={() => void handleDeleteWeek(w, adminProgramId)} disabled={busy}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  {activeWeek && (
                    <div className="mt-4 space-y-4">
                      {/* Add or edit lesson */}
                      <div className="rounded-xl border border-slate-200 p-3">
                        <h4 className="text-sm font-semibold text-slate-700">{editingLessonId ? "Edit Lesson" : "Add Lesson"}</h4>
                        <Input className="mt-2" placeholder="Lesson title" value={newLessonTitle} onChange={(e) => setNewLessonTitle(e.target.value)} />
                        <Textarea className="mt-2" placeholder="Content" value={newLessonContent} onChange={(e) => setNewLessonContent(e.target.value)} />
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button size="sm" className="bg-emerald-700" disabled={busy || !newLessonTitle.trim()} onClick={() => void handleCreateLesson(activeWeek.id)}>
                            {editingLessonId ? <><Pencil className="mr-1 h-3.5 w-3.5" /> Update lesson</> : <><Plus className="mr-1 h-3.5 w-3.5" /> Add lesson (draft)</>}
                          </Button>
                          {editingLessonId && (
                            <Button size="sm" variant="outline" disabled={busy} onClick={resetLessonForm}>Cancel edit</Button>
                          )}
                        </div>
                      </div>

                      {/* Lessons list (instructor) */}
                      {lessons.length > 0 && (
                        <div className="rounded-xl border border-slate-200 p-3">
                          <h4 className="text-sm font-semibold text-slate-700">Lessons</h4>
                          <div className="mt-2 space-y-2">
                            {lessons.map((l) => (
                              <div key={l.id} className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-slate-50 p-2 text-xs">
                                <span className="min-w-0 flex-1 truncate">{l.title} <span className={l.published ? "font-semibold text-emerald-700" : "font-semibold text-amber-600"}>· {l.published ? "LIVE" : "DRAFT"}</span></span>
                                <div className="flex shrink-0 gap-1">
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-[10px]" onClick={() => startEditLesson(l)} disabled={busy} aria-label={`Edit ${l.title}`}>
                                    <Pencil className="h-3 w-3" />
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-[10px]" onClick={() => void togglePublishedLesson(l)} disabled={busy}>
                                    {l.published ? "Unpublish" : "Publish"}
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-rose-600" onClick={() => void handleDeleteLesson(l)} disabled={busy}>
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* Add activity */}
                      <div className="rounded-xl border border-slate-200 p-3">
                        <h4 className="text-sm font-semibold text-slate-700">Add Activity</h4>
                        <Input className="mt-2" placeholder="Activity title" value={newActivityTitle} onChange={(e) => setNewActivityTitle(e.target.value)} />
                        <select className="mt-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm" value={newActivityType} onChange={(e) => setNewActivityType(e.target.value as SelfPacedActivity["type"])}>
                          <option value="exercise">Exercise</option>
                          <option value="self_eval">Self-evaluation</option>
                          <option value="assignment">Assignment</option>
                          <option value="assessment">Assessment</option>
                        </select>
                        <Textarea className="mt-2" placeholder="Description" value={newActivityDesc} onChange={(e) => setNewActivityDesc(e.target.value)} />
                        <Button size="sm" className="mt-2 bg-emerald-700" disabled={busy || !newActivityTitle.trim()} onClick={() => void handleCreateActivity(activeWeek.id)}>
                          <Plus className="mr-1 h-3.5 w-3.5" /> Add activity
                        </Button>
                      </div>

                      {/* Activities list (instructor) */}
                      {activities.length > 0 && (
                        <div className="rounded-xl border border-slate-200 p-3">
                          <h4 className="text-sm font-semibold text-slate-700">Activities</h4>
                          <div className="mt-2 space-y-2">
                            {activities.map((a) => (
                              <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2 text-xs">
                                <span className="truncate">{a.title}</span>
                                <div className="flex gap-1">
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-[10px]" onClick={() => void togglePublishedActivity(a)} disabled={busy}>
                                    {a.published ? "Unpublish" : "Publish"}
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-rose-600" onClick={() => void handleDeleteActivity(a)} disabled={busy}>
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Media & documents upload / link */}
                      <div className="rounded-xl border border-slate-200 p-3">
                        <h4 className="text-sm font-semibold text-slate-700">Media & Documents (upload / link)</h4>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <Input placeholder="Title" value={newResourceTitle} onChange={(e) => setNewResourceTitle(e.target.value)} className="text-xs" />
                          <select className="rounded-md border border-slate-200 px-2 py-1.5 text-xs" value={newResourceType} onChange={(e) => setNewResourceType(e.target.value as SelfPacedResource["resourceType"])}>
                            <option value="link">Link</option>
                            <option value="media">Media</option>
                            <option value="document">Document</option>
                          </select>
                        </div>
                        <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:border-emerald-500 hover:bg-emerald-50">
                          <span className="inline-flex min-w-0 items-center gap-1.5"><Upload className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{newResourceFile ? newResourceFile.name : "Upload PDF, EPUB, DOCX, PPTX, video, audio or image"}</span></span>
                          <input
                            type="file"
                            accept={TRAINING_MATERIAL_ACCEPT}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0] ?? null;
                              setNewResourceFile(file);
                              if (file && !newResourceTitle.trim()) setNewResourceTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || file.name);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {newResourceFile && (
                          <button type="button" onClick={() => setNewResourceFile(null)} className="mt-1 text-[11px] font-semibold text-rose-600 hover:underline">Remove selected file</button>
                        )}
                        <Input className="mt-2 text-xs" placeholder="…or paste a link (https://...)" value={newResourceUrl} onChange={(e) => { setNewResourceUrl(e.target.value); if (e.target.value) setNewResourceFile(null); }} disabled={Boolean(newResourceFile)} />
                        <Button size="sm" className="mt-2 bg-emerald-700" disabled={busy || resourceUploading || !newResourceTitle.trim() || (!newResourceFile && !newResourceUrl.trim())} onClick={() => void handleCreateResource(activeWeek.id)}>
                          {resourceUploading ? <Upload className="mr-1 h-3.5 w-3.5 animate-bounce" /> : <Link2 className="mr-1 h-3.5 w-3.5" />} {resourceUploading ? `Uploading ${uploadPercent ?? 0}%` : newResourceFile ? "Upload & publish" : "Add resource"}
                        </Button>
                        <p className="mt-1.5 text-[11px] leading-4 text-slate-500">Uploaded files stay private and open in the unified reader for students. Extensions and MIME types are validated before upload.</p>

                        {resources.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {resources.map((r) => (
                              <div key={r.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2 text-xs">
                                <div className="min-w-0">
                                  <p className="truncate font-medium">{r.title}</p>
                                  <p className="text-[10px] text-slate-500">{r.resourceType}{r.published ? " · LIVE" : " · DRAFT"}</p>
                                </div>
                                <div className="flex gap-1">
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-[10px]" aria-label={`Preview ${r.title}`} title="Preview as a student" onClick={() => openResource({ id: r.id, title: r.title, url: r.url, resourceType: r.resourceType, weekId: r.weekId })} disabled={busy}>
                                    <Eye className="h-3 w-3" />
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-[10px]" onClick={() => void togglePublishedResource(r)} disabled={busy}>
                                    {r.published ? "Unpublish" : "Publish"}
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-6 px-1 text-rose-600" onClick={() => void handleDeleteResource(r)} disabled={busy}>
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Grade submissions */}
                      <div className="rounded-xl border border-slate-200 p-3">
                        <h4 className="text-sm font-semibold text-slate-700">Submissions & Grading</h4>
                        {activities.length === 0 ? <p className="text-xs text-slate-500 mt-1">No activities.</p> : (
                          <div className="mt-2 space-y-3">
                            {activities.map((a) => (
                              <ActivityGrading key={a.id} activity={a} graderId={currentUser?.id ?? ""} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}

      {/* ADMIN VIEW */}
      {tab === "admin" && instructor && (
        <section className={panelClass + " p-4 sm:p-6"}>
          <h3 className="font-semibold text-slate-900">Admin: Enable Self-Paced per Course</h3>
          <p className="mt-1 text-sm text-slate-500">Toggle self-paced learning availability on programs.</p>
          <div className="mt-3 grid gap-2">
            {state.programs.map((p) => (
              <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-slate-800">{p.title}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={p.selfPacedRequiresApproval === true}
                      disabled={busy || !p.selfPacedEnabled}
                      onChange={(e) => void updateProgram(p.id, { selfPacedRequiresApproval: e.target.checked })}
                    />
                    Requires approval
                  </label>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void toggleProgramSelfPaced(p.id, !(p as { selfPacedEnabled?: boolean }).selfPacedEnabled)}
                  >
                    {p.selfPacedEnabled ? "Disable" : "Enable"}
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <h3 className="mt-6 font-semibold text-slate-900">Pending Participations</h3>
          {pendingApprovals.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No pending approvals.</p>
          ) : (
            <div className="mt-2 grid gap-2">
              {pendingApprovals.map((p) => (
                <div key={p.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-800">{learnerName(p.userId)}</p>
                    <p className="break-words text-xs text-slate-500">{programTitle(p.programId)}</p>
                  </div>
                  <Button size="sm" className="shrink-0" disabled={busy} onClick={() => void handleApproveParticipation(p)}>
                    <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Approve
                  </Button>
                </div>
              ))}
            </div>
          )}

          <h3 className="mt-6 font-semibold text-slate-900">Issue Certificates (Self-Paced)</h3>
          <p className="mt-1 text-xs text-slate-500">Issue a certificate via the existing certificate system for a completed self-paced student.</p>
          <div className="mt-2 grid gap-2">
            {studentParticipations.filter((p) => p.status === "active").map((p) => (
              <div key={p.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-800">{learnerName(p.userId)}</p>
                  <p className="break-words text-xs text-slate-500">{programTitle(p.programId)}</p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const ws = await listWeeks(p.programId);
                      const prog = await listProgress(p.userId, ws.map((w) => w.id));
                      const allDone = ws.length > 0 && ws.every((w) => prog.find((x) => x.weekId === w.id)?.status === "completed");
                      if (!allDone) {
                        toast.error("All weekly modules must be completed before issuing a certificate.");
                        return;
                      }
                      const award = programById.get(p.programId)?.certification || programById.get(p.programId)?.awardType || "Certificate of Completion";
                      const cert = await issueCertificate(p.userId, p.programId, "", award, new Date().toISOString().slice(0, 10));
                      toast.success(cert.status === "Pending Approval"
                        ? "Certificate submitted for CEO and Director of Education approval."
                        : `Certificate ${cert.serial} issued.`);
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Could not issue certificate.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <GraduationCap className="mr-1 h-3.5 w-3.5" /> Issue certificate
                </Button>
              </div>
            ))}
            {studentParticipations.filter((p) => p.status === "active").length === 0 && (
              <p className="text-xs text-slate-500">No active participations.</p>
            )}
          </div>
        </section>
      )}

    <Dialog open={!!viewerResource} onOpenChange={(open) => { if (!open) setViewerResource(null); }}>
      <DialogContent className="max-h-[95vh] w-[calc(100vw-1rem)] max-w-[min(66rem,calc(100vw-1rem))] overflow-y-auto p-3 sm:p-5">
        <DialogHeader><DialogTitle className="break-words pr-8 text-left">{viewerResource?.title ?? "Resource viewer"}</DialogTitle></DialogHeader>
        {viewerResource && viewerMaterial && viewerMemory && (
          <MultimediaViewer
            key={viewerMaterial.id}
            title={viewerResource.title}
            materials={[viewerMaterial]}
            memory={viewerMemory}
            onViewerStateChange={handleSelfPacedViewerState}
            onSavePosition={(seconds, materialId) => handleSelfPacedViewerState({ positionSeconds: Math.max(0, seconds) }, materialId)}
            studentMode={currentUser?.role === "Student"}
            className="min-w-0"
          />
        )}
      </DialogContent>
    </Dialog>
    </div>
  );
}

function ActivityGrading({ activity, graderId }: { activity: SelfPacedActivity; graderId: string }) {
  async function openAttachment(path: string) {
    try {
      const url = path.startsWith("http") ? path : await documentUrl(path);
      const w = window.open(url, "_blank", "noopener,noreferrer");
      if (!w) toast.error("Allow pop-ups to open attachments.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open attachment.");
    }
  }
  const [subs, setSubs] = useState<SelfPacedSubmission[]>([]);
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [videoPath, setVideoPath] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listSubmissions(activity.id).then((s) => { if (active) setSubs(s); }).catch(() => {});
    return () => { active = false; };
  }, [activity.id]);

  async function grade(sub: SelfPacedSubmission) {
    if (!graderId) return;
    try {
      await gradeSubmission(sub.id, graderId, Number(score), feedback);
      const s = await listSubmissions(activity.id);
      setSubs(s);
      setScore("");
      setFeedback("");
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error(e);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-sm font-medium text-slate-800">{activity.title}</p>
      {subs.length === 0 ? <p className="text-xs text-slate-500 mt-1">No submissions.</p> : (
        <div className="mt-2 space-y-2">
          {subs.map((s) => (
            <div key={s.id} className="rounded-lg bg-slate-50 p-2 text-xs">
              <p className="text-slate-700">{s.content}</p>
              {s.fileUrl && (isVideoFile(s.fileUrl) ? (
                <div className="mt-1 flex flex-wrap gap-2">
                  <button type="button" className="inline-flex items-center gap-1 text-emerald-700 underline hover:text-emerald-900" onClick={() => setVideoPath(s.fileUrl!)}>
                    <PlayCircle className="h-3.5 w-3.5" /> Play attachment
                  </button>
                  <button type="button" className="text-slate-500 underline hover:text-slate-700" onClick={() => void openAttachment(s.fileUrl!)}>
                    Open in new tab
                  </button>
                </div>
              ) : (
                <button type="button" className="mt-1 text-emerald-700 underline hover:text-emerald-900" onClick={() => void openAttachment(s.fileUrl!)}>
                  📎 Open attachment
                </button>
              ))}
              <p className="text-slate-400 mt-1">Status: {s.status} {s.score != null ? `· Score: ${s.score}` : ""}</p>
              {s.status === "submitted" && (
                <div className="mt-2 flex gap-2">
                  <Input placeholder="Score" value={score} onChange={(e) => setScore(e.target.value)} className="w-20 text-xs" />
                  <Input placeholder="Feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} className="text-xs" />
                  <Button size="sm" onClick={() => void grade(s)}>Grade</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <VideoPlayerDialog
        open={!!videoPath}
        onOpenChange={(open) => { if (!open) setVideoPath(null); }}
        title="Submission attachment"
        loadUrl={videoPath ? async () => (videoPath.startsWith("http") ? videoPath : await documentUrl(videoPath)) : null}
      />
    </div>
  );
}

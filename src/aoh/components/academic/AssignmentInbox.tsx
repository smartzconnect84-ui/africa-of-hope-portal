import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ClipboardList, Eye, Inbox, ListChecks, Loader2, MessageSquareHeart, Pencil, PlayCircle, Plus, RotateCcw, Send, Star, Trash2, UploadCloud, UserCheck, Users } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { usePermission } from "@/aoh/hooks/usePermission";
import { useRealtimeRefresh } from "@/aoh/lib/useRealtimeRefresh";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import ClassworkDialog from "./ClassworkDialog";
import RubricDialog from "./RubricDialog";
import AssignmentGroupsDialog from "./AssignmentGroupsDialog";
import PeerReviewPanel from "./PeerReviewPanel";
import {
  academicApi,
  TRAINING_MATERIAL_ACCEPT,
  MAX_TRAINING_MATERIAL_BYTES,
  SUPPORTED_TRAINING_MATERIAL_MIME_TYPES,
  type AssignmentGroup,
  type AssignmentGroupMember,
  type AssignmentRubric,
  type PeerReviewTask,
} from "@/aoh/lib/academics";
import { supabase } from "@/aoh/integrations/supabase/client";
import { isBlobPath, signedBlobUrl } from "@/aoh/lib/blobStore";
import { isVideoFile } from "@/aoh/lib/storage";
import type { Assignment, AssignmentCategory, Submission } from "@/aoh/types";
import ResourcePreviewDialog from "../ResourcePreviewDialog";

const CATEGORIES: { value: AssignmentCategory; label: string }[] = [
  { value: "assignment", label: "Assignment" },
  { value: "project", label: "Project" },
  { value: "research", label: "Research" },
  { value: "practical", label: "Practical" },
  { value: "exercise", label: "Exercise" },
  { value: "written", label: "Written work" },
  { value: "presentation", label: "Presentation" },
];

const categoryLabel = (value?: string) => CATEGORIES.find((c) => c.value === (value ?? "assignment"))?.label ?? "Assignment";

interface ReceivedReview {
  id: string;
  assignmentTitle: string;
  score: number | null;
  feedback: string;
  submittedAt: string | null;
}

/** Signed URL for in-app preview of a private classwork attachment. */
async function attachmentPreviewUrl(path: string): Promise<string> {
  if (path.startsWith("http")) return path;
  if (isBlobPath(path)) return signedBlobUrl(path);
  const { data, error } = await supabase.storage.from("classwork-submissions").createSignedUrl(path, 600);
  if (error || !data) throw new Error(error?.message ?? "Could not load the attachment.");
  return data.signedUrl;
}

interface AssignmentForm {
  category: AssignmentCategory;
  assignmentType: "individual" | "group";
  lateAllowed: boolean;
  latePenaltyPercent: string;
  resubmissionAllowed: boolean;
  maxResubmissions: string;
  peerReviewEnabled: boolean;
  peerReviewsRequired: string;
  peerReviewDueAt: string;
}

const emptyForm = (): AssignmentForm => ({
  category: "assignment",
  assignmentType: "individual",
  lateAllowed: true,
  latePenaltyPercent: "0",
  resubmissionAllowed: false,
  maxResubmissions: "1",
  peerReviewEnabled: false,
  peerReviewsRequired: "1",
  peerReviewDueAt: "",
});

const formFromAssignment = (a: Assignment): AssignmentForm => ({
  category: (a.category ?? "assignment") as AssignmentCategory,
  assignmentType: a.assignmentType === "group" ? "group" : "individual",
  lateAllowed: a.lateAllowed !== false,
  latePenaltyPercent: String(a.latePenaltyPercent ?? 0),
  resubmissionAllowed: Boolean(a.resubmissionAllowed),
  maxResubmissions: String(a.maxResubmissions ?? 1),
  peerReviewEnabled: Boolean(a.peerReviewEnabled),
  peerReviewsRequired: String(a.peerReviewsRequired ?? 1),
  peerReviewDueAt: a.peerReviewDueAt ?? "",
});

/** Student hand-in (text, reference and private file upload) and staff marking inbox. */
export default function AssignmentInbox() {
  const { state, currentUser, addAssignment, updateAssignment, deleteAssignment, refresh } = useApp();
  const canManage = usePermission("assignments.manage");
  const [cohortId, setCohortId] = useState("");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [max, setMax] = useState("100");
  const [desc, setDesc] = useState("");
  const [form, setForm] = useState<AssignmentForm>(emptyForm);
  const [openId, setOpenId] = useState("");
  const [answer, setAnswer] = useState<Record<string, string>>({});
  const [attach, setAttach] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, { file: File; path: string }>>({});
  const [resubmitting, setResubmitting] = useState<Record<string, boolean>>({});
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [markRubric, setMarkRubric] = useState<Record<string, Record<string, string>>>({});
  const [allowResub, setAllowResub] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState("");
  const [classworkId, setClassworkId] = useState<string | null>(null);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDue, setEditDue] = useState("");
  const [editMax, setEditMax] = useState("100");
  const [editDesc, setEditDesc] = useState("");
  const [editForm, setEditForm] = useState<AssignmentForm>(emptyForm);
  const [rubricFor, setRubricFor] = useState<Assignment | null>(null);
  const [groupsFor, setGroupsFor] = useState<Assignment | null>(null);
  const [rubrics, setRubrics] = useState<AssignmentRubric[]>([]);
  const [groups, setGroups] = useState<AssignmentGroup[]>([]);
  const [groupMembers, setGroupMembers] = useState<AssignmentGroupMember[]>([]);
  const [peerTasks, setPeerTasks] = useState<PeerReviewTask[]>([]);
  const [receivedRaw, setReceivedRaw] = useState<{ id: string; assignment_id: string; score: number | null; feedback: string; submitted_at: string | null }[]>([]);
  const [extrasTick, setExtrasTick] = useState(0);
  const classwork = state.assignments.find((a) => a.id === classworkId);

  useRealtimeRefresh(
    "assignment-extras",
    ["assignment_rubrics", "assignment_groups", "assignment_group_members", "peer_reviews"],
    () => setExtrasTick((v) => v + 1),
    !!currentUser,
  );

  const loadExtras = useCallback(async () => {
    try {
      const [nextRubrics, nextGroups, nextMembers, nextTasks, nextReviews] = await Promise.all([
        academicApi.assignmentRubrics(),
        academicApi.assignmentGroups(),
        academicApi.assignmentGroupMembers(),
        academicApi.myPeerReviews(),
        academicApi.peerReviews(),
      ]);
      setRubrics(nextRubrics);
      setGroups(nextGroups);
      setGroupMembers(nextMembers);
      setPeerTasks(nextTasks);
      setReceivedRaw(nextReviews.filter((r) => r.status === "submitted").map((r) => ({ id: r.id, assignment_id: r.assignment_id, score: r.score, feedback: r.feedback, submitted_at: r.submitted_at })));
    } catch (err) {
      // New LMS tables may not be migrated yet in an older environment; the basic workflow still works.
      console.warn("Assignment extras could not be loaded:", err instanceof Error ? err.message : err);
    }
  }, []);

  useEffect(() => { void loadExtras(); }, [loadExtras, extrasTick]);

  const myCohorts = useMemo(() => {
    if (!currentUser) return [];
    if (canManage) return state.cohorts;
    return state.cohorts.filter((c) => currentUser.cohortIds.includes(c.id));
  }, [state.cohorts, currentUser, canManage]);

  const assignments = useMemo(() => {
    const ids = new Set(myCohorts.map((c) => c.id));
    return state.assignments.filter((a) => ids.has(a.cohortId)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [state.assignments, myCohorts]);

  const received = useMemo<ReceivedReview[]>(
    () => receivedRaw
      .filter((r) => r.feedback)
      .map((r) => ({
        id: r.id,
        assignmentTitle: state.assignments.find((a) => a.id === r.assignment_id)?.title ?? "Peer review",
        score: r.score,
        feedback: r.feedback,
        submittedAt: r.submitted_at,
      })),
    [receivedRaw, state.assignments],
  );

  const validatorForm = (f: AssignmentForm): string | null => {
    const latePenalty = Number(f.latePenaltyPercent || 0);
    if (!Number.isFinite(latePenalty) || latePenalty < 0 || latePenalty > 100) return "Late penalty must be between 0 and 100 percent.";
    const maxRes = Number(f.maxResubmissions || 0);
    if (!Number.isInteger(maxRes) || maxRes < 0 || maxRes > 10) return "Allowed resubmissions must be between 0 and 10.";
    if (f.resubmissionAllowed && maxRes < 1) return "Allow at least one resubmission, or turn resubmission off.";
    if (f.peerReviewEnabled) {
      const required = Number(f.peerReviewsRequired || 0);
      if (!Number.isInteger(required) || required < 1 || required > 20) return "Peer reviews per student must be between 1 and 20.";
    }
    return null;
  };

  const formToPayload = (f: AssignmentForm) => ({
    category: f.category,
    assignmentType: f.assignmentType,
    lateAllowed: f.lateAllowed,
    latePenaltyPercent: Number(f.latePenaltyPercent || 0),
    resubmissionAllowed: f.resubmissionAllowed,
    maxResubmissions: Math.max(0, Math.min(10, Number(f.maxResubmissions || 0))),
    peerReviewEnabled: f.peerReviewEnabled,
    peerReviewsRequired: f.peerReviewEnabled ? Math.max(1, Math.min(20, Number(f.peerReviewsRequired || 1))) : 0,
    peerReviewDueAt: f.peerReviewEnabled && f.peerReviewDueAt ? f.peerReviewDueAt : null,
  });

  const create = async () => {
    if (busy) return;
    if (!cohortId || !title.trim() || !due) { toast.error("Pick a cohort, title and due date"); return; }
    const invalid = validatorForm(form);
    if (invalid) { toast.error(invalid); return; }
    setBusy("create");
    try {
      await addAssignment({ cohortId, title: title.trim(), dueDate: due, maxMarks: Math.max(1, Number(max) || 100), description: desc.trim() || "See lesson brief.", ...formToPayload(form) });
      toast.success("Assignment published to the cohort");
      setTitle(""); setDue(""); setDesc(""); setMax("100"); setForm(emptyForm());
    } catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(""); }
  };

  const openEdit = (id: string) => {
    const found = state.assignments.find((x) => x.id === id);
    if (!found) return;
    setEditingId(id);
    setEditTitle(found.title);
    setEditDue(found.dueDate);
    setEditMax(String(found.maxMarks));
    setEditDesc(found.description);
    setEditForm(formFromAssignment(found));
    setOpenId(id);
  };

  const saveEdit = async () => {
    if (busy || !editingId) return;
    if (!editTitle.trim() || !editDue) { toast.error("Title and due date are required"); return; }
    const invalid = validatorForm(editForm);
    if (invalid) { toast.error(invalid); return; }
    const maxMarks = Math.max(1, Number(editMax) || 100);
    setBusy(`edit-${editingId}`);
    try {
      await updateAssignment(editingId, { title: editTitle.trim(), dueDate: editDue, maxMarks, description: editDesc.trim() || "See lesson brief.", ...formToPayload(editForm) });
      toast.success("Assignment updated");
      setEditingId(null);
    } catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(""); }
  };

  const removeAssignment = async (id: string, title: string) => {
    if (busy) return;
    if (!window.confirm(`Delete assignment "${title}"? Student hand-ins for this brief are removed as well.`)) return;
    setBusy(`delete-${id}`);
    try {
      await deleteAssignment(id);
      if (editingId === id) setEditingId(null);
      toast.success("Assignment deleted");
      void loadExtras();
    } catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(""); }
  };

  const handIn = async (a: Assignment) => {
    if (busy || !currentUser) return;
    const assignmentId = a.id;
    const text = (answer[assignmentId] ?? "").trim();
    const reference = (attach[assignmentId] ?? "").trim();
    const file = files[assignmentId];
    if (!text && !reference && !file) { toast.error("Write your answer, add a reference or attach a file first"); return; }
    if (file && (file.size > MAX_TRAINING_MATERIAL_BYTES || !SUPPORTED_TRAINING_MATERIAL_MIME_TYPES.has(file.type))) {
      toast.error("Choose a supported document, image, audio or video file up to 25 MB."); return;
    }
    const groupId = a.assignmentType === "group" ? myGroupOf(assignmentId)?.id ?? null : null;
    if (a.assignmentType === "group" && !groupId) { toast.error("Join a project group before handing in this group assignment."); return; }
    setBusy(assignmentId);
    try {
      let path: string | null = null;
      if (file) {
        const cached = uploadedFiles[assignmentId];
        path = cached?.file === file ? cached.path : (await academicApi.uploadClassworkAttachment(assignmentId, currentUser.id, file)).path;
        // Keep the path if submission fails so retry does not upload another copy.
        setUploadedFiles((items) => ({ ...items, [assignmentId]: { file, path: path! } }));
      }
      const response = [text, reference ? `Work reference: ${reference}` : ""].filter(Boolean).join("\n\n");
      const result = await academicApi.submitAssignmentWork(assignmentId, response, path, groupId);
      await refresh();
      await loadExtras();
      toast.success(result.is_late ? "Work handed in (marked late)" : "Work handed in");
      setAnswer((s) => ({ ...s, [assignmentId]: "" }));
      setAttach((s) => ({ ...s, [assignmentId]: "" }));
      setFiles((s) => ({ ...s, [assignmentId]: null }));
      setUploadedFiles((s) => { const next = { ...s }; delete next[assignmentId]; return next; });
      setResubmitting((s) => ({ ...s, [assignmentId]: false }));
    } catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(""); }
  };

  const openAttachment = async (path: string) => {
    const popup = window.open("about:blank", "_blank");
    if (!popup) { toast.error("Allow pop-ups to open homework attachments."); return; }
    popup.opener = null;
    try {
      if (isBlobPath(path)) {
        popup.location.replace(await signedBlobUrl(path, { download: true }));
      } else {
        const { data, error } = await supabase.storage.from("classwork-submissions").createSignedUrl(path, 600, { download: true });
        if (error || !data) throw new Error(error?.message ?? "Could not open the attachment.");
        popup.location.replace(data.signedUrl);
      }
    } catch (error) {
      popup.close(); toast.error(error instanceof Error ? error.message : "Could not open the attachment.");
    }
  };

  const grade = async (a: Assignment, sub: Submission) => {
    if (busy) return;
    const key = `${a.id}:${sub.studentId}`;
    const raw = marks[key] ?? sub.marks?.toString() ?? "";
    const m = Number(raw);
    if (!raw.trim() || !Number.isFinite(m) || m < 0 || m > a.maxMarks) { toast.error(`Marks must be 0–${a.maxMarks}`); return; }
    const rubric = rubrics.find((r) => r.assignment_id === a.id);
    const rubricScores: Record<string, number> = {};
    if (rubric) {
      const draft = markRubric[sub.id] ?? {};
      for (const criterion of rubric.criteria) {
        const v = draft[criterion.id];
        if (v !== undefined && v !== "") {
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > criterion.max_points) { toast.error(`"${criterion.name}" must be 0–${criterion.max_points}.`); return; }
          rubricScores[criterion.id] = n;
        }
      }
    }
    setBusy(key);
    try {
      await academicApi.reviewAssignmentSubmission(sub.id, m, (feedback[key] ?? sub.feedback ?? "").trim(), rubric ? rubricScores : null, allowResub[key] ?? sub.resubmissionAllowed ?? false);
      await refresh();
      toast.success("Grade saved with feedback");
    } catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(""); }
  };

  const assignPeer = async (a: Assignment) => {
    if (busy) return;
    setBusy(`peer-${a.id}`);
    try {
      const res = await academicApi.assignPeerReviews(a.id, a.peerReviewsRequired || 1);
      await loadExtras();
      toast.success(res.assigned > 0 ? `${res.assigned} peer review${res.assigned === 1 ? "" : "s"} assigned.` : "No new peer reviews could be assigned — check that students have submitted work.");
    } catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(""); }
  };

  const membersOf = (groupId: string) => groupMembers.filter((m) => m.group_id === groupId);
  const myGroupOf = (assignmentId: string) => {
    if (!currentUser) return undefined;
    const ids = new Set(groups.filter((g) => g.assignment_id === assignmentId && membersOf(g.id).some((m) => m.student_id === currentUser.id)).map((g) => g.id));
    return groups.find((g) => ids.has(g.id));
  };
  const nameOfUser = (id: string) => state.users.find((u) => u.id === id)?.name ?? "Student";

  return (
    <div className="space-y-5">
      <SectionHeader
        title={canManage ? "Assignments & marking inbox" : "Assignments"}
        subtitle={canManage ? "Publish briefs, run rubrics, group projects and peer review, and grade with feedback in one place" : "Hand in work per brief, join project groups, review classmates and read your graded feedback"}
      />

      {canManage && (
        <div className={cn(panelClass, "p-5")}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Plus className="h-4 w-4 text-emerald-700" /> New assignment brief</h3>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Cohort</Label>
              <Select value={cohortId} onValueChange={setCohortId}>
                <SelectTrigger><SelectValue placeholder="Select cohort" /></SelectTrigger>
                <SelectContent>{myCohorts.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Week 3 practical — spreadsheets" /></div>
            <div className="space-y-1.5"><Label>Due date</Label><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Max marks</Label><Input type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as AssignmentCategory }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Work type</Label>
              <Select value={form.assignmentType} onValueChange={(v) => setForm((f) => ({ ...f, assignmentType: v as "individual" | "group" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="individual">Individual work</SelectItem>
                  <SelectItem value="group">Group project (one shared submission)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="mt-3 space-y-1.5"><Label>Brief</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What should students submit?" rows={2} /></div>

          <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 md:grid-cols-2 dark:border-slate-700 dark:bg-slate-900/50">
            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={form.lateAllowed} onChange={(e) => setForm((f) => ({ ...f, lateAllowed: e.target.checked, latePenaltyPercent: e.target.checked ? f.latePenaltyPercent : "0" }))} />
              <span>Accept late submissions{form.lateAllowed && <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">Penalty per late hand-in (%) <Input type="number" min={0} max={100} className="h-8 w-20" value={form.latePenaltyPercent} onChange={(e) => setForm((f) => ({ ...f, latePenaltyPercent: e.target.value }))} /></span>}</span>
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={form.resubmissionAllowed} onChange={(e) => setForm((f) => ({ ...f, resubmissionAllowed: e.target.checked }))} />
              <span>Allow resubmission before marking{form.resubmissionAllowed && <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">Max resubmissions <Input type="number" min={1} max={10} className="h-8 w-20" value={form.maxResubmissions} onChange={(e) => setForm((f) => ({ ...f, maxResubmissions: e.target.value }))} /></span>}</span>
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 md:col-span-2">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={form.peerReviewEnabled} onChange={(e) => setForm((f) => ({ ...f, peerReviewEnabled: e.target.checked }))} />
              <span>
                Enable peer review after submission
                {form.peerReviewEnabled && (
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    Reviews per student <Input type="number" min={1} max={20} className="h-8 w-20" value={form.peerReviewsRequired} onChange={(e) => setForm((f) => ({ ...f, peerReviewsRequired: e.target.value }))} />
                    Peer review due <Input type="date" className="h-8 w-40" value={form.peerReviewDueAt} onChange={(e) => setForm((f) => ({ ...f, peerReviewDueAt: e.target.value }))} />
                  </span>
                )}
              </span>
            </label>
          </div>
          <Button onClick={() => void create()} disabled={Boolean(busy)} className="mt-3 bg-emerald-700 hover:bg-emerald-800"><Send className="mr-1.5 h-4 w-4" /> Publish brief</Button>
        </div>
      )}

      {!canManage && currentUser && (
        <PeerReviewPanel
          tasks={peerTasks}
          received={received}
          onPreviewAttachment={(path, title) => setPreviewPath(path)}
          onSubmitted={async () => { await refresh(); await loadExtras(); }}
        />
      )}

      {assignments.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No assignments yet" hint={canManage ? "Publish your first brief above." : "Your Instructors have not published any briefs."} />
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const subs = state.submissions.filter((s) => s.assignmentId === a.id);
            const mine = subs.find((s) => s.studentId === currentUser?.id);
            const cohort = state.cohorts.find((c) => c.id === a.cohortId);
            const open = openId === a.id;
            const rubric = rubrics.find((r) => r.assignment_id === a.id) ?? null;
            const aGroups = groups.filter((g) => g.assignment_id === a.id);
            const myGroup = a.assignmentType === "group" ? myGroupOf(a.id) : undefined;
            const groupSub = myGroup ? subs.find((s) => s.groupId === myGroup.id) ?? mine : mine;
            const canResubmit = Boolean(groupSub && (groupSub.status === "Submitted" || groupSub.status === "Graded") && (groupSub.resubmissionAllowed || (a.resubmissionAllowed && (groupSub.resubmissionCount ?? 0) < (a.maxResubmissions ?? 1))));
            const resubLeft = Math.max(0, (a.maxResubmissions ?? 1) - (groupSub?.resubmissionCount ?? 0));
            const showForm = !a.timeLimitMinutes && (!groupSub || resubmitting[a.id]);
            const cohortStudents = state.users.filter((u) => u.role === "Student" && u.cohortIds.includes(a.cohortId)).map((u) => ({ id: u.id, name: u.name }));
            const taskCount = peerTasks.filter((t) => t.assignment_id === a.id).length;
            return (
              <div key={a.id} className={cn(panelClass, "p-5")}>
                <button type="button" onClick={() => setOpenId(open ? "" : a.id)} className="flex w-full items-start justify-between gap-3 text-left">
                  <span>
                    <span className="text-base font-semibold text-slate-900 dark:text-white">{a.title}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-300">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", a.assignmentType === "group" ? "bg-violet-100 text-violet-800" : "bg-emerald-50 text-emerald-800")}>{categoryLabel(a.category)}{a.assignmentType === "group" ? " · Group" : ""}</span>
                      {cohort?.name} · Due {a.dueDate} · {a.maxMarks} marks · {subs.length} hand-in{subs.length === 1 ? "" : "s"}
                      {a.peerReviewEnabled && <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800"><MessageSquareHeart className="h-3 w-3" /> Peer review</span>}
                    </span>
                  </span>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold", groupSub?.status === "Graded" ? "bg-emerald-100 text-emerald-800" : groupSub ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-600 dark:text-slate-300")}>
                    {canManage ? `${subs.length} received` : (groupSub?.status ?? "Missing")}
                  </span>
                </button>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{a.description}</p>
                <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{a.lateAllowed === false ? "Late work not accepted" : `Late work accepted${Number(a.latePenaltyPercent) > 0 ? ` (−${a.latePenaltyPercent}% penalty)` : ""}`}</span>
                  {a.resubmissionAllowed && <span>Resubmission allowed (max {a.maxResubmissions ?? 1})</span>}
                  {a.peerReviewEnabled && <span>Peer review: {a.peerReviewsRequired ?? 1} per student{a.peerReviewDueAt ? `, due ${a.peerReviewDueAt}` : ""}</span>}
                </p>

                {canManage && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {editingId === a.id ? (
                      <>
                        <Button size="sm" disabled={Boolean(busy)} onClick={() => void saveEdit()} className="bg-emerald-700 hover:bg-emerald-800">Save changes</Button>
                        <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onClick={() => openEdit(a.id)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>
                        <Button size="sm" variant="outline" onClick={() => setRubricFor(a)}><ListChecks className="mr-1 h-3.5 w-3.5" /> {rubric ? "Edit rubric" : "Add rubric"}</Button>
                        {a.assignmentType === "group" && (
                          <Button size="sm" variant="outline" onClick={() => setGroupsFor(a)}><Users className="mr-1 h-3.5 w-3.5" /> Groups ({aGroups.length})</Button>
                        )}
                        {a.peerReviewEnabled && (
                          <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void assignPeer(a)}>
                            {busy === `peer-${a.id}` ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <UserCheck className="mr-1 h-3.5 w-3.5" />} Assign peer reviews{taskCount > 0 ? ` (${taskCount})` : ""}
                          </Button>
                        )}
                        <Button size="sm" variant="outline" className="text-rose-700 hover:text-rose-800" onClick={() => void removeAssignment(a.id, a.title)}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>
                      </>
                    )}
                  </div>
                )}

                {canManage && editingId === a.id && (
                  <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-slate-900/60">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-1.5"><Label>Title</Label><Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} /></div>
                      <div className="space-y-1.5"><Label>Due date</Label><Input type="date" value={editDue} onChange={(e) => setEditDue(e.target.value)} /></div>
                      <div className="space-y-1.5"><Label>Max marks</Label><Input type="number" min={1} value={editMax} onChange={(e) => setEditMax(e.target.value)} className="max-w-[160px]" /></div>
                      <div className="space-y-1.5">
                        <Label>Category</Label>
                        <Select value={editForm.category} onValueChange={(v) => setEditForm((f) => ({ ...f, category: v as AssignmentCategory }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Work type</Label>
                        <Select value={editForm.assignmentType} onValueChange={(v) => setEditForm((f) => ({ ...f, assignmentType: v as "individual" | "group" }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="individual">Individual work</SelectItem>
                            <SelectItem value="group">Group project (one shared submission)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5"><Label>Late penalty (%)</Label><Input type="number" min={0} max={100} disabled={!editForm.lateAllowed} value={editForm.latePenaltyPercent} onChange={(e) => setEditForm((f) => ({ ...f, latePenaltyPercent: e.target.value }))} className="max-w-[160px]" /></div>
                    </div>
                    <div className="space-y-1.5"><Label>Brief</Label><Textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={2} /></div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={editForm.lateAllowed} onChange={(e) => setEditForm((f) => ({ ...f, lateAllowed: e.target.checked }))} /> Accept late submissions</label>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={editForm.resubmissionAllowed} onChange={(e) => setEditForm((f) => ({ ...f, resubmissionAllowed: e.target.checked }))} /> Allow resubmission (max <Input type="number" min={1} max={10} disabled={!editForm.resubmissionAllowed} className="h-8 w-16" value={editForm.maxResubmissions} onChange={(e) => setEditForm((f) => ({ ...f, maxResubmissions: e.target.value }))} />)</label>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={editForm.peerReviewEnabled} onChange={(e) => setEditForm((f) => ({ ...f, peerReviewEnabled: e.target.checked }))} /> Enable peer review</label>
                      {editForm.peerReviewEnabled && (
                        <div className="flex flex-wrap items-center gap-2 text-sm">Reviews each <Input type="number" min={1} max={20} className="h-8 w-16" value={editForm.peerReviewsRequired} onChange={(e) => setEditForm((f) => ({ ...f, peerReviewsRequired: e.target.value }))} /> Due <Input type="date" className="h-8 w-40" value={editForm.peerReviewDueAt} onChange={(e) => setEditForm((f) => ({ ...f, peerReviewDueAt: e.target.value }))} /></div>
                      )}
                    </div>
                  </div>
                )}

                {!canManage && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
                    {a.assignmentType === "group" && (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
                        <span className="flex items-center gap-1.5">
                          <Users className="h-4 w-4" />
                          {myGroup ? <>Your group: <strong>{myGroup.name}</strong> ({membersOf(myGroup.id).map((m) => nameOfUser(m.student_id)).join(", ") || "just you"})</> : "This is a group project. Join a group to hand in shared work."}
                        </span>
                        <Button size="sm" variant="outline" className="h-8 bg-white" onClick={() => setGroupsFor(a)}>{myGroup ? "View group" : "Join a group"}</Button>
                      </div>
                    )}

                    {a.timeLimitMinutes ? (
                      groupSub?.status === "Graded" ? (
                        <p className="text-sm text-slate-700 dark:text-slate-200">Graded: <strong>{groupSub.marks}/{a.maxMarks}</strong>{groupSub.feedback ? ` — ${groupSub.feedback}` : ""}</p>
                      ) : groupSub?.status === "Submitted" ? (
                        <p className="text-sm text-slate-700 dark:text-slate-200">Submitted {groupSub.submittedAt ?? ""} — waiting for marking.</p>
                      ) : (
                        <Button onClick={() => setClassworkId(a.id)} className="bg-emerald-700 hover:bg-emerald-800">{groupSub?.status === "In Progress" ? "Resume timed classwork" : "Start timed classwork"}</Button>
                      )
                    ) : (
                      <>
                        {groupSub && !showForm && (
                          <div className="space-y-2">
                            <p className={cn("text-sm font-medium", groupSub.status === "Graded" ? "text-emerald-800" : "text-slate-700 dark:text-slate-200")}>
                              {groupSub.status === "Graded" ? <>Graded: <strong>{groupSub.marks}/{a.maxMarks}</strong> — {groupSub.feedback || "No written feedback."}</> : <>Submitted {groupSub.submittedAt ?? ""} — waiting for marking{groupSub.isLate ? " (late)" : ""}.</>}
                            </p>
                            {groupSub.status === "Graded" && rubric && Object.keys(groupSub.rubricScores ?? {}).length > 0 && (
                              <ul className="space-y-1">
                                {rubric.criteria.map((c) => (
                                  <li key={c.id} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                                    <span>{c.name}</span><span className="font-semibold">{groupSub.rubricScores?.[c.id] ?? "–"}/{c.max_points}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {groupSub.peerReviewScore !== null && groupSub.peerReviewScore !== undefined && (
                              <p className="flex items-center gap-1.5 text-xs text-sky-800"><Star className="h-3.5 w-3.5" /> Average peer score: <strong>{Number(groupSub.peerReviewScore).toFixed(0)}/100</strong></p>
                            )}
                            {(groupSub.feedbackHistory?.length ?? 0) > 0 && (
                              <details className="text-xs text-slate-500 dark:text-slate-400">
                                <summary className="cursor-pointer font-semibold">Earlier feedback ({groupSub.feedbackHistory!.length})</summary>
                                <ul className="mt-1 space-y-1">
                                  {groupSub.feedbackHistory!.map((entry, i) => (
                                    <li key={i} className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">{entry.marks ?? "–"}/{a.maxMarks} — {entry.feedback || "No comment"}</li>
                                  ))}
                                </ul>
                              </details>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              {canResubmit ? (
                                <Button size="sm" variant="outline" className="bg-white dark:bg-slate-900" onClick={() => setResubmitting((s) => ({ ...s, [a.id]: !s[a.id] }))}>
                                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> {showForm ? "Cancel resubmission" : `Resubmit work${a.resubmissionAllowed ? ` (${resubLeft} left)` : ""}`}
                                </Button>
                              ) : (groupSub.resubmissionCount ?? 0) > 0 ? (
                                <span className="text-xs text-slate-500">Resubmissions used: {groupSub.resubmissionCount}</span>
                              ) : null}
                              {groupSub.attachmentPath && (
                                <>
                                  <Button variant="outline" size="sm" onClick={() => setPreviewPath(groupSub.attachmentPath!)} className="bg-white dark:bg-slate-900">{isVideoFile(groupSub.attachmentPath!) ? <PlayCircle className="mr-1.5 h-4 w-4" /> : <Eye className="mr-1.5 h-4 w-4" />} Preview my file</Button>
                                  <Button variant="ghost" size="sm" onClick={() => void openAttachment(groupSub.attachmentPath!)}>Download</Button>
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        {showForm && (
                          <>
                            <Label>{resubmitting[a.id] ? "Revised answer" : "Your answer"}</Label>
                            <Textarea disabled={Boolean(busy) || (a.assignmentType === "group" && !myGroup)} value={answer[a.id] ?? ""} onChange={(e) => setAnswer((s) => ({ ...s, [a.id]: e.target.value }))} rows={3} placeholder={a.assignmentType === "group" ? "Write the shared group answer or paste your work…" : "Type your answer or paste your work…"} className="mt-1 bg-white dark:bg-slate-900" />
                            <Label htmlFor={`homework-reference-${a.id}`} className="mt-2 block">Reference link or note (optional)</Label>
                            <Input id={`homework-reference-${a.id}`} disabled={Boolean(busy) || (a.assignmentType === "group" && !myGroup)} value={attach[a.id] ?? ""} onChange={(e) => setAttach((s) => ({ ...s, [a.id]: e.target.value }))} placeholder="https://… or a reference note" className="mt-1 bg-white dark:bg-slate-900" />
                            <Label htmlFor={`homework-file-${a.id}`} className="mt-2 block">Upload work (optional, up to 25 MB)</Label>
                            <Input key={files[a.id]?.name ?? "empty"} id={`homework-file-${a.id}`} type="file" accept={TRAINING_MATERIAL_ACCEPT} disabled={Boolean(busy) || (a.assignmentType === "group" && !myGroup)} className="mt-1 bg-white dark:bg-slate-900" onChange={(event) => {
                              const file = event.target.files?.[0] ?? null;
                              if (file && (file.size > MAX_TRAINING_MATERIAL_BYTES || !SUPPORTED_TRAINING_MATERIAL_MIME_TYPES.has(file.type))) {
                                toast.error("Choose a supported file up to 25 MB."); event.target.value = ""; return;
                              }
                              setFiles((items) => ({ ...items, [a.id]: file }));
                            }} />
                            {files[a.id] && <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">Selected: {files[a.id]!.name}. Uploaded privately when you hand in.</p>}
                            <Button onClick={() => void handIn(a)} disabled={Boolean(busy) || (a.assignmentType === "group" && !myGroup)} className="mt-2 bg-emerald-700 hover:bg-emerald-800">
                              {busy === a.id ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-1.5 h-4 w-4" />}
                              {resubmitting[a.id] ? "Hand in revised work" : a.assignmentType === "group" ? "Hand in group work" : "Hand in homework"}
                            </Button>
                            {a.assignmentType === "group" && !myGroup && <p className="mt-1 text-xs text-amber-700">Join a group above to unlock hand-in. Everyone in the group shares this submission.</p>}
                            {a.resubmissionAllowed && !resubmitting[a.id] && <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">You may resubmit up to {a.maxResubmissions ?? 1} time{(a.maxResubmissions ?? 1) === 1 ? "" : "s"} before marking{groupSub?.submittedAt ? ` — last hand-in ${groupSub.submittedAt}` : ""}.</p>}
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}

                {canManage && open && (
                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-700">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300"><Inbox className="h-3.5 w-3.5" /> Marking inbox</h4>
                    {subs.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-300">No hand-ins yet.</p>}
                    {subs.map((s) => {
                      const st = state.users.find((u) => u.id === s.studentId);
                      const key = `${a.id}:${s.studentId}`;
                      const groupName = s.groupId ? aGroups.find((g) => g.id === s.groupId)?.name : null;
                      return (
                        <div key={s.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                          <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                            {st?.name ?? "Student"}
                            {groupName && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">Group: {groupName}</span>}
                            {s.isLate && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Late</span>}
                            {(s.resubmissionCount ?? 0) > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">Resubmitted ×{s.resubmissionCount}</span>}
                            {s.status === "Graded" && s.marks !== null && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{s.marks}/{a.maxMarks}</span>}
                          </p>
                          {s.responseText && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{s.responseText}</p>}
                          {s.attachmentPath && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button variant="outline" size="sm" onClick={() => setPreviewPath(s.attachmentPath!)}>{isVideoFile(s.attachmentPath!) ? <PlayCircle className="mr-1.5 h-4 w-4" /> : <Eye className="mr-1.5 h-4 w-4" />} Preview attachment</Button>
                              <Button variant="ghost" size="sm" onClick={() => void openAttachment(s.attachmentPath!)}>Download attachment</Button>
                            </div>
                          )}
                          {rubric && (
                            <div className="mt-2 grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2 dark:bg-slate-900/60">
                              {rubric.criteria.map((criterion) => (
                                <div key={criterion.id} className="flex items-center justify-between gap-2 text-xs">
                                  <Label htmlFor={`mark-${s.id}-${criterion.id}`} className="min-w-0 flex-1 text-slate-700 dark:text-slate-200">{criterion.name} <span className="text-slate-400">/ {criterion.max_points}</span></Label>
                                  <Input
                                    id={`mark-${s.id}-${criterion.id}`}
                                    type="number"
                                    min={0}
                                    max={criterion.max_points}
                                    placeholder="0"
                                    className="h-8 w-20"
                                    value={markRubric[s.id]?.[criterion.id] ?? (s.rubricScores?.[criterion.id]?.toString() ?? "")}
                                    onChange={(e) => setMarkRubric((m) => ({ ...m, [s.id]: { ...(m[s.id] ?? {}), [criterion.id]: e.target.value } }))}
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="mt-2 grid gap-2 sm:grid-cols-[120px_1fr_auto]">
                            <Input type="number" min={0} max={a.maxMarks} placeholder={`0–${a.maxMarks}`} value={marks[key] ?? (s.marks ?? "").toString()} onChange={(e) => setMarks((m) => ({ ...m, [key]: e.target.value }))} />
                            <Input placeholder="Feedback for the student…" value={feedback[key] ?? s.feedback ?? ""} onChange={(e) => setFeedback((f) => ({ ...f, [key]: e.target.value }))} />
                            <Button variant="outline" disabled={Boolean(busy) || !s.submittedAt} onClick={() => void grade(a, s)}>
                              {s.status === "Graded" ? "Update grade" : "Save grade"}
                            </Button>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                              <input type="checkbox" className="h-3.5 w-3.5 accent-emerald-700" checked={allowResub[key] ?? s.resubmissionAllowed ?? false} onChange={(e) => setAllowResub((r) => ({ ...r, [key]: e.target.checked }))} />
                              Allow this {groupName ? "group " : ""}student to resubmit after this grade
                            </label>
                            {s.status === "Graded" && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700"><Star className="h-3 w-3" /> Grade saved{s.peerReviewScore !== null && s.peerReviewScore !== undefined ? ` · peer score ${Number(s.peerReviewScore).toFixed(0)}/100` : ""}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {a.peerReviewEnabled && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/60 p-3 text-sm text-sky-900">
                        <span><MessageSquareHeart className="mr-1.5 inline h-4 w-4" /> Peer review is on for this brief. {taskCount > 0 ? `${taskCount} review${taskCount === 1 ? "" : "s"} assigned.` : "Assign reviews once work is handed in."}</span>
                        <Button size="sm" variant="outline" className="bg-white" disabled={Boolean(busy)} onClick={() => void assignPeer(a)}>
                          {busy === `peer-${a.id}` ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <UserCheck className="mr-1.5 h-3.5 w-3.5" />} Assign peer reviews
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                {canManage && !open && subs.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setOpenId(a.id)} className="mt-2">Open marking inbox</Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {rubricFor && (
        <RubricDialog
          assignment={rubricFor}
          rubric={rubrics.find((r) => r.assignment_id === rubricFor.id) ?? null}
          createdBy={currentUser?.id}
          onClose={() => setRubricFor(null)}
          onSaved={(saved) => {
            setRubrics((prev) => [...prev.filter((r) => r.assignment_id !== rubricFor.id), ...(saved ? [saved] : [])]);
            setRubricFor(null);
          }}
        />
      )}
      {groupsFor && currentUser && (
        <AssignmentGroupsDialog
          assignment={groupsFor}
          cohortStudents={state.users.filter((u) => u.role === "Student" && u.cohortIds.includes(groupsFor.cohortId)).map((u) => ({ id: u.id, name: u.name }))}
          groups={groups.filter((g) => g.assignment_id === groupsFor.id)}
          members={groupMembers.filter((m) => groups.some((g) => g.assignment_id === groupsFor.id && g.id === m.group_id))}
          mode={canManage ? "staff" : "student"}
          currentUserId={currentUser.id}
          onClose={() => setGroupsFor(null)}
          onChanged={async () => { await loadExtras(); }}
        />
      )}
      {classwork && currentUser && <ClassworkDialog
        assignmentId={classwork.id} studentId={currentUser.id} unitTitle={classwork.title}
        timeLimitMinutes={classwork.timeLimitMinutes ?? null}
        resuming={state.submissions.some((s) => s.assignmentId === classwork.id && s.studentId === currentUser.id && s.status === "In Progress")}
        onOpenChange={(open) => { if (!open) setClassworkId(null); }}
        onSubmitted={() => { setClassworkId(null); void refresh(); }}
      />}
      <ResourcePreviewDialog
        open={!!previewPath}
        onOpenChange={(open) => { if (!open) setPreviewPath(null); }}
        title="Homework attachment"
        fileName={previewPath?.split("/").pop()}
        loadUrl={previewPath ? () => attachmentPreviewUrl(previewPath) : null}
      />
    </div>
  );
}

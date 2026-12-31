import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, CalendarClock, CalendarPlus, CheckCircle2, CircleDashed, Clock,
  Eye, EyeOff, Film, Loader2, Pencil, PlayCircle, Plus, RefreshCw, Trash2, Users, Video,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { supabase } from "@/aoh/integrations/supabase/client";
import {
  classroomApi, classroomErrorMessage, takeClassroomTarget,
  type ClassroomStatus, type VirtualClassRow, type VirtualRecordingRow,
} from "@/aoh/lib/virtualClassroom";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import ClassroomRoom, { type ClassroomSession } from "./ClassroomRoom";

type TabKey = "upcoming" | "live" | "past" | "recordings";

function pad(n: number) { return String(n).padStart(2, "0"); }

function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultStartLocal(): string {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  return toLocalInput(d);
}

function formatClassStart(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short", day: "numeric", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function formatRecordingDate(iso: string | null): string {
  if (!iso) return "Date not provided";
  try {
    return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return "Duration not provided";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${Math.max(1, mins)} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-sky-100 text-sky-800",
  live: "bg-rose-100 text-rose-700",
  ended: "bg-slate-200 text-slate-700",
  cancelled: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
};

const STATUS_LABEL: Record<string, string> = {
  scheduled: "Scheduled",
  live: "Live now",
  ended: "Ended",
  cancelled: "Cancelled",
};

type FormState = {
  courseId: string;
  cohortId: string;
  title: string;
  description: string;
  startLocal: string;
  duration: string;
  allowChat: boolean;
};

const EMPTY_FORM: FormState = {
  courseId: "",
  cohortId: "",
  title: "",
  description: "",
  startLocal: defaultStartLocal(),
  duration: "60",
  allowChat: true,
};

export default function VirtualClassroom() {
  const { state, currentUser, refresh } = useApp();
  const perms = usePermissions();
  const isStudent = currentUser?.role === "Student";

  const [classes, setClasses] = useState<VirtualClassRow[]>([]);
  const [recordings, setRecordings] = useState<VirtualRecordingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [status, setStatus] = useState<ClassroomStatus | null>(null);
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [busyId, setBusyId] = useState("");
  const [session, setSession] = useState<ClassroomSession | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VirtualClassRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [playing, setPlaying] = useState<{ recording: VirtualRecordingRow; url: string } | null>(null);
  const [loadingRecording, setLoadingRecording] = useState("");
  const tookTarget = useRef(false);

  const canSchedule = !!currentUser && !isStudent && (
    currentUser.role === "Teacher-Instructor"
    || perms.canAny("academic_plans.approve", "cohorts.manage", "academic_plans.manage")
  );

  const managerCohorts = useMemo(() => {
    if (!currentUser || isStudent) return [];
    return state.cohorts.filter((c) =>
      c.teacherId === currentUser.id
      || perms.can("academic_plans.approve")
      || perms.can("cohorts.manage"),
    );
  }, [state.cohorts, currentUser, isStudent, perms]);

  const canManageClass = useCallback((cls: VirtualClassRow): boolean => {
    if (!currentUser || isStudent) return false;
    const cohort = state.cohorts.find((c) => c.id === cls.cohort_id);
    return cls.instructor_id === currentUser.id
      || cohort?.teacherId === currentUser.id
      || perms.can("academic_plans.approve")
      || perms.can("cohorts.manage");
  }, [currentUser, isStudent, state.cohorts, perms]);

  const load = useCallback(async (showSpinner = false): Promise<boolean> => {
    if (showSpinner) setLoading(true);
    const [classRes, recRes] = await Promise.all([
      supabase.from("virtual_classes").select("*").order("scheduled_start", { ascending: true }),
      supabase.from("virtual_recordings").select("*").order("synced_at", { ascending: false }),
    ]);
    let ok = true;
    if (classRes.error) {
      ok = false;
      setLoadError(classRes.error.message);
    } else {
      setLoadError("");
      setClasses((classRes.data ?? []) as VirtualClassRow[]);
    }
    if (recRes.error) {
      ok = false;
      setLoadError((previous) => previous || recRes.error?.message || "Could not load recordings.");
    } else {
      setRecordings((recRes.data ?? []) as VirtualRecordingRow[]);
    }
    setLoading(false);
    return ok;
  }, []);

  const refreshAll = async () => {
    if (loading) return;
    const [classesOk, refreshed] = await Promise.all([
      load(true),
      refresh(true),
      classroomApi.status().then(setStatus).catch(() => { setStatus(null); return null; }),
    ]);
    if (classesOk && refreshed) toast.success("Virtual classroom refreshed.");
    else toast.error("Some classroom data could not be refreshed. Try again.");
  };

  useEffect(() => {
    void load(true);
    void classroomApi.status().then(setStatus).catch(() => setStatus(null));
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel("virtual-classroom-live-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "virtual_classes" }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "virtual_recordings" }, () => { void load(); })
      .subscribe();
    // Polling fallback keeps the Live now list fresh even if realtime drops.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 20_000);
    const onFocus = () => { void load(); };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [load]);

  const startClass = useCallback(async (cls: VirtualClassRow) => {
    if (busyId) return;
    setBusyId(cls.id);
    try {
      const res = await classroomApi.startClass(cls.id);
      setSession({ classRow: res.class, embed_url: res.embed_url, role: res.role });
      void load();
    } catch (err) {
      toast.error(classroomErrorMessage(err));
    } finally {
      setBusyId("");
    }
  }, [busyId, load]);

  const joinClass = useCallback(async (cls: VirtualClassRow) => {
    if (busyId) return;
    setBusyId(cls.id);
    try {
      const res = await classroomApi.joinClass(cls.id);
      setSession({ classRow: res.class, embed_url: res.embed_url, role: res.role });
    } catch (err) {
      toast.error(classroomErrorMessage(err));
      void load();
    } finally {
      setBusyId("");
    }
  }, [busyId, load]);

  // Dashboard card hand-off: open (and join/start) the requested class.
  useEffect(() => {
    if (!currentUser || tookTarget.current) return;
    const targetId = takeClassroomTarget();
    if (!targetId) return;
    tookTarget.current = true;
    void (async () => {
      const { data, error } = await supabase.from("virtual_classes").select("*").eq("id", targetId).maybeSingle();
      if (error || !data) {
        toast.error(error?.message ?? "That class was not found.");
        return;
      }
      const cls = data as VirtualClassRow;
      if (cls.status === "live") {
        await joinClass(cls);
      } else if (cls.status === "scheduled" && canManageClass(cls)) {
        await startClass(cls);
      } else if (cls.status === "scheduled") {
        toast.info("This class has not started yet. You will get a notification when your instructor starts it.");
      } else if (cls.status === "ended") {
        toast.info("This class has ended. Check Past classes for recordings.");
      } else {
        toast.info("This class was cancelled.");
      }
    })();
  }, [currentUser, joinClass, startClass, canManageClass]);

  function openCreate() {
    setEditing(null);
    const firstCohort = managerCohorts[0];
    setForm({
      ...EMPTY_FORM,
      startLocal: defaultStartLocal(),
      courseId: firstCohort?.programId ?? "",
      cohortId: firstCohort?.id ?? "",
    });
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(cls: VirtualClassRow) {
    setEditing(cls);
    setForm({
      courseId: cls.program_id,
      cohortId: cls.cohort_id,
      title: cls.title,
      description: cls.description,
      startLocal: toLocalInput(new Date(cls.scheduled_start)),
      duration: String(cls.duration_minutes),
      allowChat: cls.allow_chat,
    });
    setFormError("");
    setFormOpen(true);
  }

  const formCourses = useMemo(() => {
    const ids = new Set(managerCohorts.map((c) => c.programId));
    return state.programs.filter((p) => ids.has(p.id));
  }, [managerCohorts, state.programs]);

  const formCohorts = useMemo(
    () => managerCohorts.filter((c) => c.programId === form.courseId),
    [managerCohorts, form.courseId],
  );

  function chooseCourse(courseId: string) {
    const first = managerCohorts.find((c) => c.programId === courseId);
    setForm((f) => ({ ...f, courseId, cohortId: first?.id ?? "" }));
  }

  async function saveClass() {
    if (saving) return;
    const title = form.title.trim();
    if (title.length < 2) { setFormError("Enter a class title with at least 2 characters."); return; }
    if (!form.courseId || !form.cohortId) { setFormError("Choose the course and cohort for this class."); return; }
    if (!form.startLocal) { setFormError("Choose the class date and start time."); return; }
    const start = new Date(form.startLocal);
    if (Number.isNaN(start.getTime())) { setFormError("Choose a valid class date and start time."); return; }
    const duration = Number(form.duration);
    if (!Number.isFinite(duration) || duration < 5 || duration > 480) { setFormError("Duration must be between 5 and 480 minutes."); return; }
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Monrovia";
    setFormError("");
    setSaving(true);
    try {
      if (editing) {
        await classroomApi.updateClass({
          class_id: editing.id,
          title,
          description: form.description.trim(),
          scheduled_start: start.toISOString(),
          duration_minutes: duration,
          timezone,
          allow_chat: form.allowChat,
        });
        toast.success("Class updated. Students were notified if the schedule changed.");
      } else {
        const res = await classroomApi.createClass({
          cohort_id: form.cohortId,
          title,
          description: form.description.trim(),
          scheduled_start: start.toISOString(),
          duration_minutes: duration,
          timezone,
          allow_chat: form.allowChat,
        });
        toast.success(`Class scheduled. ${res.notified} enrolled student${res.notified === 1 ? "" : "s"} notified.`);
      }
      setFormOpen(false);
      setEditing(null);
      setTab("upcoming");
      await load();
    } catch (err) {
      setFormError(classroomErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function cancelClass(cls: VirtualClassRow) {
    const ok = window.confirm(`Cancel "${cls.title}"? Enrolled students will be notified.`);
    if (!ok) return;
    setBusyId(cls.id);
    try {
      await classroomApi.cancelClass(cls.id);
      toast.success("Class cancelled. Enrolled students were notified.");
      await load();
    } catch (err) {
      toast.error(classroomErrorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  async function syncRecordings(cls: VirtualClassRow) {
    setBusyId(cls.id);
    try {
      const res = await classroomApi.syncRecordings(cls.id);
      if (res.synced > 0) toast.success(`${res.synced} recording${res.synced === 1 ? "" : "s"} imported from Zoho.`);
      else toast.info(res.note || "No Zoho recording is ready for this class yet. Zoho may still be processing it. Try again in a few minutes.");
      await load();
    } catch (err) {
      toast.error(classroomErrorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  async function toggleRecordingVisibility(rec: VirtualRecordingRow) {
    setBusyId(rec.id);
    try {
      const next = !rec.visible_to_students;
      const res = await classroomApi.setRecordingVisibility(rec.id, next);
      toast.success(next
        ? `Recording shared with students.${res.notified ? ` ${res.notified} student${res.notified === 1 ? "" : "s"} notified.` : ""}`
        : "Recording hidden from students.");
      await load();
    } catch (err) {
      toast.error(classroomErrorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  async function watchRecording(rec: VirtualRecordingRow) {
    if (loadingRecording) return;
    setLoadingRecording(rec.id);
    try {
      const res = await classroomApi.recordingLink(rec.id);
      setPlaying({ recording: rec, url: res.play_url });
    } catch (err) {
      toast.error(classroomErrorMessage(err));
    } finally {
      setLoadingRecording("");
    }
  }

  if (session) {
    return (
      <ClassroomRoom
        session={session}
        onExit={() => { setSession(null); void load(); }}
        onEnded={() => { setSession(null); setTab("upcoming"); void load(); }}
      />
    );
  }

  const liveClasses = classes.filter((c) => c.status === "live");
  const upcomingClasses = classes.filter((c) => c.status === "scheduled");
  const pastClasses = classes.filter((c) => c.status === "ended" || c.status === "cancelled");
  const classById = new Map(classes.map((c) => [c.id, c]));
  const programById = new Map(state.programs.map((p) => [p.id, p]));
  const cohortById = new Map(state.cohorts.map((c) => [c.id, c]));
  const userById = new Map(state.users.map((u) => [u.id, u]));

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "upcoming", label: "Upcoming", count: upcomingClasses.length },
    { key: "live", label: "Live now", count: liveClasses.length },
    { key: "past", label: "Past classes", count: pastClasses.length },
    { key: "recordings", label: "Recordings", count: recordings.length },
  ];

  function ClassCard({ cls }: { cls: VirtualClassRow }) {
    const manager = canManageClass(cls);
    const isLive = cls.status === "live";
    const isScheduled = cls.status === "scheduled";
    const startMs = new Date(cls.scheduled_start).getTime();
    const overdue = isScheduled && startMs + cls.duration_minutes * 60_000 < Date.now();
    const busy = busyId === cls.id;
    const cohort = cohortById.get(cls.cohort_id);
    const program = programById.get(cls.program_id);
    const instructor = userById.get(cls.instructor_id);

    return (
      <article className={cn(panelClass, "flex min-w-0 flex-col gap-3 p-3 sm:p-5", isLive && "ring-2 ring-rose-300")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", STATUS_STYLE[cls.status])}>
                {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-600" aria-hidden="true" />}
                {STATUS_LABEL[cls.status] ?? cls.status}
              </span>
              {overdue && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">Not started</span>}
              {isLive && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">Inside AFRICA OF HOPE</span>}
            </div>
            <h3 className="mt-2 break-words text-base font-semibold text-slate-900 sm:text-lg">{cls.title}</h3>
            <p className="mt-0.5 text-sm text-slate-600">
              {program?.title ?? "Course"}{cohort ? ` · ${cohort.name}` : ""}{instructor ? ` · ${instructor.name}` : ""}
            </p>
            {cls.description && <p className="mt-2 whitespace-pre-line break-words text-sm text-slate-600">{cls.description}</p>}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0">
            {isScheduled && manager && (
              <>
                <Button size="sm" className="flex-1 bg-emerald-800 text-white hover:bg-emerald-700 sm:flex-none" disabled={busy} onClick={() => void startClass(cls)}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />} Start class
                </Button>
                <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => openEdit(cls)} disabled={busy}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button size="sm" variant="ghost" className="flex-1 text-rose-700 hover:bg-rose-50 hover:text-rose-800 sm:flex-none" onClick={() => void cancelClass(cls)} disabled={busy}>
                  <Trash2 className="h-3.5 w-3.5" /> Cancel
                </Button>
              </>
            )}
            {isScheduled && !manager && (
              <Button size="sm" variant="outline" disabled className="flex-1 border-slate-200 sm:flex-none">
                <CircleDashed className="h-3.5 w-3.5" /> Not live yet
              </Button>
            )}
            {isLive && (
              <Button size="sm" className="flex-1 bg-rose-600 text-white hover:bg-rose-700 sm:flex-none" disabled={busy} onClick={() => void joinClass(cls)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                {manager ? "Enter classroom" : "Join class now"}
              </Button>
            )}
            {cls.status === "ended" && manager && (
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => void syncRecordings(cls)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Sync recordings
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5 text-emerald-700" />
            {formatClassStart(cls.scheduled_start, cls.timezone)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-emerald-700" /> {cls.duration_minutes} min
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-emerald-700" /> {cls.allow_chat ? "Classroom chat on" : "Classroom chat off"}
          </span>
          {isScheduled && !manager && (
            <span className="text-slate-500">Join here when your instructor starts the class. You will get a notification.</span>
          )}
          {cls.status === "ended" && manager && (
            <span className="text-slate-500">Attendance is saved. Import the Zoho recording when it is ready.</span>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <SectionHeader
        title={isStudent ? "Virtual Classroom" : "Virtual Classroom"}
        subtitle={isStudent
          ? "Join live classes with your instructor and classmates without leaving your student portal."
          : "Schedule, start and manage live Zoho Meeting AV SDK classes for your courses and cohorts."}
        action={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => void refreshAll()} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            {canSchedule && (
              <Button className="flex-1 bg-emerald-800 hover:bg-emerald-700 sm:flex-none" onClick={openCreate} disabled={managerCohorts.length === 0}>
                <Plus className="h-4 w-4" /> Schedule class
              </Button>
            )}
          </div>
        }
      />

      {canSchedule && !loading && managerCohorts.length === 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 sm:p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold">No cohort is available yet</p>
              <p className="mt-1">
                Every live class needs a cohort. Ask an administrator to create a cohort and assign you as its teacher (or give you cohort management permission), then choose Schedule class.
              </p>
            </div>
          </div>
        </div>
      )}

      {status && !status.configured && canSchedule && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 sm:p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold">Zoho Meeting needs server credentials before a class can go live</p>
              <p className="mt-1 break-words">
                You can schedule classes now. Before pressing “Start class”, save these Supabase Edge Function secrets:{" "}
                <code className="rounded bg-white/70 px-1.5 py-0.5 text-xs break-all">{status.missing.join(", ")}</code>. Also add{" "}
                <code className="rounded bg-white/70 px-1.5 py-0.5 text-xs break-all">ZOHO_ORG_ID</code> (optional) and register this site domain in Zoho Meeting → Settings → Integration → SDK.
              </p>
            </div>
          </div>
        </div>
      )}

      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 sm:p-4">
          <p className="font-semibold">The Virtual Classroom database is not ready.</p>
          <p className="mt-1">Ask an administrator to apply the latest database migration. Detail: {loadError}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:overflow-x-auto sm:pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Virtual classroom sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "inline-flex h-10 min-w-0 items-center justify-between gap-1.5 rounded-xl px-2 text-[13px] font-semibold transition sm:shrink-0 sm:justify-start sm:gap-2 sm:px-3.5 sm:text-sm",
              tab === t.key ? "bg-emerald-800 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
            )}
          >
            <span className="whitespace-nowrap">{t.label}</span>
            <span className={cn("rounded-full px-1.5 py-0.5 text-[10px]", tab === t.key ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>{t.count}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid place-items-center py-14"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" aria-label="Loading classes" /></div>
      ) : tab === "upcoming" ? (
        upcomingClasses.length === 0 ? (
          <EmptyState
            icon={CalendarPlus}
            title="No upcoming live classes"
            hint={canSchedule ? "Choose Schedule class to create one for an assigned course and cohort." : "When your instructor schedules a class, it appears here and you get a notification."}
          />
        ) : (
          <div className="space-y-3">{upcomingClasses.map((cls) => <ClassCard key={cls.id} cls={cls} />)}</div>
        )
      ) : tab === "live" ? (
        liveClasses.length === 0 ? (
          <EmptyState icon={Video} title="No class is live right now" hint="A class appears here the moment your instructor starts it. You will also get a notification." />
        ) : (
          <div className="space-y-3">{liveClasses.map((cls) => <ClassCard key={cls.id} cls={cls} />)}</div>
        )
      ) : tab === "past" ? (
        pastClasses.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No past classes yet" hint="Classes you have finished or cancelled will appear here." />
        ) : (
          <div className="space-y-3">{pastClasses.map((cls) => <ClassCard key={cls.id} cls={cls} />)}</div>
        )
      ) : recordings.length === 0 ? (
        <EmptyState
          icon={Film}
          title="No recordings available"
          hint={isStudent
            ? "Your instructor can share a class recording after Zoho finishes processing it. It will appear here and you will get a notification."
            : "End a class, then choose Sync recordings on the Past classes tab to import it from Zoho. You control whether students can watch it."}
        />
      ) : (
        <div className="space-y-3">
          {recordings.map((rec) => {
            const cls = classById.get(rec.class_id);
            const manager = cls ? canManageClass(cls) : false;
            const busy = busyId === rec.id || loadingRecording === rec.id;
            return (
              <article key={rec.id} className={cn(panelClass, "flex min-w-0 flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-5")}>
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
                    <Film className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="break-words text-sm font-semibold text-slate-900 sm:text-base">{cls?.title ?? (rec.topic || "Class recording")}</h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {formatRecordingDate(rec.recorded_at)} · {formatDuration(rec.duration_seconds)}
                      {rec.file_size ? ` · ${rec.file_size}` : ""}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {manager ? (
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", rec.visible_to_students ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600")}>
                          {rec.visible_to_students ? "Visible to enrolled students" : "Instructor access only"}
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">Shared with you</span>
                      )}
                      <span className="text-[11px] text-slate-500">Zoho Meeting recording</span>
                    </div>
                  </div>
                </div>
                <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto">
                  <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => void watchRecording(rec)}>
                    {loadingRecording === rec.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />} Watch recording
                  </Button>
                  {manager && (
                    <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => void toggleRecordingVisibility(rec)}>
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : rec.visible_to_students ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {rec.visible_to_students ? "Hide from students" : "Share with students"}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Schedule / edit class */}
      <Dialog open={formOpen} onOpenChange={(open) => { if (!open && !saving) { setFormOpen(false); setEditing(null); } }}>
        <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] grid-cols-1 overflow-x-hidden overflow-y-auto p-4 sm:max-w-[min(36rem,calc(100%-1.5rem))] sm:p-6">
          <DialogHeader className="min-w-0">
            <DialogTitle>{editing ? "Edit live class" : "Schedule a live class"}</DialogTitle>
            <DialogDescription>
              The class is saved in Supabase for your course and cohort. Enrolled students get a notification and a reminder before it starts.
            </DialogDescription>
          </DialogHeader>
          <form className="min-w-0 space-y-4" onSubmit={(e) => { e.preventDefault(); void saveClass(); }}>
            {formError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{formError}</p>}
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="vc-course">Course</Label>
                <Select value={form.courseId} onValueChange={chooseCourse} disabled={!!editing}>
                  <SelectTrigger id="vc-course" className="w-full min-w-0"><SelectValue placeholder="Select course" /></SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-1.5rem)]">
                    {formCourses.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="vc-cohort">Cohort</Label>
                <Select value={form.cohortId} onValueChange={(v) => { setForm((f) => ({ ...f, cohortId: v })); }} disabled={!!editing}>
                  <SelectTrigger id="vc-cohort" className="w-full min-w-0"><SelectValue placeholder="Select cohort" /></SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-1.5rem)]">
                    {formCohorts.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="vc-title">Class title</Label>
              <Input id="vc-title" value={form.title} maxLength={200} placeholder="e.g. Patient assessment live workshop" onChange={(e) => { const value = e.currentTarget.value; setForm((f) => ({ ...f, title: value })); }} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="vc-desc">Description (optional)</Label>
              <Textarea id="vc-desc" value={form.description} maxLength={2000} rows={2} placeholder="What students should prepare or bring to the live class." onChange={(e) => { const value = e.currentTarget.value; setForm((f) => ({ ...f, description: value })); }} />
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="vc-start">Date and start time</Label>
                <Input id="vc-start" type="datetime-local" className="min-w-0" value={form.startLocal} onChange={(e) => { const value = e.currentTarget.value; setForm((f) => ({ ...f, startLocal: value })); }} />
                <p className="text-[11px] text-slate-500">Saved in your device time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Monrovia"}.</p>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="vc-duration">Duration (minutes)</Label>
                <Input id="vc-duration" type="number" min={5} max={480} value={form.duration} onChange={(e) => { const value = e.currentTarget.value; setForm((f) => ({ ...f, duration: value })); }} />
              </div>
            </div>
            <label className="flex min-w-0 items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700" checked={form.allowChat} onChange={(e) => { const checked = e.currentTarget.checked; setForm((f) => ({ ...f, allowChat: checked })); }} />
              <span className="min-w-0">
                <span className="block font-medium text-slate-800">Allow classroom chat</span>
                <span className="block text-xs text-slate-500">Students and the instructor can send text messages during the live class. Chat uses Supabase Realtime.</span>
              </span>
            </label>
            <DialogFooter className="min-w-0">
              <Button type="button" variant="outline" disabled={saving} onClick={() => { setFormOpen(false); setEditing(null); }}>Cancel</Button>
              <Button type="submit" disabled={saving} className="bg-emerald-800 hover:bg-emerald-700">
                {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : editing ? "Save changes" : "Schedule class"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Recording playback inside the portal */}
      <Dialog open={!!playing} onOpenChange={(open) => { if (!open) setPlaying(null); }}>
        <DialogContent className="max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] grid-cols-1 overflow-x-hidden overflow-y-auto p-4 sm:max-w-[min(56rem,calc(100%-1.5rem))] sm:p-6">
          <DialogHeader className="min-w-0">
            <DialogTitle>{playing ? (classById.get(playing.recording.class_id)?.title ?? playing.recording.topic ?? "Class recording") : "Class recording"}</DialogTitle>
            <DialogDescription>Zoho Meeting recording · {playing ? formatDuration(playing.recording.duration_seconds) : ""}</DialogDescription>
          </DialogHeader>
          {playing && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-black">
                <iframe
                  src={playing.url}
                  title="Class recording playback"
                  className="h-[50dvh] min-h-[200px] w-full border-0 bg-black sm:min-h-[320px]"
                  allow="autoplay; fullscreen; picture-in-picture; clipboard-write"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
              <p className="text-xs text-slate-500">
                Playback is provided by Zoho Meeting. If the player does not load in this window,{" "}
                <a href={playing.url} target="_blank" rel="noreferrer" className="font-semibold text-emerald-800 underline">open the recording in a new tab</a>.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

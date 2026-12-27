import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Clock, Info, Loader2, LogOut, MessageSquare, PhoneOff, RefreshCw,
  Send, ShieldCheck, Users, Video, WifiOff,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { supabase } from "@/aoh/integrations/supabase/client";
import {
  ClassroomError, classroomApi, classroomErrorMessage,
  type VirtualAttendanceRow, type VirtualChatRow, type VirtualClassRow,
} from "@/aoh/lib/virtualClassroom";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import BrandLockup from "@/aoh/components/brand/BrandLockup";
import { cn } from "@/aoh/lib/utils";

export interface ClassroomSession {
  classRow: VirtualClassRow;
  embed_url: string;
  role: "instructor" | "student";
}

type PanelTab = "people" | "chat" | "attendance" | "info";

function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function fmtMinutes(seconds: number): string {
  const mins = Math.floor(Math.max(0, seconds) / 60);
  if (mins < 1) return "< 1 min";
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function nameFor(users: { id: string; name: string; role?: string }[], id: string): string {
  const user = users.find((u) => u.id === id);
  return user?.name || "Participant";
}

export default function ClassroomRoom({
  session,
  onExit,
  onEnded,
}: {
  session: ClassroomSession;
  onExit: () => void;
  onEnded: () => void;
}) {
  const { state, currentUser } = useApp();
  const cls = session.classRow;
  const isInstructor = session.role === "instructor";

  const [embedUrl, setEmbedUrl] = useState(session.embed_url);
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);
  const [connectionNotice, setConnectionNotice] = useState("");
  const [ended, setEnded] = useState(false);
  const [ending, setEnding] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const [panel, setPanel] = useState<PanelTab>("people");
  const [participants, setParticipants] = useState<VirtualAttendanceRow[]>([]);
  const [messages, setMessages] = useState<VirtualChatRow[]>([]);
  const [messageInput, setMessageInput] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const chatEndRef = useRef<HTMLDivElement>(null);

  const course = state.programs.find((p) => p.id === cls.program_id);
  const cohort = state.cohorts.find((c) => c.id === cls.cohort_id);
  const instructor = state.users.find((u) => u.id === cls.instructor_id);
  const activePanel = cls.allow_chat ? panel : panel === "chat" ? "people" : panel;

  const startedMs = cls.started_at ? new Date(cls.started_at).getTime() : Date.now();
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const scheduledEndMs = startedMs + cls.duration_minutes * 60_000;

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadAttendance = useCallback(async () => {
    const { data, error } = await supabase
      .from("virtual_class_attendance")
      .select("id, class_id, user_id, role, status, first_joined_at, last_seen_at, last_left_at, total_seconds, join_count")
      .eq("class_id", cls.id)
      .order("first_joined_at", { ascending: true });
    if (!error) setParticipants((data ?? []) as VirtualAttendanceRow[]);
  }, [cls.id]);

  const loadMessages = useCallback(async () => {
    const { data, error } = await supabase
      .from("virtual_class_messages")
      .select("id, class_id, sender_id, body, created_at")
      .eq("class_id", cls.id)
      .order("created_at", { ascending: true })
      .limit(200);
    if (!error) setMessages((data ?? []) as VirtualChatRow[]);
  }, [cls.id]);

  useEffect(() => {
    void loadAttendance();
    void loadMessages();
  }, [loadAttendance, loadMessages]);

  // Realtime: enrollment/attendance changes and classroom chat.
  useEffect(() => {
    const channel = supabase
      .channel(`classroom-live-${cls.id}-${currentUser?.id ?? "guest"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "virtual_class_attendance", filter: `class_id=eq.${cls.id}` },
        () => { void loadAttendance(); },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "virtual_class_messages", filter: `class_id=eq.${cls.id}` },
        (payload) => {
          const row = payload.new as VirtualChatRow;
          if (!row?.id) return;
          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
        },
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [cls.id, currentUser?.id, loadAttendance]);

  useEffect(() => {
    if (activePanel === "chat") chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, activePanel]);

  // Heartbeat keeps classroom attendance current and detects an ended class.
  useEffect(() => {
    if (ended) return;
    let alive = true;
    const beat = async () => {
      try {
        const res = await classroomApi.heartbeat(cls.id);
        if (!alive) return;
        setConnectionNotice("");
        if (res.ended) setEnded(true);
      } catch (err) {
        if (!alive) return;
        if (err instanceof ClassroomError && (err.status === 401 || err.status === 403 || err.status === 404)) {
          setConnectionNotice(classroomErrorMessage(err));
        } else {
          setConnectionNotice("Connection interrupted. Retrying…");
        }
      }
    };
    void beat();
    const timer = window.setInterval(() => { void beat(); }, 45_000);
    const onOnline = () => { void beat(); };
    window.addEventListener("online", onOnline);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
      void classroomApi.leaveClass(cls.id).catch(() => undefined);
    };
  }, [cls.id, ended]);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = messageInput.trim();
    if (!text || sendingMessage || !currentUser) return;
    if (!cls.allow_chat) {
      toast.error("Chat is turned off for this class.");
      return;
    }
    setSendingMessage(true);
    const { data, error } = await supabase
      .from("virtual_class_messages")
      .insert({ class_id: cls.id, sender_id: currentUser.id, body: text.slice(0, 1000) })
      .select("id, class_id, sender_id, body, created_at")
      .single();
    setSendingMessage(false);
    if (error) {
      toast.error("Message was not sent. " + error.message);
      return;
    }
    if (data) {
      const row = data as VirtualChatRow;
      setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
    }
    setMessageInput("");
  }

  async function reconnect() {
    if (reconnecting) return;
    setReconnecting(true);
    setConnectionNotice("");
    try {
      const res = await classroomApi.joinClass(cls.id);
      setEmbedUrl(res.embed_url);
      setIframeLoading(true);
      setIframeKey((k) => k + 1);
      toast.success("Reconnected to the classroom.");
    } catch (err) {
      if (err instanceof ClassroomError && (err.status === 410 || err.code === "class_ended" || err.code === "class_cancelled")) {
        setEnded(true);
      } else {
        toast.error(classroomErrorMessage(err));
      }
    } finally {
      setReconnecting(false);
    }
  }

  async function leave() {
    if (leaving || ending) return;
    setLeaving(true);
    try { await classroomApi.leaveClass(cls.id); } catch { /* leave is best-effort */ }
    setLeaving(false);
    onExit();
  }

  async function endClass() {
    if (ending) return;
    const ok = window.confirm(
      "End this class for all participants? The Zoho session closes, attendance is saved, and students can no longer join.",
    );
    if (!ok) return;
    setEnding(true);
    try {
      const res = await classroomApi.endClass(cls.id);
      toast.success(`Class ended. Attendance saved for ${res.attendance_saved} student${res.attendance_saved === 1 ? "" : "s"}.`);
      onEnded();
    } catch (err) {
      toast.error(classroomErrorMessage(err));
      setEnding(false);
    }
  }

  const activeCount = useMemo(
    () => participants.filter((p) => !p.last_left_at).length,
    [participants],
  );

  const participantsSorted = useMemo(() => {
    return [...participants].sort((a, b) => {
      if (Boolean(a.last_left_at) !== Boolean(b.last_left_at)) return a.last_left_at ? 1 : -1;
      if (a.role !== b.role) return a.role === "instructor" ? -1 : 1;
      return a.first_joined_at.localeCompare(b.first_joined_at);
    });
  }, [participants]);

  const panelTabs: { key: PanelTab; label: string; icon: typeof Users }[] = [
    { key: "people", label: "People", icon: Users },
    ...(cls.allow_chat ? [{ key: "chat" as PanelTab, label: "Chat", icon: MessageSquare }] : []),
    { key: "attendance", label: "Attendance", icon: ShieldCheck },
    { key: "info", label: "Class", icon: Info },
  ];

  return (
    <div className="min-w-0 space-y-3 sm:space-y-4">
      <section className="portal-on-dark overflow-hidden rounded-2xl border border-emerald-900/20 bg-gradient-to-r from-[#042417] via-[#06351f] to-[#0b4a2c] text-white shadow-lg shadow-emerald-950/10 sm:rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLockup
              logoUrl={state.websiteSettings.logos?.portal || state.websiteSettings.logoUrl}
              academyName={state.websiteSettings.academyName || state.settings.academyName}
              displayName="AFRICA OF HOPE"
              size="sm"
              showTagline={false}
              tone="dark"
              className="min-w-0"
              nameClassName="text-[11px] tracking-[0.16em] sm:text-xs"
            />
            <span className="hidden h-6 w-px bg-white/15 sm:block" aria-hidden="true" />
            <span className="hidden text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37] sm:block">
              Virtual Classroom
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ring-1",
                ended
                  ? "bg-slate-500/25 text-slate-200 ring-slate-300/30"
                  : "bg-rose-500/20 text-rose-100 ring-rose-300/30",
              )}
            >
              {!ended && <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" aria-hidden="true" />}
              {ended ? "Ended" : "Live"}
            </span>
            {!ended && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 text-xs font-semibold tabular-nums text-white ring-1 ring-white/10">
                <Clock className="h-3.5 w-3.5 text-[#D4AF37]" /> {fmtClock(elapsedSeconds)}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 px-3 py-3 sm:gap-4 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 className="break-words text-lg font-semibold tracking-tight sm:text-xl md:text-2xl">{cls.title}</h2>
            <p className="mt-1 break-words text-sm text-emerald-100/85">
              {course?.title ?? "Course"}{cohort ? ` · ${cohort.name}` : ""}{instructor ? ` · ${instructor.name}` : ""}
            </p>
            <p className="mt-1 text-xs text-emerald-200/70">
              {new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(cls.scheduled_start))}
              {" · "}{cls.duration_minutes} min planned
              {!ended && elapsedSeconds * 1000 > (scheduledEndMs - startedMs) ? " · over planned time" : ""}
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="w-full border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white min-[420px]:w-auto min-[420px]:flex-1 sm:flex-none"
              onClick={() => void leave()}
              disabled={leaving || ending}
            >
              {leaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
              Leave classroom
            </Button>
            {isInstructor && (
              <Button
                size="sm"
                className="w-full bg-rose-600 text-white hover:bg-rose-700 min-[420px]:w-auto min-[420px]:flex-1 sm:flex-none"
                onClick={() => void endClass()}
                disabled={ending || leaving}
              >
                {ending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOff className="h-4 w-4" />}
                {ending ? "Ending…" : "End class for all"}
              </Button>
            )}
          </div>
        </div>
      </section>

      {connectionNotice && !ended && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 sm:gap-3 sm:px-4 sm:py-3">
          <span className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" /> {connectionNotice}
          </span>
          <Button size="sm" variant="outline" onClick={() => void reconnect()} disabled={reconnecting}>
            {reconnecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Reconnect
          </Button>
        </div>
      )}

      <div className="grid min-w-0 gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-emerald-900/15 bg-[#031b12] shadow-sm sm:rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5 text-white sm:px-4">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-100/80">
              <Video className="h-4 w-4 text-[#D4AF37]" /> Main classroom
            </p>
            <button
              type="button"
              onClick={() => void reconnect()}
              disabled={reconnecting || ended}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-100/80 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", reconnecting && "animate-spin")} /> Reload room
            </button>
          </div>
          <div className="relative h-[55dvh] min-h-[260px] w-full bg-black sm:h-[58dvh] sm:min-h-[380px] md:min-h-[420px] lg:h-[62dvh] xl:h-[calc(100dvh-300px)] xl:max-h-[820px] xl:min-h-[560px] 2xl:max-h-[900px]">
            {!ended ? (
              <>
                <iframe
                  key={iframeKey}
                  src={embedUrl}
                  title={`${cls.title} — AFRICA OF HOPE Virtual Classroom`}
                  className="h-full w-full border-0 bg-black"
                  allow="camera; microphone; display-capture; fullscreen; autoplay; clipboard-read; clipboard-write; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => setIframeLoading(false)}
                />
                {iframeLoading && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#031b12] text-center text-emerald-50">
                    <div className="px-4">
                      <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#D4AF37]" />
                      <p className="mt-3 text-sm font-medium">Connecting to the Zoho classroom…</p>
                      <p className="mt-1 text-xs text-emerald-100/70">Allow camera and microphone when your browser asks.</p>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="grid h-full place-items-center bg-[#031b12] p-6 text-center text-white">
                <div className="max-w-md">
                  <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white/10">
                    <AlertTriangle className="h-7 w-7 text-[#D4AF37]" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">This class has ended</h3>
                  <p className="mt-2 text-sm text-emerald-100/75">
                    The live classroom is closed. Your attendance has been recorded. Check the class list for recordings or the next scheduled class.
                  </p>
                  <Button className="mt-5 bg-[#D4AF37] text-emerald-950 hover:bg-[#c29f2e]" onClick={onExit}>
                    Back to classes
                  </Button>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-3 py-2.5 text-[11px] text-emerald-100/70 sm:px-4">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              Audio, video, screen sharing, participants and recording controls are inside the official Zoho classroom toolbar.
            </span>
            {iframeLoading && !ended && <span>Loading Zoho AV SDK session…</span>}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm sm:rounded-3xl">
          <div className="grid shrink-0 grid-cols-2 gap-1 border-b border-slate-100 p-1.5 min-[420px]:grid-cols-4 sm:flex sm:flex-wrap sm:p-2" role="tablist" aria-label="Classroom panels">
            {panelTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activePanel === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPanel(tab.key)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold transition sm:px-2.5 sm:py-2",
                    active ? "bg-emerald-800 text-white" : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                  {tab.key === "people" && (
                    <span className={cn("rounded-full px-1.5 py-0.5 text-[10px]", active ? "bg-white/20" : "bg-slate-200 text-slate-700")}>
                      {participants.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activePanel === "people" && (
            <div className="min-h-[220px] flex-1 overflow-y-auto p-2.5 sm:min-h-[260px] sm:p-3">
              <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Participants ({participants.length}) · {activeCount} in class
              </p>
              {participantsSorted.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Waiting for participants to join…</p>
              ) : (
                <ul className="space-y-2">
                  {participantsSorted.map((p) => {
                    const inClass = !p.last_left_at;
                    return (
                      <li key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                        <span className={cn("relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold", p.role === "instructor" ? "bg-emerald-800 text-white" : "bg-white text-emerald-800 ring-1 ring-emerald-900/10")}>
                          {nameFor(state.users, p.user_id).split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase() || "P"}
                          <span className={cn("absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white", inClass ? "bg-emerald-500" : "bg-slate-300")} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {nameFor(state.users, p.user_id)}
                            {p.user_id === currentUser?.id ? " (you)" : ""}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {p.role === "instructor" ? "Instructor" : "Student"} · {inClass ? "In class" : `Left ${fmtTime(p.last_left_at)}`} · {fmtMinutes(p.total_seconds)}
                          </p>
                        </div>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", p.status === "Present" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>
                          {p.status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {isInstructor && (
                <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-900">
                  Host controls such as mute, lock meeting and invite are in the Zoho toolbar inside the main classroom.
                </p>
              )}
            </div>
          )}

          {activePanel === "chat" && cls.allow_chat && (
            <div className="flex min-h-[220px] flex-1 flex-col overflow-hidden sm:min-h-[260px]">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                {messages.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No messages yet. Say hello to the class.</p>
                ) : (
                  messages.map((m) => {
                    const mine = m.sender_id === currentUser?.id;
                    const sender = state.users.find((u) => u.id === m.sender_id);
                    return (
                      <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
                        <p className="mb-1 px-1 text-[10px] font-semibold text-slate-500">
                          {mine ? "You" : (sender?.name || "Participant")} · {fmtTime(m.created_at)}
                        </p>
                        <p className={cn("max-w-[92%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm", mine ? "rounded-br-md bg-emerald-800 text-white" : "rounded-bl-md bg-slate-100 text-slate-800")}>
                          {m.body}
                        </p>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={(e) => void sendMessage(e)} className="flex shrink-0 gap-2 border-t border-slate-100 p-2.5 sm:p-3">
                <Input
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.currentTarget.value)}
                  maxLength={1000}
                  placeholder="Write a message…"
                  aria-label="Classroom chat message"
                  className="min-w-0 flex-1"
                />
                <Button type="submit" size="icon" disabled={sendingMessage || !messageInput.trim()} aria-label="Send message" className="bg-emerald-800 hover:bg-emerald-700">
                  {sendingMessage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </form>
            </div>
          )}

          {activePanel === "attendance" && (
            <div className="min-h-[220px] flex-1 overflow-y-auto p-2.5 sm:min-h-[260px] sm:p-3">
              <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Attendance in this class</p>
              {participantsSorted.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No attendance has been recorded yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-100">
                  <table className="w-full min-w-[300px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Participant</th>
                        <th className="px-2 py-2 font-semibold">Status</th>
                        <th className="px-2 py-2 font-semibold">Joined</th>
                        <th className="px-3 py-2 font-semibold">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {participantsSorted.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {nameFor(state.users, p.user_id)}{p.user_id === currentUser?.id ? " (you)" : ""}
                          </td>
                          <td className="px-2 py-2">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", p.status === "Present" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>{p.status}</span>
                          </td>
                          <td className="px-2 py-2 text-slate-500">{fmtTime(p.first_joined_at)}</td>
                          <td className="px-3 py-2 text-slate-600">{fmtMinutes(p.total_seconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                When the instructor ends the class, student attendance is also saved to the school attendance register (Present or Late). Existing register entries are not overwritten.
              </p>
            </div>
          )}

          {activePanel === "info" && (
            <div className="min-h-[220px] flex-1 space-y-3 overflow-y-auto p-3 text-sm sm:min-h-[260px] sm:p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Class</p>
                <p className="mt-1 font-semibold text-slate-900">{cls.title}</p>
                {cls.description && <p className="mt-1 whitespace-pre-line text-slate-600">{cls.description}</p>}
              </div>
              <dl className="grid grid-cols-1 gap-2 text-xs min-[420px]:grid-cols-2">
                <div className="min-w-0 rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Course</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{course?.title ?? "Course"}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Cohort</dt>
                  <dd className="mt-0.5 break-words font-medium text-slate-800">{cohort?.name ?? "Cohort"}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Instructor</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{instructor?.name ?? "Instructor"}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Planned duration</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{cls.duration_minutes} minutes</dd>
                </div>
              </dl>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3 text-xs leading-relaxed text-emerald-950">
                <p className="font-semibold">Recording</p>
                <p className="mt-1">
                  Recording controls and live recording status are in the Zoho toolbar. {isInstructor
                    ? "After the class ends, open the class in Virtual Classroom and choose Sync recordings to import recording metadata and choose student access."
                    : "Recordings appear here only after your instructor makes them available."}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 text-xs leading-relaxed text-slate-600">
                <p className="font-semibold text-slate-800">Trouble with audio or video?</p>
                <p className="mt-1">Allow microphone and camera in your browser, check your device settings, then use Reload room or Reconnect. Your instructor can also re-share the screen from inside Zoho.</p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

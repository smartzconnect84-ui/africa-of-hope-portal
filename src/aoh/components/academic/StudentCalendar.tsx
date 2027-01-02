import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BellPlus, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileQuestion, FileText, Flag, GraduationCap, Megaphone, Trash2, Video } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { academicApi, type ClassSession, type LearningUnit } from "@/aoh/lib/academics";
import { useRealtimeRefresh } from "@/aoh/lib/useRealtimeRefresh";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

interface Reminder { id: string; title: string; date: string; note: string; }
type EventKind = "Class" | "Lesson due" | "Release" | "Assignment" | "Quiz" | "Term" | "Announcement" | "Reminder";
interface CalEvent { key: string; date: string; time: string; title: string; kind: EventKind; detail: string; }

const REMINDER_KEY = "aoh-calendar-reminders-v1";
const KINDS: EventKind[] = ["Class", "Lesson due", "Release", "Assignment", "Quiz", "Term", "Announcement", "Reminder"];
const KIND_LABEL: Record<EventKind, string> = {
  Class: "Classes", "Lesson due": "Lesson deadlines", Release: "Releases", Assignment: "Assignments",
  Quiz: "Quizzes", Term: "Term dates", Announcement: "Announcements", Reminder: "Reminders",
};
const KIND_STYLE: Record<EventKind, string> = {
  Class: "bg-emerald-100 text-emerald-700 border-emerald-200",
  "Lesson due": "bg-sky-100 text-sky-700 border-sky-200",
  Release: "bg-teal-50 text-teal-700 border-teal-200",
  Assignment: "bg-amber-100 text-amber-800 border-amber-200",
  Quiz: "bg-rose-50 text-rose-700 border-rose-200",
  Term: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Announcement: "bg-violet-100 text-violet-700 border-violet-200",
  Reminder: "bg-slate-100 text-slate-700 border-slate-200",
};
const KIND_DOT: Record<EventKind, string> = {
  Class: "bg-emerald-500", "Lesson due": "bg-sky-500", Release: "bg-teal-500", Assignment: "bg-amber-500",
  Quiz: "bg-rose-500", Term: "bg-indigo-500", Announcement: "bg-violet-500", Reminder: "bg-slate-400",
};

function loadReminders(): Reminder[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(REMINDER_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((r): r is Reminder => typeof r === "object" && r !== null) : [];
  } catch { return []; }
}

// Date-only fields and class times are local wall-clock values. Convert actual
// timestamps (lesson deadlines) to the same local representation before grouping.
function localDateTime(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

/** Parse a date or timestamp to local "YYYY-MM-DDTHH:mm" (date-only values default to the given time). */
function toLocalParts(value: string | null | undefined, defaultTime = "08:00"): { date: string; time: string } | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { date: text, time: defaultTime };
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  const local = localDateTime(parsed);
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad2 = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function buildIcs(events: CalEvent[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Africa of Hope//Student Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:AFRICA OF HOPE — My study calendar"];
  for (const e of events) {
    const dt = `${e.date.replace(/-/g, "")}T${e.time.replace(":", "")}00`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.key.replace(/[^a-zA-Z0-9_-]/g, "-")}@africaofhope`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dt}`,
      `SUMMARY:${icsEscape(e.title)}`,
      `DESCRIPTION:${icsEscape(`${e.kind} — ${e.detail}`)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/** F7: one consolidated calendar — classes, lesson deadlines and release dates, assignment deadlines, quiz windows, cohort term dates, announcements and personal reminders; month grid + agenda + ICS export. */
export default function StudentCalendar() {
  const { state, currentUser } = useApp();
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [units, setUnits] = useState<LearningUnit[]>([]);
  const [quizzes, setQuizzes] = useState<{ id: string; title: string; opens_at: string | null; closes_at: string | null }[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>(loadReminders);
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState<"month" | "agenda">("month");
  const [cursor, setCursor] = useState(() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth() }; });
  const [selectedDay, setSelectedDay] = useState<string>(() => { const n = new Date(); return ymd(n.getFullYear(), n.getMonth(), n.getDate()); });
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [now, setNow] = useState(() => localDateTime(new Date()));
  const [liveTick, setLiveTick] = useState(0);
  const todayStr = now.slice(0, 10);

  useRealtimeRefresh(
    "student-calendar",
    ["class_sessions", "learning_units", "quizzes"],
    () => setLiveTick((v) => v + 1),
    !!currentUser,
  );

  useEffect(() => {
    const tick = () => setNow(localDateTime(new Date()));
    const timer = window.setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
  }, []);

  useEffect(() => { try { localStorage.setItem(REMINDER_KEY, JSON.stringify(reminders)); } catch { /* storage unavailable */ } }, [reminders]);

  const accessKey = currentUser ? `${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}` : "";
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!currentUser) return;
      try {
        const [s, u, q] = await Promise.all([
          academicApi.sessions(currentUser.cohortIds).catch(() => [] as ClassSession[]),
          academicApi.units(currentUser.programIds, currentUser.cohortIds).catch(() => [] as LearningUnit[]),
          academicApi.scheduledQuizzes(currentUser.programIds, currentUser.cohortIds).catch(() => []),
        ]);
        if (!cancelled) { setSessions(s); setUnits(u); setQuizzes(q); }
      } catch { /* calendar still shows assignments + reminders */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, accessKey, liveTick]);

  const myCohorts = useMemo(
    () => (currentUser ? state.cohorts.filter((c) => currentUser.cohortIds.includes(c.id)) : []),
    [state.cohorts, currentUser],
  );

  const allEvents = useMemo<CalEvent[]>(() => {
    const list: CalEvent[] = [];
    for (const s of sessions) {
      list.push({ key: `session-${s.id}`, date: s.session_date, time: s.starts_at.slice(0, 5), title: s.title, kind: "Class", detail: `${s.starts_at.slice(0, 5)}–${s.ends_at.slice(0, 5)} · ${s.room || "Room TBA"}${s.attendance_required ? " · attendance required" : ""}` });
    }
    for (const u of units) {
      const due = toLocalParts(u.due_at);
      if (due) list.push({ key: `unit-due-${u.id}`, date: due.date, time: due.time, title: u.title, kind: "Lesson due", detail: `${u.unit_type} deadline` });
      const release = toLocalParts(u.available_from);
      if (release) list.push({ key: `unit-open-${u.id}`, date: release.date, time: release.time, title: `Opens: ${u.title}`, kind: "Release", detail: `${u.unit_type} becomes available` });
    }
    const myAssignments = state.assignments.filter((a) => !!currentUser?.cohortIds.includes(a.cohortId));
    for (const a of myAssignments) {
      list.push({ key: `assign-${a.id}`, date: a.dueDate, time: "23:59", title: a.title, kind: "Assignment", detail: `${a.assignmentType === "group" ? "Group project" : "Individual work"} · ${a.maxMarks} marks` });
    }
    for (const q of quizzes) {
      const opens = toLocalParts(q.opens_at);
      const closes = toLocalParts(q.closes_at);
      if (opens) list.push({ key: `quiz-open-${q.id}`, date: opens.date, time: opens.time, title: `Quiz opens: ${q.title}`, kind: "Quiz", detail: closes ? `Window closes ${closes.date} ${closes.time}` : "Check the quiz page for the closing time" });
      if (closes) list.push({ key: `quiz-close-${q.id}`, date: closes.date, time: closes.time, title: `Quiz closes: ${q.title}`, kind: "Quiz", detail: opens ? `Opened ${opens.date} ${opens.time}` : "Last chance to submit" });
    }
    for (const c of myCohorts) {
      const start = toLocalParts(c.startDate);
      if (start) list.push({ key: `cohort-start-${c.id}`, date: start.date, time: start.time, title: `${c.name} starts`, kind: "Term", detail: c.room ? `Room ${c.room}` : "Cohort start date" });
      const end = toLocalParts(c.endDate);
      if (end) list.push({ key: `cohort-end-${c.id}`, date: end.date, time: end.time, title: `${c.name} ends`, kind: "Term", detail: "Cohort end date" });
    }
    for (const a of state.announcements) {
      if (a.status === "draft" || a.status === "scheduled") continue;
      if (a.audience && a.audience !== "public" && a.audience !== "all" && a.audience !== "students") continue;
      const day = toLocalParts(a.publishedAt || a.date, "09:00");
      if (day) list.push({ key: `ann-${a.id}`, date: day.date, time: day.time, title: a.title, kind: "Announcement", detail: (a.body || "School announcement").replace(/\s+/g, " ").slice(0, 140) });
    }
    for (const r of reminders) {
      list.push({ key: `rem-${r.id}`, date: r.date, time: "08:00", title: r.title, kind: "Reminder", detail: r.note || "Personal reminder" });
    }
    list.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
    return list;
  }, [sessions, units, quizzes, state.assignments, state.announcements, myCohorts, reminders, currentUser]);

  const events = useMemo(() => (filter === "all" ? allEvents : allEvents.filter((e) => e.kind === filter)), [allEvents, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const e of events) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return [...map.entries()];
  }, [events]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const e of events) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [events]);

  const upcoming = events.filter((e) => `${e.date}T${e.time}` >= now);
  const dayEvents = eventsByDay.get(selectedDay) ?? [];

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const total = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const dayNum = i - startOffset + 1;
      const d = new Date(cursor.year, cursor.month, dayNum);
      const key = ymd(d.getFullYear(), d.getMonth(), d.getDate());
      return { key, day: d.getDate(), inMonth: dayNum >= 1 && dayNum <= daysInMonth };
    });
  }, [cursor]);

  const shiftMonth = (delta: number) => {
    setCursor((c) => {
      const d = new Date(c.year, c.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const goToday = () => {
    const n = new Date();
    setCursor({ year: n.getFullYear(), month: n.getMonth() });
    setSelectedDay(ymd(n.getFullYear(), n.getMonth(), n.getDate()));
  };

  const kindIcon = (kind: EventKind) => kind === "Class" ? Video : kind === "Lesson due" ? FileText : kind === "Assignment" ? ClipboardCheck : kind === "Quiz" ? FileQuestion : kind === "Term" ? Flag : kind === "Announcement" ? Megaphone : kind === "Release" ? CalendarRange : BellPlus;

  const addReminder = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    setReminders((prev) => [...prev, { id: `rem-${Date.now()}`, title: title.trim(), date, note: note.trim() }]);
    setTitle(""); setDate(""); setNote(""); setShowForm(false);
    setSelectedDay(date);
  };

  const shareWhatsApp = (event: CalEvent) => {
    const text = encodeURIComponent(`Reminder: ${event.title} on ${event.date} at ${event.time}. ${event.detail}`);
    window.open(`https://wa.me/?text=${text}`, "blank", "noopener");
  };

  const downloadIcs = () => {
    if (events.length === 0) { return; }
    const blob = new Blob([buildIcs(events)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "africa-of-hope-calendar.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const renderEvent = (event: CalEvent) => {
    const Icon = kindIcon(event.kind);
    const past = `${event.date}T${event.time}` < now;
    return (
      <div key={event.key} className={cn("flex items-start gap-3 rounded-xl border p-3", past ? "border-slate-100 bg-slate-50/60 opacity-70" : "border-slate-200 bg-white")}>
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border", KIND_STYLE[event.kind])}><Icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{event.title}</p>
          <p className="text-xs text-slate-500">{event.time} · {event.kind} · {event.detail}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button size="sm" variant="outline" onClick={() => shareWhatsApp(event)}>WhatsApp</Button>
          {event.kind === "Reminder" && (
            <Button size="sm" variant="ghost" aria-label="Delete reminder" onClick={() => setReminders((prev) => prev.filter((r) => `rem-${r.id}` !== event.key))}><Trash2 className="h-4 w-4 text-rose-600" /></Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
      <div className={cn(panelClass, "h-fit min-w-0 p-5")}>
        <SectionHeader title="Study calendar" subtitle="Classes, deadlines, releases, quizzes, term dates & reminders · local time" />
        <div className="mt-4 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xl font-bold text-emerald-800">{upcoming.length}</p><p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Upcoming</p></div>
          <div className="rounded-xl bg-sky-50 p-3"><p className="text-xl font-bold text-sky-800">{events.length}</p><p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">Events shown</p></div>
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="mt-3"><SelectValue placeholder="Filter" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everything</SelectItem>
            {KINDS.map((k) => <SelectItem key={k} value={k}>{k === "Reminder" ? "My reminders" : KIND_LABEL[k]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button className="mt-2 w-full bg-emerald-700 hover:bg-emerald-800" onClick={() => setShowForm((v) => !v)}><BellPlus className="mr-1 h-4 w-4" /> Add reminder</Button>
        {showForm && (
          <form onSubmit={addReminder} className="mt-3 space-y-2 rounded-xl border border-slate-200 p-3">
            <Input placeholder="Reminder title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <Textarea rows={2} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" size="sm" className="w-full bg-emerald-700 hover:bg-emerald-800">Save reminder</Button>
          </form>
        )}
        <Button variant="outline" className="mt-2 h-auto min-h-9 w-full whitespace-normal py-2 text-center leading-tight" disabled={events.length === 0} onClick={downloadIcs}><Download className="mr-1.5 h-4 w-4 shrink-0" /> Download .ics (Outlook / Google)</Button>
        <div className="mt-4 grid grid-cols-2 gap-1.5">
          {KINDS.map((k) => (
            <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} className={cn("flex items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11px] font-medium transition-colors", filter === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", KIND_DOT[k])} /> {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      <div className={cn(panelClass, "min-w-0 p-4 sm:p-5")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Previous month" onClick={() => shiftMonth(-1)}><ChevronLeft className="h-4 w-4" /></Button>
            <p className="min-w-0 flex-1 text-center text-sm font-bold text-slate-900 sm:min-w-[150px] sm:flex-none">{MONTH_NAMES[cursor.month]} {cursor.year}</p>
            <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Next month" onClick={() => shiftMonth(1)}><ChevronRight className="h-4 w-4" /></Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={goToday}>Today</Button>
          </div>
          <div className="flex rounded-lg border border-slate-200 p-0.5">
            <button type="button" onClick={() => setView("month")} className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold", view === "month" ? "bg-emerald-700 text-white" : "text-slate-600")}><CalendarDays className="h-3.5 w-3.5" /> Month</button>
            <button type="button" onClick={() => setView("agenda")} className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold", view === "agenda" ? "bg-emerald-700 text-white" : "text-slate-600")}><CalendarRange className="h-3.5 w-3.5" /> Agenda</button>
          </div>
        </div>

        {view === "month" ? (
          <>
            <div className="mt-3 min-w-0">
              <div className="grid min-w-0 grid-cols-7 gap-0.5 sm:gap-1">
                {DAY_NAMES.map((d) => <div key={d} className="min-w-0 truncate px-0.5 pb-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400 sm:px-1 sm:text-[11px]">{d}</div>)}
                {cells.map((cell) => {
                  const dayList = eventsByDay.get(cell.key) ?? [];
                  const isToday = cell.key === todayStr;
                  const isSelected = cell.key === selectedDay;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => setSelectedDay(cell.key)}
                      className={cn(
                        "min-h-[58px] min-w-0 overflow-hidden rounded-lg border p-0.5 text-left align-top transition-colors sm:min-h-[78px] sm:p-1",
                        cell.inMonth ? "bg-white" : "bg-slate-50/60",
                        isSelected ? "border-emerald-500 ring-2 ring-emerald-200" : "border-slate-200 hover:border-emerald-300",
                      )}
                    >
                      <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold sm:text-[11px]", isToday ? "bg-emerald-700 text-white" : cell.inMonth ? "text-slate-700" : "text-slate-400")}>{cell.day}</span>
                      <span className="mt-0.5 block min-w-0 space-y-0.5 sm:mt-1">
                        {dayList.slice(0, 2).map((e) => (
                          <span key={e.key} className={cn("flex min-w-0 items-center gap-0.5 truncate rounded px-0.5 py-0.5 text-[9px] font-medium sm:gap-1 sm:px-1 sm:text-[10px]", KIND_STYLE[e.kind])}>
                            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", KIND_DOT[e.kind])} /><span className="min-w-0 truncate">{e.title}</span>
                          </span>
                        ))}
                        {dayList.length > 2 && <span className="block truncate px-0.5 text-[9px] font-semibold text-slate-500 sm:px-1 sm:text-[10px]">+{dayList.length - 2} more</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                <CalendarDays className="h-3.5 w-3.5" /> {new Date(`${selectedDay}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
              </p>
              {dayEvents.length === 0 ? (
                <p className="mt-2 rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">Nothing scheduled on this day.</p>
              ) : (
                <div className="mt-2 space-y-2">{dayEvents.map(renderEvent)}</div>
              )}
            </div>
          </>
        ) : (
          <>
            {grouped.length === 0 && <EmptyState icon={CalendarDays} title="Nothing scheduled" hint="Approved classes, lesson due dates, assignment deadlines, quiz windows and term dates will appear here." />}
            <div className="mt-3 space-y-4">
              {grouped.map(([day, rows]) => (
                <div key={day}>
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500"><CalendarDays className="h-3.5 w-3.5" /> {new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}{day === todayStr ? " · Today" : ""}</p>
                  <div className="mt-2 space-y-2">{rows.map(renderEvent)}</div>
                </div>
              ))}
            </div>
          </>
        )}

        {upcoming.length > 0 && (
          <p className="mt-4 flex items-center gap-1 text-xs text-slate-500"><GraduationCap className="h-3.5 w-3.5" /> Next up: {upcoming[0].title} — {upcoming[0].date} at {upcoming[0].time}</p>
        )}
      </div>
    </div>
  );
}

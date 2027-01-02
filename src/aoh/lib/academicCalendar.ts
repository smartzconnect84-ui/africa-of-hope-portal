import type { AcademicCalendarEvent } from "@/aoh/types";

export const ACADEMIC_CALENDAR_KINDS: { value: AcademicCalendarEvent["kind"]; label: string }[] = [
  { value: "opening", label: "School opening" },
  { value: "term", label: "Semester / term" },
  { value: "intake", label: "Intake" },
  { value: "cohort", label: "Cohort" },
  { value: "deadline", label: "Deadline" },
  { value: "exam", label: "Assessment" },
  { value: "holiday", label: "Holiday" },
  { value: "event", label: "Event" },
];

/** Published institutional dates used when the live calendar is not available yet. */
export const DEFAULT_ACADEMIC_CALENDAR: AcademicCalendarEvent[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Official school opening — Cohort-3",
    kind: "opening",
    startDate: "2027-01-15",
    endDate: "2027-01-15",
    note: "Cohort-based and blended learning open for every course. Self-paced learning starts after training-plan approval.",
    audience: "public",
    published: true,
    sortOrder: 10,
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    title: "Second semester",
    kind: "term",
    startDate: "2027-01-18",
    endDate: "2027-05-14",
    note: "Second semester teaching period for scheduled cohort programmes.",
    audience: "public",
    published: true,
    sortOrder: 20,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    title: "Mid-year intake",
    kind: "intake",
    startDate: "2027-06-07",
    endDate: "2027-06-07",
    note: "Mid-year intake opens for cohort-based programmes. Self-paced students follow their approved individual plan.",
    audience: "public",
    published: true,
    sortOrder: 30,
  },
];

export function sortCalendar(events: AcademicCalendarEvent[]): AcademicCalendarEvent[] {
  return [...events].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

export function publicCalendar(events: AcademicCalendarEvent[] | undefined): AcademicCalendarEvent[] {
  const rows = (events ?? []).filter((e) => e.published !== false);
  return rows.length ? sortCalendar(rows) : sortCalendar(DEFAULT_ACADEMIC_CALENDAR);
}

export function calendarKindLabel(kind: string): string {
  return ACADEMIC_CALENDAR_KINDS.find((k) => k.value === kind)?.label ?? "Event";
}

export function formatCalendarDate(value: string): string {
  if (!value) return "Not set";
  const d = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function calendarRangeLabel(event: Pick<AcademicCalendarEvent, "startDate" | "endDate">): string {
  if (!event.endDate || event.endDate === event.startDate) return formatCalendarDate(event.startDate);
  return `${formatCalendarDate(event.startDate)} – ${formatCalendarDate(event.endDate)}`;
}

export function formatCalendarRange(start: string, end?: string): string {
  return calendarRangeLabel({ startDate: start, endDate: end || start });
}

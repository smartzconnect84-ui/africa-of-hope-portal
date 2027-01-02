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

/** Long-month date used in sentences, templates and default public copy. */
export function formatLongCalendarDate(value: string): string {
  if (!value) return "Not set";
  const d = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export interface CalendarCopy {
  opening: AcademicCalendarEvent;
  openingName: string;
  openingDate: string;
  openingStart: string;
  openingBadge: string;
  openingSentence: string;
  openingTitle: string;
  semester: AcademicCalendarEvent;
  semesterRange: string;
  semesterLabel: string;
  midyear: AcademicCalendarEvent;
  midyearDate: string;
  midyearLabel: string;
  summary: string;
}

function calendarEventName(title: string): string {
  const text = (title || "").trim();
  const dash = text.match(/^(?:official\s+)?(?:school\s+)?opening\s*[—–-]\s*(.+)$/i);
  if (dash?.[1]) return dash[1].replace(/\s+opening$/i, "").trim();
  const opens = text.match(/^(.+?)\s+opens?\b/i);
  if (opens?.[1]) return opens[1].replace(/\s+opening$/i, "").trim();
  return text.replace(/\s+opening$/i, "").trim() || "Next intake";
}

/** Central calendar values for public copy, page templates and announcement defaults. */
export function calendarCopy(events?: AcademicCalendarEvent[] | null): CalendarCopy {
  const sorted = events?.length ? publicCalendar(events) : sortCalendar(DEFAULT_ACADEMIC_CALENDAR);
  const fallback = sortCalendar(DEFAULT_ACADEMIC_CALENDAR);
  const opening = sorted.find((e) => e.kind === "opening") ?? sorted.find((e) => e.kind === "intake" || e.kind === "term") ?? fallback[0];
  const semester = sorted.find((e) => e.kind === "term" && e.id !== opening.id) ?? sorted.find((e) => e.kind === "term") ?? fallback[1];
  const midyear = sorted.find((e) => e.kind === "intake" && e.id !== opening.id) ?? sorted.find((e) => e.kind === "intake") ?? fallback[2] ?? opening;
  const openingName = calendarEventName(opening.title);
  const openingDate = formatLongCalendarDate(opening.startDate);
  const openingStart = opening.startDate;
  const openingBadge = `${openingName} opens ${openingDate}`;
  const openingSentence = `Cohort-based and blended learning open on ${openingDate} as ${openingName}.`;
  const semesterRange = semester.startDate === semester.endDate
    ? formatLongCalendarDate(semester.startDate)
    : `${formatLongCalendarDate(semester.startDate)} – ${formatLongCalendarDate(semester.endDate)}`;
  const semesterLabel = `${semester.title} runs ${semesterRange}`;
  const midyearDate = formatLongCalendarDate(midyear.startDate);
  const midyearLabel = /\bopens?\b/i.test(midyear.title) ? midyear.title : `${midyear.title} opens ${midyearDate}`;
  return {
    opening,
    openingName,
    openingDate,
    openingStart,
    openingBadge,
    openingSentence,
    openingTitle: `${opening.title}: ${openingDate}`,
    semester,
    semesterRange,
    semesterLabel,
    midyear,
    midyearDate,
    midyearLabel,
    summary: `${openingBadge}; ${semesterLabel}; ${midyearLabel}`,
  };
}

export const DEFAULT_CALENDAR_COPY: CalendarCopy = calendarCopy(DEFAULT_ACADEMIC_CALENDAR);

/**
 * Replaces date placeholders and legacy hardcoded opening/semester phrases with
 * the current central calendar values. Saved CMS copy therefore follows admin
 * calendar changes without a database rewrite.
 */
export function applyCalendarCopy(text: string | null | undefined, copy: CalendarCopy = DEFAULT_CALENDAR_COPY): string {
  if (text === null || text === undefined) return "";
  let out = String(text);
  const tokens: Record<string, string> = {
    "{opening_badge}": copy.openingBadge,
    "{opening_date}": copy.openingDate,
    "{opening_name}": copy.openingName,
    "{opening_sentence}": copy.openingSentence,
    "{opening_title}": copy.openingTitle,
    "{semester_range}": copy.semesterRange,
    "{semester_label}": copy.semesterLabel,
    "{midyear_date}": copy.midyearDate,
    "{midyear_label}": copy.midyearLabel,
    "{calendar_summary}": copy.summary,
  };
  for (const [token, value] of Object.entries(tokens)) out = out.split(token).join(value);

  // Opening phrases — match any stored date so a saved CMS copy follows later
  // calendar changes too, not only the original seeded date.
  const dateSrc = "(?:January|Jan)\\.?\\s+\\d{1,2},?\\s+\\d{4}";
  const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  out = out.replace(new RegExp(`Cohort-based and blended learning open on ${dateSrc} as [^.,\\n]+\\.?`, "gi"), copy.openingSentence);
  out = out.replace(new RegExp(`The school officially opens on ${dateSrc}`, "gi"), `The school officially opens on ${copy.openingDate}`);
  out = out.replace(new RegExp(`${dateSrc} \\((?:Cohort-\\d+|[^)\\n]+)\\)`, "gi"), `${copy.openingDate} (${copy.openingName})`);
  out = out.replace(new RegExp(`open on ${dateSrc} as [^.,\\n]+`, "gi"), `open on ${copy.openingDate} as ${copy.openingName}`);
  out = out.replace(/This opening is [^.\n]+ for all courses\./gi, `This opening is ${copy.openingName} for all courses.`);
  out = out.replace(/Term dates & [^.\n]+ opening\./gi, `Term dates & ${copy.openingName} opening.`);
  const openingNames = `Cohort-\\d+|${escapeRegex(copy.openingName)}`;
  out = out.replace(new RegExp(`(?:${openingNames})\\s+opens\\s+${dateSrc}`, "gi"), `${copy.openingName} opens ${copy.openingDate}`);
  out = out.replace(/\bCohort-\d+ opening\b/gi, `${copy.openingName} opening`);
  out = out.replace(/\bCohort-\d+\b/g, copy.openingName);
  out = out.replace(/(?:January|Jan)\.? 15,? 2027/g, copy.openingDate);

  // Semester and mid-year phrases (also match dates already saved by an earlier
  // calendar normalization).
  out = out.replace(/(?:January|Jan)\.? 18(?:,?\s*2027)?\s*(?:to|–|—|-)\s*(?:May)\.? 14,? 2027/gi, copy.semesterRange);
  out = out.replace(/\bSecond semester\b/g, copy.semester.title);
  out = out.replace(/\bsecond semester\b/g, copy.semester.title.toLowerCase());
  const monthSrc = "(?:January|Jan|February|Feb|March|Mar|April|Apr|May|June|Jun|July|Jul|August|Aug|September|Sep|Sept|October|Oct|November|Nov|December|Dec)";
  out = out.replace(new RegExp(`\\bMid-?year intake opens\\s+${monthSrc}\\.?\\s+\\d{1,2},?\\s+\\d{4}`, "gi"), copy.midyearLabel);
  out = out.replace(/\bMid-year intake\b/g, copy.midyear.title);
  out = out.replace(/\bmid-year intake\b/g, copy.midyear.title.toLowerCase());
  out = out.replace(/(?:June|Jun)\.? 7,? 2027/g, copy.midyearDate);
  return out;
}

/** Applies calendar copy to every string in a settings or CMS object. */
export function applyCalendarCopyDeep<T>(value: T, copy: CalendarCopy = DEFAULT_CALENDAR_COPY): T {
  if (typeof value === "string") return (/^data:/i.test(value) ? value : applyCalendarCopy(value, copy)) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => applyCalendarCopyDeep(item, copy)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = applyCalendarCopyDeep(item, copy);
    }
    return out as T;
  }
  return value;
}

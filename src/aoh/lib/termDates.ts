import type { AppState } from "@/aoh/types";
import { DEFAULT_ACADEMIC_CALENDAR, DEFAULT_CALENDAR_COPY, publicCalendar } from "./academicCalendar";

export interface TermEntry {
  id: string;
  label: string;
  start: string; // yyyy-mm-dd
  end: string; // yyyy-mm-dd
  note: string;
  kind: "opening" | "intake" | "term" | "cohort" | "deadline" | "exam" | "holiday" | "event";
}

/** Official school opening for all cohort-based and blended physical learning (from the central calendar). */
export const COHORT_3_OPENING_DATE = DEFAULT_CALENDAR_COPY.openingStart;

/**
 * Public term calendar read from the central academic calendar.
 * Administrators edit these dates in Academic Calendar; every public and
 * portal page reads the same published records. Self-paced learning is not
 * tied to fixed semester dates.
 */
export function buildTermDates(state?: AppState): TermEntry[] {
  const events = state?.academicCalendar?.length
    ? publicCalendar(state.academicCalendar)
    : publicCalendar(DEFAULT_ACADEMIC_CALENDAR);
  return events.map((event) => ({
    id: event.id,
    label: event.title,
    start: event.startDate,
    end: event.endDate,
    note: event.note,
    kind: event.kind,
  }));
}

/** Minimal .ics download so visitors can add a date to any calendar app. */
export function downloadIcs(entry: TermEntry): void {
  const stamp = (d: string) => d.replace(/-/g, "");
  const endStamp = stamp(entry.end || entry.start);
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
    `UID:${entry.id}@africaofhope`, `DTSTART:${stamp(entry.start)}`,
    `DTEND:${endStamp}`, `SUMMARY:${entry.label} — AFRICA OF HOPE`,
    `DESCRIPTION:${entry.note}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${entry.id}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function googleCalendarUrl(entry: TermEntry): string {
  const stamp = (d: string) => d.replace(/-/g, "");
  const end = entry.end || entry.start;
  // Google Calendar all-day end date is exclusive.
  const endDate = new Date(`${end}T12:00:00`);
  endDate.setDate(endDate.getDate() + 1);
  const exclusiveEnd = endDate.toISOString().slice(0, 10).replace(/-/g, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${entry.label} — AFRICA OF HOPE`,
    dates: `${stamp(entry.start)}/${exclusiveEnd}`,
    details: entry.note,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

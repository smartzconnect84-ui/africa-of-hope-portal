import type { AppState } from "@/aoh/types";

export interface TermEntry {
  id: string;
  label: string;
  start: string; // yyyy-mm-dd
  end: string; // yyyy-mm-dd
  note: string;
  kind: "intake" | "term" | "cohort" | "deadline";
}

/** Official school opening for all cohort-based and blended physical learning. */
export const COHORT_3_OPENING_DATE = "2027-01-15";

/**
 * Public term calendar. The school officially opens on 15 January 2027 for all
 * cohort-based learning and blended physical learning. This opening is
 * Cohort-3 for every course. Self-paced learning is open now and starts
 * immediately, so it is not tied to this opening date.
 */
export function buildTermDates(_state?: AppState): TermEntry[] {
  return [
    {
      id: "cohort-3-opening",
      label: "Official school opening — Cohort-3",
      start: COHORT_3_OPENING_DATE,
      end: COHORT_3_OPENING_DATE,
      note: "All cohort-based learning and blended physical learning open for every course. This is Cohort-3. Self-paced learning is open now.",
      kind: "intake",
    },
  ];
}

/** Minimal .ics download so visitors can add a date to any calendar app. */
export function downloadIcs(entry: TermEntry): void {
  const stamp = (d: string) => d.replace(/-/g, "");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
    `UID:${entry.id}@africaofhope`, `DTSTART:${stamp(entry.start)}`,
    `DTEND:${stamp(entry.end)}`, `SUMMARY:${entry.label} — AFRICA OF HOPE`,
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
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${entry.label} — AFRICA OF HOPE`,
    dates: `${stamp(entry.start)}/${stamp(entry.end)}`,
    details: entry.note,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

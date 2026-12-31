import type { DeliveryMode, Program, SystemSettings } from "@/aoh/types";

export const DELIVERY_MODES: DeliveryMode[] = ["online", "blended", "onsite"];

/**
 * Institutional training-schedule rules (WAT):
 *  · strictly online  → 2 h per session, 2 days a week (Mon & Wed, Tue & Thu, or Fri & Sat)
 *  · blended          → 1 online day (Mon–Thu) + compulsory Friday 2:00–4:00 PM on-site
 *  · strictly on-site → every Saturday, 10:00 AM – 4:00 PM at Monrovia or BoysTown Training Site
 *  · self-paced       → any 2 days Mon–Sat, 2 hours daily (4 hours weekly), no live classes
 */
export const DELIVERY_META: Record<DeliveryMode, {
  label: string;
  short: string;
  schedule: string;
  description: string;
  planNote: string;
}> = {
  online: {
    label: "Strictly Online Cohort-Based",
    short: "Online cohort",
    schedule: "2 hours per session · 2 days a week",
    description: "Strictly online live cohort classes: 2 hours per session, 2 days a week — Monday & Wednesday, Tuesday & Thursday, or Friday & Saturday — with a Morning (9–11 AM), Afternoon (2–4 PM) or Evening (6–8 PM) session.",
    planNote: "Attend online for 2 hours, twice a week, from any location with a phone or laptop and a data bundle. Choose an approved day pair and session in your training plan for administrative approval.",
  },
  blended: {
    label: "Blended Online/On-Site Cohort-Based",
    short: "Blended cohort",
    schedule: "2 h online (1 day, Mon–Thu) + compulsory Friday 2:00–4:00 PM on-site",
    description: "Blended cohort learning: one 2-hour online session (Monday–Thursday) plus compulsory physical training every Friday, 2:00–4:00 PM, at the Monrovia or BoysTown Training Site. Available to Monrovia and BoysTown residents.",
    planNote: "Learn online one day a week and attend physical training every Friday, 2:00–4:00 PM, at your chosen site. Friday attendance is compulsory and cannot be opted out.",
  },
  onsite: {
    label: "Strictly On-Site Cohort-Based",
    short: "On-site cohort",
    schedule: "Every Saturday · 10:00 AM – 4:00 PM (6 hours)",
    description: "Strictly physical cohort training every Saturday, 10:00 AM – 4:00 PM, at the Monrovia Training Site or the BoysTown Training Site. No online session is required.",
    planNote: "Attend on-site every Saturday, 10:00 AM – 4:00 PM, at your selected training site. Site availability is controlled by the administrator.",
  },
};

/** Self-Paced Learning is a fourth arrangement available for courses with self-paced enabled. */
export const SELF_PACED_META = {
  label: "Self-Paced Learning",
  short: "Self-paced",
  schedule: "Any 2 days (Mon–Sat) · 2 hours daily · 4 hours weekly",
  description: "Strictly online self-paced study: choose any two days from Monday to Saturday and a 2-hour daily study window (4 hours weekly). No mandatory live classes — videos, audio, manuals, reading materials, assessments and weekly module progression.",
  planNote: "Choose any two days (not Sunday), confirm a 2-hour daily commitment and submit your plan. After approval you are enrolled in the Self-Paced Student List and get immediate access to the course materials.",
} as const;

/** All four institutional learning arrangements, in display order (for public pages and summaries). */
export const ALL_LEARNING_ARRANGEMENTS = [
  { mode: "online" as DeliveryMode, ...DELIVERY_META.online },
  { mode: "blended" as DeliveryMode, ...DELIVERY_META.blended },
  { mode: "onsite" as DeliveryMode, ...DELIVERY_META.onsite },
  { mode: "self_paced" as const, ...SELF_PACED_META },
];

/** "Self-Paced Learning · Any 2 days (Mon–Sat) · 2 hours daily · 4 hours weekly" */
export function selfPacedLine(): string {
  return `${SELF_PACED_META.label} · ${SELF_PACED_META.schedule}`;
}

/** Special short courses use the Crashed Course category and run for 3–7 days. */
export function isCrashedCourse(program: Pick<Program, "category"> | null | undefined): boolean {
  return (program?.category ?? "").trim().toLowerCase() === "crashed course";
}

/** Closed by an admin, or the expiry date/time has passed. */
export function isProgramClosed(program: Pick<Program, "closed" | "expiresAt"> | null | undefined): boolean {
  if (!program) return false;
  if (program.closed) return true;
  const expires = program.expiresAt ? new Date(program.expiresAt).getTime() : NaN;
  return Number.isFinite(expires) && expires <= Date.now();
}

/** Delivery modes a programme supports — saved on the record, otherwise inferred from its track. */
export function programModes(program: Pick<Program, "title" | "category" | "deliveryModes">): DeliveryMode[] {
  const saved = (program.deliveryModes ?? []).filter((m) => DELIVERY_MODES.includes(m));
  if (saved.length > 0) return saved;
  const text = `${program.title} ${program.category}`.toLowerCase();
  if (/on-site|onsite|campus|studio|practical/.test(text)) return ["blended", "onsite"];
  if (/online|mobile|digital|social|podcast/.test(text)) return ["online"];
  return ["online", "blended"];
}

export function modeLabel(mode: DeliveryMode): string {
  return DELIVERY_META[mode].label;
}

/** Class hours for a study mode, e.g. "2 hours per session · 2 days a week". */
export function scheduleLabel(mode: DeliveryMode): string {
  return DELIVERY_META[mode].schedule;
}

/** "Strictly Online Cohort-Based · 2 hours per session · 2 days a week" used on cards, offers and admin records. */
export function scheduleLine(mode: DeliveryMode): string {
  return `${DELIVERY_META[mode].label} · ${DELIVERY_META[mode].schedule}`;
}

/**
 * Human duration built from the record: 26 weeks → "6 months", 13 → "3 months",
 * 4 → "1 month", 2 → "2 weeks". Class days are shown separately per study mode.
 */
export function durationLabel(program: Pick<Program, "durationWeeks"> & Partial<Pick<Program, "durationDays" | "category">>): string {
  const days = program.durationDays;
  if (days && days > 0) return `${days} ${days === 1 ? "day" : "days"}`;
  const weeks = program.durationWeeks;
  if (!weeks) return "Duration confirmed at admission";
  const months = Math.round(weeks / 4.33);
  if (months >= 2) return `${months} months`;
  if (months === 1) return "1 month";
  return `${weeks} ${weeks === 1 ? "week" : "weeks"}`;
}

export function durationInMonths(program: Pick<Program, "durationWeeks">): number {
  return program.durationWeeks ? Math.max(1, Math.round(program.durationWeeks / 4.33)) : 0;
}

/** Registration-fee money label — the school quotes fees in US dollars. */
export function moneyLabel(amount: number, settings: Pick<SystemSettings, "currency">): string {
  const currency = (settings.currency || "$").trim();
  if (!amount || amount <= 0) return "Contact admissions";
  const value = amount.toLocaleString();
  if (currency === "$" || currency === "US$" || /^usd$/i.test(currency)) return `US$${value}`;
  return `${currency}${value}`;
}

export interface CostSummary {
  /** Registration / reservation package (the programme's only fixed charge). */
  registration: string;
  /** Short registration label without the currency prefix, e.g. "45". */
  registrationAmount: number;
  tuition: string;
  payment: string;
  extras: string;
}

export function costSummary(
  program: Pick<Program, "tuition">,
  settings: Pick<SystemSettings, "currency">,
): CostSummary {
  return {
    registration: moneyLabel(program.tuition, settings),
    registrationAmount: program.tuition,
    tuition: "Tuition-free (sponsored seat)",
    payment:
      "Reserve your seat with 50% of the registration package; the balance before classes begin. Every payment is receipted in your portal.",
    extras: "Own smartphone or laptop, plus a data bundle for online lessons or a transport budget for campus days.",
  };
}

/** One-line study plan used on application forms and admin records. */
export function studyPlanLine(
  program: (Pick<Program, "title" | "durationWeeks"> & Partial<Pick<Program, "durationDays" | "category">>) | null,
  mode: DeliveryMode | null,
): string {
  const parts = [
    program?.title,
    mode ? DELIVERY_META[mode].label : null,
    mode ? DELIVERY_META[mode].schedule : null,
    program?.durationWeeks ? durationLabel(program) : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** Ordered, deduplicated delivery modes across a programme list. */
export function modesPresent(programs: Program[]): DeliveryMode[] {
  const seen = new Set<DeliveryMode>();
  programs.forEach((p) => programModes(p).forEach((m) => seen.add(m)));
  return DELIVERY_MODES.filter((m) => seen.has(m));
}

/** Duration buckets used to group the catalogue by training length. */
export function durationBucket(program: Pick<Program, "durationWeeks" | "category">): string {
  if (program.category?.trim()) return program.category.trim();
  const weeks = program.durationWeeks;
  const months = durationInMonths(program);
  if (!weeks || weeks <= 3) return "Two-Week Courses";
  if (months >= 6) return "Six-Month Courses";
  if (months >= 3) return "Three-Month Courses";
  return "One-Month Courses";
}

import type { DeliveryMode, Program, ProgrammeCategory, SystemSettings } from "@/aoh/types";

export const DELIVERY_MODES: DeliveryMode[] = ["online", "blended", "onsite"];

export const PROGRAMME_CATEGORIES: ProgrammeCategory[] = [
  "Intensive Short Courses",
  "Short Certificate Programmes",
  "Extended Professional Programmes",
];

/**
 * Institutional training-schedule rules (WAT):
 *  · online cohort     → 2 h per session, 2 days a week (Mon & Wed, Tue & Thu, or Fri & Sat)
 *  · blended cohort    → 1 online day (Mon–Thu) + compulsory Friday 2:00–4:00 PM on-site
 *  · physical on-site  → every Saturday, 10:00 AM – 4:00 PM at Monrovia or BoysTown Training Site
 *  · self-paced        → any 2 days Mon–Sat, 2 hours daily (4 hours weekly), uploaded materials
 */
export const DELIVERY_META: Record<DeliveryMode, {
  label: string;
  short: string;
  schedule: string;
  description: string;
  planNote: string;
}> = {
  online: {
    label: "Cohort-Based Learning (Online)",
    short: "Online cohort",
    schedule: "2 hours per session · 2 days a week",
    description: "Cohort-based online learning: 2 hours per session, 2 days a week — Monday & Wednesday, Tuesday & Thursday, or Friday & Saturday — with a Morning (9–11 AM), Afternoon (2–4 PM) or Evening (6–8 PM) session.",
    planNote: "Attend online for 2 hours, twice a week, from any location with a phone or laptop and a data bundle. Choose an approved day pair and session in your training plan for administrative approval.",
  },
  blended: {
    label: "Cohort-Based Learning (Blended)",
    short: "Blended cohort",
    schedule: "2 h online (1 day, Mon–Thu) + compulsory Friday 2:00–4:00 PM on-site",
    description: "Blended cohort learning: one 2-hour online session (Monday–Thursday) plus compulsory physical training every Friday, 2:00–4:00 PM, at the Monrovia or BoysTown Training Site. Available to Monrovia and BoysTown residents.",
    planNote: "Learn online one day a week and attend physical training every Friday, 2:00–4:00 PM, at your chosen site. Friday attendance is compulsory and cannot be opted out.",
  },
  onsite: {
    label: "Physical On-Site Training",
    short: "On-site cohort",
    schedule: "Every Saturday · 10:00 AM – 4:00 PM (6 hours)",
    description: "Physical on-site cohort training every Saturday, 10:00 AM – 4:00 PM, at the Monrovia Training Site or the BoysTown Training Site. No online session is required.",
    planNote: "Attend on-site every Saturday, 10:00 AM – 4:00 PM, at your selected training site. Site availability is controlled by the administrator.",
  },
};

/** Self-Paced Learning is a fourth arrangement available for courses with self-paced enabled. */
export const SELF_PACED_META = {
  label: "Self-Paced Learning",
  short: "Self-paced",
  schedule: "Any 2 days (Mon–Sat) · 2 hours daily · 4 hours weekly",
  description: "Strictly online self-paced study: choose any two days from Monday to Saturday and a 2-hour daily study window (4 hours weekly). No mandatory live classes — uploaded videos, audio, manuals, reading materials, assessments and weekly module progression.",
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

/** Organisational category of a programme, derived from duration when not explicitly stored. */
export function programmeCategoryOf(
  program: (Pick<Program, "programmeCategory"> & Partial<Pick<Program, "category" | "durationDays" | "durationWeeks">>) | null | undefined,
): ProgrammeCategory {
  if (!program) return "Short Certificate Programmes";
  const saved = (program.programmeCategory ?? "").trim();
  if (PROGRAMME_CATEGORIES.includes(saved as ProgrammeCategory)) return saved as ProgrammeCategory;
  const legacy = (program.category ?? "").trim().toLowerCase();
  if (legacy === "intensive short courses" || legacy === "crashed course") return "Intensive Short Courses";
  if ((program.durationDays ?? 0) >= 3 && (program.durationDays ?? 0) <= 7) return "Intensive Short Courses";
  if ((program.durationWeeks ?? 0) >= 24) return "Extended Professional Programmes";
  return "Short Certificate Programmes";
}

/** Special short courses run for 3–7 days and sit in the Intensive Short Courses category. */
export function isIntensiveShortCourse(
  program: (Pick<Program, "category"> & Partial<Pick<Program, "programmeCategory" | "durationDays">>) | null | undefined,
): boolean {
  if (!program) return false;
  const category = (program.category ?? "").trim().toLowerCase();
  if (category === "intensive short courses" || category === "crashed course") return true;
  if ((program.programmeCategory ?? "").trim() === "Intensive Short Courses") return true;
  const days = program.durationDays ?? 0;
  return days >= 3 && days <= 7;
}

/** @deprecated Use isIntensiveShortCourse. Kept for older imports. */
export const isCrashedCourse = isIntensiveShortCourse;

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

/** "Cohort-Based Learning (Online) · 2 hours per session · 2 days a week" used on cards, offers and admin records. */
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

/** Registration package amount. Older records stored it in `tuition`; new records use `registrationFee`. */
export function registrationFeeOf(program: Pick<Program, "tuition"> & Partial<Pick<Program, "registrationFee">>): number {
  const value = program.registrationFee ?? program.tuition ?? 0;
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

export function awardTitle(program: Pick<Program, "certification"> & Partial<Pick<Program, "awardType">>): string {
  return (program.certification || program.awardType || "Certificate of Completion").trim();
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
  program: Pick<Program, "tuition"> & Partial<Pick<Program, "registrationFee" | "tuitionNote" | "tuitionSponsored" | "paymentArrangements">>,
  settings: Pick<SystemSettings, "currency">,
): CostSummary {
  const fee = registrationFeeOf(program);
  const tuitionNote = (program.tuitionNote ?? "").trim();
  const tuition =
    tuitionNote ||
    (program.tuitionSponsored === false
      ? moneyLabel(program.tuition, settings)
      : "Tuition-free (sponsored seat)");
  return {
    registration: moneyLabel(fee, settings),
    registrationAmount: fee,
    tuition,
    payment:
      (program.paymentArrangements ?? "").trim() ||
      "Reserve your seat with 50% of the registration package; pay the balance before classes begin. Every payment is receipted in your portal.",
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
    program?.durationWeeks || program?.durationDays ? durationLabel(program!) : null,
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
export function durationBucket(program: Pick<Program, "durationWeeks" | "category"> & Partial<Pick<Program, "programmeCategory" | "durationDays">>): string {
  return programmeCategoryOf(program);
}

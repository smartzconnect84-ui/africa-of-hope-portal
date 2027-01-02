import { supabase } from "@/aoh/integrations/supabase/client";

/* ---------------------------------------------------------------------------
 * Institutional training schedule policy (single source for the UI).
 * Backend validation lives in public._training_plan_validate;
 * these constants only drive the controls and labels.
 * ------------------------------------------------------------------------- */

export type LearningMode = "online" | "blended" | "onsite" | "self_paced";
export type TrainingSession = "morning" | "afternoon" | "evening";
export type ResidenceLocation = "Monrovia" | "BoysTown" | "Other";
export type TrainingPlanStatus = "submitted" | "approved" | "rejected" | "revision_requested" | "superseded" | "cancelled";
export type SlotKind = "online" | "physical" | "self_paced";

export interface TimetableSlot {
  day_of_week: number;
  day: string;
  starts_at: string;
  ends_at: string;
  kind: SlotKind;
}

export interface ScheduleConflict {
  day_of_week: number;
  day: string;
  starts_at: string;
  ends_at: string;
  program_title: string;
  learning_mode: LearningMode;
  message: string;
}

export interface PlanComputed {
  learning_mode: LearningMode;
  residential_location: ResidenceLocation;
  training_site_id: string | null;
  training_days: number[];
  session: TrainingSession | null;
  physical_required: boolean;
  physical_day: number | null;
  weekly_hours: number;
  proposed_start_date: string | null;
  timetable: TimetableSlot[];
}

export interface PlanValidation {
  valid: boolean;
  errors: string[];
  exceptions_required: string[];
  conflicts: ScheduleConflict[];
  computed: PlanComputed;
}

export interface TrainingPlan {
  id: string;
  student_id: string;
  program_id: string;
  cohort_id: string | null;
  learning_mode: LearningMode;
  residential_location: ResidenceLocation;
  training_site_id: string | null;
  training_days: number[];
  session: TrainingSession | null;
  physical_required: boolean;
  physical_day: number | null;
  weekly_hours: number;
  proposed_start_date: string;
  commitment_confirmed: boolean;
  status: TrainingPlanStatus;
  supersedes_plan_id: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  revision_note: string;
  approved_at: string | null;
  exception_granted: boolean;
  exception_reason: string | null;
  enrolled_at: string | null;
}

export interface TrainingPlanDraft {
  program_id: string;
  learning_mode: LearningMode;
  residential_location: ResidenceLocation;
  training_site_id: string | null;
  training_days: number[];
  session: TrainingSession | null;
  proposed_start_date: string;
  commitment_confirmed: boolean;
  supersedes_plan_id?: string | null;
}

export interface PlanSubmitResult {
  ok: boolean;
  errors?: string[];
  plan?: TrainingPlan;
  exceptions_required?: string[];
  conflicts?: ScheduleConflict[];
  computed?: PlanComputed;
}

export interface TrainingSite {
  id: string;
  name: string;
  town: string;
  active: boolean;
  sort_order: number;
}

export interface TrainingPlanHistoryEvent {
  id: string;
  plan_id: string;
  action: string;
  note: string;
  actor: string;
  created_at: string;
}

export interface ModeCohort {
  id: string;
  name: string;
  program_id: string;
  learning_mode: "online" | "blended" | "onsite" | "self_paced";
  room: string;
}

export interface CohortRosterRow {
  cohort_id: string;
  student_id: string;
  enrolled_at: string | null;
  enrollment_source: string | null;
}

export interface SelfPacedRow {
  id: string;
  user_id: string;
  program_id: string;
  status: string;
  approved_at: string | null;
  selected_at: string | null;
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6];

/** Approved online day pairs (Strictly Online). */
export const ONLINE_PAIRS: { key: string; days: number[]; label: string }[] = [
  { key: "mon-wed", days: [1, 3], label: "Monday & Wednesday" },
  { key: "tue-thu", days: [2, 4], label: "Tuesday & Thursday" },
  { key: "fri-sat", days: [5, 6], label: "Friday & Saturday" },
];

/** One online day (Mon–Thu) for Blended; Friday physical is added automatically. */
export const BLENDED_ONLINE_DAYS = [1, 2, 3, 4];
/** Any two days Mon–Sat for Self-Paced. */
export const SELF_PACED_DAYS = [1, 2, 3, 4, 5, 6];

export const ONLINE_SESSIONS: { value: TrainingSession; label: string; time: string; starts: string; ends: string }[] = [
  { value: "morning", label: "Morning", time: "9:00 AM – 11:00 AM", starts: "09:00", ends: "11:00" },
  { value: "afternoon", label: "Afternoon", time: "2:00 PM – 4:00 PM", starts: "14:00", ends: "16:00" },
  { value: "evening", label: "Evening", time: "6:00 PM – 8:00 PM", starts: "18:00", ends: "20:00" },
];

export const RESIDENCE_OPTIONS: { value: ResidenceLocation; label: string }[] = [
  { value: "Monrovia", label: "Monrovia, Liberia" },
  { value: "BoysTown", label: "BoysTown, Liberia" },
  { value: "Other", label: "Elsewhere (outside Monrovia / BoysTown)" },
];

export const BLENDED_PHYSICAL = { day: 5, starts: "14:00", ends: "16:00", time: "2:00 PM – 4:00 PM" };
export const ONSITE_DAY = { day: 6, starts: "10:00", ends: "16:00", time: "10:00 AM – 4:00 PM" };

export interface ModeCardMeta {
  mode: LearningMode;
  title: string;
  short: string;
  badge: string;
  delivery: string;
  days: string;
  hours: string;
  location: string;
  commitment: string;
  /** Tailwind accent classes for the distinct card design. */
  accent: string;
  chip: string;
  ring: string;
}

export const MODE_CARDS: ModeCardMeta[] = [
  {
    mode: "online",
    title: "Strictly Online Cohort-Based",
    short: "Online Cohort",
    badge: "100% Online",
    delivery: "Live online cohort classes. No campus travel.",
    days: "2 days weekly — Mon & Wed, Tue & Thu, or Fri & Sat",
    hours: "2 hours per session (4 hours weekly)",
    location: "Any location with a phone or laptop and data",
    commitment: "Attend both weekly sessions and submit your plan for approval. Enrols in the Online Cohort Student List.",
    accent: "from-emerald-700 to-emerald-600 text-white",
    chip: "bg-emerald-100 text-emerald-800",
    ring: "ring-emerald-600",
  },
  {
    mode: "blended",
    title: "Blended Online/On-Site Cohort-Based",
    short: "Blended Cohort",
    badge: "Online + Friday Campus",
    delivery: "One live online session plus compulsory physical training every Friday.",
    days: "1 online day (Mon–Thu) + every Friday physical",
    hours: "2 h online + 2 h physical (2:00–4:00 PM Friday)",
    location: "Monrovia or BoysTown residents. Monrovia or BoysTown Training Site on Fridays.",
    commitment: "Friday physical attendance is compulsory and cannot be opted out. Enrols in the Blended Cohort Student List.",
    accent: "from-amber-500 to-yellow-400 text-slate-900",
    chip: "bg-amber-100 text-amber-900",
    ring: "ring-amber-500",
  },
  {
    mode: "onsite",
    title: "Strictly On-Site Cohort-Based",
    short: "On-Site Cohort",
    badge: "100% On-Site",
    delivery: "Strictly physical cohort training every Saturday at your chosen site.",
    days: "Every Saturday",
    hours: "6 hours weekly — 10:00 AM to 4:00 PM",
    location: "Monrovia Training Site or BoysTown Training Site",
    commitment: "Attend every Saturday. Enrols in the On-Site Cohort Student List.",
    accent: "from-slate-900 to-slate-800 text-white",
    chip: "bg-slate-200 text-slate-800",
    ring: "ring-slate-900",
  },
  {
    mode: "self_paced",
    title: "Self-Paced Learning",
    short: "Self-Paced",
    badge: "Flexible · Online",
    delivery: "Study on your own schedule with course videos, audio, manuals and assessments.",
    days: "Any 2 days weekly from Mon–Sat (not Sunday)",
    hours: "2 hours daily (4 hours scheduled weekly)",
    location: "Online — any location",
    commitment: "Confirm a 2-hour daily study window. No mandatory live classes. Enrols in the Self-Paced Student List.",
    accent: "from-emerald-900 via-slate-900 to-amber-500 text-white",
    chip: "bg-emerald-100 text-emerald-800",
    ring: "ring-amber-500",
  },
];

export function modeMeta(mode: string): ModeCardMeta {
  return MODE_CARDS.find((m) => m.mode === mode) ?? MODE_CARDS[0];
}

export function modeLabel(mode: string): string {
  switch (mode) {
    case "online": return "Strictly Online Cohort";
    case "blended": return "Blended Online/On-Site Cohort";
    case "onsite": return "Strictly On-Site Cohort";
    case "self_paced": return "Self-Paced Learning";
    default: return mode;
  }
}

export function sessionLabel(session: string | null | undefined): string {
  const found = ONLINE_SESSIONS.find((s) => s.value === session);
  return found ? `${found.label} (${found.time})` : "—";
}

export function sessionTime(session: string | null | undefined): string {
  return ONLINE_SESSIONS.find((s) => s.value === session)?.time ?? "—";
}

export function daysLabel(days: number[] | null | undefined): string {
  if (!days || days.length === 0) return "—";
  return WEEK_ORDER.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join(", ");
}

export function timetableView(slot: { learning_mode: string; training_days: number[]; session: string | null }): TimetableSlot[] {
  const out: TimetableSlot[] = [];
  const days = WEEK_ORDER.filter((d) => slot.training_days.includes(d));
  const push = (d: number, starts: string, ends: string, kind: SlotKind) => {
    out.push({ day_of_week: d, day: DAY_NAMES[d], starts_at: starts, ends_at: ends, kind });
  };
  if (slot.learning_mode === "online") {
    const s = ONLINE_SESSIONS.find((x) => x.value === slot.session) ?? ONLINE_SESSIONS[0];
    days.forEach((d) => push(d, s.starts, s.ends, "online"));
  } else if (slot.learning_mode === "blended") {
    const s = ONLINE_SESSIONS.find((x) => x.value === slot.session) ?? ONLINE_SESSIONS[0];
    days.filter((d) => d !== 5).forEach((d) => push(d, s.starts, s.ends, "online"));
    push(5, BLENDED_PHYSICAL.starts, BLENDED_PHYSICAL.ends, "physical");
  } else if (slot.learning_mode === "onsite") {
    push(6, ONSITE_DAY.starts, ONSITE_DAY.ends, "physical");
  } else if (slot.learning_mode === "self_paced") {
    const s = ONLINE_SESSIONS.find((x) => x.value === slot.session) ?? ONLINE_SESSIONS[0];
    days.forEach((d) => push(d, s.starts, s.ends, "self_paced"));
  }
  return out;
}

export function prettyTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m ?? 0).padStart(2, "0")} ${suffix}`;
}

export function prettyDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function prettyDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function statusLabel(status: string): string {
  switch (status) {
    case "submitted": return "Pending approval";
    case "approved": return "Approved";
    case "rejected": return "Rejected";
    case "revision_requested": return "Correction requested";
    case "superseded": return "Replaced (history)";
    case "cancelled": return "Cancelled";
    default: return status;
  }
}

export function statusTone(status: string): string {
  switch (status) {
    case "approved": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "submitted": return "bg-amber-100 text-amber-900 border-amber-200";
    case "rejected": return "bg-rose-100 text-rose-800 border-rose-200";
    case "revision_requested": return "bg-violet-100 text-violet-800 border-violet-200";
    case "superseded": return "bg-slate-100 text-slate-600 border-slate-200";
    default: return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

/** Backend error/threshold codes → student-friendly sentences. */
export const PLAN_ERROR_MESSAGES: Record<string, string> = {
  sunday_not_allowed: "Sunday training is not allowed. Choose days from Monday to Saturday.",
  invalid_day_combination: "This day selection does not follow the training policy for the chosen learning mode.",
  invalid_training_days: "Select valid training days.",
  self_paced_two_days_required: "Self-Paced Learning requires exactly two training days each week.",
  onsite_saturday_required: "On-Site Cohort training is every Saturday only.",
  invalid_session: "Choose one of the three approved sessions: Morning, Afternoon, or Evening.",
  training_site_required: "Choose an available training site.",
  training_site_unavailable: "That training site is currently closed. Choose another site or contact the administrator.",
  start_date_required: "Choose your proposed start date.",
  start_date_in_past: "The proposed start date cannot be in the past.",
  commitment_not_confirmed: "Confirm your weekly training commitment before submitting.",
  program_not_found: "Choose a valid course.",
  course_closed: "This course is closed for new applications.",
  mode_not_offered: "Self-Paced Learning is not enabled for this course yet.",
  invalid_learning_mode: "Choose a valid learning mode.",
  invalid_location: "Choose your residential location.",
  blended_location_ineligible: "Blended Learning is for Monrovia or BoysTown residents. An administrator may authorise an exception.",
  schedule_conflict: "Your proposed timetable overlaps another approved training plan.",
  approved_plan_exists: "You already have an approved plan for this course. Use “Request a schedule change” to revise it.",
  pending_plan_exists: "You already have a plan awaiting approval for this course.",
  plan_not_pending: "This plan has already been reviewed.",
  plan_not_approved: "Only an approved plan can be cancelled.",
  training_plan_not_found: "The training plan could not be found.",
  review_note_required: "Add a reason or explanation for the student.",
  exception_reason_required: "Add the reason for granting this exception.",
  invalid_decision: "Choose a valid review decision.",
  superseded_plan_not_found: "The original approved plan could not be found.",
  superseded_plan_not_approved: "Only an approved plan can be revised.",
  supersedes_program_mismatch: "A schedule change must be for the same course.",
  superseded_plan_changed: "The original plan changed while you were reviewing. Reload and try again.",
  forbidden: "You do not have permission to review training plans.",
  not_authenticated: "Sign in again to continue.",
  active_student_required: "Only active students can submit a training plan.",
};

export function planErrorMessage(code: string): string {
  return PLAN_ERROR_MESSAGES[code] ?? code.replaceAll("_", " ");
}

export function planErrorText(errors: string[] | null | undefined): string {
  return (errors ?? []).map(planErrorMessage).join(" ");
}

export function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Best-effort residence guess from the saved student address. */
export function guessResidence(address: string | undefined | null): ResidenceLocation {
  const text = (address ?? "").toLowerCase();
  if (text.includes("boystown") || text.includes("boys town")) return "BoysTown";
  if (text.includes("monrovia")) return "Monrovia";
  return "Other";
}

function raise(error: { message: string } | null): never {
  throw new Error(error?.message ?? "Request failed");
}

export const trainingPlansApi = {
  sites: async (): Promise<TrainingSite[]> => {
    const { data, error } = await supabase.from("training_sites").select("*").order("sort_order", { ascending: true });
    if (error) raise(error);
    return (data ?? []) as TrainingSite[];
  },

  myPlans: async (studentId: string): Promise<TrainingPlan[]> => {
    const { data, error } = await supabase
      .from("training_plans")
      .select("*")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false });
    if (error) raise(error);
    return ((data ?? []) as TrainingPlan[]).filter((p) => !["cancelled", "rejected"].includes(p.status));
  },

  allPlans: async (): Promise<TrainingPlan[]> => {
    const { data, error } = await supabase
      .from("training_plans")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) raise(error);
    return ((data ?? []) as TrainingPlan[]).filter((p) => !["cancelled", "rejected"].includes(p.status));
  },

  preview: async (draft: TrainingPlanDraft): Promise<PlanValidation> => {
    const { data, error } = await supabase.rpc("preview_training_plan", { p_plan: draft });
    if (error) raise(error);
    return data as PlanValidation;
  },

  submit: async (draft: TrainingPlanDraft): Promise<PlanSubmitResult> => {
    const { data, error } = await supabase.rpc("submit_training_plan", { p_plan: draft });
    if (error) raise(error);
    return data as PlanSubmitResult;
  },

  review: async (planId: string, decision: "approved" | "rejected" | "revision_requested", note: string, grantException = false): Promise<PlanSubmitResult> => {
    const { data, error } = await supabase.rpc("review_training_plan", {
      p_plan_id: planId,
      p_decision: decision,
      p_note: note,
      p_grant_exception: grantException,
    });
    if (error) raise(error);
    return data as PlanSubmitResult;
  },

  cancel: async (planId: string, note = ""): Promise<PlanSubmitResult> => {
    const { data, error } = await supabase.rpc("cancel_training_plan", {
      p_plan_id: planId,
      p_note: note,
    });
    if (error) raise(error);
    return data as PlanSubmitResult;
  },

  setSiteAvailability: async (siteId: string, active: boolean): Promise<TrainingSite> => {
    const { data, error } = await supabase.rpc("set_training_site_availability", { p_site_id: siteId, p_active: active });
    if (error) raise(error);
    return data as TrainingSite;
  },

  history: async (planId: string): Promise<TrainingPlanHistoryEvent[]> => {
    const { data, error } = await supabase.rpc("training_plan_history", { p_plan_id: planId });
    if (error) raise(error);
    return (data ?? []) as TrainingPlanHistoryEvent[];
  },

  notifyApproaching: async (): Promise<number> => {
    const { data, error } = await supabase.rpc("notify_approaching_training_sessions");
    if (error) raise(error);
    return Number(data ?? 0);
  },

  modeCohorts: async (): Promise<ModeCohort[]> => {
    const { data, error } = await supabase
      .from("cohorts")
      .select("id, name, program_id, learning_mode, room")
      .not("learning_mode", "is", null);
    if (error) raise(error);
    return (data ?? []) as ModeCohort[];
  },

  cohortRoster: async (cohortIds: string[]): Promise<CohortRosterRow[]> => {
    if (cohortIds.length === 0) return [];
    const { data, error } = await supabase
      .from("cohort_students")
      .select("cohort_id, student_id, enrolled_at, enrollment_source")
      .in("cohort_id", cohortIds)
      .eq("active", true);
    if (error) raise(error);
    return (data ?? []) as CohortRosterRow[];
  },

  selfPacedRoster: async (): Promise<SelfPacedRow[]> => {
    const { data, error } = await supabase
      .from("self_paced_participations")
      .select("id, user_id, program_id, status, approved_at, selected_at")
      .in("status", ["active", "completed", "pending_approval"]);
    if (error) raise(error);
    return (data ?? []) as SelfPacedRow[];
  },
};

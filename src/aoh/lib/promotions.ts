import { supabase } from "@/aoh/integrations/supabase/client";
import { deleteRowById } from "@/aoh/lib/deleteRow";
import { DEFAULT_CALENDAR_COPY } from "@/aoh/lib/academicCalendar";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadSiteAsset, validateFile } from "@/aoh/lib/storage";

export type PromotionDisplayStyle =
  | "modal"
  | "fullscreen"
  | "side_banner"
  | "top_bar"
  | "bottom_notification"
  | "greeting_card";

export type PromotionStatus = "draft" | "scheduled" | "published" | "paused" | "archived";
export type PromotionFrequency = "once_session" | "every_24h" | "every_7d" | "every_visit" | "once";
export type PromotionPhase = "Active" | "Scheduled" | "Expired" | "Paused" | "Archived" | "Draft";

export interface Promotion {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  template: string;
  displayStyle: PromotionDisplayStyle;
  status: PromotionStatus;
  bannerImageUrl: string;
  backgroundImageUrl: string;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
  ctaText: string;
  ctaUrl: string;
  secondaryText: string;
  secondaryUrl: string;
  startsAt: string;
  endsAt: string;
  countdownEnabled: boolean;
  countdownTarget: string;
  locations: string[];
  selectedPages: string[];
  triggerType: "immediate" | "delay";
  delaySeconds: number;
  frequency: PromotionFrequency;
  autoDismissSeconds: number;
  showCloseButton: boolean;
  priority: number;
  createdBy: string;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export type PromotionInput = Omit<Promotion, "id" | "createdBy" | "publishedAt" | "createdAt" | "updatedAt">;

export interface PromotionCategory {
  id: string;
  name: string;
  isCustom: boolean;
}

export interface PromotionStatsRow {
  promotionId: string;
  impressions: number;
  uniqueVisitors: number;
  clicks: number;
  dismissals: number;
}

export interface PromotionActivity {
  id: string;
  promotionId: string | null;
  title: string;
  action: string;
  actorName: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export const DEFAULT_CATEGORIES = [
  "Black Friday Sales & Promotions",
  "Christmas Greetings",
  "New Year Greetings",
  "Easter Celebrations",
  "Independence Day Greetings",
  "Valentine's Day Promotions",
  "Back-to-School Campaigns",
  "Admissions Open Announcements",
  "Scholarship Announcements",
  "Registration Campaigns",
  "Special Events & Celebrations",
  "General Advertisements",
  "Custom Campaigns",
];

export const DISPLAY_STYLES: { value: PromotionDisplayStyle; label: string; hint: string }[] = [
  { value: "modal", label: "Center-screen modal pop-up", hint: "Centered card with a dark backdrop." },
  { value: "fullscreen", label: "Full-screen promotional overlay", hint: "Covers the whole screen." },
  { value: "side_banner", label: "Side-floating promotional banner", hint: "Floats at the side of the page." },
  { value: "top_bar", label: "Top announcement bar", hint: "Slim bar at the top of the screen." },
  { value: "bottom_notification", label: "Bottom promotional notification", hint: "Compact card at the bottom." },
  { value: "greeting_card", label: "Large seasonal greeting card", hint: "Festive card with decorative border." },
];

export const LOCATION_OPTIONS: { value: string; label: string }[] = [
  { value: "public_home", label: "Public homepage only" },
  { value: "public_site", label: "Entire public website" },
  { value: "public_selected", label: "Selected public pages" },
  { value: "portal_student", label: "Student portal" },
  { value: "portal_teacher", label: "Teacher / instructor portal" },
  { value: "portal_parent", label: "Parent portal" },
  { value: "portal_alumni", label: "Alumni portal" },
  { value: "portal_all", label: "Entire portal" },
  { value: "portal_selected", label: "Selected pages or dashboards" },
];

export const PUBLIC_PAGE_OPTIONS: { value: string; label: string }[] = [
  { value: "home", label: "Home" },
  { value: "about", label: "About" },
  { value: "programmes", label: "Programmes" },
  { value: "admissions", label: "Admissions" },
  { value: "term-dates", label: "Term dates" },
  { value: "team", label: "Team" },
  { value: "blog", label: "Blog" },
  { value: "policies", label: "Policies" },
  { value: "transparency", label: "Transparency" },
  { value: "impact", label: "Impact" },
  { value: "campus-life", label: "Campus life" },
  { value: "verify", label: "Verify a certificate" },
  { value: "cookies", label: "Cookies" },
];

export const PORTAL_PAGE_OPTIONS: { value: string; label: string }[] = [
  { value: "dashboard", label: "Dashboard" },
  { value: "messages", label: "Messages" },
  { value: "announcements", label: "Bulletin Board" },
  { value: "courses", label: "Courses and lessons" },
  { value: "cohort-learning", label: "Cohort Learning" },
  { value: "assignments", label: "Assignments" },
  { value: "quizzes", label: "Quizzes" },
  { value: "fees", label: "Fees and receipts" },
  { value: "certificates", label: "Certificates" },
  { value: "timetable", label: "Timetable" },
  { value: "helpdesk", label: "Helpdesk" },
  { value: "profile", label: "My Profile" },
  { value: "programs", label: "Programmes" },
  { value: "cohorts", label: "Cohorts" },
  { value: "people", label: "People" },
  { value: "settings", label: "System Settings" },
];

export const FREQUENCY_OPTIONS: { value: PromotionFrequency; label: string }[] = [
  { value: "once_session", label: "Once per visitor session" },
  { value: "every_24h", label: "Once every 24 hours" },
  { value: "every_7d", label: "Once every 7 days" },
  { value: "every_visit", label: "On every visit" },
  { value: "once", label: "Only once throughout the campaign" },
];

export interface PromotionTemplate {
  id: string;
  label: string;
  category: string;
  displayStyle: PromotionDisplayStyle;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
  title: string;
  subtitle: string;
  description: string;
  ctaText: string;
  ctaUrl: string;
  countdownEnabled: boolean;
}

export const PROMOTION_TEMPLATES: PromotionTemplate[] = [
  {
    id: "christmas",
    label: "Christmas",
    category: "Christmas Greetings",
    displayStyle: "greeting_card",
    backgroundColor: "#0B3D2E",
    textColor: "#FFF8E7",
    accentColor: "#D4AF37",
    fontFamily: "Georgia, serif",
    title: "Merry Christmas from Africa of Hope",
    subtitle: "Warm wishes for a joyful and peaceful season",
    description: "Thank you for learning, teaching and growing with us this year. May your holidays be filled with joy, health and hope.",
    ctaText: "Celebrate With Us",
    ctaUrl: "/",
    countdownEnabled: true,
  },
  {
    id: "black_friday",
    label: "Black Friday",
    category: "Black Friday Sales & Promotions",
    displayStyle: "modal",
    backgroundColor: "#0B0B0B",
    textColor: "#FFFFFF",
    accentColor: "#F5B301",
    fontFamily: "Inter, sans-serif",
    title: "BLACK FRIDAY IS HERE",
    subtitle: "Limited-time savings on professional training",
    description: "Enrol today and unlock special promotional offers on selected certificate programmes. Offers end soon.",
    ctaText: "View Special Offers",
    ctaUrl: "/programmes",
    countdownEnabled: true,
  },
  {
    id: "new_year",
    label: "New Year",
    category: "New Year Greetings",
    displayStyle: "greeting_card",
    backgroundColor: "#102A43",
    textColor: "#FFFFFF",
    accentColor: "#F6C453",
    fontFamily: "Inter, sans-serif",
    title: "Happy New Year",
    subtitle: "A new year. A new beginning. New opportunities.",
    description: "Start the year with a fresh goal. Explore our programmes and build skills that move your career forward.",
    ctaText: "Explore Programs",
    ctaUrl: "/programmes",
    countdownEnabled: false,
  },
  {
    id: "admissions",
    label: "Admissions",
    category: "Admissions Open Announcements",
    displayStyle: "modal",
    backgroundColor: "#16803C",
    textColor: "#FFFFFF",
    accentColor: "#D4AF37",
    fontFamily: "Inter, sans-serif",
    title: DEFAULT_CALENDAR_COPY.openingBadge,
    subtitle: "Apply online · Self-paced learning starts now",
    description: "Join a practical certificate programme at Africa of Hope School of Professional Studies. Apply online in a few minutes.",
    ctaText: "Apply Now",
    ctaUrl: "/admissions",
    countdownEnabled: true,
  },
  {
    id: "special",
    label: "Special announcement",
    category: "Special Events & Celebrations",
    displayStyle: "bottom_notification",
    backgroundColor: "#1F2937",
    textColor: "#FFFFFF",
    accentColor: "#D4AF37",
    fontFamily: "Inter, sans-serif",
    title: "Special Announcement",
    subtitle: "Important news from Africa of Hope",
    description: "Share a clear message about an event, registration or important update here.",
    ctaText: "Learn More",
    ctaUrl: "/news",
    countdownEnabled: false,
  },
];

type Row = Record<string, unknown>;
const str = (v: unknown, fallback = "") => (v == null ? fallback : typeof v === "string" ? v : String(v));
const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const strArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function mapPromotion(row: Row): Promotion {
  const style = str(row.display_style, "modal") as PromotionDisplayStyle;
  return {
    id: str(row.id),
    title: str(row.title),
    subtitle: str(row.subtitle),
    description: str(row.description),
    category: str(row.category, "General Advertisements"),
    template: str(row.template, "custom"),
    displayStyle: DISPLAY_STYLES.some((s) => s.value === style) ? style : "modal",
    status: str(row.status, "draft") as PromotionStatus,
    bannerImageUrl: str(row.banner_image_url),
    backgroundImageUrl: str(row.background_image_url),
    backgroundColor: str(row.background_color, "#16803C"),
    textColor: str(row.text_color, "#ffffff"),
    accentColor: str(row.accent_color, "#D4AF37"),
    fontFamily: str(row.font_family, "Inter"),
    ctaText: str(row.cta_text),
    ctaUrl: str(row.cta_url),
    secondaryText: str(row.secondary_text),
    secondaryUrl: str(row.secondary_url),
    startsAt: str(row.starts_at),
    endsAt: str(row.ends_at),
    countdownEnabled: row.countdown_enabled === true,
    countdownTarget: str(row.countdown_target),
    locations: strArray(row.locations),
    selectedPages: strArray(row.selected_pages),
    triggerType: row.trigger_type === "delay" ? "delay" : "immediate",
    delaySeconds: num(row.delay_seconds),
    frequency: str(row.frequency, "once_session") as PromotionFrequency,
    autoDismissSeconds: num(row.auto_dismiss_seconds),
    showCloseButton: row.show_close_button !== false,
    priority: num(row.priority),
    createdBy: str(row.created_by),
    publishedAt: str(row.published_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

function toRow(input: Partial<PromotionInput>): Row {
  const row: Row = {};
  if (input.title !== undefined) row.title = input.title.trim();
  if (input.subtitle !== undefined) row.subtitle = input.subtitle.trim();
  if (input.description !== undefined) row.description = input.description.trim();
  if (input.category !== undefined) row.category = input.category;
  if (input.template !== undefined) row.template = input.template;
  if (input.displayStyle !== undefined) row.display_style = input.displayStyle;
  if (input.status !== undefined) row.status = input.status;
  if (input.bannerImageUrl !== undefined) row.banner_image_url = input.bannerImageUrl || null;
  if (input.backgroundImageUrl !== undefined) row.background_image_url = input.backgroundImageUrl || null;
  if (input.backgroundColor !== undefined) row.background_color = input.backgroundColor;
  if (input.textColor !== undefined) row.text_color = input.textColor;
  if (input.accentColor !== undefined) row.accent_color = input.accentColor;
  if (input.fontFamily !== undefined) row.font_family = input.fontFamily;
  if (input.ctaText !== undefined) row.cta_text = input.ctaText.trim();
  if (input.ctaUrl !== undefined) row.cta_url = input.ctaUrl.trim();
  if (input.secondaryText !== undefined) row.secondary_text = input.secondaryText.trim();
  if (input.secondaryUrl !== undefined) row.secondary_url = input.secondaryUrl.trim();
  if (input.startsAt !== undefined) row.starts_at = input.startsAt ? new Date(input.startsAt).toISOString() : null;
  if (input.endsAt !== undefined) row.ends_at = input.endsAt ? new Date(input.endsAt).toISOString() : null;
  if (input.countdownEnabled !== undefined) row.countdown_enabled = input.countdownEnabled;
  if (input.countdownTarget !== undefined) row.countdown_target = input.countdownTarget ? new Date(input.countdownTarget).toISOString() : null;
  if (input.locations !== undefined) row.locations = input.locations;
  if (input.selectedPages !== undefined) row.selected_pages = input.selectedPages;
  if (input.triggerType !== undefined) row.trigger_type = input.triggerType;
  if (input.delaySeconds !== undefined) row.delay_seconds = Math.max(0, Math.round(input.delaySeconds));
  if (input.frequency !== undefined) row.frequency = input.frequency;
  if (input.autoDismissSeconds !== undefined) row.auto_dismiss_seconds = Math.max(0, Math.round(input.autoDismissSeconds));
  if (input.showCloseButton !== undefined) row.show_close_button = input.showCloseButton;
  if (input.priority !== undefined) row.priority = Math.round(input.priority);
  return row;
}

function explainPromotionError(error: { message?: string } | null | undefined): string {
  const msg = error?.message ?? "";
  if (/relation .*promotions.* does not exist|schema cache/i.test(msg)) {
    return "The promotions tables are not ready. Apply the promotions database migration first.";
  }
  if (/permission denied|row-level security/i.test(msg)) {
    return "Your account is not allowed to manage promotions.";
  }
  return msg || "The promotion request failed.";
}

export async function listPublicPromotions(): Promise<Promotion[]> {
  const now = Date.now();
  const { data, error } = await supabase.from("promotions").select("*").order("priority", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(explainPromotionError(error));
  return ((data ?? []) as Row[])
    .map(mapPromotion)
    .filter((p) => {
      if (p.status !== "published" && p.status !== "scheduled") return false;
      const starts = p.startsAt ? new Date(p.startsAt).getTime() : p.publishedAt ? new Date(p.publishedAt).getTime() : 0;
      if (starts && starts > now) return false;
      if (p.endsAt && new Date(p.endsAt).getTime() <= now) return false;
      return true;
    });
}

export async function listAllPromotions(): Promise<Promotion[]> {
  const { data, error } = await supabase.from("promotions").select("*").order("created_at", { ascending: false }).limit(300);
  if (error) throw new Error(explainPromotionError(error));
  return ((data ?? []) as Row[]).map(mapPromotion);
}

export async function createPromotion(input: PromotionInput, userId: string | null): Promise<Promotion> {
  const row: Row = { ...toRow(input), created_by: userId || null, updated_at: new Date().toISOString() };
  if (input.status === "published") row.published_at = new Date().toISOString();
  const { data, error } = await supabase.from("promotions").insert(row).select("*").single();
  if (error) throw new Error(explainPromotionError(error));
  return mapPromotion(data as Row);
}

export async function updatePromotion(id: string, patch: Partial<PromotionInput>): Promise<Promotion> {
  const row: Row = { ...toRow(patch), updated_at: new Date().toISOString() };
  if (patch.status === "published") row.published_at = new Date().toISOString();
  const { data, error } = await supabase.from("promotions").update(row).eq("id", id).select("*").single();
  if (error) throw new Error(explainPromotionError(error));
  return mapPromotion(data as Row);
}

export async function deletePromotion(id: string): Promise<void> {
  await deleteRowById("promotions", id);
}

export async function duplicatePromotion(p: Promotion, userId: string | null): Promise<Promotion> {
  const input: PromotionInput = {
    title: `${p.title} (Copy)`,
    subtitle: p.subtitle,
    description: p.description,
    category: p.category,
    template: p.template,
    displayStyle: p.displayStyle,
    status: "draft",
    bannerImageUrl: p.bannerImageUrl,
    backgroundImageUrl: p.backgroundImageUrl,
    backgroundColor: p.backgroundColor,
    textColor: p.textColor,
    accentColor: p.accentColor,
    fontFamily: p.fontFamily,
    ctaText: p.ctaText,
    ctaUrl: p.ctaUrl,
    secondaryText: p.secondaryText,
    secondaryUrl: p.secondaryUrl,
    startsAt: "",
    endsAt: "",
    countdownEnabled: p.countdownEnabled,
    countdownTarget: p.countdownTarget,
    locations: p.locations,
    selectedPages: p.selectedPages,
    triggerType: p.triggerType,
    delaySeconds: p.delaySeconds,
    frequency: p.frequency,
    autoDismissSeconds: p.autoDismissSeconds,
    showCloseButton: p.showCloseButton,
    priority: p.priority,
  };
  return createPromotion(input, userId);
}

export async function uploadPromotionImage(file: File): Promise<string> {
  const problem = validateFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
  if (problem) throw new Error(problem);
  return uploadSiteAsset("promotions", file);
}

export async function listPromotionCategories(): Promise<PromotionCategory[]> {
  const { data, error } = await supabase.from("promotion_categories").select("id,name,is_custom").order("name");
  if (error) throw new Error(explainPromotionError(error));
  return ((data ?? []) as Row[]).map((r) => ({ id: str(r.id), name: str(r.name), isCustom: r.is_custom !== false }));
}

export async function addPromotionCategory(name: string, userId: string | null): Promise<PromotionCategory> {
  const clean = name.trim();
  if (!clean) throw new Error("Enter a category name.");
  const { data, error } = await supabase.from("promotion_categories").insert({ name: clean, is_custom: true, created_by: userId || null }).select("id,name,is_custom").single();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) throw new Error("That category already exists.");
    throw new Error(explainPromotionError(error));
  }
  const r = data as Row;
  return { id: str(r.id), name: str(r.name), isCustom: r.is_custom !== false };
}

export async function deletePromotionCategory(id: string): Promise<void> {
  await deleteRowById("promotion_categories", id);
}

export async function loadPromotionStats(fromIso?: string, toIso?: string): Promise<PromotionStatsRow[]> {
  const { data, error } = await supabase.rpc("promotion_stats", { p_from: fromIso || null, p_to: toIso || null });
  if (error) throw new Error(explainPromotionError(error));
  return ((data ?? []) as Row[]).map((r) => ({
    promotionId: str(r.promotion_id),
    impressions: num(r.impressions),
    uniqueVisitors: num(r.unique_visitors),
    clicks: num(r.clicks),
    dismissals: num(r.dismissals),
  }));
}

export async function logPromotionActivity(
  action: string,
  promotion: { id?: string; title?: string } | null,
  actor: { id?: string; name?: string } | null,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await supabase.from("promotion_activity_log").insert({
      promotion_id: promotion?.id || null,
      title: promotion?.title || "",
      action,
      actor_id: actor?.id || null,
      actor_name: actor?.name || "",
      details,
    });
  } catch {
    /* activity log is best effort */
  }
}

export async function listPromotionActivity(): Promise<PromotionActivity[]> {
  const { data, error } = await supabase.from("promotion_activity_log").select("id,promotion_id,title,action,actor_name,details,created_at").order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(explainPromotionError(error));
  return ((data ?? []) as Row[]).map((r) => ({
    id: str(r.id),
    promotionId: r.promotion_id ? str(r.promotion_id) : null,
    title: str(r.title),
    action: str(r.action),
    actorName: str(r.actor_name),
    details: (r.details as Record<string, unknown>) ?? {},
    createdAt: str(r.created_at),
  }));
}

export function promotionPhase(p: Promotion, now = Date.now()): PromotionPhase {
  if (p.status === "draft") return "Draft";
  if (p.status === "paused") return "Paused";
  if (p.status === "archived") return "Archived";
  const starts = p.startsAt ? new Date(p.startsAt).getTime() : p.publishedAt ? new Date(p.publishedAt).getTime() : 0;
  if (p.status === "scheduled" || starts > now) return "Scheduled";
  if (p.endsAt && new Date(p.endsAt).getTime() <= now) return "Expired";
  return "Active";
}

export interface PromotionContext {
  surface: "public" | "portal";
  role?: string;
  path?: string;
  pageKey?: string | null;
  view?: string;
}

export function promotionMatches(p: Promotion, ctx: PromotionContext): boolean {
  const locs = new Set(p.locations);
  if (ctx.surface === "public") {
    if (locs.has("public_site")) return true;
    if (locs.has("public_home") && (ctx.path === "/" || ctx.pageKey === "home")) return true;
    if (locs.has("public_selected")) {
      return p.selectedPages.some((page) => page === `public:${ctx.pageKey}` || page === `public:${ctx.path}`);
    }
    return false;
  }
  if (locs.has("portal_all")) return true;
  const role = ctx.role ?? "";
  const roleLoc = role === "Student" ? "portal_student" : role === "Teacher-Instructor" ? "portal_teacher" : /parent/i.test(role) ? "portal_parent" : /alumni/i.test(role) ? "portal_alumni" : "";
  if (roleLoc && locs.has(roleLoc)) return true;
  if (locs.has("portal_selected")) return p.selectedPages.includes(`portal:${ctx.view}`);
  return false;
}

const VISITOR_KEY = "aoh-promo-visitor";
const lastKey = (id: string) => `aoh-promo:last:${id}`;
const onceKey = (id: string) => `aoh-promo:once:${id}`;
const sessionKey = (id: string) => `aoh-promo:seen:${id}`;

function readStorage(kind: "local" | "session", key: string): string | null {
  try {
    return (kind === "local" ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(kind: "local" | "session", key: string, value: string) {
  try {
    (kind === "local" ? localStorage : sessionStorage).setItem(key, value);
  } catch {
    /* storage may be blocked */
  }
}

export function getPromotionVisitorId(): string {
  let id = readStorage("local", VISITOR_KEY);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    writeStorage("local", VISITOR_KEY, id);
  }
  return id;
}

export function promotionShouldShow(p: Promotion, now = Date.now()): boolean {
  if (p.frequency === "every_visit") return true;
  if (p.frequency === "once_session") return !readStorage("session", sessionKey(p.id));
  if (p.frequency === "once") return !readStorage("local", onceKey(p.id));
  const last = Number(readStorage("local", lastKey(p.id)) || 0);
  if (!last) return true;
  const windowMs = p.frequency === "every_24h" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return now - last >= windowMs;
}

export function markPromotionShown(p: Promotion): void {
  const now = String(Date.now());
  writeStorage("local", lastKey(p.id), now);
  writeStorage("session", sessionKey(p.id), now);
  if (p.frequency === "once") writeStorage("local", onceKey(p.id), now);
}

export function markPromotionDismissed(p: Promotion): void {
  const now = String(Date.now());
  writeStorage("local", lastKey(p.id), now);
  if (p.frequency === "once") writeStorage("local", onceKey(p.id), now);
}

export async function trackPromotionEvent(promotionId: string, eventType: "impression" | "click" | "dismiss", path: string): Promise<void> {
  try {
    await supabase.from("promotion_events").insert({
      promotion_id: promotionId,
      event_type: eventType,
      visitor_id: getPromotionVisitorId(),
      path: path.slice(0, 240),
    });
  } catch {
    /* analytics is best effort */
  }
}

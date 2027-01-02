import { supabase } from "@/aoh/integrations/supabase/client";
import type {
  AcademicCalendarEvent,
  Announcement,
  AppState,
  Assignment,
  AttendanceStatus,
  Certificate,
  Cohort,
  FeeTransaction,
  HomeSectionKey,
  PortalThemeSettings,
  Program,
  Submission,
  SystemSettings,
  User,
  WebsiteSettings,
} from "../types";
import { defaultSettings, defaultThemeSettings, defaultWebsiteSettings } from "./defaults";
import { CATALOG_2026 } from "./programCatalog2026";
import { programIsPublished, removeDemoPublicData } from "../lib/publicSiteData";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLES, type PermissionKey } from "../lib/permissions";
import { resolveCertificateBranding } from "../lib/certificateBrand";
import { mapCertificateRow } from "../lib/certificates";
import { normalizePublicPages } from "../lib/publicPages";
import { DEFAULT_CAMPUS_LIFE } from "./publicPresentation";
import { DEFAULT_ACADEMIC_CALENDAR, applyCalendarCopyDeep, calendarCopy } from "../lib/academicCalendar";

export type Row = Record<string, unknown>;

import { newId } from "@/aoh/lib/ids";

export const uid = newId;
export const today = () => new Date().toISOString().slice(0, 10);

const txt = (v: unknown, fallback = "") => (v === null || v === undefined ? fallback : String(v));
const ids = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)) : []);
const num = (p: Row, key: string, fallback = 0) => {
  const v = p[key];
  return v === null || v === undefined ? fallback : Number(v);
};
const flag = (p: Row, key: string, fallback: boolean) => {
  const value = p[key];
  if (typeof value === "boolean") return value;
  // Stored flags come back as 1 / 0.
  if (value === 1 || value === 0) return value === 1;
  return fallback;
};

function mapUser(p: Row, cohortIds: string[]): User {
  return {
    id: txt(p.id),
    accountNumber: p.account_number == null ? undefined : txt(p.account_number),
    name: txt(p.name) || txt(p.full_name) || txt(p.email) || "Unnamed member",
    email: txt(p.email),
    phone: txt(p.phone),
    role: (txt(p.role, "Student") as User["role"]) || "Student",
    status: (txt(p.status, "Pending Approval") as User["status"]) || "Pending Approval",
    joinedDate: txt(p.joined_date, today()).slice(0, 10),
    title: p.title ? txt(p.title) : undefined,
    programIds: ids(p.program_ids),
    cohortIds,
    note: p.note ? txt(p.note) : undefined,
    documents: p.documents ? txt(p.documents) : undefined,
    avatarUrl: p.avatar_url ? txt(p.avatar_url) : undefined,
    coverUrl: p.cover_url ? txt(p.cover_url) : undefined,
    bio: p.bio ? txt(p.bio) : undefined,
    address: p.address ? txt(p.address) : undefined,
    dateOfBirth: p.date_of_birth ? txt(p.date_of_birth).slice(0, 10) : undefined,
    schoolPolicyAcceptedAt: p.school_policy_accepted_at ? txt(p.school_policy_accepted_at) : null,
    isOnline: p.is_online === true,
    lastSeenAt: p.last_seen_at ? txt(p.last_seen_at) : null,
  };
}

export function settingsRow(
  settings: SystemSettings,
  websiteSettings: WebsiteSettings,
  themeSettings: PortalThemeSettings,
) {
  return {
    academy_name: settings.academyName,
    motto: settings.motto,
    contact_email: settings.contactEmail,
    contact_phone: settings.contactPhone,
    address: settings.address,
    accreditation_no: settings.accreditationNo,
    currency: settings.currency,
    academic_year: settings.academicYear,
    semester: settings.semester,
    self_registration_open: settings.selfRegistrationOpen,
    student_id_prefix: settings.studentIdPrefix,
    pass_mark: settings.passMark,
    min_attendance: settings.minAttendance,
    site_published: settings.sitePublished,
    marketing_banner: settings.marketingBanner,
    intake_status: settings.intakeStatus,
    featured_program_ids: settings.featuredProgramIds,
    assistant_enabled: settings.assistantEnabled,
    website_settings: websiteSettings,
    theme_settings: themeSettings,
  };
}

function explainSettingsError(message: string): string {
  if (/column .* does not exist|schema cache|could not find the table/i.test(message)) {
    return "System settings are not fully configured in the database yet. Ask an administrator to apply the latest portal migration, then save again.";
  }
  if (/permission denied|row-level security|42501/i.test(message)) {
    return "You don't have permission to save these settings. Sign in as a Super Admin or School Admin.";
  }
  if (/PUBLIC_SETTINGS_INVALID/i.test(message)) {
    return "Review Public design & About page and PWA & favicon: use the displayed text limits, unique section IDs and HTTPS or local image and button URLs.";
  }
  if (/fetch|network|connection|timeout/i.test(message)) {
    return "Publishing could not be confirmed because the connection was interrupted. Your draft is retained. Check the live website before trying again.";
  }
  return "Settings could not be saved. Your draft is retained. Check the live website and your account permissions before trying again.";
}

/**
 * Writes one settings patch to the singleton system_settings row.
 * Uses the existing row's real primary key without changing it. New rows use
 * the database's ID default. Reports a miss instead of pretending success.
 */
export async function persistSettingsPatch(patch: Record<string, unknown>): Promise<string | null> {
  // The table can hold more than one row (older deployments inserted a row per
  // save). Always read and write the newest row, so the CMS saves the row the
  // public site reads instead of an arbitrary one.
  const existing = await supabase
    .from("system_settings")
    .select("id")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing.error) return explainSettingsError(existing.error.message);

  const writeExisting = async (rowId: unknown) => {
    const { data, error } = await supabase
      .from("system_settings")
      .update(patch)
      .eq("id", rowId)
      .select("id");
    if (error) return explainSettingsError(error.message);
    if (!data?.length) {
      return "Settings were not saved. Your account may not have permission to update system settings.";
    }
    return null;
  };

  const rowId = existing.data?.id;
  if (rowId !== undefined && rowId !== null) return writeExisting(rowId);

  const inserted = await supabase.from("system_settings").insert(patch).select("id");
  if (!inserted.error) {
    return inserted.data?.length ? null : "Settings were not saved. No settings row was returned.";
  }
  if (/duplicate key|unique/i.test(inserted.error.message)) {
    const retry = await supabase
      .from("system_settings")
      .select("id")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (retry.data && retry.data.id !== undefined && retry.data.id !== null) {
      return writeExisting(retry.data.id);
    }
    return "A settings row exists but this account cannot update it. Sign in as a Super Admin or School Admin.";
  }
  return explainSettingsError(inserted.error.message);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeObject<T extends Record<string, unknown>>(defaults: T, raw: unknown): T {
  if (!isPlainObject(raw)) return defaults;
  const out: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const defaultValue = defaults[key];
    const rawValue = raw[key];
    if (rawValue === undefined) continue;
    if (Array.isArray(defaultValue)) {
      // A saved array wins even when empty, so deletes made in the CMS stick.
      out[key] = Array.isArray(rawValue) ? rawValue : defaultValue;
    } else if (isPlainObject(defaultValue)) {
      out[key] = mergeObject(defaultValue as Record<string, unknown>, rawValue);
    } else {
      out[key] = rawValue;
    }
  }
  return out as T;
}

/**
 * A saved `home.order` array wins as-is (see `mergeObject` above), so a site
 * that saved its section order before a new homepage section was registered
 * (e.g. "summary") would otherwise never see that section in the CMS reorder
 * list or on the public site. Append any registry key missing from the saved
 * order — "summary" goes first since it's meant to lead the page — so both
 * AdminWebsiteSettings and PublicMarketingSite can treat `home.order` as
 * always-complete and never special-case a missing key.
 */
function normalizeHomeOrder(order: HomeSectionKey[], knownOrder: HomeSectionKey[]): HomeSectionKey[] {
  const present = new Set(order);
  const missing = knownOrder.filter((key) => !present.has(key));
  if (missing.length === 0) return order;
  const rest = missing.filter((key) => key !== "summary");
  return missing.includes("summary") ? ["summary", ...order, ...rest] : [...order, ...rest];
}

/**
 * Deep-merges a saved `website_settings` JSON blob onto the current defaults,
 * so adding a new CMS field (or renaming an old one's defaults) never leaves a
 * section blank for sites that saved before the field existed. `data:` image
 * URLs saved by the old ImageBox still render — they're just strings here.
 */
export function mergeWebsiteSettings(
  defaults: WebsiteSettings,
  raw: unknown,
): WebsiteSettings {
  const merged = mergeObject(defaults as unknown as Record<string, unknown>, raw) as unknown as WebsiteSettings;
  // One-time presentation upgrade for saved settings, not a database rewrite.
  // Saving the CMS carries this revision forward so future uploads still win.
  const revision = raw && typeof raw === "object" ? (raw as { brandRevision?: number }).brandRevision : undefined;
  if ((revision ?? 0) < 3) {
    const logo = "/logo/aoh-logo.png";
    merged.brandRevision = 3;
    const saved = raw && typeof raw === "object" ? (raw as Partial<WebsiteSettings>) : {};
    // Never clobber a published custom brand: only fill assets the site never set.
    if (!saved.logoUrl) merged.logoUrl = logo;
    if (!saved.faviconUrl) merged.faviconUrl = "/favicon.png";
    const savedLogos = saved.logos as WebsiteSettings["logos"] | undefined;
    merged.logos = {
      header: savedLogos?.header || logo,
      footer: savedLogos?.footer || logo,
      portal: savedLogos?.portal || logo,
      auth: savedLogos?.auth || logo,
      certificate: savedLogos?.certificate || logo,
    };
  }
  // Seed the owner-approved founder once, preserving other published profiles.
  // Publishing records the revision so subsequent deletes/visibility edits stick.
  const teamRevision = raw && typeof raw === "object" ? (raw as { teamRevision?: number }).teamRevision : undefined;
  if ((teamRevision ?? 0) < 1) {
    const founder = defaults.team.members[0];
    const members = Array.isArray(merged.team.members) ? merged.team.members : [];
    const existing = founder ? members.findIndex((member) => member.id === founder.id || /shedrick.*nungehn/i.test(member.name)) : -1;
    merged.teamRevision = 1;
    merged.team = {
      ...merged.team,
      enabled: true,
      title: merged.team.title === "Meet our staff" ? defaults.team.title : merged.team.title,
      description: merged.team.description || defaults.team.description,
      members: founder ? (existing < 0 ? [founder, ...members] : members.map((member, index) => index === existing ? { ...founder, ...member, id: founder.id } : member)) : members,
    };
  }
  // Certificate wording/signatories are saved inside the same settings blob.
  // Older saved settings have no `certificate` key, so resolve it explicitly
  // instead of letting the defaults-only merge drop it.
  const savedCertificate =
    raw && typeof raw === "object" ? (raw as { certificate?: unknown }).certificate : undefined;
  // pageImages is an open map (one key per public page), so the default-key
  // merge above would drop every saved banner URL. Keep the saved map as-is.
  const rawPublish = raw && typeof raw === "object" ? (raw as { siteRevision?: unknown; sitePublishedAt?: unknown }) : null;
  merged.siteRevision = typeof rawPublish?.siteRevision === "number" ? rawPublish.siteRevision : 0;
  merged.sitePublishedAt = typeof rawPublish?.sitePublishedAt === "string" ? rawPublish.sitePublishedAt : "";
  const savedSnapshot = raw && typeof raw === "object" ? (raw as { publicSnapshot?: unknown }).publicSnapshot : undefined;
  merged.publicSnapshot =
    savedSnapshot && typeof savedSnapshot === "object"
      ? (savedSnapshot as WebsiteSettings["publicSnapshot"])
      : undefined;
  const savedPageImages =
    raw && typeof raw === "object" && isPlainObject((raw as { pageImages?: unknown }).pageImages)
      ? (Object.fromEntries(
          Object.entries((raw as { pageImages: Record<string, unknown> }).pageImages).filter(
            ([, value]) => typeof value === "string" && value.trim().length > 0,
          ),
        ) as WebsiteSettings["pageImages"])
      : ({} as WebsiteSettings["pageImages"]);
  const withCertificate = {
    ...merged,
    certificate: resolveCertificateBranding(savedCertificate),
  };
  return removeDemoPublicData({
    ...withCertificate,
    campusLife: {
      ...DEFAULT_CAMPUS_LIFE,
      ...((withCertificate as unknown as Record<string, unknown>).campusLife as object | undefined ?? {}),
      gallery: (Array.isArray((withCertificate as unknown as { campusLife?: { gallery?: unknown } }).campusLife?.gallery)
        ? (withCertificate as unknown as { campusLife: { gallery: unknown[] } }).campusLife.gallery : [...DEFAULT_CAMPUS_LIFE.gallery]
      ).map((g, i) => {
        const item = (g ?? {}) as Partial<import('./publicPresentation').CampusGalleryItem>;
        return {
          id: String(item.id || `gallery-${i}`),
          caption: String(item.caption || `Campus photo ${i + 1}`),
          tag: String(item.tag || 'Campus'),
          image: String(item.image || ''),
        };
      }).filter((g) => g.image),
      events: (Array.isArray((withCertificate as unknown as { campusLife?: { events?: unknown } }).campusLife?.events)
        ? (withCertificate as unknown as { campusLife: { events: import('./publicPresentation').CampusEventItem[] } }).campusLife.events : [...DEFAULT_CAMPUS_LIFE.events]) as import('./publicPresentation').CampusEventItem[],
      jobs: (Array.isArray((withCertificate as unknown as { campusLife?: { jobs?: unknown } }).campusLife?.jobs)
        ? (withCertificate as unknown as { campusLife: { jobs: import('./publicPresentation').CampusJobItem[] } }).campusLife.jobs : [...DEFAULT_CAMPUS_LIFE.jobs]) as import('./publicPresentation').CampusJobItem[],
      spotlights: (Array.isArray((withCertificate as unknown as { campusLife?: { spotlights?: unknown } }).campusLife?.spotlights)
        ? (withCertificate as unknown as { campusLife: { spotlights: import('./publicPresentation').CampusSpotlight[] } }).campusLife.spotlights : [...DEFAULT_CAMPUS_LIFE.spotlights]) as import('./publicPresentation').CampusSpotlight[],
      aid: (Array.isArray((withCertificate as unknown as { campusLife?: { aid?: unknown } }).campusLife?.aid)
        ? (withCertificate as unknown as { campusLife: { aid: import('./publicPresentation').CampusAidItem[] } }).campusLife.aid : [...DEFAULT_CAMPUS_LIFE.aid]) as import('./publicPresentation').CampusAidItem[],
      resources: (Array.isArray((withCertificate as unknown as { campusLife?: { resources?: unknown } }).campusLife?.resources)
        ? (withCertificate as unknown as { campusLife: { resources: import('./publicPresentation').CampusResourceItem[] } }).campusLife.resources : [...DEFAULT_CAMPUS_LIFE.resources]) as import('./publicPresentation').CampusResourceItem[],
      feePlans: (Array.isArray((withCertificate as unknown as { campusLife?: { feePlans?: unknown } }).campusLife?.feePlans)
        ? (withCertificate as unknown as { campusLife: { feePlans: import('./publicPresentation').CampusFeePlan[] } }).campusLife.feePlans : [...DEFAULT_CAMPUS_LIFE.feePlans]) as import('./publicPresentation').CampusFeePlan[],
      sectionTitles: {
        ...DEFAULT_CAMPUS_LIFE.sectionTitles,
        ...((withCertificate as unknown as { campusLife?: { sectionTitles?: object } }).campusLife?.sectionTitles ?? {}),
      },
      sectionBodies: {
        ...DEFAULT_CAMPUS_LIFE.sectionBodies,
        ...((withCertificate as unknown as { campusLife?: { sectionBodies?: object } }).campusLife?.sectionBodies ?? {}),
      },
      tabs: {
        ...DEFAULT_CAMPUS_LIFE.tabs,
        ...((withCertificate as unknown as { campusLife?: { tabs?: object } }).campusLife?.tabs ?? {}),
      },
    },
    pageImages: savedPageImages,
    pages: normalizePublicPages(
      (withCertificate as unknown as Record<string, unknown>).pages,
      savedPageImages as Record<string, string>,
    ),
    header: {
      ...withCertificate.header,
      loginText: /portal/i.test(withCertificate.header?.loginText || "") && !/school portal/i.test(withCertificate.header?.loginText || "")
        ? "School Portal login"
        : (withCertificate.header?.loginText || "School Portal login"),
    },
    home: { ...withCertificate.home, order: normalizeHomeOrder(withCertificate.home.order, defaults.home.order) },
    // Preserve an older site's chosen ordering when upgrading to the full layout.
    publicLayout: isPlainObject(raw) && Array.isArray(raw.publicLayout) ? merged.publicLayout : (() => {
      const previous = normalizeHomeOrder(withCertificate.home.order, defaults.home.order);
      let index = 0;
      return (defaults.publicLayout || []).map(key => previous.includes(key as HomeSectionKey) ? previous[index++] : key);
    })(),
  });
}

/**
 * Deep-merges a saved `theme_settings` JSON blob onto the current defaults, so
 * adding a new appearance field never leaves it blank for portals that saved
 * their theme before the field existed.
 */
export function mergeThemeSettings(
  defaults: PortalThemeSettings,
  raw: unknown,
): PortalThemeSettings {
  return mergeObject(defaults as unknown as Record<string, unknown>, raw) as unknown as PortalThemeSettings;
}

function mapSettings(
  row: Row | null,
  fallback: SystemSettings,
  fallbackWebsite: WebsiteSettings,
  fallbackTheme: PortalThemeSettings,
): { settings: SystemSettings; websiteSettings: WebsiteSettings; themeSettings: PortalThemeSettings } {
  if (!row) return { settings: fallback, websiteSettings: fallbackWebsite, themeSettings: fallbackTheme };
  const raw = row.website_settings;
  const websiteSettings =
    raw && typeof raw === "object" && Object.keys(raw as object).length
      ? mergeWebsiteSettings(fallbackWebsite, raw)
      : fallbackWebsite;
  const rawTheme = row.theme_settings;
  const themeSettings =
    rawTheme && typeof rawTheme === "object" && Object.keys(rawTheme as object).length
      ? mergeThemeSettings(fallbackTheme, rawTheme)
      : fallbackTheme;
  return {
    settings: {
      academyName: txt(row.academy_name, fallback.academyName),
      motto: txt(row.motto, fallback.motto),
      contactEmail: txt(row.contact_email, fallback.contactEmail),
      contactPhone: txt(row.contact_phone, fallback.contactPhone),
      address: txt(row.address, fallback.address),
      accreditationNo: txt(row.accreditation_no, fallback.accreditationNo),
      currency: txt(row.currency, fallback.currency),
      academicYear: txt(row.academic_year, fallback.academicYear),
      semester: txt(row.semester, fallback.semester),
      selfRegistrationOpen: flag(row, "self_registration_open", fallback.selfRegistrationOpen),
      studentIdPrefix: txt(row.student_id_prefix, fallback.studentIdPrefix),
      passMark: num(row, "pass_mark", fallback.passMark),
      minAttendance: num(row, "min_attendance", fallback.minAttendance),
      sitePublished: flag(row, "site_published", fallback.sitePublished),
      marketingBanner: txt(row.marketing_banner, fallback.marketingBanner),
      intakeStatus: txt(row.intake_status, fallback.intakeStatus),
      featuredProgramIds: ids(row.featured_program_ids),
      assistantEnabled: flag(row, "assistant_enabled", fallback.assistantEnabled),
    },
    websiteSettings,
    themeSettings,
  };
}

export interface SettingsLoadStatus {
  /** A system_settings row was read. False means the CMS is still on local defaults. */
  configured: boolean;
  /** The row has a saved website_settings document, not just starter copy. */
  websitePublished: boolean;
  readError: string | null;
}

export interface FetchResult {
  state: AppState;
  /** Tables the current visitor could not read; their slices keep the previous values. */
  failed: string[];
  settingsStatus: SettingsLoadStatus;
}

/**
 * Reads every portal table and maps the snake_case rows onto the app model.
 * One unreadable table (for example a permission error for anonymous visitors)
 * no longer discards everything else: its slice keeps the previous value.
 * Throws only when no table could be read at all.
 */
export async function fetchState(
  previous: AppState,
  options: { publicOnly?: boolean } = {},
): Promise<FetchResult> {
  const publicOnly = Boolean(options.publicOnly);
  // Anonymous visitors can only read the four public tables. Skip the private
  // requests so a public page load sends four requests instead of fourteen
  // (ten of them used to fail with 401 on every load and every poll).
  const skip = () => Promise.resolve({ data: null, error: null });
  // Production perf: cap the fast-growing tables so one enrolment surge
  // cannot turn every boot into a multi-MB `select *`. Catalogues stay
  // uncapped (tens of rows); transactional slices keep the most recent
  // 1000 rows and preserve the previous slice when a read fails.
  const [
    profiles,
    programs,
    modules,
    cohorts,
    links,
    attendance,
    assignments,
    submissions,
    fees,
    certificates,
    announcements,
    settings,
    permissionsRows,
    rolePermissionRows,
    roleRows,
    calendarRows,
  ] = await Promise.all([
    publicOnly ? skip() : supabase.from("profiles").select("*").limit(2000),
    supabase.from("programs").select("*").order("created_at", { ascending: true }),
    supabase.from("program_modules").select("*"),
    publicOnly
      ? supabase.rpc("get_public_intakes")
      : supabase.from("cohorts").select("*").order("created_at", { ascending: true }),
    publicOnly ? skip() : supabase.from("cohort_students").select("*").limit(5000),
    publicOnly ? skip() : supabase.from("attendance").select("*").order("attendance_date", { ascending: false }).limit(1000),
    publicOnly ? skip() : supabase.from("assignments").select("*").limit(1000),
    publicOnly ? skip() : supabase.from("submissions").select("*").order("submitted_at", { ascending: false }).limit(1000),
    publicOnly ? skip() : supabase.from("fee_transactions").select("*").order("transaction_date", { ascending: false }).limit(1000),
    publicOnly ? skip() : supabase.from("certificates").select("*").limit(2000),
    supabase.from("announcements").select("*").order("published_date", { ascending: false }).limit(200),
    // Newest row wins when the table holds duplicate settings rows.
    supabase.from("system_settings").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    publicOnly ? skip() : supabase.from("permissions").select("*"),
    publicOnly ? skip() : supabase.from("role_permissions").select("*"),
    publicOnly ? skip() : supabase.from("roles").select("name,label,description,sort,is_system").order("sort", { ascending: true }),
    supabase.from("academic_calendar_events").select("*").order("sort_order", { ascending: true }),
  ]);

  const results = {
    profiles,
    programs,
    program_modules: modules,
    cohorts,
    cohort_students: links,
    attendance,
    assignments,
    submissions,
    fee_transactions: fees,
    certificates,
    announcements,
    system_settings: settings,
    permissions: permissionsRows,
    role_permissions: rolePermissionRows,
    roles: roleRows,
    academic_calendar_events: calendarRows,
  };
  const failed = Object.entries(results)
    .filter(([, res]) => res.error)
    .map(([table]) => table);
  if (failed.length === Object.keys(results).length) {
    throw new Error(settings.error?.message ?? "No portal data could be read");
  }
  const bad = (...tables: (keyof typeof results)[]) => tables.some((t) => results[t].error);

  // Only active cohort links belong in current student access. Inactive links
  // stay in the table for history but must not keep a cancelled plan on the
  // student dashboard.
  const linkRows = ((links.data ?? []) as Row[]).filter((l) => l.active !== false);
  const users = ((profiles.data ?? []) as Row[]).map((p) =>
    mapUser(
      p,
      linkRows
        .filter((l) => txt(l.student_id) === txt(p.id))
        .map((l) => txt(l.cohort_id)),
    ),
  );

  const moduleRows = (modules.data ?? []) as Row[];  const mappedPrograms: Program[] = ((programs.data ?? []) as Row[]).map((p) => ({
    id: txt(p.id),
    courseNumber: p.course_number == null ? undefined : txt(p.course_number),
    code: txt(p.code) || undefined,
    title: txt(p.title) || txt(p.name),
    published: programIsPublished(p),
    closed: flag(p, "closed", false),
    expiresAt: p.expires_at ? txt(p.expires_at) : undefined,
    selfPacedEnabled: flag(p, "self_paced_enabled", false),
    selfPacedRequiresApproval: flag(p, "self_paced_requires_approval", false),
    category: txt(p.category),
    skillCategory: txt(p.skill_category) || undefined,
    programmeCategory: txt(p.programme_category) || undefined,
    objectives: txt(p.course_objectives),
    learningOutcomes: txt(p.learning_outcomes),
    totalLearningHours: p.total_learning_hours == null ? null : num(p, "total_learning_hours"),
    durationWeeks: num(p, "duration_weeks"),
    durationDays: p.duration_days == null || num(p, "duration_days") <= 0 ? undefined : num(p, "duration_days"),
    tuition: num(p, "tuition"),
    registrationFee: p.registration_fee == null ? num(p, "tuition") : num(p, "registration_fee"),
    tuitionSponsored: flag(p, "tuition_sponsored", true),
    tuitionNote: txt(p.tuition_note),
    paymentArrangements: txt(p.payment_arrangements),
    assessmentRequirements: txt(p.assessment_requirements),
    awardType: txt(p.award_type) || undefined,
    instructorId: p.instructor_id ? txt(p.instructor_id) : undefined,
    certification: txt(p.certification),
    description: txt(p.description),
    entryRequirements: txt(p.entry_requirements),
    imageUrl: p.image_url ? txt(p.image_url) : undefined,
    studyPlan: p.study_plan ? txt(p.study_plan) : undefined,
    deliveryModes: (Array.isArray(p.delivery_modes)
      ? (p.delivery_modes as string[])
      : typeof p.delivery_mode === "string"
        ? [p.delivery_mode]
        : []
    ).filter((m) => m === "online" || m === "blended" || m === "onsite") as Program["deliveryModes"],
    modules: moduleRows
      .filter((m) => txt(m.program_id) === txt(p.id))
      .sort((a, b) => num(a, "position") - num(b, "position"))
      .map((m) => ({
        id: txt(m.id),
        title: txt(m.title) || txt(m.name),
        weeks: num(m, "weeks", 1),
        summary: txt(m.summary),
      })),
  }));

  const mappedCohorts: Cohort[] = ((cohorts.data ?? []) as Row[]).map((c) => ({
    id: txt(c.id),
    name: txt(c.name),
    programId: txt(c.program_id),
    teacherId: txt(c.teacher_id),
    startDate: txt(c.start_date).slice(0, 10),
    endDate: txt(c.end_date).slice(0, 10),
    room: txt(c.room),
    studentIds: linkRows.filter((l) => txt(l.cohort_id) === txt(c.id)).map((l) => txt(l.student_id)),
    learningMode: (txt(c.learning_mode) || null) as Cohort["learningMode"],
    intakeName: txt(c.intake_name) || undefined,
    intakeNumber: txt(c.intake_number) || undefined,
    sessionSchedule: (txt(c.session_schedule) || null) as Cohort["sessionSchedule"],
    registrationDeadline: c.registration_deadline ? txt(c.registration_deadline).slice(0, 10) : null,
    enrollmentStatus: (txt(c.enrollment_status) || undefined) as Cohort["enrollmentStatus"],
  }));

  const settingsPair = mapSettings(
    (settings.data as Row | null) ?? null,
    defaultSettings,
    defaultWebsiteSettings,
    defaultThemeSettings,
  );

  const permissionCatalogue = ((permissionsRows.data ?? []) as Row[]).length
    ? ((permissionsRows.data ?? []) as Row[])
        .map((p) => ({
          key: txt(p.key),
          group: txt(p.grp),
          label: txt(p.label),
          description: txt(p.description),
          sort: num(p, "sort"),
        }))
        .sort((a, b) => a.sort - b.sort)
    : PERMISSIONS;

  const rolePermissionData = (rolePermissionRows.data ?? []) as Row[];
  const rolePermissions: Record<string, string[]> = rolePermissionData.length
    ? rolePermissionData.reduce<Record<string, string[]>>((acc, row) => {
        const role = txt(row.role);
        const permission = txt(row.permission);
        if (!role || !permission) return acc;
        (acc[role] ??= []).push(permission);
        return acc;
      }, {})
    : (DEFAULT_ROLE_PERMISSIONS as unknown as Record<string, PermissionKey[]>);

  const liveRoles = ((roleRows.data ?? []) as Row[]).map((r) => ({
    name: txt(r.name) as AppState["roles"][number]["name"],
    label: txt(r.label) || txt(r.name),
    description: txt(r.description),
    sort: num(r, "sort"),
    isSystem: flag(r, "is_system", true),
  })).filter((r) => r.name);

  const state: AppState = {
    users,
    roles: liveRoles.length ? liveRoles : (previous.roles?.length ? previous.roles : ROLES.map((name, index) => ({ name, label: name, description: "", sort: (index + 1) * 10, isSystem: true }))),
    programs: mappedPrograms.length > 0 ? mappedPrograms : CATALOG_2026,
    cohorts: mappedCohorts,
    attendance: ((attendance.data ?? []) as Row[]).map((a) => ({
      id: txt(a.id),
      cohortId: txt(a.cohort_id),
      studentId: txt(a.student_id),
      date: txt(a.attendance_date).slice(0, 10),
      status: (txt(a.status, "Present") as AttendanceStatus) || "Present",
    })),
    assignments: ((assignments.data ?? []) as Row[]).map((a) => ({
      id: txt(a.id),
      cohortId: txt(a.cohort_id),
      title: txt(a.title),
      dueDate: txt(a.due_date).slice(0, 10),
      maxMarks: num(a, "max_marks", 100),
      description: txt(a.description),
      timeLimitMinutes: a.time_limit_minutes === null || a.time_limit_minutes === undefined ? null : Number(a.time_limit_minutes),
      category: (txt(a.category, "assignment") as Assignment["category"]) || "assignment",
      assignmentType: txt(a.assignment_type, "individual") === "group" ? "group" : "individual",
      lateAllowed: a.late_allowed === null || a.late_allowed === undefined ? true : Boolean(a.late_allowed),
      latePenaltyPercent: a.late_penalty_percent === null || a.late_penalty_percent === undefined ? 0 : Number(a.late_penalty_percent),
      resubmissionAllowed: Boolean(a.resubmission_allowed),
      maxResubmissions: a.max_resubmissions === null || a.max_resubmissions === undefined ? 1 : Number(a.max_resubmissions),
      peerReviewEnabled: Boolean(a.peer_review_enabled),
      peerReviewsRequired: a.peer_reviews_required === null || a.peer_reviews_required === undefined ? 0 : Number(a.peer_reviews_required),
      peerReviewDueAt: a.peer_review_due_at ? txt(a.peer_review_due_at).slice(0, 10) : null,
      learningUnitId: a.learning_unit_id ? txt(a.learning_unit_id) : null,
      gradeWeight: a.grade_weight === null || a.grade_weight === undefined ? 0 : Number(a.grade_weight),
    })),
    submissions: ((submissions.data ?? []) as Row[]).map((s) => ({
      id: txt(s.id),
      assignmentId: txt(s.assignment_id),
      studentId: txt(s.student_id),
      submittedAt: s.submitted_at ? txt(s.submitted_at) : null,
      marks: s.marks === null || s.marks === undefined ? null : Number(s.marks),
      feedback: txt(s.feedback),
      status: (txt(s.status, "Missing") as "In Progress" | "Submitted" | "Graded" | "Missing") || "Missing",
      responseText: txt(s.response_text),
      attachmentPath: s.attachment_path ? txt(s.attachment_path) : null,
      startedAt: s.started_at ? txt(s.started_at) : null,
      isLate: Boolean(s.is_late),
      timeSpentSeconds: s.time_spent_seconds === null || s.time_spent_seconds === undefined ? null : Number(s.time_spent_seconds),
      groupId: s.group_id ? txt(s.group_id) : null,
      resubmissionCount: s.resubmission_count === null || s.resubmission_count === undefined ? 0 : Number(s.resubmission_count),
      resubmissionAllowed: Boolean(s.resubmission_allowed),
      rubricScores: s.rubric_scores && typeof s.rubric_scores === "object" ? (s.rubric_scores as Record<string, number>) : {},
      feedbackHistory: Array.isArray(s.feedback_history) ? (s.feedback_history as Submission["feedbackHistory"]) : [],
      peerReviewScore: s.peer_review_score === null || s.peer_review_score === undefined ? null : Number(s.peer_review_score),
      peerReviewFeedback: s.peer_review_feedback ? txt(s.peer_review_feedback) : null,
    })),
    fees: ((fees.data ?? []) as Row[]).map((f) => ({
      id: txt(f.id),
      studentId: txt(f.student_id),
      category: (txt(f.category, "Other Admin-Approved Fees") as FeeTransaction["category"]) || "Other Admin-Approved Fees",
      amount: num(f, "amount"),
      date: txt(f.transaction_date).slice(0, 10),
      method: txt(f.method),
      reference: txt(f.reference),
    })),
    certificates: ((certificates.data ?? []) as Row[]).map(mapCertificateRow),
    academicCalendar: (((calendarRows.data ?? []) as Row[]).length ? ((calendarRows.data ?? []) as Row[]).map((e) => ({
      id: txt(e.id),
      title: txt(e.title),
      kind: (txt(e.kind, "event") as AcademicCalendarEvent["kind"]) || "event",
      startDate: txt(e.start_date).slice(0, 10),
      endDate: txt(e.end_date).slice(0, 10),
      note: txt(e.note),
      audience: (txt(e.audience, "public") as AcademicCalendarEvent["audience"]) || "public",
      published: flag(e, "published", true),
      sortOrder: num(e, "sort_order", 0),
    })) : DEFAULT_ACADEMIC_CALENDAR),
    announcements: ((announcements.data ?? []) as Row[]).map((a) => ({
      id: txt(a.id),
      title: txt(a.title),
      body: txt(a.body),
      category: (txt(a.category, "Academic") as Announcement["category"]) || "Academic",
      date: txt(a.published_date).slice(0, 10),
      author: txt(a.author),
      status: (txt(a.status, "published") as Announcement["status"]) || "published",
      audience: (txt(a.audience, "all") as Announcement["audience"]) || "all",
      scheduledAt: a.scheduled_at ? txt(a.scheduled_at) : null,
      expiresAt: a.expires_at ? txt(a.expires_at) : null,
      publishedAt: a.published_at ? txt(a.published_at) : null,
    })),
    settings: settingsPair.settings,
    websiteSettings: settingsPair.websiteSettings,
    themeSettings: settingsPair.themeSettings,
    rolePermissions,
    permissionCatalogue,
  };

  // Never replace real data with empty or default values because one read failed.
  // This also stops an admin save from overwriting settings with defaults.
  if (bad("profiles", "cohort_students")) state.users = previous.users;
  if (bad("programs", "program_modules")) state.programs = previous.programs;
  if (bad("cohorts", "cohort_students")) state.cohorts = previous.cohorts;
  if (bad("attendance")) state.attendance = previous.attendance;
  if (bad("assignments")) state.assignments = previous.assignments;
  if (bad("submissions")) state.submissions = previous.submissions;
  if (bad("fee_transactions")) state.fees = previous.fees;
  if (bad("certificates")) state.certificates = previous.certificates;
  if (bad("announcements")) state.announcements = previous.announcements;
  if (bad("academic_calendar_events")) state.academicCalendar = previous.academicCalendar;
  // A saved public-site snapshot in Supabase is the full fallback when an
  // individual public table cannot be read.
  const publicSnapshot = settingsPair.websiteSettings.publicSnapshot;
  if (publicSnapshot) {
    if (bad("programs", "program_modules") && Array.isArray(publicSnapshot.programs) && publicSnapshot.programs.length > 0) {
      state.programs = publicSnapshot.programs;
    }
    if (bad("announcements") && Array.isArray(publicSnapshot.announcements)) {
      state.announcements = publicSnapshot.announcements;
    }
  }
  if (bad("system_settings")) {
    state.settings = previous.settings;
    state.websiteSettings = previous.websiteSettings;
    state.themeSettings = previous.themeSettings;
  }

  const settingsRowData = (settings.data as Row | null) ?? null;
  const rawWebsite = settingsRowData?.website_settings;
  const settingsStatus: SettingsLoadStatus = {
    configured: !settings.error && Boolean(settingsRowData),
    websitePublished:
      !settings.error &&
      Boolean(rawWebsite) &&
      typeof rawWebsite === "object" &&
      Object.keys(rawWebsite as object).length > 0,
    readError: settings.error?.message ?? null,
  };
  if (bad("permissions")) state.permissionCatalogue = previous.permissionCatalogue;
  if (bad("role_permissions")) state.rolePermissions = previous.rolePermissions;
  if (bad("roles")) state.roles = previous.roles;
  // A public-only read never touches the private slices, so keep them as they are.
  if (publicOnly) {
    state.users = previous.users;
    // state.cohorts stays: signed-out visitors read public open intakes only.
    state.attendance = previous.attendance;
    state.assignments = previous.assignments;
    state.submissions = previous.submissions;
    state.fees = previous.fees;
    state.certificates = previous.certificates;
    state.permissionCatalogue = previous.permissionCatalogue;
    state.rolePermissions = previous.rolePermissions;
    state.roles = previous.roles;
  }

  // Public copy, page templates and announcement text follow the central
  // academic calendar, including copy saved before an admin changed a date.
  const liveCalendarCopy = calendarCopy(state.academicCalendar);
  state.settings = applyCalendarCopyDeep(state.settings, liveCalendarCopy);
  state.websiteSettings = applyCalendarCopyDeep(state.websiteSettings, liveCalendarCopy);
  state.announcements = applyCalendarCopyDeep(state.announcements, liveCalendarCopy);

  return { state, failed, settingsStatus };
}

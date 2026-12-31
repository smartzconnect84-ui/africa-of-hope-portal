import type {
  Announcement,
  AppState,
  PortalThemeSettings,
  Program,
  PublicSiteSnapshot,
  SystemSettings,
  WebsiteSettings,
} from '@/aoh/types';
import { mergeThemeSettings, mergeWebsiteSettings } from '@/aoh/data/liveData';

/**
 * Last-known copy of the published public site.
 *
 * The public site reads its copy, programmes and announcements from the live
 * database (`system_settings.website_settings` plus the public tables). When
 * that read fails — the connection drops, the database is paused, or the
 * visitor opens the site offline — the page would otherwise fall back to the
 * starter content built into the code. That fallback does not match what the
 * school published.
 *
 * This module keeps a versioned, public-only snapshot on the device instead:
 * no profiles, fees, certificates or permission rows are ever stored. A
 * successful live read replaces the snapshot, so the site and the backend stay
 * consistent, and the snapshot is used only until (or unless) the live read
 * succeeds.
 */

const STORAGE_KEY = 'aoh-public-content-v3';
const LEGACY_KEYS = ['aoh-public-content-v2', 'aoh-public-content-v1'];
/** A snapshot older than this is dropped so a long-dormant device cannot show very old copy. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PROGRAMS = 200;
const MAX_ANNOUNCEMENTS = 60;

/** Settings fields that are already public (contact details, branding, intake). */
const PUBLIC_SETTING_KEYS: (keyof SystemSettings)[] = [
  'academyName',
  'motto',
  'contactEmail',
  'contactPhone',
  'address',
  'accreditationNo',
  'currency',
  'academicYear',
  'semester',
  'selfRegistrationOpen',
  'passMark',
  'minAttendance',
  'sitePublished',
  'marketingBanner',
  'intakeStatus',
  'featuredProgramIds',
];

/**
 * Builds the complete Version-1 public-site snapshot written to Supabase on
 * every admin publish. It carries every public slice in one versioned object so
 * a single publish makes the whole site current everywhere.
 */
export function buildPublicSiteSnapshot(
  state: AppState,
  websiteSettings: WebsiteSettings,
  extra: Pick<PublicSiteSnapshot, 'blogPosts'> = {},
): PublicSiteSnapshot {
  const { publicSnapshot: _previous, ...publicWebsite } = websiteSettings;
  void _previous;
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    siteRevision: websiteSettings.siteRevision ?? Date.now(),
    settings: pickPublicSettings(state.settings),
    websiteSettings: publicWebsite as WebsiteSettings,
    themeSettings: state.themeSettings,
    programs: state.programs.filter(isPublicProgram).slice(0, MAX_PROGRAMS),
    announcements: state.announcements.slice(0, MAX_ANNOUNCEMENTS),
    ...extra,
  };
}

export interface PublicContentSnapshot {
  /** ISO time the snapshot was written from a live read. */
  savedAt: string;
  settings: Partial<SystemSettings>;
  websiteSettings: WebsiteSettings;
  themeSettings: PortalThemeSettings;
  programs: Program[];
  announcements: Announcement[];
}

/** Which slices the last live read actually returned. `false` keeps the older copy. */
export interface PublicSliceStatus {
  settings?: boolean;
  programs?: boolean;
  announcements?: boolean;
}

function pickPublicSettings(settings: SystemSettings): Partial<SystemSettings> {
  const out: Record<string, unknown> = {};
  for (const key of PUBLIC_SETTING_KEYS) out[key] = settings[key];
  return out as Partial<SystemSettings>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads the snapshot, or null when it is missing, malformed or too old. */
export function readPublicContent(): PublicContentSnapshot | null {
  try {
    // Drop snapshots from older cache versions so a stale copy is never shown.
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as unknown;
    if (!isRecord(raw) || typeof raw.savedAt !== 'string') return null;
    const savedAt = Date.parse(raw.savedAt);
    if (!Number.isFinite(savedAt) || Date.now() - savedAt > MAX_AGE_MS) return null;
    if (!isRecord(raw.settings) || !isRecord(raw.websiteSettings) || !isRecord(raw.themeSettings)) return null;
    const programs = Array.isArray(raw.programs) ? (raw.programs as Program[]).filter(isPublicProgram) : [];
    const announcements = Array.isArray(raw.announcements)
      ? (raw.announcements as Announcement[]).filter((a) => a && typeof a.id === 'string')
      : [];
    return {
      savedAt: raw.savedAt,
      settings: raw.settings as Partial<SystemSettings>,
      websiteSettings: raw.websiteSettings as unknown as WebsiteSettings,
      themeSettings: raw.themeSettings as unknown as PortalThemeSettings,
      programs,
      announcements,
    };
  } catch {
    return null;
  }
}

function isPublicProgram(program: Program): boolean {
  return Boolean(program) && typeof program.id === 'string' && program.published !== false;
}

/** When the cached copy was saved, or null when there is no usable copy. */
export function cachedPublicContentAt(): string | null {
  return readPublicContent()?.savedAt ?? null;
}

/**
 * Writes the public slices of a successful live read. Slices that failed in
 * that read keep their previous cached value instead of being replaced by
 * defaults.
 */
export function savePublicContent(state: AppState, status: PublicSliceStatus = {}): void {
  try {
    const previous = readPublicContent();
    const settings = status.settings === false && previous ? previous.settings : pickPublicSettings(state.settings);
    const websiteSettings =
      status.settings === false && previous ? previous.websiteSettings : state.websiteSettings;
    const themeSettings = status.settings === false && previous ? previous.themeSettings : state.themeSettings;
    const programs =
      status.programs === false && previous
        ? previous.programs
        : state.programs.filter(isPublicProgram).slice(0, MAX_PROGRAMS);
    const announcements =
      status.announcements === false && previous
        ? previous.announcements
        : state.announcements.slice(0, MAX_ANNOUNCEMENTS);
    const snapshot: PublicContentSnapshot = {
      savedAt: new Date().toISOString(),
      settings,
      websiteSettings,
      themeSettings,
      programs,
      announcements,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    /* Storage full or blocked: the live read still works, so nothing to report. */
  }
}

/**
 * Restores the last saved public copy onto the app state. Saved documents are
 * merged onto the current code defaults, so a field added to the code after the
 * snapshot was written still appears. Live data replaces this on the next read.
 */
export function applyCachedPublicContent(base: AppState): AppState {
  const snapshot = readPublicContent();
  if (!snapshot) return base;
  return {
    ...base,
    settings: { ...base.settings, ...snapshot.settings },
    websiteSettings: mergeWebsiteSettings(base.websiteSettings, snapshot.websiteSettings),
    themeSettings: mergeThemeSettings(base.themeSettings, snapshot.themeSettings),
    programs: snapshot.programs.length > 0 ? snapshot.programs : base.programs,
    announcements: snapshot.announcements.length > 0 ? snapshot.announcements : base.announcements,
  };
}

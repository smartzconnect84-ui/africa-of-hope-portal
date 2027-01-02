import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { supabase } from "@/aoh/integrations/supabase/client";
import { notify } from "@/aoh/lib/notifications";
import { logActivity } from "@/aoh/lib/activityLog";
import { applicationEmailMessage, checkApplicationEmail } from "@/aoh/lib/applicationEmail";
import { fetchState, mergeThemeSettings, mergeWebsiteSettings, persistSettingsPatch, settingsRow, today, uid, type Row } from "@/aoh/data/liveData";
import type {
  AcademicCalendarEvent,
  Announcement,
  AppState,
  Assignment,
  AttendanceStatus,
  Certificate,
  CertificateBranding,
  CertificateOverrides,
  Cohort,
  FeeTransaction,
  PortalThemeSettings,
  Program,
  Role,
  SystemSettings,
  User,
  WebsiteSettings,
} from "../types";
import { CATALOG_2026 } from "../data/programCatalog2026";
import { resolveBrochure } from "../data/brochureContent";
import { defaultSettings, defaultThemeSettings, defaultWebsiteSettings, initialState } from "../data/defaults";
import { DEFAULT_ROLE_PERMISSIONS, type PermissionKey } from "../lib/permissions";
import { certificatesApi } from "../lib/certificates";
import { academicApi } from "../lib/academics";
import { applyCachedPublicContent, buildPublicSiteSnapshot, savePublicContent } from "../lib/publicContentCache";
import { PENDING_APPLICATION_STATUSES } from "../lib/applicationStatus";
import { programmeCategoryOf } from "../lib/programDelivery";
import { applyCalendarCopyDeep, calendarCopy } from "../lib/academicCalendar";

// v5: the roles & permissions migration tightens RLS considerably, so a
// previous admin's cached profiles/fees/role grants must never leak into
// the next person's session. Bumping this key discards any v4 cache.
const CACHE_KEY = "aoh-portal-cache-v6";
const SESSION_KEY = "africa-of-hope-session-v5";

const LIVE_TABLES = [
  "profiles",
  "programs",
  "program_modules",
  "cohorts",
  "cohort_students",
  "course_enrollments",
  "training_plans",
  "self_paced_participations",
  "attendance",
  "assignments",
  "submissions",
  "fee_transactions",
  "certificates",
  "announcements",
  "academic_calendar_events",
  "system_settings",
  "role_permissions",
];

export interface RegistrationPayload {
  name: string;
  email: string;
  phone: string;
  programIds: string[];
  note: string;
  /** Highest completed level of schooling (replaces the old ID/Documents box). */
  educationLevel: string;
  /** Legacy field kept for older records; no longer collected. */
  documents?: string;
}

export interface SignUpPayload extends RegistrationPayload {
  password: string;
}

export interface SignUpResult {
  error: string | null;
  /**
   * signed_in: account created and session started.
   * confirm_email: account created, applicant must confirm their email first.
   */
  status?: "signed_in" | "confirm_email";
}

export interface ProfilePatch {
  name?: string;
  phone?: string;
  title?: string;
  bio?: string;
  address?: string;
  dateOfBirth?: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
}

interface AppContextValue {
  state: AppState;
  currentUser: User | null;
  loading: boolean;
  live: boolean;
  /** Bumped by resetDemoData(); components that fetch their own data outside `state` (e.g. payments, blog) should include this in their refetch effect's dependencies so the "Reload live data" action refreshes them too. */
  reloadKey: number;
  refresh: (quiet?: boolean) => Promise<boolean>;
  reloadLiveData: () => Promise<boolean>;
  /** Resolves to an error message, or null on success. */
  login: (emailOrUserId: string, password?: string) => Promise<string | null>;
  logout: () => void;
  registerStudent: (payload: RegistrationPayload) => void;
  signUpStudent: (payload: SignUpPayload) => Promise<SignUpResult>;
  requestPasswordReset: (email: string) => Promise<string | null>;
  changePassword: (password: string) => Promise<string | null>;
  updateProfile: (id: string, patch: ProfilePatch) => Promise<string | null>;
  setProgramImage: (id: string, imageUrl: string | null) => Promise<string | null>;
  /** Inserts any 2027/2028 catalogue course missing from the live programmes table. Resolves to an error message, or null on success. */
  seedCatalogue: () => Promise<string | null>;
  approveApplicant: (id: string) => Promise<string | null>;
  rejectApplicant: (id: string) => Promise<string | null>;
  /** Stores an intermediate application status in profiles.status. */
  setApplicantStatus: (id: string, status: "Submitted" | "Under Review" | "Awaiting Payment" | "Payment Verification") => Promise<string | null>;
  /** Creates or updates one central academic calendar event. */
  saveAcademicCalendarEvent: (event: Omit<AcademicCalendarEvent, "id"> & { id?: string }) => Promise<string | null>;
  deleteAcademicCalendarEvent: (id: string) => Promise<string | null>;
  toggleStudentStatus: (id: string) => Promise<string | null>;
  addProgram: (payload: Omit<Program, "id" | "modules"> & { modulesRaw: string }) => Promise<string | null>;
  updateProgram: (id: string, patch: Partial<Program> & { modulesRaw?: string }) => Promise<string | null>;
  deleteProgram: (id: string) => Promise<string | null>;
  addCohort: (payload: Omit<Cohort, "id">) => Promise<string | null>;
  updateCohort: (id: string, payload: Partial<Omit<Cohort, "id">>) => Promise<string | null>;
  deleteCohort: (id: string) => Promise<string | null>;
  markAttendance: (cohortId: string, date: string, statuses: Record<string, AttendanceStatus>) => Promise<string | null>;
  addAssignment: (payload: Omit<Assignment, "id">) => Promise<void>;
  updateAssignment: (id: string, payload: Partial<Omit<Assignment, "id">>) => Promise<void>;
  deleteAssignment: (id: string) => Promise<void>;  
  gradeSubmission: (assignmentId: string, studentId: string, marks: number, feedback: string) => Promise<void>;
  submitSubmission: (assignmentId: string, studentId: string, text: string, attachment: string) => Promise<void>;
  addFeeTransaction: (payload: Omit<FeeTransaction, "id">) => Promise<string | null>;
  updateFeeTransaction: (id: string, payload: Partial<Omit<FeeTransaction, "id">>) => Promise<string | null>;
  deleteFeeTransaction: (id: string) => Promise<string | null>;
  /** Issues (or returns the existing) certificate through the database function; rejects with an actionable message. */
  issueCertificate: (
    studentId: string,
    programId: string,
    honors: string,
    certificateType?: string,
    completionDate?: string,
    overrides?: CertificateOverrides,
  ) => Promise<Certificate>;
  /** CEO-side or Director of Education approval; the certificate becomes valid after both approve. */
  approveCertificate: (certificateId: string) => Promise<Certificate>;
  /** Administrator/leadership revocation of an issued certificate, recorded with actor, time and reason. */
  revokeCertificate: (certificateId: string, reason: string) => Promise<Certificate>;
  /** Permanently removes revoked certificate records. Resolves to the number deleted. */
  deleteRevokedCertificates: (certificateIds: string[]) => Promise<number>;
  addAnnouncement: (payload: Omit<Announcement, "id" | "date">) => Promise<string | null>;
  updateSystemSettings: (patch: Partial<SystemSettings>) => Promise<string | null>;
  /** Publishes a whole settings object live (the CMS editor's "Publish changes" button). */
  publishWebsiteSettings: (next: WebsiteSettings) => Promise<string | null>;
  /** Saves certificate wording, signatories, logo and footer notice (certificate managers). */
  saveCertificateBranding: (certificate: CertificateBranding, logoUrl?: string) => Promise<string | null>;
  publishThemeSettings: (next: PortalThemeSettings) => Promise<string | null>;
  clearTransactionalData: () => string;
  importSystemData: (data: Partial<AppState>) => void;
  resetDemoData: () => Promise<boolean>;
  /** Thin wrapper around the admin-users edge function; toasts and refreshes. Resolves to an error message, or null on success. */
  adminUsers: (action: string, body: Record<string, unknown>) => Promise<string | null>;
  /** Sets a student's programmes and diffs cohort_students to match the given cohorts. */
  assignStudent: (id: string, programIds: string[], cohortIds: string[]) => Promise<string | null>;
  setRolePermission: (role: Role, permission: PermissionKey, on: boolean) => void;
  resetRolePermissions: (role: Role) => void;
}

/** Explains errors caused by the profile/programme-image migration not being applied yet. */
function migrationHint(message: string, feature: string): string {
  return /column .* does not exist|schema cache/i.test(message)
    ? `${feature} are not set up yet. Ask an administrator to apply the latest database migration.`
    : message;
}

/** Builds a non-empty `programs.code` value from a title (live table requires NOT NULL). */
function programCodeFor(title: string, fallbackId: string): string {
  const base = (title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const clean = base || "course";
  // Short id suffix keeps codes unique when two programmes share a title.
  const suffix = (fallbackId || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4);
  return suffix ? `${clean}-${suffix}` : clean;
}

const NEW_PROGRAM_COLUMNS = [
  "programme_category", "course_objectives", "learning_outcomes", "total_learning_hours",
  "registration_fee", "tuition_sponsored", "tuition_note", "payment_arrangements",
  "assessment_requirements", "award_type", "instructor_id",
];

function withoutNewProgramColumns<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  NEW_PROGRAM_COLUMNS.forEach((key) => delete out[key]);
  return out;
}

const AppContext = createContext<AppContextValue | null>(null);

function normalize(raw: Partial<AppState> | null): AppState {
  const merged: AppState = {
    ...initialState,
    ...(raw ?? {}),
    settings: { ...defaultSettings, ...(raw?.settings ?? {}) },
    websiteSettings: mergeWebsiteSettings(defaultWebsiteSettings, raw?.websiteSettings),
    themeSettings: mergeThemeSettings(defaultThemeSettings, raw?.themeSettings),
  };
  const liveCopy = calendarCopy(merged.academicCalendar);
  return {
    ...merged,
    settings: applyCalendarCopyDeep(merged.settings, liveCopy),
    websiteSettings: applyCalendarCopyDeep(merged.websiteSettings, liveCopy),
    announcements: applyCalendarCopyDeep(merged.announcements, liveCopy),
  };
}

function loadCache(): AppState {
  // Never restore profiles, grants, fees or certificates from browser storage.
  try {
    [CACHE_KEY, "aoh-portal-cache-v5", "aoh-portal-cache-v4", SESSION_KEY].forEach((key) => localStorage.removeItem(key));
  } catch { /* storage may be blocked */ }
  // The published public site (copy, programmes, announcements) is safe to keep
  // on the device. Start from the last live copy so the public pages show what
  // the school published even before the live read returns, or if it fails.
  return normalize(applyCachedPublicContent(initialState));
}

export const formatCurrency = (amount: number, currency = "$") =>
  `${currency}${(Number.isFinite(amount) ? amount : 0).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  })}`;

export const letterGrade = (marks: number | null) => {
  if (marks === null || Number.isNaN(marks)) return "—";
  if (marks >= 80) return "A";
  if (marks >= 70) return "B";
  if (marks >= 60) return "C";
  if (marks >= 50) return "D";
  return "F";
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadCache);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const identityRef = useRef<string | null>(null);
  const refreshVersion = useRef(0);
  const refreshSuccessCount = useRef(0);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Latest state for refresh(), which keeps slices the visitor cannot read.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const refresh = useCallback(async (quiet = false): Promise<boolean> => {
    const version = ++refreshVersion.current;
    const identity = identityRef.current;
    try {
      // Anonymous visitors only need the public tables. A signed-in member
      // gets the full portal data set.
      const { state: next, failed } = await fetchState(stateRef.current, { publicOnly: !identity });
      if (version !== refreshVersion.current || identity !== identityRef.current) return true;
      stateRef.current = next;
      setState(next);
      setLive(true);
      // Tell components that read their own tables (blog, payments, helpdesk)
      // to reload after the first sync. The first load mounts them already.
      const firstSync = refreshSuccessCount.current === 0;
      refreshSuccessCount.current += 1;
      if (!firstSync) setReloadKey((key) => key + 1);
      // Keep the device copy in step with the live read; a slice that failed
      // keeps its previous cached value instead of reverting to code defaults.
      savePublicContent(next, {
        settings: !failed.includes("system_settings"),
        programs: !failed.includes("programs") && !failed.includes("program_modules"),
        announcements: !failed.includes("announcements"),
      });
      if (failed.length) {
        // Visitors are expected to lack access to private tables; only log it.
        console.warn(`Some portal data could not be read: ${failed.join(", ")}`);
      }
      return true;
    } catch (err) {
      if (version !== refreshVersion.current || identity !== identityRef.current) return true;
      setLive(false);
      // Anonymous visitors on the public and login pages cannot read private
      // tables, so never shout "live data unavailable" at them; a genuinely
      // disconnected build is already explained by the sign-in notice. Signed-in
      // users still get the toast when their data cannot be read.
      const message = err instanceof Error ? err.message : String(err);
      if (identity && !quiet) toast.error(`Live data unavailable: ${message}`);
      else console.warn(`Live data unavailable: ${message}`);
      return false;
    }
  }, []);

  useEffect(() => {
    // Start the live database read right away. Public pages do not wait for
    // the auth session check; a signed-in session changes sessionUserId and
    // restarts this effect with the full portal table set.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let pending = false;
    let lastRun = 0;
    const drain = async () => {
      if (cancelled) return;
      if (running) { pending = true; return; }
      running = true;
      do {
        pending = false;
        await refresh();
      } while (pending && !cancelled);
      lastRun = Date.now();
      running = false;
      if (!cancelled) setLoading(false);
    };
    // Coalesce bursts of realtime events into one read, skip reads while the
    // tab is hidden, and keep at least 2s between reads so one change cannot
    // start a full 13-table reload storm across every open client.
    const schedule = (delay = 800) => {
      if (cancelled || typeof document === "undefined" || document.visibilityState === "hidden") return;
      const wait = Math.max(delay, 2000 - (Date.now() - lastRun));
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void drain(), wait);
    };
    setLoading(true);
    void drain();
    const channel = supabase.channel(`portal-live-${sessionUserId ?? "public"}`);
    const tables = sessionUserId ? LIVE_TABLES : ["programs", "program_modules", "announcements", "academic_calendar_events", "system_settings", "blog_posts"];
    tables.forEach((table) => {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => schedule(800));
    });
    channel.subscribe((status) => {
      // The first read starts above; do not schedule a second one on connect.
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("Realtime unavailable; refreshing on focus/reconnect.");
    });
    const onFocus = () => { if (document.visibilityState === "visible") schedule(300); };
    const onOnline = () => schedule(800);
    // Realtime delivers live changes. Public pages also poll every 30 seconds
    // so the marketing site stays in step with database publishes even when a
    // realtime event is missed. Signed-in portals keep a slower safety poll.
    const poll = window.setInterval(() => schedule(0), sessionUserId ? 300_000 : 30_000);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [sessionUserId, refresh]);

  useEffect(() => {
    let cancelled = false;
    let gotEvent = false;
    const acceptIdentity = (nextId: string | null) => {
      if (cancelled) return;
      if (identityRef.current !== nextId) {
        identityRef.current = nextId;
        refreshVersion.current += 1;
        const restored = applyCachedPublicContent(initialState);
        stateRef.current = restored;
        setState(restored);
        setLoading(true);
        setLive(false);
      }
      setSessionUserId(nextId);
    };
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      gotEvent = true;
      acceptIdentity(session?.user.id ?? null);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (gotEvent || cancelled) return;
      if (error) console.warn("Session unavailable", error.message);
      acceptIdentity(data.session?.user.id ?? null);
    }).catch(() => { if (!gotEvent) acceptIdentity(null); });
    return () => { cancelled = true; data.subscription.unsubscribe(); };
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const currentUser = state.users.find((u) => u.id === sessionUserId) ?? null;

    const publishWebsiteSettings = async (websiteSettings: WebsiteSettings, stateOverride?: Partial<AppState>) => {
      // Every publish writes a complete, versioned public-site snapshot to the
      // newest system_settings row. The revision lets every open public page
      // detect the new version through realtime (and the safety poll).
      const base: WebsiteSettings = {
        ...websiteSettings,
        siteRevision: Date.now(),
        sitePublishedAt: new Date().toISOString(),
      };
      let blogPosts: unknown[] | undefined;
      try {
        const { data: blogRows } = await supabase
          .from("blog_posts")
          .select("*")
          .order("published_at", { ascending: false })
          .limit(250);
        if (blogRows) blogPosts = blogRows as unknown[];
      } catch {
        /* public snapshot stays valid without the blog archive */
      }
      const snapshotState: AppState = {
        ...stateRef.current,
        ...stateOverride,
        websiteSettings: base,
      };
      const published: WebsiteSettings = {
        ...base,
        publicSnapshot: buildPublicSiteSnapshot(snapshotState, base, { blogPosts }),
      };
      // Save only this column so parallel system/appearance saves are preserved.
      const error = await persistSettingsPatch({ website_settings: published });
      if (!error) {
        setState((s) => ({ ...s, websiteSettings: published }));
        // Publish the new copy to this device immediately: the public preview and
        // the offline copy must never show the previous version after a save.
        savePublicContent({ ...stateRef.current, ...stateOverride, websiteSettings: published }, { programs: false, announcements: false });
      }
      return error;
    };

    const saveCertificateBranding = async (certificate: CertificateBranding, logoUrl?: string) => {
      // Targeted update of only the certificate block so a certificate manager
      // (who may not have full CMS rights) can edit signatures before issuing.
      const rpc = await supabase.rpc("update_certificate_branding", {
        p_certificate: certificate,
        p_logo: logoUrl ?? null,
      });
      if (rpc.error) {
        const message = rpc.error.message || "";
        const missing = /function .* does not exist|could not find the function|schema cache/i.test(message);
        if (!missing) {
          return /permission|row-level security|42501|not allowed|not authorized/i.test(message)
            ? "Your account cannot edit certificate settings. Ask a certificate manager or an administrator."
            : message;
        }
        // Older database without the helper function: fall back to the settings row.
        const current = stateRef.current.websiteSettings;
        const next: WebsiteSettings = {
          ...current,
          certificate,
          ...(logoUrl !== undefined ? { logos: { ...current.logos, certificate: logoUrl } } : {}),
        };
        const error = await persistSettingsPatch({ website_settings: next });
        if (error) return error;
        setState((s) => ({ ...s, websiteSettings: next }));
        savePublicContent({ ...stateRef.current, websiteSettings: next }, { programs: false, announcements: false });
        return null;
      }
      if (rpc.data === false) return "No settings row was found to update.";
      setState((s) => ({
        ...s,
        websiteSettings: {
          ...s.websiteSettings,
          certificate,
          ...(logoUrl !== undefined ? { logos: { ...s.websiteSettings.logos, certificate: logoUrl } } : {}),
        },
      }));
      const updated: WebsiteSettings = {
        ...stateRef.current.websiteSettings,
        certificate,
        ...(logoUrl !== undefined ? { logos: { ...stateRef.current.websiteSettings.logos, certificate: logoUrl } } : {}),
      };
      savePublicContent({ ...stateRef.current, websiteSettings: updated }, { programs: false, announcements: false });
      return null;
    };

    const publishThemeSettings = async (themeSettings: PortalThemeSettings) => {
      const error = await persistSettingsPatch({ theme_settings: themeSettings });
      if (!error) {
        setState((s) => ({ ...s, themeSettings }));
        savePublicContent({ ...stateRef.current, themeSettings }, { programs: false, announcements: false });
      }
      return error;
    };

    const value: AppContextValue = {
      state,
      currentUser,
      loading,
      live,
      reloadKey,
      refresh,
      reloadLiveData: async () => refresh(),
      login: async (emailOrUserId, password) => {
        if (!password) return "Enter your portal password to sign in.";
        const { data, error } = await supabase.auth.signInWithPassword({
          email: emailOrUserId.trim(),
          password,
        });
        if (error) {
          toast.error(error.message);
          return error.message;
        }
        if (!data.user) return "The server did not create a sign-in session. Please retry.";
        void logActivity("login", "session", data.user.id, "Signed in to the portal");
        // Auth events establish identity and trigger a fresh, isolated read.
        return null;
      },
      logout: () => {
        if (currentUser) void logActivity("logout", "session", currentUser.id, "Signed out of the portal");
        identityRef.current = null;
        refreshVersion.current += 1;
        stateRef.current = initialState;
        setSessionUserId(null);
        setState(initialState);
        // f123 — the saved portal page is per-account; never reopen it for the next user.
        try { localStorage.removeItem("aoh-portal-view"); } catch { /* optional preference */ }
        void supabase.auth.signOut().then(({ error }) => {
          if (error) toast.error(`Sign-out could not finish: ${error.message}. Retry before leaving this device.`);
          else toast.success("Signed out.");
        });
      },
      registerStudent: () => {
        // Legacy API retained for compatibility; all real applicants use Auth signup.
        toast.error("Use Apply now to create a verified account. No local-only profile was created.");
      },
      signUpStudent: async ({ password, ...payload }) => {
        const email = payload.email.trim().toLowerCase();
        const emailStatus = await checkApplicationEmail(email, "student");
        if (emailStatus === "account_exists" || emailStatus === "staff_application_exists" || emailStatus === "invalid") {
          return { error: applicationEmailMessage(emailStatus) };
        }
        const details = {
          phone: payload.phone,
          program_ids: payload.programIds,
          note: payload.note,
          education_level: payload.educationLevel ?? null,
          documents: payload.documents ?? "",
        };
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: payload.name, ...details },
          },
        });
        if (error) {
          if (/sign ?ups? (are )?(not allowed|disabled)/i.test(error.message)) {
            return { error: "Online registration is currently unavailable. Please contact the admissions office." };
          }
          return { error: error.message };
        }
        // Supabase hides existing accounts by returning a user with no identities.
        if (data.user && (data.user.identities ?? []).length === 0) {
          return {
            error: "An account with this email already exists. One email can only be used for one account (User, Admin or Staff) — please sign in instead. To change the email on an existing account, contact the school office at your request.",
          };
        }
        if (data.session && data.user) {
          // Older signup triggers only copy the name; store the remaining details now.
          const { data: savedProfile, error: profileError } = await supabase
            .from("profiles")
            .update({ name: payload.name, full_name: payload.name, ...details })
            .eq("id", data.user.id).select("id");
          if (profileError || !savedProfile?.length) {
            return { error: "Your account was created, but some application details could not be saved. Sign in and contact admissions; do not register again." };
          }
          await refresh();
          void notify({ event: "account-registered", recipients: [data.user.id], idempotencyKey: `registered-${data.user.id}` });
          return { error: null, status: "signed_in" };
        }
        return { error: null, status: "confirm_email" };
      },
      requestPasswordReset: async (email) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        return error?.message ?? null;
      },
      changePassword: async (password) => {
        const { error } = await supabase.auth.updateUser({ password });
        return error?.message ?? null;
      },
      updateProfile: async (id, patch) => {
        const row: Row = {};
        if (patch.name !== undefined) {
          row.name = patch.name;
          row.full_name = patch.name;
        }
        if (patch.phone !== undefined) row.phone = patch.phone;
        if (patch.title !== undefined) row.title = patch.title || null;
        if (patch.bio !== undefined) row.bio = patch.bio || null;
        if (patch.address !== undefined) row.address = patch.address || null;
        if (patch.dateOfBirth !== undefined) row.date_of_birth = patch.dateOfBirth || null;
        if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl;
        if (patch.coverUrl !== undefined) row.cover_url = patch.coverUrl;
        const { data, error } = await supabase.from("profiles").update(row).eq("id", id).select("id");
        if (error) {
          return migrationHint(error.message, "Profile fields");
        }
        if (!data?.length) return "You do not have permission to edit this profile. Sign in again and retry.";
        const local: Partial<User> = {
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.phone !== undefined && { phone: patch.phone }),
          ...(patch.title !== undefined && { title: patch.title || undefined }),
          ...(patch.bio !== undefined && { bio: patch.bio || undefined }),
          ...(patch.address !== undefined && { address: patch.address || undefined }),
          ...(patch.dateOfBirth !== undefined && { dateOfBirth: patch.dateOfBirth || undefined }),
          ...(patch.avatarUrl !== undefined && { avatarUrl: patch.avatarUrl || undefined }),
          ...(patch.coverUrl !== undefined && { coverUrl: patch.coverUrl || undefined }),
        };
        setState((s) => ({ ...s, users: s.users.map((u) => (u.id === id ? { ...u, ...local } : u)) }));
        return null;
      },
      setProgramImage: async (id, imageUrl) => {
        const { data, error } = await supabase
          .from("programs")
          .update({ image_url: imageUrl })
          .eq("id", id)
          .select("id");
        if (error) {
          return migrationHint(error.message, "Programme images");
        }
        if (!data?.length) return "You do not have permission to edit this programme.";
        setState((s) => ({
          ...s,
          programs: s.programs.map((p) => (p.id === id ? { ...p, imageUrl: imageUrl ?? undefined } : p)),
        }));
        return null;
      },
      seedCatalogue: async () => {
        const { data: liveRows, error: readError } = await supabase.from("programs").select("title");
        if (readError) return migrationHint(readError.message, "Programme catalogue");
        const liveTitles = new Set(
          ((liveRows ?? []) as Row[]).map((row) => String(row.title ?? "").trim().toLowerCase()),
        );
        const missing = CATALOG_2026.filter((p) => !liveTitles.has(p.title.trim().toLowerCase()));
        if (!missing.length) {
          toast.success("The live catalogue already has every 2027/2028 course.");
          return null;
        }
        const rows = missing.map((p) => ({
          id: p.id,
          code: programCodeFor(p.title, p.id),
          title: p.title,
          category: p.category,
          programme_category: p.programmeCategory,
          duration_weeks: p.durationWeeks,
          duration_days: p.durationDays ?? null,
          tuition: 0,
          registration_fee: p.registrationFee ?? p.tuition ?? 0,
          tuition_sponsored: true,
          total_learning_hours: p.totalLearningHours ?? null,
          certification: p.certification,
          award_type: p.awardType || (p.certification?.toLowerCase().startsWith("diploma") ? "Diploma" : p.certification?.toLowerCase() === "certificate of completion" ? "Certificate of Completion" : "Certificate"),
          description: p.description,
          entry_requirements: p.entryRequirements,
          delivery_modes: p.deliveryModes,
          study_plan: "Cohort-based online, blended cohort, physical on-site training or self-paced learning",
        }));
        const { error } = await supabase.from("programs").insert(rows);
        if (error) {
          // Live table requires programs.code (NOT NULL); older shapes lack
          // delivery_modes / study_plan / code. Retry keeping code first.
          const msg = error.message ?? "";
          if (/code/i.test(msg) && /does not exist|schema cache|Could not find/i.test(msg)) {
            const noCodeRows = rows.map(({ code: _c, delivery_modes: _m, study_plan: _p, ...rest }) => rest);
            const { error: retryError } = await supabase.from("programs").insert(noCodeRows);
            if (retryError) return migrationHint(retryError.message, "Programme catalogue");
          } else {
            const baseRows = rows.map(({ delivery_modes: _modes, study_plan: _plan, programme_category: _pc, registration_fee: _rf, tuition_sponsored: _ts, total_learning_hours: _th, award_type: _at, ...rest }) => rest);
            const { error: retryError } = await supabase.from("programs").insert(baseRows);
            if (retryError) {
              if (/code/i.test(retryError.message) && /does not exist|schema cache|Could not find/i.test(retryError.message)) {
                const legacyRows = baseRows.map(({ code: _c, ...rest }) => rest);
                const { error: legacyError } = await supabase.from("programs").insert(legacyRows);
                if (legacyError) return migrationHint(legacyError.message, "Programme catalogue");
                await refresh();
                toast.success(`Imported ${legacyRows.length} courses into the live catalogue.`);
                return null;
              }
              return migrationHint(retryError.message, "Programme catalogue");
            }
            await refresh();
            toast.success(`Imported ${baseRows.length} courses into the live catalogue.`);
            return null;
          }
          await refresh();
          toast.success(`Imported ${rows.length} courses into the live catalogue.`);
          return null;
        }
        await refresh();
        toast.success(`Imported ${rows.length} courses into the live catalogue.`);
        return null;
      },
      approveApplicant: async (id) => {
        try {
          const { data, error } = await supabase.from('profiles')
            .update({ status: 'Active', note: 'Approved by registrar' })
            .eq('id', id).in('status', [...PENDING_APPLICATION_STATUSES]).select('id,status').single();
          if (error) return `Approval failed: ${error.message}`;
          if (!data || data.status !== 'Active') return 'Approval was not saved. Refresh the account and retry.';
          setState((s) => ({ ...s, users: s.users.map((u) => u.id === id ? { ...u, status: 'Active', note: 'Approved by registrar' } : u) }));
          return null;
        } catch (err) { return err instanceof Error ? err.message : 'Approval could not be saved. Please retry.'; }
      },
      rejectApplicant: async (id) => {
        try {
          const { data, error } = await supabase.from('profiles')
            .update({ status: 'Suspended', note: 'Application declined' })
            .eq('id', id).in('status', [...PENDING_APPLICATION_STATUSES]).select('id,status').single();
          if (error) return `Decline failed: ${error.message}`;
          if (!data || (data as Row).status !== 'Suspended') return 'Decline was not saved. Refresh the account and retry.';
          setState((s) => ({ ...s, users: s.users.map((u) => u.id === id ? { ...u, status: 'Suspended', note: 'Application declined' } : u) }));
          return null;
        } catch (err) { return err instanceof Error ? err.message : 'Decline could not be saved. Please retry.'; }
      },
      setApplicantStatus: async (id, status) => {
        try {
          const { data, error } = await supabase.from('profiles')
            .update({ status, note: `Application status: ${status}` })
            .eq('id', id).eq('role', 'Student').select('id,status').single();
          if (error) return `Status update failed: ${error.message}`;
          if (!data) return 'Status was not saved. Refresh the account and retry.';
          setState((s) => ({ ...s, users: s.users.map((u) => u.id === id ? { ...u, status: status as User["status"], note: `Application status: ${status}` } : u) }));
          return null;
        } catch (err) { return err instanceof Error ? err.message : 'Status could not be saved. Please retry.'; }
      },
      saveAcademicCalendarEvent: async (event) => {
        const row = {
          title: event.title.trim(),
          kind: event.kind,
          start_date: event.startDate,
          end_date: event.endDate || event.startDate,
          note: event.note.trim(),
          audience: event.audience,
          published: event.published,
          sort_order: event.sortOrder,
          updated_at: new Date().toISOString(),
        };
        if (!row.title) return "Enter a calendar title.";
        if (!row.start_date) return "Choose a start date.";
        if (row.end_date < row.start_date) return "The end date must be on or after the start date.";
        try {
          const result = event.id
            ? await supabase.from('academic_calendar_events').update(row).eq('id', event.id).select('id')
            : await supabase.from('academic_calendar_events').insert(row).select('id');
          if (result.error) return migrationHint(result.error.message, "Academic calendar");
          if (!result.data?.length) return "Calendar event was not saved. Check your permissions.";
          await refresh();
          return null;
        } catch (err) { return err instanceof Error ? err.message : 'Calendar event could not be saved.'; }
      },
      deleteAcademicCalendarEvent: async (id) => {
        try {
          const { data, error } = await supabase.from('academic_calendar_events').delete().eq('id', id).select('id');
          if (error) return migrationHint(error.message, "Academic calendar");
          if (!data?.length) return "Nothing was deleted. Check your permissions.";
          await refresh();
          return null;
        } catch (err) { return err instanceof Error ? err.message : 'Calendar event could not be deleted.'; }
      },
      toggleStudentStatus: async (id) => {
        const user = state.users.find((u) => u.id === id);
        const status: User["status"] = user?.status === "Active" ? "Suspended" : "Active";
        try {
          const { data, error } = await supabase.from('profiles')
            .update({ status })
            .eq('id', id).select('id,status').single();
          if (error) return migrationHint(error.message, "Student status");
          if (!data) return 'Status change was not saved. Refresh and retry.';
          setState((s) => ({ ...s, users: s.users.map((u) => u.id === id ? { ...u, status } : u) }));
          return null;
        } catch (err) { return err instanceof Error ? err.message : 'Status could not be updated. Please retry.'; }
      },
      addProgram: async (payload) => {
        const { modulesRaw, ...rest } = payload;
        const id = uid();
        const modules = modulesRaw
          .split(String.fromCharCode(10))
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [title, weeks, ...summary] = line.split("|").map((part) => part.trim());
            return {
              id: uid(),
              title: title || "Module",
              weeks: Number.parseInt(weeks ?? "2", 10) || 2,
              summary: summary.join(" | "),
            };
          });
        const programmeCategory = program.programmeCategory || programmeCategoryOf(program);
        const registrationFee = program.registrationFee ?? program.tuition ?? 0;
        const program: Program = {
          ...rest,
          id,
          modules,
          programmeCategory,
          registrationFee,
          tuition: program.tuitionSponsored === false ? (program.tuition ?? 0) : 0,
        };
        try {
          const programCode = programCodeFor(program.title, id);
          const awardType = program.awardType || (program.certification?.toLowerCase().startsWith("diploma") ? "Diploma" : program.certification?.toLowerCase() === "certificate of completion" ? "Certificate of Completion" : "Certificate");
          const full = {
            id,
            code: programCode,
            name: program.title,
            title: program.title,
            category: program.category,
            programme_category: programmeCategory,
            skill_category: program.skillCategory || null,
            duration_weeks: program.durationWeeks,
            duration_days: program.durationDays ?? null,
            total_learning_hours: program.totalLearningHours ?? null,
            tuition: program.tuition,
            registration_fee: registrationFee,
            tuition_sponsored: program.tuitionSponsored ?? true,
            tuition_note: program.tuitionNote || "Tuition is sponsored by AFRICA OF HOPE. Students pay only the registration package shown for their programme.",
            payment_arrangements: program.paymentArrangements || "Reserve your seat with 50% of the registration package and pay the balance before classes begin. Every payment is receipted in the student portal.",
            assessment_requirements: program.assessmentRequirements || "Complete all weekly modules, assignments, self-assessments and the final assessment. Attendance is required where applicable.",
            course_objectives: program.objectives || `Equip learners with practical, job-ready skills in ${program.title} through guided lessons, applied practice and assessment.`,
            learning_outcomes: program.learningOutcomes || `On completion, learners can explain the core concepts of ${program.title}, complete practical tasks to the required standard, and apply the skills in professional and community settings.`,
            award_type: awardType,
            instructor_id: program.instructorId || null,
            certification: program.certification,
            description: program.description,
            entry_requirements: program.entryRequirements,
            delivery_modes: program.deliveryModes?.length ? program.deliveryModes : [],
            self_paced_enabled: program.selfPacedEnabled ?? false,
            self_paced_requires_approval: program.selfPacedRequiresApproval ?? false,
            study_plan: program.studyPlan || null,
            image_url: program.imageUrl || null,
            published: program.published ?? true,
            closed: program.closed ?? false,
            expires_at: program.expiresAt ?? null,
          };
          let res = await supabase.from("programs").insert(full);
          if (res.error && NEW_PROGRAM_COLUMNS.some((key) => res.error!.message.includes(key))) {
            res = await supabase.from("programs").insert(withoutNewProgramColumns(full));
          }
          // Duplicate code (two programmes, same title): retry once with a unique suffix.
          if (res.error && /duplicate|unique/i.test(res.error.message) && /code/i.test(res.error.message)) {
            const retryCode = programCodeFor(`${program.title} ${id.slice(0, 8)}`, id);
            res = await supabase.from("programs").insert({ ...full, code: retryCode });
          }
          if (res.error && /code/i.test(res.error.message) && /does not exist|schema cache|Could not find/i.test(res.error.message)) {
            // Legacy table without a code column: drop code and the newest
            // optional columns, then insert the legacy shape.
            const { code: _c, delivery_modes: _dm, study_plan: _sp, image_url: _iu, published: _pub, duration_days: _dd, closed: _cl, expires_at: _ea, ...legacy } = full;
            res = await supabase.from("programs").insert(legacy);
          } else if (res.error && /delivery_modes|study_plan|image_url|published|duration_days|closed|expires_at/i.test(res.error.message)) {
            const { delivery_modes: _dm, study_plan: _sp, image_url: _iu, published: _pub, duration_days: _dd, closed: _cl, expires_at: _ea, ...base } = full;
            res = await supabase.from("programs").insert(base);
            if (res.error && /code/i.test(res.error.message) && /does not exist|schema cache|Could not find/i.test(res.error.message)) {
              const { code: _c, ...legacy } = base;
              res = await supabase.from("programs").insert(legacy);
            }
          }
          if (res.error) {
            if (/null value.*code|violates not-null.*code|code.*not-null/i.test(res.error.message)) {
              // Live trigger backstop (20261118000000) auto-fills code server-side,
              // but a stale schema cache can still reject the first write: retry once
              // with a freshly generated unique code plus the legacy name column.
              const retryCode = programCodeFor(`${program.title} ${id.slice(0, 8)}`, id);
              const retry = await supabase.from("programs").insert({ ...full, code: retryCode, name: program.title });
              if (!retry.error) res = retry;
              else return `Programme code was rejected by the database (${retry.error.message}). Apply the latest migration, then try again.`;
            } else {
              return migrationHint(res.error.message, "Programme catalogue");
            }
          }
          if (modules.length) {
            const { error: modError } = await supabase.from("program_modules").insert(
              modules.map((m, index) => ({
                id: m.id,
                program_id: id,
                name: m.title,
                weeks: m.weeks,
                summary: m.summary,
                position: index,
              })),
            );
            if (modError) {
              setState((s) => ({ ...s, programs: [...s.programs, program] }));
              await refresh();
              return migrationHint(modError.message, "Programme modules");
            }
          }
          const nextWebsiteSettings = {
            ...stateRef.current.websiteSettings,
            brochure: {
              ...resolveBrochure(stateRef.current.websiteSettings.brochure),
              downloads: {
                ...resolveBrochure(stateRef.current.websiteSettings.brochure).downloads,
                outdated: true,
              },
            },
          };
          const nextPrograms = [...stateRef.current.programs, program];
          setState((s) => ({
            ...s,
            programs: nextPrograms,
            websiteSettings: nextWebsiteSettings,
          }));
          await publishWebsiteSettings(nextWebsiteSettings, { programs: nextPrograms });
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Programme could not be saved. Please retry.";
        }
      },
      updateProgram: async (id, patch) => {
        const { modulesRaw, ...rest } = patch;
        const nextModules = modulesRaw === undefined
          ? undefined
          : modulesRaw
              .split(String.fromCharCode(10))
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => {
                const [title, weeks, ...summary] = line.split("|").map((part) => part.trim());
                return { id: uid(), title: title || "Module", weeks: Number.parseInt(weeks ?? "2", 10) || 2, summary: summary.join(" | ") };
              });
        try {
          const row: Record<string, unknown> = {};
          if (rest.title !== undefined) {
            row.title = rest.title;
            row.name = rest.title;
          }
          if (rest.category !== undefined) row.category = rest.category;
          if (rest.programmeCategory !== undefined) row.programme_category = rest.programmeCategory;
          if (rest.skillCategory !== undefined) row.skill_category = rest.skillCategory || null;
          if (rest.durationWeeks !== undefined) row.duration_weeks = rest.durationWeeks;
          if (rest.durationDays !== undefined) row.duration_days = rest.durationDays ?? null;
          if (rest.totalLearningHours !== undefined) row.total_learning_hours = rest.totalLearningHours ?? null;
          if (rest.registrationFee !== undefined) {
            row.registration_fee = rest.registrationFee;
            if (rest.tuition === undefined) row.tuition = 0;
          }
          if (rest.tuition !== undefined) {
            if (rest.registrationFee === undefined) row.registration_fee = rest.tuition;
            row.tuition = rest.registrationFee !== undefined ? rest.tuition : 0;
          }
          if (rest.tuitionSponsored !== undefined) row.tuition_sponsored = rest.tuitionSponsored;
          if (rest.tuitionNote !== undefined) row.tuition_note = rest.tuitionNote;
          if (rest.paymentArrangements !== undefined) row.payment_arrangements = rest.paymentArrangements;
          if (rest.assessmentRequirements !== undefined) row.assessment_requirements = rest.assessmentRequirements;
          if (rest.objectives !== undefined) row.course_objectives = rest.objectives;
          if (rest.learningOutcomes !== undefined) row.learning_outcomes = rest.learningOutcomes;
          if (rest.awardType !== undefined) row.award_type = rest.awardType;
          if (rest.instructorId !== undefined) row.instructor_id = rest.instructorId || null;
          if (rest.certification !== undefined) row.certification = rest.certification;
          if (rest.description !== undefined) row.description = rest.description;
          if (rest.entryRequirements !== undefined) row.entry_requirements = rest.entryRequirements;
          if (rest.deliveryModes !== undefined) row.delivery_modes = rest.deliveryModes?.length ? rest.deliveryModes : [];
          if (rest.studyPlan !== undefined) row.study_plan = rest.studyPlan || null;
          if (rest.imageUrl !== undefined) row.image_url = rest.imageUrl || null;
          if (rest.published !== undefined) row.published = rest.published;
          if (rest.closed !== undefined) row.closed = rest.closed;
          if (rest.expiresAt !== undefined) row.expires_at = rest.expiresAt || null;
          if (rest.selfPacedEnabled !== undefined) row.self_paced_enabled = rest.selfPacedEnabled;
          if (rest.selfPacedRequiresApproval !== undefined) row.self_paced_requires_approval = rest.selfPacedRequiresApproval;
          if (!Object.keys(row).length && !nextModules) return null;
          if (Object.keys(row).length) {
            let res = await supabase.from("programs").update(row).eq("id", id);
            if (res.error && NEW_PROGRAM_COLUMNS.some((key) => res.error!.message.includes(key))) {
              res = await supabase.from("programs").update(withoutNewProgramColumns(row)).eq("id", id);
            }
            if (res.error && /code/i.test(res.error.message) && /does not exist|schema cache|Could not find/i.test(res.error.message)) {
              const { code: _c, ...legacy } = row;
              if (Object.keys(legacy).length) res = await supabase.from("programs").update(legacy).eq("id", id);
              else res = { error: null } as unknown as typeof res;
            } else if (res.error && /delivery_modes|study_plan|image_url|published|duration_days|closed|expires_at/i.test(res.error.message)) {
              const { delivery_modes: _dm, study_plan: _sp, image_url: _iu, published: _pub, duration_days: _dd, closed: _cl, expires_at: _ea, code: _c, ...base } = row;
              // Retry with code first (live table requires it), then without.
              const { code: _keep, ...dropNew } = row;
              void _keep;
              if (Object.keys(base).length || row.code !== undefined) {
                const withCode = { ...base, ...(row.code !== undefined ? { code: row.code } : {}) };
                res = Object.keys(withCode).length
                  ? await supabase.from("programs").update(withCode).eq("id", id)
                  : ({ error: null } as unknown as typeof res);
                if (res.error && /code/i.test(res.error.message) && /does not exist|schema cache|Could not find/i.test(res.error.message) && Object.keys(base).length) {
                  res = await supabase.from("programs").update(base).eq("id", id);
                }
              } else if (Object.keys(dropNew).length) {
                void dropNew;
                res = { error: null } as unknown as typeof res;
              } else res = { error: null } as unknown as typeof res;
            }
            if (res.error) return migrationHint(res.error.message, "Programme catalogue");
          }
          if (nextModules) {
            const { error: delError } = await supabase.from("program_modules").delete().eq("program_id", id);
            if (delError) return migrationHint(delError.message, "Programme modules");
            const { error: insError } = await supabase.from("program_modules").insert(nextModules.map((m, index) => ({ id: m.id, program_id: id, name: m.title, weeks: m.weeks, summary: m.summary, position: index })));
            if (insError) return migrationHint(insError.message, "Programme modules");
          }
          const nextWebsiteSettings2 = {
            ...stateRef.current.websiteSettings,
            brochure: {
              ...resolveBrochure(stateRef.current.websiteSettings.brochure),
              downloads: {
                ...resolveBrochure(stateRef.current.websiteSettings.brochure).downloads,
                outdated: true,
              },
            },
          };
          const nextPrograms2 = stateRef.current.programs.map((p) => (p.id === id ? { ...p, ...rest, ...(nextModules ? { modules: nextModules } : null) } : p));
          setState((s) => ({
            ...s,
            programs: nextPrograms2,
            websiteSettings: nextWebsiteSettings2,
          }));
          await publishWebsiteSettings(nextWebsiteSettings2, { programs: nextPrograms2 });
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Programme update could not be saved. Please retry.";
        }
      },
      deleteProgram: async (id) => {
        try {
          const { data, error } = await supabase.from("programs").delete().eq("id", id).select("id");
          if (error) return migrationHint(error.message, "Programme catalogue");
          if (!data?.length) return "Nothing was deleted. Your account may not have permission, or the programme is already gone.";
          const nextWebsiteSettings3 = {
            ...stateRef.current.websiteSettings,
            brochure: {
              ...resolveBrochure(stateRef.current.websiteSettings.brochure),
              downloads: {
                ...resolveBrochure(stateRef.current.websiteSettings.brochure).downloads,
                outdated: true,
              },
            },
          };
          const nextPrograms3 = stateRef.current.programs.filter((p) => p.id !== id);
          setState((s) => ({
            ...s,
            programs: nextPrograms3,
            websiteSettings: nextWebsiteSettings3,
          }));
          await publishWebsiteSettings(nextWebsiteSettings3, { programs: nextPrograms3 });
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Programme could not be deleted. Please retry.";
        }
      },
      addCohort: async (payload) => {
        const id = uid();
        const cohort: Cohort = { ...payload, id };
        try {
          const { error } = await supabase.from("cohorts").insert({
            id,
            code: `COH-${cohort.startDate.slice(0, 7).replace("-", "")}-${id.slice(0, 4).toUpperCase()}`,
            name: cohort.name,
            program_id: cohort.programId,
            teacher_id: cohort.teacherId || null,
            start_date: cohort.startDate,
            end_date: cohort.endDate,
            room: cohort.room,
            learning_mode: cohort.learningMode || null,
            intake_name: cohort.intakeName || null,
            intake_number: cohort.intakeNumber || null,
            session_schedule: cohort.sessionSchedule || null,
            registration_deadline: cohort.registrationDeadline || null,
          });
          if (error) return migrationHint(error.message, "Cohorts");
          if (cohort.studentIds.length) {
            const { error: enrolError } = await supabase.from("cohort_students").insert(
              cohort.studentIds.map((studentId) => ({ cohort_id: id, student_id: studentId })),
            );
            if (enrolError) {
              setState((s) => ({ ...s, cohorts: [...s.cohorts, cohort] }));
              await refresh();
              return migrationHint(enrolError.message, "Enrolment");
            }
          }
          setState((s) => ({ ...s, cohorts: [...s.cohorts, cohort] }));
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Cohort could not be saved. Please retry.";
        }
      },
      updateCohort: async (id, payload) => {
        try {
          const row: Record<string, unknown> = {};
          if (payload.name !== undefined) row.name = payload.name;
          if (payload.programId !== undefined) row.program_id = payload.programId;
          if (payload.teacherId !== undefined) row.teacher_id = payload.teacherId || null;
          if (payload.startDate !== undefined) row.start_date = payload.startDate;
          if (payload.endDate !== undefined) row.end_date = payload.endDate;
          if (payload.room !== undefined) row.room = payload.room;
          if (payload.learningMode !== undefined) row.learning_mode = payload.learningMode || null;
          if (payload.intakeName !== undefined) row.intake_name = payload.intakeName || null;
          if (payload.intakeNumber !== undefined) row.intake_number = payload.intakeNumber || null;
          if (payload.sessionSchedule !== undefined) row.session_schedule = payload.sessionSchedule || null;
          if (payload.registrationDeadline !== undefined) row.registration_deadline = payload.registrationDeadline || null;
          if (Object.keys(row).length) {
            const { error } = await supabase.from("cohorts").update(row).eq("id", id);
            if (error) return migrationHint(error.message, "Cohorts");
          }
          if (payload.studentIds !== undefined) {
            const { error: delError } = await supabase.from("cohort_students").delete().eq("cohort_id", id);
            if (delError) return migrationHint(delError.message, "Enrolment");
            if (payload.studentIds.length) {
              const { error: insError } = await supabase.from("cohort_students").insert(
                payload.studentIds.map((student_id) => ({ cohort_id: id, student_id })),
              );
              if (insError) return migrationHint(insError.message, "Enrolment");
            }
          }
          setState((s) => ({
            ...s,
            cohorts: s.cohorts.map((c) => (c.id === id ? { ...c, ...payload } : c)),
          }));
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Cohort update could not be saved. Please retry.";
        }
      },
      deleteCohort: async (id) => {
        try {
          const { error: linkError } = await supabase.from("cohort_students").delete().eq("cohort_id", id);
          if (linkError) return migrationHint(linkError.message, "Enrolment");
          const { data, error } = await supabase.from("cohorts").delete().eq("id", id).select("id");
          if (error) return migrationHint(error.message, "Cohorts");
          if (!data?.length) return "Nothing was deleted. Your account may not have permission, or the cohort is already gone.";
          setState((s) => ({ ...s, cohorts: s.cohorts.filter((c) => c.id !== id) }));
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Cohort could not be deleted. Please retry.";
        }
      },
      markAttendance: async (cohortId, date, statuses) => {
        const rows = Object.entries(statuses).map(([studentId, status]) => ({
          id: uid(),
          cohortId,
          studentId,
          date,
          status,
        }));
        const keptStudentIds = Object.keys(statuses);
        try {
          if (rows.length) {
            const { error: upsertError } = await supabase.from("attendance").upsert(
              rows.map((r) => ({
                cohort_id: cohortId,
                student_id: r.studentId,
                attendance_date: date,
                status: r.status,
              })),
              { onConflict: "cohort_id,student_id,attendance_date" },
            );
            if (upsertError) return migrationHint(upsertError.message, "Attendance");
          }
          let clear = supabase.from("attendance").delete().eq("cohort_id", cohortId).eq("attendance_date", date);
          if (keptStudentIds.length) clear = clear.not("student_id", "in", `(${keptStudentIds.join(",")})`);
          const { error: clearError } = await clear;
          if (clearError) return migrationHint(clearError.message, "Attendance");
          setState((s) => ({
            ...s,
            attendance: [
              ...s.attendance.filter((a) => !(a.cohortId === cohortId && a.date === date)),
              ...rows,
            ],
          }));
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Attendance could not be saved. Please retry.";
        }
      },
      addAssignment: async (payload) => {
        const id = uid();
        const { data, error, } = await supabase.from("assignments").insert({
          id, cohort_id: payload.cohortId, title: payload.title,
          due_date: payload.dueDate, max_marks: payload.maxMarks,
          description: payload.description, time_limit_minutes: payload.timeLimitMinutes ?? null,
          category: payload.category ?? "assignment",
          assignment_type: payload.assignmentType ?? "individual",
          late_allowed: payload.lateAllowed ?? true,
          late_penalty_percent: payload.latePenaltyPercent ?? 0,
          resubmission_allowed: payload.resubmissionAllowed ?? false,
          max_resubmissions: payload.maxResubmissions ?? 1,
          peer_review_enabled: payload.peerReviewEnabled ?? false,
          peer_reviews_required: payload.peerReviewsRequired ?? 0,
          peer_review_due_at: payload.peerReviewDueAt ?? null,
        }).select("id").single();
        if (error || !data) throw new Error(error?.message ?? "Assignment was not saved.");
        await refresh();
      },
      updateAssignment: async (id, payload) => {
        const row: Record<string, unknown> = {};
        if (payload.cohortId !== undefined) row.cohort_id = payload.cohortId;
        if (payload.title !== undefined) row.title = payload.title;
        if (payload.dueDate !== undefined) row.due_date = payload.dueDate;
        if (payload.maxMarks !== undefined) row.max_marks = payload.maxMarks;
        if (payload.description !== undefined) row.description = payload.description;
        if (payload.timeLimitMinutes !== undefined) row.time_limit_minutes = payload.timeLimitMinutes;
        if (payload.category !== undefined) row.category = payload.category;
        if (payload.assignmentType !== undefined) row.assignment_type = payload.assignmentType;
        if (payload.lateAllowed !== undefined) row.late_allowed = payload.lateAllowed;
        if (payload.latePenaltyPercent !== undefined) row.late_penalty_percent = payload.latePenaltyPercent;
        if (payload.resubmissionAllowed !== undefined) row.resubmission_allowed = payload.resubmissionAllowed;
        if (payload.maxResubmissions !== undefined) row.max_resubmissions = payload.maxResubmissions;
        if (payload.peerReviewEnabled !== undefined) row.peer_review_enabled = payload.peerReviewEnabled;
        if (payload.peerReviewsRequired !== undefined) row.peer_reviews_required = payload.peerReviewsRequired;
        if (payload.peerReviewDueAt !== undefined) row.peer_review_due_at = payload.peerReviewDueAt;
        const { error } = await supabase.from("assignments").update(row).eq("id", id);
        if (error) throw new Error(migrationHint(error.message, "Assignments"));
        setState((s) => ({ ...s, assignments: s.assignments.map((a) => (a.id === id ? { ...a, ...payload } : a)) }));
        await refresh();
      },
      deleteAssignment: async (id) => {
        await supabase.from("submissions").delete().eq("assignment_id", id);
        const { data, error } = await supabase.from("assignments").delete().eq("id", id).select("id");
        if (error) throw new Error(migrationHint(error.message, "Assignments"));
        if (!data?.length) throw new Error("Nothing was deleted. Your account may not have permission, or the assignment is already gone.");
        setState((s) => ({ ...s, assignments: s.assignments.filter((a) => a.id !== id), submissions: s.submissions.filter((x) => x.assignmentId !== id) }));
        await refresh();
      },
      gradeSubmission: async (assignmentId, studentId, marks, feedback) => {
        const assignment = state.assignments.find((a) => a.id === assignmentId);
        if (!assignment || !Number.isFinite(marks) || marks < 0 || marks > assignment.maxMarks) {
          throw new Error("Enter marks within the assignment's allowed range.");
        }
        const { data, error } = await supabase.from("submissions")
          .update({ marks, feedback, status: "Graded" })
          .eq("assignment_id", assignmentId).eq("student_id", studentId).select("id").single();
        if (error || !data) throw new Error(error?.message ?? "No submitted work was found to grade.");
        await refresh();
      },
      submitSubmission: async (assignmentId, studentId, text, attachment) => {
        if (!sessionUserId || studentId !== sessionUserId) throw new Error("Sign in with your own account to submit.");
        const assignment = state.assignments.find((a) => a.id === assignmentId);
        if (assignment?.timeLimitMinutes) throw new Error("Open the timed classwork dialog to start or resume this assignment.");
        const response = [text.trim(), attachment.trim() ? `Work reference: ${attachment.trim()}` : ""].filter(Boolean).join("\n\n");
        if (!response) throw new Error("Add your answer before submitting.");
        await academicApi.startClasswork(assignmentId);
        await academicApi.submitClasswork(assignmentId, response, null);
        await refresh();
      },
      addFeeTransaction: async (payload) => {
        const id = uid();
        try {
          const { error } = await supabase.from("fee_transactions").insert({
            id,
            student_id: payload.studentId,
            category: payload.category,
            amount: payload.amount,
            transaction_date: payload.date,
            method: payload.method,
            reference: payload.reference,
          });
          if (error) return migrationHint(error.message, "Fee transactions");
          setState((s) => ({ ...s, fees: [...s.fees, { ...payload, id }] }));
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Payment could not be recorded. Please retry.";
        }
      },
      updateFeeTransaction: async (id, payload) => {
        const row: Record<string, unknown> = {};
        if (payload.studentId !== undefined) row.student_id = payload.studentId;
        if (payload.category !== undefined) row.category = payload.category;
        if (payload.amount !== undefined) row.amount = payload.amount;
        if (payload.date !== undefined) row.transaction_date = payload.date;
        if (payload.method !== undefined) row.method = payload.method;
        if (payload.reference !== undefined) row.reference = payload.reference;
        const { error } = await supabase.from("fee_transactions").update(row).eq("id", id);
        if (error) return migrationHint(error.message, "Fee transactions");
        setState((s) => ({ ...s, fees: s.fees.map((f) => (f.id === id ? { ...f, ...payload } : f)) }));
        await refresh();
        return null;
      },
      deleteFeeTransaction: async (id) => {
        const { data, error } = await supabase.from("fee_transactions").delete().eq("id", id).select("id");
        if (error) return migrationHint(error.message, "Fee transactions");
        if (!data?.length) return "Nothing was deleted. Your account may not have permission, or the transaction is already gone.";
        setState((s) => ({ ...s, fees: s.fees.filter((f) => f.id !== id) }));
        await refresh();
        return null;
      },
      issueCertificate: async (studentId, programId, honors, certificateType, completionDate, overrides) => {
        // The database assigns the serial and enforces completion/authorization, so the
        // browser never invents an identifier. A failure is surfaced, never faked locally.
        const certificate = await certificatesApi.issue(studentId, programId, honors, certificateType, completionDate, overrides);
        // Pending certificates stay out of the student's portal cache until both approvals release them.
        if (!(currentUser?.role === "Student" && certificate.status === "Pending Approval")) {
          setState((s) => ({
            ...s,
            certificates: s.certificates.some((c) => c.id === certificate.id)
              ? s.certificates.map((c) => (c.id === certificate.id ? certificate : c))
              : [...s.certificates, certificate],
          }));
        }
        return certificate;
      },
      approveCertificate: async (certificateId) => {
        const certificate = await certificatesApi.approve(certificateId);
        setState((s) => ({
          ...s,
          certificates: s.certificates.map((c) => (c.id === certificate.id ? certificate : c)),
        }));
        return certificate;
      },
      revokeCertificate: async (certificateId, reason) => {
        const certificate = await certificatesApi.revoke(certificateId, reason);
        setState((s) => ({
          ...s,
          certificates: s.certificates.map((c) => (c.id === certificate.id ? certificate : c)),
        }));
        return certificate;
      },
      deleteRevokedCertificates: async (certificateIds) => {
        const count = await certificatesApi.deleteRevoked(certificateIds);
        if (count > 0) {
          const removed = new Set(certificateIds);
          setState((s) => ({ ...s, certificates: s.certificates.filter((c) => !removed.has(c.id)) }));
        }
        return count;
      },
      addAnnouncement: async (payload) => {
        const id = uid();
        const date = today();
        try {
          const { error } = await supabase.from("announcements").insert({
            id,
            title: payload.title,
            body: payload.body,
            category: payload.category,
            published_date: date,
            author: currentUser?.name || "School Office",
            author_id: currentUser?.id ?? null,
          });
          if (error) return migrationHint(error.message, "Bulletins");
          // Tell every active member through the central notification service (deduplicated per bulletin).
          const audience = state.users.filter((u) => u.status === "Active" && u.id !== currentUser?.id).map((u) => u.id).slice(0, 500);
          if (audience.length && payload.status !== "draft") {
            void notify({ event: "system-announcement", recipients: audience, data: { title: payload.title, message: payload.body.slice(0, 200) }, idempotencyKey: `announcement-${id}` });
          }
          setState((s) => ({ ...s, announcements: [{ ...payload, id, date }, ...s.announcements] }));
          await refresh();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Bulletin could not be published. Please retry.";
        }
      },
      updateSystemSettings: async (patch) => {
        const settings = { ...stateRef.current.settings, ...patch };
        const row = settingsRow(settings, state.websiteSettings, state.themeSettings);
        // Website and appearance are published independently; never overwrite them here.
        const { website_settings, theme_settings, ...systemPatch } = row;
        const error = await persistSettingsPatch(systemPatch);
        if (error) toast.error(`Settings: ${error}`);
        else setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
        return error;
      },
      publishWebsiteSettings,
      saveCertificateBranding,
      publishThemeSettings,
      clearTransactionalData: () => "Bulk deletion is disabled to protect real records. No data was deleted.",
      importSystemData: () => {
        throw new Error("Browser backup imports are disabled for live records. Use a reviewed, backed-up server restoration instead.");
      },
      resetDemoData: async () => {
        const id = toast.loading("Refreshing portal data from the live database…");
        const ok = await refresh(true);
        if (ok) toast.success("Portal data is up to date.", { id });
        else toast.error("Could not reach the live database. Check your connection and try again.", { id });
        return ok;
      },
      adminUsers: async (action, body) => {
        const { data, error } = await supabase.functions.invoke("admin-users", {
          body: { action, ...body },
        });
        const payload = data as { error?: string; code?: string; temporary_password?: string } | null;
        let serverMessage: string | undefined = payload?.error;
        let serverCode: string | undefined = payload?.code;
        // supabase-js surfaces Edge Function 4xx/5xx as a generic
        // "Edge Function returned a non-2xx status code" error. The real
        // reason lives in the response body, so extract it before toasting.
        if (error && !serverMessage) {
          try {
            const ctx = (error as unknown as { context?: unknown }).context as
              | { json?: unknown; text?: unknown }
              | Response
              | undefined;
            const asJson = typeof (ctx as { json?: unknown })?.json === "function"
              ? await ((ctx as Response).clone?.() ?? (ctx as Response)).json().catch(() => null)
              : null;
            const parsed = (asJson ?? (typeof ctx === "object" && ctx !== null && "error" in ctx ? ctx : null)) as {
              error?: unknown;
              code?: unknown;
              msg?: unknown;
              message?: unknown;
            } | null;
            if (parsed && typeof parsed.error === "string") serverMessage = parsed.error;
            else if (parsed && typeof parsed.message === "string") serverMessage = parsed.message;
            else if (parsed && typeof parsed.msg === "string") serverMessage = parsed.msg;
            if (parsed && typeof parsed.code === "string") serverCode = parsed.code;
            if (!serverMessage && typeof (ctx as { text?: unknown })?.text === "function") {
              const text = await ((ctx as Response).clone?.() ?? (ctx as Response)).text().catch(() => "");
              if (text) {
                try {
                  const j = JSON.parse(text) as { error?: unknown; message?: unknown; code?: unknown };
                  if (typeof j.error === "string") serverMessage = j.error;
                  else if (typeof j.message === "string") serverMessage = j.message;
                  if (typeof j.code === "string") serverCode = j.code;
                } catch {
                  serverMessage = text.slice(0, 300);
                }
              }
            }
          } catch {
            /* fall through to the generic message below */
          }
        }
        if (error || payload?.error) {
          if (serverCode === "delete_disabled") {
            const preserved = `${serverMessage ?? "Permanent deletion is disabled to preserve school records."} Use Suspend to deactivate the account — records are preserved.`;
            toast.info(preserved);
            return preserved;
          }
          const message = serverMessage ?? error?.message ?? "Request failed";
          const hint = serverCode && serverCode !== "internal" ? ` (${serverCode})` : "";
          const friendly = /non-2xx/i.test(message) && !serverMessage
            ? "The account service returned an error without details. Open the Supabase dashboard → Edge Functions → admin-users → Logs, then retry. If it persists, redeploy the admin-users function."
            : `${message}${/\([a-z_]+\)$/.test(message) ? "" : hint}`;
          toast.error(friendly);
          return friendly;
        }
        if (payload?.temporary_password) {
          toast.success(`Staff account created. Temporary password: ${payload.temporary_password} — share it with the new staff member.`);
        } else {
          const labels: Record<string, string> = {
            create: "Staff account created.",
            update: "Account updated.",
            reset_password: "Password reset started.",
            delete: "Permanent deletion is disabled — use Suspend instead.",
          };
          toast.success(labels[action] ?? "Done.");
        }
        await refresh();
        return null;
      },
      assignStudent: async (id, programIds, cohortIds) => {
        const { error: profileError } = await supabase
          .from("profiles")
          .update({ program_ids: programIds })
          .eq("id", id);
        if (profileError) {
          toast.error(`Assign programmes: ${profileError.message}`);
          return profileError.message;
        }
        const current = state.cohorts.filter((c) => c.studentIds.includes(id)).map((c) => c.id);
        const toAdd = cohortIds.filter((c) => !current.includes(c));
        const toRemove = current.filter((c) => !cohortIds.includes(c));
        if (toAdd.length) {
          const { error } = await supabase
            .from("cohort_students")
            .insert(toAdd.map((cohort_id) => ({ cohort_id, student_id: id })));
          if (error) {
            toast.error(`Assign cohorts: ${error.message}`);
            return error.message;
          }
        }
        if (toRemove.length) {
          const { error } = await supabase
            .from("cohort_students")
            .delete()
            .eq("student_id", id)
            .in("cohort_id", toRemove);
          if (error) {
            toast.error(`Remove cohorts: ${error.message}`);
            return error.message;
          }
        }
        setState((s) => ({
          ...s,
          users: s.users.map((u) => (u.id === id ? { ...u, programIds, cohortIds } : u)),
          cohorts: s.cohorts.map((c) => ({
            ...c,
            studentIds: cohortIds.includes(c.id)
              ? Array.from(new Set([...c.studentIds, id]))
              : c.studentIds.filter((sid) => sid !== id),
          })),
        }));
        toast.success("Assignment saved.");
        return null;
      },
      setRolePermission: (role, permission, on) => {
        if (role === "Super Admin") return;
        const key = role as Exclude<Role, "Super Admin">;
        const prevList = state.rolePermissions[role] ?? DEFAULT_ROLE_PERMISSIONS[key] ?? [];
        const nextList = on
          ? Array.from(new Set([...prevList, permission]))
          : prevList.filter((p) => p !== permission);
        setState((s) => ({ ...s, rolePermissions: { ...s.rolePermissions, [role]: nextList } }));
        const task = on
          ? supabase.from("role_permissions").upsert({ role, permission }, { onConflict: "role,permission" })
          : supabase.from("role_permissions").delete().eq("role", role).eq("permission", permission);
        void Promise.resolve(task).then((res) => {
          const resError = (res as { error?: { message: string } | null } | null)?.error;
          if (resError) {
            setState((s) => ({ ...s, rolePermissions: { ...s.rolePermissions, [role]: prevList } }));
            toast.error(`Permission update failed: ${resError.message}`);
          }
        });
      },
      resetRolePermissions: (role) => {
        if (role === "Super Admin") return;
        const key = role as Exclude<Role, "Super Admin">;
        const defaults = DEFAULT_ROLE_PERMISSIONS[key] ?? [];
        const prevList = state.rolePermissions[role] ?? [];
        setState((s) => ({ ...s, rolePermissions: { ...s.rolePermissions, [role]: defaults } }));
        void (async () => {
          const del = await supabase.from("role_permissions").delete().eq("role", role);
          if (del.error) {
            toast.error(`Reset failed: ${del.error.message}`);
            setState((s) => ({ ...s, rolePermissions: { ...s.rolePermissions, [role]: prevList } }));
            return;
          }
          if (defaults.length) {
            const ins = await supabase
              .from("role_permissions")
              .insert(defaults.map((permission) => ({ role, permission })));
            if (ins.error) {
              toast.error(`Reset failed: ${ins.error.message}`);
              return;
            }
          }
          toast.success(`${role} reset to defaults.`);
        })();
      },
    };
    return value;
  }, [state, sessionUserId, loading, live, refresh, reloadKey]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

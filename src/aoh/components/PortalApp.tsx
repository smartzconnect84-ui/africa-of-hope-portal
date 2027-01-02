import { Suspense, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle, BellRing, Check, CheckCircle2, Clock3, FileText, LogOut, Mail, Phone, Search, ShieldCheck, Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { peekNavSlot, useNavSlot } from "@/aoh/lib/navHistory";
import type { User } from "@/aoh/types";
import BrandLockup from "./brand/BrandLockup";
import { cn } from "@/aoh/lib/utils";
import {
  buildApplicationStages,
  getApplicationStatusCopy,
  resolveApplicationState,
  type ApplicationStatusKey,
} from "@/aoh/lib/applicationStatus";
import Navigation from "./Navigation";
import { useVisiblePortalViews, getPortalView } from "../portalViews";
import AuthPortal, { type AuthTab } from "./AuthPortal";
import MfaGate from "./MfaGate";
import ErrorBoundary from "./ErrorBoundary";
import PortalBulletinBanner from "./portal/PortalBulletinBanner";
import PromotionSpotlight from "./promotions/PromotionSpotlight";
import KnockProviderShell from "./notifications/KnockProviderShell";
import PushPermissionPrompt from "./pwa/PushPermissionPrompt";
import FirstLoginLanguageDialog, { hasChosenLanguage } from "./FirstLoginLanguageDialog";
import { Button } from "@/aoh/components/ui/button";
import { consumePendingPushView, resolvePushDestination } from "@/aoh/lib/androidPush";
import { buildTermDates } from "@/aoh/lib/termDates";
import { formatCalendarDate } from "@/aoh/lib/academicCalendar";

const NEXT_STEPS = [
  "Your application is currently in the administrative review queue.",
  "Our Admissions Team will review your submitted information and supporting documents.",
  "Once your application is approved, your student portal access will be activated.",
  "You will receive an official admission notification with instructions on how to proceed.",
  "You can then access your student dashboard and continue with your academic registration.",
] as const;

const STATUS_VISUALS: Record<
  ApplicationStatusKey,
  { icon: LucideIcon; iconBox: string; messageBox: string; badge: string; headingColor: string }
> = {
  pending_review: {
    icon: Clock3,
    iconBox: "bg-[#fff8e6] ring-1 ring-[#D4AF37]/45 text-[#9A7416]",
    messageBox: "border-[#D4AF37]/35 bg-[#fffaf0]",
    badge: "border-[#D4AF37]/40 bg-[#fff8e6] text-[#7A5A00]",
    headingColor: "#16803C",
  },
  under_review: {
    icon: Search,
    iconBox: "bg-[#eaf7ef] ring-1 ring-[#16803C]/20 text-[#16803C]",
    messageBox: "border-[#16803C]/15 bg-[#f2faf5]",
    badge: "border-[#16803C]/20 bg-[#eaf7ef] text-[#16803C]",
    headingColor: "#16803C",
  },
  approved: {
    icon: CheckCircle2,
    iconBox: "bg-[#eaf7ef] ring-1 ring-[#16803C]/20 text-[#16803C]",
    messageBox: "border-[#16803C]/20 bg-[#f2faf5]",
    badge: "border-[#16803C]/20 bg-[#eaf7ef] text-[#16803C]",
    headingColor: "#16803C",
  },
  rejected: {
    icon: AlertTriangle,
    iconBox: "bg-rose-50 ring-1 ring-rose-200 text-rose-600",
    messageBox: "border-rose-200 bg-rose-50/70",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    headingColor: "#111111",
  },
  additional_information_required: {
    icon: FileText,
    iconBox: "bg-[#fff8e6] ring-1 ring-[#D4AF37]/45 text-[#9A7416]",
    messageBox: "border-[#D4AF37]/35 bg-[#fffaf0]",
    badge: "border-[#D4AF37]/40 bg-[#fff8e6] text-[#7A5A00]",
    headingColor: "#16803C",
  },
  awaiting_payment: {
    icon: Wallet,
    iconBox: "bg-[#fff8e6] ring-1 ring-[#D4AF37]/45 text-[#9A7416]",
    messageBox: "border-[#D4AF37]/35 bg-[#fffaf0]",
    badge: "border-[#D4AF37]/40 bg-[#fff8e6] text-[#7A5A00]",
    headingColor: "#16803C",
  },
};

function PendingNotice({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { state } = useApp();
  const reduceMotion = useReducedMotion();
  const statusKey = resolveApplicationState(user.status);
  const copy = getApplicationStatusCopy(user.status);
  const stages = buildApplicationStages(user.status);
  const visual = STATUS_VISUALS[statusKey];
  const StatusIcon = visual.icon;
  const completedCount = stages.filter((stage) => stage.status === "completed").length;
  const displayName = user.name?.trim() || "Student";
  const contactEmail = state.settings.contactEmail?.trim() || "afrohope033@gmail.com";
  const rawPhone = (state.settings.contactPhone || "").replace(/^For Inquiries:\s*/i, "").replace(/\s+/g, " ").trim();
  const contactPhone = rawPhone || "+231 776 679 963";
  const opening = buildTermDates(state).find((entry) => entry.kind === "opening" || entry.kind === "intake");
  const openingText = opening ? `${opening.label} begins ${formatCalendarDate(opening.start)}` : "Cohort classes begin on the published academic calendar date";
  const logoSrc =
    state.websiteSettings.logos?.header ||
    state.websiteSettings.logoUrl ||
    state.websiteSettings.logos?.footer ||
    "/logo/aoh-logo.png";
  const academyName = state.settings.academyName || "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES";
  const reveal = (delay = 0) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.4, delay, ease: "easeOut" as const },
        };
  const showReminder =
    copy.isReview ||
    statusKey === "approved" ||
    statusKey === "additional_information_required" ||
    statusKey === "awaiting_payment";

  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-[#f7f3e8] text-black">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-[#16803C]/10 blur-3xl" />
        <div className="absolute -right-24 top-1/3 h-80 w-80 rounded-full bg-[#D4AF37]/15 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-[#16803C]/10 to-transparent" />
      </div>

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6 lg:px-8">
        <BrandLockup
          logoUrl={logoSrc}
          academyName={academyName}
          size="lg"
          tone="light"
          showTagline={false}
          className="min-w-0"
          logoClassName="max-w-[180px] sm:max-w-[230px]"
          nameClassName="hidden max-w-[190px] text-[10px] leading-4 tracking-[0.12em] text-black/80 sm:block sm:max-w-[250px] sm:text-xs lg:max-w-[330px]"
        />
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#16803C]/15 bg-white/85 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#16803C] shadow-sm backdrop-blur sm:px-3.5 sm:text-[10px] sm:tracking-[0.16em]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Admissions Portal
        </span>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 lg:px-8">
        <motion.section
          {...reveal(0)}
          aria-labelledby="welcome-notification-title"
          className="mb-5 overflow-hidden rounded-2xl border border-[#16803C]/15 bg-white shadow-[0_10px_30px_rgba(22,128,60,0.07)] sm:mb-6 sm:rounded-[26px]"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#16803C] via-[#48A56D] to-[#D4AF37]" aria-hidden="true" />
          <div className="flex flex-col gap-3.5 p-5 sm:flex-row sm:items-start sm:gap-4 sm:p-6 lg:p-7">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#eaf7ef] text-[#16803C] ring-1 ring-[#16803C]/15 sm:h-12 sm:w-12">
              <BellRing className="h-5 w-5 sm:h-[22px] sm:w-[22px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#9A7416]">Admissions Update</p>
              <h2 id="welcome-notification-title" className="mt-1.5 text-lg font-extrabold leading-snug sm:text-xl lg:text-2xl" style={{ color: "#16803C" }}>
                Welcome to the 2027/2028 Academic Year!
              </h2>
              <p className="mt-2 max-w-4xl text-sm leading-6 text-black/70 sm:text-[15px] sm:leading-7">
                Admissions for the 2027/2028 academic year are open. {openingText}. Self-paced learning can start now after your training plan is approved. Prospective students are invited to submit their applications online through our Admissions Portal. Our Admissions Team will review your application and contact you regarding the next steps.
              </p>
            </div>
          </div>
        </motion.section>

        <motion.section
          {...reveal(0.06)}
          aria-labelledby="application-status-title"
          className="overflow-hidden rounded-3xl border border-black/5 bg-white shadow-[0_20px_50px_rgba(17,24,17,0.08)] sm:rounded-[32px]"
        >
          <div className="border-b border-black/5 bg-gradient-to-br from-white via-white to-[#fbf8ef] p-5 sm:p-7 lg:p-9">
            <div className="flex items-start gap-4 sm:gap-5">
              <span className={cn("grid h-14 w-14 shrink-0 place-items-center rounded-2xl shadow-sm sm:h-16 sm:w-16", visual.iconBox)}>
                <StatusIcon className="h-7 w-7 sm:h-8 sm:w-8" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] sm:text-[11px] sm:tracking-[0.16em]", visual.badge)}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                  {copy.badge}
                </span>
                <h1
                  id="application-status-title"
                  className="mt-2 text-[22px] font-black leading-tight tracking-[0.035em] sm:text-3xl sm:tracking-[0.04em] lg:text-[34px]"
                  style={{ color: visual.headingColor }}
                >
                  {copy.heading}
                </h1>
                <p className="mt-2 text-sm text-black/55">
                  Application status for <span className="font-semibold text-black/80">{displayName}</span>
                </p>
              </div>
            </div>

            <motion.div
              key={statusKey}
              role="status"
              aria-live="polite"
              {...(reduceMotion
                ? {}
                : {
                    initial: { opacity: 0, y: 8 },
                    animate: { opacity: 1, y: 0 },
                    transition: { duration: 0.35, ease: "easeOut" as const },
                  })}
              className={cn("mt-6 flex items-start gap-3 rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4", visual.messageBox)}
            >
              <StatusIcon
                className={cn("mt-0.5 h-5 w-5 shrink-0", statusKey === "rejected" ? "text-rose-600" : "text-[#16803C]")}
                strokeWidth={2}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-black/45">Current Status</p>
                <p className="mt-1 text-sm font-semibold leading-6 text-black/85 sm:text-[15px]">{copy.message}</p>
              </div>
            </motion.div>
          </div>

          <div className="grid items-start gap-5 p-5 sm:gap-6 sm:p-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-8 lg:p-9">
            <motion.article {...reveal(0.1)} className="min-w-0 rounded-2xl border border-black/5 bg-[#fffdf8] p-5 sm:p-6 lg:p-7">
              <div className="space-y-4 text-[14px] leading-7 text-black/75 sm:text-[15px]">
                <p className="text-base font-bold text-black sm:text-lg">Dear {displayName},</p>
                <p>
                  Thank you for choosing <strong className="font-bold text-black">AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES</strong>.
                </p>
                {copy.isReview ? (
                  <>
                    <p>
                      We have successfully received your application for admission. Your application is currently awaiting review and approval by our Admissions Administration Team.
                    </p>
                    <div className="rounded-2xl border border-[#D4AF37]/25 bg-white p-4 sm:p-5">
                      <h3 className="text-base font-extrabold" style={{ color: "#16803C" }}>
                        What happens next?
                      </h3>
                      <ol className="mt-3 space-y-3">
                        {NEXT_STEPS.map((step, index) => (
                          <li key={step} className="flex gap-3">
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#eaf7ef] text-[11px] font-extrabold text-[#16803C] ring-1 ring-[#16803C]/10">
                              {index + 1}
                            </span>
                            <span className="min-w-0 pt-0.5 text-sm leading-6 text-black/75">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </>
                ) : (
                  <p>{copy.followUp}</p>
                )}
                {showReminder && (
                  <p className="rounded-xl border border-[#16803C]/10 bg-[#f2faf5] px-4 py-3 text-sm leading-6 text-black/75">
                    Please ensure that you use the same email address and password you provided when creating your account.
                  </p>
                )}
                {copy.isReview && (
                  <p>Thank you for your patience. We look forward to welcoming you to our learning community!</p>
                )}
                <div className="border-t border-black/5 pt-5">
                  <p className="text-xs font-extrabold uppercase leading-5 tracking-[0.12em] text-black sm:text-[13px] sm:tracking-[0.16em]">
                    AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
                  </p>
                </div>
              </div>
            </motion.article>

            <motion.aside
              {...reveal(0.16)}
              aria-labelledby="application-progress-title"
              className="min-w-0 rounded-2xl border border-black/5 bg-white p-5 shadow-[0_8px_24px_rgba(17,24,17,0.04)] sm:p-6 lg:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#9A7416]">Your Application Journey</p>
                  <h2 id="application-progress-title" className="mt-1 text-lg font-extrabold leading-snug sm:text-xl" style={{ color: "#16803C" }}>
                    Application Progress
                  </h2>
                </div>
                <span className="shrink-0 rounded-full border border-[#16803C]/15 bg-[#eaf7ef] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#16803C]">
                  {completedCount} of {stages.length} completed
                </span>
              </div>
              <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-[#16803C]/10" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#16803C] to-[#D4AF37] transition-[width] duration-700 ease-out"
                  style={{ width: `${Math.max(4, Math.round((completedCount / stages.length) * 100))}%` }}
                />
              </div>
              <ol className="mt-5">
                {stages.map((stage, index) => {
                  const isCompleted = stage.status === "completed";
                  const isActive = stage.status === "in_progress";
                  return (
                    <li key={stage.key} className="relative flex gap-3 pb-5 last:pb-0">
                      {index < stages.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute bottom-0 left-4 top-8 w-0.5",
                            isCompleted ? "bg-[#16803C]/55" : "bg-black/[0.07]",
                          )}
                        />
                      )}
                      <span
                        className={cn(
                          "relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[11px] font-extrabold transition-colors",
                          isCompleted
                            ? "border-[#16803C] bg-[#16803C] text-white"
                            : isActive
                              ? "border-2 border-[#16803C] bg-white text-[#16803C] shadow-[0_0_0_4px_rgba(212,175,55,0.18)]"
                              : "border-black/10 bg-white text-black/35",
                        )}
                      >
                        {isCompleted ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> : index + 1}
                        {isActive && (
                          <span aria-hidden="true" className="absolute -inset-1 rounded-full border border-[#D4AF37]/60 motion-safe:animate-pulse" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                          <p className={cn("text-sm font-bold leading-5", isCompleted || isActive ? "text-black" : "text-black/50")}>
                            {stage.label}
                          </p>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                              isCompleted
                                ? "bg-[#eaf7ef] text-[#16803C]"
                                : isActive
                                  ? "bg-[#fff8e6] text-[#7A5A00]"
                                  : "bg-black/[0.04] text-black/40",
                            )}
                          >
                            {isCompleted ? "Completed" : isActive ? "In Progress" : "Pending"}
                          </span>
                        </div>
                        <p className={cn("mt-1 text-xs leading-5", isCompleted || isActive ? "text-black/55" : "text-black/40")}>
                          {stage.detail}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </motion.aside>
          </div>
        </motion.section>

        <motion.div
          {...reveal(0.2)}
          className="mt-5 flex flex-col gap-4 rounded-2xl border border-black/5 bg-white/85 px-5 py-4 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:gap-6"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-black/40">Need assistance?</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-black/65">
              <a href={`tel:${contactPhone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 transition-colors hover:text-[#16803C]">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {contactPhone}
              </a>
              <a href={`mailto:${contactEmail}`} className="inline-flex min-w-0 items-center gap-1.5 break-all transition-colors hover:text-[#16803C]">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {contactEmail}
              </a>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onSignOut}
            className="w-full shrink-0 rounded-xl border-[#16803C]/25 bg-white text-[#16803C] hover:bg-[#eaf7ef] hover:text-[#16803C] sm:w-auto"
          >
            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" /> Sign out
          </Button>
        </motion.div>
      </main>
    </div>
  );
}

export default function PortalApp({ onExitToPublic, initialTab }: { onExitToPublic: () => void; initialTab: AuthTab }) {
  const { currentUser, logout } = useApp();
  const [view, setView] = useState(() => {
    try {
      const pending = sessionStorage.getItem("aoh-portal-open-view");
      if (pending) return pending;
    } catch { /* optional */ }
    const remembered = peekNavSlot("portalView");
    if (remembered) return remembered;
    try { return localStorage.getItem("aoh-portal-view") || "dashboard"; }
    catch { return "dashboard"; }
  });
  useEffect(() => {
    try { sessionStorage.removeItem("aoh-portal-open-view"); } catch { /* optional */ }
  }, []);
  // Back / Forward (browser, Android button, swipe) move between portal modules.
  useNavSlot("portalView", view, setView);
  const { ctx, views } = useVisiblePortalViews();
  const [langPickerOpen, setLangPickerOpen] = useState(false);

  // First sign-in: ask for the preferred language once per user on this device.
  useEffect(() => {
    if (!currentUser?.id || (currentUser.role === "Student" && currentUser.status !== "Active")) {
      setLangPickerOpen(false);
      return;
    }
    setLangPickerOpen(!hasChosenLanguage(currentUser.id));
  }, [currentUser?.id, currentUser?.role, currentUser?.status]);

  // f123 — remember the last portal page across refresh.
  useEffect(() => {
    try { localStorage.setItem("aoh-portal-view", view); } catch { /* optional preference */ }
  }, [view]);

  // Resume a push-tap destination after sign-in (works for PWA + APK wrapper).
  useEffect(() => {
    try {
      const pending = consumePendingPushView();
      if (!pending) return;
      const dest = resolvePushDestination(`/?push_view=${pending}`);
      if (dest?.site === "portal" && dest.view) setView(dest.view);
    } catch { /* best-effort */ }
  }, [currentUser?.id]);

  // The header messages shortcut and the member directory open the Messages
  // workspace instead of a second, separate chat dialog.
  useEffect(() => {
    const openMessages = (event: Event) => {
      const detail = (event as CustomEvent<{ peerId?: string; groupId?: string }>).detail;
      setView((current) => {
        if (current !== "messages" && detail && (detail.peerId || detail.groupId)) {
          try {
            sessionStorage.setItem("aoh-messages-target", JSON.stringify(detail));
          } catch {
            /* sessionStorage may be blocked */
          }
        }
        return "messages";
      });
    };
    window.addEventListener("aoh-open-messages", openMessages as EventListener);
    return () => window.removeEventListener("aoh-open-messages", openMessages as EventListener);
  }, []);

  useEffect(() => {
    const resume = () => setView("course-player");
    const pushNav = (e: Event) => {
      try {
        const dest = resolvePushDestination(String((e as CustomEvent<string>).detail ?? "/"));
        if (dest?.site === "portal" && dest.view) setView(dest.view);
      } catch { /* ignore malformed push targets */ }
    };
    const helpdesk = (e: Event) => {
      // Direct "Report / Complain to Admin" link stores the requested category
      // so the helpdesk opens with Report preselected (see HelpdeskWorkspace).
      const detail = (e as CustomEvent<string>).detail;
      try {
        if (typeof detail === "string" && detail) sessionStorage.setItem("aoh-helpdesk-initial-category", detail);
        else sessionStorage.removeItem("aoh-helpdesk-initial-category");
      } catch { /* sessionStorage may be unavailable */ }
      setView("helpdesk");
    };
    const openView = (e: Event) => { const v = (e as CustomEvent<string>).detail; if (typeof v === "string" && v) setView(v); };
    window.addEventListener("aoh-open-view", openView);
    const appeals = () => setView("grade-appeals");
    window.addEventListener("aoh-resume-learning", resume);
    window.addEventListener("aoh-push-navigate", pushNav);
    window.addEventListener("aoh-open-helpdesk", helpdesk);
    window.addEventListener("aoh-open-appeals", appeals);
    return () => {
      window.removeEventListener("aoh-resume-learning", resume);
      window.removeEventListener("aoh-push-navigate", pushNav);
      window.removeEventListener("aoh-open-helpdesk", helpdesk);
      window.removeEventListener("aoh-open-view", openView);
      window.removeEventListener("aoh-open-appeals", appeals);
    };
  }, []);

  if (!currentUser) return <AuthPortal onBackToSite={onExitToPublic} initialTab={initialTab} />;
  if (currentUser.role === "Student" && currentUser.status !== "Active") {
    return <PendingNotice user={currentUser} onSignOut={logout} />;
  }

  // Fall back to "dashboard" once the current view is no longer visible
  // (role switch, a permission revoked under the user, etc.).
  const activeKey = views.some((v) => v.key === view) ? view : "dashboard";
  const activeView = getPortalView(activeKey);
  // Remount the open student view when course or cohort access changes, so a
  // cancelled plan drops its course from every view without a page reload.
  const accessKey = `${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}`;

  return (
    <MfaGate>
    <KnockProviderShell>
    <Navigation
      view={activeKey}
      onNavigate={setView}
      onExitToPublic={onExitToPublic}
      banner={<PortalBulletinBanner onOpen={() => setView("announcements")} />}
    >
      <div key={currentUser.id} className={activeKey === "messages" ? "flex min-h-0 min-w-0 max-w-full flex-1 flex-col" : "min-w-0 max-w-full"}>
        <ErrorBoundary key={`${currentUser.id}:${activeKey}:${accessKey}`} viewKey={activeKey}>
          <Suspense fallback={<div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading"><span className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" /></div>}>
            {activeView?.render(ctx)}
          </Suspense>
        </ErrorBoundary>
      </div>
    </Navigation>
    <FirstLoginLanguageDialog
      userId={currentUser.id}
      open={langPickerOpen}
      onClose={() => setLangPickerOpen(false)}
    />
    <PromotionSpotlight surface="portal" role={currentUser.role} view={activeKey} />
    <PushPermissionPrompt />
    </KnockProviderShell>
    </MfaGate>
  );
}

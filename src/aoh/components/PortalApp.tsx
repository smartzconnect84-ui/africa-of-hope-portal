import { Suspense, useEffect, useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { peekNavSlot, useNavSlot } from "@/aoh/lib/navHistory";
import type { User } from "@/aoh/types";
import Navigation from "./Navigation";
import { useVisiblePortalViews, getPortalView } from "../portalViews";
import AuthPortal, { type AuthTab } from "./AuthPortal";
import PortalBulletinBanner from "./portal/PortalBulletinBanner";
import PromotionSpotlight from "./promotions/PromotionSpotlight";
import KnockProviderShell from "./notifications/KnockProviderShell";
import PushPermissionPrompt from "./pwa/PushPermissionPrompt";
import FirstLoginLanguageDialog, { hasChosenLanguage } from "./FirstLoginLanguageDialog";
import { Button } from "@/aoh/components/ui/button";
import { consumePendingPushView, resolvePushDestination } from "@/aoh/lib/androidPush";

function PendingNotice({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { state } = useApp();
  const auth = state.websiteSettings.auth;
  const declined = user.status === "Suspended";
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-[#f6f8f7] p-6">
      <div className="w-full max-w-md rounded-3xl border border-emerald-900/10 bg-white p-8 text-center shadow-sm">
        <span className={`mx-auto grid h-14 w-14 place-items-center rounded-2xl ${declined ? "bg-rose-100" : "bg-amber-100"}`}>
          {declined
            ? <AlertTriangle className="h-6 w-6 text-rose-600" />
            : <Clock className="h-6 w-6 text-amber-600" />}
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">
          {declined ? "Application not approved" : (auth.pendingTitle || "Application under review")}
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {declined
            ? `Hello ${user.name}, your enrolment request was declined. Please contact the registrar for guidance.`
            : (auth.pendingBody
                ? `Hello ${user.name}. ${auth.pendingBody}`
                : `Hello ${user.name}, your registration sits in the administrator approval queue. Portal access unlocks once the registrar approves your file.`)}
        </p>
        <Button variant="outline" className="mt-5" onClick={onSignOut}>Sign out</Button>
      </div>
    </div>
  );
}

export default function PortalApp({ onExitToPublic, initialTab }: { onExitToPublic: () => void; initialTab: AuthTab }) {
  const { currentUser, logout } = useApp();
  const [view, setView] = useState(() => {
    const remembered = peekNavSlot("portalView");
    if (remembered) return remembered;
    try { return localStorage.getItem("aoh-portal-view") || "dashboard"; }
    catch { return "dashboard"; }
  });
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

  return (
    <KnockProviderShell>
    <Navigation
      view={activeKey}
      onNavigate={setView}
      onExitToPublic={onExitToPublic}
      banner={<PortalBulletinBanner onOpen={() => setView("announcements")} />}
    >
      <div key={currentUser.id} className={activeKey === "messages" ? "flex min-h-0 min-w-0 max-w-full flex-1 flex-col" : "min-w-0 max-w-full"}>
        <Suspense fallback={<div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading"><span className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" /></div>}>
          {activeView?.render(ctx)}
        </Suspense>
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
  );
}

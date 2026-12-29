import { Suspense, lazy, useEffect, useState } from "react";
import { Toaster } from "sonner";
import { AppProvider, useApp } from "@/aoh/context/AppContext";
import { AssistantVisibilityProvider } from "./context/AssistantVisibility";
import { useNavSlot } from "./lib/navHistory";
import { AuthProvider } from "@/aoh/auth/AuthProvider";
import type { AuthTab } from "./components/AuthPortal";
import { LanguageProvider } from "./lib/locale";
import { dismissSplash } from "@/aoh/lib/pwa";
import { applyPublicBranding } from "@/aoh/lib/publicBranding";
// Start the public site bundle at once, in parallel with the rest of the app,
// instead of waiting for the first render to ask for it.
const publicMarketingSite = import("./components/PublicMarketingSite");
const PublicMarketingSite = lazy(() => publicMarketingSite);
// The portal (navigation, sign-in, member screens) is a separate bundle so
// public visitors do not download it on a weak connection.
const PortalApp = lazy(() => import("./components/PortalApp"));
const PasswordRecoveryDialog = lazy(() =>
  import("./components/AuthPortal").then((m) => ({ default: m.PasswordRecoveryDialog })),
);
import UploadProgressPanel from "./components/UploadProgressPanel";
import OfflineBanner from "./components/pwa/OfflineBanner";
import LivePushHost from "./components/LivePushHost";
import BroadcastHost from "./components/BroadcastHost";
import ProfileHost from "./components/ProfileHost";
import PresenceHost from "./components/PresenceHost";
import ImageViewerHost from "./components/ImageViewerHost";
import LongPressDeleteHost from "./components/LongPressDeleteHost";
// Production perf: below-the-fold extras load lazily so first paint on
// low-end Android pays only for the requested site (public or portal).
const HopeAssistant = lazy(() => import("./components/assistant/HopeAssistant"));
const UpdatePrompt = lazy(() => import("./components/pwa/UpdatePrompt"));
// One install card for the whole app: the public site and the signed-in portal.
import InstallPrompt from "./components/pwa/InstallPrompt";
const CurrencyConverter = lazy(() => import("./components/CurrencyConverter"));
import { resolvePushDestination, takeLaunchPushTarget } from "@/aoh/lib/androidPush";
import { initOneSignalClickRouting, oneSignalLogin, oneSignalUserTags } from "@/aoh/lib/onesignal";
import { applySearchConsoleVerification } from "@/aoh/lib/seo";
import { initNativeOneSignal } from "@/aoh/lib/nativeOneSignal";

function isPublicDeepLink(): boolean {
  try {
    const path = window.location.pathname.toLowerCase();
    const search = new URLSearchParams(window.location.search);
    if (search.get("section")) return true;
    return /^\/(donate|blog|programmes|programs|about|about-us|who-we-are|admissions|apply|apply-online|impact|our-impact|verify|policies|team|our-team|campus-life|campus|term-dates|transparency|cookies|newsletter|crash-course-certificate-payment|certificate-payment|certificate-fees|crash-course-payment)(\/|$)/.test(path);
  } catch { return false; }
}

function Shell() {
  const { state, currentUser } = useApp();
  const [site, setSite] = useState<"public" | "portal">(() => {
    try { return localStorage.getItem("aoh-site") === "portal" && !isPublicDeepLink() ? "portal" : "public"; }
    catch { return "public"; }
  });
  const [authTab, setAuthTab] = useState<AuthTab>("signin");
  useNavSlot("site", site, (v) => setSite(v === "portal" ? "portal" : "public"));

  // The server-rendered launch splash hides as soon as the app is on screen.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => dismissSplash());
    return () => window.cancelAnimationFrame(id);
  }, []);

  // Apply the published favicon, install icons, manifest and launch-screen
  // image. This saves the launch image for the next startup on this device.
  useEffect(() => applyPublicBranding(state.websiteSettings), [state.websiteSettings]);

  useEffect(() => {
    try { localStorage.setItem("aoh-site", site); } catch { /* optional preference */ }
  }, [site]);

  // Public links opened in this tab (support, donate, blog, programme) must leave the portal shell.
  useEffect(() => {
    const syncFromUrl = () => { if (isPublicDeepLink()) setSite("public"); };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  // Link this browser/device to the signed-in member immediately. Identity used
  // to be linked only from the profile push card, so anyone who never opened
  // that card was unreachable by targeted push even with a subscription.
  useEffect(() => {
    if (!currentUser?.id) return;
    void oneSignalLogin(currentUser.id, oneSignalUserTags(currentUser.role)).catch(() => undefined);
  }, [currentUser?.id, currentUser?.role]);

  // Apply the CMS-configured academy name / favicon at runtime so a change
  // published from the CMS shows up without a rebuild. Only drives
  // `document.title` while the portal is active — PublicMarketingSite owns
  // the title on every public view (Home/Programmes/Blog/post), and this
  // effect would otherwise race it (both run on mount/update) and clobber
  // the per-view title back to the bare academy name.
  useEffect(() => {
    const w = state.websiteSettings;
    if (site === "portal") {
      const name = w.academyName || state.settings.academyName;
      if (name) document.title = name;
    }
  }, [state.websiteSettings, state.settings.academyName, site]);

  // Launch deep-link (?push_view=) from a lock-screen tap + foreground click
  // routing registration. Shared by installed PWA and APK wrapper (TWA/WebView
  // open the same URL, so both land here identically).
  useEffect(() => {
    // Native APK wrapper (Capacitor/Cordova shell): the Android SDK owns push.
    // Browser PWA: the Web SDK owns push. The two never double-init.
    try { void initNativeOneSignal().catch(() => undefined); } catch { /* best-effort */ }
    initOneSignalClickRouting();
    applySearchConsoleVerification();
    try {
      const target = takeLaunchPushTarget();
      if (!target) return;
      const dest = resolvePushDestination(`/?push_view=${target.view}`);
      if (dest?.site === "portal" && dest.view) {
        try { sessionStorage.setItem("aoh-push-pending", JSON.stringify({ url: target, at: Date.now() })); } catch { /* ignore */ }
        setSite("portal");
      }
    } catch { /* best-effort */ }
  }, []);

  // Applies the Admin > System Settings > Appearance theme as CSS variables
  // and data attributes read by src/index.css, so a saved theme takes effect
  // immediately without a rebuild.
  useEffect(() => {
    const theme = state.themeSettings;
    const root = document.documentElement;
    root.style.setProperty("--portal-primary", theme.primaryColor);
    root.style.setProperty("--portal-accent", theme.accentColor);
    root.style.setProperty(
      "--portal-radius",
      theme.borderRadius === "sharp" ? "0.25rem" : theme.borderRadius === "pill" ? "9999px" : "0.75rem",
    );
    root.dataset.portalFont = theme.fontFamily;
    root.dataset.portalAlign = theme.contentAlignment;
    root.dataset.portalIcons = theme.iconStyle;

    // Day mode only: night mode removed per branding — always render light.
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }, [state.themeSettings]);

  return (
    <>
      {site === "public" ? (
        <Suspense fallback={<div className="min-h-[100dvh] bg-white" />}>
        <PublicMarketingSite
          onEnterPortal={(tab?: AuthTab) => {
            setAuthTab(tab ?? "signin");
            setSite("portal");
          }}
        />
        </Suspense>
      ) : (
        <Suspense
          fallback={
            <div className="grid min-h-[100dvh] place-items-center bg-[#f6f8f7]">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" role="status" aria-label="Loading portal" />
            </div>
          }
        >
          <PortalApp onExitToPublic={() => setSite("public")} initialTab={authTab} />
        </Suspense>
      )}
      <LivePushHost />
      <BroadcastHost />
      <ProfileHost />
      <PresenceHost />
      <ImageViewerHost />
      <LongPressDeleteHost />
      <Suspense fallback={null}>
        <CurrencyConverter />
      </Suspense>
      <Suspense fallback={null}>
        <PasswordRecoveryDialog />
      </Suspense>
      <Suspense fallback={null}>
        <HopeAssistant />
      </Suspense>
      <OfflineBanner />
      <InstallPrompt />
      <Suspense fallback={null}>
        <UpdatePrompt />
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <LanguageProvider>
          <Toaster position="top-right" richColors closeButton />
          <UploadProgressPanel />
          <AssistantVisibilityProvider>
            <Shell />
          </AssistantVisibilityProvider>
        </LanguageProvider>
      </AppProvider>
    </AuthProvider>
  );
}

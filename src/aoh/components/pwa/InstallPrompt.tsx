import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Clipboard, Download, RefreshCw, Share, Smartphone } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { resolvedPwa } from "@/aoh/lib/publicSettingsValidation";
import { DEFAULT_PWA } from "@/aoh/data/publicPresentation";
import { bypassInstallGate, installGateApplies, installGateBypassed, usePwaInstall } from "@/aoh/lib/pwa";

const FALLBACK_ICON = "/icons/icon-192.png";

function Step({ children }: { children: ReactNode }) {
  return <li className="flex gap-2.5 text-sm leading-6 text-white/85">{children}</li>;
}

function customInstructionList(text: string): ReactNode {
  const lines = text.split(/\r?\n/).map((line) => line.trim().replace(/^\d+[.)]\s*/, "")).filter(Boolean).slice(0, 12);
  return (
    <ol className="space-y-2">
      {lines.map((line, index) => (
        <Step key={`${index}-${line}`}>
          <span className="font-semibold text-[#D4AF37]">{index + 1}.</span>
          <span>{line}</span>
        </Step>
      ))}
    </ol>
  );
}

function instructionList(
  platform: "ios" | "android" | "desktop",
  inAppBrowser: boolean,
  desktopFirefox: boolean,
  desktopSafari: boolean,
  appName: string,
): ReactNode {
  if (inAppBrowser) {
    return (
      <ol className="space-y-2">
        <Step><span className="font-semibold text-[#D4AF37]">1.</span>Open the browser menu (⋮ or •••).</Step>
        <Step><span className="font-semibold text-[#D4AF37]">2.</span>Choose “Open in browser” or “Open in Chrome/Safari”.</Step>
        <Step><span className="font-semibold text-[#D4AF37]">3.</span>Install the app from the browser. This window cannot install it.</Step>
      </ol>
    );
  }
  if (platform === "ios") {
    return (
      <ol className="space-y-2">
        <Step><Share className="mt-1 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" /><span><span className="font-semibold text-[#D4AF37]">1.</span> Tap the Share button in Safari.</span></Step>
        <Step><span className="font-semibold text-[#D4AF37]">2.</span>Choose “Add to Home Screen”.</Step>
        <Step><span className="font-semibold text-[#D4AF37]">3.</span>Tap “Add”, then open the {appName} app from your Home Screen.</Step>
      </ol>
    );
  }
  if (platform === "android") {
    return (
      <ol className="space-y-2">
        <Step><span className="font-semibold text-[#D4AF37]">1.</span>Open the browser menu (⋮).</Step>
        <Step><span className="font-semibold text-[#D4AF37]">2.</span>Choose “Install app” or “Add to Home screen”.</Step>
        <Step><span className="font-semibold text-[#D4AF37]">3.</span>Tap “Install”, then open the {appName} app from your Home Screen.</Step>
      </ol>
    );
  }
  if (desktopFirefox) {
    return (
      <ol className="space-y-2">
        <Step><AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" /><span>This browser cannot install the app. Open {location.host} in Chrome, Edge or Safari to install it.</span></Step>
        <Step><span className="font-semibold text-[#D4AF37]">1.</span>Copy this page link and paste it in Chrome, Edge or Safari.</Step>
        <Step><span className="font-semibold text-[#D4AF37]">2.</span>Install the app from that browser.</Step>
      </ol>
    );
  }
  if (desktopSafari) {
    return (
      <ol className="space-y-2">
        <Step><span className="font-semibold text-[#D4AF37]">1.</span>Open the File menu in Safari.</Step>
        <Step><span className="font-semibold text-[#D4AF37]">2.</span>Choose “Add to Dock”.</Step>
        <Step><span className="font-semibold text-[#D4AF37]">3.</span>Click “Add”, then open the {appName} app from the Dock.</Step>
      </ol>
    );
  }
  return (
    <ol className="space-y-2">
      <Step><Download className="mt-1 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" /><span><span className="font-semibold text-[#D4AF37]">1.</span> Click the install icon in the address bar.</span></Step>
      <Step><span className="font-semibold text-[#D4AF37]">2.</span>If the icon is not there, open the browser menu and choose “Install {appName}” or “Install app”.</Step>
      <Step><span className="font-semibold text-[#D4AF37]">3.</span>Click “Install”, then open the app from your desktop or Start menu.</Step>
    </ol>
  );
}

/**
 * Install gate for the published site.
 *
 * Every visitor on a phone, tablet or computer must install the app before
 * using the site. The gate closes only when the app is detected as installed:
 * standalone display mode, a native/WebView launch, an `appinstalled` event,
 * or `getInstalledRelatedApps()`.
 *
 * Browsers without a one-tap install window (iOS Safari, desktop Safari,
 * Firefox and in-app browsers) get step-by-step instructions instead.
 */
export default function InstallPrompt() {
  const { canInstall, installed, checking, platform, inAppBrowser, desktopFirefox, desktopSafari, install, refresh } = usePwaInstall();
  const { state } = useApp();
  const pwa = state?.websiteSettings ? resolvedPwa(state.websiteSettings) : DEFAULT_PWA;
  const icon = pwa.icon192 || FALLBACK_ICON;
  const appName = pwa.shortName || pwa.name || DEFAULT_PWA.shortName;
  const heading = pwa.installTitle.replace(/\{app\}/gi, appName);
  const customSteps = pwa.installSteps.trim();
  const [gateActive, setGateActive] = useState(false);
  const [bypassed, setBypassed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkingAgain, setCheckingAgain] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    setGateActive(installGateApplies());
    setBypassed(installGateBypassed());
  }, []);

  if (!gateActive || bypassed || pwa.requireInstall === false || installed || checking) return null;

  const onContinueInBrowser = () => {
    bypassInstallGate();
    setBypassed(true);
  };

  const onInstall = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const outcome = await install();
      if (outcome === "dismissed") {
        setError("Installation was cancelled. Tap “Install app” again to continue.");
      } else if (outcome === "unavailable") {
        setError("Your browser did not open the install window. Use the steps below to install the app.");
      }
    } catch {
      setError("Install did not start. Use the steps below to install the app.");
    } finally {
      setBusy(false);
    }
  };

  const onCheckAgain = async () => {
    setCheckingAgain(true);
    setError("");
    setNote("");
    try {
      const found = await refresh();
      if (!found) {
        setNote(platform === "ios"
          ? "The app is not detected yet. Follow the steps above, then open the app from your Home Screen."
          : "The app is not detected yet. Follow the steps above, install the app, then check again.");
      }
    } finally {
      setCheckingAgain(false);
    }
  };

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setNote("Page link copied. Paste it in Chrome, Edge or Safari.");
    } catch {
      setNote("Copy the link from the address bar and paste it in Chrome, Edge or Safari.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Install the ${appName} app to continue`}
      data-install-gate="true"
      className="fixed inset-0 z-[100] overflow-y-auto bg-black/90 p-4 text-white backdrop-blur-sm"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))", paddingTop: "max(1rem, env(safe-area-inset-top))" }}
    >
      <div className="mx-auto my-auto flex min-h-full max-w-md items-center">
        <div className="w-full rounded-3xl border-4 border-[#D4AF37] bg-[#071a12] p-5 shadow-2xl sm:p-7">
          <div className="flex items-center gap-3">
            <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#D4AF37]/50 bg-white">
              <img src={icon} alt="" className="h-12 w-12 object-contain" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">Africa of Hope</p>
              <h1 className="mt-1 text-xl font-bold leading-tight" style={{ color: "#ffffff" }}>{heading}</h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-6 text-white/80">{pwa.installIntro}</p>

          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm leading-5 text-amber-100">{error}</p>
          )}

          {canInstall ? (
            <button
              type="button"
              onClick={() => void onInstall()}
              disabled={busy}
              className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16803C] px-4 text-base font-semibold text-white transition hover:bg-[#12692f] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              {busy ? <Smartphone className="h-5 w-5 animate-pulse" aria-hidden="true" /> : <Download className="h-5 w-5" aria-hidden="true" />}
              {busy ? "Opening install window…" : "Install app"}
            </button>
          ) : (
            <>
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <Smartphone className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" /> How to install
                </p>
                {customSteps ? customInstructionList(customSteps) : instructionList(platform, inAppBrowser, desktopFirefox, desktopSafari, appName)}
              </div>
              <button
                type="button"
                onClick={() => void onCheckAgain()}
                disabled={checkingAgain}
                className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16803C] px-4 text-base font-semibold text-white transition hover:bg-[#12692f] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                {checkingAgain ? <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-5 w-5" aria-hidden="true" />}
                {checkingAgain ? "Checking…" : "I installed it — check again"}
              </button>
              {(inAppBrowser || desktopFirefox) && (
                <button
                  type="button"
                  onClick={() => void onCopy()}
                  className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-medium text-white/85 transition hover:bg-white/10"
                >
                  <Clipboard className="h-4 w-4" aria-hidden="true" /> Copy page link
                </button>
              )}
            </>
          )}

          {note && (
            <p role="status" className="mt-3 flex items-start gap-2 text-sm leading-5 text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {note}
            </p>
          )}

          <button
            type="button"
            onClick={onContinueInBrowser}
            data-install-continue="true"
            className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl border border-white/25 px-4 text-sm font-medium text-white/90 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
          >
            Continue in browser
          </button>
          <p className="mt-2 text-center text-xs leading-5 text-white/55">
            You can install the app later from your browser menu.
          </p>

          <p className="mt-5 flex items-center gap-1.5 text-xs leading-5 text-white/55">
            <Check className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
            Already installed? Open the app from your Home Screen, desktop or app list.
          </p>
        </div>
      </div>
    </div>
  );
}

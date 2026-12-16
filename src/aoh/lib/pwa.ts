import { useCallback, useEffect, useState } from "react";

type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const INSTALLED_KEY = "aoh-pwa-installed";
const DISMISSED_KEY = "aoh-pwa-dismissed-at";

/* ------------------------------------------------- install event capture
 *
 * `beforeinstallprompt` fires ONCE, often before React has mounted the install
 * card, and an event that nobody calls preventDefault() on is lost for the rest
 * of the visit. So the listener is attached here, when this module first loads
 * (entry.tsx imports it before render), and the card reads the saved event.
 */
const bip = { event: null as BIPEvent | null };
const bipListeners = new Set<(event: BIPEvent | null) => void>();

function publishBip(event: BIPEvent | null) {
  bip.event = event;
  bipListeners.forEach((listener) => listener(event));
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    publishBip(e as BIPEvent);
  });
  window.addEventListener("appinstalled", () => {
    try {
      localStorage.setItem(INSTALLED_KEY, "1");
    } catch {
      /* private mode */
    }
    publishBip(null);
  });
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/* ------------------------------------------------------------------ install */

export function usePwaInstall() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(() => bip.event);
  const [installed, setInstalled] = useState(() => {
    try {
      return localStorage.getItem(INSTALLED_KEY) === "1" || isStandalone();
    } catch {
      return isStandalone();
    }
  });
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onBip = (event: BIPEvent | null) => setDeferred(event);
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
      try {
        localStorage.setItem(INSTALLED_KEY, "1");
      } catch {
        /* private mode */
      }
    };
    bipListeners.add(onBip);
    setDeferred(bip.event);
    window.addEventListener("appinstalled", onInstalled);
    if (isStandalone()) onInstalled();
    return () => {
      bipListeners.delete(onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const event = deferred ?? bip.event;
    if (!event) return "unavailable";
    try {
      // Chrome rejects prompt() when the saved event is stale (already used or
      // already answered). That used to leave the button on "Installing…"
      // forever, because the caller never got an answer back.
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
        try {
          localStorage.setItem(INSTALLED_KEY, "1");
        } catch {
          /* ignore */
        }
      }
      return choice.outcome;
    } catch {
      return "unavailable";
    } finally {
      publishBip(null);
      setDeferred(null);
    }
  }, [deferred]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  const resetDismiss = useCallback(() => {
    setDismissed(false);
    try {
      localStorage.removeItem(DISMISSED_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  return {
    canInstall: !!deferred && !installed,
    isIos: isIos(),
    installed,
    dismissed,
    install,
    dismiss,
    resetDismiss,
  };
}

/* ------------------------------------------------------- service worker core */

type UpdateState = { hasUpdate: boolean; busy: boolean; error: string; notice: string };
let waitingWorker: ServiceWorker | null = null;
let registrationStarted = false;
let reloadRequested = false;
let reloaded = false;
let activationTimer: number | undefined;
let updateState: UpdateState = { hasUpdate: false, busy: false, error: "", notice: "" };
const updateListeners = new Set<(state: UpdateState) => void>();

const UPDATE_QUIET_KEY = "aoh-update-quiet-until";
function updateQuiet(): boolean {
  try { return Number(localStorage.getItem(UPDATE_QUIET_KEY) || 0) > Date.now(); } catch { return false; }
}
/** Stay silent for a while after an update was applied or dismissed, so it cannot nag in a loop. */
function quietUpdates(ms: number) {
  try { localStorage.setItem(UPDATE_QUIET_KEY, String(Date.now() + ms)); } catch { /* private mode */ }
}

function publishUpdate(patch: Partial<UpdateState>) {
  if (patch.hasUpdate && updateQuiet() && !updateState.busy) patch = { ...patch, hasUpdate: false };
  updateState = { ...updateState, ...patch };
  updateListeners.forEach(listener => listener(updateState));
}
function requestReloadOnce() {
  if (reloaded) return;
  reloaded = true;
  quietUpdates(30 * 60 * 1000);
  window.clearTimeout(activationTimer);
  // The new worker already controls this page, so stop advertising an update
  // before navigating. If the browser refuses to reload (in-app browser, open
  // dialog, bfcache restore) the banner must not come back or spin forever.
  publishUpdate({
    hasUpdate: false,
    busy: false,
    error: "",
    notice: "Update installed. Reopen the app if it does not refresh itself.",
  });
  window.location.reload();
}

export async function checkForAppUpdate() {
  publishUpdate({ error: "", notice: "Checking for updates…" });
  try {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) throw new Error("App updates require HTTPS and a browser with service worker support.");
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) throw new Error("The app worker is not ready. Reload this page online and try again.");
    await registration.update();
    if (registration.waiting) {
      waitingWorker = registration.waiting;
      publishUpdate({ hasUpdate: true, notice: "An update is ready to install." });
    } else {
      // A previously flagged update can vanish (another tab activated it), so
      // clear the banner rather than leaving a prompt for nothing.
      publishUpdate({
        hasUpdate: false,
        notice: registration.installing ? "An update is downloading. You will be notified when it is ready." : "No waiting update found.",
      });
    }
  } catch (error) {
    publishUpdate({ error: error instanceof Error ? error.message : "Could not check for updates. Try again online.", notice: "" });
  }
}

const ACTIVATION_TIMEOUT_MS = 8000;
/** A click must never leave the button on "Updating…" with no way out. */
const BUSY_STALE_MS = 20000;
let busySince = 0;

/** Only reload after activation and only following an explicit click in this tab. */
export async function applyServiceWorkerUpdate() {
  // Ignore a double click, but never a stuck flag from an earlier attempt.
  if (updateState.busy && Date.now() - busySince < BUSY_STALE_MS) return;
  busySince = Date.now();
  publishUpdate({ busy: true, error: "", notice: "Installing the update…" });
  // Last-resort release in case the browser silently drops the message.
  window.setTimeout(() => {
    if (!reloaded && updateState.busy && Date.now() - busySince >= BUSY_STALE_MS) {
      publishUpdate({
        busy: false,
        error: "The update did not finish. Close every tab of this app, open it again, then check for updates.",
      });
    }
  }, BUSY_STALE_MS + 500);
  try {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) {
      throw new Error("App updates require HTTPS and a browser with service worker support.");
    }
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) throw new Error("The app worker is not ready. Reload this page online and try again.");

    // The waiting worker can disappear between the banner appearing and the
    // click (another tab installed it, or an earlier attempt already activated
    // it). Report the truth instead of spinning on an update that is gone.
    const worker = registration.waiting ?? (waitingWorker?.state === "installed" ? waitingWorker : null);
    waitingWorker = worker;
    if (!worker) {
      publishUpdate({
        hasUpdate: false,
        busy: false,
        error: "",
        notice: navigator.serviceWorker.controller
          ? "This app is already up to date."
          : "The app worker is still installing. Check for updates again in a moment.",
      });
      return;
    }

    reloadRequested = true;
    worker.addEventListener("statechange", () => {
      if (reloadRequested && worker.state === "activated") requestReloadOnce();
    });
    // This timer deliberately survives the reload attempt: a browser that says
    // the worker activated but never navigates used to leave the button on
    // "Updating…" with no timeout left to clear it.
    activationTimer = window.setTimeout(() => {
      if (reloaded) return;
      if (worker.state === "activated" || registration.active === worker) {
        requestReloadOnce();
        return;
      }
      reloadRequested = false;
      waitingWorker = null;
      publishUpdate({
        busy: false,
        error: "The update downloaded but did not activate. Close every tab of this app, open it again, then check for updates.",
      });
    }, ACTIVATION_TIMEOUT_MS);
    worker.postMessage({ type: "SKIP_WAITING" });
  } catch (error) {
    reloadRequested = false;
    publishUpdate({ busy: false, error: error instanceof Error ? error.message : "Update failed. Try again." });
  }
}

export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !window.isSecureContext || registrationStarted) return;
  registrationStarted = true;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloadRequested) requestReloadOnce();
  });
  const start = async () => {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      const flag = (worker: ServiceWorker | null) => {
        if (!worker) return;
        waitingWorker = worker;
        publishUpdate({ hasUpdate: true, error: "", notice: "An update is ready to install." });
      };
      if (registration.waiting) flag(registration.waiting);
      const watch = () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) flag(registration.waiting ?? worker);
        });
      };
      watch();
      registration.addEventListener("updatefound", watch);
      const check = () => { if (navigator.onLine) void registration.update().catch(() => undefined); };
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
      window.addEventListener("online", check);
      window.addEventListener("focus", check);
      // An hour was too slow to notice a new build on a phone that is left open.
      window.setInterval(() => { if (document.visibilityState === "visible") check(); }, 10 * 60 * 1000);
      check();
    } catch (error) {
      publishUpdate({ error: error instanceof Error ? error.message : "App worker registration failed." });
    }
  };
  if (document.readyState === "complete") void start();
  else window.addEventListener("load", () => void start(), { once: true });
}

export function useServiceWorkerUpdate() {
  const [state, setState] = useState(updateState);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    updateListeners.add(setState);
    setState(updateState);
    return () => { updateListeners.delete(setState); };
  }, []);
  return {
    ...state,
    hasUpdate: state.hasUpdate && !dismissed,
    updateReady: state.hasUpdate,
    applyUpdate: applyServiceWorkerUpdate,
    checkUpdate: () => { try { localStorage.removeItem(UPDATE_QUIET_KEY); } catch { /* ignore */ } setDismissed(false); void checkForAppUpdate(); },
    dismissUpdate: () => { quietUpdates(6 * 60 * 60 * 1000); setDismissed(true); },
  };
}

/* ------------------------------------------------------------ connectivity */

export function useOnlineStatus() {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const goOnline = () => {
      setOnline(true);
      setRestored(true);
      timer = window.setTimeout(() => setRestored(false), 4500);
    };
    const goOffline = () => {
      setRestored(false);
      setOnline(false);
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return { online, restored };
}

/* ---------------------------------------------------------------- splash */

/** Fades out the branded launch splash once React has mounted. */
export function dismissSplash() {
  if (typeof document === "undefined") return;
  const splash = document.getElementById("aoh-splash");
  if (!splash) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const hide = () => { splash.style.display = "none"; };
  if (reduce) {
    hide();
    return;
  }
  // Hide in place: the splash is part of the React tree, so removing the node
  // would break later reconciliation. display:none keeps it out of the layout.
  splash.setAttribute("data-hidden", "true");
  window.setTimeout(hide, 420);
}
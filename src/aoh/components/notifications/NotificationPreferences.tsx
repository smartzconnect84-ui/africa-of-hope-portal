import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, CircleAlert, Loader2, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { supabase } from "@/aoh/integrations/supabase/client";
import { isKnockConfigured } from "@/aoh/lib/knock";
import { NOTIFICATION_CATEGORIES } from "@/aoh/lib/notifications";
import { disableWebPush, enableWebPush, webPushState, type WebPushState } from "@/aoh/lib/webPush";
import { useKnock } from "./KnockProviderShell";
import { Switch } from "@/aoh/components/ui/switch";
import { panelClass, SectionHeader } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

const CHANNELS = [
  { key: "in_app_feed", label: "In-app notifications", hint: "The bell in the portal header." },
  { key: "email", label: "Email", hint: "Messages to your registered email address." },
  { key: "push", label: "Push notifications", hint: "Alerts on this phone or browser when the app is closed." },
  { key: "sms", label: "SMS", hint: "Text messages, where the school has switched them on." },
] as const;

const PREFS_KEY = "aoh-notification-categories";

function loadCategoryPrefs(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "boolean")) as Record<string, boolean>;
  } catch { return {}; }
}

interface Device { endpoint: string; user_agent: string | null; created_at: string }

export default function NotificationPreferences() {
  const { currentUser } = useApp();
  const ctx = useKnock();
  const knock = ctx?.knock ?? null;

  const [push, setPush] = useState<WebPushState | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [categories, setCategories] = useState<Record<string, boolean>>(loadCategoryPrefs);
  const [channels, setChannels] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const state = await webPushState(currentUser?.id);
    setPush(state);
    if (currentUser?.id) {
      const { data } = await supabase
        .from("push_subscriptions")
        .select("endpoint, user_agent, created_at")
        .eq("user_id", currentUser.id)
        .eq("enabled", true)
        .order("created_at", { ascending: false });
      setDevices((data ?? []) as Device[]);
    }
    if (knock) {
      try {
        const prefs = (await knock.user.getPreferences()) as unknown as {
          channel_types?: Record<string, boolean>;
          categories?: Record<string, boolean | { channel_types?: Record<string, boolean> }>;
        };
        setChannels(prefs?.channel_types ?? {});
        if (prefs?.categories) {
          setCategories((prev) => {
            const next = { ...prev };
            for (const [key, value] of Object.entries(prefs.categories ?? {})) {
              if (typeof value === "boolean") next[key] = value;
            }
            return next;
          });
        }
      } catch { /* preferences are best-effort until Knock auth completes */ }
    }
    setLoading(false);
  }, [currentUser?.id, knock]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function togglePush(on: boolean) {
    if (!currentUser?.id) { toast.error("Sign in first, then enable notifications."); return; }
    setBusy(true);
    try {
      if (on) {
        const result = await enableWebPush(currentUser.id);
        if (result.subscribed) toast.success(result.message);
        else toast.error(result.message, { duration: 9000 });
      } else {
        await disableWebPush(currentUser.id);
        toast.success("Push notifications are off for this device.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update this device.");
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  async function removeDevice(endpoint: string) {
    if (!currentUser?.id) return;
    const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", currentUser.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Device removed.");
    await refresh();
  }

  async function saveCategory(key: string, on: boolean) {
    const next = { ...categories, [key]: on };
    setCategories(next);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* storage may be blocked */ }
    if (knock) {
      try { await knock.user.setPreferences({ categories: next } as never); }
      catch { toast.error("Saved on this device; the server will sync when Knock is reachable."); }
    }
  }

  async function saveChannel(key: string, on: boolean) {
    const next = { ...channels, [key]: on };
    setChannels(next);
    if (!knock) return;
    try { await knock.user.setPreferences({ channel_types: next } as never); }
    catch { toast.error("Could not save the channel preference. Please try again."); }
  }

  const channelOn = (key: string) => channels[key] !== false;
  const categoryOn = (key: string) => categories[key] !== false;

  return (
    <div className="space-y-5">
      <SectionHeader title="Notification settings" subtitle="Choose how and when the school contacts you." />

      {/* Device push */}
      <div className={cn(panelClass, "p-5")}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">Push notifications on this device</h3>
            <p className="mt-1 text-xs text-slate-500">
              {push?.supported === false
                ? "This browser cannot receive push notifications. Use Chrome, Edge, Firefox or an installed Safari app."
                : push?.permission === "denied"
                  ? "Notifications are blocked for this site. Allow them in your browser's Site settings → Notifications, then reload."
                  : push?.subscribed
                    ? "On. You will see alerts on this device even when the portal is closed."
                    : "Off. Enable to receive alerts on this device."}
            </p>
          </div>
          <Switch
            aria-label="Push notifications on this device"
            disabled={loading || busy || push?.supported === false}
            checked={Boolean(push?.subscribed)}
            onCheckedChange={(on) => void togglePush(on)}
          />
        </div>
        {push && push.supported && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
            {push.subscribed ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <CircleAlert className="h-3.5 w-3.5 text-amber-600" />}
            Browser permission: {push.permissionLabel}
          </p>
        )}
      </div>

      {/* Registered devices */}
      <div className={cn(panelClass, "p-5")}>
        <h3 className="text-sm font-semibold text-slate-800">Registered devices</h3>
        {devices.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No device is registered for push yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {devices.map((d) => (
              <li key={d.endpoint} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-start gap-2">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-700">{d.user_agent || "Unknown device"}</p>
                    <p className="text-[11px] text-slate-400">Added {new Date(d.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
                <button type="button" onClick={() => void removeDevice(d.endpoint)} aria-label="Remove device" className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Channels */}
      <div className={cn(panelClass, "p-5")}>
        <h3 className="text-sm font-semibold text-slate-800">Where to reach you</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {CHANNELS.map((c) => (
            <li key={c.key} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium text-slate-800">{c.label}</p>
                <p className="text-xs text-slate-500">{c.hint}</p>
              </div>
              <Switch
                aria-label={c.label}
                disabled={loading || (!knock && c.key !== "push")}
                checked={c.key === "push" ? Boolean(push?.subscribed) : channelOn(c.key)}
                onCheckedChange={(on) => (c.key === "push" ? void togglePush(on) : void saveChannel(c.key, on))}
              />
            </li>
          ))}
        </ul>
        {!knock && (
          <p className="mt-2 text-[11px] text-amber-700">
            In-app, email and SMS preferences sync once Knock is connected; device push works today.
          </p>
        )}
      </div>

      {/* Categories */}
      <div className={cn(panelClass, "p-5")}>
        <h3 className="text-sm font-semibold text-slate-800">What to send</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {NOTIFICATION_CATEGORIES.map((c) => {
            const mandatory = "mandatory" in c && c.mandatory;
            return (
              <li key={c.key} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">{c.label}</p>
                  <p className="text-xs text-slate-500">{c.hint}</p>
                </div>
                <Switch
                  aria-label={c.label}
                  disabled={loading || Boolean(mandatory)}
                  checked={Boolean(mandatory) || categoryOn(c.key)}
                  onCheckedChange={(on) => void saveCategory(c.key, on)}
                />
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Account and security notices and essential maintenance alerts are always delivered.
        </p>
      </div>

      {loading && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading your settings…</p>}
      {isKnockConfigured() && !knock && (
        <p className="flex items-start gap-2 text-xs text-slate-500"><BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" /> Knock is reconnecting; settings sync automatically.</p>
      )}
    </div>
  );
}

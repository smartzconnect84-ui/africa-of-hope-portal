import { useState } from "react";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/aoh/lib/pwa";
import { useOfflineQueue } from "@/aoh/lib/offlineQueue";

/**
 * Honest connectivity notice: what still works offline and what genuinely
 * needs the network. It never claims a submission or payment went through.
 * Saved items waiting to send are listed with a retry action.
 */
export default function OfflineBanner() {
  const { online, restored } = useOnlineStatus();
  const { items, pending, flush } = useOfflineQueue();
  const [sending, setSending] = useState(false);
  if (online && !restored && pending === 0) return null;

  const lastLabel = items[items.length - 1]?.label;
  const onRetry = async () => {
    setSending(true);
    try {
      await flush();
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[80] px-3 pt-[env(safe-area-inset-top)]"
    >
      <div
        className={`mx-auto mt-2 flex max-w-2xl items-start gap-2.5 rounded-2xl border-4 px-3.5 py-2.5 shadow-lg ${
          online
            ? "border-[#D4AF37] bg-[#16803C] text-white"
            : "border-[#D4AF37] bg-black text-white"
        }`}
      >
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#D4AF37]">
          {online ? (
            <Wifi className="h-4 w-4 text-black" aria-hidden="true" />
          ) : (
            <WifiOff className="h-4 w-4 text-black" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em]">
            {online ? (pending > 0 ? "Sending saved items" : "Back online") : "You are offline"}
          </p>
          <p className="mt-0.5 text-xs leading-5 text-white/85">
            {online
              ? pending > 0
                ? `${pending} item${pending === 1 ? "" : "s"} saved on this device ${pending === 1 ? "is" : "are"} waiting to send${lastLabel ? ` (latest: ${lastLabel})` : ""}. Retrying automatically.`
                : "Everything is connected again. All saved items were sent."
              : pending > 0
                ? `${pending} item${pending === 1 ? "" : "s"} saved on this device ${pending === 1 ? "is" : "are"} waiting to send. They will be sent when you reconnect.`
                : "Cached pages still open. Sign-in, applications, payments and portal data need internet — nothing is saved to the server until you reconnect."}
          </p>
          {online && pending > 0 && (
            <button
              type="button"
              onClick={() => void onRetry()}
              disabled={sending}
              className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25 disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${sending ? "animate-spin" : ""}`} aria-hidden="true" />
              {sending ? "Sending…" : "Send now"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

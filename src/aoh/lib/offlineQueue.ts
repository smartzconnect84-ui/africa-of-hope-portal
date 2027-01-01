import { useSyncExternalStore } from "react";

/**
 * One offline save queue for the portal.
 *
 * Features put a small job in the queue when a server write fails (or while
 * offline). The job is stored in localStorage with a label the person can
 * recognise. The queue retries automatically when the connection returns,
 * with a short back-off between attempts, and shows a visible waiting count.
 */

export type OfflineQueueItem = {
  id: string;
  kind: string;
  label: string;
  payload: unknown;
  dedupeKey?: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
  nextAttemptAt?: number;
};

export type OfflineQueueHandler = (payload: unknown) => Promise<void>;

export type FlushResult = { sent: number; failed: number; pending: number };

const STORAGE_KEY = "aoh-offline-queue-v1";
const MAX_ATTEMPTS_BACKOFF_MS = 5 * 60 * 1000;
const BASE_BACKOFF_MS = 15 * 1000;

const handlers = new Map<string, OfflineQueueHandler>();
const listeners = new Set<() => void>();

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

function readQueue(): OfflineQueueItem[] {
  if (!canUseStorage()) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueueItem =>
        !!item && typeof item === "object" && typeof item.id === "string" && typeof item.kind === "string",
    );
  } catch {
    return [];
  }
}

let items: OfflineQueueItem[] = readQueue();
let flushing = false;
let flushPromise: Promise<FlushResult> | null = null;

function persist() {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(-200)));
  } catch {
    /* private mode / quota — keep the in-memory queue for this visit */
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

function newQueueId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function registerQueueHandler(kind: string, handler: OfflineQueueHandler) {
  handlers.set(kind, handler);
}

export function enqueueOffline(
  kind: string,
  label: string,
  payload: unknown,
  options: { dedupeKey?: string } = {},
): OfflineQueueItem {
  const dedupeKey = options.dedupeKey;
  const existing = dedupeKey ? items.find((item) => item.dedupeKey === dedupeKey && item.kind === kind) : undefined;
  if (existing) {
    existing.label = label;
    existing.payload = payload;
    existing.nextAttemptAt = 0;
    persist();
    emit();
    scheduleFlush();
    return existing;
  }
  const item: OfflineQueueItem = {
    id: newQueueId(),
    kind,
    label,
    payload,
    dedupeKey,
    createdAt: new Date().toISOString(),
    attempts: 0,
    nextAttemptAt: 0,
  };
  items = [...items, item];
  persist();
  emit();
  scheduleFlush();
  return item;
}

export function removeQueueItem(id: string) {
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  persist();
  emit();
}

export function clearOfflineQueue() {
  if (!items.length) return;
  items = [];
  persist();
  emit();
}

export function offlineQueueCount(): number {
  return items.length;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): OfflineQueueItem[] {
  return items;
}

/** Reactive view of the queue for banners and settings. */
export function useOfflineQueue() {
  const queue = useSyncExternalStore(subscribe, getSnapshot, () => []);
  return {
    items: queue,
    pending: queue.length,
    flush: () => flushOfflineQueue(),
  };
}

function scheduleFlush() {
  if (!canUseStorage() || flushing) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  window.setTimeout(() => {
    void flushOfflineQueue();
  }, 60);
}

function isNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch|networkerror|load failed|fetch|offline|timeout|timed out/i.test(message);
}

/**
 * Try every queued job that is due. Jobs that fail stay in the queue with a
 * longer delay. Jobs whose handler is missing are left untouched.
 */
export function flushOfflineQueue(options: { force?: boolean } = {}): Promise<FlushResult> {
  if (flushPromise) return flushPromise;
  if (!canUseStorage() || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    return Promise.resolve({ sent: 0, failed: 0, pending: items.length });
  }
  const snapshot = [...items];
  if (!snapshot.length) return Promise.resolve({ sent: 0, failed: 0, pending: 0 });

  flushPromise = (async () => {
    flushing = true;
    let sent = 0;
    let failed = 0;
    try {
      for (const item of snapshot) {
        const current = items.find((entry) => entry.id === item.id);
        if (!current) continue;
        if (!options.force && current.nextAttemptAt && current.nextAttemptAt > Date.now()) continue;
        const handler = handlers.get(current.kind);
        if (!handler) continue;
        try {
          await handler(current.payload);
          items = items.filter((entry) => entry.id !== current.id);
          sent += 1;
          persist();
          emit();
        } catch (error) {
          failed += 1;
          const attempts = current.attempts + 1;
          const delay = Math.min(BASE_BACKOFF_MS * 2 ** Math.min(attempts - 1, 5), MAX_ATTEMPTS_BACKOFF_MS);
          items = items.map((entry) =>
            entry.id === current.id
              ? {
                  ...entry,
                  attempts,
                  lastError: error instanceof Error ? error.message : String(error ?? "Could not send"),
                  nextAttemptAt: Date.now() + delay,
                }
              : entry,
          );
          persist();
          emit();
          if (isNetworkError(error)) break;
        }
      }
    } finally {
      flushing = false;
      flushPromise = null;
    }
    return { sent, failed, pending: items.length };
  })();

  return flushPromise;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    items = items.map((item) => ({ ...item, nextAttemptAt: 0 }));
    persist();
    emit();
    void flushOfflineQueue({ force: true });
  });
  window.setInterval(() => {
    if (items.some((item) => !item.nextAttemptAt || item.nextAttemptAt <= Date.now())) {
      void flushOfflineQueue();
    }
  }, 25_000);
}

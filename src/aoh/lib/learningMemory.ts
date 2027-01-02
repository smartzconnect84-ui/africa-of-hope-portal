import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/aoh/integrations/supabase/client";
import { enqueueOffline, registerQueueHandler } from "@/aoh/lib/offlineQueue";

export interface LearningMemory {
  user_id: string; unit_id: string; program_id: string; lesson_title: string;
  bookmarked: boolean; last_opened_at: string | null; resource_id: string | null;
  position_seconds: number; scroll_top: number; updated_at: string; dirty?: boolean;
  viewer_state?: Record<string, unknown> | null;
  /** Local-only sync metadata: the remote row version this browser last saw. */
  base_updated_at?: string;
  base_snapshot?: LearningMemory;
}
const key = (id: string) => `aoh-learning-memory:${id}`;
const changed = "aoh-learning-memory-changed";
const flushing = new Set<string>();
const MIRRORED_FIELDS = ["bookmarked", "last_opened_at", "resource_id", "position_seconds", "scroll_top"] as const;
type MirroredField = (typeof MIRRORED_FIELDS)[number];
type Dict = Record<string, unknown>;

function cached(id: string): LearningMemory[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key(id)) || "[]");
    return Array.isArray(rows) ? rows.filter((r) => r.user_id === id) : [];
  } catch { return []; }
}
function store(id: string, rows: LearningMemory[]) {
  try {
    localStorage.setItem(key(id), JSON.stringify(rows));
  } catch {
    /* private mode / quota — keep in-memory rows; cloud sync retries later */
  }
  window.dispatchEvent(new CustomEvent(changed, { detail: id }));
}
function asDict(value: unknown): Dict {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Dict) : {};
}
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}
function cleanRecord(row: LearningMemory): LearningMemory {
  const { dirty: _dirty, base_updated_at: _baseUpdated, base_snapshot: _baseSnapshot, ...record } = row;
  return record;
}
function mergeById(base: Dict, remote: Dict, local: Dict): Dict {
  const result: Dict = { ...remote };
  for (const [id, localValue] of Object.entries(local)) {
    const baseValue = base[id];
    const remoteValue = remote[id];
    if (same(baseValue, remoteValue)) { result[id] = localValue; continue; }
    if (same(localValue, baseValue)) continue;
    // Both sides changed the same resource: merge fields, keeping remote on conflicts.
    if (asDict(localValue) && Object.keys(asDict(localValue)).length && asDict(baseValue) && Object.keys(asDict(baseValue)).length && asDict(remoteValue) && Object.keys(asDict(remoteValue)).length) {
      const baseEntry = asDict(baseValue);
      const localEntry = asDict(localValue);
      const next: Dict = { ...asDict(remoteValue) };
      for (const [field, value] of Object.entries(localEntry)) {
        if (same(value, baseEntry[field])) continue;
        if (same(value, asDict(remoteValue)[field])) continue;
        // A newer per-resource timestamp from the local device may safely advance this book.
        if (typeof localEntry.updatedAt === "string" && typeof asDict(remoteValue).updatedAt === "string" && localEntry.updatedAt > (asDict(remoteValue).updatedAt as string)) next[field] = value;
      }
      result[id] = next;
    }
  }
  return result;
}
/** Re-applies only local changes on top of a remote row that changed since this browser last synced. */
function mergeViewerState(base: LearningMemory | undefined, remote: LearningMemory, local: Dict): Dict {
  const baseState = asDict(base?.viewer_state);
  const remoteState = asDict(remote.viewer_state);
  const result: Dict = { ...remoteState };
  for (const [field, localValue] of Object.entries(local)) {
    const baseValue = baseState[field];
    const remoteValue = remoteState[field];
    if (same(baseValue, remoteValue)) { result[field] = localValue; continue; }
    if (same(localValue, baseValue)) continue;
    if (field === "byMaterial" && asDict(localValue) && asDict(remoteValue)) {
      result[field] = mergeById(asDict(baseValue), asDict(remoteValue), asDict(localValue));
    }
    // Both sides changed any other cross-device field: remote wins so a stale tab cannot overwrite newer progress.
  }
  return result;
}
function rebaseRow(row: LearningMemory, base: LearningMemory | undefined, remote: LearningMemory): LearningMemory {
  const next: LearningMemory = { ...remote, user_id: row.user_id, unit_id: row.unit_id };
  for (const field of MIRRORED_FIELDS) {
    const baseValue = base ? base[field] : undefined;
    const remoteValue = remote[field];
    const localValue = row[field];
    if (!base) { next[field] = remoteValue as never; continue; }
    if (same(localValue, baseValue)) { next[field] = remoteValue as never; continue; }
    if (same(remoteValue, baseValue)) next[field] = localValue as never;
    // Both changed the same scalar: keep remote to avoid overwriting newer progress from another device.
  }
  const baseTitle = base?.lesson_title;
  if (!base || same(row.lesson_title, baseTitle)) next.lesson_title = remote.lesson_title;
  else if (same(remote.lesson_title, baseTitle)) next.lesson_title = row.lesson_title;
  else next.lesson_title = remote.lesson_title;
  next.viewer_state = mergeViewerState(base, remote, asDict(row.viewer_state));
  next.updated_at = row.updated_at;
  next.dirty = true;
  return next;
}

async function flushUser(userId: string, owner: { current?: string }, setNotice: (message: string) => void): Promise<boolean> {
  if (flushing.has(userId)) return true;
  let ok = true;
  flushing.add(userId);
  try {
    for (let guard = 0; guard < 20; guard++) {
      const pending = cached(userId).filter((r) => r.dirty).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
      const row = pending[0];
      if (!row) break;
      const { data: remoteData, error: fetchError } = await supabase.from("learning_memory").select("*").eq("user_id", userId).eq("unit_id", row.unit_id).maybeSingle();
      if (fetchError) throw fetchError;
      const remote = (remoteData ?? null) as LearningMemory | null;
      const base = row.base_snapshot;
      let record: LearningMemory;
      if (remote && (!base || remote.updated_at !== base.updated_at)) record = rebaseRow(row, base, remote);
      else record = { ...row, user_id: userId, unit_id: row.unit_id };
      record = cleanRecord(record);
      record.updated_at = new Date().toISOString();
      record.dirty = undefined;
      const { error } = await supabase.from("learning_memory").upsert(record, { onConflict: "user_id,unit_id" });
      if (error) throw error;
      const snapshot = cleanRecord(record);
      const current = cached(userId);
      store(userId, current.map((r) => {
        if (r.unit_id !== row.unit_id) return r;
        const isSameEdit = r.updated_at === row.updated_at;
        return { ...r, base_snapshot: snapshot, base_updated_at: snapshot.updated_at, dirty: isSameEdit ? false : r.dirty };
      }));
      if (owner.current !== userId) break;
      setNotice("Saved to your account.");
    }
  } catch {
    ok = false;
    if (owner.current === userId) setNotice("Saved on this device only. Account sync is unavailable; check your connection or ask an administrator to apply the learning-memory migration.");
  } finally {
    flushing.delete(userId);
  }
  return ok;
}

registerQueueHandler("learning-sync", async (payload) => {
  const userId = String((payload as { userId?: string } | null)?.userId ?? "");
  if (!userId) return;
  const ok = await flushUser(userId, { current: userId }, () => undefined);
  if (!ok) throw new Error("Learning progress is still saved on this device only.");
});

/** Local writes are immediate; a missing migration/offline connection never looks like cloud sync. */
export function useLearningMemory(userId?: string) {
  const [rows, setRows] = useState<LearningMemory[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const owner = useRef(userId); owner.current = userId;

  const sync = useCallback(async () => {
    if (!userId) return;
    try {
      const { data, error } = await supabase.from("learning_memory").select("*").eq("user_id", userId);
      if (error) throw error;
      const remoteRows = new Map<string, LearningMemory>((data || []).map((r) => [String((r as LearningMemory).unit_id), { ...(r as LearningMemory), dirty: false }]));
      const local = cached(userId);
      const result = new Map<string, LearningMemory>();
      for (const remote of remoteRows.values()) {
        const localRow = local.find((r) => r.unit_id === remote.unit_id);
        if (!localRow) { result.set(remote.unit_id, { ...remote, base_updated_at: remote.updated_at, base_snapshot: remote }); continue; }
        if (!localRow.dirty) { result.set(remote.unit_id, { ...remote, base_updated_at: remote.updated_at, base_snapshot: remote }); continue; }
        if (localRow.base_snapshot) {
          // Keep the local edit; the flush loop will rebase it against the latest remote row.
          if (remote.updated_at === localRow.base_snapshot.updated_at) result.set(remote.unit_id, localRow);
          else result.set(remote.unit_id, localRow);
          continue;
        }
        // Legacy local row without a base snapshot: do not let an older browser overwrite a newer remote row.
        if (remote.updated_at > localRow.updated_at) result.set(remote.unit_id, { ...remote, base_updated_at: remote.updated_at, base_snapshot: remote });
        else result.set(remote.unit_id, { ...localRow, base_snapshot: remote, base_updated_at: remote.updated_at });
      }
      for (const localRow of local) {
        if (result.has(localRow.unit_id)) continue;
        result.set(localRow.unit_id, { ...localRow, dirty: true });
      }
      store(userId, [...result.values()]);
      await flushUser(userId, owner, setNotice);
    } catch {
      if (owner.current === userId) setNotice("Saved on this device only. Account sync is unavailable; check your connection or ask an administrator to apply the learning-memory migration.");
    } finally {
      if (owner.current === userId) {
        // Publish the cached rows in the same update as ready so consumers
        // never restore against an empty list while the fetched rows wait.
        setRows(cached(userId));
        setReady(true);
        const pending = cached(userId).some((r) => r.dirty);
        setNotice(pending ? "Saved on this device. Syncing to your account…" : "Saved to your account.");
      }
    }
  }, [userId]);

  useEffect(() => {
    setRows(userId ? cached(userId) : []); setReady(false); setNotice("");
    if (!userId) { setReady(true); return; }
    const update = () => setRows(cached(userId));
    const localUpdate = (e: Event) => { if ((e as CustomEvent).detail === userId) update(); };
    const storageUpdate = (e: StorageEvent) => { if (e.key === key(userId)) update(); };
    window.addEventListener(changed, localUpdate);
    window.addEventListener("storage", storageUpdate);
    window.addEventListener("online", sync);
    void sync();
    const interval = setInterval(() => { if (cached(userId).some((r) => r.dirty)) void flushUser(userId, owner, setNotice); }, 30000);
    const channel = supabase
      .channel(`aoh-learning-memory-${userId}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "learning_memory", filter: `user_id=eq.${userId}` }, () => { void sync(); })
      .subscribe();
    return () => { window.removeEventListener(changed, localUpdate); window.removeEventListener("storage", storageUpdate); window.removeEventListener("online", sync); clearInterval(interval); void supabase.removeChannel(channel); };
  }, [userId, sync]);

  const save = useCallback((unit: { id: string; program_id: string; title: string }, patch: Partial<Pick<LearningMemory, "bookmarked" | "last_opened_at" | "resource_id" | "position_seconds" | "scroll_top" | "viewer_state">>) => {
    if (!userId) return;
    const local = cached(userId);
    const old = local.find((r) => r.unit_id === unit.id);
    const baseSnapshot = old?.base_snapshot ?? (old && !old.dirty ? cleanRecord(old) : undefined);
    const row: LearningMemory = {
      user_id: userId, unit_id: unit.id, program_id: unit.program_id, lesson_title: unit.title,
      bookmarked: false, last_opened_at: null, resource_id: null, position_seconds: 0, scroll_top: 0, viewer_state: {},
      ...old, ...patch, lesson_title: unit.title, updated_at: new Date().toISOString(), dirty: true,
      base_snapshot: baseSnapshot, base_updated_at: baseSnapshot?.updated_at,
    };
    try { store(userId, [...local.filter((r) => r.unit_id !== unit.id), row]); }
    catch { setNotice("This browser cannot save your learning position. Enable browser storage and retry."); return; }
    setNotice("Saved on this device. Syncing to your account…");
    void flushUser(userId, owner, setNotice).then((ok) => {
      if (!ok) enqueueOffline("learning-sync", "Learning progress", { userId }, { dedupeKey: `learning:${userId}` });
    });
  }, [userId]);
  /** Remove saved rows for lessons that are no longer available (local cache + account). */
  const forget = useCallback(async (unitIds: string[]) => {
    if (!userId || unitIds.length === 0) return;
    const remove = new Set(unitIds);
    store(userId, cached(userId).filter((r) => !remove.has(r.unit_id)));
    await Promise.all(unitIds.map(async (unitId) => {
      try {
        await supabase.from("learning_memory").delete().eq("user_id", userId).eq("unit_id", unitId);
      } catch { /* row is already gone or the device is offline */ }
    }));
    if (!cached(userId).some((r) => r.dirty)) setNotice("Saved to your account.");
  }, [userId]);
  return { rows, ready, notice, save, forget, retry: sync };
}

export function requestLearningResume(row: LearningMemory) {
  try { sessionStorage.setItem("aoh-resume-lesson", JSON.stringify({ userId: row.user_id, unitId: row.unit_id })); } catch { /* in-memory event still navigates */ }
  window.dispatchEvent(new CustomEvent("aoh-resume-learning", { detail: row.unit_id }));
}

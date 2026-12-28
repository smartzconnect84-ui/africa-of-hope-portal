// Shared upload progress for every file upload in the portal.
// Uploads use XMLHttpRequest because fetch cannot report upload progress.
import { useSyncExternalStore } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "@/aoh/integrations/supabase/client";

export type UploadTaskStatus = "uploading" | "done" | "error";

export interface UploadTask {
  id: string;
  name: string;
  percent: number;
  status: UploadTaskStatus;
}

let tasks: UploadTask[] = [];
const listeners = new Set<() => void>();
let counter = 0;

function publish() {
  listeners.forEach((listener) => listener());
}

function subscribeUploads(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getUploadTasks() {
  return tasks;
}

function updateTask(id: string, patch: Partial<UploadTask>) {
  tasks = tasks.map((task) => (task.id === id ? { ...task, ...patch } : task));
  publish();
}

function removeTask(id: string) {
  const next = tasks.filter((task) => task.id !== id);
  if (next.length === tasks.length) return;
  tasks = next;
  publish();
}

/** Current upload cards for the global upload panel. */
export function useUploadTasks(): UploadTask[] {
  return useSyncExternalStore(subscribeUploads, getUploadTasks, getUploadTasks);
}

/** Highest percentage among active uploads, or null when nothing is uploading. */
export function useUploadPercent(): number | null {
  const list = useUploadTasks();
  const active = list.filter((task) => task.status === "uploading");
  if (active.length === 0) return null;
  return Math.max(...active.map((task) => task.percent));
}

export interface UploadHandle {
  id: string;
  progress: (percent: number) => void;
  done: () => void;
  fail: () => void;
}

export function beginUpload(name: string): UploadHandle {
  const id = `upload-${Date.now()}-${++counter}`;
  // Keep only the newest few cards so a busy screen never fills up.
  tasks = [...tasks.slice(-3), { id, name: name || "File", percent: 0, status: "uploading" }];
  publish();
  return {
    id,
    progress(percent: number) {
      updateTask(id, { percent: Math.max(0, Math.min(100, Math.round(percent))) });
    },
    done() {
      updateTask(id, { percent: 100, status: "done" });
      setTimeout(() => removeTask(id), 1600);
    },
    fail() {
      updateTask(id, { status: "error" });
      setTimeout(() => removeTask(id), 5000);
    },
  };
}

export interface XhrUploadOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body: XMLHttpRequestBodyInit;
  size?: number;
  label?: string;
}

export interface XhrUploadResult {
  status: number;
  text: string;
}

/** Uploads a body with real progress events. Rejects with status + server message. */
export function xhrUpload({ url, method = "POST", headers, body, size, label }: XhrUploadOptions): Promise<XhrUploadResult> {
  const task = beginUpload(label ?? "Upload");
  const total = size ?? (typeof Blob !== "undefined" && body instanceof Blob ? body.size : 0);
  return new Promise((resolve, reject) => {
    if (typeof XMLHttpRequest === "undefined") {
      task.fail();
      reject(new Error("Uploads are not supported in this browser."));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    Object.entries(headers ?? {}).forEach(([key, value]) => {
      try {
        xhr.setRequestHeader(key, value);
      } catch {
        /* forbidden header: the browser keeps its own value */
      }
    });
    let lastShown = 0;
    xhr.upload.onprogress = (event) => {
      const denominator = event.lengthComputable && event.total > 0 ? event.total : total;
      if (!denominator) return;
      // Stay below 100% until the server confirms the upload.
      const percent = Math.min(99, (event.loaded / denominator) * 100);
      if (percent - lastShown >= 1 || percent >= 99) {
        lastShown = percent;
        task.progress(percent);
      }
    };
    xhr.onerror = () => {
      task.fail();
      reject(new Error("The upload was interrupted. Check your connection and try again."));
    };
    xhr.onabort = () => {
      task.fail();
      reject(new Error("The upload was cancelled."));
    };
    xhr.ontimeout = () => {
      task.fail();
      reject(new Error("The upload timed out. Check your connection and try again."));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        task.done();
        resolve({ status: xhr.status, text: xhr.responseText });
        return;
      }
      task.fail();
      let message = "";
      try {
        const parsed = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        message = parsed.message || parsed.error || "";
      } catch {
        /* not JSON */
      }
      const error = new Error(message || `Upload failed (${xhr.status}).`) as Error & { status?: number };
      error.status = xhr.status;
      reject(error);
    };
    xhr.send(body);
  });
}

export interface StorageUploadOptions {
  contentType?: string;
  cacheControl?: number | string;
  upsert?: boolean;
  label?: string;
  mapError?: (message: string) => string;
}

/** Uploads to a Supabase Storage bucket and reports progress to the upload panel. */
export async function uploadToStorageWithProgress(
  bucket: string,
  path: string,
  body: Blob,
  options: StorageUploadOptions = {},
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token || SUPABASE_ANON_KEY;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const cacheSeconds = String(options.cacheControl ?? 3600);
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    authorization: `Bearer ${token}`,
    "content-type": options.contentType || body.type || "application/octet-stream",
    "cache-control": `max-age=${cacheSeconds}`,
    "x-upsert": String(Boolean(options.upsert)),
  };
  try {
    await xhrUpload({
      url: `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`,
      method: "POST",
      headers,
      body,
      size: body.size,
      label: options.label || path.split("/").pop() || "File",
    });
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    throw new Error(options.mapError ? options.mapError(raw) : raw);
  }
}

// Private school files can live in Cloudflare R2 (new uploads) while older
// files remain in Supabase Storage. A stored path is either the legacy bucket
// path ("cohort/id/file.pdf") or a private-file path
// ("b2:training-materials/…"; the "b2:" label is kept for existing rows).
//
// Every R2 request goes through /api/blob on this origin. The Worker verifies
// the Supabase session, asks the database (blob_authorize) whether this user
// may touch this object, and only then signs the R2 request. No R2 credential
// ever reaches the browser.
import { SUPABASE_ANON_KEY, supabase } from "@/aoh/integrations/supabase/client";
import { xhrUpload } from "./uploadProgress";

export type BlobBucket =
  | "training-materials"
  | "classwork-submissions"
  | "documents"
  | "chat-attachments"
  | "transparency-reports";

export const BLOB_BUCKETS: BlobBucket[] = [
  "training-materials",
  "classwork-submissions",
  "documents",
  "chat-attachments",
  "transparency-reports",
];

const B2_PREFIX = "b2:";

export function isBlobPath(path: string | null | undefined): path is string {
  return Boolean(path && path.startsWith(B2_PREFIX));
}

export function blobPathFor(bucket: BlobBucket, key: string): string {
  return `${B2_PREFIX}${bucket}/${key}`;
}

export function parseBlobPath(path: string): { bucket: BlobBucket; key: string } | null {
  if (!isBlobPath(path)) return null;
  const rest = path.slice(B2_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash < 1) return null;
  const bucket = rest.slice(0, slash) as BlobBucket;
  const key = rest.slice(slash + 1);
  if (!BLOB_BUCKETS.includes(bucket) || !key) return null;
  return { bucket, key };
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in again to use file storage.");
  // The anon key is public (it ships in the app bundle); the Worker needs it
  // for Supabase's API gateway and never gains extra privileges from it.
  return { authorization: `Bearer ${token}`, "x-supabase-anon-key": SUPABASE_ANON_KEY };
}

let mode: Promise<boolean> | null = null;

/** True when the Worker has R2 + Supabase configuration; cached for a minute. */
export function blobEnabled(): Promise<boolean> {
  if (!mode) {
    mode = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch("/api/blob/health", {
          headers: { accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) return false;
        const body = (await response.json()) as { enabled?: boolean };
        return body?.enabled === true;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    })().then((enabled) => {
      if (!enabled) setTimeout(() => { mode = null; }, 60_000);
      return enabled;
    });
  }
  return mode;
}

function encodeKey(key: string): string {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function messageFor(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body?.error) return body.error;
  } catch {
    /* not JSON */
  }
  if (response.status === 401) return "Sign in again to use file storage.";
  if (response.status === 403) return "You do not have permission to use this file.";
  if (response.status === 413) return "This file is too large.";
  return "File storage is temporarily unavailable. Please retry.";
}

/** Uploads bytes and returns the stored private-file path. */
export async function putBlob(
  bucket: BlobBucket,
  key: string,
  data: Blob,
  contentType?: string,
): Promise<string> {
  try {
    await xhrUpload({
      url: `/api/blob/${bucket}/${encodeKey(key)}`,
      method: "PUT",
      headers: {
        ...(await authHeaders()),
        "content-type": contentType || (data instanceof File ? data.type : "") || "application/octet-stream",
      },
      body: data,
      size: data.size,
      label: key.split("/").pop() || "File",
    });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 0;
    const raw = error instanceof Error ? error.message : "";
    if (status === 401) throw new Error("Sign in again to use file storage.");
    if (status === 403) throw new Error("You do not have permission to use this file.");
    if (status === 413) throw new Error("This file is too large.");
    throw new Error(raw || "File storage is temporarily unavailable. Please retry.");
  }
  return blobPathFor(bucket, key);
}

/** Deletes an R2 object. */
export async function deleteBlob(path: string): Promise<void> {
  const parsed = parseBlobPath(path);
  if (!parsed) throw new Error("Unknown file.");
  const response = await fetch(`/api/blob/${parsed.bucket}/${encodeKey(parsed.key)}`, {
    method: "DELETE",
    headers: await authHeaders(),
  });
  if (!response.ok) throw new Error(await messageFor(response));
}

/** Short-lived same-origin URL for a private R2 object. */
export async function signedBlobUrl(
  path: string,
  options: { download?: boolean; name?: string; expires?: number } = {},
): Promise<string> {
  const parsed = parseBlobPath(path);
  if (!parsed) throw new Error("Unknown file.");
  const response = await fetch("/api/blob/sign", {
    method: "POST",
    headers: { ...(await authHeaders()), "content-type": "application/json" },
    body: JSON.stringify({
      bucket: parsed.bucket,
      key: parsed.key,
      download: Boolean(options.download),
      name: options.name,
      expires: options.expires ?? 600,
    }),
  });
  if (!response.ok) throw new Error(await messageFor(response));
  const body = (await response.json()) as { url?: string };
  if (!body.url) throw new Error("Could not open this file.");
  return body.url;
}

/** Lists objects under a folder, returning keys relative to the bucket. */
export async function listBlobObjects(
  bucket: BlobBucket,
  prefix: string,
): Promise<{ key: string; size: number; lastModified: string }[]> {
  const response = await fetch(
    `/api/blob/list?bucket=${encodeURIComponent(bucket)}&prefix=${encodeURIComponent(prefix)}`,
    { headers: { ...(await authHeaders()), accept: "application/json" } },
  );
  if (!response.ok) throw new Error(await messageFor(response));
  const body = (await response.json()) as { objects?: { key: string; size: number; lastModified: string }[] };
  return body.objects ?? [];
}

/** Renames/moves an object inside one bucket. */
export async function moveBlob(bucket: BlobBucket, from: string, to: string): Promise<void> {
  const response = await fetch("/api/blob/move", {
    method: "POST",
    headers: { ...(await authHeaders()), "content-type": "application/json" },
    body: JSON.stringify({ bucket, from, to }),
  });
  if (!response.ok) throw new Error(await messageFor(response));
}

import { supabase } from "@/aoh/integrations/supabase/client";
import { uploadSiteAsset, validateFile, MAX_IMAGE_INPUT_BYTES } from "./storage";
import { uploadToStorageWithProgress } from "./uploadProgress";
import { newUuid } from "./ids";
import {
  createDefaultInstitutionalProfile,
  defaultProfileDesign,
  defaultProfileExportSettings,
} from "@/aoh/data/institutionalProfileDefaults";
import type {
  InstitutionalProfileExportRow,
  InstitutionalProfileHistoryRow,
  InstitutionalProfileMediaRow,
  InstitutionalProfileRow,
  InstitutionalProfileVersionRow,
  ProfileDataBundle,
  ProfileDesign,
  ProfileDocument,
  ProfileExportSettings,
} from "./institutionalProfileTypes";

export const INSTITUTIONAL_PROFILE_SLUG = "institutional-profile";
export const PROFILE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"];

function explainError(message: string): string {
  if (/relation .* does not exist|could not find the table|schema cache|does not exist/i.test(message)) {
    return "The Institutional Profile database tables are not set up yet. Ask an administrator to apply backend/sql/20261231_institutional_profile.sql.";
  }
  if (/bucket|row-level security|not authorized|permission/i.test(message)) {
    return "File storage or permission is not ready for the Institutional Profile. Ask an administrator to apply the latest Institutional Profile migration.";
  }
  return message || "Something went wrong. Try again.";
}

export function normalizeDocument(raw: unknown, fallback: ProfileDocument): ProfileDocument {
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Partial<ProfileDocument>;
  const meta = { ...fallback.meta, ...(value.meta && typeof value.meta === "object" ? value.meta : {}) };
  const pages = Array.isArray(value.pages) && value.pages.length
    ? value.pages.map((page) => ({
        ...page,
        id: page.id || newUuid(),
        title: page.title || "Untitled page",
        layout: page.layout || "standard",
        background: page.background || "",
        backgroundImage: page.backgroundImage || "",
        hidden: Boolean(page.hidden),
        sections: Array.isArray(page.sections) && page.sections.length ? page.sections : [],
      }))
    : fallback.pages;
  return { meta, pages };
}

export function normalizeDesign(raw: unknown, fallback: ProfileDesign): ProfileDesign {
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Partial<ProfileDesign>;
  return {
    ...fallback,
    ...value,
    // The Institutional Profile is a widescreen slide deck only.
    orientation: "landscape",
    colors: { ...fallback.colors, ...(value.colors ?? {}) },
    margins: { ...fallback.margins, ...(value.margins ?? {}) },
    cover: { ...fallback.cover, ...(value.cover ?? {}) },
  };
}

export function normalizeExportSettings(raw: unknown, fallback: ProfileExportSettings): ProfileExportSettings {
  if (!raw || typeof raw !== "object") return fallback;
  return { ...fallback, ...(raw as Partial<ProfileExportSettings>) };
}

export function profileBundleFromRow(row: InstitutionalProfileRow, defaults?: ProfileDataBundle): {
  title: string;
  document: ProfileDocument;
  design: ProfileDesign;
  settings: ProfileExportSettings;
} {
  const fallback = createDefaultInstitutionalProfile();
  const baseDoc = defaults?.document ?? fallback.document;
  const baseDesign = defaults?.design ?? fallback.design;
  const baseSettings = defaults?.settings ?? fallback.settings;
  return {
    title: row.title || baseDoc.meta.institutionName,
    document: normalizeDocument(row.document, baseDoc),
    design: normalizeDesign(row.design, baseDesign),
    settings: normalizeExportSettings(row.settings, baseSettings),
  };
}

export async function loadInstitutionalProfile(): Promise<InstitutionalProfileRow | null> {
  const { data, error } = await supabase
    .from("institutional_profiles")
    .select("*")
    .eq("slug", INSTITUTIONAL_PROFILE_SLUG)
    .maybeSingle();
  if (error) throw new Error(explainError(error.message));
  return (data as InstitutionalProfileRow | null) ?? null;
}

export async function createInstitutionalProfile(
  user: { id: string; name: string },
  starter?: { logoUrl?: string; institutionName?: string; website?: string; email?: string; phone?: string; address?: string },
): Promise<InstitutionalProfileRow> {
  const seed = createDefaultInstitutionalProfile(starter);
  const { data, error } = await supabase
    .from("institutional_profiles")
    .insert({
      slug: INSTITUTIONAL_PROFILE_SLUG,
      title: seed.title,
      status: "draft",
      document: seed.document,
      design: seed.design,
      settings: seed.settings,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("*")
    .single();
  if (error) {
    if (/duplicate key/i.test(error.message)) throw new Error("An Institutional Profile already exists. Reload the page to open it.");
    throw new Error(explainError(error.message));
  }
  await logProfileHistory(data.id, "created", null, user, { title: seed.title });
  return data as InstitutionalProfileRow;
}

export async function saveInstitutionalProfileDraft(
  id: string,
  patch: {
    title: string;
    document: ProfileDocument;
    design: ProfileDesign;
    settings: ProfileExportSettings;
  },
  user: { id: string; name?: string },
  options: { log?: boolean; action?: string } = {},
): Promise<InstitutionalProfileRow> {
  const { data: existing, error: readError } = await supabase
    .from("institutional_profiles")
    .select("published_version_id, status")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw new Error(explainError(readError.message));
  const hasPublished = Boolean(existing?.published_version_id);
  const update: Record<string, unknown> = {
    title: patch.title,
    document: patch.document,
    design: patch.design,
    settings: patch.settings,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  };
  if (hasPublished) update.has_unpublished_changes = true;
  if (existing?.status === "pending_approval") update.status = "draft";
  if (existing?.status === "unpublished") update.status = "draft";
  const { data, error } = await supabase
    .from("institutional_profiles")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw new Error(explainError(error.message));
  if (options.log !== false) {
    await logProfileHistory(id, options.action || "draft_saved", null, user, { pages: patch.document.pages.length });
  }
  return data as InstitutionalProfileRow;
}

export async function setProfileApprovalRequired(id: string, required: boolean, user: { id: string; name?: string }) {
  const update: Record<string, unknown> = { approval_required: required, updated_by: user.id, updated_at: new Date().toISOString() };
  if (!required) {
    const { data: current } = await supabase.from("institutional_profiles").select("status").eq("id", id).maybeSingle();
    if (current?.status === "pending_approval") {
      update.status = "draft";
      update.submitted_at = null;
    }
  }
  const { error } = await supabase.from("institutional_profiles").update(update).eq("id", id);
  if (error) throw new Error(explainError(error.message));
  await logProfileHistory(id, required ? "approval_enabled" : "approval_disabled", null, user, {});
}

export async function submitProfileForApproval(id: string, user: { id: string; name?: string }) {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("institutional_profiles")
    .update({ status: "pending_approval", submitted_at: now, updated_by: user.id, updated_at: now })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw new Error(explainError(error.message));
  await logProfileHistory(id, "submitted_for_approval", null, user, {});
  return data as InstitutionalProfileRow;
}

export async function publishInstitutionalProfile(
  profile: InstitutionalProfileRow,
  user: { id: string; name: string },
  label = "",
): Promise<InstitutionalProfileVersionRow> {
  if (profile.status === "pending_approval" && !profile.approval_required) {
    // Publishing a pending profile is allowed only after approval; callers use approveAndPublish.
  }
  const { data: latest, error: latestError } = await supabase
    .from("institutional_profile_versions")
    .select("version_number")
    .eq("profile_id", profile.id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) throw new Error(explainError(latestError.message));
  const versionNumber = (latest?.version_number ?? 0) + 1;
  const now = new Date().toISOString();
  const { data: version, error: versionError } = await supabase
    .from("institutional_profile_versions")
    .insert({
      profile_id: profile.id,
      slug: profile.slug || INSTITUTIONAL_PROFILE_SLUG,
      version_number: versionNumber,
      title: profile.title,
      document: profile.document,
      design: profile.design,
      settings: profile.settings,
      label: label.trim(),
      is_current: false,
      published_at: now,
      published_by: user.id,
      published_by_name: user.name || "",
      created_at: now,
    })
    .select("*")
    .single();
  if (versionError) throw new Error(explainError(versionError.message));

  const { error: clearError } = await supabase
    .from("institutional_profile_versions")
    .update({ is_current: false })
    .eq("profile_id", profile.id);
  if (clearError) throw new Error(explainError(clearError.message));
  const { error: currentError } = await supabase
    .from("institutional_profile_versions")
    .update({ is_current: true })
    .eq("id", version.id);
  if (currentError) throw new Error(explainError(currentError.message));

  const { error: profileError } = await supabase
    .from("institutional_profiles")
    .update({
      status: "published",
      published_version_id: version.id,
      published_at: now,
      submitted_at: null,
      has_unpublished_changes: false,
      updated_by: user.id,
      updated_at: now,
    })
    .eq("id", profile.id);
  if (profileError) throw new Error(explainError(profileError.message));

  await logProfileHistory(profile.id, "published", versionNumber, user, { label, title: profile.title });
  return version as InstitutionalProfileVersionRow;
}

export async function approveAndPublishProfile(
  profile: InstitutionalProfileRow,
  user: { id: string; name: string },
  label = "",
): Promise<InstitutionalProfileVersionRow> {
  await logProfileHistory(profile.id, "approved", null, user, {});
  return publishInstitutionalProfile(profile, user, label || "Approved publication");
}

export async function unpublishInstitutionalProfile(profileId: string, user: { id: string; name?: string }) {
  const { error: versionError } = await supabase
    .from("institutional_profile_versions")
    .update({ is_current: false })
    .eq("profile_id", profileId);
  if (versionError) throw new Error(explainError(versionError.message));
  const { error } = await supabase
    .from("institutional_profiles")
    .update({ status: "unpublished", published_version_id: null, has_unpublished_changes: false, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq("id", profileId);
  if (error) throw new Error(explainError(error.message));
  await logProfileHistory(profileId, "unpublished", null, user, {});
}

export async function restoreProfileVersionAsDraft(
  profile: InstitutionalProfileRow,
  version: InstitutionalProfileVersionRow,
  user: { id: string; name?: string },
): Promise<InstitutionalProfileRow> {
  const hasPublished = Boolean(profile.published_version_id);
  const { data, error } = await supabase
    .from("institutional_profiles")
    .update({
      title: version.title,
      document: version.document,
      design: version.design,
      settings: version.settings,
      status: hasPublished ? "published" : "draft",
      has_unpublished_changes: hasPublished,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", profile.id)
    .select("*")
    .single();
  if (error) throw new Error(explainError(error.message));
  await logProfileHistory(profile.id, "version_restored", version.version_number, user, {});
  return data as InstitutionalProfileRow;
}

export async function logProfileHistory(
  profileId: string,
  action: string,
  versionNumber: number | null,
  user: { id?: string; name?: string } | null,
  details: Record<string, unknown>,
) {
  try {
    await supabase.from("institutional_profile_history").insert({
      profile_id: profileId,
      action,
      version_number: versionNumber,
      actor_id: user?.id ?? null,
      actor_name: user?.name ?? "",
      details,
    });
  } catch {
    /* history is best effort and never blocks a save */
  }
}

export async function listProfileVersions(profileId: string): Promise<InstitutionalProfileVersionRow[]> {
  const { data, error } = await supabase
    .from("institutional_profile_versions")
    .select("*")
    .eq("profile_id", profileId)
    .order("version_number", { ascending: false });
  if (error) throw new Error(explainError(error.message));
  return (data ?? []) as InstitutionalProfileVersionRow[];
}

export async function listProfileHistory(profileId: string): Promise<InstitutionalProfileHistoryRow[]> {
  const { data, error } = await supabase
    .from("institutional_profile_history")
    .select("*")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw new Error(explainError(error.message));
  return (data ?? []) as InstitutionalProfileHistoryRow[];
}

export async function listProfileExports(profileId: string): Promise<InstitutionalProfileExportRow[]> {
  const { data, error } = await supabase
    .from("institutional_profile_exports")
    .select("*")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(explainError(error.message));
  return (data ?? []) as InstitutionalProfileExportRow[];
}

export async function recordProfileExport(input: {
  profileId: string;
  versionNumber: number | null;
  format: "pdf" | "docx";
  fileName: string;
  sizeBytes: number;
  source: "admin" | "public";
  actor?: { id?: string; name?: string } | null;
}) {
  try {
    await supabase.from("institutional_profile_exports").insert({
      profile_id: input.profileId,
      version_number: input.versionNumber,
      format: input.format,
      file_name: input.fileName,
      size_bytes: input.sizeBytes,
      source: input.source,
      actor_id: input.actor?.id ?? null,
      actor_name: input.actor?.name ?? "",
    });
  } catch {
    /* export logging is best effort */
  }
}

// ── Public published profile -----------------------------------------------------

export async function fetchPublishedInstitutionalProfile(): Promise<InstitutionalProfileVersionRow | null> {
  const { data, error } = await supabase
    .from("institutional_profile_versions")
    .select("*")
    .eq("slug", INSTITUTIONAL_PROFILE_SLUG)
    .eq("is_current", true)
    .order("published_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(explainError(error.message));
  const row = data as InstitutionalProfileVersionRow | null;
  if (!row) return null;
  // Merge the current code defaults into every published payload so newly
  // added cover fields (such as the ambassador portrait and caption) appear
  // immediately on older published versions without re-publishing.
  const fallback = createDefaultInstitutionalProfile();
  return {
    ...row,
    document: normalizeDocument(row.document, fallback.document),
    design: normalizeDesign(row.design, fallback.design),
    settings: normalizeExportSettings(row.settings, fallback.settings),
  };
}

// ── Media library ----------------------------------------------------------------

export async function listProfileMedia(): Promise<InstitutionalProfileMediaRow[]> {
  const { data, error } = await supabase
    .from("institutional_profile_media")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw new Error(explainError(error.message));
  return (data ?? []) as InstitutionalProfileMediaRow[];
}

function safeSvg(text: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, "image/svg+xml");
  const svg = doc.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== "svg") throw new Error("The SVG file could not be read.");
  svg.querySelectorAll("script, foreignObject, iframe, object, embed").forEach((node) => node.remove());
  for (const el of Array.from(svg.querySelectorAll("*"))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      if ((name === "href" || name === "xlink:href") && value.startsWith("javascript:")) el.removeAttribute(attr.name);
    }
  }
  return new XMLSerializer().serializeToString(svg);
}

function imageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = url;
  });
}

export async function uploadProfileMedia(
  file: File,
  meta: {
    title?: string;
    category?: string;
    altText?: string;
    caption?: string;
    description?: string;
  },
  user: { id: string },
  profileId: string | null,
): Promise<InstitutionalProfileMediaRow> {
  const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  if (!isSvg) {
    const invalid = validateFile(file, PROFILE_MEDIA_TYPES.filter((t) => t !== "image/svg+xml"), MAX_IMAGE_INPUT_BYTES);
    if (invalid) throw new Error(invalid);
  } else {
    if (file.size > MAX_IMAGE_INPUT_BYTES) throw new Error("The SVG file is too large (maximum 15 MB).");
  }

  let url = "";
  let mime = file.type || (isSvg ? "image/svg+xml" : "image/jpeg");
  let upload: File = file;
  if (isSvg) {
    const cleanSvg = safeSvg(await file.text());
    const ext = "svg";
    const path = `institutional-profile/${newUuid()}.${ext}`;
    upload = new File([cleanSvg], file.name.replace(/\.[^.]+$/, ".svg"), { type: "image/svg+xml" });
    await uploadToStorageWithProgress("site-assets", path, upload, {
      cacheControl: "31536000",
      upsert: false,
      contentType: "image/svg+xml",
      label: file.name,
      mapError: explainError,
    });
    url = supabase.storage.from("site-assets").getPublicUrl(path).data.publicUrl;
  } else {
    url = await uploadSiteAsset("institutional-profile", file);
    mime = upload.type || mime;
  }
  const dims = await imageDimensions(url);
  const { data, error } = await supabase
    .from("institutional_profile_media")
    .insert({
      profile_id: profileId,
      url,
      storage_path: url.split("/site-assets/")[1] || "",
      file_name: file.name,
      mime_type: mime,
      size_bytes: upload.size || file.size,
      width: dims.width,
      height: dims.height,
      category: meta.category || "General",
      title: meta.title || file.name.replace(/\.[^.]+$/, ""),
      alt_text: meta.altText || "",
      caption: meta.caption || "",
      description: meta.description || "",
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) throw new Error(explainError(error.message));
  return data as InstitutionalProfileMediaRow;
}

export async function updateProfileMedia(
  id: string,
  fields: Partial<Pick<InstitutionalProfileMediaRow, "title" | "alt_text" | "caption" | "description" | "category" | "focal_x" | "focal_y" | "zoom" | "url" | "storage_path" | "file_name" | "mime_type" | "size_bytes" | "width" | "height">>,
): Promise<InstitutionalProfileMediaRow> {
  const { data, error } = await supabase
    .from("institutional_profile_media")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw new Error(explainError(error.message));
  return data as InstitutionalProfileMediaRow;
}

export async function deleteProfileMedia(id: string, storagePath?: string) {
  if (storagePath) {
    try {
      await supabase.storage.from("site-assets").remove([storagePath]);
    } catch {
      /* the metadata row is still removed */
    }
  }
  const { error } = await supabase.from("institutional_profile_media").delete().eq("id", id);
  if (error) throw new Error(explainError(error.message));
}

/** Counts how many times a media URL is used anywhere in the document. */
export function countMediaUsage(value: unknown, url: string): number {
  if (!url) return 0;
  let count = 0;
  if (typeof value === "string") return value.includes(url) ? 1 : 0;
  if (Array.isArray(value)) {
    for (const item of value) count += countMediaUsage(item, url);
    return count;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) count += countMediaUsage(item, url);
  }
  return count;
}

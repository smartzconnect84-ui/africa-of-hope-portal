import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  AlertTriangle, ArrowDownToLine, CheckCircle2, Clock3, CloudUpload, Copy, Download, ExternalLink, Eye, FileText,
  Globe, History, Images, LayoutDashboard, ListTree, Loader2, Palette, PenTool, Plus, Printer, RefreshCw,
  RotateCcw, Rocket, Save, Send, ShieldCheck, Trash2, Upload,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import {
  approveAndPublishProfile, countMediaUsage, createInstitutionalProfile, deleteProfileMedia,
  listProfileExports, listProfileHistory, listProfileMedia, listProfileVersions,
  loadInstitutionalProfile, normalizeDesign, normalizeDocument, normalizeExportSettings,
  publishInstitutionalProfile, restoreProfileVersionAsDraft, saveInstitutionalProfileDraft,
  setProfileApprovalRequired, submitProfileForApproval, unpublishInstitutionalProfile,
  updateProfileMedia, uploadProfileMedia,
} from "@/aoh/lib/institutionalProfile";
import {
  createDefaultInstitutionalProfile, profileId,
} from "@/aoh/data/institutionalProfileDefaults";
import type {
  InstitutionalProfileExportRow, InstitutionalProfileHistoryRow, InstitutionalProfileMediaRow,
  InstitutionalProfileRow, InstitutionalProfileVersionRow, ProfileDesign, ProfileDocument,
  ProfileExportSettings,
} from "@/aoh/lib/institutionalProfileTypes";
import ProfileDocumentView from "./ProfileDocumentView";
import {
  BrandingEditor, ContentEditor, MediaPicker, PageDesigner, SectionManager,
  type OpenPicker,
} from "./InstitutionalProfileViews";
import { downloadProfileDocx, downloadProfilePdf, printProfileElement } from "@/aoh/lib/institutionalProfileDownload";
import { PROFILE_CATEGORIES } from "@/aoh/data/institutionalProfileDefaults";

type TabId = "overview" | "content" | "media" | "designer" | "sections" | "branding" | "preview" | "publish" | "export";
type MediaDraft = Pick<InstitutionalProfileMediaRow, "id" | "title" | "alt_text" | "caption" | "description" | "category" | "focal_x" | "focal_y" | "zoom">;
type PickerTarget = { pageId: string; sectionId: string; blockId: string; imageIndex?: number };

const TABS: { id: TabId; label: string; icon: typeof FileText; hint: string }[] = [
  { id: "overview", label: "Profile Overview", icon: LayoutDashboard, hint: "Status, workflow and quick actions" },
  { id: "content", label: "Content Editor", icon: FileText, hint: "Structured text, photo and data editing" },
  { id: "media", label: "Image & Media Library", icon: Images, hint: "Upload, caption, crop and replace media" },
  { id: "designer", label: "Page Designer", icon: PenTool, hint: "Visual click-to-edit document builder" },
  { id: "sections", label: "Section Manager", icon: ListTree, hint: "Pages, sections, visibility and order" },
  { id: "branding", label: "Branding & Design Settings", icon: Palette, hint: "Templates, colours, fonts and margins" },
  { id: "preview", label: "Document Preview", icon: Eye, hint: "Preview the complete document" },
  { id: "publish", label: "Publication & Version History", icon: History, hint: "Approval, publish, unpublish and restore" },
  { id: "export", label: "Download & Export Settings", icon: Download, hint: "PDF, DOCX, print and export records" },
];

const STATUS_STYLE: Record<InstitutionalProfileRow["status"], string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  pending_approval: "bg-amber-50 text-amber-800 border-amber-200",
  published: "bg-emerald-50 text-emerald-800 border-emerald-200",
  unpublished: "bg-rose-50 text-rose-700 border-rose-200",
};
const STATUS_LABEL: Record<InstitutionalProfileRow["status"], string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  published: "Published",
  unpublished: "Unpublished",
};
const ACTION_LABEL: Record<string, string> = {
  created: "Profile created",
  draft_saved: "Draft saved",
  approval_enabled: "Approval required switched on",
  approval_disabled: "Approval required switched off",
  submitted_for_approval: "Submitted for approval",
  approved: "Approved",
  published: "Published",
  unpublished: "Unpublished",
  version_restored: "Version restored to draft",
};

const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200";
const btnCls = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primaryBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const dangerBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50";

function fmtDate(value?: string | null) {
  if (!value) return "—";
  try {
    return format(new Date(value), "MMM d, yyyy · HH:mm");
  } catch {
    return value.slice(0, 16);
  }
}

function fileSize(bytes: number) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function replaceUrlDeep(value: unknown, oldUrl: string, newUrl: string): unknown {
  if (typeof value === "string") return value === oldUrl ? newUrl : value;
  if (Array.isArray(value)) return value.map((item) => replaceUrlDeep(item, oldUrl, newUrl));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = replaceUrlDeep(item, oldUrl, newUrl);
    return out;
  }
  return value;
}

export default function InstitutionalProfileManager() {
  const { state, currentUser } = useApp();
  const seed = useMemo(() => createDefaultInstitutionalProfile(), []);
  const actor = useMemo(() => ({ id: currentUser?.id ?? "", name: currentUser?.name ?? "Administrator" }), [currentUser?.id, currentUser?.name]);

  const [tab, setTab] = useState<TabId>("overview");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [row, setRow] = useState<InstitutionalProfileRow | null>(null);
  const [title, setTitle] = useState(seed.title);
  const [document, setDocument] = useState<ProfileDocument>(seed.document);
  const [design, setDesign] = useState<ProfileDesign>(seed.design);
  const [settings, setSettings] = useState<ProfileExportSettings>(seed.settings);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [creating, setCreating] = useState(false);
  const [activePageId, setActivePageId] = useState(seed.document.pages[0]?.id ?? "");

  const [media, setMedia] = useState<InstitutionalProfileMediaRow[]>([]);
  const [versions, setVersions] = useState<InstitutionalProfileVersionRow[]>([]);
  const [history, setHistory] = useState<InstitutionalProfileHistoryRow[]>([]);
  const [exportsList, setExportsList] = useState<InstitutionalProfileExportRow[]>([]);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [busyAsset, setBusyAsset] = useState<string | null>(null);
  const [mediaEdit, setMediaEdit] = useState<MediaDraft | null>(null);
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaCategory, setMediaCategory] = useState("All");
  const [replacingMediaId, setReplacingMediaId] = useState<string | null>(null);

  const [previewZoom, setPreviewZoom] = useState(100);
  const [versionLabel, setVersionLabel] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<"pdf" | "docx" | "print" | null>(null);
  const [exportOrientation, setExportOrientation] = useState<ProfileDesign["orientation"]>("portrait");

  const revRef = useRef(0);
  const dirtyRef = useRef(false);
  const rowRef = useRef<InstitutionalProfileRow | null>(null);
  const savingRef = useRef(false);
  useEffect(() => {
    rowRef.current = row;
  }, [row]);

  const markDirty = useCallback(() => {
    revRef.current += 1;
    dirtyRef.current = true;
    setDirty(true);
  }, []);

  const applyRow = useCallback((next: InstitutionalProfileRow, replaceContent = true) => {
    setRow(next);
    rowRef.current = next;
    if (!replaceContent) return;
    setTitle(next.title || seed.title);
    setDocument(normalizeDocument(next.document, seed.document));
    const nextDesign = normalizeDesign(next.design, seed.design);
    setDesign(nextDesign);
    setExportOrientation(nextDesign.orientation);
    setSettings(normalizeExportSettings(next.settings, seed.settings));
    const pages = normalizeDocument(next.document, seed.document).pages;
    setActivePageId((cur) => (pages.some((p) => p.id === cur) ? cur : pages[0]?.id ?? ""));
    revRef.current += 1;
    dirtyRef.current = false;
    setDirty(false);
  }, [seed]);

  const refreshLists = useCallback(async (profileId: string) => {
    try {
      const [nextVersions, nextHistory, nextExports] = await Promise.all([
        listProfileVersions(profileId),
        listProfileHistory(profileId),
        listProfileExports(profileId),
      ]);
      setVersions(nextVersions);
      setHistory(nextHistory);
      setExportsList(nextExports);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load profile activity.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const [loaded, mediaRows] = await Promise.all([loadInstitutionalProfile(), listProfileMedia().catch(() => [])]);
        if (!active) return;
        setMedia(mediaRows);
        if (loaded) {
          applyRow(loaded);
          await refreshLists(loaded.id);
        }
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "The Institutional Profile could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyRow, refreshLists]);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  const persistDraft = useCallback(async (options: { manual?: boolean; action?: string } = {}): Promise<InstitutionalProfileRow | null> => {
    const current = rowRef.current;
    if (!current) return null;
    if (savingRef.current) return null;
    if (!actor.id) {
      toast.error("Your session has expired. Sign in again to save the profile.");
      return null;
    }
    const snapshotRev = revRef.current;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await saveInstitutionalProfileDraft(
        current.id,
        { title, document, design, settings },
        actor,
        { log: Boolean(options.manual || options.action), action: options.action },
      );
      const liveSnapshot: InstitutionalProfileRow = { ...saved, title, document, design, settings };
      setRow((prev) => (prev ? { ...prev, ...liveSnapshot } : liveSnapshot));
      rowRef.current = liveSnapshot;
      setLastSavedAt(new Date());
      if (revRef.current === snapshotRev) {
        dirtyRef.current = false;
        setDirty(false);
      }
      return saved;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The draft could not be saved.");
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [actor, design, document, settings, title]);

  // Automatic saving two seconds after an edit stops.
  useEffect(() => {
    if (!row || !dirty || saving) return;
    const timer = window.setTimeout(() => {
      void persistDraft({ manual: false });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [dirty, saving, row, document, design, settings, title, persistDraft]);

  const manualSave = async () => {
    if (!row) return;
    const saved = await persistDraft({ manual: true });
    if (saved) {
      toast.success("Draft saved. Preview and publish when you are ready.");
      void refreshLists(row.id);
    }
  };

  const createProfile = async () => {
    if (!actor.id) {
      toast.error("Your session has expired. Sign in again to create the profile.");
      return;
    }
    setCreating(true);
    try {
      const ws = state.websiteSettings;
      const created = await createInstitutionalProfile(actor, {
        logoUrl: ws.logos?.certificate || ws.logos?.header || ws.logoUrl || "",
        institutionName: ws.academyName || "AFRICA OF HOPE, INC.",
        website: "https://www.africaofhopelr.org",
        email: ws.contactEmail || undefined,
        phone: ws.contactPhone || undefined,
        address: ws.address || undefined,
      });
      applyRow(created);
      setLastSavedAt(new Date());
      setTab("content");
      toast.success("Institutional Profile created as a draft. It is private until you publish.");
      await refreshLists(created.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The profile could not be created.");
    } finally {
      setCreating(false);
    }
  };

  // ── Media workflows ──────────────────────────────────────────────────────────
  const uploadMediaFiles = useCallback(async (files: FileList | File[], meta: { category?: string } = {}, onDone?: (rows: InstitutionalProfileMediaRow[]) => void) => {
    const list = Array.from(files);
    if (!list.length) return;
    if (!actor.id) {
      toast.error("Your session has expired. Sign in again to upload media.");
      return;
    }
    setPickerBusy(true);
    const uploaded: InstitutionalProfileMediaRow[] = [];
    const failures: string[] = [];
    for (let i = 0; i < list.length; i += 1) {
      setUploadStatus(`Uploading ${i + 1} of ${list.length}: ${list[i].name}`);
      try {
        const rowMedia = await uploadProfileMedia(list[i], { category: meta.category || "General" }, actor, rowRef.current?.id ?? null);
        uploaded.push(rowMedia);
        setMedia((prev) => [rowMedia, ...prev]);
      } catch (err) {
        failures.push(`${list[i].name}: ${err instanceof Error ? err.message : "upload failed"}`);
      }
    }
    setPickerBusy(false);
    setUploadStatus("");
    if (uploaded.length) toast.success(`${uploaded.length} image${uploaded.length === 1 ? "" : "s"} uploaded to the media library.`);
    if (failures.length) toast.error(failures.slice(0, 3).join(" · "));
    onDone?.(uploaded);
  }, [actor]);

  const handleUploadPick = async (files: FileList | File[], onDone?: (rows: InstitutionalProfileMediaRow[]) => void) => {
    await uploadMediaFiles(files, { category: mediaCategory !== "All" ? mediaCategory : "General" }, onDone);
  };

  const saveMediaEdit = async () => {
    if (!mediaEdit) return;
    try {
      const { id, ...fields } = mediaEdit;
      const updated = await updateProfileMedia(id, fields);
      setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
      setMediaEdit(null);
      toast.success("Image details saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image details could not be saved.");
    }
  };

  const deleteMediaRow = async (item: InstitutionalProfileMediaRow) => {
    const uses = countMediaUsage(document, item.url) + countMediaUsage(design, item.url);
    if (uses > 0) {
      toast.error(`This image is used ${uses} time${uses === 1 ? "" : "s"} in the profile. Replace or remove it in the document first.`);
      return;
    }
    if (!window.confirm(`Delete “${item.title || item.file_name}” from the media library? This also removes the stored file.`)) return;
    try {
      await deleteProfileMedia(item.id, item.storage_path);
      setMedia((prev) => prev.filter((m) => m.id !== item.id));
      if (mediaEdit?.id === item.id) setMediaEdit(null);
      toast.success("Image deleted from the media library.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The image could not be deleted.");
    }
  };

  const replaceMediaFile = async (item: InstitutionalProfileMediaRow, file: File) => {
    if (!file) return;
    const uses = countMediaUsage(document, item.url) + countMediaUsage(design, item.url);
    const message = uses > 0
      ? `Replace “${item.title || item.file_name}” with the new file everywhere it is used (${uses} place${uses === 1 ? "" : "s"})?`
      : `Replace the file for “${item.title || item.file_name}”?`;
    if (!window.confirm(message)) return;
    setReplacingMediaId(item.id);
    try {
      const replacement = await uploadProfileMedia(
        file,
        { title: item.title || file.name.replace(/\.[^.]+$/, ""), category: item.category, altText: item.alt_text, caption: item.caption, description: item.description },
        actor,
        item.profile_id ?? rowRef.current?.id ?? null,
      );
      setDocument((d) => replaceUrlDeep(d, item.url, replacement.url) as ProfileDocument);
      setDesign((d) => replaceUrlDeep(d, item.url, replacement.url) as ProfileDesign);
      markDirty();
      await deleteProfileMedia(item.id, item.storage_path);
      setMedia((prev) => [replacement, ...prev.filter((m) => m.id !== item.id)]);
      if (mediaEdit?.id === item.id) setMediaEdit(replacement.id ? { ...mediaEdit, id: replacement.id } : null);
      toast.success("Image replaced in the library and in the document. Save or publish to apply.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The image could not be replaced.");
    } finally {
      setReplacingMediaId(null);
    }
  };

  const openPicker: OpenPicker = (pageId, sectionId, blockId, imageIndex) => setPicker({ pageId, sectionId, blockId, imageIndex });

  const applyPickedMedia = (asset: InstitutionalProfileMediaRow) => {
    const target = picker;
    setPicker(null);
    if (!target) return;
    setDocument((d) => ({
      ...d,
      pages: d.pages.map((page) => (page.id !== target.pageId ? page : {
        ...page,
        sections: page.sections.map((section) => (section.id !== target.sectionId ? section : {
          ...section,
          blocks: section.blocks.map((block) => {
            if (block.id !== target.blockId) return block;
            if (block.type === "image") {
              return {
                ...block,
                url: asset.url,
                alt: block.alt || asset.alt_text || asset.title,
                caption: block.caption || asset.caption || "",
                description: block.description || asset.description || "",
              };
            }
            if (block.type === "gallery") {
              const image = {
                id: profileId("image"),
                url: asset.url,
                alt: asset.alt_text || asset.title,
                caption: asset.caption || "",
                fit: "cover" as const,
                positionX: asset.focal_x ?? 50,
                positionY: asset.focal_y ?? 50,
                zoom: asset.zoom ?? 100,
              };
              const images = [...block.images];
              if (typeof target.imageIndex === "number") {
                if (target.imageIndex >= images.length) images.push(image);
                else images[target.imageIndex] = { ...images[target.imageIndex], ...image, id: images[target.imageIndex].id };
              } else {
                images.push(image);
              }
              return { ...block, images };
            }
            return block;
          }),
        })),
      })),
    }));
    markDirty();
    toast.success("Image added to the document. Adjust the crop and caption in the block settings.");
  };

  const uploadBrandingAsset = async (file: File, kind: "logo" | "cover" | "ambassador") => {
    if (!actor.id) {
      toast.error("Your session has expired. Sign in again to upload media.");
      return;
    }
    setBusyAsset(kind);
    try {
      const uploaded = await uploadProfileMedia(
        file,
        { category: kind === "logo" ? "Logo" : kind === "cover" ? "Background" : "Leadership portrait", title: kind === "logo" ? "Institutional logo" : kind === "cover" ? "Cover background" : "Cover ambassador" },
        actor,
        rowRef.current?.id ?? null,
      );
      setMedia((prev) => [uploaded, ...prev]);
      if (kind === "logo") setDesign((d) => ({ ...d, logoUrl: uploaded.url }));
      else if (kind === "cover") setDesign((d) => ({ ...d, cover: { ...d.cover, backgroundImage: uploaded.url } }));
      else setDocument((d) => ({ ...d, meta: { ...d.meta, ambassadorImage: uploaded.url } }));
      markDirty();
      toast.success(kind === "logo" ? "Logo uploaded. It is saved with the draft." : kind === "cover" ? "Cover photograph uploaded. It is saved with the draft." : "Ambassador photograph uploaded. It is saved with the draft.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The image could not be uploaded.");
    } finally {
      setBusyAsset(null);
    }
  };

  // ── Publishing workflow ───────────────────────────────────────────────────────
  const saveIfDirty = async (): Promise<InstitutionalProfileRow | null> => {
    const current = rowRef.current;
    if (!current) return null;
    if (!dirtyRef.current) return current;
    return persistDraft({ manual: false });
  };

  const liveRow = (base: InstitutionalProfileRow): InstitutionalProfileRow => ({ ...base, title, document, design, settings });

  const mergeWorkflowRow = (next: InstitutionalProfileRow) => {
    setRow((prev) => {
      const merged = liveRow({ ...(prev ?? next), ...next });
      rowRef.current = merged;
      return merged;
    });
  };

  const toggleApproval = async (required: boolean) => {
    if (!row) return;
    setWorkflowBusy("approval");
    try {
      const saved = await saveIfDirty();
      if (!saved) throw new Error("Save the draft before changing the approval setting.");
      await setProfileApprovalRequired(saved.id, required, actor);
      const clearedPending = !required && saved.status === "pending_approval";
      mergeWorkflowRow({ ...saved, approval_required: required, status: clearedPending ? "draft" : saved.status, submitted_at: clearedPending ? null : saved.submitted_at });
      toast.success(required ? "Approval is now required before publishing." : "Approval is no longer required. Administrators can publish directly.");
      await refreshLists(saved.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The approval setting could not be changed.");
    } finally {
      setWorkflowBusy(null);
    }
  };

  const submitForApproval = async () => {
    if (!row) return;
    setWorkflowBusy("submit");
    try {
      const saved = await saveIfDirty();
      if (!saved) throw new Error("Save the draft before submitting for approval.");
      const submitted = await submitProfileForApproval(saved.id, actor);
      mergeWorkflowRow(liveRow({ ...saved, ...submitted }));
      toast.success("Draft submitted for approval. It is not public yet.");
      await refreshLists(submitted.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The draft could not be submitted for approval.");
    } finally {
      setWorkflowBusy(null);
    }
  };

  const refreshAfterWorkflow = async (profileId: string) => {
    const fresh = await loadInstitutionalProfile();
    if (fresh) mergeWorkflowRow(fresh);
    await refreshLists(profileId);
  };

  const doPublish = async () => {
    if (!row) return;
    setWorkflowBusy("publish");
    try {
      const saved = await saveIfDirty();
      if (!saved) throw new Error("Save the draft before publishing.");
      if (saved.approval_required && saved.status === "pending_approval") {
        throw new Error("This draft is waiting for approval. Use Approve & publish instead.");
      }
      if (saved.approval_required) {
        throw new Error("Approval is required. Submit the draft for approval, then approve and publish it.");
      }
      const live = liveRow(saved);
      const version = await publishInstitutionalProfile(live, actor, versionLabel);
      setVersionLabel("");
      mergeWorkflowRow({ ...live, status: "published", published_version_id: version.id, published_at: version.published_at, has_unpublished_changes: false, submitted_at: null });
      toast.success(`Version ${version.version_number} published. The public page and downloads now use this version.`);
      await refreshAfterWorkflow(saved.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The profile could not be published.");
    } finally {
      setWorkflowBusy(null);
    }
  };

  const approveAndPublish = async () => {
    if (!row) return;
    setWorkflowBusy("approve");
    try {
      const saved = await saveIfDirty();
      if (!saved) throw new Error("Save the draft before approving.");
      if (saved.status !== "pending_approval") throw new Error("Submit the draft for approval before approving it.");
      const live = liveRow(saved);
      const version = await approveAndPublishProfile(live, actor, versionLabel);
      setVersionLabel("");
      mergeWorkflowRow({ ...live, status: "published", published_version_id: version.id, published_at: version.published_at, has_unpublished_changes: false, submitted_at: null });
      toast.success(`Approved and published as version ${version.version_number}.`);
      await refreshAfterWorkflow(saved.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The profile could not be approved and published.");
    } finally {
      setWorkflowBusy(null);
    }
  };

  const doUnpublish = async () => {
    if (!row) return;
    if (!window.confirm("Unpublish the Institutional Profile? Visitors will not see the profile or downloads until you publish again.")) return;
    setWorkflowBusy("unpublish");
    try {
      const saved = await saveIfDirty();
      if (!saved) throw new Error("Save the draft before unpublishing.");
      await unpublishInstitutionalProfile(saved.id, actor);
      mergeWorkflowRow({ ...saved, status: "unpublished" });
      toast.success("The profile is now unpublished and hidden from the public.");
      await refreshAfterWorkflow(saved.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The profile could not be unpublished.");
    } finally {
      setWorkflowBusy(null);
    }
  };

  const restoreVersion = async (version: InstitutionalProfileVersionRow) => {
    if (!row) return;
    if (!window.confirm(`Restore version ${version.version_number} as the working draft? The live public profile stays unchanged until you publish.`)) return;
    setWorkflowBusy(`restore-${version.id}`);
    try {
      const restored = await restoreProfileVersionAsDraft(rowRef.current ?? row, version, actor);
      applyRow(restored);
      toast.success(`Version ${version.version_number} restored to the draft. Preview it, then publish to make it live.`);
      await refreshLists(restored.id);
      setTab("content");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The version could not be restored.");
    } finally {
      setWorkflowBusy(null);
    }
  };

  // ── Exports ───────────────────────────────────────────────────────────────────
  const exportDesign = useMemo(() => ({ ...design, orientation: exportOrientation }), [design, exportOrientation]);
  const exportBundle = useMemo(() => ({ profileId: row?.id, title, document, design: exportDesign, settings }), [row?.id, title, document, exportDesign, settings]);

  const runExport = async (formatKind: "pdf" | "docx", target: ProfileDesign["orientation"] = exportOrientation) => {
    setExportBusy(formatKind);
    try {
      const context = { profileId: row?.id, source: "admin" as const, actor, orientation: target };
      const result = formatKind === "pdf"
        ? await downloadProfilePdf(exportBundle, context)
        : await downloadProfileDocx(exportBundle, context);
      toast.success(`${result.fileName} downloaded (${fileSize(result.size)}).`);
      if (row) window.setTimeout(() => { void refreshLists(row.id); }, 900);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `The ${formatKind.toUpperCase()} could not be generated.`);
    } finally {
      setExportBusy(null);
    }
  };

  const runPrint = () => {
    setExportBusy("print");
    if (!window.document.getElementById("aoh-ip-admin-preview")) {
      setTab("preview");
      window.setTimeout(() => {
        const ok = printProfileElement("aoh-ip-admin-preview", `${document.meta.institutionName} — ${document.meta.title}`);
        if (!ok) toast.error("Allow pop-ups in your browser to print the profile.");
        window.setTimeout(() => setExportBusy(null), 600);
      }, 650);
      return;
    }
    const ok = printProfileElement("aoh-ip-admin-preview", `${document.meta.institutionName} — ${document.meta.title}`);
    if (!ok) toast.error("Allow pop-ups in your browser to print the profile.");
    window.setTimeout(() => setExportBusy(null), 600);
  };

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return media.filter((m) => {
      if (mediaCategory !== "All" && m.category !== mediaCategory) return false;
      if (!q) return true;
      return [m.title, m.alt_text, m.caption, m.file_name].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [media, mediaCategory, mediaSearch]);

  const visibleSectionCount = document.pages.reduce((sum, p) => sum + (p.hidden ? 0 : p.sections.filter((s) => s.visible).length), 0);
  const totalBlocks = document.pages.reduce((sum, p) => sum + p.sections.reduce((n, s) => n + s.blocks.length, 0), 0);
  const currentVersion = versions.find((v) => v.is_current) ?? versions[0] ?? null;
  const activeTab = TABS.find((t) => t.id === tab) ?? TABS[0];

  if (loading) {
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        <p className="text-sm">Loading the Institutional Profile Manager…</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Publishing workspace</p>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900 sm:text-xl">Institutional Profile Manager</h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">{activeTab.hint} · Edit the profile, preview it, then publish to update the public page and downloads.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {row ? (
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLE[row.status]}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" /> {STATUS_LABEL[row.status]}
                {row.has_unpublished_changes ? " · unpublished changes" : ""}
              </span>
            ) : null}
            <span className="text-[11px] text-slate-500" aria-live="polite">
              {saving ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</span>
              ) : dirty ? (
                <span className="inline-flex items-center gap-1.5 text-amber-700"><Clock3 className="h-3.5 w-3.5" /> Unsaved changes · auto-save in 2s</span>
              ) : lastSavedAt ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> All changes saved {format(lastSavedAt, "HH:mm:ss")}</span>
              ) : row ? (
                "No changes yet"
              ) : null}
            </span>
            {row ? (
              <button type="button" onClick={() => void manualSave()} disabled={saving || !dirty} className={primaryBtn} title="Save draft (manual save)">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save draft
              </button>
            ) : null}
          </div>
        </div>

        <nav className="mt-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="Institutional Profile Manager sections">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${active ? "border-emerald-700 bg-emerald-700 text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-800"}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> {loadError}</span>
          <button type="button" className={btnCls} onClick={() => window.location.reload()}><RefreshCw className="h-3.5 w-3.5" /> Reload</button>
        </div>
      ) : null}

      {/* Profile Overview */}
      {tab === "overview" ? (
        <div className="space-y-4">
          {!row ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-10">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><FileText className="h-7 w-7" /></span>
              <h3 className="mt-4 text-lg font-bold text-slate-900">Create the AFRICA OF HOPE Institutional Profile</h3>
              <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Start with 24 editable sections, the official brand colours and five professional templates. Everything is saved as a private draft in the database. The public page stays empty until you publish.
              </p>
              <button type="button" onClick={() => void createProfile()} disabled={creating} className={`${primaryBtn} mt-5 h-11 px-5`}>
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create institutional profile
              </button>
              {creating ? <p className="mt-2 text-xs text-slate-500">Building the starter draft…</p> : null}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <button type="button" onClick={() => setTab("publish")} className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</p>
                  <p className="mt-2 text-lg font-bold text-slate-900">{STATUS_LABEL[row.status]}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{row.published_at ? `Last published ${fmtDate(row.published_at)}` : "Not published yet"}</p>
                </button>
                <button type="button" onClick={() => setTab("sections")} className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Document</p>
                  <p className="mt-2 text-lg font-bold text-slate-900">{document.pages.length} pages</p>
                  <p className="mt-1 text-[11px] text-slate-500">{visibleSectionCount} visible sections · {totalBlocks} blocks</p>
                </button>
                <button type="button" onClick={() => setTab("media")} className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Media library</p>
                  <p className="mt-2 text-lg font-bold text-slate-900">{media.length} items</p>
                  <p className="mt-1 text-[11px] text-slate-500">Stored in Supabase Storage</p>
                </button>
                <button type="button" onClick={() => setTab("publish")} className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Published versions</p>
                  <p className="mt-2 text-lg font-bold text-slate-900">{versions.length}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{currentVersion ? `Current: version ${currentVersion.version_number}` : "No version yet"}</p>
                </button>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <h3 className="text-sm font-bold text-slate-900">Publishing workflow</h3>
                  <ol className="mt-3 space-y-2">
                    {[
                      { label: "DRAFT", detail: "Edit content, media, pages and design. Auto-save keeps your work.", done: !dirty && Boolean(row), action: () => setTab("content") },
                      { label: "PREVIEW", detail: "Review the complete document with the table of contents, headers and page numbers.", done: versions.length > 0 || row.status === "published", action: () => setTab("preview") },
                      { label: "APPROVAL (if enabled)", detail: row.approval_required ? "Approval is required before publishing." : "Approval is switched off for this profile.", done: !row.approval_required || row.status === "published", action: () => setTab("publish") },
                      { label: "PUBLISH", detail: "Create a published version for the public page, PDF and DOCX downloads.", done: row.status === "published" && !row.has_unpublished_changes && !dirty, action: () => setTab("publish") },
                    ].map((step, index) => (
                      <li key={step.label}>
                        <button type="button" onClick={step.action} className="flex w-full items-start gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40">
                          <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${step.done ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600"}`}>
                            {step.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : index + 1}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold tracking-wide text-slate-900">{step.label}</span>
                            <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{step.detail}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setTab("content")} className={primaryBtn}><FileText className="h-4 w-4" /> Edit content</button>
                    <button type="button" onClick={() => setTab("designer")} className={btnCls}><PenTool className="h-3.5 w-3.5" /> Visual designer</button>
                    <button type="button" onClick={() => setTab("preview")} className={btnCls}><Eye className="h-3.5 w-3.5" /> Preview complete document</button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">Public page</h3>
                      <a href="/institutional-profile" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                        Open /institutional-profile <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-600">
                      {row.status === "published" && currentVersion
                        ? `Visitors currently see version ${currentVersion.version_number}${row.has_unpublished_changes ? ". Your saved draft changes are not public until you publish." : "."}`
                        : row.status === "unpublished"
                          ? "The profile is unpublished. Visitors see a short notice and cannot download files."
                          : row.status === "pending_approval"
                            ? "This draft is waiting for approval. Nothing is public yet."
                            : "Nothing is public yet. Publish the draft to activate the public page and downloads."}
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-slate-50 px-2.5 py-2"><span className="block text-slate-500">Last saved</span><span className="font-semibold text-slate-800">{fmtDate(row.updated_at)}</span></div>
                      <div className="rounded-lg bg-slate-50 px-2.5 py-2"><span className="block text-slate-500">Approval</span><span className="font-semibold text-slate-800">{row.approval_required ? "Required" : "Not required"}</span></div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
                    <ul className="mt-2 space-y-1.5">
                      {history.slice(0, 5).map((entry) => (
                        <li key={entry.id} className="flex items-start justify-between gap-3 text-[11px]">
                          <span className="text-slate-700">{ACTION_LABEL[entry.action] || entry.action}{entry.version_number ? ` (v${entry.version_number})` : ""}<span className="text-slate-400"> · {entry.actor_name || "System"}</span></span>
                          <span className="shrink-0 text-slate-400">{fmtDate(entry.created_at)}</span>
                        </li>
                      ))}
                      {!history.length ? <li className="text-[11px] text-slate-500">No activity recorded yet.</li> : null}
                    </ul>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}

      {!row && tab !== "overview" && tab !== "media" ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">Create the institutional profile first</p>
          <p className="mt-1 text-xs text-slate-500">Open Profile Overview to create the starter draft, then return to this tab.</p>
          <button type="button" onClick={() => setTab("overview")} className={`${primaryBtn} mt-4`}>Go to Profile Overview</button>
        </div>
      ) : null}

      {row && tab === "content" ? (
        <ContentEditor doc={document} setDoc={setDocument} markDirty={markDirty} openPicker={openPicker} activePageId={activePageId} setActivePageId={setActivePageId} />
      ) : null}

      {row && tab === "designer" ? (
        <PageDesigner doc={document} setDoc={setDocument} design={design} settings={settings} markDirty={markDirty} openPicker={openPicker} activePageId={activePageId} setActivePageId={setActivePageId} />
      ) : null}

      {row && tab === "sections" ? (
        <SectionManager doc={document} setDoc={setDocument} markDirty={markDirty} setActivePageId={setActivePageId} />
      ) : null}

      {row && tab === "branding" ? (
        <BrandingEditor
          design={design}
          setDesign={setDesign}
          markDirty={markDirty}
          onUploadLogo={(file) => void uploadBrandingAsset(file, "logo")}
          onPickCover={(file) => void uploadBrandingAsset(file, "cover")}
          busyAsset={busyAsset}
          meta={document.meta}
          onMetaChange={(field, value) => { setDocument((d) => ({ ...d, meta: { ...d.meta, [field]: value } })); markDirty(); }}
          onPickAmbassador={(file) => void uploadBrandingAsset(file, "ambassador")}
        />
      ) : null}

      {/* Image & Media Library */}
      {tab === "media" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Image & Media Library</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">Upload institutional photographs, leadership portraits, programme photos, logos, illustrations and banners. Supported: JPG, JPEG, PNG, WEBP, GIF and safe SVG.</p>
              </div>
              <label className={`${primaryBtn} cursor-pointer`}>
                {pickerBusy || uploadStatus ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />} {pickerBusy || uploadStatus ? "Uploading…" : "Upload images"}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" multiple className="hidden" disabled={pickerBusy} onChange={(e) => { if (e.target.files?.length) void handleUploadPick(e.target.files); e.target.value = ""; }} />
              </label>
            </div>
            {uploadStatus ? <p className="mt-2 text-xs font-medium text-emerald-700" aria-live="polite">{uploadStatus}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <select className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs" value={mediaCategory} onChange={(e) => setMediaCategory(e.target.value)}>
                <option value="All">All categories</option>
                {PROFILE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input className="h-9 min-w-[180px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs" placeholder="Search by title, caption or file name…" value={mediaSearch} onChange={(e) => setMediaSearch(e.target.value)} />
              <span className="inline-flex h-9 items-center rounded-lg bg-slate-50 px-3 text-[11px] font-semibold text-slate-600">{filteredMedia.length} of {media.length} items</span>
            </div>
          </div>

          {!filteredMedia.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Images className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">No images in this view</p>
              <p className="mt-1 text-xs text-slate-500">Upload new photographs or change the search and category filters.</p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredMedia.map((item) => {
                const uses = countMediaUsage(document, item.url) + countMediaUsage(design, item.url);
                const editing = mediaEdit?.id === item.id;
                return (
                  <div key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <div className="relative aspect-[4/3] bg-slate-100">
                      <img src={item.url} alt={item.alt_text || item.title} loading="lazy" className="h-full w-full object-cover" />
                      <span className="absolute left-2 top-2 rounded-full bg-slate-950/70 px-2 py-0.5 text-[10px] font-semibold text-white">{item.category}</span>
                      {uses > 0 ? <span className="absolute right-2 top-2 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">Used {uses}×</span> : null}
                    </div>
                    <div className="space-y-2 p-3">
                      <div>
                        <p className="truncate text-xs font-bold text-slate-900">{item.title || item.file_name}</p>
                        <p className="truncate text-[10px] text-slate-500">{item.file_name} · {item.width}×{item.height} · {fileSize(item.size_bytes)}</p>
                      </div>
                      {editing && mediaEdit ? (
                        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5">
                          <label className="block"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Title</span><input className={inputCls} value={mediaEdit.title} onChange={(e) => setMediaEdit({ ...mediaEdit, title: e.target.value })} /></label>
                          <label className="block"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Category</span>
                            <select className={inputCls} value={mediaEdit.category} onChange={(e) => setMediaEdit({ ...mediaEdit, category: e.target.value })}>
                              {PROFILE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </label>
                          <label className="block"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Alternative text</span><input className={inputCls} value={mediaEdit.alt_text} onChange={(e) => setMediaEdit({ ...mediaEdit, alt_text: e.target.value })} /></label>
                          <label className="block"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Caption</span><input className={inputCls} value={mediaEdit.caption} onChange={(e) => setMediaEdit({ ...mediaEdit, caption: e.target.value })} /></label>
                          <label className="block"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Description</span><textarea className="min-h-[56px] w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs" value={mediaEdit.description} onChange={(e) => setMediaEdit({ ...mediaEdit, description: e.target.value })} /></label>
                          <div className="grid grid-cols-3 gap-2">
                            <label><span className="mb-1 block text-[10px] font-semibold text-slate-500">Crop X ({mediaEdit.focal_x}%)</span><input type="range" min={0} max={100} value={mediaEdit.focal_x} onChange={(e) => setMediaEdit({ ...mediaEdit, focal_x: Number(e.target.value) })} className="w-full accent-emerald-700" /></label>
                            <label><span className="mb-1 block text-[10px] font-semibold text-slate-500">Crop Y ({mediaEdit.focal_y}%)</span><input type="range" min={0} max={100} value={mediaEdit.focal_y} onChange={(e) => setMediaEdit({ ...mediaEdit, focal_y: Number(e.target.value) })} className="w-full accent-emerald-700" /></label>
                            <label><span className="mb-1 block text-[10px] font-semibold text-slate-500">Zoom ({mediaEdit.zoom}%)</span><input type="range" min={100} max={220} value={mediaEdit.zoom} onChange={(e) => setMediaEdit({ ...mediaEdit, zoom: Number(e.target.value) })} className="w-full accent-emerald-700" /></label>
                          </div>
                          <div className="flex gap-1.5">
                            <button type="button" className={primaryBtn} onClick={() => void saveMediaEdit()}>Save details</button>
                            <button type="button" className={btnCls} onClick={() => setMediaEdit(null)}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" className={`${btnCls} h-8 px-2`} onClick={() => setMediaEdit({ id: item.id, title: item.title, alt_text: item.alt_text, caption: item.caption, description: item.description, category: item.category, focal_x: item.focal_x, focal_y: item.focal_y, zoom: item.zoom })}>Edit details</button>
                          <label className={`${btnCls} h-8 cursor-pointer px-2`}>
                            {replacingMediaId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {replacingMediaId === item.id ? "Replacing…" : "Replace file"}
                            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" className="hidden" disabled={replacingMediaId === item.id} onChange={(e) => { const f = e.target.files?.[0]; if (f) void replaceMediaFile(item, f); e.target.value = ""; }} />
                          </label>
                          <button type="button" className={`${btnCls} h-8 px-2`} onClick={() => { void navigator.clipboard?.writeText(item.url).then(() => toast.success("Image URL copied.")).catch(() => toast.error("Could not copy the URL.")); }} title="Copy image URL"><Copy className="h-3.5 w-3.5" /></button>
                          <button type="button" className={`${btnCls} h-8 border-rose-200 px-2 text-rose-700 hover:bg-rose-50`} onClick={() => void deleteMediaRow(item)} title="Delete image" aria-label={`Delete ${item.title || item.file_name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Document Preview */}
      {row && tab === "preview" ? (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Complete document preview</h3>
                <p className="mt-1 text-xs text-slate-500">This is the document that will be published. Draft changes are visible only here and in the admin, never on the public page until you publish.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                  {([["portrait", "Portrait"], ["landscape", "Landscape slides"]] as const).map(([value, label]) => (
                    <button key={value} type="button" onClick={() => setExportOrientation(value)} className={`px-2.5 py-1.5 text-[11px] font-semibold ${exportOrientation === value ? "bg-emerald-700 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
                  ))}
                </div>
                <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                  {[70, 85, 100].map((z) => (
                    <button key={z} type="button" onClick={() => setPreviewZoom(z)} className={`px-2.5 py-1.5 text-[11px] font-semibold ${previewZoom === z ? "bg-emerald-700 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{z}%</button>
                  ))}
                </div>
                <button type="button" onClick={() => void runExport("pdf", exportOrientation)} disabled={exportBusy !== null} className={btnCls}>
                  {exportBusy === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {exportOrientation === "landscape" ? "Slides PDF" : "Portrait PDF"}
                </button>
                <button type="button" onClick={() => void runExport("docx", exportOrientation)} disabled={exportBusy !== null} className={btnCls}>
                  {exportBusy === "docx" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />} {exportOrientation === "landscape" ? "Slides DOCX" : "Portrait DOCX"}
                </button>
                <button type="button" onClick={runPrint} disabled={exportBusy !== null} className={btnCls}>
                  {exportBusy === "print" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} Print
                </button>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-[#e7ede8] p-3 sm:p-5">
            <div className="mx-auto" style={{ width: `${previewZoom}%`, minWidth: previewZoom < 100 ? "860px" : "0px" }}>
              <ProfileDocumentView
                id="aoh-ip-admin-preview"
                document={document}
                design={exportDesign}
                settings={settings}
                includeTocPage={settings.includeToc}
                hideCover={settings.includeCover === false}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Publication & Version History */}
      {row && tab === "publish" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Publishing workflow</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">DRAFT → PREVIEW → APPROVAL (if enabled) → PUBLISH. Unpublished changes never appear on the public page.</p>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLE[row.status]}`}>
                <ShieldCheck className="h-3.5 w-3.5" /> {STATUS_LABEL[row.status]}{row.has_unpublished_changes ? " · unpublished changes" : ""}
              </span>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-4">
              {[
                { key: "draft", label: "Draft", done: !dirty && Boolean(row), detail: dirty ? "Unsaved edits" : "Saved privately" },
                { key: "preview", label: "Preview", done: versions.length > 0 || row.status === "published", detail: "Checked in Document Preview" },
                { key: "approval", label: "Approval", done: !row.approval_required || row.status === "published", detail: row.approval_required ? (row.status === "pending_approval" ? "Waiting for approval" : "Required before publish") : "Not required" },
                { key: "publish", label: "Publish", done: row.status === "published" && !row.has_unpublished_changes && !dirty, detail: currentVersion ? `Current version ${currentVersion.version_number}` : "No public version yet" },
              ].map((step, index) => (
                <div key={step.key} className={`rounded-xl border p-3 ${step.done ? "border-emerald-200 bg-emerald-50/70" : "border-slate-200 bg-slate-50/60"}`}>
                  <div className="flex items-center gap-2">
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${step.done ? "bg-emerald-700 text-white" : "bg-slate-200 text-slate-600"}`}>{step.done ? <CheckCircle2 className="h-3 w-3" /> : index + 1}</span>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-800">{step.label}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">{step.detail}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={row.approval_required} disabled={workflowBusy !== null} onChange={(e) => void toggleApproval(e.target.checked)} className="h-4 w-4 accent-emerald-700" />
                Require approval before publishing
              </label>
              <span className="text-[11px] text-slate-500">When enabled, a draft is submitted for approval and an approver publishes it.</span>
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
              <label>
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Version note (optional)</span>
                <input className={inputCls} value={versionLabel} placeholder="e.g. 2027 programme update, corrected governance section" onChange={(e) => setVersionLabel(e.target.value)} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void manualSave()} disabled={saving || !dirty} className={btnCls}>
                  <Save className="h-3.5 w-3.5" /> Save draft
                </button>
                <button type="button" onClick={() => setTab("preview")} className={btnCls}>
                  <Eye className="h-3.5 w-3.5" /> Preview
                </button>
                {row.approval_required && row.status !== "pending_approval" ? (
                  <button type="button" onClick={() => void submitForApproval()} disabled={workflowBusy !== null} className={primaryBtn}>
                    {workflowBusy === "submit" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Submit for approval
                  </button>
                ) : null}
                {row.approval_required && row.status === "pending_approval" ? (
                  <button type="button" onClick={() => void approveAndPublish()} disabled={workflowBusy !== null} className={primaryBtn}>
                    {workflowBusy === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Approve & publish
                  </button>
                ) : null}
                {!row.approval_required && row.status !== "pending_approval" ? (
                  <button type="button" onClick={() => void doPublish()} disabled={workflowBusy !== null} className={primaryBtn}>
                    {workflowBusy === "publish" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />} {row.status === "published" ? "Publish update" : "Publish profile"}
                  </button>
                ) : null}
                {row.status === "published" ? (
                  <button type="button" onClick={() => void doUnpublish()} disabled={workflowBusy !== null} className={dangerBtn}>
                    {workflowBusy === "unpublish" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Unpublish
                  </button>
                ) : null}
              </div>
            </div>
            {row.approval_required && row.status === "published" ? (
              <p className="mt-2 text-[11px] text-slate-500">The live version stays public. To publish an update while approval is required, submit the draft for approval, then approve and publish it.</p>
            ) : null}
            {row.status === "published" && currentVersion ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-950">
                <span>Live version: <strong>v{currentVersion.version_number}</strong> · published {fmtDate(currentVersion.published_at)} by {currentVersion.published_by_name || "Administrator"}</span>
                <a href="/institutional-profile" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline">Open public page <ExternalLink className="h-3 w-3" /></a>
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Version history ({versions.length})</h3>
              <p className="mt-1 text-[11px] text-slate-500">Every publication keeps a snapshot. Restore an older snapshot to the draft, then publish to make it live.</p>
              <div className="mt-3 space-y-2">
                {versions.map((version) => (
                  <div key={version.id} className={`rounded-xl border p-3 ${version.is_current ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
                          Version {version.version_number}
                          {version.is_current ? <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">Current public version</span> : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Archived snapshot</span>}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-slate-600">{version.title}</p>
                        {version.label ? <p className="mt-0.5 text-[11px] italic text-slate-500">“{version.label}”</p> : null}
                        <p className="mt-1 text-[10px] text-slate-500">Published {fmtDate(version.published_at)} · {version.published_by_name || "Administrator"} · {version.document?.pages?.length ?? 0} pages</p>
                      </div>
                      <button type="button" onClick={() => void restoreVersion(version)} disabled={workflowBusy !== null} className={btnCls}>
                        {workflowBusy === `restore-${version.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />} Restore as draft
                      </button>
                    </div>
                  </div>
                ))}
                {!versions.length ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">No published versions yet. Publish the draft to create version 1.</div>
                ) : null}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Publication history</h3>
              <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
                {history.map((entry) => (
                  <div key={entry.id} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-semibold text-slate-800">{ACTION_LABEL[entry.action] || entry.action}{entry.version_number ? ` · version ${entry.version_number}` : ""}</p>
                      <span className="shrink-0 text-[10px] text-slate-400">{fmtDate(entry.created_at)}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">By {entry.actor_name || "Administrator"}{entry.details && typeof entry.details.pages === "number" ? ` · ${entry.details.pages} pages` : ""}</p>
                  </div>
                ))}
                {!history.length ? <p className="text-xs text-slate-500">No history recorded yet.</p> : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Download & Export Settings */}
      {row && tab === "export" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">Download & Export Settings</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">Exports use the current document, images and design. After publishing, the public page downloads are generated from the latest published version.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Download file name (without extension)</span>
                <input className={inputCls} value={settings.fileName} onChange={(e) => { setSettings((s) => ({ ...s, fileName: e.target.value })); markDirty(); }} />
              </label>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[11px] leading-5 text-slate-600">
                <p className="font-semibold text-slate-800">Export behaviour</p>
                <p>PDF: A4 {exportOrientation}, embedded photographs, clickable table of contents, page numbers and headers/footers.</p>
                <p>DOCX: real editable Word document with headings, paragraphs, photographs, tables, org charts and page layout.</p>
                <p>One master profile exports as a portrait document or landscape slides from the same published version.</p>
              </div>
            </div>
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Output layout for download and preview</p>
              <div className="inline-flex overflow-hidden rounded-lg border border-emerald-700/25 bg-white">
                {([["portrait", "Portrait page"], ["landscape", "Landscape slides"]] as const).map(([value, label]) => (
                  <button key={value} type="button" onClick={() => setExportOrientation(value)} className={`min-h-9 px-3 text-xs font-semibold ${exportOrientation === value ? "bg-emerald-800 text-white" : "text-emerald-900 hover:bg-emerald-50"}`}>{label}</button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-600">This only changes the output layout for download and preview. It does not change the saved master orientation.</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-4">
              {([
                ["includeCover", "Include cover page in exports"],
                ["includeToc", "Include table of contents page"],
                ["includePageNumbers", "Include page numbers"],
                ["includeHeaderFooter", "Include headers and footers"],
              ] as const).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input type="checkbox" checked={Boolean(settings[key])} onChange={(e) => { setSettings((s) => ({ ...s, [key]: e.target.checked })); markDirty(); }} className="h-4 w-4 accent-emerald-700" /> {label}
                </label>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void runExport("pdf", exportOrientation)} disabled={exportBusy !== null} className={primaryBtn}>
                {exportBusy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download {exportOrientation === "landscape" ? "landscape slides" : "portrait"} PDF
              </button>
              <button type="button" onClick={() => void runExport("docx", exportOrientation)} disabled={exportBusy !== null} className={primaryBtn}>
                {exportBusy === "docx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Download editable {exportOrientation === "landscape" ? "landscape slides" : "portrait"} DOCX
              </button>
              <button type="button" onClick={runPrint} disabled={exportBusy !== null} className={btnCls}>
                {exportBusy === "print" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Print profile
              </button>
              <button type="button" onClick={() => void refreshLists(row.id)} className={btnCls}><RefreshCw className="h-3.5 w-3.5" /> Refresh records</button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Draft exports are for review. Publish first so public visitors download the newest version.</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">Recent export records</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Format</th>
                    <th className="py-2 pr-3">File</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Version</th>
                    <th className="py-2 pr-3">By</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {exportsList.map((item) => (
                    <tr key={item.id} className="border-b border-slate-100 text-slate-700">
                      <td className="py-2 pr-3 font-semibold uppercase text-emerald-800">{item.format}</td>
                      <td className="max-w-[220px] truncate py-2 pr-3">{item.file_name}</td>
                      <td className="py-2 pr-3">{fileSize(item.size_bytes)}</td>
                      <td className="py-2 pr-3">{item.version_number ? `v${item.version_number}` : "Draft"}</td>
                      <td className="py-2 pr-3">{item.actor_name || (item.source === "public" ? "Public visitor" : "Administrator")}</td>
                      <td className="py-2">{fmtDate(item.created_at)}</td>
                    </tr>
                  ))}
                  {!exportsList.length ? (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-500">No exports recorded yet. Generated PDF and DOCX files appear here.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {picker ? (
        <MediaPicker
          media={media}
          busy={pickerBusy}
          onUpload={(files) => void handleUploadPick(files, (rows) => { if (rows[0]) applyPickedMedia(rows[0]); })}
          onChoose={applyPickedMedia}
          onClose={() => setPicker(null)}
        />
      ) : null}
      {picker && pickerBusy && uploadStatus ? (
        <div className="fixed bottom-4 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-slate-950 px-4 py-2 text-xs font-medium text-white shadow-xl">{uploadStatus}</div>
      ) : null}
    </div>
  );
}

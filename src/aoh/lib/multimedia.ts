import type { LearningUnit, LessonType, TrainingMaterial } from "./academics";
import type { LearningMemory } from "./learningMemory";

export type MediaKind = "video" | "image" | "audio" | "document" | "flipbook" | "epub" | "word" | "presentation" | "interactive" | "link" | "unsupported";

export type DocumentFormat = "pdf" | "epub" | "pptx" | "docx" | "spreadsheet" | "legacy-office" | "csv" | "text" | "unsupported";

/** Reading position saved for one attached resource. */
export interface MaterialReaderState {
  currentPage?: number;
  bookmarks?: number[];
  epubCfi?: string;
  epubProgress?: number;
  slideIndex?: number;
  imageIndex?: number;
  positionSeconds?: number;
}

export interface ViewerState {
  notes?: string;
  bookmarks?: number[];
  currentPage?: number;
  imageIndex?: number;
  endReached?: boolean;
  /** Last reading position (EPUB CFI) so an e-book reopens where the student stopped. */
  epubCfi?: string;
  /** Completion percentage of the e-book, 0–100. */
  epubProgress?: number;
  /** Last presentation slide (0-based). */
  slideIndex?: number;
  /** Last video/audio playback position in seconds. */
  positionSeconds?: number;
  /** Per-material reading positions so a lesson with several books keeps each one. */
  byMaterial?: Record<string, MaterialReaderState>;
}

export const LESSON_TYPE_LABEL: Record<LessonType, string> = {
  mixed: "Multimedia lesson",
  video: "Video lesson",
  image: "Image lesson",
  document: "Document lesson",
  flipbook: "Digital manual",
  audio: "Audio lesson",
  text: "Reading lesson",
};

export function formatBytesLabel(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function extensionOf(value?: string | null): string {
  const clean = (value ?? "").split(/[?#]/)[0];
  const last = clean.split("/").pop() ?? "";
  return last.includes(".") ? (last.split(".").pop() ?? "").toLowerCase() : "";
}

export function embedUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtube.com")) {
      if (parsed.pathname.startsWith("/embed/")) return url;
      const id = parsed.searchParams.get("v") ?? (parsed.pathname.startsWith("/shorts/") ? parsed.pathname.split("/")[2] : null);
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (parsed.hostname === "youtu.be") {
      const id = parsed.pathname.split("/")[1];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (parsed.hostname.includes("vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      return id ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

const OFFICE_EXT = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"]);
const SPREADSHEET_EXT = new Set(["xls", "xlsx"]);
const LEGACY_OFFICE_EXT = new Set(["doc", "ppt"]);
const TEXT_EXT = new Set(["txt", "csv", "md", "vtt", "json"]);
const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "webp", "gif", "svg", "bmp", "avif"]);
const VIDEO_EXT = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);
const AUDIO_EXT = new Set(["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"]);
const EPUB_EXT = new Set(["epub"]);

export function isEpubMaterial(mat: TrainingMaterial): boolean {
  const mime = (mat.mime_type ?? "").toLowerCase();
  const type = (mat.material_type ?? "").toLowerCase();
  const ext = extensionOf(mat.file_name ?? mat.file_path ?? mat.external_url);
  return mime === "application/epub+zip" || EPUB_EXT.has(ext) || type === "epub" || type === "ebook";
}

export function isInteractiveMaterial(mat: TrainingMaterial): boolean {
  const type = (mat.material_type ?? "").toLowerCase();
  const meta = (mat.metadata ?? {}) as Record<string, unknown>;
  return type === "interactive" || type === "h5p" || Boolean(meta.activity);
}

export function isPdfMaterial(mat: TrainingMaterial): boolean {
  const mime = (mat.mime_type ?? "").toLowerCase();
  const type = (mat.material_type ?? "").toLowerCase();
  const ext = extensionOf(mat.file_name ?? mat.file_path ?? mat.external_url);
  return mime === "application/pdf" || ext === "pdf" || type.includes("pdf");
}

export function isWordMaterial(mat: TrainingMaterial): boolean {
  const mime = (mat.mime_type ?? "").toLowerCase();
  const type = (mat.material_type ?? "").toLowerCase();
  const ext = extensionOf(mat.file_name ?? mat.file_path ?? mat.external_url);
  return mime.includes("wordprocessingml") || ext === "docx" || type === "word";
}

export function isPresentationMaterial(mat: TrainingMaterial): boolean {
  const mime = (mat.mime_type ?? "").toLowerCase();
  const type = (mat.material_type ?? "").toLowerCase();
  const ext = extensionOf(mat.file_name ?? mat.file_path ?? mat.external_url);
  return mime.includes("presentationml") || ext === "pptx" || type === "presentation" || type === "pptx";
}

/** Identifies the built-in reader that should open a document. */
export function documentFormat(mime?: string | null, fileName?: string | null, src?: string | null): DocumentFormat {
  const lowerMime = (mime ?? "").toLowerCase();
  const ext = extensionOf(fileName) || extensionOf(src);
  if (lowerMime === "application/pdf" || lowerMime.includes("pdf") || ext === "pdf") return "pdf";
  if (lowerMime === "application/epub+zip" || lowerMime.includes("epub") || EPUB_EXT.has(ext)) return "epub";
  if (lowerMime.includes("presentationml") || ext === "pptx") return "pptx";
  if (lowerMime.includes("wordprocessingml") || ext === "docx") return "docx";
  if (lowerMime.includes("spreadsheet") || lowerMime.includes("ms-excel") || lowerMime === "text/csv" || ext === "csv") return "csv";
  if (SPREADSHEET_EXT.has(ext)) return "spreadsheet";
  if (lowerMime === "application/msword" || lowerMime === "application/vnd.ms-powerpoint" || LEGACY_OFFICE_EXT.has(ext)) return "legacy-office";
  if (lowerMime.startsWith("text/") || (TEXT_EXT.has(ext) && ext !== "csv")) return "text";
  return "unsupported";
}

export function preferFlipbook(mat: TrainingMaterial, lessonType?: LessonType | null): boolean {
  const meta = (mat.metadata ?? {}) as Record<string, unknown>;
  if (meta.viewer === "flipbook" || meta.flipbook === true || meta.digitalManual === true) return true;
  const type = (mat.material_type ?? "").toLowerCase();
  if (type.includes("flipbook") || type.includes("manual") || type.includes("textbook")) return true;
  return lessonType === "flipbook" && isPdfMaterial(mat);
}

export function materialKind(mat: TrainingMaterial, lessonType?: LessonType | null): MediaKind {
  const mime = (mat.mime_type ?? "").toLowerCase();
  const type = (mat.material_type ?? "").toLowerCase();
  const fileRef = mat.file_name ?? mat.file_path ?? mat.external_url ?? "";
  const ext = extensionOf(fileRef);
  const url = mat.external_url ?? "";

  if (isInteractiveMaterial(mat)) return "interactive";
  if (embedUrl(url)) return "video";
  if (isEpubMaterial(mat)) return "epub";
  if (mime.startsWith("video/") || VIDEO_EXT.has(ext) || type.includes("video")) return "video";
  if (mime.startsWith("audio/") || AUDIO_EXT.has(ext) || type.includes("audio")) return "audio";
  if (mime.startsWith("image/") || IMAGE_EXT.has(ext) || type.includes("image") || type.includes("photo")) return "image";
  if (isPdfMaterial(mat)) return preferFlipbook(mat, lessonType) ? "flipbook" : "document";
  if (isPresentationMaterial(mat) || mime.includes("presentationml") || type === "presentation" || type === "pptx") return "presentation";
  if (isWordMaterial(mat) || mime.includes("wordprocessingml") || type === "word") return "word";
  if (mime === "text/csv" || ext === "csv" || mime === "text/plain" || TEXT_EXT.has(ext)) return "document";
  if (OFFICE_EXT.has(ext) || /word|excel|powerpoint|spreadsheet|presentation|officedocument|msword|ms-excel|ms-powerpoint/.test(mime) || type.includes("document") || type.includes("office")) return "document";
  if (!mat.file_path && url) return "link";
  return "unsupported";
}

export function materialTypeForUpload(mime: string, name: string): string {
  const kind = materialKind({ mime_type: mime, material_type: "", file_name: name } as TrainingMaterial);
  if (kind === "video") return "video";
  if (kind === "audio") return "audio";
  if (kind === "image") return "image";
  if (kind === "flipbook") return "flipbook";
  if (kind === "epub") return "epub";
  if (kind === "word") return "word";
  if (kind === "presentation") return "presentation";
  if (kind === "interactive") return "interactive";
  if (kind === "link") return "link";
  if (mime === "application/pdf" || extensionOf(name) === "pdf") return "pdf";
  if (kind === "document") return "document";
  return "file";
}

export function materialIconLabel(kind: MediaKind): string {
  return {
    video: "Video",
    image: "Image",
    audio: "Audio",
    document: "Document",
    flipbook: "Digital manual",
    epub: "E-book",
    word: "Word document",
    presentation: "Presentation",
    interactive: "Interactive activity",
    link: "Web link",
    unsupported: "File",
  }[kind];
}

export function materialFileName(mat: TrainingMaterial): string {
  if (mat.file_name) return mat.file_name;
  const ref = mat.file_path ?? mat.external_url ?? "";
  const last = ref.split(/[?#]/)[0].split("/").pop() ?? "";
  return last || mat.title;
}

export function readViewerState(memory?: LearningMemory | null): ViewerState {
  const raw = memory?.viewer_state;
  return raw && typeof raw === "object" ? (raw as ViewerState) : {};
}

export function compareUnits(a: LearningUnit, b: LearningUnit): number {
  if (a.position !== b.position) return a.position - b.position;
  return (a.title ?? "").localeCompare(b.title ?? "");
}

export interface UnitNode {
  unit: LearningUnit;
  children: UnitNode[];
  rootId: string | null;
}

/** Builds a chapter/module → lesson tree. Orphaned children become roots. */
export function buildUnitTree(units: LearningUnit[]): UnitNode[] {
  const visible = units.filter((u) => !u.archived_at);
  const nodes = new Map<string, UnitNode>();
  for (const unit of visible) nodes.set(unit.id, { unit, children: [], rootId: unit.parent_id ?? null });
  const roots: UnitNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.unit.parent_id ? nodes.get(node.unit.parent_id) : undefined;
    if (parent && parent.unit.id !== node.unit.id) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNode = (node: UnitNode, ancestor: string | null) => {
    node.rootId = ancestor;
    node.children.sort((a, b) => compareUnits(a.unit, b.unit));
    for (const child of node.children) sortNode(child, ancestor ?? node.unit.id);
  };
  roots.sort((a, b) => compareUnits(a.unit, b.unit));
  for (const root of roots) sortNode(root, root.unit.id);
  return roots;
}

export interface LeafLesson {
  unit: LearningUnit;
  rootId: string;
  depth: number;
}

/** Leaf lessons in reading order (containers are not lessons). */
export function flattenLeaves(roots: UnitNode[]): LeafLesson[] {
  const out: LeafLesson[] = [];
  const walk = (node: UnitNode, depth: number) => {
    if (node.children.length === 0) {
      out.push({ unit: node.unit, rootId: node.rootId ?? node.unit.id, depth });
      return;
    }
    for (const child of node.children) walk(child, depth + 1);
  };
  for (const root of roots) walk(root, 0);
  return out;
}

/** Lessons in a branch (including the node itself when it is a leaf). */
export function resolveLessonType(unit: LearningUnit, materials: TrainingMaterial[]): LessonType {
  if (unit.lesson_type && unit.lesson_type !== "mixed") return unit.lesson_type;
  const kinds = materials.map((m) => materialKind(m, unit.lesson_type));
  if (kinds.includes("flipbook")) return "flipbook";
  if (kinds.includes("video")) return "video";
  if (kinds.includes("audio")) return "audio";
  if (kinds.includes("image")) return "image";
  if (kinds.includes("document") || kinds.includes("word") || kinds.includes("presentation")) return "document";
  if ((unit.content_body ?? "").trim()) return "text";
  return "mixed";
}

export function parseObjectives(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 30);
}

import { PROFILE_VIEW_CSS } from "@/aoh/components/institutional/ProfileDocumentView";
import { recordProfileExport } from "./institutionalProfile";
import type { ProfileDataBundle, ProfileOrientation } from "./institutionalProfileTypes";

export function saveProfileBytes(bytes: Uint8Array, fileName: string, mime: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return blob.size;
}

export interface ProfileExportContext {
  profileId?: string;
  versionNumber?: number | null;
  source?: "admin" | "public";
  actor?: { id?: string; name?: string } | null;
  /** Output format override: export the same master as portrait or landscape slides. */
  orientation?: ProfileOrientation;
}

/** One master profile, two synchronized layouts: override orientation and file name only. */
function withExportOrientation(bundle: ProfileDataBundle, orientation?: ProfileOrientation): ProfileDataBundle {
  if (!orientation) return bundle;
  const suffix = orientation === "landscape" ? "-Landscape-Slides" : "-Portrait";
  const baseName = (bundle.settings.fileName || "institutional-profile").replace(/[^A-Za-z0-9._-]+/g, "-");
  const fileName = baseName.endsWith(suffix) ? baseName : `${baseName}${suffix}`;
  return {
    ...bundle,
    design: { ...bundle.design, orientation },
    settings: { ...bundle.settings, fileName },
  };
}

export async function downloadProfilePdf(bundle: ProfileDataBundle, meta: ProfileExportContext = {}): Promise<{ fileName: string; size: number }> {
  // Load the PDF library only when a visitor asks for a download.
  const { generateInstitutionalProfilePdf } = await import("./institutionalProfilePdf");
  const result = await generateInstitutionalProfilePdf(withExportOrientation(bundle, meta.orientation));
  const size = saveProfileBytes(result.bytes, result.fileName, "application/pdf");
  if (meta.profileId && meta.source !== "public") {
    void recordProfileExport({
      profileId: meta.profileId,
      versionNumber: meta.versionNumber ?? null,
      format: "pdf",
      fileName: result.fileName,
      sizeBytes: size,
      source: "admin",
      actor: meta.actor ?? null,
    });
  }
  return { fileName: result.fileName, size };
}

export async function downloadProfileDocx(bundle: ProfileDataBundle, meta: ProfileExportContext = {}): Promise<{ fileName: string; size: number }> {
  // Load the Word/ZIP library only when a visitor asks for a download.
  const { generateInstitutionalProfileDocx } = await import("./institutionalProfileDocx");
  const result = await generateInstitutionalProfileDocx(withExportOrientation(bundle, meta.orientation));
  const size = saveProfileBytes(
    result.bytes,
    result.fileName,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  if (meta.profileId && meta.source !== "public") {
    void recordProfileExport({
      profileId: meta.profileId,
      versionNumber: meta.versionNumber ?? null,
      format: "docx",
      fileName: result.fileName,
      sizeBytes: size,
      source: "admin",
      actor: meta.actor ?? null,
    });
  }
  return { fileName: result.fileName, size };
}

/** Opens a print window with the exact rendered preview markup and stylesheet. */
export function printProfileElement(elementId: string, title: string): boolean {
  const node = document.getElementById(elementId);
  if (!node) return false;
  const win = window.open("", "_blank", "width=1180,height=900");
  if (!win) return false;
  const safeTitle = title.replace(/[&<>"]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));
  win.document.write(`<!doctype html><html><head><meta charset="utf-8" /><title>${safeTitle}</title>
<style>${PROFILE_VIEW_CSS}
html,body{margin:0;padding:0;background:#ffffff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{padding:0}
.aoh-ip-doc{gap:0 !important;align-items:stretch !important}
.aoh-ip-page{box-shadow:none !important;border-radius:0 !important}
.aoh-ip-editable{box-shadow:none !important;background:transparent !important}
.aoh-ip-block.is-selected{outline:0 !important}
</style></head><body>${node.outerHTML}</body></html>`);
  win.document.close();
  win.focus();
  win.setTimeout?.(() => win.print(), 500);
  return true;
}

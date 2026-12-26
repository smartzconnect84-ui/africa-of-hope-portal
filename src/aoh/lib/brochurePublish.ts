// Turns the brochure draft from the admin panel into the live PDF.
// If the content changed since the last build, it builds the PDF, uploads it
// to public storage and stores the new links + content fingerprint.

import {
  BROCHURE_DOWNLOAD_NAME,
  brochureFingerprint,
  resolveBrochure,
} from "@/aoh/data/brochureContent";
import type { WebsiteSettings } from "@/aoh/types";
import { prepareBrochureImages } from "./brochureAssets";
import { renderBrochurePdf } from "./brochurePdf";
import { pruneSiteAssets, uploadBrochurePdf } from "./storage";

export interface BrochurePublishResult {
  settings: WebsiteSettings;
  regenerated: boolean;
  pages?: number;
}

export async function prepareBrochureForPublish(draft: WebsiteSettings, programs: import("@/aoh/types").Program[] = []): Promise<BrochurePublishResult> {
  const brochure = resolveBrochure(draft.brochure);
  const fingerprint = brochureFingerprint(brochure);
  if (brochure.downloads.pdfUrl && brochure.downloads.fingerprint === fingerprint) {
    return { settings: { ...draft, brochure }, regenerated: false };
  }
  const images = await prepareBrochureImages(brochure);
  const { bytes, pages } = renderBrochurePdf(brochure, images, programs.filter((p) => p.published !== false));
  const { url, downloadUrl } = await uploadBrochurePdf(bytes, BROCHURE_DOWNLOAD_NAME);
  const previousVersions = Array.isArray(brochure.versions) ? [...brochure.versions] : [];
  if (brochure.downloads.pdfUrl && brochure.downloads.fingerprint && brochure.downloads.fingerprint !== fingerprint) {
    previousVersions.push({
      pdfUrl: brochure.downloads.pdfUrl,
      downloadUrl: brochure.downloads.downloadUrl,
      fingerprint: brochure.downloads.fingerprint,
      publishedAt: brochure.downloads.publishedAt || new Date().toISOString(),
    });
  }
  const nextBrochure = {
    ...brochure,
    downloads: {
      pdfUrl: url,
      downloadUrl,
      fingerprint,
      publishedAt: new Date().toISOString(),
      outdated: false,
    },
    versions: previousVersions,
  };
  return { settings: { ...draft, brochure: nextBrochure }, regenerated: true, pages };
}

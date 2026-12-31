import type {
  Certificate,
  CertificateBranding,
  CertificateSignatory,
  CertificateStatus,
  CertificateType,
  Program,
  User,
  WebsiteSettings,
} from "@/aoh/types";

/** Official brand colours — green primary, gold accents, white paper, charcoal text. */
export const CERT_GREEN = "#16803C";
export const CERT_GREEN_DEEP = "#0F5F2E";
export const CERT_GOLD = "#D4AF37";
export const CERT_GOLD_DEEP = "#A9822A";
export const CERT_INK = "#1C1C1C";
export const CERT_MUTED = "#4B5563";

export const CERTIFICATE_TYPES: CertificateType[] = [
  "Certificate of Completion",
  "Certificate of Achievement",
  "Certificate of Participation",
  "Professional Training Certificate",
  "Certificate of Excellence",
  "Diploma Certificate",
];

/**
 * Only verified institutional details belong here. The website is the published
 * domain; email, phone and address stay blank until an administrator enters the
 * official ones in Certificate settings, and blanks are omitted when printed.
 */
export const DEFAULT_CERTIFICATE_BRANDING: CertificateBranding = {
  institutionName: "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES",
  parentName: "AFRICA OF HOPE, INC.",
  descriptor: "SCHOOL OF PROFESSIONAL STUDIES (ONLINE/ON-SITE)",
  motto: "“We are here to heal, educate and empower”",
  tagline: "",
  presentationLine: "IS PROUDLY PRESENTED TO",
  // Exact wording from the official certificate document. Tokens are optional.
  completionLine:
    "For successfully completing the required or prescribed manuals, curriculum and training modules and assessment and evaluations offered by {institution}.",
  awardingLine: "offered by AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES.",
  dateLabel: "Date of completion",
  serialLabel: "Certificate ID",
  durationLabel: "Course duration",
  awardLabel: "Award classification",
  // Tokens: {verifyUrl} · {email} · {phone} · {website} · {address}
  reportNotice:
    "Report any alteration/fraud to the registrar or verify online using via website: {verifyUrl} • Email: {email} • Tel: {phone}",
  websiteUrl: "https://africaofhopelr.org",
  contactEmail: "admin@africaofhopelr.org",
  contactPhone: "+23-776679963 | 888061379",
  contactAddress: "BoysTown, Lower-Margibi, Republic Of Liberia.",
  verificationBaseUrl: "https://africaofhopelr.org/verify",
  sealCaption: "AFRICA OF HOPE",
  watermarkUrl: "",
  signatories: [
    { id: "director", name: "Emmanuel Barzon", title: "Director of Education", signatureUrl: "" },
    { id: "registrar", name: "Mark G. Gray", title: "Registrar/Business Manager", signatureUrl: "" },
    { id: "ceo", name: "Shedrick K. Nungehn", title: "CEO/Executive Director", signatureUrl: "" },
  ],
};

const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : value === null || value === undefined ? fallback : String(value);

function normalizeSignatory(raw: unknown, fallback: CertificateSignatory): CertificateSignatory {
  if (!raw || typeof raw !== "object") return fallback;
  const row = raw as Record<string, unknown>;
  return {
    id: text(row.id, fallback.id) || fallback.id,
    name: text(row.name),
    title: text(row.title, fallback.title),
    signatureUrl: text(row.signatureUrl),
  };
}

/** Merges saved settings (possibly partial or from an older release) onto the verified defaults. */
export function resolveCertificateBranding(raw: unknown): CertificateBranding {
  const saved = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const merged: CertificateBranding = {
    ...DEFAULT_CERTIFICATE_BRANDING,
    institutionName: text(saved.institutionName, DEFAULT_CERTIFICATE_BRANDING.institutionName),
    parentName: text(saved.parentName, DEFAULT_CERTIFICATE_BRANDING.parentName),
    descriptor: text(saved.descriptor, DEFAULT_CERTIFICATE_BRANDING.descriptor),
    motto: text(saved.motto, DEFAULT_CERTIFICATE_BRANDING.motto),
    tagline: text(saved.tagline, DEFAULT_CERTIFICATE_BRANDING.tagline),
    presentationLine: text(saved.presentationLine, DEFAULT_CERTIFICATE_BRANDING.presentationLine),
    completionLine: text(saved.completionLine, DEFAULT_CERTIFICATE_BRANDING.completionLine),
    awardingLine: text(saved.awardingLine, DEFAULT_CERTIFICATE_BRANDING.awardingLine),
    dateLabel: text(saved.dateLabel, DEFAULT_CERTIFICATE_BRANDING.dateLabel),
    serialLabel: text(saved.serialLabel, DEFAULT_CERTIFICATE_BRANDING.serialLabel),
    durationLabel: text(saved.durationLabel, DEFAULT_CERTIFICATE_BRANDING.durationLabel),
    awardLabel: text(saved.awardLabel, DEFAULT_CERTIFICATE_BRANDING.awardLabel),
    reportNotice: text(saved.reportNotice, DEFAULT_CERTIFICATE_BRANDING.reportNotice),
    websiteUrl: text(saved.websiteUrl, DEFAULT_CERTIFICATE_BRANDING.websiteUrl),
    contactEmail: text(saved.contactEmail),
    contactPhone: text(saved.contactPhone),
    contactAddress: text(saved.contactAddress),
    verificationBaseUrl: text(saved.verificationBaseUrl),
    sealCaption: text(saved.sealCaption, DEFAULT_CERTIFICATE_BRANDING.sealCaption),
    watermarkUrl: text(saved.watermarkUrl),
    signatories: Array.isArray(saved.signatories)
      ? saved.signatories
          .slice(0, 3)
          .map((row, index) =>
            normalizeSignatory(row, DEFAULT_CERTIFICATE_BRANDING.signatories[index] ?? {
              id: `signatory-${index + 1}`,
              name: "",
              title: "",
              signatureUrl: "",
            }),
          )
      : DEFAULT_CERTIFICATE_BRANDING.signatories,
  };
  return merged;
}

/** Reads the branding block from app settings, falling back to the verified defaults. */
export function certificateBrandingFrom(settings: WebsiteSettings | undefined | null): CertificateBranding {
  return resolveCertificateBranding(settings?.certificate);
}

/**
 * Public verification address used by the printed QR code. Always the configured
 * production domain when set, otherwise this site's own /verify page.
 */
export function certificateVerificationBase(branding: CertificateBranding): string {
  const configured = branding.verificationBaseUrl.trim().replace(/\/+$/, "");
  const origin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
  const currentHost = typeof window !== "undefined" ? (window.location?.hostname || "").toLowerCase() : "";
  if (configured) {
    try {
      const host = new URL(configured).hostname.toLowerCase();
      const isOurSite = host === "africaofhopelr.org" || host === "www.africaofhopelr.org" || (currentHost && host === currentHost);
      if (isOurSite) return configured;
    } catch {
      // Ignore a malformed saved address and use this site's own page below.
    }
  }
  // This site is hash-routed, so the built-in fallback must be a hash route —
  // /verify would need a server rewrite on a static host and would land on Home.
  return `${origin}/#/verify`;
}

/** Deep link to one certificate's public verification result. */
export function certificateVerificationUrl(serial: string, branding: CertificateBranding): string {
  const base = certificateVerificationBase(branding);
  const separator = base.includes("?") ? "&" : base.includes("#") && !base.includes("?") ? "?" : "?";
  return `${base}${separator}serial=${encodeURIComponent(serial)}`;
}

export function formatCertificateDate(value: string | undefined | null, fallback = ""): string {
  const raw = (value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fallback || (value ?? "");
  const date = new Date(`${raw}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function programmeDuration(program: Pick<Program, "durationWeeks"> | undefined | null): string {
  const weeks = Number(program?.durationWeeks ?? 0);
  if (!Number.isFinite(weeks) || weeks <= 0) return "";
  return `${weeks} ${weeks === 1 ? "week" : "weeks"}`;
}

/** Fills {token} placeholders from a value map and tidies the spacing. */
export function fillCertificateTokens(template: string, tokens: Record<string, string>): string {
  return String(template || "")
    .replace(/\{(\w+)\}/g, (_, key: string) => tokens[key] ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

/**
 * The award name printed on the certificate. It follows the course being issued:
 * the programme's own certification when it is specific (for example
 * "Certificate in Professional Graphics" or "Diploma in Audio Ads Production"),
 * otherwise it is built from the selected certificate type and course title.
 */
export function certificateAwardTitle(
  program: Pick<Program, "title" | "certification"> | undefined | null,
  certificateType: string,
): string {
  const title = (program?.title ?? "").trim() || "Professional Studies";
  const cert = (program?.certification ?? "").trim();
  const type = (certificateType || "Certificate of Completion").trim();
  const isDiploma = /diploma/i.test(type) || /diploma/i.test(cert);
  const genericCert = !cert || /^certificate of (completion|achievement|participation|excellence)$/i.test(cert);
  if (isDiploma) {
    if (/^diploma\b/i.test(cert)) return cert;
    if (/^certificate in\b/i.test(cert)) return cert.replace(/^certificate in\b/i, "Diploma in");
    return `Diploma in ${title}`;
  }
  if (/^certificate of completion$/i.test(type)) {
    if (cert && !genericCert) return cert;
    return `Certificate in ${title}`;
  }
  if (/^professional training certificate$/i.test(type)) {
    if (/^(certificate|diploma)\b/i.test(cert)) return cert;
    return `Professional Training Certificate in ${title}`;
  }
  return `${type} in ${title}`;
}

/** Everything the certificate template and PDF renderer need, derived from real records. */
export interface CertificateView {
  serial: string;
  holderName: string;
  holderAccountNumber: string;
  courseTitle: string;
  courseNumber: string;
  certificateType: string;
  /** Title line printed on the certificate; the certificate type unless edited at issue. */
  certificateTitle: string;
  programmeType: string;
  completionDate: string;
  issueDate: string;
  duration: string;
  /** "13 Weeks" style value for the COURSE DURATION field. */
  durationDisplay: string;
  award: string;
  /** Award name generated from the course being issued. */
  awardTitle: string;
  /** Completion sentence generated from the course, duration and certificate type. */
  completionWording: string;
  /** Bottom alteration/fraud notice with the verify link, email and phone filled in. */
  reportNotice: string;
  status: CertificateStatus;
  verificationUrl: string;
  logoUrl: string;
  branding: CertificateBranding;
}

export function certificateViewFor(
  cert: Pick<Certificate, "serial" | "issueDate" | "honors" | "grade" | "status" | "certificateType" | "completionDate" | "overrides">,
  holder: Pick<User, "name" | "accountNumber"> | undefined,
  program: Pick<Program, "title" | "certification" | "durationWeeks" | "courseNumber"> | undefined,
  settings: WebsiteSettings | undefined | null,
): CertificateView {
  const branding = certificateBrandingFrom(settings);
  const overrides = cert.overrides ?? {};
  const edited = (value: string | undefined) => (value ?? "").trim();
  const certificateType = text(cert.certificateType, "Certificate of Completion") || "Certificate of Completion";
  const certificateTitle = edited(overrides.title) || certificateType;
  const certification = (program?.certification ?? "").trim();
  const programmeType =
    certification && certification.toLowerCase() !== certificateType.toLowerCase()
      ? certification.toUpperCase()
      : "PROFESSIONAL TRAINING PROGRAMME";
  const award = [cert.honors, cert.grade ? `Grade ${cert.grade}` : ""].filter(Boolean).join(" · ");
  const courseTitle = (program?.title ?? "").trim() || "Programme not recorded";
  const duration = programmeDuration(program);
  const weeks = Number(program?.durationWeeks ?? 0);
  const autoDuration = Number.isFinite(weeks) && weeks > 0 ? `${weeks} ${weeks === 1 ? "Week" : "Weeks"}` : "";
  const durationDisplay = edited(overrides.duration) || autoDuration;
  const awardTitle = edited(overrides.awardTitle) || certificateAwardTitle(program, certificateType);
  const tokens = {
    course: courseTitle,
    award: awardTitle,
    duration: Number.isFinite(weeks) && weeks > 0 ? `${weeks}-week` : "",
    weeks: duration,
    institution: branding.institutionName,
    parent: branding.parentName,
    type: certificateType,
    honors: cert.honors || "",
  };
  const completionWording =
    (edited(overrides.completionWording) ? fillCertificateTokens(edited(overrides.completionWording), tokens) : "") ||
    fillCertificateTokens(branding.completionLine, tokens) ||
    branding.awardingLine;
  const verificationUrl = certificateVerificationUrl(cert.serial, branding);
  const reportNotice = fillCertificateTokens(branding.reportNotice, {
    verifyUrl: certificateVerificationBase(branding),
    email: branding.contactEmail.trim(),
    phone: branding.contactPhone.trim(),
    website: branding.websiteUrl.trim(),
    address: branding.contactAddress.trim(),
  });
  return {
    serial: cert.serial,
    holderName: edited(overrides.holderName) || (holder?.name ?? "").trim() || "Certificate holder",
    holderAccountNumber: holder?.accountNumber ?? "",
    courseTitle,
    courseNumber: program?.courseNumber ?? "",
    certificateType,
    certificateTitle,
    programmeType,
    completionDate: formatCertificateDate(cert.completionDate ?? cert.issueDate),
    issueDate: formatCertificateDate(cert.issueDate),
    duration,
    durationDisplay,
    award,
    awardTitle,
    completionWording,
    reportNotice,
    status: cert.status,
    verificationUrl,
    logoUrl: settings?.logos?.certificate || settings?.logoUrl || "",
    branding,
  };
}

/** Certificate contact lines, omitting anything an administrator has not verified. */
export function certificateContactLines(branding: CertificateBranding): { label: string; value: string }[] {
  return [
    branding.websiteUrl.trim() ? { label: "Website", value: branding.websiteUrl.trim() } : null,
    branding.contactEmail.trim() ? { label: "Email", value: branding.contactEmail.trim() } : null,
    branding.contactPhone.trim() ? { label: "Telephone", value: branding.contactPhone.trim() } : null,
    branding.contactAddress.trim() ? { label: "Address", value: branding.contactAddress.trim() } : null,
  ].filter((line): line is { label: string; value: string } => line !== null);
}

/** Fetches an image as a data URL so printed and downloaded certificates keep their logo offline. */
export async function imageAsDataUrl(url: string): Promise<string | null> {
  const src = url.trim();
  if (!src) return null;
  if (src.startsWith("data:")) return src;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const response = await fetch(src, { mode: "cors", signal: controller.signal });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    // A blocked cross-origin fetch is not fatal: the printed design falls back
    // to the typographic lockup and the seal.
    return null;
  }
}

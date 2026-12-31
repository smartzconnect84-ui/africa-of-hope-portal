/**
 * Stable per-course catalogue for crawlable programme detail pages.
 * Uses only established public facts (tracks, fees, schedules, contact)
 * so detail URLs stay accurate even before Supabase rows load.
 */

export interface CourseEntry {
  slug: string;
  title: string;
  track: string;
  blurb: string;
  modes: string[];
  schedule: string;
}

const TITLES: Array<[string, string, string]> = [
  ["computer-studies", "Computer Studies", "Technology"],
  ["tailoring-fashion", "Tailoring and Fashion", "Trades"],
  ["catering-hospitality", "Catering and Hospitality", "Hospitality"],
  ["electrical-installation", "Electrical Installation", "Trades"],
  ["plumbing", "Plumbing", "Trades"],
  ["business-entrepreneurship", "Business and Entrepreneurship", "Business"],
];

const BLURBS: Record<string, string> = {
  "computer-studies":
    "Practical computer skills — typing, office tools, internet and introductory digital skills — with mentor guidance and a verifiable certificate on completion.",
  "tailoring-fashion":
    "Hands-on tailoring and fashion training — measuring, cutting, sewing and finishing garments — with studio practice and a verifiable certificate on completion.",
  "catering-hospitality":
    "Practical catering and hospitality skills — food preparation, service and event support — with hands-on practice and a verifiable certificate on completion.",
  "electrical-installation":
    "Foundational electrical installation skills — wiring basics, safety and maintenance — with supervised practicals and a verifiable certificate on completion.",
  plumbing:
    "Foundational plumbing skills — fittings, installations and repairs — with supervised practicals and a verifiable certificate on completion.",
  "business-entrepreneurship":
    "Business skills for working adults — record-keeping, costing, customer care and starting a small enterprise — with online and on-site study options and a verifiable certificate.",
};

export const COURSE_CATALOGUE: CourseEntry[] = TITLES.map(([slug, title, track]) => ({
  slug,
  title,
  track,
  blurb: BLURBS[slug] ?? "",
  modes: ["Strictly Online Cohort-Based", "Blended Online/On-Site Cohort-Based", "Strictly On-Site Cohort-Based"],
  schedule:
    "Strictly Online Cohort-Based: 2 hours per session, 2 days a week (Mon & Wed, Tue & Thu, or Fri & Sat; Morning 9–11 AM, Afternoon 2–4 PM or Evening 6–8 PM WAT). Blended Online/On-Site: one online day (Mon–Thu) plus compulsory Friday 2:00–4:00 PM on-site. Strictly On-Site Cohort-Based: every Saturday, 10:00 AM – 4:00 PM at the Monrovia or BoysTown Training Site. Self-Paced Learning: any 2 days (Mon–Sat), 2 hours daily (4 hours weekly).",
}));

export function courseEntryForSlug(slug: string): CourseEntry | null {
  const key = (slug || "").trim().toLowerCase();
  return COURSE_CATALOGUE.find((c) => c.slug === key) ?? null;
}

/** Slug for a live programme title, using its id only when the title has no usable words. */
export function programSlug(title: string, id: string): string {
  const slug = (title || id || "course")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "course";
}

export const COURSE_SLUGS = COURSE_CATALOGUE.map((c) => c.slug);

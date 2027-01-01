import type {
  ProfileBlock,
  ProfileDesign,
  ProfileDocument,
  ProfileExportSettings,
  ProfilePage,
  ProfileSection,
} from "@/aoh/lib/institutionalProfileTypes";

/** Starter content for a brand-new profile. Every word is stored in the database
 * after "Create profile" and can be edited, replaced, hidden or deleted. */

export const PROFILE_TEMPLATES = [
  { id: "corporate", label: "Corporate Institutional", hint: "Clean green and gold institutional slide deck." },
  { id: "editorial", label: "Editorial Magazine", hint: "Large editorial headings with photo-led slides." },
  { id: "annual", label: "Professional Annual Report", hint: "Structured report look with clear data slides." },
  { id: "modern", label: "Modern Development Organisation", hint: "Bold modern development sector style." },
  { id: "education", label: "Educational Institutional Profile", hint: "Academic institution slide design." },
] as const;

export const PROFILE_FONTS = [
  { id: "georgia", label: "Georgia (serif)" },
  { id: "times", label: "Times New Roman (serif)" },
  { id: "garamond", label: "Garamond (classic serif)" },
  { id: "helvetica", label: "Helvetica / Arial (sans)" },
  { id: "trebuchet", label: "Trebuchet MS (sans)" },
] as const;

export const PROFILE_CATEGORIES = [
  "General",
  "Leadership portrait",
  "Institutional photograph",
  "Programme photograph",
  "Training activity",
  "Community activity",
  "Logo",
  "Illustration",
  "Banner",
  "Background",
] as const;

export const PROFILE_BLOCK_LABELS: Record<ProfileBlock["type"], string> = {
  heading: "Heading",
  paragraph: "Paragraph",
  list: "List",
  quote: "Quote",
  image: "Photograph",
  gallery: "Image gallery",
  table: "Table",
  chart: "Chart",
  orgchart: "Organisational chart",
  stats: "Statistics",
  contact: "Contact details",
  divider: "Divider",
  spacer: "Spacer",
};

let seq = 0;
export function profileId(prefix: string): string {
  seq += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${random}`;
}

export function defaultProfileDesign(logoUrl = ""): ProfileDesign {
  return {
    template: "corporate",
    orientation: "landscape",
    colors: {
      primary: "#157A2B",
      accent: "#E0B31A",
      dark: "#0A2A16",
      ink: "#1F2937",
      paper: "#FFFFFF",
      muted: "#5B6B62",
    },
    headingFont: "georgia",
    bodyFont: "helvetica",
    bodyFontSize: 11,
    headingScale: 1,
    margins: { top: 10, right: 12, bottom: 10, left: 12 },
    logoUrl: logoUrl || "/logo/aoh-logo.png",
    headerText: "AFRICA OF HOPE, INC.",
    footerText: "www.africaofhopelr.org",
    showHeader: false,
    showFooter: false,
    showPageNumbers: true,
    pageBackground: "#FFFFFF",
    cover: { backgroundImage: "/about/hero-community.webp", overlay: 64, style: "full" },
  };
}

export function defaultProfileExportSettings(): ProfileExportSettings {
  return {
    fileName: "AFRICA-OF-HOPE-Institutional-Profile-Slides",
    includeToc: false,
    includePageNumbers: true,
    includeHeaderFooter: false,
    includeCover: true,
  };
}

const P = (text: string, extra: Partial<Extract<ProfileBlock, { type: "paragraph" }>> = {}): ProfileBlock => ({
  id: profileId("block"),
  type: "paragraph",
  text,
  ...extra,
});
const L = (items: string[], ordered = false): ProfileBlock => ({
  id: profileId("block"),
  type: "list",
  ordered,
  items,
});
const IMG = (
  url: string,
  caption: string,
  extra: Partial<Extract<ProfileBlock, { type: "image" }>> = {},
): ProfileBlock => ({
  id: profileId("image"),
  type: "image",
  url,
  alt: caption,
  caption,
  description: caption,
  fit: "cover",
  positionX: 50,
  positionY: 50,
  zoom: 100,
  widthPercent: 100,
  align: "center",
  rounded: true,
  ...extra,
});
const TBL = (headers: string[], rows: string[][], caption = ""): ProfileBlock => ({
  id: profileId("table"),
  type: "table",
  headers,
  rows,
  caption,
  striped: true,
});
const QUOTE = (text: string, cite = ""): ProfileBlock => ({
  id: profileId("block"),
  type: "quote",
  text,
  cite,
});
const STATS = (items: { label: string; value: string }[], caption = ""): ProfileBlock => ({
  id: profileId("block"),
  type: "stats",
  items,
  caption,
});
const CHART = (
  title: string,
  labels: string[],
  values: number[],
  caption = "",
): ProfileBlock => ({
  id: profileId("block"),
  type: "chart",
  chartType: "bar",
  title,
  labels,
  values,
  caption,
});
const ORG = (
  title: string,
  nodes: { label: string; role: string; parentIndex?: number }[],
  caption = "",
): ProfileBlock => ({
  id: profileId("block"),
  type: "orgchart",
  title,
  nodes: nodes.map((node) => ({ ...node, id: profileId("org") })),
  caption,
});
const CONTACT = (items: { label: string; value: string }[]): ProfileBlock => ({
  id: profileId("block"),
  type: "contact",
  items,
});

function page(
  key: string,
  title: string,
  blocks: ProfileBlock[],
  options: Partial<Omit<ProfilePage, "id" | "sections">> = {},
): ProfilePage {
  const section: ProfileSection = {
    id: profileId("section"),
    key,
    title,
    visible: true,
    blocks,
  };
  return {
    id: profileId("page"),
    title,
    layout: options.layout ?? "split",
    background: options.background ?? "",
    backgroundImage: options.backgroundImage ?? "",
    hidden: options.hidden ?? false,
    showHeader: options.showHeader,
    showFooter: options.showFooter,
    sections: [section],
  };
}

export const DEFAULT_SECTION_KEYS = [
  "cover",
  "who-we-are",
  "milestones-legal",
  "vision-mission-values",
  "leadership-message",
  "governance",
  "school",
  "programmes",
  "delivery-models",
  "student-development",
  "rehabilitation",
  "medical",
  "agriculture",
  "media-entertainment",
  "advocacy-community",
  "orphanage",
  "community-development",
  "strategic-priorities",
  "partnerships",
  "contact",
  "closing",
] as const;

export function createDefaultInstitutionalProfile(options: {
  logoUrl?: string;
  institutionName?: string;
  website?: string;
  email?: string;
  phone?: string;
  address?: string;
} = {}): { document: ProfileDocument; design: ProfileDesign; settings: ProfileExportSettings; title: string } {
  const institution = options.institutionName?.trim() || "AFRICA OF HOPE, INC.";
  const website = options.website?.trim() || "https://www.africaofhopelr.org";
  const email = options.email?.trim() || "afrohope033@gmail.com";
  const phone = options.phone?.trim() || "+231 77 667 9963 | +231 88 806 1379";
  const address = options.address?.trim() || "BoysTown Junction, Lower Margibi County, Republic of Liberia";

  const pages: ProfilePage[] = [
    page("cover", "Cover Page", [
      P("A presentation of our people, programmes, partnerships and strategic direction."),
    ], { layout: "cover", showHeader: false, showFooter: false }),
    page("who-we-are", "Who We Are", [
      P("AFRICA OF HOPE, INC. is a Liberian not-for-profit organisation based in Lower Margibi County. We connect practical education with rehabilitation, health, agriculture, media and community action so that people can build stable and dignified lives."),
      STATS([
        { value: "6", label: "Programme areas" },
        { value: "4", label: "Learning arrangements" },
        { value: "5", label: "Core values" },
        { value: "1", label: "Community campus" },
      ]),
      IMG("/about/child-welfare.webp", "Community learning under the tree at BoysTown Junction."),
    ]),
    page("milestones-legal", "Milestones and Legal Standing", [
      P("AFRICA OF HOPE started as a community-focused initiative in 2021 and became a legally registered not-for-profit organisation in 2025. Registration strengthened accountability, partnership eligibility and long-term service delivery."),
      TBL(["Date", "Milestone"], [
        ["15 December 2021", "Community initiative founded."],
        ["11 March 2025", "Registered not-for-profit in the Republic of Liberia."],
        ["Today", "Programmes continue to grow with community needs."],
      ]),
      IMG("/institutional-profile/milestones.webp", "Community leaders and founders marking a milestone together."),
    ]),
    page("vision-mission-values", "Vision, Mission and Core Values", [
      P("Our vision: A society where every person lives with dignity, purpose and hope."),
      P("Our mission: To transform lives, restore hope and build a better future through accessible education, rehabilitation, health support, agricultural empowerment and community development."),
      L([
        "Compassion — we serve with care and respect.",
        "Integrity — we are accountable and transparent.",
        "Excellence — we pursue quality and continuous improvement.",
        "Empowerment — we help people build skills and independence.",
        "Community — we work with families, partners and local leaders.",
      ]),
      IMG("/institutional-profile/vision-mission.webp", "A future where every person can take part and thrive."),
    ]),
    page("leadership-message", "Message from Leadership", [
      P("Dear partners, learners and friends of AFRICA OF HOPE,"),
      P("Every person deserves the opportunity to learn, heal and contribute to community life. Our work brings practical training together with rehabilitation, health support, agriculture and advocacy. Join us in building a future where families are stronger and communities grow with dignity and hope."),
      QUOTE("We are here to heal, educate and empower.", "Leadership, AFRICA OF HOPE, INC."),
      IMG("/institutional-profile/leadership.webp", "Leadership guided by service and community voice."),
    ]),
    page("governance", "Governance and Organisational Structure", [
      P("A Board and Founders provide oversight and strategic direction. An Executive Director leads management, supported by programme and operations leads who report transparently."),
      ORG("Lines of accountability", [
        { label: "Board and Founders", role: "Governance and strategic oversight" },
        { label: "Executive Director / CEO", role: "Executive leadership and partnerships", parentIndex: 0 },
        { label: "Director of Education", role: "Academic programmes and training", parentIndex: 1 },
        { label: "Director of Programmes and Operations", role: "Rehabilitation, health and agriculture", parentIndex: 1 },
      ]),
      IMG("/institutional-profile/governance.webp", "Board and management reviewing plans together."),
    ]),
    page("school", "School of Professional Studies", [
      P("The School of Professional Studies offers practical, career-focused certificate programmes for young people and working adults. Learning builds skills for employment, entrepreneurship and community service."),
      L([
        "Competency-based curriculum with continuous assessment.",
        "Mentoring and learner support throughout each course.",
        "Certificates verified on the school's public verification page.",
        "Pathways for employment, enterprise and further study.",
      ]),
      IMG("/about/education.webp", "Hands-on digital skills training in the campus lab."),
    ]),
    page("programmes", "Academic Programmes", [
      P("Certificate courses build practical skills across six applied areas. The current catalogue, fees and admission dates are published on the school website."),
      TBL(["Skill area", "Focus"], [
        ["Technology and digital skills", "Digital tools and modern workplace technology."],
        ["Trades and technical skills", "Hands-on technical and vocational training."],
        ["Business and administration", "Enterprise, office and customer service skills."],
        ["Hospitality and services", "Service industry and hospitality skills."],
        ["Creative and media skills", "Media production and creative enterprise."],
      ]),
      IMG("/institutional-profile/training.webp", "Guided, practical training for career-ready skills."),
    ]),
    page("delivery-models", "Learning Arrangements", [
      P("Four flexible arrangements help learners balance study with work and family responsibilities."),
      TBL(["Arrangement", "Schedule"], [
        ["Strictly online", "Two-hour sessions, two days a week (Mon/Wed, Tue/Thu or Fri/Sat)."],
        ["Blended", "One online day Monday–Thursday plus Friday 2:00–4:00 PM on site."],
        ["Strictly on-site", "Every Saturday, 10:00 AM–4:00 PM on campus."],
        ["Self-paced", "Any two days from Monday to Saturday, two hours daily."],
      ]),
      IMG("/institutional-profile/delivery-models.webp", "Flexible study options that fit around work and family."),
    ]),
    page("student-development", "Student Development", [
      P("Support continues beyond the classroom. Learners build confidence, study discipline, communication skills and readiness for work and enterprise."),
      L([
        "Orientation and training-plan guidance.",
        "Academic mentoring and progress monitoring.",
        "Career and entrepreneurship guidance.",
        "Leadership, teamwork and community service opportunities.",
      ]),
      IMG("/institutional-profile/student-support.webp", "One-to-one mentoring and academic support."),
    ]),
    page("rehabilitation", "Rehabilitation Initiatives", [
      P("Our rehabilitation work supports people and families affected by hardship or exclusion. Practical skills, counselling and community reintegration help participants rebuild independence."),
      L([
        "Practical skills and livelihoods training.",
        "Counselling and peer support.",
        "Family and community reintegration.",
      ]),
      IMG("/about/rehabilitation.webp", "Tailoring and craft skills training in a supportive setting."),
    ]),
    page("medical", "Medical Initiatives", [
      P("We improve community health through education, preventive outreach and referral support with health partners."),
      L([
        "Community health education and awareness.",
        "Preventive outreach and wellness checks.",
        "Referral and follow-up support.",
      ]),
      IMG("/about/healthcare.webp", "Community health outreach and child wellness support."),
    ]),
    page("agriculture", "Agriculture Initiatives", [
      P("Agriculture programmes promote food security and practical livelihoods through sustainable farming and small-scale production."),
      L([
        "Practical crop and livestock training.",
        "Community food security activities.",
        "Youth and women's agricultural empowerment.",
      ]),
      IMG("/about/agriculture.webp", "Rice and cassava cultivation in Lower Margibi County."),
    ]),
    page("media-entertainment", "Media and Entertainment", [
      P("Our media unit informs, inspires and raises awareness of community issues while giving learners practical creative experience."),
      L([
        "Awareness campaigns and public education.",
        "Storytelling, photography and video production.",
        "Community events and creative workshops.",
      ]),
      IMG("/about/media.webp", "Field reporting and video production in the community."),
    ]),
    page("advocacy-community", "Advocacy and Community Engagement", [
      P("We give vulnerable people a voice and promote positive social change by working with leaders, youth, families and partners."),
      L([
        "Rights awareness and community education.",
        "Community forums and stakeholder consultations.",
        "Partnerships with schools, clinics and civil society.",
      ]),
      IMG("/institutional-profile/advocacy-community.webp", "Community members sharing ideas and raising their voices."),
    ]),
    page("orphanage", "Planned Orphanage Initiative", [
      P("AFRICA OF HOPE is planning a safe residential initiative for orphaned and vulnerable children. The plan prioritises shelter, education, health, protection and family-based care."),
      P("The initiative will follow child safeguarding standards, qualified caregivers and transparent oversight."),
      IMG("/institutional-profile/orphanage.webp", "Planning a safe, family-like home for vulnerable children."),
    ]),
    page("community-development", "Community Development", [
      P("Sustainable change happens when communities lead. We strengthen local capacity through participatory planning, skills development and practical community projects."),
      L([
        "Community needs assessment and participatory planning.",
        "Skills development for youth and vulnerable groups.",
        "Support for local partnerships and community projects.",
      ]),
      IMG("/institutional-profile/community-development.webp", "Communities leading local projects together."),
    ]),
    page("strategic-priorities", "Strategic Priorities", [
      P("Our strategic priorities guide planning, resource allocation and reporting."),
      L([
        "Expand practical certificate training and learner support.",
        "Strengthen rehabilitation, health and community outreach.",
        "Grow agriculture, media and livelihood initiatives.",
        "Build partnerships and sustainable community programmes.",
        "Improve governance, safeguarding and transparent reporting.",
      ]),
      IMG("/institutional-profile/strategic-priorities.webp", "Planning together for stronger results."),
    ]),
    page("partnerships", "Partnerships and Collaboration", [
      P("We work with community organisations, schools, health services, civil society, local leadership and private partners to deliver better results."),
      L([
        "Institutional and community partnerships.",
        "Training, mentorship and volunteer collaboration.",
        "Programme co-design and joint community activities.",
        "Support for education, health and community initiatives.",
      ]),
      IMG("/institutional-profile/partnerships.webp", "Working with partners to deliver better results."),
    ]),
    page("contact", "Contact and Next Steps", [
      P("We welcome enquiries about programmes, admissions, partnerships, donations and community services."),
      CONTACT([
        { label: "Institution", value: institution },
        { label: "Address", value: address },
        { label: "Website", value: website },
        { label: "Email", value: email },
        { label: "Telephone / WhatsApp", value: phone },
      ]),
      IMG("/institutional-profile/contact.webp", "A warm welcome awaits at our community campus."),
    ]),
    page("closing", "Closing Statement", [
      P("Partner with us to expand practical education, community health and sustainable livelihoods across Liberia."),
      QUOTE("Together, we can turn hope into lasting opportunity.", institution),
      IMG("/institutional-profile/closing.webp", "Stronger families and communities, built together."),
    ]),
  ];

  const document: ProfileDocument = {
    meta: {
      institutionName: institution,
      title: "Institutional Profile",
      subtitle: "Education · Rehabilitation · Health · Agriculture · Media · Community",
      intro: "A presentation of our people, programmes, partnerships and strategic direction.",
      tagline: "Transforming Lives. Restoring Hope. Building a Better Future.",
      edition: `Edition ${new Date().getFullYear()}`,
      preparedBy: institution,
      website,
      email,
      phone,
      address,
      coverImage: "/about/hero-community.webp",
      ambassadorName: "Ms. Favor N. Gweh",
      ambassadorTitle: "Ambassador for AFRICA OF HOPE, INC.",
      ambassadorImage: "/images/favor-n-gweh-ambassador.jpg",
    },
    pages,
  };

  return {
    document,
    design: defaultProfileDesign(options.logoUrl),
    settings: defaultProfileExportSettings(),
    title: "AFRICA OF HOPE, INC. Institutional Profile",
  };
}

/** A blank slide so administrators can add unlimited additional slides. */
export function createBlankSection(title = "New Slide"): ProfilePage {
  return page(profileId("section"), title, [
    P("Write the slide content here. Click this text to edit it."),
  ]);
}

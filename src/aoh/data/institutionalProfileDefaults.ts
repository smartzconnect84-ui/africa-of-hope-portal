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
  { id: "corporate", label: "Corporate Institutional", hint: "Clean green and gold institutional layout." },
  { id: "editorial", label: "Editorial Magazine", hint: "Large editorial headings with photo-led pages." },
  { id: "annual", label: "Professional Annual Report", hint: "Structured report look with clear data blocks." },
  { id: "modern", label: "Modern Development Organisation", hint: "Bold modern development sector style." },
  { id: "education", label: "Educational Institutional Profile", hint: "Academic institution profile design." },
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
    orientation: "portrait",
    colors: {
      primary: "#16803C",
      accent: "#D4AF37",
      dark: "#0B2417",
      ink: "#1F2937",
      paper: "#FFFFFF",
      muted: "#5B6B62",
    },
    headingFont: "georgia",
    bodyFont: "helvetica",
    bodyFontSize: 10.5,
    headingScale: 1,
    margins: { top: 18, right: 16, bottom: 18, left: 16 },
    logoUrl,
    headerText: "AFRICA OF HOPE, INC. — Institutional Profile",
    footerText: "AFRICA OF HOPE, INC. · Transforming Lives. Restoring Hope. Building a Better Future.",
    showHeader: true,
    showFooter: true,
    showPageNumbers: true,
    pageBackground: "#FFFFFF",
    cover: { backgroundImage: "", overlay: 76, style: "full" },
  };
}

export function defaultProfileExportSettings(): ProfileExportSettings {
  return {
    fileName: "AFRICA-OF-HOPE-Institutional-Profile",
    includeToc: true,
    includePageNumbers: true,
    includeHeaderFooter: true,
    includeCover: true,
  };
}

const P = (text: string, extra: Partial<Extract<ProfileBlock, { type: "paragraph" }>> = {}): ProfileBlock => ({
  id: profileId("block"),
  type: "paragraph",
  text,
  ...extra,
});
const H = (text: string, level: 2 | 3 = 2): ProfileBlock => ({
  id: profileId("block"),
  type: "heading",
  text,
  level,
});
const L = (items: string[], ordered = false): ProfileBlock => ({
  id: profileId("block"),
  type: "list",
  ordered,
  items,
});
const IMG = (caption: string): ProfileBlock => ({
  id: profileId("image"),
  type: "image",
  url: "",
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
});
const TBL = (headers: string[], rows: string[][], caption = ""): ProfileBlock => ({
  id: profileId("table"),
  type: "table",
  headers,
  rows,
  caption,
  striped: true,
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
    layout: options.layout ?? "standard",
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
  "executive-summary",
  "leadership-message",
  "who-we-are",
  "history",
  "founding-legal",
  "vision-mission-values",
  "governance",
  "departments",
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
  const email = options.email?.trim() || "admin@africaofhopelr.org";
  const phone = options.phone?.trim() || "+231 77 667 9963 | +231 88 806 1379";
  const address = options.address?.trim() || "BoysTown Junction, Lower Margibi County, Republic of Liberia";

  const pages: ProfilePage[] = [
    page("cover", "Cover Page", [
      P("A complete profile of our identity, governance, programmes, initiatives and strategic direction."),
    ], { layout: "cover", showHeader: false, showFooter: false }),
    page("executive-summary", "Executive Summary", [
      P("AFRICA OF HOPE, INC. is a humanitarian, educational and community development organisation based in Lower Margibi County, Liberia. We work to transform lives and strengthen communities through practical education, rehabilitation, health support, agriculture, media and community engagement."),
      P("This institutional profile presents who we are, how we are governed, what we offer and where we are going. It gives partners, learners, communities and public institutions a clear and current view of our work."),
      {
        id: profileId("block"),
        type: "stats",
        items: [
          { value: "2021", label: "Founded on 15 December" },
          { value: "2025", label: "Legally registered on 11 March" },
          { value: "Liberia", label: "Headquarters and service area" },
          { value: "Multi-sector", label: "Education, health and community work" },
        ],
        caption: "Key institutional facts. Edit these values at any time.",
      },
    ]),
    page("leadership-message", "Message from Leadership", [
      P("Dear partners, learners and friends of AFRICA OF HOPE,"),
      P("We believe that every person deserves the opportunity to learn, heal, work and contribute to community life. Our work brings education and practical training together with rehabilitation, health support, agriculture and advocacy."),
      P("We invite you to join us in building a future where people are empowered, families are stronger and communities can grow with dignity and hope."),
      {
        id: profileId("block"),
        type: "quote",
        text: "We are here to heal, educate and empower.",
        cite: "AFRICA OF HOPE, INC.",
      },
    ]),
    page("who-we-are", "Who We Are", [
      P("AFRICA OF HOPE, INC. is a not-for-profit organisation founded on 15 December 2021 and legalised on 11 March 2025 in the Republic of Liberia. Our mission is to transform lives, restore hope and build a better future."),
      P("Our main areas of work include education and professional studies, rehabilitation, medical outreach, agriculture, media and entertainment, advocacy and community development."),
      IMG("Institutional photograph — add a photo in the editor."),
    ], { layout: "split" }),
    page("history", "Institutional History", [
      P("AFRICA OF HOPE began in 2021 as a community-focused initiative. Since then the organisation has expanded its services and formalised its legal status to serve more people with structured and transparent programmes."),
      TBL(["Year", "Milestone"], [
        ["15 December 2021", "AFRICA OF HOPE, INC. was founded."],
        ["11 March 2025", "The organisation was legally registered and legalised."],
        ["Today", "Education, rehabilitation, health, agriculture and community initiatives continue to grow."],
      ], "Institutional timeline"),
    ]),
    page("founding-legal", "Founding and Legal Registration", [
      P("AFRICA OF HOPE, INC. is registered as a not-for-profit organisation in the Republic of Liberia. Our legal identity supports transparent partnerships, accountability and long-term service delivery."),
      TBL(["Item", "Details"], [
        ["Organisation", institution],
        ["Date founded", "15 December 2021"],
        ["Date legalised", "11 March 2025"],
        ["Legal status", "Registered not-for-profit organisation"],
        ["Jurisdiction", "Republic of Liberia"],
        ["Head office", address],
      ], "Registration details"),
    ]),
    page("vision-mission-values", "Vision, Mission and Core Values", [
      H("Our Vision"),
      P("A society where every person has the opportunity to live with dignity, purpose and hope."),
      H("Our Mission"),
      P("To transform lives, restore hope and build a better future by providing accessible education, rehabilitation, health support, agricultural empowerment and community development."),
      H("Core Values"),
      L([
        "Compassion — we serve people with care and respect.",
        "Integrity — we are accountable and transparent in all we do.",
        "Excellence — we pursue quality and continuous improvement.",
        "Empowerment — we help people build skills and independence.",
        "Community — we work together with families, partners and local leaders.",
      ]),
    ]),
    page("governance", "Governance and Organisational Structure", [
      P("AFRICA OF HOPE, INC. is guided by office bearers and a management team responsible for oversight, strategy, operations and accountability. The structure below can be edited to match the current approved organogram."),
      {
        id: profileId("block"),
        type: "orgchart",
        title: "Institutional organisation chart",
        nodes: [
          { id: profileId("org"), label: "Board and Founders", role: "Governance and strategic oversight" },
          { id: profileId("org"), label: "Executive Director / CEO", role: "Executive leadership and partnerships", parentIndex: 0 },
          { id: profileId("org"), label: "Director of Education", role: "Academic programmes and training", parentIndex: 1 },
          { id: profileId("org"), label: "Director of Administration & Finance", role: "Operations, finance and compliance", parentIndex: 1 },
          { id: profileId("org"), label: "Programme Coordinators", role: "Rehabilitation, health, agriculture and community programmes", parentIndex: 1 },
        ],
        caption: "Edit names and roles in the Content Editor.",
      },
    ]),
    page("departments", "Institutional Departments", [
      P("Our departments work together to deliver services and maintain clear responsibility for planning, delivery and reporting."),
      TBL(["Department", "Main responsibility"], [
        ["Education and Professional Studies", "Training programmes, curriculum, assessment and certification."],
        ["Rehabilitation and Social Services", "Rehabilitation support, counselling and social reintegration."],
        ["Health and Medical Services", "Medical outreach, health education and referral support."],
        ["Agriculture and Food Security", "Practical agriculture training and community food initiatives."],
        ["Media and Entertainment", "Creative media, awareness, storytelling and events."],
        ["Advocacy and Community Engagement", "Rights awareness, community mobilisation and partnerships."],
        ["Administration and Finance", "Records, finance, procurement and accountability."],
      ], "Departments and functions"),
    ]),
    page("school", "School of Professional Studies", [
      P("AFRICA OF HOPE School of Professional Studies provides practical, career-focused certificate programmes. Learning is designed to help young people and working adults build skills for employment, entrepreneurship and community service."),
      L([
        "Practical, competency-based curriculum.",
        "Flexible online, blended, on-site and self-paced learning arrangements.",
        "Continuous assessment, mentoring and learner support.",
        "Certificate awards verified on the school's public verification page.",
      ]),
    ], { layout: "feature" }),
    page("programmes", "Academic Programmes", [
      P("The school offers short professional certificate courses across practical skill areas. Course titles, durations, fees and learning arrangements are published on the school website and can be summarised here."),
      TBL(["Skill area", "Focus"], [
        ["Technology and digital skills", "Practical digital tools and modern workplace technology."],
        ["Trades and technical skills", "Hands-on technical and vocational training."],
        ["Business and administration", "Enterprise, office administration and customer service."],
        ["Hospitality and services", "Service industry and hospitality skills."],
        ["Creative and media skills", "Practical media production and creative enterprise."],
      ], "Programme skill areas"),
      P("For the current course catalogue, fees and admission dates, visit the school website or contact the admissions office.", { size: "small" }),
    ]),
    page("delivery-models", "Educational Delivery Models", [
      P("The school uses four learning arrangements so learners can choose a schedule that fits their responsibilities."),
      TBL(["Learning arrangement", "How it works"], [
        ["Strictly Online Cohort-Based", "2 hours per session, 2 days a week: Monday & Wednesday, Tuesday & Thursday, or Friday & Saturday."],
        ["Blended Online / On-Site", "One online day from Monday to Thursday plus compulsory Friday 2:00–4:00 PM on-site training."],
        ["Strictly On-Site Cohort-Based", "Every Saturday, 10:00 AM – 4:00 PM on campus."],
        ["Self-Paced Learning", "Choose any 2 days from Monday to Saturday and study 2 hours daily at your own pace."],
      ], "Learning arrangements"),
    ]),
    page("student-development", "Student Development", [
      P("Student development goes beyond the classroom. We help learners build confidence, study discipline, communication skills and readiness for work and enterprise."),
      L([
        "Orientation and training-plan guidance.",
        "Academic mentoring and progress monitoring.",
        "Career and entrepreneurship guidance.",
        "Leadership, teamwork and community service opportunities.",
      ]),
    ]),
    page("rehabilitation", "Rehabilitation Initiatives", [
      P("Our rehabilitation initiatives support individuals and families affected by hardship or social exclusion. We combine practical skills, counselling and community reintegration support."),
      P("Programmes are delivered with respect for the dignity, privacy and rights of every person served."),
      IMG("Rehabilitation activity photograph — add a photo."),
    ]),
    page("medical", "Medical Initiatives", [
      P("AFRICA OF HOPE works to improve community health through health education, preventive outreach and support that links people to appropriate medical services."),
      L([
        "Community health education and awareness.",
        "Preventive health outreach activities.",
        "Referral and follow-up support with health partners.",
      ]),
      IMG("Medical outreach photograph — add a photo."),
    ]),
    page("agriculture", "Agriculture Initiatives", [
      P("Our agriculture initiatives promote food security and practical livelihoods. We support learners and community members with practical training in sustainable farming and small-scale production."),
      L([
        "Practical crop and livestock training.",
        "Community food security activities.",
        "Youth and women's agricultural empowerment.",
      ]),
      IMG("Agriculture activity photograph — add a photo."),
    ]),
    page("media-entertainment", "Media and Entertainment", [
      P("We use media and creative expression to inform, inspire and raise awareness of community issues. The media unit also gives learners practical creative skills."),
      L([
        "Awareness campaigns and public education.",
        "Storytelling, photography and video production.",
        "Community events and creative workshops.",
      ]),
    ]),
    page("advocacy-community", "Advocacy and Community Engagement", [
      P("Our advocacy work gives a voice to vulnerable people and promotes positive social change. We engage community leaders, youth, families and partners to identify needs and build local solutions."),
      L([
        "Rights awareness and community education.",
        "Community forums and stakeholder consultations.",
        "Partnerships with schools, clinics, local leaders and civil society.",
      ]),
    ]),
    page("orphanage", "Planned Orphanage Initiative", [
      P("AFRICA OF HOPE is planning a safe and supportive residential initiative for orphaned and vulnerable children. The plan focuses on shelter, education, health, protection and family-based care principles."),
      P("The initiative will be implemented with child safeguarding standards, qualified caregivers and transparent oversight."),
    ]),
    page("community-development", "Community Development", [
      P("Sustainable change happens when communities lead. Our community development work strengthens local capacity through education, skills, partnerships and practical community projects."),
      L([
        "Community needs assessment and participatory planning.",
        "Skills development for youth and vulnerable groups.",
        "Support for local partnerships and community projects.",
      ]),
    ]),
    page("strategic-priorities", "Strategic Priorities", [
      P("Our strategic priorities guide planning, resource allocation and reporting for the coming period."),
      {
        id: profileId("block"),
        type: "chart",
        chartType: "bar",
        title: "Strategic priority focus (editable sample values)",
        labels: ["Education", "Rehabilitation", "Health", "Agriculture", "Community"],
        values: [5, 4, 4, 3, 4],
        caption: "Update the labels and values in the Content Editor to match the current strategy.",
      },
      L([
        "Expand access to quality practical education and certification.",
        "Strengthen rehabilitation, health and social support services.",
        "Promote food security and sustainable livelihoods.",
        "Build strong partnerships and organisational capacity.",
        "Deepen community participation and transparent reporting.",
      ]),
    ]),
    page("partnerships", "Partnerships and Collaboration", [
      P("AFRICA OF HOPE values collaboration. We work with community organisations, schools, health services, civil society, local leadership and private partners to deliver better results."),
      L([
        "Institutional and community partnerships.",
        "Training, mentorship and volunteer collaboration.",
        "Programme co-design and joint community activities.",
        "Support for education, health and community development initiatives.",
      ]),
      P("Contact us to discuss partnership opportunities."),
    ]),
    page("contact", "Contact Information", [
      P("We welcome enquiries about programmes, admissions, partnerships, donations and community services."),
      {
        id: profileId("block"),
        type: "contact",
        items: [
          { label: "Institution", value: institution },
          { label: "Address", value: address },
          { label: "Website", value: website },
          { label: "Email", value: email },
          { label: "Telephone / WhatsApp", value: phone },
        ],
      },
    ]),
    page("closing", "Closing Statement", [
      P("AFRICA OF HOPE, INC. remains committed to transforming lives, restoring hope and building a better future. With strong governance, practical programmes and community partnerships, we will continue to serve people with compassion and integrity."),
      {
        id: profileId("block"),
        type: "quote",
        text: "Transforming Lives. Restoring Hope. Building a Better Future.",
        cite: institution,
      },
    ], { layout: "closing" }),
  ];

  const document: ProfileDocument = {
    meta: {
      institutionName: institution,
      title: "Institutional Profile",
      subtitle: "Who we are, what we do and where we are going",
      intro:
        "A complete profile of AFRICA OF HOPE, INC. — our identity, governance, programmes, initiatives, partnerships and strategic direction.",
      tagline: "Transforming Lives. Restoring Hope. Building a Better Future.",
      edition: `Edition ${new Date().getFullYear()}`,
      preparedBy: "AFRICA OF HOPE, INC.",
      website,
      email,
      phone,
      address,
      coverImage: "",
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

/** A blank section so administrators can add unlimited additional sections. */
export function createBlankSection(title = "New Section"): ProfilePage {
  return page(profileId("section"), title, [
    P("Write the section content here. Click this text to edit it."),
  ]);
}

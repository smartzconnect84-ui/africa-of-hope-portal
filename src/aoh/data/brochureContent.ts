// Editable prospectus / brochure content.
//
// This file is plain data and pure helpers with no app imports, so the same
// default content is used by the admin panel (browser) and by
// scripts/build-prospectus.mjs (Node build step).
//
// Text blocks accept simple Markdown: **bold** and *italic*.

export type BrochureBlockType = "text" | "subheading" | "bullets" | "steps" | "callout" | "table";

export interface BrochureBlock {
  id: string;
  type: BrochureBlockType;
  /** Body text for text, subheading and callout blocks. */
  text?: string;
  /** Heading for callout blocks. */
  title?: string;
  /** One item per line for bullets and steps blocks. */
  items?: string[];
  /** Column headings for table blocks. */
  head?: string[];
  /** Table body rows, same order as head. */
  rows?: string[][];
}

export interface BrochureSection {
  id: string;
  title: string;
  blocks: BrochureBlock[];
}

export interface BrochureFact {
  id: string;
  label: string;
  value: string;
}

export interface BrochureDownloads {
  /** Public URL of the last published PDF. Empty means the built-in file is used. */
  pdfUrl: string;
  /** Same file with a download response header. */
  downloadUrl: string;
  /** Content fingerprint the PDF was built from; detects edits that need a rebuild. */
  fingerprint: string;
  publishedAt: string;
}

export interface BrochureContent {
  enabled: boolean;
  cover: {
    eyebrow: string;
    institution: string;
    school: string;
    title: string;
    tagline: string;
    applyLabel: string;
    applyText: string;
    applyUrl: string;
    motto: string;
    logoUrl: string;
    imageUrl: string;
  };
  pageHeader: { brand: string; school: string; label: string };
  pageFooter: string;
  disclaimer: string;
  facts: BrochureFact[];
  sections: BrochureSection[];
  closing: { title: string; text: string; linkText: string; linkUrl: string; contact: string; note: string };
  downloads: BrochureDownloads;
}

export const FALLBACK_BROCHURE_URL = "/prospectus-2026-2027.pdf";
export const BROCHURE_DOWNLOAD_NAME = "AFRICA-OF-HOPE-2026-2027-Prospectus.pdf";

export const DEFAULT_BROCHURE: BrochureContent = {
  enabled: true,
  cover: {
    eyebrow: "2026/2027 PROSPECTUS",
    institution: "AFRICA OF HOPE",
    school: "SCHOOL OF PROFESSIONAL STUDIES",
    title: "Prospectus",
    tagline: "Certificates that open doors. Skills that build communities.",
    applyLabel: "Apply online:",
    applyText: "www.africaofhopelr.org/admissions",
    applyUrl: "https://www.africaofhopelr.org/admissions",
    motto: "We Heal, Educate and Empower.",
    logoUrl: "/logo/aoh-logo.png",
    imageUrl: "/about/hero-community.webp",
  },
  pageHeader: {
    brand: "AFRICA OF HOPE",
    school: "·  School of Professional Studies",
    label: "2026/2027 Prospectus",
  },
  pageFooter: "www.africaofhopelr.org  ·  +231 776 679 963  ·  afrohope033@gmail.com",
  disclaimer:
    "Information is correct at the date of publication. Fees, dates and programmes follow the official website. AFRICA OF HOPE is a training school, not a university.",
  facts: [
    { id: "fact-year", label: "Academic year", value: "2026/2027" },
    { id: "fact-options", label: "Study options", value: "Fully online · On-site · Partially online" },
    { id: "fact-programmes", label: "Programmes", value: "34 short certificate and diploma courses" },
    { id: "fact-registration", label: "Registration", value: "US$5 – US$45 (one-time). Tuition is sponsored." },
    { id: "fact-campus", label: "Campus", value: "Boystown Junction, Lower Margibi County, Republic of Liberia" },
    { id: "fact-online", label: "Online", value: "Available 24/7 at www.africaofhopelr.org" },
    { id: "fact-contact", label: "Contact", value: "+231 776 679 963 · afrohope033@gmail.com" },
  ],
  closing: {
    title: "Ready to start?",
    text: "Apply online in minutes, or contact the admissions team:",
    linkText: "www.africaofhopelr.org/admissions",
    linkUrl: "https://www.africaofhopelr.org/admissions",
    contact: "+231 776 679 963  ·  afrohope033@gmail.com",
    note: "Verify any certificate at www.africaofhopelr.org/verify",
  },
  downloads: { pdfUrl: "", downloadUrl: "", fingerprint: "", publishedAt: "" },
  sections: [
    {
      id: "sec-who-we-are",
      title: "Who we are",
      blocks: [
        {
          id: "b-intro-1",
          type: "text",
          text: "**AFRICA OF HOPE, INC.** is an independent, registered not-for-profit organization established in 2021. It works to transform lives, strengthen communities, and create sustainable opportunities across Liberia and beyond.",
        },
        {
          id: "b-intro-2",
          type: "text",
          text: "The **School of Professional Studies** is the educational arm of AFRICA OF HOPE. It offers accessible, practical, skills-based learning in business, media, technology, health and social services, hospitality and trades.",
        },
        {
          id: "b-intro-list",
          type: "bullets",
          items: [
            "**Motto:** “We Heal, Educate and Empower.”",
            "**Vision:** Empowered, healthy, educated and economically sustainable communities.",
            "**Mission:** Transform lives through accessible education, professional development and practical skills.",
            "**Reach:** Liberia and beyond.",
          ],
        },
        {
          id: "b-intro-note",
          type: "callout",
          title: "Please note",
          text: "AFRICA OF HOPE is a training school, not a university. It does not offer degree programmes. It never issues a certificate without completed coursework.",
        },
      ],
    },
    {
      id: "sec-why-us",
      title: "Why students choose us",
      blocks: [
        {
          id: "b-reasons",
          type: "steps",
          items: [
            "**Sponsored tuition.** The training is sponsored. Learners pay only a one-time registration package, from **US$5** for two-week courses to **US$45** for six-month courses.",
            "**Three ways to study.** Learn fully online, fully on-site, or combine online lessons with one campus practical day each week.",
            "**Start your way.** Online students can enrol at any time. Choose your three training days from Monday to Saturday.",
            "**Short, job-ready courses.** Complete a two-week course, a one-month course, a three-month course or a six-month diploma.",
            "**Practice over theory.** Every module ends with a real deliverable, graded like a workplace brief.",
            "**Mentors who practise.** Instructors are working professionals.",
            "**Certificates you can verify.** Every certificate has a unique serial number that employers can check live at www.africaofhopelr.org/verify.",
            "**One student portal.** Track your lessons, calendar, assignments, quizzes, fees, receipts and certificate request in one place.",
          ],
        },
      ],
    },
    {
      id: "sec-study-modes",
      title: "Study modes and schedule",
      blocks: [
        {
          id: "b-modes-table",
          type: "table",
          head: ["Study mode", "How it works", "Best for"],
          rows: [
            ["Fully online", "1 hour a day, 3 days a week. Choose any 3 days, Monday to Saturday. Enrol any time.", "Working adults and learners outside Margibi"],
            ["Fully on-site", "2 hours daily, 2 days a week at the Boystown Junction campus.", "Learners who want hands-on studio and workshop practice"],
            ["Partially online", "Online lessons plus one 2-hour campus practical day each week.", "Learners who need both flexibility and practical sessions"],
          ],
        },
        {
          id: "b-intake",
          type: "text",
          text: "**Intake:** Admissions for 2026/2027 are open. Classes begin in the first week of January. Online students can start as soon as they meet the requirements.",
        },
        {
          id: "b-hours",
          type: "text",
          text: "**Office hours:** 10:00 AM – 4:00 PM, Liberian time · Online support 24/7.",
        },
      ],
    },
    {
      id: "sec-programmes",
      title: "Programmes at a glance",
      blocks: [
        {
          id: "b-programmes-table",
          type: "table",
          head: ["Track", "Length", "Award", "Registration", "Courses"],
          rows: [
            ["Six-month courses", "26 weeks", "Diploma", "US$45", "7"],
            ["Three-month courses", "13 weeks", "Certificate", "US$30", "9"],
            ["One-month courses", "4 weeks", "Certificate", "US$10", "9"],
            ["Two-week courses", "2 weeks", "Certificate", "US$5", "6"],
            ["Crash courses", "1 week", "Certificate of Completion", "Free", "3"],
          ],
        },
        { id: "b-h-six", type: "subheading", text: "4.1 Six-month diploma courses — US$45 registration" },
        {
          id: "b-list-six",
          type: "bullets",
          items: [
            "**Audio Ads Production** — voice-over, scripting, jingles and radio commercials produced in a real studio workflow. Diploma in Audio Ads Production.",
            "**Media & Communication Studies** — news writing, reporting, presentation and media ethics with studio and field practice. Diploma in Media & Communication Studies.",
            "**Online-TV Production** — live streaming, camera operation, lighting, switching and publishing for online channels. Diploma in Online-TV Production.",
            "**Professional Multimedia** — graphics, video, audio and motion for work-ready multimedia producers. Diploma in Professional Multimedia.",
            "**School Administration** — school records, admissions, staff supervision, discipline systems and parent relations. Diploma in School Administration.",
            "**Secretarial Science** — office administration, shorthand speed, records, front-desk etiquette and computer applications. Diploma in Secretarial Science.",
            "**Teacher's Education** — lesson planning, classroom management and child-centred teaching with teaching practice. Diploma in Teacher Education.",
          ],
        },
        { id: "b-h-three", type: "subheading", text: "4.2 Three-month certificate courses — US$30 registration" },
        {
          id: "b-list-three",
          type: "bullets",
          items: [
            "**Digital Marketing** — social campaigns, WhatsApp selling, ads, analytics and content calendars.",
            "**General Podcasting** — show formats, recording, editing and publishing.",
            "**General Public Relations** — press releases, media relations, events and reputation management.",
            "**Guidance & Counseling** — counselling skills, safeguarding, youth mentorship and referral practice.",
            "**HR Management** — recruitment, staff records, payroll basics, appraisals and workplace relations.",
            "**Monitoring & Evaluation** — indicators, data collection, field tools and donor-ready reports.",
            "**Professional Graphics** — logos, flyers, branding and print design with monthly portfolio reviews.",
            "**Project Management** — proposals, work plans, budgets, supervision and project closing.",
            "**Video Production** — shooting, directing, editing and delivery for events, adverts and online shows.",
          ],
        },
        { id: "b-h-one", type: "subheading", text: "4.3 One-month certificate courses — US$10 registration" },
        {
          id: "b-list-one",
          type: "bullets",
          items: [
            "**Customer's Care & Reception** — front-desk service, phone handling, complaints and repeat-customer care.",
            "**Entrepreneurship & Business** — business ideas, costing, pricing, records and starting a small enterprise.",
            "**Introduction to Computer** — typing, files, Word, Excel, internet, email and safe device use.",
            "**Leadership & Management** — team leadership, meetings, supervision and community organisation.",
            "**Mobile Graphics** — professional flyers and adverts designed entirely on a smartphone.",
            "**Mobile Multimedia** — shoot, edit and publish video, audio and graphics from one phone.",
            "**Public Speaking** — stage confidence, speech structure, microphone technique and audience engagement.",
            "**Social Media Management** — managing business pages, content planning, growth and customer messages.",
            "**Video Podcasting** — video talk shows: set, lighting, hosting, editing and YouTube publishing.",
          ],
        },
        { id: "b-h-two", type: "subheading", text: "4.4 Two-week certificate courses — US$5 registration" },
        {
          id: "b-list-two",
          type: "bullets",
          items: [
            "**Book Keeping** — daily sales records, ledgers, cash control and month-end balancing.",
            "**Event Planning** — plan, decorate, budget and coordinate weddings, programmes and launches.",
            "**Mobile Graphics (Fast Track)** — adverts and social designs on your phone in two weeks.",
            "**Project Proposal Writing** — clear NGO and business proposals with budgets and logframes.",
            "**QuickBooks** — company books, invoices, expenses and simple reports.",
            "**Speech & Article Writing** — speeches, articles and press pieces people finish reading.",
          ],
        },
        { id: "b-h-crash", type: "subheading", text: "4.5 One-week crash courses — free" },
        {
          id: "b-list-crash",
          type: "bullets",
          items: ["**Financial Literacy**", "**Leadership and Management**", "**Social Media Branding for Business**"],
        },
        {
          id: "b-pathway",
          type: "callout",
          title: "Business and marketing pathway",
          text: "Start with *Entrepreneurship & Business* (1 month, US$10) or *Social Media Branding for Business* (1 week, free), then grow into *Digital Marketing*, *Social Media Management*, *Project Management* or *Media & Communication Studies*.",
        },
      ],
    },
    {
      id: "sec-fees",
      title: "Fees and payment",
      blocks: [
        {
          id: "b-fees-note",
          type: "callout",
          title: "Important",
          text: "**Tuition is sponsored.** The registration package is the only fixed charge.",
        },
        {
          id: "b-fees-table",
          type: "table",
          head: ["Course length", "One-time registration", "Reserve a seat with 50%"],
          rows: [
            ["Six months", "US$45", "US$22.50"],
            ["Three months", "US$30", "US$15"],
            ["One month", "US$10", "US$5"],
            ["Two weeks", "US$5", "US$2.50"],
            ["One-week crash course", "Free", "Free"],
          ],
        },
        {
          id: "b-fees-pay",
          type: "text",
          text: "**How to pay:** Use your student portal. Pay with **MTN MoMo**, **Orange Money** or **card**. Each online payment is verified with the provider, then the finance office posts it and issues your receipt. Every payment, receipt and balance is visible in your student account.",
        },
        {
          id: "b-fees-list",
          type: "bullets",
          items: [
            "Application, registration, tuition and examination charges are paid from the student account.",
            "Applicants receive their student account after an offer, so application fees are paid at registration.",
            "Want to help someone else learn? Choose **Support** on the website to support a learner.",
          ],
        },
      ],
    },
    {
      id: "sec-admissions",
      title: "Admissions: four simple steps",
      blocks: [
        {
          id: "b-steps",
          type: "steps",
          items: [
            "**Create your account.** Apply online in minutes and choose the programme you want to study.",
            "**Upload your documents.** Add a valid ID, your school records and a passport photo in your portal.",
            "**Admissions review.** Our team reviews your application and contacts you by email, call or SMS.",
            "**Pay and start studying.** Pay your registration fee, get your student ID and attend orientation — online or on-site.",
          ],
        },
        { id: "b-h-need", type: "subheading", text: "What you need" },
        {
          id: "b-need-list",
          type: "bullets",
          items: [
            "Age 16 or older",
            "Valid ID card or passport",
            "Evidence of your education level",
            "Can read and write",
            "A smartphone",
            "Internet data",
            "A passport-size photo",
          ],
        },
        { id: "b-h-dates", type: "subheading", text: "Key dates" },
        {
          id: "b-dates-table",
          type: "table",
          head: ["Item", "Detail"],
          rows: [
            ["Academic year", "2026/2027"],
            ["Intake status", "Open — closing soon"],
            ["Classes begin", "First week of January"],
            ["Online enrolment", "Anytime, once requirements are met"],
            ["Choose your days", "Any 3 days from Monday to Saturday (fully online)"],
            ["Office hours", "10:00 AM – 4:00 PM Liberian time; online support 24/7"],
          ],
        },
        { id: "b-start", type: "text", text: "**Start here:** www.africaofhopelr.org/admissions" },
      ],
    },
    {
      id: "sec-portal",
      title: "What students get: the student portal",
      blocks: [
        {
          id: "b-portal-intro",
          type: "text",
          text: "Every enrolled student receives an account on the school portal. It works on a phone and on a computer.",
        },
        {
          id: "b-portal-table",
          type: "table",
          head: ["Tool", "What it does"],
          rows: [
            ["Dashboard", "See your courses, upcoming classes and tasks in one view"],
            ["My courses", "Open lessons, materials and daily modules for your programme"],
            ["Calendar and study planner", "Plan study time around your 3 training days"],
            ["Assignments and quizzes", "Submit work and take tests online"],
            ["Study materials", "Download notes and resources from your teachers"],
            ["Messages and notifications", "Get updates from the school and your instructors"],
            ["Fees and receipts", "Pay with MTN MoMo, Orange Money or card and see every receipt"],
            ["Certificates", "Request your completion certificate and check approval status"],
            ["Helpdesk", "Ask the school for help when you need it"],
            ["AOH AI assistant", "Get quick answers about the school and your studies"],
          ],
        },
        {
          id: "b-portal-signin",
          type: "callout",
          title: "Student sign-in",
          text: "Sign in at **www.africaofhopelr.org/portal**. New students can create an account from the sign-in page.",
        },
      ],
    },
    {
      id: "sec-certificates",
      title: "Certificates you can trust",
      blocks: [
        {
          id: "b-cert-list",
          type: "bullets",
          items: [
            "Every certificate has a **unique serial number**.",
            "Any employer can check a certificate live at **www.africaofhopelr.org/verify**.",
            "A valid result shows the holder's name, programme and issue date. A revoked certificate is clearly marked as revoked.",
            "Certificates are issued only after coursework is complete and checked by the school's leadership.",
            "Students can see their status in the portal: *Pending Approval*, *Valid* or *Revoked*.",
          ],
        },
        {
          id: "b-cert-standard",
          type: "callout",
          title: "Our standard",
          text: "**Never issue a certificate without completed coursework.** This rule protects the value of every AFRICA OF HOPE certificate.",
        },
      ],
    },
    {
      id: "sec-contact",
      title: "Contact and next steps",
      blocks: [
        { id: "b-contact-name", type: "text", text: "**AFRICA OF HOPE, INC. — School of Professional Studies**" },
        {
          id: "b-contact-list",
          type: "bullets",
          items: [
            "**Campus:** Boystown Junction, Lower Margibi County, Republic of Liberia",
            "**Online:** www.africaofhopelr.org",
            "**Phone / WhatsApp:** +231 776 679 963 · 0888 061 379",
            "**Email:** afrohope033@gmail.com",
            "**Office hours:** 10:00 AM – 4:00 PM, Liberian time · Online support 24/7",
          ],
        },
      ],
    },
  ],
};

/** Fills in any missing field so a saved, partial brochure still renders. */
export function resolveBrochure(raw?: Partial<BrochureContent> | null): BrochureContent {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    ...DEFAULT_BROCHURE,
    ...src,
    enabled: src.enabled !== false,
    cover: { ...DEFAULT_BROCHURE.cover, ...(src.cover ?? {}) },
    pageHeader: { ...DEFAULT_BROCHURE.pageHeader, ...(src.pageHeader ?? {}) },
    closing: { ...DEFAULT_BROCHURE.closing, ...(src.closing ?? {}) },
    downloads: { ...DEFAULT_BROCHURE.downloads, ...(src.downloads ?? {}) },
    facts: Array.isArray(src.facts) ? src.facts : DEFAULT_BROCHURE.facts,
    sections: Array.isArray(src.sections) ? src.sections : DEFAULT_BROCHURE.sections,
  };
}

/** Short stable hash of the brochure content (downloads ignored). */
export function brochureFingerprint(raw?: Partial<BrochureContent> | null): string {
  const { downloads: _downloads, ...content } = resolveBrochure(raw);
  const text = JSON.stringify(content);
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ (code + i), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}-${text.length}`;
}

export interface BrochureLinks {
  enabled: boolean;
  /** Opens in the browser (PDF viewer). */
  openUrl: string;
  /** Forces a download with the prospectus filename. */
  downloadUrl: string;
}

function safeBrochureUrl(value: string, fallback: string): string {
  return value && /^(https:\/\/[^\s]+|\/(?!\/)[^\s]*)$/.test(value) ? value : fallback;
}

/** Public links for the prospectus, falling back to the built-in PDF file. */
export function brochureLinks(raw?: Partial<BrochureContent> | null): BrochureLinks {
  const b = resolveBrochure(raw);
  const openUrl = safeBrochureUrl(b.downloads.pdfUrl, FALLBACK_BROCHURE_URL);
  return {
    enabled: b.enabled !== false,
    openUrl,
    downloadUrl: safeBrochureUrl(b.downloads.downloadUrl, openUrl),
  };
}

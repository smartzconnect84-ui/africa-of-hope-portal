import { CANONICAL_ORIGIN, OG_IMAGE, OG_IMAGE_ALT, SAME_AS_PROFILES, SITE_DESCRIPTION, SITE_NAME, SEO_FAQS } from "./seo";
import { COURSE_CATALOGUE, programSlug } from "./programSlugs";
import { viewToPath, type PublicView } from "./publicRoutes";
import type { AcademicCalendarEvent, Program } from "@/aoh/types";
import { DELIVERY_META, durationLabel, programModes, programmeCategoryOf, registrationFeeOf } from "./programDelivery";
import { DEFAULT_CALENDAR_COPY, applyCalendarCopy, calendarCopy } from "./academicCalendar";

type SeoInput = { view: PublicView; displayName?: string; programs?: Program[]; academicCalendar?: AcademicCalendarEvent[] };

export type BlogPostSeo = {
  title: string;
  excerpt: string;
  slug: string;
  coverImageUrl?: string | null;
  publishedAt?: string | null;
  authorName?: string;
};

const PAGE_COPY: Record<PublicView["type"], { title: string; description: string }> = {
  home: { title: `${SITE_NAME} | Certificates that open doors`, description: SITE_DESCRIPTION },
  about: { title: "About AFRICA OF HOPE, INC. | Founded 2021, Legalized 2025 in Liberia", description: "AFRICA OF HOPE, INC. is a not-for-profit organization founded on December 15, 2021 and legalized on March 11, 2025. It transforms lives and strengthens communities across Liberia and beyond." },
  programmes: { title: `Certificate Programmes in Liberia | ${SITE_NAME}`, description: "Explore practical certificate programmes in technology, trades, business and hospitality at AFRICA OF HOPE School of Professional Studies in Liberia." },
  admissions: { title: `Admissions 2027/2028 | ${SITE_NAME}`, description: `Apply online to AFRICA OF HOPE School of Professional Studies for 2027/2028. ${DEFAULT_CALENDAR_COPY.openingBadge}; ${DEFAULT_CALENDAR_COPY.semesterLabel}; ${DEFAULT_CALENDAR_COPY.midyearLabel}. Self-paced learning starts after plan approval.` },
  impact: { title: `Our Impact | ${SITE_NAME}`, description: "See AFRICA OF HOPE School of Professional Studies impact: practical certificate outcomes, student success stories, community stats and partners in Liberia." },
  "term-dates": { title: `Academic Calendar and Term Dates | ${SITE_NAME}`, description: `AFRICA OF HOPE School of Professional Studies academic calendar: ${DEFAULT_CALENDAR_COPY.summary}. Self-paced learning is open now without fixed semester dates.` },
  verify: { title: `Verify an AFRICA OF HOPE School of Professional Studies Certificate`, description: "Verify an AFRICA OF HOPE School of Professional Studies certificate by serial number against the school's live institutional register." },
  transparency: { title: `Transparency Reports | ${SITE_NAME}`, description: "Read public transparency reports and accountability information from AFRICA OF HOPE School of Professional Studies." },
  "institutional-profile": { title: `Institutional Profile | ${SITE_NAME}`, description: "Read and download the official institutional profile of AFRICA OF HOPE, INC. — our identity, governance, programmes, initiatives, partnerships and strategic direction." },
  team: { title: `Our Team | ${SITE_NAME}`, description: "Meet the mentors and team supporting practical certificate education at AFRICA OF HOPE School of Professional Studies in Liberia." },
  blog: { title: `News and Insights | ${SITE_NAME}`, description: "Read news, learner guidance and practical education insights from AFRICA OF HOPE School of Professional Studies in Liberia." },
  policies: { title: `School Policies | ${SITE_NAME}`, description: "Review public school policies for learners, admissions, certificates and responsible study at AFRICA OF HOPE School of Professional Studies." },
  campus: { title: `Campus Life | ${SITE_NAME}`, description: "Discover campus life, learning spaces and student support at AFRICA OF HOPE School of Professional Studies in Lower Margibi, Liberia." },
  cookies: { title: `Cookie Policy | ${SITE_NAME}`, description: "Read the cookie policy for the AFRICA OF HOPE School of Professional Studies website and learning portal." },
  newsletter: { title: `Newsletter | ${SITE_NAME}`, description: "Manage AFRICA OF HOPE School of Professional Studies newsletter preferences and subscriptions." },
  blogPost: { title: `News and Insights | ${SITE_NAME}`, description: "Read the latest practical education news and guidance from AFRICA OF HOPE School of Professional Studies in Liberia." },
  programmeDetail: { title: `Certificate Courses in Liberia | ${SITE_NAME}`, description: "Course duration, learning arrangements, registration fees and how to apply for a certificate course at AFRICA OF HOPE School of Professional Studies in Liberia." },
};

export function programmeDetailCopy(slug: string, programs?: Program[]): { title: string; description: string; summary: string } {
  const key = (slug || "").trim().toLowerCase();
  const live = programs?.find((p) => programSlug(p.title, p.id) === key);
  if (live) {
    const modeLabels = programModes(live).map((m) => DELIVERY_META[m].label).join(", ");
    const category = programmeCategoryOf(live);
    const description = `${live.title} (${category}) at AFRICA OF HOPE School of Professional Studies: ${(live.description || "").trim()} Duration: ${durationLabel(live)}. Learning modes: ${modeLabels || "Cohort-Based Learning (Online)"}. Award: ${live.certification || live.awardType || "Certificate of Completion"}. Registration: US$${registrationFeeOf(live)}. Apply online.`;
    return {
      title: `${live.title} | ${SITE_NAME}`,
      description,
      summary: description,
    };
  }
  const course = COURSE_CATALOGUE.find((c) => c.slug === key);
  if (!course) return { title: PAGE_COPY.programmeDetail.title, description: PAGE_COPY.programmeDetail.description, summary: PAGE_COPY.programmeDetail.description };
  const title = `${course.title} Certificate in Liberia | ${SITE_NAME}`;
  const description = `${course.title} certificate at AFRICA OF HOPE School of Professional Studies: ${course.blurb} Modes: ${course.modes.join(", ")}. Registration US$5 (two-week), US$10 (one-month), US$30 (three-month), US$45 (six-month). Apply online for 2027/2028.`;
  return { title, description, summary: `${course.blurb} Learning arrangements: ${course.modes.join(", ").toLowerCase()}; registration from US$5 by track.` };
}

export function pageCopyForView(view: PublicView) {
  return PAGE_COPY[view.type];
}

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.content = content;
}

function setCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.appendChild(link);
  }
  link.href = href;
}

export function applyPublicSeo({ view, displayName, programs, academicCalendar }: SeoInput) {
  const liveCopy = calendarCopy(academicCalendar);
  const detailCopy = view.type === "programmeDetail" ? programmeDetailCopy(view.slug, programs) : null;
  const baseCopy = detailCopy ?? PAGE_COPY[view.type];
  const copy = {
    title: applyCalendarCopy(baseCopy.title, liveCopy),
    description: applyCalendarCopy(baseCopy.description, liveCopy),
  };
  const title = displayName && view.type === "home" ? `${displayName} | Certificates that open doors` : copy.title;
  const path = viewToPath(view).split("?")[0] || "/";
  const canonical = `${CANONICAL_ORIGIN}${path}`;
  document.title = title;
  setMeta("name", "description", copy.description);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", copy.description);
  setMeta("property", "og:url", canonical);
  setMeta("property", "og:image", OG_IMAGE);
  setMeta("property", "og:image:alt", OG_IMAGE_ALT);
  setMeta("property", "og:type", view.type === "blogPost" ? "article" : "website");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", copy.description);
  setMeta("name", "twitter:image", OG_IMAGE);
  setCanonical(canonical);

  const aboutSchema = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: title,
    description: copy.description,
    url: canonical,
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: CANONICAL_ORIGIN },
    mainEntity: {
      "@type": ["NGO", "Organization"],
      name: "AFRICA OF HOPE, INC.",
      alternateName: SITE_NAME,
      foundingDate: "2021-12-15",
      slogan: "Transforming Lives. Restoring Hope. Building a Better Future.",
      additionalProperty: [
        { "@type": "PropertyValue", name: "Date founded", value: "December 15, 2021" },
        { "@type": "PropertyValue", name: "Date legalized", value: "March 11, 2025" },
      ],
      description: copy.description,
      url: CANONICAL_ORIGIN,
      logo: `${CANONICAL_ORIGIN}/logo/aoh-logo.png`,
      areaServed: { "@type": "Country", name: "Liberia" },
      knowsAbout: [
        "Education and professional development",
        "Rehabilitation and social reintegration",
        "Medical and healthcare initiatives",
        "Agriculture and food security",
        "Media and entertainment",
        "Advocacy and community empowerment",
        "Orphanage and child welfare development",
      ],
    },
  };
  const schema = view.type === "about" ? aboutSchema : {
    "@context": "https://schema.org",
    "@type": view.type === "home" ? "EducationalOrganization" : view.type === "programmeDetail" ? "Course" : "WebPage",
    name: title,
    description: copy.description,
    url: canonical,
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: CANONICAL_ORIGIN },
    ...(view.type === "home" ? {
      telephone: "+231776679963",
      email: "afrohope033@gmail.com",
      address: { "@type": "PostalAddress", streetAddress: "Boystown Junction", addressLocality: "Lower Margibi", addressRegion: "Margibi County", addressCountry: "LR", postalCode: "1000" },
      areaServed: [{ "@type": "AdministrativeArea", name: "Liberia" }, { "@type": "Place", name: "Boystown Junction, Lower Margibi County, Liberia" }],
      sameAs: SAME_AS_PROFILES,
      image: OG_IMAGE,
    } : {}),
    ...(view.type === "programmeDetail" ? (() => {
      const course = COURSE_CATALOGUE.find((c) => c.slug === view.slug);
      const live = programs?.find((p) => programSlug(p.title, p.id) === view.slug.trim().toLowerCase());
      const liveModes = live ? programModes(live).map((m) => DELIVERY_META[m].label) : null;
      return {
        provider: { "@type": "EducationalOrganization", name: SITE_NAME, url: CANONICAL_ORIGIN },
        hasCourseInstance: {
          "@type": "CourseInstance",
          courseMode: liveModes?.length ? liveModes : course?.modes ?? ["Strictly Online Cohort-Based", "Blended Online/On-Site Cohort-Based", "Strictly On-Site Cohort-Based", "Self-Paced Learning"],
          courseWorkload: live ? (live.studyPlan || durationLabel(live)) : course?.schedule ?? "2 hours per session, 2 days a week (online cohort)",
        },
        offers: {
          "@type": "Offer",
          priceCurrency: "USD",
          price: String(live ? registrationFeeOf(live) : 5),
          category: live ? `${programmeCategoryOf(live)} registration` : "Registration package",
        },
      };
    })() : {}),
    ...(view.type === "home" ? { mainEntity: SEO_FAQS.map((faq) => ({ "@type": "Question", name: faq.q, acceptedAnswer: { "@type": "Answer", text: applyCalendarCopy(faq.a, liveCopy) } })) } : {}),
  };
  let script = document.head.querySelector<HTMLScriptElement>('script[data-aoh-page-schema="true"]');
  if (!script) {
    script = document.createElement("script");
    script.type = "application/ld+json";
    script.dataset.aohPageSchema = "true";
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(schema);
}

/** Per-article head + BlogPosting JSON-LD when a blog post loads. */
export function applyBlogPostSeo(post: BlogPostSeo) {
  const clean = (post.excerpt || "").replace(/\s+/g, " ").trim().slice(0, 160) || PAGE_COPY.blogPost.description;
  const title = `${post.title} | ${SITE_NAME}`;
  const canonical = `${CANONICAL_ORIGIN}/blog/${encodeURIComponent(post.slug)}`;
  const image = post.coverImageUrl || OG_IMAGE;
  document.title = title;
  setMeta("name", "description", clean);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", clean);
  setMeta("property", "og:url", canonical);
  setMeta("property", "og:image", image);
  setMeta("property", "og:image:alt", post.title || OG_IMAGE_ALT);
  setMeta("property", "og:type", "article");
  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", clean);
  setMeta("name", "twitter:image", image);
  setMeta("name", "twitter:image:alt", post.title || OG_IMAGE_ALT);
  if (post.publishedAt) setMeta("property", "article:published_time", post.publishedAt);
  setCanonical(canonical);

  const schema = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: clean,
    url: canonical,
    ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
    ...(post.authorName ? { author: { "@type": "Person", name: post.authorName } } : {}),
    ...(post.coverImageUrl ? { image: post.coverImageUrl } : {}),
    publisher: { "@type": "EducationalOrganization", name: SITE_NAME, url: CANONICAL_ORIGIN },
    mainEntityOfPage: canonical,
  };
  let script = document.head.querySelector<HTMLScriptElement>('script[data-aoh-post-schema="true"]');
  if (!script) {
    script = document.createElement("script");
    script.type = "application/ld+json";
    script.dataset.aohPostSchema = "true";
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(schema);
}

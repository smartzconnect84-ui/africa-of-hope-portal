import {
  Award,
  Baby,
  Briefcase,
  Building2,
  ClipboardList,
  Eye,
  Film,
  Globe2,
  GraduationCap,
  HandCoins,
  Handshake,
  Heart,
  HeartHandshake,
  HeartPulse,
  Landmark,
  Leaf,
  Lightbulb,
  Laptop,
  Megaphone,
  Search,
  ShieldCheck,
  Sprout,
  Target,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/**
 * AFRICA OF HOPE, INC. — institutional profile.
 *
 * The About page renders this official copy. Edit wording here only, so the
 * About page, CMS defaults and future brochure output stay identical.
 */

export interface AboutValue {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

export interface AboutDevelopmentArea {
  id: string;
  number: string;
  title: string;
  description: string;
  icon: LucideIcon;
  image: string;
  imageAlt: string;
  note?: string;
}

export interface AboutApproachStep {
  id: string;
  step: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

export interface AboutPartnerType {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

export interface AboutCtaLink {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

export type AboutProfile = typeof ABOUT_PROFILE;

export const ABOUT_META = {
  eyebrow: "About us · Established 2021",
  headline: "AFRICA OF HOPE, INC.",
  tagline: "Transforming Lives. Restoring Hope. Building a Better Future.",
  intro:
    "A humanitarian, educational and community development organization committed to empowering individuals, strengthening communities and creating sustainable opportunities.",
  stats: [
    { id: "founded", value: "2021", label: "Established" },
    { id: "type", value: "Non-Profit", label: "Registered organization" },
    { id: "areas", value: "7", label: "Development areas" },
    { id: "values", value: "7", label: "Core values" },
  ],
} as const;

export const ABOUT_PROFILE = {
  name: "AFRICA OF HOPE, INC.",
  established: "2021",
  organizationType: "Registered Not-for-Profit Organization",
  tagline: "Transforming Lives. Restoring Hope. Building a Better Future.",
  positioning:
    "A humanitarian, educational and community development organization committed to empowering individuals, strengthening communities and creating sustainable opportunities.",
  logo: "/logo/aoh-logo.png",
  whoWeAre: {
    id: "who-we-are",
    label: "Who we are",
    title: "More than an organization. A commitment to humanity.",
    paragraphs: [
      "AFRICA OF HOPE, INC. is an independent, registered not-for-profit organization established in 2021, committed to transforming lives, empowering communities, and creating sustainable opportunities for individuals and families across Liberia and beyond.",
      "Founded on the belief that every individual deserves dignity, opportunity, quality education, healthcare and the chance to build a better future, the organization addresses critical social and developmental challenges through practical interventions, community-centered initiatives, capacity building and sustainable development programs.",
      "Through its diverse development arms, AFRICA OF HOPE, INC. brings together education, professional training, rehabilitation, medical and healthcare initiatives, agriculture, media and entertainment, advocacy, and humanitarian development.",
      "Our approach recognizes that meaningful development requires more than one intervention. We therefore seek to connect education with health, economic empowerment, social awareness, agricultural development and humanitarian support to create lasting improvements in people's lives.",
      "AFRICA OF HOPE, INC. is more than an organization; it is a commitment to humanity, a platform for transformation and a movement dedicated to making hope practical.",
    ],
    highlights: [
      { label: "Established", value: "2021" },
      { label: "Organization type", value: "Registered Not-for-Profit" },
      { label: "Focus", value: "Humanitarian, educational & community development" },
      { label: "Reach", value: "Liberia and beyond" },
    ],
  },
  vision: {
    label: "Our Vision",
    title: "Empowered, healthy and sustainable communities.",
    statement:
      "To build empowered, healthy, educated and economically sustainable communities where every individual has equal opportunities to realize their potential and live a dignified, productive and meaningful life.",
  },
  mission: {
    label: "Our Mission",
    title: "Transforming lives. Strengthening communities.",
    statement:
      "To transform lives and strengthen communities through accessible education, professional development, healthcare initiatives, rehabilitation, agricultural advancement, media, advocacy and sustainable humanitarian interventions.",
  },
  values: {
    id: "core-values",
    label: "Our Core Values",
    title: "The principles behind every decision.",
    subtitle: "Seven values guide how we serve people, build partnerships and deliver programs.",
    items: [
      { id: "humanity", title: "Humanity", description: "Putting people and human dignity first.", icon: HeartHandshake },
      { id: "integrity", title: "Integrity", description: "Upholding honesty, transparency and accountability.", icon: ShieldCheck },
      { id: "empowerment", title: "Empowerment", description: "Equipping individuals with knowledge, skills and opportunities.", icon: Lightbulb },
      { id: "inclusiveness", title: "Inclusiveness", description: "Promoting equal opportunities and community participation.", icon: Users },
      { id: "innovation", title: "Innovation", description: "Embracing practical solutions and creative approaches.", icon: Sprout },
      { id: "sustainability", title: "Sustainability", description: "Building lasting solutions that strengthen communities.", icon: Leaf },
      { id: "compassion", title: "Compassion", description: "Serving individuals and communities with empathy and commitment.", icon: Heart },
    ] satisfies AboutValue[],
  },
  developmentAreas: {
    id: "development-areas",
    label: "Our Seven Development Areas",
    title: "Seven areas of focus. One connected vision.",
    subtitle:
      "Our work brings together education, health, livelihood, creativity, advocacy and care for vulnerable people.",
    note:
      "These seven development areas express our priorities and aspirations. Planned initiatives are not yet operational facilities or services.",
    items: [
      {
        id: "education",
        number: "01",
        title: "Education & Professional Development",
        description:
          "Accessible education, vocational training, professional studies, practical skills development and lifelong learning.",
        icon: GraduationCap,
        image: "/about/education.webp",
        imageAlt: "Adult learners and a teacher in a bright vocational training classroom in Liberia",
      },
      {
        id: "rehabilitation",
        number: "02",
        title: "Rehabilitation & Social Reintegration",
        description:
          "Supporting rehabilitation, recovery, personal development and the reintegration of vulnerable individuals into society.",
        icon: HeartHandshake,
        image: "/about/rehabilitation.webp",
        imageAlt: "Adults learning practical skills together with a mentor in a community workshop",
      },
      {
        id: "healthcare",
        number: "03",
        title: "Medical & Healthcare Initiatives",
        description:
          "Promoting healthcare access, medical outreach, health education and community wellness initiatives.",
        icon: HeartPulse,
        image: "/about/healthcare.webp",
        imageAlt: "A community health worker supporting a mother and child at an outreach clinic",
      },
      {
        id: "agriculture",
        number: "04",
        title: "Agriculture & Food Security",
        description:
          "Advancing agricultural productivity, food security, sustainable farming and livelihood opportunities.",
        icon: Sprout,
        image: "/about/agriculture.webp",
        imageAlt: "Farmers working together in a green field in Liberia at golden hour",
      },
      {
        id: "media",
        number: "05",
        title: "Media & Entertainment",
        description:
          "Using media, journalism, communication and creative platforms to educate, inform, inspire and promote positive social change.",
        icon: Film,
        image: "/about/media.webp",
        imageAlt: "Young media professionals filming and interviewing a community member",
      },
      {
        id: "advocacy",
        number: "06",
        title: "Advocacy & Community Empowerment",
        description:
          "Promoting public awareness, social responsibility, community participation and positive societal transformation.",
        icon: Megaphone,
        image: "/about/hero-community.webp",
        imageAlt: "A hopeful community walking together along a path at sunrise",
      },
      {
        id: "child-welfare",
        number: "07",
        title: "Orphanage & Child Welfare Development",
        description:
          "Advancing plans for child protection, orphan care, welfare, support and improved opportunities for vulnerable children.",
        icon: Baby,
        image: "/about/child-welfare.webp",
        imageAlt: "Children reading books with a caring mentor under a shade tree",
        note: "Planned development aspiration",
      },
    ] satisfies AboutDevelopmentArea[],
  },
  schoolArm: {
    id: "school-arm",
    eyebrow: "Our Educational Arm",
    name: "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES",
    title: "Practical learning that opens doors.",
    description:
      "The School of Professional Studies is the educational and professional development arm of AFRICA OF HOPE, INC. It promotes accessible, practical and skills-based learning for learners in Liberia and beyond.",
    highlights: [
      { id: "professional", label: "Professional studies", icon: Award },
      { id: "vocational", label: "Vocational and practical training", icon: Wrench },
      { id: "certificates", label: "Certificate and diploma programs", icon: GraduationCap },
      { id: "online", label: "Self-paced online learning", icon: Laptop },
      { id: "onsite", label: "Physical onsite training", icon: Users },
      { id: "entrepreneurship", label: "Entrepreneurship and career development", icon: Briefcase },
    ],
    cta: { id: "school", label: "Explore the School of Professional Studies", href: "/", icon: GraduationCap } satisfies AboutCtaLink,
  },
  approach: {
    id: "how-we-create-change",
    label: "Our Approach",
    title: "HOW WE CREATE CHANGE",
    subtitle:
      "We believe meaningful change requires more than good intentions. It requires practical action, collaboration and a real understanding of people's needs.",
    steps: [
      {
        id: "identify",
        step: "01",
        title: "Identify community needs",
        description: "We listen to communities and look closely at the real needs people face.",
        icon: Search,
      },
      {
        id: "develop",
        step: "02",
        title: "Develop practical interventions",
        description: "We design useful, community-centered programs that respond to those needs.",
        icon: ClipboardList,
      },
      {
        id: "partner",
        step: "03",
        title: "Build strategic partnerships",
        description: "We work with institutions, donors, volunteers and local leaders to go further together.",
        icon: Handshake,
      },
      {
        id: "sustain",
        step: "04",
        title: "Promote sustainable outcomes",
        description: "We aim for lasting benefits that strengthen people, families and communities.",
        icon: Leaf,
      },
    ] satisfies AboutApproachStep[],
  },
  partnerships: {
    id: "partnerships",
    label: "Partnerships & Collaboration",
    title: "Shared purpose. Stronger communities.",
    description:
      "We are committed to working with partners who share our vision for dignified, healthy and self-reliant communities. Collaboration helps us turn our development priorities into practical, lasting results.",
    types: [
      { id: "government", title: "Government institutions", description: "Public bodies and local agencies that support community development.", icon: Landmark },
      { id: "international", title: "International development organizations", description: "Global partners with experience in sustainable development.", icon: Globe2 },
      { id: "ngos", title: "NGOs and civil society organizations", description: "Local and international groups that serve communities.", icon: HeartHandshake },
      { id: "education", title: "Educational institutions", description: "Schools and learning centers that share knowledge and training capacity.", icon: GraduationCap },
      { id: "private", title: "Private-sector organizations", description: "Businesses that can offer expertise, resources or opportunity.", icon: Building2 },
      { id: "donors", title: "Philanthropists and donors", description: "Individuals and foundations that support meaningful change.", icon: HandCoins },
      { id: "volunteers", title: "Volunteers and community leaders", description: "People who give their time, skills and local knowledge.", icon: Users },
    ] satisfies AboutPartnerType[],
    cta: {
      heading: "Partner With Us to Make Hope Practical.",
      body:
        "Whether you can offer expertise, resources, networks or time, we welcome a conversation about working together.",
      button: { id: "partner", label: "Partner With Us", href: "/?section=support&support=partner", icon: Handshake } satisfies AboutCtaLink,
    },
  },
  finalCta: {
    id: "be-part-of-the-change",
    label: "Get Involved",
    title: "BE PART OF THE CHANGE.",
    body:
      "Whether you are an institution, donor, development partner, volunteer, professional or community advocate, there is an opportunity to contribute to meaningful transformation.",
    buttons: [
      { id: "partner", label: "Partner With Us", href: "/?section=support&support=partner", icon: Handshake },
      { id: "support", label: "Support Our Mission", href: "/?section=support&support=donation", icon: HeartHandshake },
      { id: "programs", label: "Explore Our Programs", href: "/programmes", icon: GraduationCap },
      { id: "contact", label: "Contact Us", href: "/?section=contact", icon: Eye },
    ] satisfies AboutCtaLink[],
  },
  quickNav: [
    { id: "who-we-are", label: "Who We Are" },
    { id: "vision-mission", label: "Vision & Mission" },
    { id: "core-values", label: "Core Values" },
    { id: "development-areas", label: "Development Areas" },
    { id: "school-arm", label: "School of Professional Studies" },
    { id: "how-we-create-change", label: "How We Create Change" },
    { id: "partnerships", label: "Partnerships" },
    { id: "be-part-of-the-change", label: "Be Part of the Change" },
  ],
} as const;

/** Mission/Vision cards kept for the homepage summary section. */
export const ABOUT_MISSION = [
  {
    id: "mission",
    eyebrow: "Our mission",
    title: "What we do",
    icon: Target,
    body: [ABOUT_PROFILE.mission.statement],
  },
  {
    id: "vision",
    eyebrow: "Our vision",
    title: "Where we are going",
    icon: Eye,
    body: [ABOUT_PROFILE.vision.statement],
  },
  {
    id: "purpose",
    eyebrow: "Our purpose",
    title: "Why we exist",
    icon: Handshake,
    body: [
      "To bridge opportunity gaps, strengthen human capacity, support vulnerable populations and encourage sustainable community development.",
    ],
  },
] as const;

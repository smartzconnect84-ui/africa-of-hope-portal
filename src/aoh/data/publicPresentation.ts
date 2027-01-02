import * as approved from './aboutContent';
import { DEFAULT_CALENDAR_COPY } from '../lib/academicCalendar';
import type { LucideIcon } from 'lucide-react';
import { resolveIcon } from '@/aoh/components/home/icons';

export interface PublicCard {
  id: string; title: string; eyebrow: string; body: string; icon: string;
  /** Optional photo for this card (for example a Development Area photo). */
  image?: string;
  imageAlt?: string;
  /** Optional badge or short note shown on the card. */
  note?: string;
}
export interface PublicBlock {
  id: string; eyebrow: string; title: string; subtitle: string; body: string;
  icon: string; image: string;
  imageAlt?: string;
  /** Optional button shown by sections that support one (for example the School arm). */
  ctaLabel?: string;
  ctaHref?: string;
  cards: PublicCard[];
}
export interface AboutCta { id: string; label: string; href: string; icon: string }
export interface AboutHighlight { id: string; label: string; value: string }
export interface AboutLabels {
  officialIdentity: string;
  quoteCaption: string;
  promiseTitle: string;
  promiseBody: string;
  partnershipAsideLabel: string;
  backToTop: string;
}
export interface AboutContent {
  eyebrow: string; title: string; tagline: string; intro: string;
  /** Logo shown on the About hero and identity card; blank uses the site logo. */
  logo?: string;
  organizationType?: string;
  established?: string;
  stats: { id: string; value: string; label: string }[];
  highlights?: AboutHighlight[];
  ctas: AboutCta[];
  heroCtas?: AboutCta[];
  partnershipCta?: { heading: string; body: string; button: AboutCta };
  labels?: Partial<AboutLabels>;
  sections: PublicBlock[];
}
const iconName = (icon?: LucideIcon) => icon?.displayName || 'Sparkles';
const block = (id: string, eyebrow: string, title: string, subtitle = '', body = '', icon = 'Sparkles', image = ''): PublicBlock => ({ id, eyebrow, title, subtitle, body, icon, image, cards: [] });
const profile = approved.ABOUT_PROFILE;
const whoWeAre = profile.whoWeAre;
interface CardSeed {
  id: string; title?: string; label?: string; description?: string; body?: string; icon?: LucideIcon;
  number?: string; step?: string; eyebrow?: string; image?: string; imageAlt?: string; note?: string;
}
const cardList = (
  id: string,
  eyebrow: string,
  title: string,
  items: readonly CardSeed[],
  extra: Partial<PublicBlock> = {},
): PublicBlock => ({
  id,
  eyebrow,
  title,
  subtitle: extra.subtitle ?? '',
  body: extra.body ?? '',
  icon: extra.icon ?? 'Sparkles',
  image: extra.image ?? '',
  imageAlt: extra.imageAlt,
  ctaLabel: extra.ctaLabel,
  ctaHref: extra.ctaHref,
  cards: items.map((item) => ({
    id: item.id,
    title: item.title || item.label || '',
    eyebrow: item.number || item.step || item.eyebrow || '',
    body: item.description || item.body || '',
    icon: iconName(item.icon),
    image: item.image,
    imageAlt: item.imageAlt,
    note: item.note,
  })),
});

export const DEFAULT_ABOUT_LABELS: AboutLabels = {
  officialIdentity: 'Official identity',
  quoteCaption: `${profile.name} · Established ${profile.established}`,
  promiseTitle: 'Our promise',
  promiseBody: 'Making hope practical through education, health, dignity and sustainable opportunity.',
  partnershipAsideLabel: 'Partnership',
  backToTop: 'Back to the top of our story',
};
export const DEFAULT_HERO_CTAS: AboutCta[] = [
  { id: 'partner', label: 'Partner With Us', href: '/?section=support&support=partner', icon: 'Handshake' },
  { id: 'programs', label: 'Explore Our Programs', href: '/programmes', icon: 'GraduationCap' },
  { id: 'support', label: 'Support Our Mission', href: '/?section=support&support=donation', icon: 'HeartHandshake' },
];
export const DEFAULT_PARTNERSHIP_CTA = {
  heading: profile.partnerships.cta.heading,
  body: profile.partnerships.cta.body,
  button: {
    id: profile.partnerships.cta.button.id,
    label: profile.partnerships.cta.button.label,
    href: profile.partnerships.cta.button.href,
    icon: iconName(profile.partnerships.cta.button.icon),
  },
};

export const DEFAULT_ABOUT: AboutContent = {
  eyebrow: approved.ABOUT_META.eyebrow,
  title: profile.name,
  tagline: profile.tagline,
  intro: profile.positioning,
  logo: '',
  organizationType: profile.organizationType,
  established: profile.established,
  stats: approved.ABOUT_META.stats.map((s) => ({ ...s })),
  highlights: whoWeAre.highlights.map((item, index) => ({ id: `fact-${index + 1}`, label: item.label, value: item.value })),
  heroCtas: DEFAULT_HERO_CTAS.map((cta) => ({ ...cta })),
  partnershipCta: { ...DEFAULT_PARTNERSHIP_CTA, button: { ...DEFAULT_PARTNERSHIP_CTA.button } },
  labels: { ...DEFAULT_ABOUT_LABELS },
  ctas: profile.finalCta.buttons.map((cta) => ({ id: cta.id, label: cta.label, href: cta.href, icon: iconName(cta.icon) })),
  sections: [
    block('about-summary', 'Organization at a glance', profile.name, profile.tagline, whoWeAre.paragraphs.slice(0, 3).join('\n\n'), 'Sparkles'),
    block(whoWeAre.id, whoWeAre.label, whoWeAre.title, '', whoWeAre.paragraphs.join('\n\n'), 'Users'),
    cardList('vision-mission', 'Vision & Mission', 'A clear direction. A practical purpose.', [
      { id: 'vision', eyebrow: profile.vision.label, title: profile.vision.title, description: profile.vision.statement, icon: approved.ABOUT_MISSION[1].icon },
      { id: 'mission', eyebrow: profile.mission.label, title: profile.mission.title, description: profile.mission.statement, icon: approved.ABOUT_MISSION[0].icon },
    ]),
    cardList(profile.values.id, profile.values.label, profile.values.title, profile.values.items, { subtitle: profile.values.subtitle }),
    cardList(profile.developmentAreas.id, profile.developmentAreas.label, profile.developmentAreas.title, profile.developmentAreas.items, {
      subtitle: profile.developmentAreas.subtitle,
      body: profile.developmentAreas.note,
    }),
    cardList(profile.schoolArm.id, profile.schoolArm.eyebrow, profile.schoolArm.name, profile.schoolArm.highlights, {
      subtitle: profile.schoolArm.title,
      body: profile.schoolArm.description,
      image: '/about/education.webp',
      imageAlt: 'Learners at Africa of Hope School of Professional Studies',
      ctaLabel: profile.schoolArm.cta.label,
      ctaHref: profile.schoolArm.cta.href,
    }),
    cardList(profile.approach.id, profile.approach.label, profile.approach.title, profile.approach.steps, { subtitle: profile.approach.subtitle }),
    cardList(profile.partnerships.id, profile.partnerships.label, profile.partnerships.title, profile.partnerships.types, { subtitle: profile.partnerships.description }),
    { ...block(profile.finalCta.id, profile.finalCta.label, profile.finalCta.title, '', profile.finalCta.body, 'Handshake', '/about/hero-community.webp'), imageAlt: 'A hopeful community walking together along a path at sunrise' },
  ],
};
export const DEFAULT_PRESENTATION = { font: 'manrope', iconWeight: 'normal' };

export interface ProgramPopupSettings {
  enabled: boolean;
  /** Badge shown above the popup image. */
  badge: string;
  /** Category text used when a programme has no category. */
  categoryFallback: string;
  /** Description text used when a programme has no description and no custom description is set. */
  descriptionFallback: string;
  /** Custom heading. Leave blank to use the promoted programme title. */
  title: string;
  /** Custom description. Leave blank to use the promoted programme description. */
  description: string;
  /** Custom image upload. Leave blank to use the promoted programme image. */
  image: string;
  exploreLabel: string;
  applyLabel: string;
  /** Seconds before the first popup. */
  firstDelaySeconds: number;
  /** Seconds to wait after a visitor closes the popup. */
  repeatDelaySeconds: number;
  /** How many times the popup may show per browser session. */
  maxPerSession: number;
  /** Programmes to promote. Empty means all published programmes. */
  programIds: string[];
}
export const DEFAULT_PROGRAM_POPUP: ProgramPopupSettings = {
  enabled: true,
  badge: DEFAULT_CALENDAR_COPY.openingBadge,
  categoryFallback: 'Certificate programme',
  descriptionFallback: 'Practical, mentor-supported training with a verifiable certificate.',
  title: '',
  description: '',
  image: '',
  exploreLabel: 'Programs',
  applyLabel: 'Apply Now',
  firstDelaySeconds: 15,
  repeatDelaySeconds: 60,
  maxPerSession: 3,
  programIds: [],
};
export const DEFAULT_PWA = {
  name: 'AFRICA OF HOPE', shortName: 'AFRICA OF HOPE',
  description: 'Education, professional training and community empowerment.',
  icon192: '/icons/icon-192.png', icon512: '/icons/icon-512.png',
  maskable: '/icons/maskable-512.png', touchIcon: '/icons/apple-touch-icon.png',
  splashImage: '/logo/aoh-logo.png', splashText: 'AFRICA OF HOPE',
  themeColor: '#16803C', backgroundColor: '#FFFFFF',
  display: 'standalone' as 'standalone' | 'minimal-ui' | 'browser' | 'fullscreen',
  orientation: 'any' as 'any' | 'portrait' | 'landscape',
  requireInstall: true,
  installTitle: 'Install the {app} app to continue',
  installIntro: 'The app gives you one-tap access from your Home Screen or desktop, full-screen pages and offline access to pages you visited.',
  installSteps: '',
};
export interface CampusGalleryItem { id: string; caption: string; tag: string; image: string }
export interface CampusEventItem { id: string; title: string; date: string; venue: string; note: string }
export interface CampusJobItem { id: string; title: string; org: string; type: string; pay: string; applyNote: string }
export interface CampusSpotlight { id: string; name: string; role: string; text: string }
export interface CampusAidItem { id: string; title: string; cover: string; who: string }
export interface CampusResourceItem { id: string; title: string; meta: string; href: string }
export interface CampusFeePlan { id: string; title: string; amount: string; note: string }
export interface CampusLifeSettings {
  enabled: boolean;
  eyebrow: string; title: string; subtitle: string; body: string;
  galleryTitle: string; galleryNote: string;
  gallery: CampusGalleryItem[];
  events: CampusEventItem[];
  jobs: CampusJobItem[];
  spotlights: CampusSpotlight[];
  aid: CampusAidItem[];
  resources: CampusResourceItem[];
  feePlans: CampusFeePlan[];
  /** Editable intro copy per tab, keyed by tab id. Public viewers see only this published copy. */
  sectionTitles: Record<string, string>;
  sectionBodies: Record<string, string>;
  /** Internship target hours + guide text shown above the logbook. */
  internshipTarget: number;
  feesNote: string;
  transcriptNote: string;
  tabs: Record<string, boolean>;
}
export const CAMPUS_TABS = [
  { id: 'gallery', label: 'Gallery' },
  { id: 'events', label: 'Events' },
  { id: 'careers', label: 'Alumni & Jobs' },
  { id: 'internship', label: 'Internship' },
  { id: 'scholarships', label: 'Scholarships' },
  { id: 'transcripts', label: 'Transcripts' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'library', label: 'Library' },
  { id: 'fees', label: 'Fees & Pay' },
  { id: 'vacancies', label: 'Vacancies' },
  { id: 'businesses', label: 'Businesses' },
  { id: 'reference-letters', label: 'Reference letters' },
  { id: 'prep-pack', label: 'Entrance prep' },
  { id: 'yearbook', label: 'Yearbook' },
];
export const DEFAULT_CAMPUS_LIFE: CampusLifeSettings = {
  enabled: true,
  eyebrow: 'Campus life',
  title: 'Life at Africa of Hope',
  subtitle: 'Study, community and careers in one place.',
  body: 'Explore verified campus photos, school-published events, current vacancies, approved alumni businesses and the moderated graduation yearbook.',
  galleryTitle: 'Campus gallery',
  galleryNote: 'Campus photos shared by the school community.',
  gallery: [],
  events: [],
  jobs: [],
  spotlights: [],
  aid: [],
  resources: [],
  feePlans: [],
  sectionTitles: {
    gallery: 'Campus gallery',
    events: 'Open events',
    careers: 'Jobs & internships board',
    internship: 'Log practical hours',
    scholarships: 'Scholarships & sponsors',
    transcripts: 'Request a document',
    feedback: 'Course feedback',
    library: 'Library & downloads',
    fees: 'Fees & payment plans',
    vacancies: 'Staff vacancies',
    businesses: 'Alumni businesses',
    'reference-letters': 'Reference letters',
    'prep-pack': 'Entrance prep',
    yearbook: 'Graduation yearbook',
  },
  sectionBodies: {
  events: 'Official event details are published here by the school.',
  vacancies: 'Current staff vacancies and applications are managed through the live school system.',
  businesses: 'Approved alumni-owned businesses are listed here.',
  yearbook: 'Graduate entries are reviewed by school staff before they appear publicly.',
  },
  internshipTarget: 240,
  feesNote: 'Fee balances and receipts are available to signed-in students through the secure portal.',
  transcriptNote: 'Document requests are handled through the secure student portal.',
  tabs: { gallery: true, events: true, careers: true, internship: true, scholarships: true, transcripts: true, feedback: true, library: true, fees: true, vacancies: true, businesses: true, 'reference-letters': true, 'prep-pack': true, yearbook: true },
};
/** Modern nonprofit homepage flow (mission-first, donor + student journey).
 *  Hero → trust snapshot (summary) → offer (programmes) → proof (impact) →
 *  how to join (admissions) → reasons (features) → story (about) →
 *  experience (campus-life) → people (team) → updates (blog) → objections
 *  (faq) → generosity (support) → assurance (verify) → talk (contact) →
 *  stay in touch (newsletter) → final call (cta). CMS-saved `publicLayout`
 *  arrays still win; this default only shapes fresh sites and the
 *  reader/tab order fallback. No copy is changed. */
export const DEFAULT_LAYOUT = ['summary', 'programmes', 'impact', 'admissions', 'features', 'about', 'campus-life', 'team', 'blog', 'faq', 'support', 'verify', 'contact', 'newsletter', 'cta'];
/** Pre-restructure orders, kept so saved CMS layouts that exactly match
 *  either can be migrated forward to the modern order exactly once. */
export const LEGACY_DEFAULT_LAYOUT = ['summary', 'programmes', 'about', 'features', 'impact', 'team', 'blog', 'support', 'admissions', 'faq', 'verify', 'newsletter', 'contact', 'cta'];
/** Intermediate relevance order shipped earlier — also migrates forward. */
export const LEGACY_RELEVANCE_LAYOUT = ['summary', 'programmes', 'impact', 'about', 'features', 'admissions', 'team', 'campus-life', 'blog', 'faq', 'verify', 'support', 'newsletter', 'contact', 'cta'];
export function paragraphText(text: string) { return text.split(/\n\s*\n/).filter(Boolean); }

/** Sentences the owner removed via visual edits. Published CMS bodies may still
 *  contain them (Supabase website settings), so filter them at render time.
 *  Matching is substring-based to survive curly/straight apostrophe differences. */
export const REMOVED_ABOUT_PHRASES = [
  'As a parent organization, AFRICA OF HOPE brings these diverse areas',
  'We are committed to a people-centered approach',
  'lasting transformation happens when compassion',
  'approach places people first',
  'builds opp',
  'shapes our broad approach to community',
  'guided by the belief that when people rece',
  'School of Professional Studies offers both online',
  'require more than temporary',
  'creating pathways through which',
  'appropriate initiatives and partnerships',
  'encourage initiatives that help communities',
  'television, digital media, creative arts',
  'envisions a future in which more people',
  'Our future is rooted in a simple belief',
  'Every meaningful transformation begins with people',
  'Your time, ideas, skills, resources',
  'Your support can inspire hope',
  'we believe unity, compassion',
  'We remain committed to pursuing our mission with compassi',
  'was established in 2021 with a commitment',
  'A people-centered vision',
  'A connected approach',
  'more than an organization; it is a commitment to humanity',
  'a movement dedicated to making hope practical',
];
export const REPLACEMENT_ORG_PARAGRAPH =
  'We believe every person deserves dignity, opportunity, access to knowledge, and the chance to build a better future. Guided by this conviction, we pursue initiatives that respond to community needs, develop human potential, and contribute to meaningful social and economic progress.\n\nOur work spans education and professional training, healthcare initiatives, rehabilitation, agriculture, media and entertainment, advocacy, humanitarian outreach, and child welfare development.';
export function cleanAboutBody(body: string) {
  return paragraphText(body || '')
    .map((p) =>
      p.includes('brings eight') || p.includes('organization brings eight') || p.includes('organisation brings eight')
        ? REPLACEMENT_ORG_PARAGRAPH
        : p,
    )
    .filter((p) => !REMOVED_ABOUT_PHRASES.some((s) => p.includes(s)))
    .join('\n\n');
}
export function cleanAboutParagraphs(body: string) {
  return paragraphText(cleanAboutBody(body));
}
export type ResolvedAboutProfile = typeof approved.ABOUT_PROFILE & {
  visionMission: { id: string; label: string; title: string; subtitle: string };
  heroCtas: { id: string; label: string; href: string; icon: LucideIcon }[];
  labels: AboutLabels;
  schoolArm: typeof approved.ABOUT_PROFILE['schoolArm'] & { title: string; description: string; image: string; imageAlt: string };
  partnerships: typeof approved.ABOUT_PROFILE['partnerships'] & { asideLabel: string };
  finalCta: typeof approved.ABOUT_PROFILE['finalCta'] & { image: string; imageAlt: string };
};

export function resolveAboutProfile(content: AboutContent): ResolvedAboutProfile {
  const fallback = approved.ABOUT_PROFILE;
  const section = (id: string) => (content.sections || []).find((s) => s.id === id);
  const cardsOf = (id: string) => section(id)?.cards ?? [];
  const text = (v: string | undefined, fb: string) => (v && String(v).trim() ? String(v) : fb);
  const paras = (body: string | undefined, fb: readonly string[]) => {
    const p = cleanAboutParagraphs(body || '');
    return p.length ? p : [...fb];
  };
  const labels: AboutLabels = { ...DEFAULT_ABOUT_LABELS, ...(content.labels || {}) };

  const whoSec = section(fallback.whoWeAre.id);
  const savedHighlights = Array.isArray(content.highlights)
    ? content.highlights.filter((item) => item && String(item.label || '').trim() && String(item.value || '').trim())
    : [];
  const whoWeAre = {
    ...fallback.whoWeAre,
    label: text(whoSec?.eyebrow, fallback.whoWeAre.label),
    title: text(whoSec?.title, fallback.whoWeAre.title),
    paragraphs: paras(whoSec?.body, fallback.whoWeAre.paragraphs),
    highlights: Array.isArray(content.highlights) ? savedHighlights : fallback.whoWeAre.highlights,
  };

  const vmSec = section('vision-mission');
  const visionMission = {
    id: 'vision-mission',
    label: text(vmSec?.eyebrow, 'Vision & Mission'),
    title: text(vmSec?.title, 'A clear direction. A practical purpose.'),
    subtitle: text(vmSec?.subtitle, ''),
  };
  const vmCards = cardsOf('vision-mission');
  const visionCard = vmCards.find((c) => c.id === 'vision');
  const missionCard = vmCards.find((c) => c.id === 'mission');
  const vision = {
    label: text(visionCard?.eyebrow, fallback.vision.label),
    title: text(visionCard?.title, fallback.vision.title),
    statement: text(visionCard?.body, fallback.vision.statement),
  };
  const mission = {
    label: text(missionCard?.eyebrow, fallback.mission.label),
    title: text(missionCard?.title, fallback.mission.title),
    statement: text(missionCard?.body, fallback.mission.statement),
  };

  const valSec = section(fallback.values.id);
  const valCards = cardsOf(fallback.values.id);
  const values = {
    id: fallback.values.id,
    label: text(valSec?.eyebrow, fallback.values.label),
    title: text(valSec?.title, fallback.values.title),
    subtitle: text(valSec?.subtitle, fallback.values.subtitle),
    items: valCards.length
      ? valCards.map((c, i) => ({
          id: c.id,
          title: text(c.title, fallback.values.items[i]?.title ?? c.title),
          description: text(c.body, fallback.values.items[i]?.description ?? ''),
          icon: resolveIcon(c.icon, fallback.values.items[i]?.icon),
        }))
      : [...fallback.values.items],
  };

  const devSec = section(fallback.developmentAreas.id);
  const devCards = cardsOf(fallback.developmentAreas.id);
  const devItems = devSec
    ? devCards.map((c, i) => {
        const code = fallback.developmentAreas.items.find((x) => x.id === c.id) ?? fallback.developmentAreas.items[i];
        return {
          id: c.id,
          number: text(c.eyebrow, code?.number ?? String(i + 1).padStart(2, '0')),
          title: text(c.title, code?.title ?? c.title),
          description: text(c.body, code?.description ?? ''),
          icon: resolveIcon(c.icon, code?.icon),
          image: text(c.image, code?.image ?? fallback.developmentAreas.items[0]?.image ?? ''),
          imageAlt: text(c.imageAlt, code?.imageAlt ?? ''),
          note: c.note !== undefined ? (String(c.note).trim() ? String(c.note) : undefined) : code?.note,
        };
      })
    : [...fallback.developmentAreas.items];
  const developmentAreas = {
    id: fallback.developmentAreas.id,
    label: text(devSec?.eyebrow, fallback.developmentAreas.label),
    title: text(devSec?.title, fallback.developmentAreas.title),
    subtitle: text(devSec?.subtitle, fallback.developmentAreas.subtitle),
    note: text(devSec?.body, fallback.developmentAreas.note),
    items: devItems,
  };

  const schoolSec = section(fallback.schoolArm.id);
  const schoolCards = cardsOf(fallback.schoolArm.id);
  const schoolArm = {
    ...fallback.schoolArm,
    id: fallback.schoolArm.id,
    eyebrow: text(schoolSec?.eyebrow, fallback.schoolArm.eyebrow),
    name: text(schoolSec?.title, fallback.schoolArm.name),
    title: text(schoolSec?.subtitle, fallback.schoolArm.title),
    description: text(schoolSec?.body, fallback.schoolArm.description),
    image: text(schoolSec?.image, '/about/education.webp'),
    imageAlt: text(schoolSec?.imageAlt, 'Learners at Africa of Hope School of Professional Studies'),
    cta: {
      id: fallback.schoolArm.cta.id,
      label: text(schoolSec?.ctaLabel, fallback.schoolArm.cta.label),
      href: text(schoolSec?.ctaHref, fallback.schoolArm.cta.href),
      icon: fallback.schoolArm.cta.icon,
    },
    highlights: schoolCards.length
      ? schoolCards.map((c, i) => ({
          id: c.id,
          label: text(c.title, fallback.schoolArm.highlights[i]?.label ?? c.title),
          icon: resolveIcon(c.icon, fallback.schoolArm.highlights[i]?.icon),
        }))
      : [...fallback.schoolArm.highlights],
  };

  const appSec = section(fallback.approach.id);
  const appCards = cardsOf(fallback.approach.id);
  const approach = {
    id: fallback.approach.id,
    label: text(appSec?.eyebrow, fallback.approach.label),
    title: text(appSec?.title, fallback.approach.title),
    subtitle: text(appSec?.subtitle, fallback.approach.subtitle),
    steps: appCards.length
      ? appCards.map((c, i) => {
          const code = fallback.approach.steps.find((x) => x.id === c.id) ?? fallback.approach.steps[i];
          return {
            id: c.id,
            step: text(c.eyebrow, code?.step ?? String(i + 1).padStart(2, '0')),
            title: text(c.title, code?.title ?? c.title),
            description: text(c.body, code?.description ?? ''),
            icon: resolveIcon(c.icon, code?.icon),
          };
        })
      : [...fallback.approach.steps],
  };

  const partSec = section(fallback.partnerships.id);
  const partCards = cardsOf(fallback.partnerships.id);
  const savedPartnershipCta = content.partnershipCta;
  const savedPartnershipButton = savedPartnershipCta?.button || DEFAULT_PARTNERSHIP_CTA.button;
  const fallbackPartnerButton = fallback.partnerships.cta.button;
  const partnerships = {
    ...fallback.partnerships,
    id: fallback.partnerships.id,
    label: text(partSec?.eyebrow, fallback.partnerships.label),
    title: text(partSec?.title, fallback.partnerships.title),
    description: text(partSec?.subtitle || partSec?.body, fallback.partnerships.description),
    asideLabel: labels.partnershipAsideLabel,
    cta: {
      heading: text(savedPartnershipCta?.heading, fallback.partnerships.cta.heading),
      body: text(savedPartnershipCta?.body, fallback.partnerships.cta.body),
      button: {
        id: savedPartnershipButton.id || fallbackPartnerButton.id,
        label: text(savedPartnershipButton.label, fallbackPartnerButton.label),
        href: text(savedPartnershipButton.href, fallbackPartnerButton.href),
        icon: resolveIcon(savedPartnershipButton.icon, fallbackPartnerButton.icon),
      },
    },
    types: partCards.length
      ? partCards.map((c, i) => {
          const code = fallback.partnerships.types.find((x) => x.id === c.id) ?? fallback.partnerships.types[i];
          return {
            id: c.id,
            title: text(c.title, code?.title ?? c.title),
            description: text(c.body, code?.description ?? ''),
            icon: resolveIcon(c.icon, code?.icon),
          };
        })
      : [...fallback.partnerships.types],
  };

  const finalSec = section(fallback.finalCta.id);
  const finalCta = {
    id: fallback.finalCta.id,
    label: text(finalSec?.eyebrow, fallback.finalCta.label),
    title: text(finalSec?.title, fallback.finalCta.title),
    body: text(finalSec?.body, fallback.finalCta.body),
    image: text(finalSec?.image, '/about/hero-community.webp'),
    imageAlt: text(finalSec?.imageAlt, ''),
    buttons: content.ctas?.length
      ? content.ctas.map((c) => {
          const code = fallback.finalCta.buttons.find((x) => x.id === c.id);
          return {
            id: c.id,
            label: c.label,
            href: c.href,
            icon: resolveIcon(c.icon, code?.icon),
          };
        })
      : [...fallback.finalCta.buttons],
  };

  const heroCtas: ResolvedAboutProfile['heroCtas'] = (Array.isArray(content.heroCtas) ? content.heroCtas : DEFAULT_HERO_CTAS).map((cta, index) => {
    const code = DEFAULT_HERO_CTAS.find((item) => item.id === cta.id) || DEFAULT_HERO_CTAS[index] || DEFAULT_HERO_CTAS[0];
    return {
      id: cta.id || `hero-cta-${index + 1}`,
      label: text(cta.label, code.label),
      href: text(cta.href, code.href),
      icon: resolveIcon(cta.icon, resolveIcon(code.icon)),
    };
  });

  const quickNav = [
    { id: whoWeAre.id, label: whoWeAre.label },
    { id: visionMission.id, label: visionMission.label },
    { id: values.id, label: values.label },
    { id: developmentAreas.id, label: developmentAreas.label },
    { id: schoolArm.id, label: schoolArm.eyebrow },
    { id: approach.id, label: approach.label },
    { id: partnerships.id, label: partnerships.label },
    { id: finalCta.id, label: finalCta.label },
  ];

  return {
    name: text(content.title, fallback.name),
    established: text(content.established, fallback.established),
    organizationType: text(content.organizationType, fallback.organizationType),
    tagline: text(content.tagline, fallback.tagline),
    positioning: text(content.intro, fallback.positioning),
    logo: text(content.logo, fallback.logo),
    whoWeAre,
    vision,
    mission,
    visionMission,
    values,
    developmentAreas,
    schoolArm,
    approach,
    partnerships,
    finalCta,
    heroCtas,
    labels,
    quickNav,
  } as unknown as ResolvedAboutProfile;
}

export { resolveIcon };

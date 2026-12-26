import * as approved from './aboutContent';
import type { LucideIcon } from 'lucide-react';
import { resolveIcon } from '@/aoh/components/home/icons';

export interface PublicBlock {
  id: string; eyebrow: string; title: string; subtitle: string; body: string;
  icon: string; image: string;
  cards: { id: string; title: string; eyebrow: string; body: string; icon: string }[];
}
export interface AboutContent {
  eyebrow: string; title: string; tagline: string; intro: string;
  stats: { id: string; value: string; label: string }[];
  ctas: { id: string; label: string; href: string; icon: string }[];
  sections: PublicBlock[];
}
const iconName = (icon?: LucideIcon) => icon?.displayName || 'Sparkles';
const block = (id: string, eyebrow: string, title: string, subtitle = '', body = '', icon = 'Sparkles', image = ''): PublicBlock => ({ id, eyebrow, title, subtitle, body, icon, image, cards: [] });
const profile = approved.ABOUT_PROFILE;
const whoWeAre = profile.whoWeAre;
const cardList = (
  id: string,
  eyebrow: string,
  title: string,
  items: readonly { id: string; title?: string; label?: string; description?: string; body?: string; icon?: LucideIcon; number?: string; step?: string; image?: string }[],
): PublicBlock => ({
  id,
  eyebrow,
  title,
  subtitle: '',
  body: '',
  icon: 'Sparkles',
  image: '',
  cards: items.map((item) => ({
    id: item.id,
    title: item.title || item.label || '',
    eyebrow: item.number || item.step || '',
    body: item.description || item.body || '',
    icon: iconName(item.icon),
  })),
});

export const DEFAULT_ABOUT: AboutContent = {
  eyebrow: approved.ABOUT_META.eyebrow,
  title: profile.name,
  tagline: profile.tagline,
  intro: profile.positioning,
  stats: approved.ABOUT_META.stats.map((s) => ({ ...s })),
  ctas: profile.finalCta.buttons.map((cta) => ({ id: cta.id, label: cta.label, href: cta.href, icon: iconName(cta.icon) })),
  sections: [
    block('about-summary', 'Organization at a glance', profile.name, profile.tagline, whoWeAre.paragraphs.slice(0, 3).join('\n\n'), 'Sparkles'),
    block(whoWeAre.id, whoWeAre.label, whoWeAre.title, '', whoWeAre.paragraphs.join('\n\n'), 'Users'),
    cardList('vision-mission', 'Vision & mission', 'What drives us', [
      { id: 'vision', title: profile.vision.title, description: profile.vision.statement, icon: approved.ABOUT_MISSION[1].icon },
      { id: 'mission', title: profile.mission.title, description: profile.mission.statement, icon: approved.ABOUT_MISSION[0].icon },
    ]),
    cardList(profile.values.id, profile.values.label, profile.values.title, profile.values.items),
    cardList(profile.developmentAreas.id, profile.developmentAreas.label, profile.developmentAreas.title, profile.developmentAreas.items),
    cardList(profile.schoolArm.id, profile.schoolArm.eyebrow, profile.schoolArm.name, profile.schoolArm.highlights),
    cardList(profile.approach.id, profile.approach.label, profile.approach.title, profile.approach.steps),
    cardList(profile.partnerships.id, profile.partnerships.label, profile.partnerships.title, profile.partnerships.types),
    block(profile.finalCta.id, profile.finalCta.label, profile.finalCta.title, '', profile.finalCta.body, 'Handshake'),
  ],
};
export const DEFAULT_PRESENTATION = { font: 'manrope', iconWeight: 'normal' };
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
export function resolveAboutProfile(content: AboutContent): typeof approved.ABOUT_PROFILE {
  const fallback = approved.ABOUT_PROFILE;
  const section = (id: string) => content.sections.find((s) => s.id === id);
  const cardsOf = (id: string) => section(id)?.cards ?? [];
  const text = (v: string | undefined, fb: string) => (v && String(v).trim() ? String(v) : fb);
  const paras = (body: string | undefined, fb: readonly string[]) => {
    const p = cleanAboutParagraphs(body || '');
    return p.length ? p : [...fb];
  };

  const whoSec = section(fallback.whoWeAre.id);
  const whoWeAre = {
    ...fallback.whoWeAre,
    label: text(whoSec?.eyebrow, fallback.whoWeAre.label),
    title: text(whoSec?.title, fallback.whoWeAre.title),
    paragraphs: paras(whoSec?.body, fallback.whoWeAre.paragraphs),
    highlights: fallback.whoWeAre.highlights,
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
  const devItems = devCards.length
    ? devCards.map((c, i) => {
        const code = fallback.developmentAreas.items.find((x) => x.id === c.id) ?? fallback.developmentAreas.items[i];
        return {
          id: c.id,
          number: text(c.eyebrow, code?.number ?? String(i + 1).padStart(2, '0')),
          title: text(c.title, code?.title ?? c.title),
          description: text(c.body, code?.description ?? ''),
          icon: resolveIcon(c.icon, code?.icon),
          image: code?.image ?? fallback.developmentAreas.items[0]?.image ?? '',
          imageAlt: code?.imageAlt ?? '',
          note: code?.note,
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
  const partnerships = {
    ...fallback.partnerships,
    id: fallback.partnerships.id,
    label: text(partSec?.eyebrow, fallback.partnerships.label),
    title: text(partSec?.title, fallback.partnerships.title),
    description: text(partSec?.subtitle || partSec?.body, fallback.partnerships.description),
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

  return {
    name: text(content.title, fallback.name),
    established: fallback.established,
    organizationType: fallback.organizationType,
    tagline: text(content.tagline, fallback.tagline),
    positioning: text(content.intro, fallback.positioning),
    logo: fallback.logo,
    whoWeAre,
    vision,
    mission,
    values,
    developmentAreas,
    schoolArm,
    approach,
    partnerships,
    finalCta,
    quickNav: fallback.quickNav,
  } as unknown as typeof approved.ABOUT_PROFILE;
}

export { resolveIcon };

import type { WebsiteSettings } from '@/aoh/types';
import type { PublicCard } from '@/aoh/data/publicPresentation';
import {
  DEFAULT_ABOUT,
  DEFAULT_ABOUT_LABELS,
  DEFAULT_HERO_CTAS,
  DEFAULT_LAYOUT,
  DEFAULT_PARTNERSHIP_CTA,
  DEFAULT_PRESENTATION,
} from '@/aoh/data/publicPresentation';
import { ABOUT_PROFILE } from '@/aoh/data/aboutContent';
import type { PublicSettingsErrors } from '@/aoh/lib/publicSettingsValidation';
import { Area, Field, ImageBox, ListEditor, genId } from './CmsPrimitives';
import { PUBLIC_PAGE_IMAGE_PAGES } from './public/PageImage';
import { ICON_NAMES } from './home/icons';

function IconPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="block text-xs font-semibold text-slate-600">Icon<select className="mt-1 block min-h-11 w-full rounded-lg border bg-white px-3 text-sm" value={value} onChange={e => onChange(e.target.value)}>{[...new Set([value, ...ICON_NAMES])].map(name => <option key={name}>{name}</option>)}</select></label>;
}

/** Default Development Area photo, alt text and note, keyed by card id. */
const DEVELOPMENT_DEFAULTS: Record<string, { image: string; imageAlt: string; note?: string }> = Object.fromEntries(
  ABOUT_PROFILE.developmentAreas.items.map(item => [item.id, { image: item.image, imageAlt: item.imageAlt, note: item.note }]),
);

const SECTION_HINTS: Record<string, string> = {
  'who-we-are': 'Each blank line starts a new paragraph. The last paragraph is also shown in the green quote card. The facts and labels are edited above.',
  'vision-mission': 'The section label and heading appear above the Vision and Mission cards. Edit each card for its label, title, icon and statement.',
  'core-values': 'Each card is one core value: eyebrow, title, icon and description.',
  'development-areas': 'Each card is one Development Area. Eyebrow is the number (01, 02...). Body is the description. Upload the Card image photo. Card note is the optional badge.',
  'school-arm': 'Section heading is the school name. Subtitle is the highlighted line under the name. Body is the description. Section image is the background photo. Button label and link are the call-to-action. Each card is one highlight bullet.',
  'how-we-create-change': 'Each card is one step. Eyebrow is the step number (01, 02...).',
  partnerships: 'Subtitle is the section introduction. Each card is one partner type. The dark side panel text and button are under "Partnership side panel" above.',
  'be-part-of-the-change': 'The final buttons use the About button list above. Section image is the background photo. Image description is optional alt text.',
};

/**
 * Dedicated About page editor for the "Our Seven Development Areas" section.
 * Edits the section text, banner photo and each area card, including photo uploads.
 */
export function DevelopmentAreasEditor({ draft, patch, errors = {} }: { draft: WebsiteSettings; patch: (value: Partial<WebsiteSettings> | ((current: WebsiteSettings) => Partial<WebsiteSettings>)) => void; errors?: PublicSettingsErrors }) {
  const about = draft.aboutPage || DEFAULT_ABOUT;
  const defaults = DEFAULT_ABOUT.sections.find(section => section.id === 'development-areas')!;
  const saved = about.sections.find(section => section.id === 'development-areas');
  const section = saved || defaults;
  const sectionIndex = about.sections.findIndex(item => item.id === 'development-areas');
  const updateSection = (change: (current: typeof defaults) => typeof defaults) => patch(current => {
    const latest = current.aboutPage || DEFAULT_ABOUT;
    const existing = latest.sections.find(item => item.id === 'development-areas');
    const base = existing || { ...defaults, cards: defaults.cards.map(card => ({ ...card })) };
    const updated = change(base);
    return {
      aboutPage: {
        ...latest,
        sections: existing
          ? latest.sections.map(item => item.id === 'development-areas' ? updated : item)
          : [...latest.sections, updated],
      },
    };
  });
  const cards = section.cards || [];
  const nextNumber = String(cards.length + 1).padStart(2, '0');
  const sectionError = (field: string) => sectionIndex >= 0 ? errors[`aboutPage.sections.${sectionIndex}.${field}`] : undefined;
  return <div className="space-y-5 rounded-2xl border bg-white p-5">
    <div>
      <h2 className="font-semibold">About page — Seven Development Areas</h2>
      <p className="mt-1 text-sm text-slate-500">Edit the section label, heading, introduction, note and banner photo. Edit each area card: number, title, description, icon, badge and photo. Upload a new photo for any area or paste its URL. Click Publish changes to make edits live on the About page.</p>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Section label" value={section.eyebrow} onChange={eyebrow => updateSection(current => ({ ...current, eyebrow }))} />
      <Field label="Section heading" maxLength={240} error={sectionError('title')} value={section.title} onChange={title => updateSection(current => ({ ...current, title }))} />
    </div>
    <Field label="Introduction under the heading" value={section.subtitle} onChange={subtitle => updateSection(current => ({ ...current, subtitle }))} />
    <Area label="Note under the seven areas" rows={2} value={section.body} onChange={body => updateSection(current => ({ ...current, body }))} />
    <ImageBox label="Section banner photo (optional)" folder="about/sections" value={section.image} error={sectionError('image')} onChange={image => updateSection(current => ({ ...current, image }))} />
    <Field label="Banner photo description (alt text)" value={section.imageAlt || ''} onChange={imageAlt => updateSection(current => ({ ...current, imageAlt }))} />
    <div className="border-t border-slate-100 pt-4">
      <p className="mb-3 text-sm font-semibold text-slate-700">Seven Development Areas (cards)</p>
      <ListEditor<PublicCard>
        title="Development area"
        items={cards}
        onChange={next => updateSection(current => ({ ...current, cards: next }))}
        addLabel="Add development area"
        newItem={() => ({ id: genId('area'), eyebrow: nextNumber, title: '', body: '', icon: 'Sparkles', image: '', imageAlt: '', note: '' })}
        renderItem={(card, edit) => {
          const index = cards.findIndex(item => item.id === card.id);
          const fallback = DEVELOPMENT_DEFAULTS[card.id];
          return <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={`Area ${index + 1} number`} value={card.eyebrow} onChange={eyebrow => edit({ eyebrow })} />
              <Field label={`Area ${index + 1} title`} value={card.title} onChange={title => edit({ title })} />
            </div>
            <IconPicker value={card.icon} onChange={icon => edit({ icon })} />
            <Area label={`Area ${index + 1} description`} rows={3} value={card.body} onChange={body => edit({ body })} />
            <ImageBox label={`Area ${index + 1} photo`} folder="about/cards" value={card.image || fallback?.image || ''} onChange={image => edit({ image })} />
            <Field label={`Area ${index + 1} photo description (alt text)`} value={card.imageAlt ?? fallback?.imageAlt ?? ''} onChange={imageAlt => edit({ imageAlt })} />
            <Field label={`Area ${index + 1} badge or note (optional)`} value={card.note ?? fallback?.note ?? ''} onChange={note => edit({ note })} />
          </>;
        }}
      />
    </div>
  </div>;
}

export default function PublicContentEditor({ draft, patch, errors = {} }: { draft: WebsiteSettings; patch: (value: Partial<WebsiteSettings> | ((current: WebsiteSettings) => Partial<WebsiteSettings>)) => void; errors?: PublicSettingsErrors }) {
  const about = draft.aboutPage || DEFAULT_ABOUT;
  const presentation = draft.presentation || DEFAULT_PRESENTATION;
  const update = (value: Partial<typeof about>) => patch(current => {
    const latest = current.aboutPage || DEFAULT_ABOUT;
    return { aboutPage: { ...latest, ...value } };
  });
  const updateSection = (sectionId: string, change: (section: typeof about.sections[number]) => typeof about.sections[number]) => patch(current => {
    const latest = current.aboutPage || DEFAULT_ABOUT;
    return { aboutPage: { ...latest, sections: latest.sections.map(section => section.id === sectionId ? change(section) : section) } };
  });
  const labels = { ...DEFAULT_ABOUT_LABELS, ...(about.labels || {}) };
  const updateLabel = (key: keyof typeof labels, value: string) => update({ labels: { ...labels, [key]: value } });
  const heroCtas = about.heroCtas ?? DEFAULT_HERO_CTAS;
  const partnershipCta = about.partnershipCta || DEFAULT_PARTNERSHIP_CTA;
  const updatePartnershipCta = (value: Partial<typeof partnershipCta>) => update({ partnershipCta: { ...partnershipCta, ...value } });
  const updatePartnershipButton = (value: Partial<typeof partnershipCta.button>) => updatePartnershipCta({ button: { ...partnershipCta.button, ...value } });
  const order = [...new Set([...(draft.publicLayout || DEFAULT_LAYOUT), ...DEFAULT_LAYOUT])].filter(id => DEFAULT_LAYOUT.includes(id));
  const move = (index: number, delta: number) => { const next = [...order]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; patch({ publicLayout: next }); };
  return <div className="space-y-6">
    <div className="grid gap-4 rounded-2xl border bg-white p-5 sm:grid-cols-2">
      <label className="text-sm font-semibold text-slate-700">Public font<select className="mt-2 block min-h-11 w-full rounded-lg border bg-white px-3" value={presentation.font} onChange={e => patch({ presentation: { ...presentation, font: e.target.value } })}>{[['manrope', 'Manrope'], ['sans', 'DM Sans'], ['serif', 'Georgia'], ['system', 'Device system font']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-700">Icon stroke<select className="mt-2 block min-h-11 w-full rounded-lg border bg-white px-3" value={presentation.iconWeight} onChange={e => patch({ presentation: { ...presentation, iconWeight: e.target.value } })}>{['light', 'normal', 'bold'].map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    <details className="rounded-2xl border bg-white p-5" open><summary className="cursor-pointer font-semibold">Complete homepage section order</summary><p className="my-3 text-sm text-slate-500">Hero stays first. Arrange the remaining sections here. Control section visibility in Homepage sections.</p>
      <ol className="space-y-2">{order.map((id, index) => <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><span className="text-sm font-semibold capitalize">{index + 1}. {id}</span><span className="flex gap-2"><button type="button" disabled={index === 0} aria-label={`Move ${id} up`} className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-40" onClick={() => move(index, -1)}>Move up</button><button type="button" disabled={index === order.length - 1} aria-label={`Move ${id} down`} className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-40" onClick={() => move(index, 1)}>Move down</button></span></li>)}</ol>
      <button type="button" className="mt-3 min-h-11 rounded-lg border px-4 text-sm" onClick={() => patch({ publicLayout: [...DEFAULT_LAYOUT] })}>Use recommended homepage order</button>
    </details>
    <div className="space-y-4 rounded-2xl border bg-white p-5"><h2 className="font-semibold">Page header images</h2><p className="text-sm text-slate-500">Upload one banner photo per public page. Empty pages simply show no banner. Click Publish changes to make uploads live; every image opens click-to-view on the site.</p>
      <div className="grid gap-5 sm:grid-cols-2">{PUBLIC_PAGE_IMAGE_PAGES.map(page => <ImageBox key={page.key} label={page.label} folder={`pages/${page.key}`} value={draft.pageImages?.[page.key] || ''} onChange={value => patch((current) => ({ pageImages: { ...(current.pageImages || {}), [page.key]: value } }))} />)}</div>
    </div>

    <div className="space-y-5 rounded-2xl border bg-white p-5">
      <div>
        <h2 className="font-semibold">About page — hero, identity and facts</h2>
        <p className="mt-1 text-sm text-slate-500">Approved copy is the starting content. Edit every text, fact, icon, button, image and section below. Empty fields use the approved wording or site logo. Click Publish changes to make edits live.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ImageBox label="About page logo" folder="about/logo" value={about.logo || ''} onChange={logo => update({ logo })} />
        <Field label="About title / organization name" value={about.title} maxLength={240} error={errors['aboutPage.title']} onChange={title => update({ title })} />
      </div>
      {(['eyebrow', 'tagline', 'intro'] as const).map(key => <Area key={key} label={`About ${key}`} value={about[key]} onChange={value => update({ [key]: value })} rows={2} />)}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Organization type (identity card)" value={about.organizationType ?? ''} placeholder="Registered Not-for-Profit Organization" onChange={organizationType => update({ organizationType })} />
        <Field label="Established year" value={about.established ?? ''} placeholder="2021" onChange={established => update({ established })} />
      </div>
      <ListEditor title="About fact" items={about.highlights || []} onChange={highlights => update({ highlights })} addLabel="Add fact" newItem={() => ({ id: genId('fact'), label: '', value: '' })} renderItem={(item, change) => <div className="grid gap-3 sm:grid-cols-2"><Field label="Fact label" value={item.label} onChange={label => change({ label })} /><Field label="Fact value" value={item.value} onChange={value => change({ value })} /></div>} />
      <ListEditor title="About statistic" items={about.stats} onChange={stats => update({ stats })} addLabel="Add statistic" newItem={() => ({ id: genId('fact'), value: '', label: '' })} renderItem={(item, change) => <><Field label="Value (verified information only)" value={item.value} onChange={value => change({ value })} /><Field label="Label" value={item.label} onChange={label => change({ label })} /></>} />
      <ListEditor title="About hero button" items={heroCtas} onChange={ctas => update({ heroCtas: ctas })} addLabel="Add hero button" newItem={() => ({ id: genId('hero-cta'), label: '', href: '#support', icon: 'Handshake' })} renderItem={(item, change) => { const index = heroCtas.findIndex(cta => cta.id === item.id); return <><Field label={`Hero button ${index + 1} label`} maxLength={120} error={errors[`aboutPage.heroCtas.${index}.label`]} value={item.label} onChange={label => change({ label })} /><Field label={`Hero button ${index + 1} destination (#page, /path or HTTPS URL)`} error={errors[`aboutPage.heroCtas.${index}.href`]} value={item.href} onChange={href => change({ href })} /><IconPicker value={item.icon} onChange={icon => change({ icon })} /></>; }} />
      <ListEditor title="About button (final section)" items={about.ctas} onChange={ctas => update({ ctas })} addLabel="Add button" newItem={() => ({ id: genId('cta'), label: '', href: '#support', icon: 'Handshake' })} renderItem={(item, change) => { const index = about.ctas.findIndex(cta => cta.id === item.id); return <><Field label={`Button ${index + 1} label`} maxLength={120} error={errors[`aboutPage.ctas.${index}.label`]} value={item.label} onChange={label => change({ label })} /><Field label={`Button ${index + 1} destination (#page, /path or HTTPS URL)`} error={errors[`aboutPage.ctas.${index}.href`]} value={item.href} onChange={href => change({ href })} /><IconPicker value={item.icon} onChange={icon => change({ icon })} /></>; }} />
    </div>

    <div className="space-y-4 rounded-2xl border bg-white p-5">
      <h2 className="font-semibold">About page — labels and partnership side panel</h2>
      <p className="text-sm text-slate-500">These are the small labels and side-panel texts shown around the About page.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Identity card label" value={labels.officialIdentity} onChange={value => updateLabel('officialIdentity', value)} />
        <Field label="Quote card caption" value={labels.quoteCaption} onChange={value => updateLabel('quoteCaption', value)} />
        <Field label="Promise card title" value={labels.promiseTitle} onChange={value => updateLabel('promiseTitle', value)} />
        <Field label="Partnership side panel label" value={labels.partnershipAsideLabel} onChange={value => updateLabel('partnershipAsideLabel', value)} />
        <Field label="Back-to-top button text" value={labels.backToTop} onChange={value => updateLabel('backToTop', value)} />
      </div>
      <Area label="Promise card body" rows={2} value={labels.promiseBody} onChange={value => updateLabel('promiseBody', value)} />
      <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
        <Field label="Partnership panel heading" value={partnershipCta.heading} onChange={heading => updatePartnershipCta({ heading })} />
        <Area label="Partnership panel body" rows={2} value={partnershipCta.body} onChange={body => updatePartnershipCta({ body })} />
        <Field label="Partnership panel button label" value={partnershipCta.button.label} onChange={label => updatePartnershipButton({ label })} />
        <Field label="Partnership panel button link (#page, /path or HTTPS URL)" value={partnershipCta.button.href} onChange={href => updatePartnershipButton({ href })} />
        <IconPicker value={partnershipCta.button.icon} onChange={icon => updatePartnershipButton({ icon })} />
      </div>
    </div>

    <div className="space-y-4 rounded-2xl border bg-white p-5">
      <h2 className="font-semibold">About page — sections and cards</h2>
      <p className="text-sm text-slate-500">Every About section is listed here. Edit section text, images, background photos, buttons and cards. Separate paragraphs with a blank line. Add, remove or reorder items with their controls.</p>
      <ListEditor title="About section" items={about.sections} onChange={sections => update({ sections })} addLabel="Add section" newItem={() => ({ id: genId('about'), eyebrow: '', title: 'New section', subtitle: '', body: '', icon: 'Sparkles', image: '', cards: [] })} renderItem={(section, change) => { const index = about.sections.findIndex(item => item.id === section.id); const hint = SECTION_HINTS[section.id]; return <>
        {hint && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-900">{hint}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Eyebrow / jump label" value={section.eyebrow} onChange={eyebrow => change({ eyebrow })} />
          <Field label={`Section ${index + 1} heading`} maxLength={240} error={errors[`aboutPage.sections.${index}.title`]} value={section.title} onChange={title => change({ title })} />
        </div>
        <Field label="Subtitle / highlighted line" value={section.subtitle} onChange={subtitle => change({ subtitle })} />
        <IconPicker value={section.icon} onChange={icon => change({ icon })} />
        <Area label="Body paragraphs" rows={6} value={section.body} onChange={body => change({ body })} />
        <ImageBox label="Section image / background" folder="about/sections" value={section.image} error={errors[`aboutPage.sections.${index}.image`]} onChange={image => updateSection(section.id, current => ({ ...current, image }))} />
        <Field label="Section image description (alt text)" value={section.imageAlt || ''} onChange={imageAlt => updateSection(section.id, current => ({ ...current, imageAlt }))} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Button label (optional)" value={section.ctaLabel || ''} onChange={ctaLabel => change({ ctaLabel })} />
          <Field label="Button link (#page, /path or HTTPS URL)" value={section.ctaHref || ''} error={errors[`aboutPage.sections.${index}.ctaHref`]} onChange={ctaHref => change({ ctaHref })} />
        </div>
        <ListEditor<PublicCard> title="Content card" items={section.cards} onChange={cards => change({ cards })} addLabel="Add content card" newItem={() => ({ id: genId('card'), title: '', eyebrow: '', body: '', icon: 'Heart' })} renderItem={(card, edit) => {
          const fallback = DEVELOPMENT_DEFAULTS[card.id];
          return <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Card eyebrow / number" value={card.eyebrow} onChange={eyebrow => edit({ eyebrow })} />
              <Field label="Card title" value={card.title} onChange={title => edit({ title })} />
            </div>
            <IconPicker value={card.icon} onChange={icon => edit({ icon })} />
            <Area label="Card body" rows={4} value={card.body} onChange={body => edit({ body })} />
            <ImageBox label="Card image / photo" folder="about/cards" value={card.image || fallback?.image || ''} onChange={image => updateSection(section.id, current => ({ ...current, cards: current.cards.map(item => item.id === card.id ? { ...item, image } : item) }))} />
            <Field label="Card image description (alt text)" value={card.imageAlt ?? fallback?.imageAlt ?? ''} onChange={imageAlt => edit({ imageAlt })} />
            <Field label="Card note / badge (optional)" value={card.note ?? fallback?.note ?? ''} onChange={note => edit({ note })} />
          </>;
        }} />
      </>; }} />
    </div>
  </div>;
}

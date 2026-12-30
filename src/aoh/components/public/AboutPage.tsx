import { useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUp,
  Eye,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { ABOUT_META } from "@/aoh/data/aboutContent";
import { DEFAULT_ABOUT, resolveAboutProfile, type AboutContent, type ResolvedAboutProfile } from "@/aoh/data/publicPresentation";
import { publicImage } from "@/aoh/lib/publicSettingsValidation";
import { ScrollReveal } from "./motion";

const BRAND = {
  green: "#16803C",
  gold: "#F4BE00",
  black: "#121613",
} as const;

type Photo = { src: string; alt: string };

/** A section background photo, or one card photo when cardId is given. */
function aboutPhoto(content: AboutContent, sectionId: string, cardId?: string): Photo {
  const section = content.sections.find((item) => item.id === sectionId);
  const card = cardId ? section?.cards.find((item) => item.id === cardId) : undefined;
  return {
    src: (card ? card.image : section?.image)?.trim() || "",
    alt: (card ? card.imageAlt : section?.imageAlt)?.trim() || "",
  };
}

function DevelopmentCard({
  area,
  wide,
  eager,
}: {
  area: ResolvedAboutProfile['developmentAreas']['items'][number];
  wide: boolean;
  eager?: boolean;
}) {
  const Icon = area.icon;
  return (
    <article
      className={`aoh-card group flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-[0_18px_45px_-30px_rgba(18,22,19,0.45)] ${
        wide ? "md:flex-row lg:col-span-2" : ""
      }`}
    >
      <div className={`relative shrink-0 overflow-hidden ${wide ? "h-52 md:h-auto md:w-[44%]" : "h-44"}`}>
        <img
          src={area.image}
          alt={area.imageAlt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          style={{ height: "100%", width: "100%" }}
          className="object-cover object-center transition duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#121613]/60 via-transparent to-transparent" />
        <span className="absolute left-4 top-4 inline-flex min-h-9 items-center rounded-full bg-[#121613]/85 px-3 text-xs font-bold tracking-[0.18em] text-[#F4BE00] ring-1 ring-white/20 backdrop-blur">
          {area.number}
        </span>
        {area.note && (
          <span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-[#F4BE00] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#121613]">
            <Sparkles className="h-3 w-3" aria-hidden="true" /> {area.note}
          </span>
        )}
      </div>
      <div className={`flex flex-1 flex-col p-5 sm:p-6 ${wide ? "md:justify-center md:p-7" : ""}`}>
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#16803C]/10 text-[#16803C] ring-1 ring-[#16803C]/15">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 className={`mt-4 font-bold leading-snug text-[#121613] ${wide ? "text-xl sm:text-2xl" : "text-lg"}`}>
          {area.title}
        </h3>
        <p className="mt-2 text-sm leading-7 text-slate-600">{area.description}</p>
      </div>
    </article>
  );
}

export default function AboutPage() {
  const { state } = useApp();
  const reduce = useReducedMotion();
  const content = state.websiteSettings.aboutPage || DEFAULT_ABOUT;
  const profile = resolveAboutProfile(content);
  const rawEyebrow = content.eyebrow || ABOUT_META.eyebrow;
  const eyebrow = rawEyebrow === "About us · Established 2021" ? "About us" : rawEyebrow;
  const heroImage = publicImage(state.websiteSettings.pageImages?.about, "/about/hero-community.webp");
  const logo = publicImage(profile.logo, "/logo/aoh-logo.png");
  const photo = (sectionId: string, cardId?: string) => aboutPhoto(content, sectionId, cardId);
  const whoPhoto = photo("who-we-are");
  const summaryPhoto = photo("about-summary");
  const whoSectionPhoto = whoPhoto.src ? whoPhoto : summaryPhoto;
  const visionMissionPhoto = photo("vision-mission");
  const visionCardPhoto = photo("vision-mission", "vision");
  const missionCardPhoto = photo("vision-mission", "mission");
  const valuesPhoto = photo("core-values");
  const devPhoto = photo("development-areas");
  const approachPhoto = photo("how-we-create-change");
  const partnershipsPhoto = photo("partnerships");
  const jump = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  const whoParagraphs = profile.whoWeAre.paragraphs;

  return (
    <div className="aoh-about bg-white text-[#121613]">
      {/* ------------------------------------------------------------------ */}
      {/* Hero: identity, tagline, positioning, verified institutional facts */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative isolate overflow-hidden bg-[#121613] text-white">
        <img
          src={heroImage}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          style={{ height: "100%", width: "100%" }}
          className="absolute inset-0 object-cover object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#121613] via-[#121613]/90 to-[#16803C]/75" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-0 h-96 w-96 rounded-full opacity-30 blur-3xl"
          style={{ background: `radial-gradient(circle, ${BRAND.gold} 0%, transparent 70%)` }}
        />
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:py-24">
          <ScrollReveal>
            <div className="inline-flex items-center gap-3 rounded-2xl bg-white/95 p-2.5 pr-5 shadow-lg shadow-black/25 ring-1 ring-white/40">
              <img src={logo} alt="AFRICA OF HOPE, INC. logo" style={{ height: 56, width: "auto", maxWidth: 140 }} className="object-contain" />
              <span className="hidden h-10 w-px bg-emerald-900/15 sm:block" aria-hidden="true" />
              <span className="hidden text-[11px] font-bold uppercase leading-4 tracking-[0.16em] text-[#16803C] sm:block">
                {eyebrow}
              </span>
            </div>
            <h1 className="mt-7 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
              {profile.name}
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-8 text-white/85 sm:text-lg">{profile.positioning}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {profile.heroCtas.map((button, index) => {
                const Icon = button.icon;
                const styles = [
                  "bg-[#F4BE00] text-[#121613] shadow-lg shadow-black/20 hover:bg-[#ffd130] focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#121613]",
                  "bg-[#16803C] text-white shadow-lg shadow-black/20 ring-1 ring-white/20 hover:bg-[#126a32] focus-visible:ring-[#F4BE00]",
                  "border border-white/35 bg-white/5 text-white backdrop-blur hover:bg-white/15 focus-visible:ring-[#F4BE00]",
                ][index] ?? "border border-white/35 bg-white/5 text-white backdrop-blur hover:bg-white/15 focus-visible:ring-[#F4BE00]";
                return (
                  <a
                    key={button.id}
                    href={button.href}
                    className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 ${styles}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {button.label}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </ScrollReveal>

        </div>
      </section>

      {/* Quick section navigation */}
      <nav
        aria-label="About page sections"
        className="sticky top-16 z-30 border-b border-emerald-900/10 bg-white/95 backdrop-blur md:top-[72px]"
      >
        <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 py-3 sm:px-6">
          {profile.quickNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jump(item.id)}
              className="min-h-10 shrink-0 rounded-full border border-[#16803C]/20 bg-white px-4 text-xs font-semibold text-[#16803C] transition hover:border-[#16803C] hover:bg-[#16803C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16803C] focus-visible:ring-offset-2"
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      {/* ---------------------------- Who we are ---------------------------- */}
      <section id={profile.whoWeAre.id} aria-labelledby="who-we-are-heading" className="scroll-mt-32 bg-white py-5 sm:py-6">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
            <ScrollReveal>
              <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#16803C]">
                <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
                {profile.whoWeAre.label}
              </p>
              <h2
                id="who-we-are-heading"
                className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#121613] sm:text-4xl"
              >
                {profile.whoWeAre.title}
              </h2>
              <div className="mt-6 space-y-5 text-[15px] leading-8 text-slate-700 sm:text-base">
                {whoParagraphs.map((paragraph, index) => (
                  <p key={paragraph} className={index === 0 ? "text-lg leading-8 text-[#121613] sm:text-xl sm:leading-9" : undefined}>
                    {paragraph}
                  </p>
                ))}
              </div>
            </ScrollReveal>

            <ScrollReveal delay={0.08} className="lg:sticky lg:top-36 lg:self-start">
              {whoSectionPhoto.src && (
                <img
                  src={whoSectionPhoto.src}
                  alt={whoSectionPhoto.alt}
                  loading="lazy"
                  decoding="async"
                  className="mb-4 !h-56 w-full rounded-3xl object-cover object-center shadow-[0_24px_60px_-36px_rgba(18,22,19,0.45)] sm:!h-64"
                />
              )}
              <div className="overflow-hidden rounded-3xl border border-emerald-900/10 bg-[#f6f8f7] shadow-[0_24px_60px_-36px_rgba(18,22,19,0.45)]">
                <div className="relative bg-[#121613] px-6 py-8 text-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-40"
                    style={{ background: `radial-gradient(circle at 50% 0%, ${BRAND.green} 0%, transparent 70%)` }}
                  />
                  <div className="relative inline-flex rounded-2xl bg-white p-4 shadow-lg">
                    <img src={logo} alt="AFRICA OF HOPE, INC. official logo" style={{ height: 96, width: "auto", maxWidth: 210 }} className="object-contain" />
                  </div>
                  <p className="relative mt-5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#F4BE00]">
                    {profile.labels.officialIdentity}
                  </p>
                  <p className="relative mt-1.5 text-xl font-extrabold tracking-tight text-white">{profile.name}</p>
                  <p className="relative mt-1 text-xs text-white/70">{profile.organizationType}</p>
                </div>
                <dl className="divide-y divide-emerald-900/10 px-6 py-2">
                  {profile.whoWeAre.highlights.map((item) => (
                    <div key={item.label} className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{item.label}</dt>
                      <dd className="text-sm font-semibold text-[#121613] sm:text-right">{item.value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="border-t border-emerald-900/10 bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#16803C]">{profile.labels.promiseTitle}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {profile.labels.promiseBody}
                  </p>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* -------------------------- Vision & mission ------------------------- */}
      <section id="vision-mission" aria-labelledby="vision-mission-heading" className="scroll-mt-32 bg-[#f6f8f7] py-5 sm:py-6">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal className="max-w-2xl">
            <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#16803C]">
              <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
              {profile.visionMission.label}
            </p>
            <h2
              id="vision-mission-heading"
              className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#121613] sm:text-4xl"
            >
              {profile.visionMission.title}
            </h2>
            {profile.visionMission.subtitle && (
              <p className="mt-4 text-base leading-8 text-slate-600">{profile.visionMission.subtitle}</p>
            )}
          </ScrollReveal>
          {visionMissionPhoto.src && (
            <ScrollReveal className="mt-8">
              <img
                src={visionMissionPhoto.src}
                alt={visionMissionPhoto.alt}
                loading="lazy"
                decoding="async"
                className="!h-52 w-full rounded-3xl object-cover object-center sm:!h-72"
              />
            </ScrollReveal>
          )}
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            <ScrollReveal>
              <article className="relative flex h-full flex-col overflow-hidden rounded-3xl bg-[#16803C] p-7 text-white shadow-[0_28px_60px_-36px_rgba(22,128,60,0.75)] sm:p-9">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-25 blur-2xl"
                  style={{ background: `radial-gradient(circle, ${BRAND.gold} 0%, transparent 70%)` }}
                />
                {visionCardPhoto.src && (
                  <img
                    src={visionCardPhoto.src}
                    alt={visionCardPhoto.alt}
                    loading="lazy"
                    decoding="async"
                    className="relative mb-5 !h-36 w-full rounded-2xl object-cover object-center"
                  />
                )}
                <span className="relative grid h-12 w-12 place-items-center rounded-2xl bg-white/15 text-[#F4BE00] ring-1 ring-white/25">
                  <Eye className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.22em] text-[#fff4cc]">{profile.vision.label}</p>
                <h3 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{profile.vision.title}</h3>
                <p className="mt-4 text-base leading-8 text-white/90">{profile.vision.statement}</p>
              </article>
            </ScrollReveal>
            <ScrollReveal delay={0.08}>
              <article className="relative flex h-full flex-col overflow-hidden rounded-3xl bg-[#121613] p-7 text-white shadow-[0_28px_60px_-36px_rgba(18,22,19,0.8)] sm:p-9">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full opacity-25 blur-2xl"
                  style={{ background: `radial-gradient(circle, ${BRAND.green} 0%, transparent 70%)` }}
                />
                {missionCardPhoto.src && (
                  <img
                    src={missionCardPhoto.src}
                    alt={missionCardPhoto.alt}
                    loading="lazy"
                    decoding="async"
                    className="relative mb-5 !h-36 w-full rounded-2xl object-cover object-center"
                  />
                )}
                <span className="relative grid h-12 w-12 place-items-center rounded-2xl bg-[#F4BE00] text-[#121613]">
                  <Target className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.22em] text-[#F4BE00]">{profile.mission.label}</p>
                <h3 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{profile.mission.title}</h3>
                <p className="mt-4 text-base leading-8 text-white/85">{profile.mission.statement}</p>
              </article>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* ---------------------------- Core values --------------------------- */}
      <section id={profile.values.id} aria-labelledby="core-values-heading" className="relative overflow-hidden bg-[#121613] py-5 text-white sm:py-6">
        {valuesPhoto.src && (
          <img
            src={valuesPhoto.src}
            alt={valuesPhoto.alt}
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            style={{ height: "100%", width: "100%" }}
            className="pointer-events-none absolute inset-0 object-cover object-center opacity-20"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-32 top-10 h-80 w-80 rounded-full opacity-20 blur-3xl"
          style={{ background: `radial-gradient(circle, ${BRAND.green} 0%, transparent 70%)` }}
        />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal className="max-w-2xl">
            <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#F4BE00]">
              <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
              {profile.values.label}
            </p>
            <h2 id="core-values-heading" className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              {profile.values.title}
            </h2>
            <p className="mt-4 text-base leading-8 text-white/75">{profile.values.subtitle}</p>
          </ScrollReveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {profile.values.items.map((value, index) => {
              const Icon = value.icon;
              const wide = index === profile.values.items.length - 1;
              const valuePhoto = photo("core-values", value.id);
              return (
                <ScrollReveal key={value.id} delay={index * 0.04} className={wide ? "sm:col-span-2" : undefined}>
                  <article className="aoh-card aoh-glass-dark flex h-full flex-col rounded-2xl p-5 sm:p-6">
                    {valuePhoto.src && (
                      <img
                        src={valuePhoto.src}
                        alt={valuePhoto.alt}
                        loading="lazy"
                        decoding="async"
                        className="mb-4 !h-32 w-full rounded-xl object-cover object-center"
                      />
                    )}
                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#16803C] text-[#F4BE00] ring-1 ring-white/15">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-lg font-bold text-white">{value.title}</h3>
                    <p className={`mt-2 text-sm leading-7 text-white/80 ${wide ? "sm:max-w-3xl" : ""}`}>{value.description}</p>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ------------------------- Development areas ------------------------ */}
      <section id={profile.developmentAreas.id} aria-labelledby="development-areas-heading" className="scroll-mt-32 bg-white py-5 sm:py-6">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal className="max-w-3xl">
            <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#16803C]">
              <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
              {profile.developmentAreas.label}
            </p>
            <h2
              id="development-areas-heading"
              className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#121613] sm:text-4xl"
            >
              {profile.developmentAreas.title}
            </h2>
            <p className="mt-4 text-base leading-8 text-slate-600">{profile.developmentAreas.subtitle}</p>
          </ScrollReveal>
          {devPhoto.src && (
            <ScrollReveal className="mt-8">
              <img
                src={devPhoto.src}
                alt={devPhoto.alt}
                loading="lazy"
                decoding="async"
                className="!h-52 w-full rounded-3xl object-cover object-center sm:!h-72"
              />
            </ScrollReveal>
          )}
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {profile.developmentAreas.items.map((area, index) => {
              const wide = index === 0 || index === profile.developmentAreas.items.length - 1;
              return (
                <ScrollReveal key={area.id} delay={Math.min(index, 3) * 0.05} className={wide ? "md:col-span-2 lg:col-span-2" : undefined}>
                  <DevelopmentCard area={area} wide={wide} eager={index === 0} />
                </ScrollReveal>
              );
            })}
          </div>
          <ScrollReveal className="mt-8">
            <p className="flex items-start gap-3 rounded-2xl border border-[#F4BE00]/45 bg-[#F4BE00]/10 p-4 text-sm leading-7 text-[#4a3a00]">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#16803C]" aria-hidden="true" />
              <span>{profile.developmentAreas.note}</span>
            </p>
          </ScrollReveal>
        </div>
      </section>

      {/* --------------------------- Educational arm ------------------------ */}
      <section
        id={profile.schoolArm.id}
        aria-labelledby="school-arm-heading"
        className="relative isolate scroll-mt-32 overflow-hidden bg-[#0e3d22] py-5 text-white sm:py-6"
      >
        <img
          src={profile.schoolArm.image}
          alt={profile.schoolArm.imageAlt}
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          style={{ height: "100%", width: "100%" }}
          className="absolute inset-0 object-cover object-center opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b2f1b] via-[#0e3d22]/95 to-[#16803C]/85" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 top-1/2 h-80 w-80 -translate-y-1/2 rounded-full opacity-25 blur-3xl"
          style={{ background: `radial-gradient(circle, ${BRAND.gold} 0%, transparent 70%)` }}
        />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
            <ScrollReveal>
              <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#F4BE00]">
                <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
                {profile.schoolArm.eyebrow}
              </p>
              <h2
                id="school-arm-heading"
                className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl"
              >
                {profile.schoolArm.name}
              </h2>
              <p className="mt-4 text-xl font-bold text-[#F4BE00]">{profile.schoolArm.title}</p>
              <p className="mt-4 max-w-xl text-base leading-8 text-white/85">{profile.schoolArm.description}</p>
              <a
                href={profile.schoolArm.cta.href}
                className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#F4BE00] px-6 py-3 text-sm font-bold text-[#121613] shadow-lg shadow-black/25 transition hover:bg-[#ffd130] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e3d22]"
              >
                {profile.schoolArm.cta.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </ScrollReveal>
            <ScrollReveal delay={0.08}>
              <ul className="grid gap-3 sm:grid-cols-2">
                {profile.schoolArm.highlights.map((item) => {
                  const Icon = item.icon;
                  const itemPhoto = photo("school-arm", item.id);
                  return (
                    <li key={item.id} className="aoh-glass-dark flex items-start gap-3 rounded-2xl p-4">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#16803C] text-[#F4BE00] ring-1 ring-white/15">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 pt-1">
                        {itemPhoto.src && (
                          <img
                            src={itemPhoto.src}
                            alt={itemPhoto.alt}
                            loading="lazy"
                            decoding="async"
                            className="mb-3 !h-24 w-full rounded-xl object-cover object-center"
                          />
                        )}
                        <span className="block text-sm font-semibold leading-6 text-white">{item.label}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* -------------------------- How we create change -------------------- */}
      <section
        id={profile.approach.id}
        aria-labelledby="how-we-create-change-heading"
        className="scroll-mt-32 bg-[#f6f8f7] py-5 sm:py-6"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal className="max-w-3xl">
            <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#16803C]">
              <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
              {profile.approach.label}
            </p>
            <h2
              id="how-we-create-change-heading"
              className="mt-4 text-3xl font-extrabold leading-tight tracking-[0.02em] text-[#121613] sm:text-4xl"
            >
              {profile.approach.title}
            </h2>
            <p className="mt-4 text-base leading-8 text-slate-600">{profile.approach.subtitle}</p>
          </ScrollReveal>
          {approachPhoto.src && (
            <ScrollReveal className="mt-8">
              <img
                src={approachPhoto.src}
                alt={approachPhoto.alt}
                loading="lazy"
                decoding="async"
                className="!h-52 w-full rounded-3xl object-cover object-center sm:!h-72"
              />
            </ScrollReveal>
          )}
          <ol className="relative mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-8 hidden h-0.5 bg-gradient-to-r from-[#16803C]/20 via-[#F4BE00] to-[#16803C]/20 lg:block"
            />
            {profile.approach.steps.map((step, index) => {
              const Icon = step.icon;
              const stepPhoto = photo("how-we-create-change", step.id);
              return (
                <li key={step.id} className="relative">
                  <ScrollReveal delay={index * 0.08}>
                    <article className="aoh-card aoh-glass flex h-full flex-col rounded-3xl p-6 text-center shadow-sm">
                      {stepPhoto.src && (
                        <img
                          src={stepPhoto.src}
                          alt={stepPhoto.alt}
                          loading="lazy"
                          decoding="async"
                          className="mb-4 !h-32 w-full rounded-2xl object-cover object-center"
                        />
                      )}
                      <span className="relative mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#F4BE00] text-[#121613] shadow-lg shadow-amber-500/20 ring-4 ring-white">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.24em] text-[#16803C]">
                        Step {step.step}
                      </p>
                      <h3 className="mt-2 text-lg font-bold leading-snug text-[#121613]">{step.title}</h3>
                      <p className="mt-2 text-sm leading-7 text-slate-600">{step.description}</p>
                    </article>
                  </ScrollReveal>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ------------------------- Partnerships ----------------------------- */}
      <section id={profile.partnerships.id} aria-labelledby="partnerships-heading" className="scroll-mt-32 bg-white py-5 sm:py-6">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal className="max-w-3xl">
            <p className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#16803C]">
              <span className="h-0.5 w-8 rounded-full bg-[#F4BE00]" aria-hidden="true" />
              {profile.partnerships.label}
            </p>
            <h2
              id="partnerships-heading"
              className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#121613] sm:text-4xl"
            >
              {profile.partnerships.title}
            </h2>
            <p className="mt-4 text-base leading-8 text-slate-600">{profile.partnerships.description}</p>
          </ScrollReveal>
          {partnershipsPhoto.src && (
            <ScrollReveal className="mt-8">
              <img
                src={partnershipsPhoto.src}
                alt={partnershipsPhoto.alt}
                loading="lazy"
                decoding="async"
                className="!h-52 w-full rounded-3xl object-cover object-center sm:!h-72"
              />
            </ScrollReveal>
          )}
          <div className="mt-10 grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:gap-10">
            <ul className="grid gap-4 sm:grid-cols-2">
              {profile.partnerships.types.map((type, index) => {
                const Icon = type.icon;
                const typePhoto = photo("partnerships", type.id);
                return (
                  <li key={type.id}>
                    <ScrollReveal delay={Math.min(index, 3) * 0.05}>
                      <article className="aoh-card flex h-full items-start gap-4 rounded-2xl border border-emerald-900/10 bg-[#f6f8f7] p-5">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#16803C] text-[#F4BE00]">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          {typePhoto.src && (
                            <img
                              src={typePhoto.src}
                              alt={typePhoto.alt}
                              loading="lazy"
                              decoding="async"
                              className="mb-3 !h-28 w-full rounded-xl object-cover object-center"
                            />
                          )}
                          <h3 className="text-[15px] font-bold leading-snug text-[#121613]">{type.title}</h3>
                          <p className="mt-1.5 text-sm leading-6 text-slate-600">{type.description}</p>
                        </div>
                      </article>
                    </ScrollReveal>
                  </li>
                );
              })}
            </ul>
            <ScrollReveal delay={0.1} className="lg:sticky lg:top-36">
              <aside className="relative overflow-hidden rounded-3xl bg-[#121613] p-7 text-white shadow-[0_30px_60px_-34px_rgba(18,22,19,0.8)] sm:p-9">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-30 blur-3xl"
                  style={{ background: `radial-gradient(circle, ${BRAND.green} 0%, transparent 70%)` }}
                />
                <p className="relative text-xs font-bold uppercase tracking-[0.22em] text-[#F4BE00]">
                  {profile.partnerships.asideLabel}
                </p>
                <h3 className="relative mt-3 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
                  {profile.partnerships.cta.heading}
                </h3>
                <p className="relative mt-4 text-sm leading-7 text-white/80">{profile.partnerships.cta.body}</p>
                <a
                  href={profile.partnerships.cta.button.href}
                  className="relative mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F4BE00] px-6 py-3 text-sm font-bold text-[#121613] shadow-lg shadow-black/25 transition hover:bg-[#ffd130] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#121613] sm:w-auto"
                >
                  {profile.partnerships.cta.button.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </aside>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* ------------------------------ Final CTA --------------------------- */}
      <section
        id={profile.finalCta.id}
        aria-labelledby="be-part-of-the-change-heading"
        className="relative isolate scroll-mt-32 overflow-hidden bg-[#121613] py-5 text-white sm:py-6"
      >
        <img
          src={profile.finalCta.image}
          alt={profile.finalCta.imageAlt}
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          style={{ height: "100%", width: "100%" }}
          className="absolute inset-0 object-cover object-center opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#121613] via-[#121613]/92 to-[#16803C]/85" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 h-72 w-[36rem] -translate-x-1/2 rounded-full opacity-25 blur-3xl"
          style={{ background: `radial-gradient(circle, ${BRAND.gold} 0%, transparent 70%)` }}
        />
        <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6">
          <ScrollReveal>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-[#F4BE00] backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> {profile.finalCta.label}
            </span>
            <h2
              id="be-part-of-the-change-heading"
              className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl"
            >
              {profile.finalCta.title}
            </h2>
            <p className="mx-auto mt-5 max-w-3xl text-base leading-8 text-white/85 sm:text-lg">{profile.finalCta.body}</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              {profile.finalCta.buttons.map((button, index) => {
                const Icon = button.icon;
                const styles = [
                  "bg-[#F4BE00] text-[#121613] hover:bg-[#ffd130]",
                  "bg-[#16803C] text-white ring-1 ring-white/20 hover:bg-[#126a32]",
                  "bg-white text-[#121613] hover:bg-emerald-50",
                  "border border-white/35 bg-white/5 text-white backdrop-blur hover:bg-white/15",
                ][index] ?? "border border-white/35 bg-white/5 text-white hover:bg-white/15";
                return (
                  <a
                    key={button.id}
                    href={button.href}
                    className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold shadow-lg shadow-black/20 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4BE00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121613] ${styles}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {button.label}
                  </a>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => jump("who-we-are")}
              className="mt-12 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 px-5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4BE00]"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" /> {profile.labels.backToTop}
            </button>
          </ScrollReveal>
          <div className="mt-10 border-t border-white/15 pt-6 text-xs leading-6 text-white/60">
            <p className="font-semibold uppercase tracking-[0.18em] text-white/80">{profile.name}</p>
            <p className="mt-1">{profile.tagline}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

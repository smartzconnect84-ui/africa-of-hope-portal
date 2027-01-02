import { useEffect, useMemo, useState, type MouseEvent } from "react";
import {
  ArrowDownToLine, CalendarDays, Clock3, Download, FileText, Globe, Handshake, Loader2, MapPin, MonitorPlay, Printer, RefreshCw,
} from "lucide-react";
import { fetchPublishedInstitutionalProfile } from "@/aoh/lib/institutionalProfile";
import { createDefaultInstitutionalProfile } from "@/aoh/data/institutionalProfileDefaults";
import { supabase } from "@/aoh/integrations/supabase/client";
import type { InstitutionalProfileVersionRow } from "@/aoh/lib/institutionalProfileTypes";
import ProfileDocumentView from "@/aoh/components/institutional/ProfileDocumentView";
import { downloadProfileDocx, downloadProfilePdf, printProfileElement } from "@/aoh/lib/institutionalProfileDownload";
import { format } from "date-fns/format";

function niceDate(value?: string | null) {
  if (!value) return "";
  try {
    return format(new Date(value), "MMMM d, yyyy");
  } catch {
    return value.slice(0, 10);
  }
}

function createBundledPublicProfile(): InstitutionalProfileVersionRow {
  const seed = createDefaultInstitutionalProfile();
  return {
    id: "bundled-public-profile",
    profile_id: "",
    slug: "institutional-profile",
    version_number: 0,
    title: seed.title,
    document: seed.document,
    design: seed.design,
    settings: seed.settings,
    label: "",
    is_current: true,
    published_at: "",
    published_by: null,
    published_by_name: "",
    created_at: "",
  };
}

export default function InstitutionalProfilePage() {
  const [version, setVersion] = useState<InstitutionalProfileVersionRow | null>(() => createBundledPublicProfile());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let first = true;
    const load = async () => {
      setError("");
      try {
        const row = await fetchPublishedInstitutionalProfile();
        if (active) {
          setVersion(row);
          setReady(true);
          first = false;
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "The institutional profile could not be loaded.");
      }
    };
    void load();
    // A new published version appears automatically on every open page.
    const channel = supabase
      .channel("institutional-profile-public-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "institutional_profile_versions" }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "institutional_profiles" }, () => { void load(); })
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible" && !first) void load();
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, []);

  const bundle = useMemo(() => {
    if (!version) return null;
    return {
      profileId: version.profile_id,
      title: version.title,
      document: version.document,
      design: version.design,
      settings: version.settings,
    };
  }, [version]);

  // The profile is a widescreen landscape slide deck only.
  const activeDesign = useMemo(
    () => (version ? { ...version.design, orientation: "landscape" as const } : null),
    [version],
  );

  const visiblePages = useMemo(
    () => (version?.document.pages ?? []).filter((p) => !p.hidden && p.layout !== "cover" && p.sections.some((s) => s.visible)),
    [version],
  );

  const runDownload = async (formatKind: "pdf" | "docx") => {
    if (!bundle || !ready) return;
    setBusy(formatKind);
    setError("");
    try {
      const context = {
        profileId: version?.profile_id,
        versionNumber: version?.version_number,
        source: "public" as const,
      };
      if (formatKind === "pdf") await downloadProfilePdf(bundle, context);
      else await downloadProfileDocx(bundle, context);
    } catch (err) {
      setError(err instanceof Error ? err.message : `The ${formatKind.toUpperCase()} could not be generated.`);
    } finally {
      setBusy(null);
    }
  };

  const printProfile = () => {
    if (!ready) return;
    setBusy("print");
    const ok = printProfileElement("aoh-ip-public-doc", `${version?.document.meta.institutionName || "AFRICA OF HOPE"} — ${version?.document.meta.title || "Institutional Profile"}`);
    if (!ok) setError("Allow pop-ups to print the institutional profile.");
    window.setTimeout(() => setBusy(null), 700);
  };

  const goToPage = (event: MouseEvent<HTMLAnchorElement>, pageId: string) => {
    event.preventDefault();
    document.getElementById(`profile-page-${pageId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollOnline = () => document.getElementById("profile-online")?.scrollIntoView({ behavior: "smooth", block: "start" });

  const meta = version?.document.meta;
  const busyAny = busy !== null;
  const actionsDisabled = busyAny || !ready;

  return (
    <div className="min-h-[60vh] bg-[#f4f7f4] text-slate-900">
      <section className="relative overflow-hidden bg-[#0A2A16] text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{ backgroundImage: "radial-gradient(circle at 12% 18%, rgba(21,122,43,.9), transparent 42%), radial-gradient(circle at 88% 70%, rgba(224,179,26,.5), transparent 40%)" }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          {!version || !bundle || !activeDesign ? (
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">AFRICA OF HOPE, INC.</p>
              <h1 className="mt-3 text-3xl font-bold sm:text-4xl">Institutional Profile</h1>
              <p className="mt-4 text-sm leading-6 text-emerald-100">
                The institutional profile has not been published yet. Please check back later, or return to the home page.
              </p>
              <a href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-amber-400 px-5 text-sm font-semibold text-emerald-950 hover:bg-amber-300">
                Back to home
              </a>
            </div>
          ) : (
            <div className="grid items-center gap-8 lg:grid-cols-[1.12fr_.88fr]">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  {version.design.logoUrl ? (
                    <img src={version.design.logoUrl} alt={meta?.institutionName || "AFRICA OF HOPE logo"} className="h-12 w-auto rounded-lg bg-white/95 px-2 py-1 object-contain" />
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
                    <span>{meta?.institutionName}</span>
                    <span className="h-1 w-1 rounded-full bg-amber-300" />
                    <span>{meta?.edition || "Institutional Profile"}</span>
                  </div>
                </div>
                <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
                  {meta?.title || "Institutional Profile"}
                </h1>
                {meta?.subtitle ? (
                  <p className="mt-3 max-w-2xl font-serif text-lg italic text-amber-100">{meta.subtitle}</p>
                ) : null}
                <p className="mt-5 max-w-2xl text-sm leading-7 text-emerald-50/90 sm:text-base">
                  {meta?.intro}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-emerald-100/85">
                  {ready ? (
                    <>
                      <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-amber-300" /> Published {niceDate(version.published_at)}</span>
                      <span className="inline-flex items-center gap-1.5"><FileText className="h-4 w-4 text-amber-300" /> Version {version.version_number}</span>
                    </>
                  ) : null}
                  {meta?.address ? <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-amber-300" /> {meta.address}</span> : null}
                </div>

                <div className="mt-7 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200">
                    <MonitorPlay className="h-4 w-4" /> Landscape slide deck · 16:9
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <button type="button" onClick={() => void runDownload("pdf")} disabled={actionsDisabled} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 text-sm font-semibold text-emerald-950 transition hover:bg-amber-300 disabled:opacity-60">
                      {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      Download Slides PDF
                    </button>
                    <button type="button" onClick={() => void runDownload("docx")} disabled={actionsDisabled} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white/20 disabled:opacity-60">
                      {busy === "docx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
                      Download Slides Word
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] leading-5 text-emerald-100/75">
                    The online view, PDF and editable Word file all use the same widescreen slide deck.
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <a href="/?section=support&support=partner" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-semibold text-emerald-950 transition hover:bg-amber-300">
                    <Handshake className="h-4 w-4" /> Partner with us
                  </a>
                  <button type="button" onClick={scrollOnline} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-transparent px-4 text-sm font-semibold text-white transition hover:bg-white/10">
                    <Globe className="h-4 w-4" /> Read Online
                  </button>
                  <button type="button" onClick={printProfile} disabled={actionsDisabled} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-transparent px-4 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-60">
                    {busy === "print" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Print Slides
                  </button>
                </div>
                {error ? <p role="alert" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-rose-500/20 px-3 py-2 text-xs text-rose-100"><RefreshCw className="h-3.5 w-3.5" /> {error}</p> : null}
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                <div className="overflow-hidden rounded-xl bg-[#0A2A16] shadow-2xl">
                  <div className="relative aspect-[16/9] overflow-hidden text-white">
                    {version.design.cover.backgroundImage || meta?.coverImage ? (
                      <img
                        src={version.design.cover.backgroundImage || meta?.coverImage}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-br from-[#0A2A16]/95 via-[#0A2A16]/75 to-[#157A2B]/55" />
                    <div className="relative z-10 flex h-full flex-col justify-between p-4">
                      <div className="flex items-start justify-between gap-2">
                        {version.design.logoUrl ? (
                          <img src={version.design.logoUrl} alt={meta?.institutionName || "Logo"} className="h-9 w-auto max-w-[30%] rounded bg-white/95 p-1 object-contain" />
                        ) : <span />}
                        {meta?.ambassadorImage ? (
                          <figure className="w-[18%] text-center">
                            <img
                              src={meta.ambassadorImage}
                              alt={meta.ambassadorName || "Ambassador"}
                              className="aspect-[3/4] w-full rounded-md border border-amber-400 object-cover object-top shadow-lg"
                            />
                            <figcaption className="mt-1 rounded bg-black/60 px-1 py-0.5">
                              <span className="block truncate text-[6px] font-bold leading-tight text-white">{meta.ambassadorName}</span>
                            </figcaption>
                          </figure>
                        ) : null}
                      </div>
                      <div className="max-w-[70%]">
                        <span className="block h-0.5 w-8 rounded bg-amber-400" />
                        <p className="mt-1.5 text-[9px] font-bold uppercase tracking-widest text-amber-200">{meta?.institutionName}</p>
                        <p className="mt-1 font-serif text-lg font-bold leading-tight sm:text-xl">{meta?.title}</p>
                      </div>
                      <p className="border-t border-white/20 pt-1.5 text-[7px] uppercase tracking-widest text-white/70">{meta?.edition} · {meta?.website}</p>
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-center text-[11px] text-emerald-100/80">
                  Slide cover preview · 16:9 landscape{ready ? ` · Version ${version.version_number}` : ""}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {version && bundle && activeDesign ? (
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Slide Index</p>
                <ol className="mt-3 space-y-1.5">
                  {visiblePages.map((page, index) => {
                    const label = page.sections.filter((s) => s.visible).map((s) => s.title).filter(Boolean).join(" · ") || page.title;
                    return (
                      <li key={page.id}>
                        <a
                          href={`#profile-page-${page.id}`}
                          onClick={(event) => goToPage(event, page.id)}
                          className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm leading-5 text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-900"
                        >
                          <span className="w-5 shrink-0 text-[11px] font-bold text-amber-600">{String(index + 1).padStart(2, "0")}</span>
                          <span>{label}</span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </div>
              <div className="mt-4 rounded-2xl border border-emerald-900/10 bg-emerald-50/70 p-5 text-xs leading-5 text-emerald-950">
                <p className="font-bold uppercase tracking-wide text-emerald-800">Published slide deck</p>
                {ready ? <p className="mt-1.5">Version {version.version_number} · Published {niceDate(version.published_at)}</p> : null}
                <p className="mt-1">The online view, PDF and editable Word file all use the latest published widescreen slides.</p>
              </div>
            </aside>

            <main id="profile-online" className="min-w-0 scroll-mt-24">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Landscape slide preview</p>
                  <h2 className="mt-1 text-2xl font-bold text-emerald-950">Read the Institutional Profile slide deck</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-700/20 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900">
                    <MonitorPlay className="h-3.5 w-3.5" /> 16:9 slides
                  </span>
                  <button type="button" onClick={() => void runDownload("pdf")} disabled={actionsDisabled} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-60">
                    <Download className="h-3.5 w-3.5" /> Slides PDF
                  </button>
                  <button type="button" onClick={() => void runDownload("docx")} disabled={actionsDisabled} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-60">
                    <ArrowDownToLine className="h-3.5 w-3.5" /> Slides Word
                  </button>
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-900/10 bg-[#eef3ef] p-3 sm:p-5">
                <ProfileDocumentView
                  id="aoh-ip-public-doc"
                  document={version.document}
                  design={activeDesign}
                  settings={version.settings}
                  includeTocPage={version.settings.includeToc !== false}
                />
              </div>
            </main>
          </div>
          <div className="mt-10 rounded-2xl bg-[#0A2A16] px-6 py-8 text-white sm:px-10">
            <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">Work with us</p>
                <h2 className="mt-1.5 text-2xl font-bold">Let us build stronger communities together.</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/85">
                  Bring your organisation, skills or support to our work in Liberia.
                </p>
              </div>
              <a href="/?section=support&support=partner" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-semibold text-emerald-950 transition hover:bg-amber-300">
                <Handshake className="h-4 w-4" /> Partner with us
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

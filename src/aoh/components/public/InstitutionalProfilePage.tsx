import { useEffect, useMemo, useState, type MouseEvent } from "react";
import {
  ArrowDownToLine, CalendarDays, Clock3, Download, FileText, Globe, Loader2, MapPin, MonitorPlay, Printer, RefreshCw, Smartphone,
} from "lucide-react";
import { fetchPublishedInstitutionalProfile } from "@/aoh/lib/institutionalProfile";
import { supabase } from "@/aoh/integrations/supabase/client";
import type { InstitutionalProfileVersionRow, ProfileOrientation } from "@/aoh/lib/institutionalProfileTypes";
import ProfileDocumentView from "@/aoh/components/institutional/ProfileDocumentView";
import { downloadProfileDocx, downloadProfilePdf, printProfileElement } from "@/aoh/lib/institutionalProfileDownload";
import { format } from "date-fns";
import { cn } from "@/aoh/lib/utils";

function niceDate(value?: string | null) {
  if (!value) return "";
  try {
    return format(new Date(value), "MMMM d, yyyy");
  } catch {
    return value.slice(0, 10);
  }
}

export default function InstitutionalProfilePage() {
  const [version, setVersion] = useState<InstitutionalProfileVersionRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<ProfileOrientation>("portrait");

  useEffect(() => {
    let active = true;
    let first = true;
    const load = async (showLoader: boolean) => {
      if (showLoader) setLoading(true);
      setError("");
      try {
        const row = await fetchPublishedInstitutionalProfile();
        if (active) {
          setVersion(row);
          setOrientation((current) => (first ? (row?.design.orientation === "landscape" ? "landscape" : "portrait") : current));
          first = false;
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "The institutional profile could not be loaded.");
      } finally {
        if (active && showLoader) setLoading(false);
      }
    };
    void load(true);
    // A new published version appears automatically on every open page.
    const channel = supabase
      .channel("institutional-profile-public-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "institutional_profile_versions" }, () => { void load(false); })
      .on("postgres_changes", { event: "*", schema: "public", table: "institutional_profiles" }, () => { void load(false); })
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(false);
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

  // One master document, two synchronized outputs: portrait page or landscape slides.
  const activeDesign = useMemo(
    () => (version ? { ...version.design, orientation } : null),
    [version, orientation],
  );

  const visiblePages = useMemo(
    () => (version?.document.pages ?? []).filter((p) => !p.hidden && p.layout !== "cover" && p.sections.some((s) => s.visible)),
    [version],
  );

  const runDownload = async (formatKind: "pdf" | "docx", target: ProfileOrientation) => {
    if (!bundle) return;
    setBusy(`${formatKind}-${target}`);
    setError("");
    try {
      const context = {
        profileId: version?.profile_id,
        versionNumber: version?.version_number,
        source: "public" as const,
        orientation: target,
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

  return (
    <div className="min-h-[60vh] bg-[#f4f7f4] text-slate-900">
      <section className="relative overflow-hidden bg-[#0B2417] text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{ backgroundImage: "radial-gradient(circle at 12% 18%, rgba(22,128,60,.9), transparent 42%), radial-gradient(circle at 88% 70%, rgba(212,175,55,.55), transparent 40%)" }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          {loading ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 text-emerald-100">
              <Loader2 className="h-7 w-7 animate-spin" />
              <p className="text-sm">Loading the published institutional profile…</p>
            </div>
          ) : !version || !bundle || !activeDesign ? (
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
            <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_.85fr]">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
                  <span>{meta?.institutionName}</span>
                  <span className="h-1 w-1 rounded-full bg-amber-300" />
                  <span>{meta?.edition || "Institutional Profile"}</span>
                </div>
                <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
                  {meta?.title || "Institutional Profile"}
                </h1>
                {meta?.subtitle ? (
                  <p className="mt-3 max-w-2xl font-serif text-lg italic text-amber-100">{meta.subtitle}</p>
                ) : null}
                <p className="mt-5 max-w-2xl text-sm leading-7 text-emerald-50/90 sm:text-base">
                  {meta?.intro || meta?.tagline}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-emerald-100/85">
                  <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-amber-300" /> Published {niceDate(version.published_at)}</span>
                  <span className="inline-flex items-center gap-1.5"><Clock3 className="h-4 w-4 text-amber-300" /> Last updated {niceDate(version.created_at || version.published_at)}</span>
                  <span className="inline-flex items-center gap-1.5"><FileText className="h-4 w-4 text-amber-300" /> Version {version.version_number}</span>
                  {meta?.address ? <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-amber-300" /> {meta.address}</span> : null}
                </div>

                <div className="mt-7 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200">Choose output layout</p>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: "portrait" as const, label: "Portrait page", hint: "A4 document", icon: Smartphone },
                      { id: "landscape" as const, label: "Landscape slides", hint: "Presentation", icon: MonitorPlay },
                    ]).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setOrientation(item.id)}
                        aria-pressed={orientation === item.id}
                        className={cn(
                          "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition",
                          orientation === item.id
                            ? "border-amber-300 bg-amber-400 text-emerald-950"
                            : "border-white/20 bg-white/5 text-white hover:bg-white/15",
                        )}
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        <span>
                          <span className="block text-xs font-bold">{item.label}</span>
                          <span className={cn("block text-[10px]", orientation === item.id ? "text-emerald-900/75" : "text-emerald-100/70")}>{item.hint}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <button type="button" onClick={() => void runDownload("pdf", orientation)} disabled={busyAny} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 text-sm font-semibold text-emerald-950 transition hover:bg-amber-300 disabled:opacity-60">
                      {busy === `pdf-${orientation}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      Download {orientation === "landscape" ? "Slides" : "Portrait"} PDF
                    </button>
                    <button type="button" onClick={() => void runDownload("docx", orientation)} disabled={busyAny} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white/20 disabled:opacity-60">
                      {busy === `docx-${orientation}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
                      Download {orientation === "landscape" ? "Slides" : "Portrait"} Word
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] leading-5 text-emerald-100/75">
                    Same master profile, two synchronized layouts. Switch the layout above to download either version.
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button type="button" onClick={scrollOnline} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-transparent px-4 text-sm font-semibold text-white transition hover:bg-white/10">
                    <Globe className="h-4 w-4" /> Read Online
                  </button>
                  <button type="button" onClick={printProfile} disabled={busyAny} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-transparent px-4 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-60">
                    {busy === "print" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Print {orientation === "landscape" ? "Slides" : "Portrait"}
                  </button>
                </div>
                {error ? <p role="alert" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-rose-500/20 px-3 py-2 text-xs text-rose-100"><RefreshCw className="h-3.5 w-3.5" /> {error}</p> : null}
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                <div className="rounded-xl bg-white p-1 shadow-2xl">
                  <div className="aoh-ip-public-cover-mini aspect-[210/297] overflow-hidden rounded-lg bg-[#0B2417]">
                    <div className="relative flex h-full flex-col justify-between p-5 text-white">
                      {meta?.coverImage || version.design.cover.backgroundImage ? (
                        <img
                          src={version.design.cover.backgroundImage || meta?.coverImage}
                          alt=""
                          className="absolute inset-0 h-full w-full object-cover opacity-30"
                        />
                      ) : null}
                      <div className="relative z-10">
                        {version.design.logoUrl ? (
                          <img src={version.design.logoUrl} alt={meta?.institutionName || "Logo"} className="h-12 w-auto max-w-[65%] rounded bg-white/95 p-1.5 object-contain" />
                        ) : null}
                      </div>
                      {meta?.ambassadorImage ? (
                        <figure className="absolute right-4 top-20 z-10 w-[36%] text-center">
                          <img
                            src={meta.ambassadorImage}
                            alt={meta.ambassadorName || "Ambassador"}
                            className="aspect-[3/4] w-full rounded-lg border-2 border-amber-400 object-cover object-top shadow-xl"
                          />
                          <figcaption className="mt-1.5 rounded-md bg-[#06120c]/80 px-1.5 py-1">
                            <span className="block text-[9px] font-bold leading-tight text-white">{meta.ambassadorName}</span>
                            <span className="mt-0.5 block text-[7px] font-semibold uppercase leading-tight tracking-wide text-amber-200">{meta.ambassadorTitle}</span>
                          </figcaption>
                        </figure>
                      ) : null}
                      <div className="relative z-10">
                        <span className="block h-1 w-10 rounded bg-amber-400" />
                        <p className="mt-3 text-xs font-bold uppercase tracking-widest text-amber-200">{meta?.institutionName}</p>
                        <p className={cn("mt-1 font-serif text-2xl font-bold leading-tight", meta?.ambassadorImage && "max-w-[60%]")}>{meta?.title}</p>
                        <p className="mt-2 max-w-[60%] text-xs text-white/75">{meta?.subtitle}</p>
                      </div>
                      <p className="relative z-10 border-t border-white/20 pt-2 text-[10px] uppercase tracking-widest text-white/70">{meta?.edition} · {meta?.website}</p>
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-center text-[11px] text-emerald-100/80">
                  Cover preview · {orientation === "landscape" ? "Landscape slides" : "Portrait"} · Version {version.version_number}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {version && bundle && activeDesign && !loading ? (
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Table of Contents</p>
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
                <p className="font-bold uppercase tracking-wide text-emerald-800">Published profile</p>
                <p className="mt-1.5">Version {version.version_number} · Published {niceDate(version.published_at)}</p>
                <p className="mt-1">This online view, the portrait output, the landscape slide output, the PDF and the editable DOCX all use the latest published version.</p>
              </div>
            </aside>

            <main id="profile-online" className="min-w-0 scroll-mt-24">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Interactive document preview</p>
                  <h2 className="mt-1 text-2xl font-bold text-emerald-950">Read the Institutional Profile online</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex overflow-hidden rounded-lg border border-emerald-700/25 bg-white">
                    {([
                      { id: "portrait" as const, label: "Portrait" },
                      { id: "landscape" as const, label: "Landscape slides" },
                    ]).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setOrientation(item.id)}
                        className={cn(
                          "min-h-10 px-3 text-xs font-semibold transition",
                          orientation === item.id ? "bg-emerald-800 text-white" : "text-emerald-900 hover:bg-emerald-50",
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={() => void runDownload("pdf", orientation)} disabled={busyAny} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-60">
                    <Download className="h-3.5 w-3.5" /> {orientation === "landscape" ? "Slides PDF" : "Portrait PDF"}
                  </button>
                  <button type="button" onClick={() => void runDownload("docx", orientation)} disabled={busyAny} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-60">
                    <ArrowDownToLine className="h-3.5 w-3.5" /> {orientation === "landscape" ? "Slides Word" : "Portrait Word"}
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
        </div>
      ) : null}
    </div>
  );
}

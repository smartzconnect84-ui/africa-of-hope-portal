import { useMemo, useState } from "react";
import { programCode } from "@/aoh/lib/identifiers";
import { BookOpen, Globe, Laptop, MapPin, Search, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { Input } from "@/aoh/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import {
  DELIVERY_META, PROGRAMME_CATEGORIES, durationLabel, modesPresent, programModes,
  programmeCategoryOf, registrationFeeOf,
} from "@/aoh/lib/programDelivery";
import type { DeliveryMode, Program, ProgrammeCategory } from "@/aoh/types";
import { ScrollReveal, StaggerGroup } from "./motion";
import { useApp } from "@/aoh/context/AppContext";
import { cn } from "@/aoh/lib/utils";
import { CurrencyConvertButton } from "../CurrencyConverter";
import { PageHeroImage } from "./PageImage";
import { publicPageImage } from "@/aoh/lib/publicPages";
import LearningArrangementCards from "./LearningArrangementCards";
import ProgramCard from "./ProgramCard";
import { normalizeCurrencyCode } from "@/aoh/lib/currency";
import { buildTermDates } from "@/aoh/lib/termDates";

const MODE_ICON: Record<DeliveryMode, typeof Laptop> = {
  online: Laptop,
  blended: Globe,
  onsite: MapPin,
};

const CATEGORY_COPY: Record<ProgrammeCategory, string> = {
  "Intensive Short Courses": "3–7 days · Certificate of Completion · online or on-site",
  "Short Certificate Programmes": "2 weeks to 3 months · completion certificate · self-paced or cohort-based",
  "Extended Professional Programmes": "6–12 months · certificate or diploma according to the approved curriculum",
};

export default function ProgrammesPage({
  programs,
  onApply,
}: {
  programs: Program[];
  onApply: (programId?: string) => void;
}) {
  const { state } = useApp();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | ProgrammeCategory>("All");
  const [skill, setSkill] = useState("All");
  const [mode, setMode] = useState<"All" | DeliveryMode | "self_paced">("All");

  const categories = useMemo(() => {
    const present = new Set<ProgrammeCategory>();
    programs.forEach((p) => present.add(programmeCategoryOf(p)));
    return PROGRAMME_CATEGORIES.filter((c) => present.has(c));
  }, [programs]);

  const skillCategories = useMemo(() => {
    const set = new Set<string>();
    programs.forEach((p) => set.add((p.skillCategory || "Professional Skills").trim() || "Professional Skills"));
    return ["All", ...Array.from(set).sort()];
  }, [programs]);

  const availableModes = useMemo(() => modesPresent(programs), [programs]);
  const opening = useMemo(() => buildTermDates(state).find((e) => e.kind === "opening" || e.kind === "intake"), [state]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return programs.filter((p) => {
      if (skill !== "All" && (p.skillCategory || "Professional Skills") !== skill) return false;
      if (category !== "All" && programmeCategoryOf(p) !== category) return false;
      if (mode === "self_paced" && !p.selfPacedEnabled) return false;
      if (mode !== "All" && mode !== "self_paced" && !programModes(p).includes(mode)) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        programCode(p).toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        programmeCategoryOf(p).toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
      );
    });
  }, [programs, query, skill, category, mode]);

  // Group the visible courses by the three academic categories.
  const groups = useMemo(() => {
    const map = new Map<ProgrammeCategory, Program[]>();
    filtered.forEach((p) => {
      const key = programmeCategoryOf(p);
      map.set(key, [...(map.get(key) ?? []), p]);
    });
    return PROGRAMME_CATEGORIES.filter((c) => map.has(c)).map((c) => [c, map.get(c) ?? []] as const);
  }, [filtered]);

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <section className="relative overflow-hidden border-b border-black bg-black py-16 text-white sm:py-20">
        <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden="true">
          <div className="absolute -top-24 right-[-6rem] h-72 w-72 rounded-full bg-amber-400/25 blur-3xl" />
          <div className="absolute bottom-[-8rem] left-[-4rem] h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-6xl px-4">
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-black"
          >
            <Sparkles className="h-3.5 w-3.5" /> {opening ? `${opening.label}: ${opening.start}` : "Admissions open"}
          </motion.p>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.16 }}
            className="mt-4 max-w-2xl text-sm leading-6 text-white/85 sm:text-base"
          >
            {programs.length} courses across three categories: Intensive Short Courses (3–7 days), Short Certificate
            Programmes (2 weeks–3 months) and Extended Professional Programmes (6–12 months). Cohort-based online
            courses meet 2 hours a session, 2 days a week; blended cohorts add compulsory Friday on-site training;
            on-site cohorts meet every Saturday; self-paced students use uploaded lessons on any 2 days (Mon–Sat).
            Tuition-free: you only pay the registration package.
          </motion.p>
        </div>
      </section>

      <PageHeroImage src={publicPageImage(state.websiteSettings, "programmes")} alt="Programmes" />

      <section className="mx-auto max-w-6xl px-4 py-5 sm:py-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search programmes by name or keyword…"
              className="h-11 border-emerald-900/15 bg-white pl-9 text-sm"
              aria-label="Search programmes"
            />
          </div>
          {skillCategories.length > 2 && (
            <Select value={skill} onValueChange={setSkill}>
              <SelectTrigger className="h-11 w-full border-emerald-900/15 bg-white sm:w-56" aria-label="Filter by skill category">
                <SelectValue placeholder="All skill categories" />
              </SelectTrigger>
              <SelectContent>
                {skillCategories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c === "All" ? "All skill categories" : c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {categories.length > 1 && (
            <Select value={category} onValueChange={(v) => setCategory(v as "All" | ProgrammeCategory)}>
              <SelectTrigger className="h-11 w-full border-emerald-900/15 bg-white sm:w-64" aria-label="Filter by programme category">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All programme categories</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("All")}
            className={cn("rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 transition", mode === "All" ? "bg-emerald-800 text-white ring-emerald-800" : "bg-white text-emerald-900 ring-emerald-900/15 hover:bg-emerald-50")}
          >
            All learning modes
          </button>
          {availableModes.map((m) => {
            const Icon = MODE_ICON[m];
            return (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 transition", mode === m ? "bg-emerald-800 text-white ring-emerald-800" : "bg-white text-emerald-900 ring-emerald-900/15 hover:bg-emerald-50")}
              >
                <Icon className="h-3.5 w-3.5" /> {DELIVERY_META[m].label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMode("self_paced")}
            className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 transition", mode === "self_paced" ? "bg-emerald-800 text-white ring-emerald-800" : "bg-white text-emerald-900 ring-emerald-900/15 hover:bg-emerald-50")}
          >
            <Sparkles className="h-3.5 w-3.5" /> Self-Paced Learning
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-900/10 bg-white px-3 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-900/70">Compare fees in your currency</span>
          <CurrencyConvertButton amount={filtered[0] ? registrationFeeOf(filtered[0]) : 0} currency={normalizeCurrencyCode(state.settings.currency)} label="Currency converter" />
        </div>

        {filtered.length > 0 ? (
          <div className="mt-8 space-y-10">
            {groups.map(([groupName, items]) => (
              <div key={groupName}>
                <ScrollReveal className="flex flex-wrap items-end justify-between gap-2 border-b border-emerald-900/10 pb-3">
                  <div>
                    <h2 className="text-lg font-bold text-emerald-950">{groupName}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">{CATEGORY_COPY[groupName]}</p>
                  </div>
                  <p className="text-xs text-slate-500">
                    {items.length} {items.length === 1 ? "course" : "courses"} · {Array.from(new Set(items.map((p) => durationLabel(p)))).join(" · ")}
                  </p>
                </ScrollReveal>
                <StaggerGroup className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((program) => (
                    <ProgramCard key={program.id} program={program} onApply={onApply} />
                  ))}
                </StaggerGroup>
              </div>
            ))}
          </div>
        ) : (
          <ScrollReveal className="mt-10 rounded-2xl border border-dashed border-emerald-900/20 bg-emerald-50/60 p-8 text-center">
            <BookOpen className="mx-auto h-6 w-6 text-emerald-700" aria-hidden="true" />
            <p className="mt-3 font-medium text-emerald-950">
              {programs.length === 0
                ? "Our current programme catalogue is being updated."
                : "No programmes match your search."}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {programs.length === 0
                ? "Please check back soon or apply online to speak with admissions."
                : "Try a different keyword or clear the category and learning-mode filters."}
            </p>
          </ScrollReveal>
        )}

        <LearningArrangementCards />
      </section>
    </div>
  );
}

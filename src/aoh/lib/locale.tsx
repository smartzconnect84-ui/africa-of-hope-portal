import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import {
  TRANSLATE_LANGUAGES,
  getTranslatePref,
  isSiteLanguage,
  seedTranslations,
  setTranslatePref,
  useTranslatePref,
} from "@/aoh/lib/translate";
import { attachPageTranslator } from "@/aoh/lib/pageTranslator";

export type SiteLang = string;

const STORAGE_KEY = "aoh-site-lang";
const RTL_LANGUAGES = new Set(["ar", "fa", "ur", "he"]);

const STRINGS: Record<string, { en: string; sw: string; fr: string }> = {
  Home: { en: "Home", sw: "Nyumbani", fr: "Accueil" },
  About: { en: "About", sw: "Kuhusu", fr: "À propos" },
  Programmes: { en: "Programmes", sw: "Programu", fr: "Programmes" },
  Blog: { en: "Blog", sw: "Blogu", fr: "Blog" },
  Policies: { en: "Policies", sw: "Sera", fr: "Politiques" },
  Donate: { en: "Donate", sw: "Changia", fr: "Faire un don" },
  Verify: { en: "Verify", sw: "Thibitisha", fr: "Vérifier" },
  Admissions: { en: "Admissions", sw: "Udahili", fr: "Admissions" },
  Portal: { en: "School Portal", sw: "Tovuti ya Shule", fr: "Portail de l'école" },
  "School Portal": { en: "School Portal", sw: "Tovuti ya Shule", fr: "Portail de l'école" },
  "Apply online": { en: "Apply online", sw: "Tuma maombi", fr: "Postuler en ligne" },
  "My Courses": { en: "My Courses", sw: "Kozi zangu", fr: "Mes cours" },
  "Course Player": { en: "Course Player", sw: "Mchezaji wa kozi", fr: "Lecteur de cours" },
  Lessons: { en: "Lessons", sw: "Masomo", fr: "Leçons" },
  "Mark complete": { en: "Mark complete", sw: "Maliza somo", fr: "Marquer terminé" },
  Continue: { en: "Continue", sw: "Endelea", fr: "Continuer" },
  "Low-data mode": { en: "Low-data mode", sw: "Hali ya data kidogo", fr: "Mode données réduites" },
  Assignments: { en: "Assignments", sw: "Kazi za nyumbani", fr: "Devoirs" },
  Calendar: { en: "Calendar", sw: "Kalenda", fr: "Calendrier" },
  Discussions: { en: "Discussions", sw: "Majadiliano", fr: "Discussions" },
  Certificates: { en: "Certificates", sw: "Vyeti", fr: "Certificats" },
  Search: { en: "Search", sw: "Tafuta", fr: "Rechercher" },
  Language: { en: "Language", sw: "Lugha", fr: "Langue" },
};

const STATIC_TRANSLATIONS: Record<"sw" | "fr", Record<string, string>> = { sw: {}, fr: {} };
for (const [source, values] of Object.entries(STRINGS)) {
  STATIC_TRANSLATIONS.sw[source] = values.sw;
  STATIC_TRANSLATIONS.fr[source] = values.fr;
}

export function translate(lang: SiteLang, text: string): string {
  if (lang !== "sw" && lang !== "fr") return text;
  const hit = STRINGS[text.trim()];
  if (hit) return hit[lang];
  // Case-insensitive fallback so CMS labels like "programmes" still translate.
  const lower = text.trim().toLowerCase();
  const key = Object.keys(STRINGS).find((k) => k.toLowerCase() === lower);
  if (key) return STRINGS[key][lang];
  return text;
}

interface LocaleValue {
  lang: SiteLang;
  setLang: (l: SiteLang) => void;
  t: (text: string) => string;
}

const LocaleContext = createContext<LocaleValue>({ lang: "en", setLang: () => {}, t: (s) => s });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<SiteLang>(() => {
    try {
      const pref = getTranslatePref().target;
      if (isSiteLanguage(pref) && pref !== "en") return pref;
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && isSiteLanguage(stored)) return stored;
      if (isSiteLanguage(pref)) return pref;
    } catch { /* ignore */ }
    return "en";
  });
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
    document.documentElement.lang = lang;
    document.documentElement.dir = RTL_LANGUAGES.has(lang) ? "rtl" : "ltr";
    setTranslatePref({ target: lang });
  }, [lang]);
  useEffect(() => {
    if (lang === "sw" || lang === "fr") seedTranslations(lang, STATIC_TRANSLATIONS[lang]);
    return attachPageTranslator(lang);
  }, [lang]);
  const setLang = useCallback((next: SiteLang) => {
    if (isSiteLanguage(next)) setLangState(next);
  }, []);
  const value = useMemo<LocaleValue>(
    // Page text is rendered in English first and translated in place by
    // attachPageTranslator so every offered language takes full effect.
    () => ({ lang, setLang, t: (s) => s }),
    [lang, setLang],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleValue {
  return useContext(LocaleContext);
}

const SHORT_CODES: Record<string, string> = {
  en: "EN",
  fr: "FR",
  es: "ES",
  pt: "PT",
  ar: "AR",
  sw: "SW",
  de: "DE",
  it: "IT",
  nl: "NL",
  pl: "PL",
  ru: "RU",
  uk: "UK",
  el: "EL",
  tr: "TR",
  fa: "FA",
  ur: "UR",
  hi: "HI",
  bn: "BN",
  ta: "TA",
  "zh-CN": "ZH",
  "zh-TW": "TW",
  ja: "JA",
  ko: "KO",
  id: "ID",
  ms: "MS",
  vi: "VI",
  fil: "FIL",
  th: "TH",
  he: "HE",
  sv: "SV",
  no: "NO",
  da: "DA",
  fi: "FI",
  cs: "CS",
  ro: "RO",
  hu: "HU",
  af: "AF",
  sr: "SR",
  bg: "BG",
  sk: "SK",
  hr: "HR",
};

const OPTIONS: { id: string; label: string; short: string }[] = TRANSLATE_LANGUAGES.map((language) => ({
  id: language.code,
  label: language.label,
  short: SHORT_CODES[language.code] ?? language.code.slice(0, 2).toUpperCase(),
}));

/**
 * Single globe-icon menu holding every language. Used on the public top-bar
 * and the portal top-bar on all screen sizes — the full list lives inside the
 * icon dropdown so it never crowds the header. It also sets the language that
 * incoming messages translate into.
 */
export function LanguageSwitcher({ tone = "light", className }: { tone?: "light" | "dark"; className?: string }) {
  const { lang, setLang } = useLocale();
  const pref = useTranslatePref();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = OPTIONS.find((o) => o.id === lang) ?? OPTIONS.find((o) => o.id === pref.target) ?? OPTIONS[0];

  const choose = (id: string) => {
    if (!isSiteLanguage(id)) return;
    setTranslatePref({ target: id });
    setLang(id);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  return (
    <div ref={ref} translate="no" className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Language / Lugha / Langue — ${current.label}`}
        title={current.label}
        className={cn(
          "flex h-10 min-h-10 min-w-10 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 sm:h-11 sm:min-h-11 sm:min-w-11 sm:px-3",
          tone === "dark"
            ? "bg-white/10 text-white hover:bg-white/15"
            : "bg-slate-900/[0.04] text-slate-700 hover:bg-slate-900/[0.08]",
        )}
      >
        <Globe className="h-4 w-4 shrink-0" aria-hidden />
        <span aria-hidden>{current.short}</span>
        <ChevronDown className={cn("h-3 w-3 opacity-70 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Choose language"
          className="absolute right-0 top-full z-50 mt-2 max-h-[min(70dvh,22rem)] w-52 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-2xl"
        >
          <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Website and messages
          </p>
          {OPTIONS.map((o) => {
            const active = o.id === lang;
            return (
              <button
                key={o.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => choose(o.id)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-slate-50",
                  active && "bg-slate-900/[0.05] font-semibold",
                )}
              >
                <span className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[10px] font-bold",
                  active ? "bg-black text-white" : "bg-slate-100 text-slate-500",
                )}>
                  {o.short}
                </span>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {active && <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

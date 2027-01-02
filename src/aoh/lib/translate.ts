import { useEffect, useState } from "react";

export const TRANSLATE_LANGUAGES: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Español" },
  { code: "pt", label: "Português" },
  { code: "ar", label: "العربية" },
  { code: "sw", label: "Kiswahili" },
  { code: "de", label: "Deutsch" },
  { code: "it", label: "Italiano" },
  { code: "nl", label: "Nederlands" },
  { code: "pl", label: "Polski" },
  { code: "ru", label: "Русский" },
  { code: "uk", label: "Українська" },
  { code: "el", label: "Ελληνικά" },
  { code: "tr", label: "Türkçe" },
  { code: "fa", label: "فارسی" },
  { code: "ur", label: "اردو" },
  { code: "hi", label: "हिन्दी" },
  { code: "bn", label: "বাংলা" },
  { code: "ta", label: "தமிழ்" },
  { code: "zh-CN", label: "中文" },
  { code: "zh-TW", label: "繁體中文" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "id", label: "Bahasa Indonesia" },
  { code: "ms", label: "Bahasa Melayu" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "fil", label: "Filipino" },
  { code: "th", label: "ไทย" },
  { code: "he", label: "עברית" },
  { code: "sv", label: "Svenska" },
  { code: "no", label: "Norsk" },
  { code: "da", label: "Dansk" },
  { code: "fi", label: "Suomi" },
  { code: "cs", label: "Čeština" },
  { code: "ro", label: "Română" },
  { code: "hu", label: "Magyar" },
  { code: "af", label: "Afrikaans" },
  { code: "sr", label: "Српски" },
  { code: "bg", label: "Български" },
  { code: "sk", label: "Slovenčina" },
  { code: "hr", label: "Hrvatski" },
];

export const SITE_LANGUAGE_CODES = ['en', 'sw', 'fr'] as const;

export function isSiteLanguage(code: string): code is (typeof SITE_LANGUAGE_CODES)[number] {
  return (SITE_LANGUAGE_CODES as readonly string[]).includes(code);
}

const PREF = "aoh-translate-pref";
const CHANGE = "aoh:translate-pref";
const cache = new Map<string, string>();

export interface TranslatePref {
  /** Language messages are translated into. */
  target: string;
  /** Translate incoming messages without tapping each one. */
  auto: boolean;
}

export function getTranslatePref(): TranslatePref {
  try {
    const raw = localStorage.getItem(PREF);
    if (raw) return { target: "en", auto: false, ...(JSON.parse(raw) as Partial<TranslatePref>) };
  } catch {
    /* ignore */
  }
  return { target: "en", auto: false };
}

export function setTranslatePref(next: Partial<TranslatePref>) {
  try {
    localStorage.setItem(PREF, JSON.stringify({ ...getTranslatePref(), ...next }));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(CHANGE));
}

export function useTranslatePref(): TranslatePref {
  const [pref, setPref] = useState<TranslatePref>(getTranslatePref);
  useEffect(() => {
    const on = () => setPref(getTranslatePref());
    window.addEventListener(CHANGE, on);
    return () => window.removeEventListener(CHANGE, on);
  }, []);
  return pref;
}

/** Translate text into `target` (source language is detected). Throws on failure. */
export async function translateText(text: string, target: string): Promise<string> {
  const clean = text.trim().slice(0, 480);
  if (!clean) return "";
  const key = `${target}|${clean}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(`autodetect|${target}`)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Translation service is unavailable. Try again shortly.");
  const json = (await res.json()) as { responseData?: { translatedText?: string }; responseStatus?: number | string };
  const out = json.responseData?.translatedText;
  const status = Number(json.responseStatus ?? 200);
  if (out && status === 403 && /two distinct languages/i.test(out)) {
    // The source is already in the target language, so the text is unchanged.
    cache.set(key, clean);
    return clean;
  }
  if (!out || status !== 200) throw new Error("This message could not be translated.");
  cache.set(key, out);
  return out;
}

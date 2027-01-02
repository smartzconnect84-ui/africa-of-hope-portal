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

export const SITE_LANGUAGE_CODES: string[] = TRANSLATE_LANGUAGES.map((language) => language.code);

export function isSiteLanguage(code: string): boolean {
  return SITE_LANGUAGE_CODES.includes(code);
}

const PREF = "aoh-translate-pref";
const CHANGE = "aoh:translate-pref";
const cache = new Map<string, string>();
const STORE_PREFIX = "aoh-site-translations-v1:";
const MAX_STORED = 1500;
const stores = new Map<string, Record<string, string>>();

const cacheKey = (target: string, source: string) => `${target}|${source}`;

function loadStore(target: string): Record<string, string> {
  const cached = stores.get(target);
  if (cached) return cached;
  let store: Record<string, string> = {};
  try {
    const raw = localStorage.getItem(STORE_PREFIX + target);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        store = Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        );
      }
    }
  } catch { /* storage is optional */ }
  stores.set(target, store);
  return store;
}

function saveStore(target: string, store: Record<string, string>) {
  try {
    const keys = Object.keys(store);
    if (keys.length > MAX_STORED) {
      for (const old of keys.slice(0, keys.length - MAX_STORED)) delete store[old];
    }
    localStorage.setItem(STORE_PREFIX + target, JSON.stringify(store));
  } catch { /* storage is optional */ }
}

/** Returns a cached translation, or null when this text has not been translated yet. */
export function cachedTranslation(source: string, target: string): string | null {
  const clean = source.replace(/\s+/g, " ").trim();
  if (!clean || !target) return clean || null;
  const key = cacheKey(target, clean);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const stored = loadStore(target)[clean];
  if (typeof stored === "string") {
    cache.set(key, stored);
    return stored;
  }
  return null;
}

export function rememberTranslation(source: string, target: string, translated: string) {
  const clean = source.replace(/\s+/g, " ").trim();
  const value = translated.trim();
  if (!clean || !value || !target) return;
  cache.set(cacheKey(target, clean), value);
  const store = loadStore(target);
  store[clean] = value;
  saveStore(target, store);
}

/** Preloads known short labels so common navigation words show at once. */
export function seedTranslations(target: string, entries: Record<string, string>) {
  const store = loadStore(target);
  for (const [source, value] of Object.entries(entries)) {
    const clean = source.replace(/\s+/g, " ").trim();
    const translated = value.trim();
    if (!clean || !translated) continue;
    cache.set(cacheKey(target, clean), translated);
    if (!(clean in store)) store[clean] = translated;
  }
  saveStore(target, store);
}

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

async function requestTranslation(text: string, target: string): Promise<string> {
  // Same-origin Worker endpoint keeps provider calls server-side and avoids
  // browser CORS and per-visitor quota limits.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q: text, target }),
      });
      if (res.ok) {
        const data = (await res.json()) as { translated?: string };
        if (typeof data.translated === "string" && data.translated.trim()) return data.translated;
      }
      if (res.status === 400) break;
    } catch { /* retry or fall through */ }
    if (attempt < 2) await new Promise((resolve) => window.setTimeout(resolve, 250 * (attempt + 1)));
  }
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = (await res.json()) as unknown;
      const segments = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
      const out = segments
        .map((segment: unknown) => (Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : ""))
        .join("");
      if (out.trim()) return out;
    }
  } catch { /* fall through to MyMemory */ }
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`autodetect|${target}`)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Translation service is unavailable. Try again shortly.");
  const json = (await res.json()) as {
    responseData?: { translatedText?: string };
    responseStatus?: number | string;
    quotaFinished?: boolean;
  };
  const out = json.responseData?.translatedText;
  const status = Number(json.responseStatus ?? 200);
  if (out && status === 403 && /two distinct languages/i.test(out)) {
    // The source is already in the target language, so the text is unchanged.
    return text;
  }
  if (json.quotaFinished) throw new Error("The translation limit was reached. Try again later.");
  if (!out || status !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) {
    throw new Error("This text could not be translated.");
  }
  return out;
}

/** Translate text into `target` (source language is detected). Throws on failure. */
export async function translateText(text: string, target: string): Promise<string> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 480);
  if (!clean) return "";
  const hit = cachedTranslation(clean, target);
  if (hit !== null) return hit;
  const out = await requestTranslation(clean, target);
  rememberTranslation(clean, target, out);
  return out;
}

const MAX_QUERY_CHARS = 4000;
const MAX_CHUNK_CHARS = 3600;

function splitForTranslation(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_CHUNK_CHARS) return [clean];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > MAX_CHUNK_CHARS) {
    const slice = rest.slice(0, MAX_CHUNK_CHARS);
    let cut = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "), slice.lastIndexOf("; "));
    if (cut < 120) cut = slice.lastIndexOf(" ");
    if (cut < 60) cut = slice.length;
    else cut += 1;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
}

function buildBatches(pieces: string[]): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const piece of pieces) {
    const extra = piece.length + (current.length > 0 ? 1 : 0);
    if (current.length > 0 && (length + extra > MAX_QUERY_CHARS || current.length >= 130)) {
      batches.push(current);
      current = [];
      length = 0;
    }
    current.push(piece);
    length += piece.length + (current.length > 1 ? 1 : 0);
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function translatePieceBatch(batch: string[], target: string) {
  let joined: string;
  try {
    joined = await requestTranslation(batch.join("\n"), target);
  } catch {
    return;
  }
  const lines = joined.split(/\r?\n/).map((line) => line.trim());
  if (lines.length === batch.length && lines.every(Boolean)) {
    batch.forEach((piece, index) => rememberTranslation(piece, target, lines[index]));
    return;
  }
  // The service merged or dropped a line. Translate the pieces one by one so
  // each text node keeps its own translation.
  for (const piece of batch) {
    if (cachedTranslation(piece, target) !== null) continue;
    try {
      const out = await requestTranslation(piece, target);
      if (out.trim()) rememberTranslation(piece, target, out);
    } catch { /* leave this piece in English */ }
  }
}

/**
 * Translates many short pieces of page text with the minimum number of requests.
 * Successful results are cached so route changes and later visits are instant.
 */
export async function translateBatch(sources: string[], target: string): Promise<void> {
  if (!target || target === "en") return;
  const unique = [...new Set(sources.map((source) => source.replace(/\s+/g, " ").trim()).filter(Boolean))];
  const needed = new Map<string, string[]>();
  const pieces = new Set<string>();
  for (const source of unique) {
    if (cachedTranslation(source, target) !== null) continue;
    const chunks = splitForTranslation(source);
    needed.set(source, chunks);
    for (const chunk of chunks) {
      if (cachedTranslation(chunk, target) === null) pieces.add(chunk);
    }
  }
  if (needed.size === 0) return;
  const batches = buildBatches([...pieces]);
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next++];
      await translatePieceBatch(batch, target);
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, batches.length) }, worker));
  for (const [source, chunks] of needed) {
    if (cachedTranslation(source, target) !== null) continue;
    const translated = chunks.map((chunk) => cachedTranslation(chunk, target));
    if (translated.every((value): value is string => value !== null)) {
      rememberTranslation(source, target, translated.join(" "));
    }
  }
}

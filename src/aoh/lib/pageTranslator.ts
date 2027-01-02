import { cachedTranslation, translateBatch } from "./translate";

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "CODE",
  "PRE",
  "TEXTAREA",
  "INPUT",
  "SVG",
  "CANVAS",
  "TEMPLATE",
]);
const TRANSLATE_ATTRS = ["placeholder", "title", "aria-label"] as const;
const HEAD_META: ReadonlyArray<{ attr: "name" | "property"; key: string }> = [
  { attr: "name", key: "description" },
  { attr: "property", key: "og:title" },
  { attr: "property", key: "og:description" },
  { attr: "property", key: "og:image:alt" },
  { attr: "name", key: "twitter:title" },
  { attr: "name", key: "twitter:description" },
  { attr: "name", key: "twitter:image:alt" },
];

interface PieceRecord {
  source: string;
  prefix: string;
  suffix: string;
  rendered: string;
}

const textRecords = new WeakMap<Text, PieceRecord>();
const attrRecords = new WeakMap<Element, Map<string, PieceRecord>>();
const headRecords = new WeakMap<Element, PieceRecord>();

function splitWhitespace(value: string) {
  const start = value.length - value.trimStart().length;
  const end = value.trimEnd().length;
  return {
    prefix: value.slice(0, start),
    source: value.slice(start, end),
    suffix: value.slice(end),
  };
}

function isTranslatable(source: string): boolean {
  const clean = source.trim();
  if (clean.length < 2) return false;
  if (!/\p{L}/u.test(clean)) return false;
  if (/^(?:https?:\/\/|mailto:|tel:|www\.)\S+$/i.test(clean)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  if (/^(?:PDF|FAQ|CV|ID|AI|AOH|SMS|URL|GPS|IT|OK)$/i.test(clean)) return false;
  return true;
}

function isSkippedElement(element: Element): boolean {
  if (SKIP_TAGS.has(element.tagName.toUpperCase())) return true;
  if (element.getAttribute("translate") === "no") return true;
  if (element.hasAttribute("data-no-translate") || element.classList.contains("notranslate")) return true;
  const editable = element.getAttribute("contenteditable");
  return editable !== null && editable !== "false";
}

function recordFor(
  current: string,
  existing: PieceRecord | undefined,
): PieceRecord {
  if (existing && (current === existing.rendered || current === existing.prefix + existing.source + existing.suffix)) {
    return existing;
  }
  const parts = splitWhitespace(current);
  const next: PieceRecord = { ...parts, rendered: current };
  if (existing) {
    existing.source = next.source;
    existing.prefix = next.prefix;
    existing.suffix = next.suffix;
    existing.rendered = current;
    return existing;
  }
  return next;
}

/** Restores the English copy saved in records before a translation was applied. */
function restoreEnglish() {
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node as Text;
      const current = text.nodeValue ?? "";
      const record = textRecords.get(text);
      if (record && current === record.rendered) {
        const restored = record.prefix + record.source + record.suffix;
        if (restored !== current) text.nodeValue = restored;
        record.rendered = restored;
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    if (isSkippedElement(element)) return;
    const attrs = attrRecords.get(element);
    if (attrs) {
      for (const attr of TRANSLATE_ATTRS) {
        const record = attrs.get(attr);
        if (!record) continue;
        const current = element.getAttribute(attr);
        if (current === null || current !== record.rendered) continue;
        const restored = record.prefix + record.source + record.suffix;
        if (restored !== current) element.setAttribute(attr, restored);
        record.rendered = restored;
      }
    }
    for (const child of element.childNodes) visit(child);
  };
  const restoreHeadElement = (
    element: Element,
    read: () => string | null,
    write: (value: string) => void,
  ) => {
    const record = headRecords.get(element);
    if (!record) return;
    const current = read();
    if (current === null || current !== record.rendered) return;
    const restored = record.prefix + record.source + record.suffix;
    if (restored !== current) write(restored);
    record.rendered = restored;
  };
  if (document.head) {
    const title = document.head.querySelector("title");
    if (title) {
      restoreHeadElement(
        title,
        () => title.textContent ?? "",
        (value) => { title.textContent = value; },
      );
    }
    for (const { attr, key } of HEAD_META) {
      const meta = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!meta) continue;
      restoreHeadElement(
        meta,
        () => meta.getAttribute("content"),
        (value) => { meta.setAttribute("content", value); },
      );
    }
  }
  if (document.body) visit(document.body);
}

/**
 * Translates the visible page copy into the selected language and follows
 * route/content changes. English restores the original copy without a reload.
 */
export function attachPageTranslator(lang: string): () => void {
  if (typeof document === "undefined" || !document.body) return () => {};
  if (lang === "en") {
    restoreEnglish();
    return () => {};
  }

  let stopped = false;
  let scanTimer: number | null = null;
  let flushTimer: number | null = null;
  let queued = new Set<string>();
  let flushing = false;
  let retryTimer: number | null = null;
  const failed = new Map<string, number>();
  const FAILED_RETRY_MS = 15000;
  const isFailed = (source: string) => (failed.get(source) ?? 0) > Date.now();

  const queue = (source: string) => {
    if (!isTranslatable(source) || isFailed(source)) return;
    if (cachedTranslation(source, lang) === null) queued.add(source);
  };

  const processText = (text: Text) => {
    const current = text.nodeValue ?? "";
    if (!current.trim()) return;
    let record = textRecords.get(text);
    if (!record) {
      record = recordFor(current, undefined);
      textRecords.set(text, record);
    } else {
      record = recordFor(current, record);
      textRecords.set(text, record);
    }
    const key = record.source.replace(/\s+/g, " ").trim();
    if (!key) return;
    let translated: string | null;
    if (isTranslatable(key)) {
      translated = cachedTranslation(key, lang);
      if (translated === null) {
        record.rendered = current;
        queue(key);
        return;
      }
    } else {
      translated = key;
    }
    const desired = record.prefix + translated + record.suffix;
    if (desired !== current) {
      record.rendered = desired;
      text.nodeValue = desired;
    } else {
      record.rendered = current;
    }
  };

  const processAttr = (element: Element, attr: (typeof TRANSLATE_ATTRS)[number]) => {
    const current = element.getAttribute(attr);
    if (!current || !current.trim()) return;
    let records = attrRecords.get(element);
    if (!records) {
      records = new Map();
      attrRecords.set(element, records);
    }
    let record = records.get(attr);
    record = recordFor(current, record);
    records.set(attr, record);
    const key = record.source.replace(/\s+/g, " ").trim();
    if (!key) return;
    let translated: string | null;
    if (isTranslatable(key)) {
      translated = cachedTranslation(key, lang);
      if (translated === null) {
        record.rendered = current;
        queue(key);
        return;
      }
    } else {
      translated = key;
    }
    const desired = record.prefix + translated + record.suffix;
    if (desired !== current) {
      record.rendered = desired;
      element.setAttribute(attr, desired);
    } else {
      record.rendered = current;
    }
  };

  const processHeadElement = (
    element: Element,
    read: () => string | null,
    write: (value: string) => void,
  ) => {
    const current = read();
    if (!current || !current.trim()) return;
    const record = recordFor(current, headRecords.get(element));
    headRecords.set(element, record);
    const key = record.source.replace(/\s+/g, " ").trim();
    if (!key) return;
    let translated: string | null;
    if (isTranslatable(key)) {
      translated = cachedTranslation(key, lang);
      if (translated === null) {
        record.rendered = current;
        queue(key);
        return;
      }
    } else {
      translated = key;
    }
    const desired = record.prefix + translated + record.suffix;
    if (desired !== current) {
      record.rendered = desired;
      write(desired);
    } else {
      record.rendered = current;
    }
  };

  const scanHead = () => {
    if (typeof document.head === "undefined" || !document.head) return;
    const title = document.head.querySelector("title");
    if (title) {
      processHeadElement(
        title,
        () => title.textContent ?? "",
        (value) => { title.textContent = value; },
      );
    }
    for (const { attr, key } of HEAD_META) {
      const meta = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!meta) continue;
      processHeadElement(
        meta,
        () => meta.getAttribute("content"),
        (value) => { meta.setAttribute("content", value); },
      );
    }
  };

  const scan = () => {
    if (stopped) return;
    scanHead();
    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        processText(node as Text);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const element = node as Element;
      if (isSkippedElement(element)) return;
      for (const attr of TRANSLATE_ATTRS) processAttr(element, attr);
      for (const child of element.childNodes) visit(child);
    };
    visit(document.body);
    scheduleFlush();
  };

  const scheduleScan = () => {
    if (stopped || scanTimer !== null) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      scan();
    }, 60);
  };

  const scheduleFlush = () => {
    if (stopped || flushing || queued.size === 0 || flushTimer !== null) return;
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      void flush();
    }, 120);
  };

  const flush = async () => {
    if (stopped || flushing) return;
    const sources = [...queued].filter(
      (source) => !isFailed(source) && cachedTranslation(source, lang) === null,
    );
    queued = new Set();
    if (sources.length === 0) return;
    flushing = true;
    try {
      await translateBatch(sources, lang);
    } catch { /* keep failed text in English */ }
    flushing = false;
    if (stopped) return;
    let hasFailed = false;
    for (const source of sources) {
      if (cachedTranslation(source, lang) === null) {
        failed.set(source, Date.now() + FAILED_RETRY_MS);
        hasFailed = true;
      } else {
        failed.delete(source);
      }
    }
    scheduleScan();
    if (queued.size > 0) scheduleFlush();
    if (hasFailed && retryTimer === null) {
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!stopped) scan();
      }, FAILED_RETRY_MS + 100);
    }
  };

  const observer = new MutationObserver(() => {
    if (!stopped) scheduleScan();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...TRANSLATE_ATTRS],
  });
  if (document.head) {
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["content"],
    });
  }

  scan();

  return () => {
    stopped = true;
    observer.disconnect();
    if (scanTimer !== null) window.clearTimeout(scanTimer);
    if (flushTimer !== null) window.clearTimeout(flushTimer);
    if (retryTimer !== null) window.clearTimeout(retryTimer);
  };
}

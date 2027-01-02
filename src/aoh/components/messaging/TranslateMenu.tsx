import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { TRANSLATE_LANGUAGES, isSiteLanguage, setTranslatePref, useTranslatePref } from "@/aoh/lib/translate";
import { useLocale } from "@/aoh/lib/locale";
import { cn } from "@/aoh/lib/utils";

/**
 * Language picker for chats. It sets the language that incoming messages are
 * translated into, and can switch on automatic translation of every incoming
 * message. Each person chooses their own language, so two people can chat in
 * different languages and each reads the thread in their own language.
 */
export default function TranslateMenu({
  align = "right",
  placement = "below",
  className,
}: {
  align?: "left" | "right";
  placement?: "above" | "below";
  className?: string;
}) {
  const pref = useTranslatePref();
  const { setLang } = useLocale();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Keep the menu inside the visible screen for both the header button and the
  // composer button on small phones, opening above the composer when needed.
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const update = () => {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(288, vw - 24);
      const height = panelRef.current?.offsetHeight ?? 220;
      let left = align === "right" ? rect.right - width : rect.left;
      left = Math.max(12, Math.min(left, vw - width - 12));
      let top: number;
      if (placement === "above") {
        top = rect.top - height - 8;
        if (top < 8) top = Math.min(rect.bottom + 8, vh - height - 8);
      } else {
        top = rect.bottom + 8;
        if (top + height > vh - 8) top = Math.max(8, rect.top - height - 8);
      }
      setPosition({ top: Math.max(8, top), left, width });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, align, placement]);

  const choose = (code: string) => {
    setTranslatePref({ target: code });
    if (isSiteLanguage(code)) setLang(code);
  };

  return (
    <div className={cn("relative shrink-0", className)}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Chat language and translation"
        aria-expanded={open}
        aria-pressed={pref.auto}
        title="Chat language and translation"
        className={cn(
          "grid h-9 w-9 place-items-center rounded-full text-slate-600 transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50",
          pref.auto && "bg-emerald-100 text-emerald-800",
        )}
      >
        <Languages className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close language menu"
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            ref={panelRef}
            className="fixed z-40 max-h-[calc(100dvh-1rem)] space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-xl"
            style={
              position
                ? { top: position.top, left: position.left, width: position.width }
                : { top: 0, left: 0, width: "min(18rem, calc(100vw - 1.5rem))", visibility: "hidden" }
            }
          >
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-500">My language</span>
              <select
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={pref.target}
                onChange={(e) => choose(e.currentTarget.value)}
              >
                <optgroup label="Website and messages">
                  {TRANSLATE_LANGUAGES.filter((language) => isSiteLanguage(language.code)).map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Messages only">
                  {TRANSLATE_LANGUAGES.filter((language) => !isSiteLanguage(language.code)).map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label className="flex items-start gap-2 text-slate-700">
              <input
                type="checkbox"
                className="mt-1"
                checked={pref.auto}
                onChange={(e) => setTranslatePref({ auto: e.currentTarget.checked })}
              />
              <span>Translate incoming messages automatically into my language</span>
            </label>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Website labels change only for English, Kiswahili, and Français. Other languages translate messages only.
            </p>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Your messages stay as you type them. Each person reads them in their own language.
              Or open a message menu and choose Translate.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

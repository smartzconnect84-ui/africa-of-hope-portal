import { useEffect, useState } from "react";
import { Languages } from "lucide-react";
import { TRANSLATE_LANGUAGES, setTranslatePref, useTranslatePref } from "@/aoh/lib/translate";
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
  className,
}: {
  align?: "left" | "right";
  className?: string;
}) {
  const pref = useTranslatePref();
  const { setLang } = useLocale();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const choose = (code: string) => {
    setTranslatePref({ target: code });
    setLang(code === "sw" ? "sw" : code === "fr" ? "fr" : "en");
  };

  return (
    <div className={cn("relative shrink-0", className)}>
      <button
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
            className={cn(
              "absolute top-10 z-40 w-[min(18rem,calc(100vw-1.5rem))] space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-xl",
              align === "right" ? "right-0" : "left-0",
            )}
          >
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-500">My language</span>
              <select
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={pref.target}
                onChange={(e) => choose(e.currentTarget.value)}
              >
                {TRANSLATE_LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.label}
                  </option>
                ))}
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
              Your messages stay as you type them. Each person reads them in their own language.
              Or open a message menu and choose Translate.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Check, Globe } from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/aoh/components/ui/dialog";
import { TRANSLATE_LANGUAGES, getTranslatePref, setTranslatePref } from "@/aoh/lib/translate";
import { useLocale, type SiteLang } from "@/aoh/lib/locale";
import { cn } from "@/aoh/lib/utils";

export const languageOnboardedKey = (userId: string) => `aoh-language-onboarded-${userId}`;

export function hasChosenLanguage(userId: string): boolean {
  try {
    return localStorage.getItem(languageOnboardedKey(userId)) === "1";
  } catch {
    return false;
  }
}

function markLanguageChosen(userId: string) {
  try {
    localStorage.setItem(languageOnboardedKey(userId), "1");
  } catch {
    /* optional preference */
  }
}

/**
 * First sign-in language picker. The chosen language becomes the portal
 * language and the target for automatic message translation, so people who
 * write in different languages can still talk to each other.
 */
export default function FirstLoginLanguageDialog({
  userId,
  open,
  onClose,
}: {
  userId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { setLang } = useLocale();
  const [selected, setSelected] = useState(() => getTranslatePref().target);

  useEffect(() => {
    if (open) setSelected(getTranslatePref().target);
  }, [open]);

  const apply = (code: string) => {
    setTranslatePref({ target: code, auto: true });
    const siteLang: SiteLang = code === "sw" ? "sw" : code === "fr" ? "fr" : "en";
    setLang(siteLang);
    markLanguageChosen(userId);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          // Closing the dialog keeps the current language and does not ask again.
          markLanguageChosen(userId);
          onClose();
        }
      }}
    >
      <DialogContent
        data-aoh-language-picker
        className="z-[100] w-[calc(100vw-1rem)] max-w-lg gap-3 p-4 sm:p-6"
        showCloseButton={false}
      >
        <DialogHeader>
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 sm:mx-0">
            <Globe className="h-6 w-6" />
          </span>
          <DialogTitle>Choose your language</DialogTitle>
          <DialogDescription>
            Select the language you want to use in the portal. Messages from other people will be
            translated into this language. You can change it later from the globe button or inside
            any chat.
          </DialogDescription>
        </DialogHeader>

        <div
          role="radiogroup"
          aria-label="Choose your language"
          className="grid max-h-[48dvh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3"
        >
          {TRANSLATE_LANGUAGES.map((language) => {
            const active = selected === language.code;
            return (
              <button
                key={language.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSelected(language.code)}
                onDoubleClick={() => apply(language.code)}
                className={cn(
                  "flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition",
                  active
                    ? "border-emerald-700 bg-emerald-50 font-semibold text-emerald-900"
                    : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{language.label}</span>
                {active && <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-center text-[11px] text-slate-500 sm:text-left">
            You can change this any time.
          </p>
          <Button
            type="button"
            onClick={() => apply(selected)}
            className="h-11 w-full bg-emerald-700 hover:bg-emerald-800 sm:h-10 sm:w-auto"
          >
            Continue
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

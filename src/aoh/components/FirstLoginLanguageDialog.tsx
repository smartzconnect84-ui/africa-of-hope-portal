import { useEffect, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/aoh/components/ui/dialog";
import { TRANSLATE_LANGUAGES, getTranslatePref, isSiteLanguage, setTranslatePref } from "@/aoh/lib/translate";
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
    if (isSiteLanguage(code)) setLang(code as SiteLang);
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
            translated into this language. Website labels change only for English, Kiswahili, and
            Français. Other languages translate messages only. You can change it later from the
            globe button or inside any chat.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <label htmlFor="first-login-language" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Language
          </label>
          <div className="relative">
            <select
              id="first-login-language"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              aria-label="Choose your language"
              className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-4 pr-10 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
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
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
          </div>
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

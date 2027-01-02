import type { ReactNode } from "react";
import { ChevronRight, Clock3, Globe, Laptop, MapPin, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { useApp } from "@/aoh/context/AppContext";
import { programCode } from "@/aoh/lib/identifiers";
import { programSlug } from "@/aoh/lib/programSlugs";
import {
  DELIVERY_META, SELF_PACED_META, costSummary, durationLabel, isIntensiveShortCourse, isProgramClosed,
  programModes, programmeCategoryOf,
} from "@/aoh/lib/programDelivery";
import type { DeliveryMode, Program } from "@/aoh/types";
import { cn } from "@/aoh/lib/utils";
import ProgramCover from "../ProgramCover";
import WhatsAppShareButton from "./WhatsAppShareButton";
import { buttonMotionProps } from "./motionConstants";

const MODE_ICON: Record<DeliveryMode, typeof Laptop> = {
  online: Laptop,
  blended: Globe,
  onsite: MapPin,
};

/**
 * Shared programme card used on every public programme surface and in the
 * Program Builder. It keeps the same avatar/cover treatment everywhere.
 */
export default function ProgramCard({
  program,
  onPlan,
  onApply,
  compact = false,
  className,
  editable = false,
  titleBadge,
  extra,
  adminActions,
}: {
  program: Program;
  onPlan?: (program: Program) => void;
  onApply?: (programId?: string) => void;
  compact?: boolean;
  className?: string;
  /** Builder mode: show the upload/reset cover controls. */
  editable?: boolean;
  /** Builder-only badge beside the title (for example Draft). */
  titleBadge?: ReactNode;
  /** Extra builder-only details such as schedule and modules. */
  extra?: ReactNode;
  /** Builder-only action row; replaces the public Apply/Share buttons. */
  adminActions?: ReactNode;
}) {
  const { state } = useApp();
  const closed = isProgramClosed(program);
  const intensive = isIntensiveShortCourse(program);
  const cost = costSummary(program, state.settings);
  const modes = programModes(program);
  const primaryLabel = intensive ? "Apply for this course" : "Plan & Apply";
  const runPrimary = () => {
    if (closed) return;
    if (onPlan) onPlan(program);
    else onApply?.(program.id);
  };

  return (
    <article
      className={cn(
        "aoh-card aoh-glass group flex h-full flex-col overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-[0_22px_50px_-34px_rgba(18,22,19,0.5)] transition-all duration-300 hover:-translate-y-1 hover:shadow-xl",
        className,
      )}
    >
      <div className="relative">
        <ProgramCover program={program} editable={editable} className="aoh-card-media" />
        <span className="absolute left-3 top-3 z-10 rounded-full bg-emerald-950/90 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-300 shadow lg:backdrop-blur">
          {closed ? "Closed" : `Registration ${cost.registration}`}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">
          {programmeCategoryOf(program)}
        </p>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
          <h3 className={cn("font-bold leading-tight tracking-tight text-emerald-950", compact ? "line-clamp-2 text-lg" : "text-xl")}>
            {program.title}
          </h3>
          {titleBadge ? <div className="flex shrink-0 flex-wrap justify-end gap-1">{titleBadge}</div> : null}
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-emerald-800">
          <Clock3 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          {durationLabel(program)} · {modes.map((m) => DELIVERY_META[m].short).join(" · ")}
          {program.selfPacedEnabled ? ` · ${SELF_PACED_META.short}` : ""}
        </p>
        <p className={cn("mt-3 text-sm leading-6 text-slate-600", compact ? "line-clamp-2" : "line-clamp-3")}>
          {program.description || "Programme details will be available soon."}
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {modes.map((m) => {
            const Icon = MODE_ICON[m];
            return (
              <span key={m} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-900/10">
                <Icon className="h-3 w-3" /> {DELIVERY_META[m].short}
              </span>
            );
          })}
          {program.selfPacedEnabled && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-900/15">
              <Sparkles className="h-3 w-3" /> {SELF_PACED_META.short}
            </span>
          )}
        </div>
        {!compact && (
          <dl className="mt-5 grid grid-cols-2 gap-2 border-t border-emerald-900/10 pt-4">
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80">Duration</dt>
              <dd className="mt-0.5 text-sm font-semibold text-emerald-950">{durationLabel(program)}</dd>
            </div>
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80">Tuition</dt>
              <dd className="mt-0.5 text-sm font-semibold text-emerald-950">Sponsored · {cost.registration} registration</dd>
            </div>
          </dl>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
          <span className="min-w-0 break-all font-mono">Program code: {programCode(program)}</span>
          <a href={`/programmes/${programSlug(program.title, program.id)}`} className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-emerald-700 underline-offset-2 hover:underline">
            View details <ChevronRight className="h-3.5 w-3.5" />
          </a>
        </div>
        {extra}
        {adminActions ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-emerald-900/10 pt-3">{adminActions}</div>
        ) : (
          <div className="mt-5 flex flex-col gap-2">
            <motion.button
              type="button"
              onClick={runPrimary}
              disabled={closed}
              {...buttonMotionProps}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-800 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {closed ? "Applications closed" : primaryLabel} {!closed && <ChevronRight className="h-4 w-4" />}
            </motion.button>
            <WhatsAppShareButton program={program} label="Share to WhatsApp" />
          </div>
        )}
      </div>
    </article>
  );
}

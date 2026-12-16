import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ExternalLink, X } from "lucide-react";
import type { Promotion } from "@/aoh/lib/promotions";
import { cn } from "@/aoh/lib/utils";

function useCountdown(target: string) {
  const targetMs = useMemo(() => (target ? new Date(target).getTime() : 0), [target]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!targetMs) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [targetMs]);
  const diff = Math.max(0, targetMs - now);
  if (!targetMs || diff <= 0) return null;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return { days, hours, minutes, seconds };
}

function Countdown({ target, accent }: { target: string; accent: string }) {
  const left = useCountdown(target);
  if (!left) return null;
  const cells: [string, number][] = [
    ["Days", left.days],
    ["Hrs", left.hours],
    ["Min", left.minutes],
    ["Sec", left.seconds],
  ];
  return (
    <div className="mt-4 flex items-center justify-center gap-2" aria-label="Offer countdown">
      {cells.map(([label, value]) => (
        <div key={label} className="min-w-[3.25rem] rounded-xl bg-black/25 px-2 py-1.5 text-center backdrop-blur-sm">
          <div className="text-lg font-black leading-none tabular-nums" style={{ color: accent }}>{String(value).padStart(2, "0")}</div>
          <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-widest opacity-80">{label}</div>
        </div>
      ))}
    </div>
  );
}

function TemplateFlair({ template, accent }: { template: string; accent: string }) {
  if (template === "christmas") {
    return (
      <>
        <span className="pointer-events-none absolute inset-x-0 top-0 h-1.5" style={{ background: `linear-gradient(90deg, ${accent}, #b91c1c, ${accent})` }} aria-hidden="true" />
        <span className="pointer-events-none absolute left-5 top-4 text-2xl opacity-70" aria-hidden="true">❄</span>
        <span className="pointer-events-none absolute right-6 top-5 text-lg opacity-50" aria-hidden="true">❄</span>
        <span className="pointer-events-none absolute bottom-4 right-5 text-xl opacity-40" aria-hidden="true">✦</span>
      </>
    );
  }
  if (template === "black_friday") {
    return (
      <>
        <span className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ backgroundImage: `repeating-linear-gradient(135deg, ${accent} 0 12px, transparent 12px 28px)` }} aria-hidden="true" />
        <span className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full blur-2xl" style={{ background: accent, opacity: 0.35 }} aria-hidden="true" />
      </>
    );
  }
  if (template === "new_year") {
    return (
      <>
        <span className="pointer-events-none absolute inset-0 opacity-20" style={{ backgroundImage: `radial-gradient(circle at 20% 20%, ${accent} 0 1px, transparent 2px), radial-gradient(circle at 80% 30%, ${accent} 0 1px, transparent 2px), radial-gradient(circle at 60% 80%, ${accent} 0 1px, transparent 2px)` }} aria-hidden="true" />
        <span className="pointer-events-none absolute inset-x-6 top-0 h-px" style={{ background: accent }} aria-hidden="true" />
      </>
    );
  }
  if (template === "admissions") {
    return (
      <>
        <span className="pointer-events-none absolute inset-x-0 top-0 h-2" style={{ background: `linear-gradient(90deg, ${accent}, #f7e7a1, ${accent})` }} aria-hidden="true" />
        <span className="pointer-events-none absolute -left-16 -bottom-20 h-48 w-48 rounded-full bg-white/10" aria-hidden="true" />
      </>
    );
  }
  return <span className="pointer-events-none absolute inset-x-0 top-0 h-1" style={{ background: accent }} aria-hidden="true" />;
}

function ctaLinkProps(url: string) {
  const trimmed = url.trim();
  const external = /^https?:\/\//i.test(trimmed);
  return external ? { href: trimmed, target: "_blank", rel: "noopener noreferrer" } : { href: trimmed || "#" };
}

interface Props {
  promotion: Promotion;
  preview?: boolean;
  onDismiss?: () => void;
  onCtaClick?: (which: "primary" | "secondary", url: string) => void;
}

/**
 * Presentational campaign creative shared by the live pop-up and the admin
 * preview. The outer Spotlight wrapper handles the fixed overlay and motion.
 */
export default function PromotionCreative({ promotion: p, preview, onDismiss, onCtaClick }: Props) {
  const compact = p.displayStyle === "top_bar" || p.displayStyle === "bottom_notification";
  const greeting = p.displayStyle === "greeting_card";
  const full = p.displayStyle === "fullscreen";
  const banner = p.bannerImageUrl ? (
    <img
      src={p.bannerImageUrl}
      alt=""
      loading={preview ? "eager" : "lazy"}
      decoding="async"
      className={cn("w-full object-cover", full ? "max-h-[42vh]" : compact ? "h-20 w-24 shrink-0 rounded-xl sm:h-16 sm:w-28" : greeting ? "h-44" : "max-h-64")}
    />
  ) : null;

  const closeBtn = (p.showCloseButton || preview) ? (
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Close promotion"
      className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm transition hover:bg-black/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  ) : null;

  const body = (
    <div className={cn("relative", compact ? "min-w-0 flex-1" : "")}>
      <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest" style={{ background: `${p.accentColor}26`, color: p.accentColor }}>
        {p.category}
      </span>
      <h2 className={cn("mt-2 font-black leading-tight", full ? "text-3xl sm:text-5xl" : greeting ? "text-2xl sm:text-3xl" : compact ? "text-base sm:text-lg" : "text-2xl", p.template === "black_friday" && "uppercase tracking-tight")} style={greeting ? { fontFamily: p.fontFamily || "Georgia, serif" } : undefined}>
        {p.title}
      </h2>
      {p.subtitle ? <p className={cn("mt-1 font-semibold", compact ? "text-xs sm:text-sm" : "text-sm sm:text-base")} style={{ color: p.accentColor }}>{p.subtitle}</p> : null}
      {p.description ? <p className={cn("mt-2 leading-relaxed opacity-90", full ? "text-base sm:text-lg" : compact ? "line-clamp-2 text-xs sm:line-clamp-2 sm:text-sm" : "text-sm")}>{p.description}</p> : null}
      {p.countdownEnabled ? <Countdown target={p.countdownTarget || p.endsAt} accent={p.accentColor} /> : null}
    </div>
  );

  const actions = (
    <div className={cn("flex flex-wrap items-center gap-2", compact ? "mt-2 sm:mt-0 sm:shrink-0" : "mt-5")}>
      {p.ctaText && p.ctaUrl ? (
        <a
          {...ctaLinkProps(p.ctaUrl)}
          onClick={() => onCtaClick?.("primary", p.ctaUrl)}
          className={cn("inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-black shadow-sm transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2", compact && "px-3 py-2 text-xs")}
          style={{ background: p.accentColor }}
        >
          {p.ctaText}
          {/^https?:\/\//i.test(p.ctaUrl) ? <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
        </a>
      ) : null}
      {p.secondaryText && p.secondaryUrl ? (
        <a
          {...ctaLinkProps(p.secondaryUrl)}
          onClick={() => onCtaClick?.("secondary", p.secondaryUrl)}
          className={cn("inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10", compact && "px-3 py-2 text-xs")}
          style={{ borderColor: `${p.accentColor}99`, color: p.textColor }}
        >
          {p.secondaryText}
        </a>
      ) : null}
    </div>
  );

  const surfaceStyle = {
    background: p.backgroundImageUrl ? `linear-gradient(180deg, rgba(0,0,0,.28), rgba(0,0,0,.55)), url("${p.backgroundImageUrl}") center/cover no-repeat` : p.backgroundColor,
    color: p.textColor,
    fontFamily: p.fontFamily ? `${p.fontFamily}, Inter, sans-serif` : "Inter, sans-serif",
  } as React.CSSProperties;

  if (p.displayStyle === "top_bar") {
    return (
      <div className="relative overflow-hidden border-b shadow-lg" style={surfaceStyle}>
        <TemplateFlair template={p.template} accent={p.accentColor} />
        <div className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-2.5 sm:flex-nowrap sm:py-3">
          {banner}
          {body}
          {actions}
          <button type="button" onClick={onDismiss} aria-label="Close promotion" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/25 text-white hover:bg-black/45">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  if (p.displayStyle === "side_banner") {
    return (
      <div className="relative w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-3xl shadow-2xl ring-1 ring-white/15" style={surfaceStyle}>
        <TemplateFlair template={p.template} accent={p.accentColor} />
        {closeBtn}
        {banner}
        <div className="relative p-5">{body}{actions}</div>
      </div>
    );
  }

  if (p.displayStyle === "bottom_notification") {
    return (
      <div className="relative w-[min(44rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/15" style={surfaceStyle}>
        <TemplateFlair template={p.template} accent={p.accentColor} />
        {closeBtn}
        <div className="relative flex flex-col gap-3 p-4 pr-12 sm:flex-row sm:items-center">
          {banner}
          {body}
          {actions}
        </div>
      </div>
    );
  }

  if (p.displayStyle === "fullscreen") {
    return (
      <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-5 py-12 text-center" style={surfaceStyle}>
        <TemplateFlair template={p.template} accent={p.accentColor} />
        {closeBtn}
        <div className="relative w-full max-w-2xl">
          {banner ? <div className="mb-5 overflow-hidden rounded-3xl shadow-2xl">{banner}</div> : null}
          {body}
          <div className="flex justify-center">{actions}</div>
        </div>
      </div>
    );
  }

  // Center modal and large seasonal greeting card
  return (
    <div
      className={cn(
        "relative w-[min(34rem,calc(100vw-1.5rem))] max-h-[90dvh] overflow-y-auto shadow-2xl",
        greeting ? "rounded-[2rem] border-4" : "rounded-3xl",
      )}
      style={{ ...surfaceStyle, borderColor: greeting ? p.accentColor : undefined }}
    >
      <TemplateFlair template={p.template} accent={p.accentColor} />
      {closeBtn}
      {banner}
      <div className={cn("relative text-center", greeting ? "px-6 py-7 sm:px-8" : "p-6 sm:p-7")}>
        {body}
        <div className="flex justify-center">{actions}</div>
      </div>
    </div>
  );
}

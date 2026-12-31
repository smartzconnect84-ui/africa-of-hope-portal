import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Layers,
  ListChecks,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { academicApi, type InteractiveAttemptRow } from "@/aoh/lib/academics";
import {
  INTERACTIVE_TYPE_META,
  normalizeText,
  scoreInteractive,
  seededShuffle,
  type InteractiveActivity,
  type InteractiveAnswers,
  type InteractiveItem,
  type InteractiveResult,
} from "@/aoh/lib/interactive";
import { cn } from "@/aoh/lib/utils";

interface InteractivePlayerProps {
  activity: InteractiveActivity;
  materialId: string;
  title: string;
  /** True for students: attempts are saved to interactive_attempts and lesson completion can fire. */
  studentMode: boolean;
  onComplete?: () => void;
  className?: string;
}

const RATING_LABELS = ["Not yet", "A little", "Somewhat", "Mostly", "Confident"];

/** Native interactive activity player: knowledge checks, matching, ordering, flashcards, slides and self-assessment. */
export default function InteractivePlayer({ activity, materialId, title, studentMode, onComplete, className }: InteractivePlayerProps) {
  const meta = INTERACTIVE_TYPE_META[activity.activity_type];
  const [answers, setAnswers] = useState<InteractiveAnswers>({});
  const [result, setResult] = useState<InteractiveResult | null>(null);
  const [attempts, setAttempts] = useState<InteractiveAttemptRow[]>([]);
  const [loadingAttempts, setLoadingAttempts] = useState(studentMode);
  const [submitting, setSubmitting] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [attemptKey, setAttemptKey] = useState(0);

  const items = activity.items ?? [];

  const loadAttempts = useCallback(async () => {
    if (!studentMode) return;
    setLoadingAttempts(true);
    try {
      const rows = await academicApi.interactiveAttempts(materialId);
      setAttempts(rows);
    } catch {
      /* Keep the last loaded attempts when a refresh fails. */
    } finally {
      setLoadingAttempts(false);
    }
  }, [materialId, studentMode]);

  useEffect(() => {
    setAnswers({});
    setResult(null);
    setCardIndex(0);
    setFlipped(false);
    setSlideIndex(0);
    setAttemptKey((k) => k + 1);
    setLoadingAttempts(studentMode);
    void loadAttempts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materialId, activity.activity_type]);

  // Mark flashcards / slides as viewed as the learner reaches them.
  useEffect(() => {
    if (activity.activity_type === "flashcards") {
      const item = items[cardIndex];
      if (!item) return;
      setAnswers((prev) => {
        const existing = prev[item.id] as { viewed?: boolean } | undefined;
        if (existing?.viewed) return prev;
        return { ...prev, [item.id]: { ...(existing ?? {}), viewed: true } };
      });
    } else if (activity.activity_type === "presentation") {
      const item = items[slideIndex];
      if (!item) return;
      setAnswers((prev) => {
        const existing = prev[item.id] as { viewed?: boolean } | undefined;
        if (existing?.viewed) return prev;
        return { ...prev, [item.id]: { ...(existing ?? {}), viewed: true } };
      });
    }
  }, [activity.activity_type, cardIndex, slideIndex, items]);

  const shuffledOptions = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const item of items) {
      if (activity.activity_type === "matching") {
        map[item.id] = seededShuffle((item.pairs ?? []).map((p) => p.right), `${attemptKey}-${item.id}`);
      } else if (activity.activity_type === "drag_order") {
        map[item.id] = seededShuffle(item.steps ?? [], `${attemptKey}-${item.id}`);
      }
    }
    return map;
  }, [items, activity.activity_type, attemptKey]);

  const setAnswer = (itemId: string, value: unknown) => {
    if (result) return;
    setAnswers((prev) => ({ ...prev, [itemId]: value }));
  };

  const toggleOption = (item: InteractiveItem, optionId: string) => {
    if (result) return;
    const current = Array.isArray(answers[item.id]) ? (answers[item.id] as string[]) : [];
    if (item.multiple) {
      setAnswer(item.id, current.includes(optionId) ? current.filter((c) => c !== optionId) : [...current, optionId]);
    } else {
      setAnswer(item.id, [optionId]);
    }
  };

  const setMatch = (item: InteractiveItem, pairId: string, right: string) => {
    const current = (answers[item.id] && typeof answers[item.id] === "object" ? answers[item.id] : {}) as Record<string, string>;
    setAnswer(item.id, { ...current, [pairId]: right });
  };

  const moveStep = (item: InteractiveItem, index: number, delta: number) => {
    const current = Array.isArray(answers[item.id]) ? [...(answers[item.id] as string[])] : [...(shuffledOptions[item.id] ?? item.steps ?? [])];
    const target = index + delta;
    if (target < 0 || target >= current.length) return;
    [current[index], current[target]] = [current[target], current[index]];
    setAnswer(item.id, current);
  };

  const answeredCount = useMemo(() => {
    return items.filter((item) => {
      const value = answers[item.id];
      switch (activity.activity_type) {
        case "knowledge_check": return Array.isArray(value) && value.length > 0;
        case "true_false": return typeof value === "boolean";
        case "fill_blank": return typeof value === "string" && normalizeText(value).length > 0;
        case "matching": {
          const given = (value && typeof value === "object" ? value : {}) as Record<string, string>;
          return (item.pairs ?? []).every((p) => typeof given[p.id] === "string" && given[p.id].length > 0);
        }
        case "drag_order": return true;
        case "flashcards": case "presentation": return Boolean((value as { viewed?: boolean } | undefined)?.viewed);
        case "self_assessment": return typeof value === "number";
        default: return false;
      }
    }).length;
  }, [answers, items, activity.activity_type]);

  const finishActivity = async () => {
    if (submitting || result) return;
    if (answeredCount < items.length) {
      toast.error(activity.activity_type === "self_assessment" ? "Rate every statement before finishing." : "Answer every item before checking your work.");
      return;
    }
    const computed = scoreInteractive(activity, answers);
    setSubmitting(true);
    try {
      if (studentMode) {
        await academicApi.submitInteractiveAttempt(materialId, answers, computed.score, computed.maxScore, computed.completed);
        await loadAttempts();
      }
      setResult(computed);
      if (computed.completed) {
        toast.success(computed.scored ? `Passed with ${computed.percent}%` : "Activity completed!");
        onComplete?.();
      } else if (computed.scored) {
        toast.message(`Score: ${computed.percent}%. You need ${activity.passing_score ?? 60}% to pass — try again.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your attempt.");
    } finally {
      setSubmitting(false);
    }
  };

  const retry = () => {
    setAnswers({});
    setResult(null);
    setCardIndex(0);
    setFlipped(false);
    setSlideIndex(0);
    setAttemptKey((k) => k + 1);
  };

  const renderItem = (item: InteractiveItem, index: number) => {
    const ok = result?.itemCorrect[item.id];
    const showState = result !== null;
    const type = activity.activity_type;

    if (type === "knowledge_check") {
      const chosen = Array.isArray(answers[item.id]) ? (answers[item.id] as string[]) : [];
      return (
        <div key={item.id} className={cn("rounded-2xl border p-4", showState ? (ok ? "border-emerald-300 bg-emerald-50/60" : "border-rose-200 bg-rose-50/50") : "border-slate-200 bg-white")}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900"><span className="mr-1.5 text-emerald-700">{index + 1}.</span>{item.prompt}</p>
            {showState && (ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Correct" /> : <XCircle className="h-5 w-5 shrink-0 text-rose-500" aria-label="Incorrect" />)}
          </div>
          {item.multiple && <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Select all that apply</p>}
          <div className="mt-3 grid gap-2">
            {(item.options ?? []).map((option) => {
              const selected = chosen.includes(option.id);
              const isCorrectOption = (item.correct ?? []).includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={showState}
                  aria-pressed={selected}
                  onClick={() => toggleOption(item, option.id)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition",
                    showState && isCorrectOption && "border-emerald-400 bg-emerald-50 text-emerald-950",
                    showState && selected && !isCorrectOption && "border-rose-300 bg-rose-50 text-rose-900 line-through",
                    !showState && selected ? "border-emerald-500 bg-emerald-50 text-emerald-950" : !showState && "border-slate-200 bg-white text-slate-700 hover:border-emerald-300",
                  )}
                >
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center border", item.multiple ? "rounded-md" : "rounded-full", selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white")}>
                    {selected && <span className="h-2 w-2 rounded-full bg-white" />}
                  </span>
                  <span>{option.text}</span>
                </button>
              );
            })}
          </div>
          {showState && item.explanation && <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-xs leading-5 text-slate-600"><strong>Why:</strong> {item.explanation}</p>}
        </div>
      );
    }

    if (type === "true_false") {
      const value = answers[item.id];
      return (
        <div key={item.id} className={cn("rounded-2xl border p-4", showState ? (ok ? "border-emerald-300 bg-emerald-50/60" : "border-rose-200 bg-rose-50/50") : "border-slate-200 bg-white")}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900"><span className="mr-1.5 text-emerald-700">{index + 1}.</span>{item.prompt}</p>
            {showState && (ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Correct" /> : <XCircle className="h-5 w-5 shrink-0 text-rose-500" aria-label="Incorrect" />)}
          </div>
          <div className="mt-3 flex gap-2">
            {[true, false].map((v) => {
              const selected = value === v;
              const isCorrect = Boolean(item.answer) === v;
              return (
                <button
                  key={String(v)}
                  type="button"
                  disabled={showState}
                  aria-pressed={selected}
                  onClick={() => setAnswer(item.id, v)}
                  className={cn(
                    "flex-1 rounded-xl border px-4 py-2.5 text-sm font-bold transition",
                    showState && isCorrect && "border-emerald-400 bg-emerald-50 text-emerald-900",
                    showState && selected && !isCorrect && "border-rose-300 bg-rose-50 text-rose-800",
                    !showState && selected ? "border-emerald-500 bg-emerald-50 text-emerald-950" : !showState && "border-slate-200 bg-white text-slate-700 hover:border-emerald-300",
                  )}
                >
                  {v ? "True" : "False"}
                </button>
              );
            })}
          </div>
          {showState && item.explanation && <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-xs leading-5 text-slate-600"><strong>Why:</strong> {item.explanation}</p>}
        </div>
      );
    }

    if (type === "fill_blank") {
      const value = typeof answers[item.id] === "string" ? (answers[item.id] as string) : "";
      return (
        <div key={item.id} className={cn("rounded-2xl border p-4", showState ? (ok ? "border-emerald-300 bg-emerald-50/60" : "border-rose-200 bg-rose-50/50") : "border-slate-200 bg-white")}>
          <div className="flex items-start justify-between gap-2">
            <label htmlFor={`blank-${item.id}`} className="text-sm font-semibold text-slate-900"><span className="mr-1.5 text-emerald-700">{index + 1}.</span>{item.prompt}</label>
            {showState && (ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Correct" /> : <XCircle className="h-5 w-5 shrink-0 text-rose-500" aria-label="Incorrect" />)}
          </div>
          <Input
            id={`blank-${item.id}`}
            className="mt-3 bg-white"
            disabled={showState}
            value={value}
            placeholder="Type your answer…"
            onChange={(e) => setAnswer(item.id, e.target.value)}
          />
          {showState && !ok && <p className="mt-2 text-xs text-slate-600"><strong>Accepted answer:</strong> {(item.answers ?? [])[0]}</p>}
          {showState && item.explanation && <p className="mt-1.5 rounded-lg bg-white/70 px-3 py-2 text-xs leading-5 text-slate-600"><strong>Why:</strong> {item.explanation}</p>}
        </div>
      );
    }

    if (type === "matching") {
      const pairs = item.pairs ?? [];
      const given = (answers[item.id] && typeof answers[item.id] === "object" ? answers[item.id] : {}) as Record<string, string>;
      const choices = shuffledOptions[item.id] ?? pairs.map((p) => p.right);
      return (
        <div key={item.id} className={cn("rounded-2xl border p-4", showState ? (ok ? "border-emerald-300 bg-emerald-50/60" : "border-rose-200 bg-rose-50/50") : "border-slate-200 bg-white")}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{item.prompt || `Matching set ${index + 1}`}</p>
            {showState && (ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Correct" /> : <XCircle className="h-5 w-5 shrink-0 text-rose-500" aria-label="Incorrect" />)}
          </div>
          <div className="mt-3 space-y-2">
            {pairs.map((pair) => {
              const selected = given[pair.id] ?? "";
              const correct = normalizeText(selected) === normalizeText(pair.right);
              return (
                <div key={pair.id} className="grid gap-2 sm:grid-cols-2 sm:items-center">
                  <span className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800">{pair.left}</span>
                  <select
                    aria-label={`Match for ${pair.left}`}
                    disabled={showState}
                    value={selected}
                    onChange={(e) => setMatch(item, pair.id, e.target.value)}
                    className={cn(
                      "h-10 w-full rounded-md border bg-white px-3 text-sm",
                      showState && correct && "border-emerald-400 text-emerald-900",
                      showState && !correct && "border-rose-300 text-rose-800",
                      !showState && "border-slate-200",
                    )}
                  >
                    <option value="">Choose the match…</option>
                    {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
                  </select>
                  {showState && !correct && <span className="text-[11px] text-slate-600 sm:col-span-2">Correct match: <strong>{pair.right}</strong></span>}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (type === "drag_order") {
      const initial = shuffledOptions[item.id] ?? item.steps ?? [];
      const current = Array.isArray(answers[item.id]) ? (answers[item.id] as string[]) : initial;
      return (
        <div key={item.id} className={cn("rounded-2xl border p-4", showState ? (ok ? "border-emerald-300 bg-emerald-50/60" : "border-rose-200 bg-rose-50/50") : "border-slate-200 bg-white")}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{item.prompt || `Ordering ${index + 1}`}</p>
            {showState && (ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Correct" /> : <XCircle className="h-5 w-5 shrink-0 text-rose-500" aria-label="Incorrect" />)}
          </div>
          <p className="mt-1 text-xs text-slate-500">Use the arrows to put the steps in the correct order.</p>
          <ol className="mt-3 space-y-2">
            {current.map((step, i) => {
              const positionOk = showState && (item.steps ?? [])[i] === step;
              return (
                <li key={step} className={cn("flex items-center gap-2 rounded-xl border bg-white px-2 py-1.5", showState ? (positionOk ? "border-emerald-300" : "border-rose-200") : "border-slate-200")}>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">{i + 1}</span>
                  <span className="min-w-0 flex-1 text-sm text-slate-800">{step}</span>
                  {!showState && (
                    <>
                      <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => moveStep(item, i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                      <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={`Move step ${i + 1} down`} disabled={i === current.length - 1} onClick={() => moveStep(item, i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
          {showState && !ok && (
            <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-xs leading-5 text-slate-600"><strong>Correct order:</strong> {(item.steps ?? []).join(" → ")}</p>
          )}
        </div>
      );
    }

    return null;
  };

  const renderReviewActivity = () => {
    const type = activity.activity_type;
    if (type === "flashcards") {
      const item = items[cardIndex];
      if (!item) return null;
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-gradient-to-br from-emerald-50/70 to-white p-5 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Card {cardIndex + 1} of {items.length}</p>
          <button
            type="button"
            onClick={() => setFlipped((v) => !v)}
            className="mx-auto mt-4 flex min-h-[180px] w-full max-w-xl flex-col items-center justify-center gap-3 rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm transition hover:border-emerald-400"
            aria-label={flipped ? "Show front of card" : "Show back of card"}
          >
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{flipped ? "Back" : "Front"} — click to flip</span>
            <span className={cn("text-lg font-bold", flipped ? "text-emerald-950" : "text-slate-900")}>{flipped ? item.back : item.front}</span>
          </button>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="outline" disabled={cardIndex === 0} onClick={() => { setCardIndex((i) => Math.max(0, i - 1)); setFlipped(false); }}><ChevronLeft className="mr-1 h-4 w-4" /> Previous</Button>
            <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={cardIndex >= items.length - 1} onClick={() => { setCardIndex((i) => Math.min(items.length - 1, i + 1)); setFlipped(false); }}>Next card <ChevronRight className="ml-1 h-4 w-4" /></Button>
          </div>
        </div>
      );
    }
    if (type === "presentation") {
      const slide = items[slideIndex];
      if (!slide) return null;
      return (
        <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm">
          {slide.image_url && <img src={slide.image_url} alt={slide.title ?? `Slide ${slideIndex + 1}`} className="max-h-72 w-full object-cover" loading="lazy" />}
          <div className="p-5 sm:p-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Slide {slideIndex + 1} of {items.length}</p>
            {slide.title && <h3 className="mt-1 text-xl font-bold text-emerald-950">{slide.title}</h3>}
            {slide.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-700">{slide.body}</p>}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
            <Button type="button" variant="outline" disabled={slideIndex === 0} onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}><ChevronLeft className="mr-1 h-4 w-4" /> Previous</Button>
            <div className="flex gap-1" aria-hidden="true">
              {items.map((it, i) => <span key={it.id} className={cn("h-1.5 w-4 rounded-full", i === slideIndex ? "bg-emerald-600" : i < slideIndex ? "bg-emerald-200" : "bg-slate-200")} />)}
            </div>
            <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={slideIndex >= items.length - 1} onClick={() => setSlideIndex((i) => Math.min(items.length - 1, i + 1))}>Next slide <ChevronRight className="ml-1 h-4 w-4" /></Button>
          </div>
        </div>
      );
    }
    if (type === "self_assessment") {
      return (
        <div className="space-y-3">
          {items.map((item, index) => {
            const value = answers[item.id];
            return (
              <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-sm font-semibold text-slate-900"><span className="mr-1.5 text-emerald-700">{index + 1}.</span>{item.prompt}</p>
                <div className="mt-3 grid grid-cols-5 gap-1.5" role="group" aria-label={`Confidence for statement ${index + 1}`}>
                  {RATING_LABELS.map((label, i) => {
                    const rating = i + 1;
                    const selected = value === rating;
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={Boolean(result)}
                        aria-pressed={selected}
                        onClick={() => setAnswer(item.id, rating)}
                        className={cn("rounded-xl border px-1.5 py-2 text-[11px] font-semibold transition", selected ? "border-emerald-500 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300")}
                      >
                        <span className="block text-sm font-bold">{rating}</span>
                        <span className="block leading-tight">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {items.map((item, index) => renderItem(item, index))}
      </div>
    );
  };

  const isReviewType = !meta.scored;
  const bestAttempt = attempts.reduce<number | null>((best, a) => {
    if (a.max_score && a.score !== null && a.score !== undefined) {
      const pct = Math.round((Number(a.score) / Number(a.max_score)) * 100);
      return best === null || pct > best ? pct : best;
    }
    return a.completed ? (best ?? 100) : best;
  }, null);

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-emerald-50/50 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white"><Sparkles className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">{meta.label} · Interactive activity</p>
            <p className="truncate text-sm font-bold text-emerald-950">{title}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {bestAttempt !== null && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">Best: {bestAttempt}%</span>}
          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">{answeredCount}/{items.length} done</span>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {activity.instructions && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-600">{activity.instructions}</p>}
        {meta.scored && <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pass mark: {activity.passing_score ?? 60}% · {items.length} question{items.length === 1 ? "" : "s"}</p>}

        {result ? (
          <div className={cn("rounded-2xl border p-4 text-center", result.passed ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50")}>
            {result.passed ? <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" /> : <CircleHelp className="mx-auto h-9 w-9 text-amber-600" />}
            <p className="mt-2 text-lg font-bold text-slate-900">{result.scored ? (result.passed ? "Well done — you passed!" : "Not quite yet") : "Activity complete!"}</p>
            {result.scored && <p className="mt-1 text-sm font-semibold text-slate-700">Score: {result.score}/{result.maxScore} ({result.percent}%) · Pass mark {activity.passing_score ?? 60}%</p>}
            {!studentMode && <p className="mt-1 text-xs text-slate-500">Staff preview — attempts are not saved.</p>}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" onClick={retry}><RotateCcw className="mr-1.5 h-4 w-4" /> Try again</Button>
            </div>
          </div>
        ) : null}

        {isReviewType ? renderReviewActivity() : <div className="space-y-3">{items.map((item, index) => renderItem(item, index))}</div>}

        {!result && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-500">
              {isReviewType ? "Review every item, then finish the activity." : `Answer all ${items.length} question${items.length === 1 ? "" : "s"}, then check your answers.`}
            </p>
            <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={submitting || (isReviewType && activity.activity_type !== "flashcards" && activity.activity_type !== "presentation" && answeredCount < items.length)} onClick={() => void finishActivity()}>
              {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ListChecks className="mr-1.5 h-4 w-4" />}
              {isReviewType ? "Finish activity" : "Check answers"}
            </Button>
          </div>
        )}

        {studentMode && !result && (
          <p className="text-[11px] text-slate-400">{answeredCount < items.length && !isReviewType ? "Tip: answer each question before checking. You can retry as many times as you need." : "Your attempt is saved to your learning record."}</p>
        )}
      </div>

      {studentMode && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"><Layers className="h-3.5 w-3.5" /> My attempts</p>
          {loadingAttempts ? (
            <Loader2 className="mt-2 h-4 w-4 animate-spin text-emerald-700" />
          ) : attempts.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No attempts yet. Finish the activity to record your first attempt.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {attempts.slice(0, 5).map((attempt) => (
                <li key={attempt.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-600 ring-1 ring-slate-100">
                  <span className="font-semibold">Attempt {attempt.attempt_no}</span>
                  <span>{attempt.max_score && attempt.score !== null ? `${attempt.score}/${attempt.max_score} (${Math.round((Number(attempt.score) / Number(attempt.max_score)) * 100)}%)` : attempt.completed ? "Completed" : "Started"}</span>
                  <span className="text-slate-400">{attempt.completed_at ? new Date(attempt.completed_at).toLocaleDateString() : "—"}</span>
                </li>
              ))}
            </ul>
          )}
          {attempts.length > 0 && !result && (
            <Button type="button" variant="ghost" size="sm" className="mt-2 h-7 text-xs" onClick={() => void loadAttempts()} disabled={loadingAttempts}><RefreshCw className={cn("mr-1 h-3 w-3", loadingAttempts && "animate-spin")} /> Refresh</Button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Interactive learning activities (the portal's native alternative to H5P for
 * a static SPA). Stored in training_materials.metadata.activity with
 * material_type = 'interactive'; attempts are kept in interactive_attempts.
 */

export type InteractiveActivityType =
  | "flashcards"
  | "knowledge_check"
  | "true_false"
  | "fill_blank"
  | "matching"
  | "drag_order"
  | "presentation"
  | "self_assessment";

export interface InteractiveOption {
  id: string;
  text: string;
}

export interface InteractivePair {
  id: string;
  left: string;
  right: string;
}

export interface InteractiveItem {
  id: string;
  prompt?: string;
  /** Flashcards */
  front?: string;
  back?: string;
  /** Knowledge check */
  options?: InteractiveOption[];
  correct?: string[];
  multiple?: boolean;
  /** True / false */
  answer?: boolean;
  /** Fill in the blank */
  answers?: string[];
  /** Matching */
  pairs?: InteractivePair[];
  /** Drag to order */
  steps?: string[];
  /** Presentation */
  title?: string;
  body?: string;
  image_url?: string;
  /** Feedback / explanation */
  explanation?: string;
}

export interface InteractiveActivity {
  activity_type: InteractiveActivityType;
  title?: string;
  instructions?: string;
  passing_score?: number;
  items: InteractiveItem[];
}

/** Answers are keyed by item id: string[], boolean, string, {pairId: right}, string[]. */
export type InteractiveAnswers = Record<string, unknown>;

export interface InteractiveResult {
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  completed: boolean;
  scored: boolean;
  itemCorrect: Record<string, boolean>;
}

export const INTERACTIVE_TYPE_META: Record<
  InteractiveActivityType,
  { label: string; description: string; scored: boolean; icon: string }
> = {
  knowledge_check: { label: "Knowledge check", description: "Multiple-choice questions with instant marking.", scored: true, icon: "check" },
  true_false: { label: "True or false", description: "Quick true/false statements.", scored: true, icon: "toggle" },
  fill_blank: { label: "Fill in the blank", description: "Type the missing word or phrase.", scored: true, icon: "pen" },
  matching: { label: "Matching pairs", description: "Match each term on the left to its pair on the right.", scored: true, icon: "link" },
  drag_order: { label: "Put in order", description: "Arrange steps into the correct sequence.", scored: true, icon: "list" },
  flashcards: { label: "Flashcards", description: "Flip cards to review key facts.", scored: false, icon: "cards" },
  presentation: { label: "Presentation", description: "Slide-by-slide interactive presentation.", scored: false, icon: "slides" },
  self_assessment: { label: "Self-assessment", description: "Rate your confidence for each statement.", scored: false, icon: "chart" },
};

export const SCORED_INTERACTIVE_TYPES: InteractiveActivityType[] = [
  "knowledge_check", "true_false", "fill_blank", "matching", "drag_order",
];

export function isScoredType(type: InteractiveActivityType): boolean {
  return SCORED_INTERACTIVE_TYPES.includes(type);
}

let idCounter = 0;
export function interactiveId(prefix = "it"): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function emptyItem(type: InteractiveActivityType): InteractiveItem {
  const id = interactiveId();
  switch (type) {
    case "knowledge_check":
      return { id, prompt: "", options: [{ id: interactiveId("opt"), text: "" }, { id: interactiveId("opt"), text: "" }], correct: [], multiple: false, explanation: "" };
    case "true_false":
      return { id, prompt: "", answer: true, explanation: "" };
    case "fill_blank":
      return { id, prompt: "", answers: [""], explanation: "" };
    case "matching":
      return { id, prompt: "Match the pairs", pairs: [{ id: interactiveId("pair"), left: "", right: "" }, { id: interactiveId("pair"), left: "", right: "" }] };
    case "drag_order":
      return { id, prompt: "Put the steps in the correct order", steps: ["", ""] };
    case "flashcards":
      return { id, front: "", back: "" };
    case "presentation":
      return { id, title: "", body: "", image_url: "" };
    case "self_assessment":
      return { id, prompt: "" };
  }
}

export function defaultActivity(type: InteractiveActivityType): InteractiveActivity {
  return {
    activity_type: type,
    title: INTERACTIVE_TYPE_META[type].label,
    instructions: "",
    passing_score: isScoredType(type) ? 60 : 0,
    items: [emptyItem(type), emptyItem(type)],
  };
}

/** Reads the activity definition from a training material's metadata, or null when absent/invalid. */
export function readActivityFromMetadata(metadata: unknown): InteractiveActivity | null {
  if (!metadata || typeof metadata !== "object") return null;
  const meta = metadata as Record<string, unknown>;
  const raw = (meta.activity ?? meta) as Record<string, unknown>;
  if (!raw || typeof raw !== "object") return null;
  const type = String(raw.activity_type ?? raw.type ?? "") as InteractiveActivityType;
  if (!type || !(type in INTERACTIVE_TYPE_META)) return null;
  const items = Array.isArray(raw.items) ? (raw.items as InteractiveItem[]) : [];
  return normalizeActivity({
    activity_type: type,
    title: typeof raw.title === "string" ? raw.title : undefined,
    instructions: typeof raw.instructions === "string" ? raw.instructions : undefined,
    passing_score: typeof raw.passing_score === "number" ? raw.passing_score : undefined,
    items,
  });
}

export function normalizeActivity(activity: InteractiveActivity): InteractiveActivity {
  const type = activity.activity_type;
  const items = (activity.items ?? [])
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const next: InteractiveItem = { ...item, id: item.id || interactiveId() };
      if (type === "knowledge_check") {
        next.options = (next.options ?? []).filter((o) => o && o.id);
        next.correct = (next.correct ?? []).filter((c) => next.options?.some((o) => o.id === c));
        next.multiple = Boolean(next.multiple);
      } else if (type === "fill_blank") {
        next.answers = (next.answers ?? []).map((a) => String(a ?? "")).filter((a) => a.trim().length > 0);
      } else if (type === "matching") {
        next.pairs = (next.pairs ?? []).filter((p) => p && p.id && (p.left?.trim() || p.right?.trim()));
      } else if (type === "drag_order") {
        next.steps = (next.steps ?? []).map((s) => String(s ?? "")).filter((s) => s.trim().length > 0);
      }
      return next;
    });
  return {
    activity_type: type,
    title: activity.title ?? "",
    instructions: activity.instructions ?? "",
    passing_score: typeof activity.passing_score === "number" ? Math.max(0, Math.min(100, activity.passing_score)) : (isScoredType(type) ? 60 : 0),
    items,
  };
}

/** Problems that would stop a student completing the activity; empty array = ready to publish. */
export function validateActivity(activity: InteractiveActivity): string[] {
  const problems: string[] = [];
  const type = activity.activity_type;
  const items = activity.items ?? [];
  if (!items.length) problems.push("Add at least one item.");
  items.forEach((item, index) => {
    const n = index + 1;
    if (type === "knowledge_check") {
      const options = (item.options ?? []).filter((o) => o.text.trim());
      if (!item.prompt?.trim()) problems.push(`Question ${n}: add the question text.`);
      if (options.length < 2) problems.push(`Question ${n}: add at least two answer options.`);
      const correct = (item.correct ?? []).filter((c) => options.some((o) => o.id === c));
      if (!correct.length) problems.push(`Question ${n}: mark at least one correct option.`);
      if (!item.multiple && correct.length > 1) problems.push(`Question ${n}: single-answer questions can have only one correct option.`);
    } else if (type === "true_false") {
      if (!item.prompt?.trim()) problems.push(`Statement ${n}: add the statement text.`);
    } else if (type === "fill_blank") {
      if (!item.prompt?.trim()) problems.push(`Blank ${n}: add the sentence with ___ for the blank.`);
      if (!(item.answers ?? []).some((a) => a.trim())) problems.push(`Blank ${n}: add at least one accepted answer.`);
    } else if (type === "matching") {
      const pairs = (item.pairs ?? []).filter((p) => p.left.trim() && p.right.trim());
      if (pairs.length < 2) problems.push(`Matching set ${n}: add at least two complete pairs.`);
    } else if (type === "drag_order") {
      const steps = (item.steps ?? []).filter((s) => s.trim());
      if (steps.length < 2) problems.push(`Ordering ${n}: add at least two steps.`);
      if (new Set(steps).size !== steps.length) problems.push(`Ordering ${n}: steps must be unique.`);
    } else if (type === "flashcards") {
      if (!item.front?.trim() || !item.back?.trim()) problems.push(`Card ${n}: add both the front and back text.`);
    } else if (type === "presentation") {
      if (!item.title?.trim() && !item.body?.trim() && !item.image_url?.trim()) problems.push(`Slide ${n}: add a title, body or image.`);
    } else if (type === "self_assessment") {
      if (!item.prompt?.trim()) problems.push(`Statement ${n}: add the statement text.`);
    }
  });
  return problems;
}

export function cleanActivity(activity: InteractiveActivity): InteractiveActivity {
  const type = activity.activity_type;
  return normalizeActivity({
    ...activity,
    items: (activity.items ?? []).map((item) => {
      const copy: InteractiveItem = { ...item };
      if (type === "knowledge_check") {
        copy.prompt = item.prompt?.trim() ?? "";
        copy.options = (item.options ?? []).map((o) => ({ ...o, text: o.text.trim() })).filter((o) => o.text);
      } else if (type === "fill_blank") {
        copy.prompt = item.prompt?.trim() ?? "";
        copy.answers = (item.answers ?? []).map((a) => a.trim()).filter(Boolean);
      } else if (type === "matching") {
        copy.pairs = (item.pairs ?? []).map((p) => ({ ...p, left: p.left.trim(), right: p.right.trim() })).filter((p) => p.left && p.right);
      } else if (type === "drag_order") {
        copy.steps = (item.steps ?? []).map((s) => s.trim()).filter(Boolean);
      } else if (type === "flashcards") {
        copy.front = item.front?.trim() ?? "";
        copy.back = item.back?.trim() ?? "";
      } else if (type === "presentation") {
        copy.title = item.title?.trim() ?? "";
        copy.body = item.body?.trim() ?? "";
        copy.image_url = item.image_url?.trim() ?? "";
      } else if (type === "self_assessment" || type === "true_false") {
        copy.prompt = item.prompt?.trim() ?? "";
      }
      return copy;
    }),
  });
}

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\u00a0/g, " ")
    .replace(/[.,;:!?'"`()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Deterministic shuffle so one attempt's option order stays stable while answering. */
export function seededShuffle<T>(input: T[], seed: string): T[] {
  const arr = [...input];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function scoreInteractive(activity: InteractiveActivity, answers: InteractiveAnswers): InteractiveResult {
  const type = activity.activity_type;
  const items = activity.items ?? [];
  const itemCorrect: Record<string, boolean> = {};
  let score = 0;
  let maxScore = 0;

  if (type === "knowledge_check") {
    for (const item of items) {
      maxScore += 1;
      const chosen = Array.isArray(answers[item.id]) ? (answers[item.id] as string[]) : [];
      const correct = item.correct ?? [];
      const ok = chosen.length === correct.length && correct.every((c) => chosen.includes(c));
      itemCorrect[item.id] = ok;
      if (ok) score += 1;
    }
  } else if (type === "true_false") {
    for (const item of items) {
      maxScore += 1;
      const ok = typeof answers[item.id] === "boolean" && answers[item.id] === Boolean(item.answer);
      itemCorrect[item.id] = ok;
      if (ok) score += 1;
    }
  } else if (type === "fill_blank") {
    for (const item of items) {
      maxScore += 1;
      const given = normalizeText(String(answers[item.id] ?? ""));
      const ok = given.length > 0 && (item.answers ?? []).some((a) => normalizeText(a) === given);
      itemCorrect[item.id] = ok;
      if (ok) score += 1;
    }
  } else if (type === "matching") {
    for (const item of items) {
      const pairs = item.pairs ?? [];
      const given = (answers[item.id] && typeof answers[item.id] === "object" ? answers[item.id] : {}) as Record<string, string>;
      let allOk = pairs.length > 0;
      for (const pair of pairs) {
        maxScore += 1;
        const chosenRight = given[pair.id];
        const ok = typeof chosenRight === "string" && normalizeText(chosenRight) === normalizeText(pair.right);
        if (ok) score += 1;
        else allOk = false;
      }
      itemCorrect[item.id] = allOk;
    }
  } else if (type === "drag_order") {
    for (const item of items) {
      const steps = item.steps ?? [];
      const given = Array.isArray(answers[item.id]) ? (answers[item.id] as string[]) : [];
      let allOk = steps.length > 0 && given.length === steps.length;
      steps.forEach((step, idx) => {
        maxScore += 1;
        if (given[idx] === step) score += 1;
        else allOk = false;
      });
      itemCorrect[item.id] = allOk;
    }
  } else if (type === "flashcards") {
    for (const item of items) itemCorrect[item.id] = Boolean((answers[item.id] as { viewed?: boolean } | undefined)?.viewed);
  } else if (type === "presentation") {
    for (const item of items) itemCorrect[item.id] = Boolean((answers[item.id] as { viewed?: boolean } | undefined)?.viewed);
  } else if (type === "self_assessment") {
    for (const item of items) itemCorrect[item.id] = typeof answers[item.id] === "number";
  }

  const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 100;
  const scored = isScoredType(type);
  const allDone = items.length > 0 && items.every((item) => itemCorrect[item.id]);
  const passing = scored ? Math.max(0, Math.min(100, activity.passing_score ?? 60)) : 0;
  // A scored activity is completed once the learner reaches the passing score;
  // review activities (cards, slides, self-assessment) complete when all items are seen.
  const passed = scored ? percent >= passing : allDone;
  return {
    score,
    maxScore,
    percent,
    passed,
    completed: passed,
    scored,
    itemCorrect,
  };
}

export function activityAnswerCount(activity: InteractiveActivity): number {
  return activity.items?.length ?? 0;
}

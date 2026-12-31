import {
  academicApi,
  type CohortCategory,
  type CohortConfigStatus,
  type CohortFacilitator,
  type CohortProgressionMode,
  type CohortReleaseMode,
  type CohortSettings,
  type LearningUnit,
} from "./academics";

export const DEFAULT_COHORT_SETTINGS: Omit<CohortSettings, "cohort_id"> = {
  category: "online",
  status: "active",
  capacity: null,
  registration_deadline: null,
  weekly_requirement: "",
  assessment_requirements: "",
  completion_criteria: "",
  plans: [],
  progression_mode: "sequential_unit",
  required_completion_percent: 100,
  release_mode: "manual",
  release_interval_days: 7,
  cloned_from: null,
};

export const COHORT_CATEGORY_LABEL: Record<CohortCategory, string> = {
  online: "Strictly Online Cohort-Based",
  partial: "Blended Online/On-Site Cohort-Based",
};

export type CohortArrangementMode = "online" | "blended" | "onsite" | "self_paced";

export const COHORT_ARRANGEMENT_LABEL: Record<CohortArrangementMode, string> = {
  online: "Strictly Online Cohort-Based",
  blended: "Blended Online/On-Site Cohort-Based",
  onsite: "Strictly On-Site Cohort-Based",
  self_paced: "Self-Paced Learning",
};

/** Resolves the learning arrangement shown in selectors: learning_mode first, legacy category as fallback. */
export function cohortArrangementMode(
  learningMode: string | null | undefined,
  category?: CohortCategory | null,
): CohortArrangementMode {
  const mode = (learningMode ?? "").trim().toLowerCase();
  if (mode in COHORT_ARRANGEMENT_LABEL) return mode as CohortArrangementMode;
  return category === "partial" ? "blended" : "online";
}

/** Legacy cohort_settings.category value saved for a selected learning arrangement. */
export function cohortLegacyCategory(mode: CohortArrangementMode): CohortCategory {
  return mode === "online" ? "online" : "partial";
}

/** Badge label from the cohort's learning_mode; falls back to legacy category when no mode is set. */
export function cohortArrangementLabel(
  learningMode: string | null | undefined,
  category?: CohortCategory | null,
): string {
  return COHORT_ARRANGEMENT_LABEL[cohortArrangementMode(learningMode, category)];
}

export const COHORT_STATUS_LABEL: Record<CohortConfigStatus, string> = {
  draft: "Draft",
  active: "Active",
  suspended: "Suspended",
  closed: "Closed",
  archived: "Archived",
};

export const COHORT_STATUS_STYLE: Record<CohortConfigStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  active: "bg-emerald-100 text-emerald-800",
  suspended: "bg-amber-100 text-amber-800",
  closed: "bg-rose-100 text-rose-700",
  archived: "bg-slate-200 text-slate-600",
};

export const PROGRESSION_MODE_META: Record<CohortProgressionMode, { label: string; description: string }> = {
  open: { label: "Open access", description: "Students can open any released lesson in any order." },
  sequential_unit: { label: "Lesson by lesson", description: "A lesson unlocks when earlier lessons meet the required completion." },
  sequential_week: { label: "Week by week", description: "A week unlocks when earlier weeks meet the required completion." },
};

export const RELEASE_MODE_META: Record<CohortReleaseMode, { label: string; description: string }> = {
  manual: { label: "Manual release", description: "Teachers open each lesson by setting its available-from date." },
  scheduled: { label: "Weekly schedule", description: "Each top-level week opens on its scheduled date." },
};

export function toCohortSettings(cohortId: string, raw?: Partial<CohortSettings> | null): CohortSettings {
  return {
    cohort_id: cohortId,
    ...DEFAULT_COHORT_SETTINGS,
    ...(raw ?? {}),
    plans: Array.isArray(raw?.plans) ? raw!.plans : [],
  };
}

export function settingsMap(rows: CohortSettings[]): Record<string, CohortSettings> {
  const map: Record<string, CohortSettings> = {};
  for (const row of rows) map[row.cohort_id] = toCohortSettings(row.cohort_id, row);
  return map;
}

export interface LeafLockInfo {
  locked: boolean;
  lockReason: string;
  index: number;
  releaseAt: number | null;
  progressionAllowed: boolean;
}

/**
 * Mirrors the server rule in cohort_progression_allows + cohort_unit_release_at
 * so students see the same locks the database enforces when recording progress.
 *
 * @param units all units of the cohort (used to resolve parent release dates)
 * @param leaves leaf lessons in reading order (flattenLeaves output)
 * @param completedIds completed unit ids for this student
 */
export function computeLeafLocks(
  units: LearningUnit[],
  leaves: { unit: LearningUnit; rootId: string; depth: number }[],
  completedIds: Set<string>,
  settings: CohortSettings | null | undefined,
  now: number = Date.now(),
): Map<string, LeafLockInfo> {
  const mode = settings?.progression_mode ?? "sequential_unit";
  const required = Math.max(0, Math.min(100, settings?.required_completion_percent ?? 100));
  const byId = new Map(units.map((u) => [u.id, u]));
  const rootOrder = new Map<string, number>();
  for (let i = 0; i < leaves.length; i += 1) {
    if (!rootOrder.has(leaves[i].rootId)) rootOrder.set(leaves[i].rootId, rootOrder.size);
  }

  const releaseAtOf = (unit: LearningUnit): number | null => {
    let latest: number | null = null;
    let cursor: LearningUnit | undefined = unit;
    let guard = 0;
    while (cursor && guard < 20) {
      if (cursor.available_from) {
        const time = new Date(cursor.available_from).getTime();
        if (Number.isFinite(time) && (latest === null || time > latest)) latest = time;
      }
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
      guard += 1;
    }
    return latest;
  };

  const result = new Map<string, LeafLockInfo>();
  leaves.forEach((leaf, index) => {
    const unit = leaf.unit;
    const done = completedIds.has(unit.id);
    const releaseAt = releaseAtOf(unit);
    const timeLocked = releaseAt !== null && releaseAt > now;
    let precedingTotal = 0;
    let precedingDone = 0;
    if (mode === "sequential_unit") {
      for (let i = 0; i < index; i += 1) {
        precedingTotal += 1;
        if (completedIds.has(leaves[i].unit.id)) precedingDone += 1;
      }
    } else if (mode === "sequential_week") {
      const myRoot = rootOrder.get(leaf.rootId) ?? 0;
      for (const other of leaves) {
        if ((rootOrder.get(other.rootId) ?? 0) < myRoot) {
          precedingTotal += 1;
          if (completedIds.has(other.unit.id)) precedingDone += 1;
        }
      }
    }
    const allowedByProgression =
      done || precedingTotal === 0 || precedingDone * 100 >= required * precedingTotal;
    const locked = !done && (timeLocked || !allowedByProgression);
    let lockReason = "";
    if (timeLocked) {
      lockReason = `Opens ${new Date(releaseAt as number).toLocaleDateString()}`;
    } else if (!allowedByProgression) {
      lockReason = mode === "sequential_week"
        ? `Finish ${required}% of the earlier weeks to unlock`
        : required >= 100
          ? "Complete the previous lesson first"
          : `Finish ${required}% of the earlier lessons to unlock`;
    }
    result.set(unit.id, { locked, lockReason, index, releaseAt, progressionAllowed: allowedByProgression });
  });
  return result;
}

/** Loads settings, facilitators, enrollments and units for the management centre. */
export async function loadCohortAdminData() {
  const [settings, facilitators] = await Promise.all([
    academicApi.cohortSettings(),
    academicApi.cohortFacilitators().catch(() => [] as CohortFacilitator[]),
  ]);
  return { settings, facilitators };
}

export type { CohortSettings, CohortFacilitator };

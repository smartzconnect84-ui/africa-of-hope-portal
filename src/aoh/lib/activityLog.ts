import { supabase } from "@/aoh/integrations/supabase/client";

export type ActivityEntry = {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata: Record<string, unknown>;
};

const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" && value.trim() ? value : fallback;

function mapEntry(raw: unknown): ActivityEntry {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    id: text(row.id),
    createdAt: text(row.created_at),
    actorId: typeof row.actor_id === "string" ? row.actor_id : null,
    actorName: text(row.actor_name, "System"),
    actorRole: text(row.actor_role),
    action: text(row.action),
    entityType: text(row.entity_type),
    entityId: text(row.entity_id),
    summary: text(row.summary),
    metadata:
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {},
  };
}

/** Record a portal event. Failures never block the action that triggered them. */
export async function logActivity(
  action: string,
  entityType: string,
  entityId = "",
  summary = "",
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    await supabase.rpc("record_activity", {
      p_action: action,
      p_entity_type: entityType,
      p_entity_id: entityId,
      p_summary: summary,
      p_metadata: metadata,
    });
  } catch {
    /* activity logging is optional until the migration is applied */
  }
}

export async function listActivity(limit = 300): Promise<{ entries: ActivityEntry[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("activity_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) {
      const message = /does not exist|schema cache/i.test(error.message)
        ? "The activity log is not set up yet. Ask an administrator to apply the latest database migration."
        : /permission|row-level security|42501/i.test(error.message)
          ? "Your account does not have permission to read the activity log."
          : error.message;
      return { entries: [], error: message };
    }
    return { entries: (data ?? []).map(mapEntry), error: null };
  } catch (error) {
    return { entries: [], error: error instanceof Error ? error.message : "Could not load the activity log." };
  }
}

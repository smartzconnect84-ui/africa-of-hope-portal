import { supabase } from "@/aoh/integrations/supabase/client";

/** Research answer saved from AOH AI for editing and publishing in Lesson Builder. */
export interface AssistantResearchDraft {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  sourceUrl: string | null;
  visibility: string;
  createdAt: string;
  updatedAt: string;
}

const text = (value: unknown): string => (value == null ? "" : String(value));

function mapDraft(row: Record<string, unknown>): AssistantResearchDraft {
  return {
    id: text(row.id),
    ownerId: text(row.owner_id),
    title: text(row.title),
    content: text(row.content),
    sourceUrl: row.source_url ? text(row.source_url) : null,
    visibility: text(row.visibility) || "private",
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
}

export async function listAssistantResearchDrafts(): Promise<AssistantResearchDraft[]> {
  const { data, error } = await supabase
    .from("assistant_research_resources")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((row) => mapDraft(row as Record<string, unknown>));
}

export async function saveAssistantResearchDraft(input: {
  ownerId: string;
  title: string;
  content: string;
}): Promise<AssistantResearchDraft> {
  const content = input.content.trim();
  if (!content) throw new Error("There is no research text to save.");
  const title = input.title.trim().slice(0, 200) || "AOH AI research";
  const { data, error } = await supabase
    .from("assistant_research_resources")
    .insert({ owner_id: input.ownerId, title, content, visibility: "private" })
    .select("*")
    .single();
  if (error) throw error;
  return mapDraft(data as Record<string, unknown>);
}

export async function updateAssistantResearchDraft(
  id: string,
  patch: { title?: string; content?: string },
): Promise<AssistantResearchDraft> {
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) row.title = patch.title.trim().slice(0, 200) || "AOH AI research";
  if (patch.content !== undefined) row.content = patch.content;
  const { data, error } = await supabase
    .from("assistant_research_resources")
    .update(row)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return mapDraft(data as Record<string, unknown>);
}

export async function deleteAssistantResearchDraft(id: string): Promise<void> {
  const { error } = await supabase.from("assistant_research_resources").delete().eq("id", id);
  if (error) throw error;
}

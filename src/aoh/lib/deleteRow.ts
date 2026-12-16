import { supabase } from "@/aoh/integrations/supabase/client";

/** Turns a delete error into a short message a portal user can act on. */
export function describeDeleteError(error: { message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (/permission denied/i.test(message)) {
    return "Your account does not have permission to delete this item.";
  }
  if (/row-level security|policy/i.test(message)) {
    return "Your account is not allowed to delete this item.";
  }
  if (/violates foreign key|still referenced/i.test(message)) {
    return "This item is still linked to other records. Remove those links first.";
  }
  return message || "The item could not be deleted.";
}

/**
 * Deletes one row by id and confirms that a row was removed.
 * A silent zero-row delete (for example when RLS blocks it) throws an error
 * instead of reporting success.
 */
export async function deleteRowById(table: string, id: string): Promise<void> {
  const query = supabase.from(table as never) as unknown as {
    delete: () => {
      eq: (column: string, value: string) => {
        select: (columns: string) => Promise<{ data: { id: string }[] | null; error: { message?: string } | null }>;
      };
    };
  };
  const { data, error } = await query.delete().eq("id", id).select("id");
  if (error) throw new Error(describeDeleteError(error));
  if (!data || data.length === 0) {
    throw new Error("Nothing was deleted. Your account may not have permission, or the item is already gone.");
  }
}

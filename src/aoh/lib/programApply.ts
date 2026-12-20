import type { BlogPost } from "./blogPublic";
import type { Program } from "@/aoh/types";

const PENDING_KEY = "aoh-pending-program-apply";

/** A blog post is eligible for an Apply button when its category is Programme or Blog-Program. */
export function isProgrammePost(category: string | null | undefined): boolean {
  const c = (category ?? "").trim().toLowerCase();
  return c === "programme" || c === "program" || c === "blog-program" || c === "blog program" || c === "blog_program";
}

/** Storage tag linking a blog post to a catalogue programme (kept in `blog_posts.tags`). */
export function programTag(programId: string): string {
  return `program:${programId}`;
}

type LinkedPost = Pick<BlogPost, "programId" | "programTitle" | "tags">;

/** Linked programme id from the explicit columns (post-migration) or the `program:<id>` tag. */
export function linkedProgramId(post: LinkedPost): string | null {
  if (post.programId && post.programId.trim()) return post.programId.trim();
  for (const t of post.tags ?? []) {
    const m = /^program:(.+)$/i.exec(t.trim());
    if (m && m[1].trim()) return m[1].trim();
  }
  return null;
}

/** Lowercase, turn `&` into `and` and drop punctuation so titles compare reliably. */
function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Resolve a blog post to a live catalogue programme.
 * Id first (exact), then explicit title, then a lenient title-in-post-title
 * fallback. Returns null when the category is not Programme or when nothing
 * in the live catalogue matches — callers fall back to generic registration.
 */
export function resolveBlogProgram(
  post: Pick<BlogPost, "programId" | "programTitle" | "tags" | "title" | "category">,
  programs: Program[],
): Program | null {
  if (!isProgrammePost(post.category)) return null;
  const id = linkedProgramId(post);
  if (id) {
    const byId = programs.find((p) => p.id === id);
    if (byId) return byId;
  }
  const title = normalizeTitle(post.programTitle ?? "");
  if (title) {
    const byTitle = programs.find((p) => normalizeTitle(p.title) === title);
    if (byTitle) return byTitle;
  }
  const postTitle = normalizeTitle(post.title);
  if (!postTitle) return null;
  // Match the longest programme title mentioned in the post title, so a
  // specific course wins over a shorter course with a similar name.
  return (
    programs
      .filter((p) => {
        const t = normalizeTitle(p.title);
        return t.length > 0 && postTitle.includes(t);
      })
      .sort((a, b) => normalizeTitle(b.title).length - normalizeTitle(a.title).length)[0] ?? null
  );
}

/** Remember which programme the visitor tapped Apply for (survives the public→portal switch). */
export function setPendingProgramApply(programId: string): void {
  try {
    sessionStorage.setItem(PENDING_KEY, programId);
  } catch {
    /* private mode — registration simply opens unpreselected */
  }
}

/** Read and clear the pending programme Apply selection. */
export function consumePendingProgramApply(): string | null {
  try {
    const v = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

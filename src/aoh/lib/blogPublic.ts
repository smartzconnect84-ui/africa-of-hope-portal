import { supabase } from "../integrations/supabase/client.ts";

/**
 * Shared blog contract — see /code/.plans/public-site-blog-backend-contract.md.
 * `src/lib/blog.ts` (portal admin CRUD) imports the exact same `BlogPost` /
 * `BlogStatus` shape and row mapper from this file so both streams agree.
 */
export type BlogStatus = "draft" | "scheduled" | "published" | "archived";

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverImageUrl: string | null;
  coverImagePath: string | null;
  category: string;
  tags: string[];
  /** Linked catalogue programme (nullable `program_id` column, post-migration). */
  programId: string | null;
  /** Linked programme title (nullable `program_title` column, post-migration). */
  programTitle: string | null;
  authorId: string | null;
  authorName: string;
  status: BlogStatus;
  featured: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BlogRow = Record<string, unknown>;

const txt = (v: unknown, fallback = ""): string => (v === null || v === undefined ? fallback : String(v));
const orNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const bool = (v: unknown, fallback = false): boolean => (typeof v === "boolean" ? v : fallback);
const isBlogStatus = (v: unknown): v is BlogStatus =>
  v === "draft" || v === "scheduled" || v === "published" || v === "archived";

/** Maps a `blog_posts` row (any caller — public or admin) onto the shared `BlogPost` shape. */
export function mapBlogRow(r: BlogRow): BlogPost {
  return {
    id: txt(r.id),
    slug: txt(r.slug),
    title: txt(r.title),
    excerpt: txt(r.excerpt),
    body: txt(r.body),
    coverImageUrl: orNull(r.cover_image_url),
    coverImagePath: orNull(r.cover_image_path),
    category: txt(r.category, "News"),
    tags: Array.isArray(r.tags) ? r.tags.map((t) => String(t)) : [],
    programId: orNull(r.program_id),
    programTitle: orNull(r.program_title),
    authorId: orNull(r.author_id),
    authorName: txt(r.author_name),
    status: isBlogStatus(r.status) ? r.status : "draft",
    featured: bool(r.featured, false),
    publishedAt: orNull(r.published_at),
    createdAt: txt(r.created_at),
    updatedAt: txt(r.updated_at),
  };
}

export interface ListPublishedPostsOptions {
  limit?: number;
}

/* ------------------------------------------------------- device copy (offline) */

/**
 * Published posts are cached on the device after each successful read, so the
 * public blog still shows the last live stories when the database connection
 * drops. Only posts that were already public are stored (never drafts). A full
 * list read replaces the whole cache, so unpublishing a post removes it.
 */
const CACHE_KEY = "aoh-public-blog-v2";
const LEGACY_CACHE_KEY = "aoh-public-blog-v1";
const MAX_CACHED_POSTS = 100;
const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface CachedBlogEntry {
  savedAt: string;
  post: BlogPost;
}

type BlogCache = Record<string, CachedBlogEntry>;

function postIsPublicNow(post: BlogPost): boolean {
  if (post.status === "published") return true;
  return post.status === "scheduled" && !!post.publishedAt && post.publishedAt <= new Date().toISOString();
}

function readBlogCache(): BlogPost[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "null") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const now = Date.now();
    return Object.values(raw as BlogCache)
      .filter((entry): entry is CachedBlogEntry => {
        const savedAt = entry && typeof entry.savedAt === "string" ? Date.parse(entry.savedAt) : NaN;
        return !!entry?.post && typeof entry.post.slug === "string" && Number.isFinite(savedAt) && now - savedAt <= MAX_CACHE_AGE_MS;
      })
      .map((entry) => entry.post)
      .filter(postIsPublicNow)
      .sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
  } catch {
    return [];
  }
}

function writeBlogCache(posts: BlogPost[], replaceAll: boolean): void {
  try {
    // Drop the old blog cache so devices move to the fresh database copy.
    localStorage.removeItem(LEGACY_CACHE_KEY);
    const previous = JSON.parse(localStorage.getItem(CACHE_KEY) || "null") as unknown;
    const next: BlogCache = replaceAll || !previous || typeof previous !== "object" || Array.isArray(previous)
      ? {}
      : { ...(previous as BlogCache) };
    const savedAt = new Date().toISOString();
    for (const post of posts) {
      if (!post?.slug || !postIsPublicNow(post)) continue;
      next[post.slug] = { savedAt, post };
    }
    const pruned = Object.entries(next)
      .sort(([, a], [, b]) => (b.post.publishedAt ?? b.post.createdAt).localeCompare(a.post.publishedAt ?? a.post.createdAt))
      .slice(0, MAX_CACHED_POSTS);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(pruned)));
  } catch {
    /* Storage full or blocked: live reads still work. */
  }
}

/** Last live copy of the public blog, newest first. */
export function cachedPublishedPosts(limit?: number): BlogPost[] {
  const posts = readBlogCache();
  return limit ? posts.slice(0, limit) : posts;
}

/** Last live copy of one public post, or null when it is not cached. */
export function cachedPublishedPost(slug: string): BlogPost | null {
  if (!slug) return null;
  return readBlogCache().find((post) => post.slug === slug) ?? null;
}

/**
 * Public, published-only reads. RLS already restricts visibility for
 * anonymous visitors, but we also filter explicitly here so a signed-in
 * staff member (who bypasses RLS via the `blog.manage` policy) never sees
 * drafts, archived posts, or posts scheduled for the future on the public
 * site itself.
 */
export async function listPublishedPosts(options: ListPublishedPostsOptions = {}): Promise<BlogPost[]> {
  const { limit } = options;
  try {
    const nowIso = new Date().toISOString();
    // Published posts show even when `published_at` is null (legacy rows or
    // rows saved without a timestamp); scheduled posts only once due.
    // When a limit is requested it is pushed to the database so a large
    // archive never forces the browser to download every row to show a few.
    let pubQuery = supabase
      .from("blog_posts")
      .select("*")
      .eq("status", "published")
      .order("published_at", { ascending: false });
    let schedQuery = supabase
      .from("blog_posts")
      .select("*")
      .eq("status", "scheduled")
      .lte("published_at", nowIso)
      .order("published_at", { ascending: false });
    if (limit) {
      pubQuery = pubQuery.limit(limit);
      schedQuery = schedQuery.limit(limit);
    }
    const [pubRes, schedRes] = await Promise.all([pubQuery, schedQuery]);
    if (pubRes.error) throw new Error(pubRes.error.message);
    if (schedRes.error) throw new Error(schedRes.error.message);
    const merged = [...(pubRes.data ?? []), ...(schedRes.data ?? [])].map(mapBlogRow);
    merged.sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
    // A full read replaces the device copy so deleted or unpublished posts drop out.
    writeBlogCache(merged, !limit);
    return limit ? merged.slice(0, limit) : merged;
  } catch {
    // Network errors (or the table not existing yet in an environment
    // where the migration hasn't run) should never break the public site.
    return cachedPublishedPosts(limit);
  }
}

/** Public, published-only single-post read by slug. Returns null if missing or not visible. */
export async function getPublishedPost(slug: string): Promise<BlogPost | null> {
  if (!slug) return null;
  try {
    const { data, error } = await supabase
      .from("blog_posts")
      .select("*")
      .eq("slug", slug)
      .in("status", ["published", "scheduled"])
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const post = mapBlogRow(data);
    // Null `published_at` on a published post is treated as already live
    // (legacy rows); a scheduled post only shows once its time is due.
    if (post.status === "scheduled" && post.publishedAt && post.publishedAt > new Date().toISOString()) return null;
    writeBlogCache([post], false);
    return post;
  } catch {
    // Connection lost: serve the last live copy of this post if the device has it.
    return cachedPublishedPost(slug);
  }
}

/** Rough reading-time estimate (minutes) for a post body, at ~200 words/min. */
export function readingTimeMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

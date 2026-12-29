import type { BlogPost } from "./blogPublic";

/**
 * These covers were uploaded before upload compression existed. Each has a
 * lighter WebP copy in public/media/blog; everything else uses its stored URL.
 */
const LEGACY_OPTIMIZED_COVERS = new Set([
  "a-3-day-financial-literacy-online-training",
  "africa-of-hope-presents-3-day-online-training-in-leadership-and-management",
  "social-media-branding-for-business-training",
  "mobile-graphics-and-image-editing",
]);

export type BlogCoverSources = { src: string; fallback?: string };

export function blogCoverSources(post: Pick<BlogPost, "slug" | "coverImageUrl">): BlogCoverSources | null {
  const url = post.coverImageUrl;
  if (!url) return null;
  if (LEGACY_OPTIMIZED_COVERS.has(post.slug)) {
    try {
      const path = new URL(url).pathname.toLowerCase();
      if (path.includes(`/storage/v1/object/public/blog-covers/${post.slug.toLowerCase()}/`) && path.endsWith(".png")) {
        return { src: `/media/blog/${post.slug}.webp`, fallback: url };
      }
    } catch {
      /* fall back to the stored URL */
    }
  }
  return { src: url };
}

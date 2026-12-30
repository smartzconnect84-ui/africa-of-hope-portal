import { useEffect, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ArrowLeft, ArrowRight, BadgeCheck, BookOpen, CalendarDays, Clock3, GraduationCap, Link2, Share2, User } from "lucide-react";
import { getPublishedPost, listPublishedPosts, readingTimeMinutes, type BlogPost } from "@/aoh/lib/blogPublic";
import { blogCoverSources } from "@/aoh/lib/blogCover";
import { isProgrammePost, resolveBlogProgram } from "@/aoh/lib/programApply";
import { durationLabel, isCrashedCourse, isProgramClosed } from "@/aoh/lib/programDelivery";
import { useApp } from "@/aoh/context/AppContext";
import { ScrollReveal } from "./motion";
import { motion } from "framer-motion";
import { applyBlogPostSeo } from "@/aoh/lib/publicSeo";

function formatDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return format(new Date(iso), "MMMM d, yyyy");
  } catch {
    return "";
  }
}

/** Body is plain text, paragraphs separated by blank lines — rendered as escaped text, never HTML. */
function BodyParagraphs({ body }: { body: string }) {
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) return null;
  return (
    <div className="space-y-4 text-sm leading-7 text-slate-700 sm:text-base">
      {paragraphs.map((p, i) => (
        <p key={i} className="whitespace-pre-line">{p}</p>
      ))}
    </div>
  );
}

function publicPostTags(tags: string[]): string[] {
  return tags
    .map((tag) => tag.trim().replace(/^#+/, ""))
    .filter((tag) => tag.length > 0)
    .filter((tag) => !/^program:/i.test(tag))
    .filter((tag) => tag.length <= 48 && !/[.!?]/.test(tag));
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast.success("Link copied to clipboard");
  } catch {
    toast.error("Could not copy the link");
  }
}

async function share(title: string) {
  const url = window.location.href;
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch {
      // user cancelled or share failed — fall through to copy
    }
  }
  await copyLink();
}

export default function BlogPostPage({ slug, onApply }: { slug: string; onApply?: (programId?: string) => void }) {
  const { state, reloadKey } = useApp();
  const [post, setPost] = useState<BlogPost | null | "loading">("loading");
  const [more, setMore] = useState<BlogPost[]>([]);
  const program = post && post !== "loading" ? resolveBlogProgram(post, state.programs) : null;
  const crashProgram = program && isCrashedCourse(program) ? program : null;
  const closed = isProgramClosed(program);

  useEffect(() => {
    let active = true;
    setPost("loading");
    getPublishedPost(slug).then((data) => {
      if (active) setPost(data);
    });
    return () => {
      active = false;
    };
  }, [slug, reloadKey]);

  useEffect(() => {
    if (post && post !== "loading")
      applyBlogPostSeo({ title: post.title, excerpt: post.excerpt, slug: post.slug, coverImageUrl: post.coverImageUrl, publishedAt: post.publishedAt, authorName: post.authorName });
  }, [post]);

  useEffect(() => {
    let active = true;
    listPublishedPosts({ limit: 6 }).then((data) => {
      if (active) setMore(data.filter((p) => p.slug !== slug).slice(0, 3));
    });
    return () => {
      active = false;
    };
  }, [slug, reloadKey]);

  if (post === "loading") {
    return (
      <div className="min-h-[70dvh] bg-[#f6f8f7] px-4 py-16">
        <div className="mx-auto max-w-3xl animate-pulse space-y-4">
          <div className="h-6 w-32 rounded bg-emerald-900/10" />
          <div className="h-10 w-full rounded bg-emerald-900/10" />
          <div className="h-72 w-full rounded-2xl bg-emerald-900/10" />
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="grid min-h-[70dvh] place-items-center bg-[#f6f8f7] px-4 text-center">
        <div>
          <BookOpen className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
          <p className="mt-3 text-lg font-semibold text-emerald-950">That post could not be found.</p>
          <p className="mt-1 text-sm text-slate-600">It may have been unpublished or the link is incorrect.</p>
          <a
            href="/blog"
            className="mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <ArrowLeft className="h-4 w-4" /> Back to blog
          </a>
        </div>
      </div>
    );
  }

  const tags = publicPostTags(post.tags);
  const cover = blogCoverSources(post);

  return (
    <div className="min-h-[70dvh] bg-[#f6f8f7]">
      <article className="mx-auto max-w-3xl px-4 py-5 sm:py-6">
        <a href="/blog" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-900">
          <ArrowLeft className="h-4 w-4" /> Back to blog
        </a>

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
            {post.category || "News"}
          </p>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight text-emerald-950 sm:text-4xl">
            {post.title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" /> {formatDate(post.publishedAt)}
            </span>
            {post.authorName && (
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4" /> {post.authorName}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-4 w-4" /> {readingTimeMinutes(post.body)} min read
            </span>
            <button
              type="button"
              onClick={() => share(post.title)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3.5 font-semibold text-emerald-800 ring-1 ring-emerald-900/15 transition hover:bg-emerald-50"
            >
              <Share2 className="h-3.5 w-3.5" /> Share
            </button>
            <button
              type="button"
              onClick={() => copyLink()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3.5 font-semibold text-emerald-800 ring-1 ring-emerald-900/15 transition hover:bg-emerald-50"
            >
              <Link2 className="h-3.5 w-3.5" /> Copy link
            </button>
          </div>
        </motion.div>

        {isProgrammePost(post.category) && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-800/10">
                <GraduationCap className="h-5 w-5 text-emerald-800" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700">{crashProgram ? "Crashed course announcement" : "Programme announcement"}</p>
                <p className="mt-0.5 text-sm font-semibold text-emerald-950">
                  {program
                    ? closed
                      ? `${crashProgram ? "Crashed course" : "Programme"} closed for ${program.title}${crashProgram ? ` · ${durationLabel(crashProgram)}` : ""}.`
                      : `Admissions open for ${program.title}${crashProgram ? ` · ${durationLabel(crashProgram)}` : ""}.`
                    : "Register your interest and our team will guide you."}
                </p>
                {crashProgram && (
                  <a
                    href="/crash-course-certificate-payment"
                    className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-emerald-700 underline decoration-emerald-700/30 underline-offset-2 transition hover:text-emerald-900"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Pay certificate fee
                  </a>
                )}
              </div>
            </div>
            {closed ? (
              <span aria-disabled="true" className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl bg-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Closed</span>
            ) : (
              <button
                type="button"
                onClick={() => onApply?.(program?.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                {crashProgram ? "Apply for this crashed course" : program ? "Apply for this programme" : "Apply now"} <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {cover && (
          <ScrollReveal className="mt-6 overflow-hidden rounded-2xl bg-[#f6f8f7]">
            <img
              src={cover.src}
              alt={post.title}
              loading="lazy"
              decoding="async"
              onError={cover.fallback ? (event) => {
                const img = event.currentTarget;
                if (!img.dataset.fallback) {
                  img.dataset.fallback = "1";
                  img.src = cover.fallback!;
                }
              } : undefined}
              className="aoh-blog-post-cover"
            />
          </ScrollReveal>
        )}

        <ScrollReveal className="mt-8" delay={0.05}>
          <BodyParagraphs body={post.body} />
        </ScrollReveal>

        {tags.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span key={tag} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </article>

      {more.length > 0 && (
        <section className="border-t border-emerald-900/10 bg-white py-5 sm:py-6">
          <div className="mx-auto max-w-3xl px-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">More posts</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {more.map((p) => (
                <a
                  key={p.id}
                  href={`/blog/${encodeURIComponent(p.slug)}`}
                  className="group rounded-xl border border-emerald-900/10 p-4 transition hover:border-emerald-700/30 hover:shadow-sm"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                    {p.category || "News"}
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-sm font-semibold text-emerald-950 group-hover:text-emerald-800">
                    {p.title}
                  </p>
                </a>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

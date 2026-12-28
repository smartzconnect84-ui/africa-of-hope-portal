import { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import DOMPurify from "dompurify";
import "katex/dist/katex.min.css";
import { cn } from "@/aoh/lib/utils";

export type LessonContentFormat = "markdown" | "html";

const HTML_ALLOWED_TAGS = [
  "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s",
  "ul", "ol", "li", "blockquote", "pre", "code", "a", "img", "span", "div", "sub", "sup",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col", "mark", "del",
];
const HTML_ALLOWED_ATTR = ["href", "title", "target", "rel", "src", "alt", "width", "height", "colspan", "rowspan", "class", "style", "align"];

/** Rich lesson HTML (from the TipTap editor) is sanitised before it reaches the page. */
export function sanitizeLessonHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: HTML_ALLOWED_TAGS,
    ALLOWED_ATTR: HTML_ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "style"],
  });
}

const hasMarkdownSyntax = (text: string) =>
  /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\|.+\|)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\)|\$[^$\n]+\$|(^|\n)\$\$/.test(text);

/**
 * Safe, styled lesson reading content. Markdown supports GFM tables, task
 * lists, strike-through, autolinks and KaTeX math ($…$ inline, $$…$$ blocks).
 * Rich HTML from the TipTap author is sanitised with DOMPurify.
 */
export default function LessonContent({
  content,
  compact = false,
  className,
  format = "markdown",
}: {
  content?: string | null;
  compact?: boolean;
  className?: string;
  format?: LessonContentFormat;
}) {
  const text = (content ?? "").trim();
  const safeHtml = useMemo(
    () => (format === "html" && text ? sanitizeLessonHtml(text) : ""),
    [format, text],
  );
  if (!text) return null;

  return (
    <div
      className={cn(
        "break-words font-sans text-slate-800",
        compact
          ? "text-[13px] leading-6 [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-400 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.85em] [&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-emerald-950 [&_h2]:mb-2 [&_h2]:mt-3 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-emerald-950 [&_h3]:mb-1 [&_h3]:mt-2 [&_h3]:text-[13px] [&_h3]:font-bold [&_hr]:my-3 [&_hr]:border-slate-200 [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:text-[11px] [&_pre]:text-slate-100 [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-[11px] [&_td]:border [&_td]:border-slate-200 [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-left [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
          : "text-[15px] leading-8 [&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-400 [&_blockquote]:bg-amber-50/50 [&_blockquote]:py-1 [&_blockquote]:pl-4 [&_blockquote]:text-slate-700 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.88em] [&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:leading-tight [&_h1]:text-emerald-950 [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-tight [&_h2]:text-emerald-950 [&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-emerald-900 [&_hr]:my-5 [&_hr]:border-emerald-900/10 [&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-slate-950 [&_pre]:p-4 [&_pre]:text-xs [&_pre]:leading-6 [&_pre]:text-slate-100 [&_table]:my-4 [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_table]:text-sm [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:border [&_th]:border-slate-200 [&_th]:bg-emerald-50/70 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_th]:text-emerald-950 [&_tr:nth-child(even)_td]:bg-slate-50/60 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_input]:mr-1.5 [&_.katex-display]:my-4 [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-1 [&_.katex]:text-[1.04em]",
        "[&_a]:font-semibold [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2",
        className,
      )}
    >
      {format === "html" ? (
        <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
      ) : hasMarkdownSyntax(text) ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
          components={{
            a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
            img: ({ node: _node, ...props }) => (
              <img {...props} loading="lazy" className="my-3 h-auto max-h-[520px] w-auto max-w-full rounded-xl border border-emerald-900/10" />
            ),
            table: ({ node: _node, ...props }) => (
              <div className="my-4 overflow-x-auto rounded-xl border border-emerald-900/10">
                <table {...props} />
              </div>
            ),
          }}
        >
          {text}
        </ReactMarkdown>
      ) : (
        <div className="whitespace-pre-wrap">{text}</div>
      )}
    </div>
  );
}

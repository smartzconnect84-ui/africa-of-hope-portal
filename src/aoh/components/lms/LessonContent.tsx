import ReactMarkdown from "react-markdown";
import { cn } from "@/aoh/lib/utils";

/**
 * Safe, styled lesson reading content. Raw HTML is not enabled, so authors
 * cannot inject scripts or event handlers through lesson text.
 */
export default function LessonContent({
  content,
  compact = false,
  className,
}: {
  content?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const text = (content ?? "").trim();
  if (!text) return null;
  const isMarkdown = /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\)/.test(text);

  return (
    <div
      className={cn(
        "break-words font-sans text-slate-800",
        compact
          ? "text-[13px] leading-6 [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-400 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.85em] [&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-emerald-950 [&_h2]:mb-2 [&_h2]:mt-3 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-emerald-950 [&_h3]:mb-1 [&_h3]:mt-2 [&_h3]:text-[13px] [&_h3]:font-bold [&_hr]:my-3 [&_hr]:border-slate-200 [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:text-[11px] [&_pre]:text-slate-100 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
          : "text-[15px] leading-8 [&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-400 [&_blockquote]:bg-amber-50/50 [&_blockquote]:py-1 [&_blockquote]:pl-4 [&_blockquote]:text-slate-700 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.88em] [&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:leading-tight [&_h1]:text-emerald-950 [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-tight [&_h2]:text-emerald-950 [&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-emerald-900 [&_hr]:my-5 [&_hr]:border-emerald-900/10 [&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-slate-950 [&_pre]:p-4 [&_pre]:text-xs [&_pre]:leading-6 [&_pre]:text-slate-100 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_a]:font-semibold [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2",
        "[&_a]:font-semibold [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2",
        className,
      )}
    >
      {isMarkdown ? (
        <ReactMarkdown
          components={{
            a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
            img: ({ node: _node, ...props }) => (
              <img {...props} loading="lazy" className="my-3 h-auto max-h-[520px] w-auto max-w-full rounded-xl border border-emerald-900/10" />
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

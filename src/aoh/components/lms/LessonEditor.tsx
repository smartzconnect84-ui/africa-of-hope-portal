import { useRef, useState } from "react";
import {
  Bold,
  Code2,
  Eye,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pencil,
  Quote,
  Sparkles,
} from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { Textarea } from "@/aoh/components/ui/textarea";
import { cn } from "@/aoh/lib/utils";
import LessonContent from "./LessonContent";
import RichTextEditor from "./RichTextEditor";

export type LessonEditorFormat = "markdown" | "html";

type WrapKind = {
  before: string;
  after: string;
  placeholder: string;
  select?: "content" | "url";
};

const WRAP_KINDS: Record<"bold" | "italic" | "code" | "link" | "image", WrapKind> = {
  bold: { before: "**", after: "**", placeholder: "bold text" },
  italic: { before: "*", after: "*", placeholder: "italic text" },
  code: { before: "```\n", after: "\n```", placeholder: "code" },
  link: { before: "[", after: "](https://)", placeholder: "link text", select: "url" },
  image: { before: "![", after: "](https://)", placeholder: "image description", select: "url" },
};

const LINE_PREFIXES: Record<"heading" | "bullet" | "number" | "quote", string> = {
  heading: "## ",
  bullet: "- ",
  number: "1. ",
  quote: "> ",
};

/** Very light Markdown → HTML conversion used only when the author switches a draft to rich text. */
function markdownDraftToHtml(markdown: string): string {
  if (/<\/?[a-z][\s\S]*>/i.test(markdown)) return markdown;
  const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const blocks = markdown.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const out: string[] = [];
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    const lines = block.split("\n");
    if (/^```/.test(block)) {
      out.push(`<pre><code>${escapeHtml(block.replace(/^```\w*\n?/, "").replace(/\n?```$/, ""))}</code></pre>`);
    } else if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) {
      out.push(`<ul>${lines.map((l) => `<li><p>${inline(l.replace(/^\s*[-*+]\s+/, ""))}</p></li>`).join("")}</ul>`);
    } else if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
      out.push(`<ol>${lines.map((l) => `<li><p>${inline(l.replace(/^\s*\d+\.\s+/, ""))}</p></li>`).join("")}</ol>`);
    } else if (lines.every((l) => /^\s*>\s?/.test(l))) {
      out.push(`<blockquote><p>${inline(lines.map((l) => l.replace(/^\s*>\s?/, "")).join(" "))}</p></blockquote>`);
    } else if (/^##\s+/.test(block)) {
      out.push(`<h2>${inline(block.replace(/^##\s+/, ""))}</h2>`);
    } else if (/^###\s+/.test(block)) {
      out.push(`<h3>${inline(block.replace(/^###\s+/, ""))}</h3>`);
    } else {
      out.push(`<p>${lines.map((l) => inline(l)).join("<br>")}</p>`);
    }
  }
  return out.join("");
}

/** Light HTML → Markdown conversion used only when the author switches a draft back to Markdown. */
function htmlDraftToMarkdown(html: string): string {
  if (!html.trim()) return "";
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const inline = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const el = node as HTMLElement;
      const kids = Array.from(el.childNodes).map(inline).join("");
      switch (el.tagName.toLowerCase()) {
        case "strong": case "b": return `**${kids}**`;
        case "em": case "i": return `*${kids}*`;
        case "u": return kids;
        case "s": case "del": case "strike": return `~~${kids}~~`;
        case "code": return `\`${kids}\``;
        case "a": return `[${kids}](${el.getAttribute("href") ?? ""})`;
        case "img": return `![${el.getAttribute("alt") ?? ""}](${el.getAttribute("src") ?? ""})`;
        case "br": return "\n";
        default: return kids;
      }
    };
    const blocks: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        blocks.push(`${"#".repeat(Number(tag[1]))} ${inline(el).trim()}`);
      } else if (tag === "p") {
        blocks.push(inline(el).trim());
      } else if (tag === "ul" || tag === "ol") {
        const items = Array.from(el.children).map((li, i) => {
          const prefix = tag === "ol" ? `${i + 1}. ` : "- ";
          return `${prefix}${inline(li).trim().replace(/\n/g, " ")}`;
        });
        blocks.push(items.join("\n"));
      } else if (tag === "blockquote") {
        blocks.push(inline(el).trim().split("\n").map((l) => `> ${l}`).join("\n"));
      } else if (tag === "pre") {
        blocks.push(`\`\`\`\n${el.textContent ?? ""}\n\`\`\``);
      } else if (tag === "hr") {
        blocks.push("---");
      } else if (tag === "table") {
        const rows = Array.from(el.querySelectorAll("tr")).map((tr) => {
          const cells = Array.from(tr.children).map((cell) => inline(cell).trim().replace(/\|/g, "\\|") || " ");
          return `| ${cells.join(" | ")} |`;
        });
        if (rows.length) {
          const cols = Array.from(el.querySelectorAll("tr")[0]?.children ?? []).length;
          rows.splice(1, 0, `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`);
          blocks.push(rows.join("\n"));
        }
      } else {
        Array.from(el.childNodes).forEach(walk);
      }
    };
    Array.from(doc.body.childNodes).forEach(walk);
    return blocks.filter((b) => b.trim().length > 0).join("\n\n");
  } catch {
    return html;
  }
}

/**
 * Lesson authoring field with two authoring modes:
 *  - Rich text (TipTap): WYSIWYG with tables, links, images and headings; saved as sanitised HTML.
 *  - Markdown: toolbar with GFM tables and KaTeX math support; saved as Markdown.
 * Preview always uses the same LessonContent reader that students see.
 */
export default function LessonEditor({
  id,
  value,
  onChange,
  rows = 10,
  placeholder,
  disabled,
  format = "markdown",
  onFormatChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  format?: LessonEditorFormat;
  onFormatChange?: (format: LessonEditorFormat) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<"write" | "preview">("write");

  const switchFormat = (next: LessonEditorFormat) => {
    if (next === format || !onFormatChange) return;
    if (value.trim()) {
      const converted = next === "html" ? markdownDraftToHtml(value) : htmlDraftToMarkdown(value);
      onChange(converted);
    }
    onFormatChange(next);
    setMode("write");
  };

  const focusSelection = (start: number, end: number) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const applyWrap = (kind: keyof typeof WRAP_KINDS) => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const { before, after, placeholder: sample, select = "content" } = WRAP_KINDS[kind];
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end);
    const inner = selected || sample;
    const next = value.slice(0, start) + before + inner + after + value.slice(end);
    onChange(next);
    const innerStart = start + before.length;
    if (select === "url") {
      const urlOffset = innerStart + inner.length + 2;
      focusSelection(urlOffset, urlOffset + "https://".length);
    } else {
      focusSelection(innerStart, innerStart + inner.length);
    }
  };

  const applyPrefix = (kind: keyof typeof LINE_PREFIXES) => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const rawLineEnd = value.indexOf("\n", end);
    const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd;
    const lines = value.slice(lineStart, lineEnd).split("\n");
    const active = lines.filter((line) => line.trim().length > 0);
    const alreadyPrefixed =
      active.length > 0 &&
      active.every((line) => line.trimStart().startsWith(kind === "number" ? "" : LINE_PREFIXES[kind])) &&
      (kind !== "number" || active.every((line) => /^\s*\d+\.\s/.test(line)));

    let nextLines: string[];
    if (alreadyPrefixed) {
      nextLines = lines.map((line) =>
        kind === "number" ? line.replace(/^(\s*)\d+\.\s/, "$1") : line.replace(new RegExp(`^(\\s*)${LINE_PREFIXES[kind].trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s?`), "$1"),
      );
    } else if (kind === "number") {
      let n = 0;
      nextLines = lines.map((line) => {
        if (line.trim().length === 0) return line;
        n += 1;
        return line.replace(/^(\s*)(?:\d+\.\s)?/, `$1${n}. `);
      });
    } else {
      nextLines = lines.map((line) => (line.trim().length === 0 ? line : `${LINE_PREFIXES[kind]}${line.replace(/^\s+/, "")}`));
    }
    const replacement = nextLines.join("\n");
    const next = value.slice(0, lineStart) + replacement + value.slice(lineEnd);
    onChange(next);
    focusSelection(lineStart, lineStart + replacement.length);
  };

  const insertSnippet = (before: string, after: string, sample: string) => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const inner = value.slice(start, end) || sample;
    const next = value.slice(0, start) + before + inner + after + value.slice(end);
    onChange(next);
    focusSelection(start + before.length, start + before.length + inner.length);
  };

  const words = value.trim() ? value.trim().replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length : 0;

  const tools: { key: string; label: string; icon: typeof Bold; run: () => void }[] = [
    { key: "heading", label: "Heading", icon: Heading2, run: () => applyPrefix("heading") },
    { key: "bold", label: "Bold", icon: Bold, run: () => applyWrap("bold") },
    { key: "italic", label: "Italic", icon: Italic, run: () => applyWrap("italic") },
    { key: "bullet", label: "Bullet list", icon: List, run: () => applyPrefix("bullet") },
    { key: "number", label: "Numbered list", icon: ListOrdered, run: () => applyPrefix("number") },
    { key: "quote", label: "Quote", icon: Quote, run: () => applyPrefix("quote") },
    { key: "code", label: "Code block", icon: Code2, run: () => applyWrap("code") },
    { key: "link", label: "Link", icon: Link2, run: () => applyWrap("link") },
    { key: "image", label: "Image by URL", icon: ImageIcon, run: () => applyWrap("image") },
    { key: "table", label: "Table", icon: Sparkles, run: () => insertSnippet("\n| Column A | Column B |\n| --- | --- |\n| ", " | Value |\n", "Cell") },
    { key: "math", label: "Equation (KaTeX)", icon: Sparkles, run: () => insertSnippet("$", "$", "E = mc^2") },
  ];

  return (
    <div className="mt-1 overflow-hidden rounded-md border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50 px-1.5 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          {mode === "write" && format === "markdown" &&
            tools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.key}
                  type="button"
                  title={tool.label}
                  aria-label={tool.label}
                  disabled={disabled}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={tool.run}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-emerald-100 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          {onFormatChange && (
            <div className="ml-1 flex items-center rounded-lg bg-slate-200/70 p-0.5" role="group" aria-label="Authoring format">
              <button
                type="button"
                disabled={disabled}
                aria-pressed={format === "html"}
                onClick={() => switchFormat("html")}
                className={cn("rounded-md px-2 py-1 text-[11px] font-semibold transition", format === "html" ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:text-slate-900")}
              >
                Rich text
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={format === "markdown"}
                onClick={() => switchFormat("markdown")}
                className={cn("rounded-md px-2 py-1 text-[11px] font-semibold transition", format === "markdown" ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:text-slate-900")}
              >
                Markdown
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-0.5" role="tablist" aria-label="Lesson content mode">
          <Button
            type="button"
            size="sm"
            variant={mode === "write" ? "default" : "ghost"}
            className={cn("h-8 px-2 text-xs", mode === "write" && "bg-emerald-700 hover:bg-emerald-800")}
            role="tab"
            aria-selected={mode === "write"}
            onClick={() => setMode("write")}
          >
            <Pencil className="mr-1 h-3.5 w-3.5" /> Write
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "preview" ? "default" : "ghost"}
            className={cn("h-8 px-2 text-xs", mode === "preview" && "bg-emerald-700 hover:bg-emerald-800")}
            role="tab"
            aria-selected={mode === "preview"}
            onClick={() => setMode("preview")}
          >
            <Eye className="mr-1 h-3.5 w-3.5" /> Preview
          </Button>
        </div>
      </div>

      {mode === "write" ? (
        format === "html" ? (
          <>
            <RichTextEditor id={id} value={value} onChange={onChange} placeholder={placeholder} disabled={disabled} />
            <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[11px] text-slate-400">
              <span>Rich text: headings, bold, lists, quotes, links, images and tables. Output is sanitised before students see it.</span>
              <span>{words} word{words === 1 ? "" : "s"}</span>
            </div>
          </>
        ) : (
          <>
            <Textarea
              ref={textareaRef}
              id={id}
              rows={rows}
              value={value}
              disabled={disabled}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={(event) => {
                if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
                const key = event.key.toLowerCase();
                if (key === "b") {
                  event.preventDefault();
                  applyWrap("bold");
                } else if (key === "i") {
                  event.preventDefault();
                  applyWrap("italic");
                }
              }}
              placeholder={placeholder}
              className="min-h-32 rounded-none border-0 bg-transparent px-3 py-2.5 text-sm shadow-none focus-visible:ring-0"
            />
            <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[11px] text-slate-400">
              <span>Markdown supports GFM tables, task lists, headings, lists, links, images, code and KaTeX math (wrap inline math in $…$ and blocks in $$…$$).</span>
              <span>{words} word{words === 1 ? "" : "s"}</span>
            </div>
          </>
        )
      ) : (
        <div className="min-h-32 bg-white px-4 py-3" aria-live="polite">
          {value.trim() ? (
            <LessonContent content={value} compact format={format} />
          ) : (
            <p className="text-sm text-slate-400">Write the lesson notes, then open Preview to see how students will read them.</p>
          )}
        </div>
      )}
    </div>
  );
}

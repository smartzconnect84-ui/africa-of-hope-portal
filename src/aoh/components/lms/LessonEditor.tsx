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
} from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { Textarea } from "@/aoh/components/ui/textarea";
import { cn } from "@/aoh/lib/utils";
import LessonContent from "./LessonContent";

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

/**
 * Markdown lesson authoring field. The toolbar adds safe Markdown syntax and
 * the Preview tab renders it with the same LessonContent reader students see.
 * Raw HTML stays disabled in the reader.
 */
export default function LessonEditor({
  id,
  value,
  onChange,
  rows = 10,
  placeholder,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<"write" | "preview">("write");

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

  const words = value.trim() ? value.trim().split(/\s+/).length : 0;

  const tools: { key: string; label: string; icon: typeof Bold; run: () => void; active?: boolean }[] = [
    { key: "heading", label: "Heading", icon: Heading2, run: () => applyPrefix("heading") },
    { key: "bold", label: "Bold", icon: Bold, run: () => applyWrap("bold") },
    { key: "italic", label: "Italic", icon: Italic, run: () => applyWrap("italic") },
    { key: "bullet", label: "Bullet list", icon: List, run: () => applyPrefix("bullet") },
    { key: "number", label: "Numbered list", icon: ListOrdered, run: () => applyPrefix("number") },
    { key: "quote", label: "Quote", icon: Quote, run: () => applyPrefix("quote") },
    { key: "code", label: "Code block", icon: Code2, run: () => applyWrap("code") },
    { key: "link", label: "Link", icon: Link2, run: () => applyWrap("link") },
    { key: "image", label: "Image by URL", icon: ImageIcon, run: () => applyWrap("image") },
  ];

  return (
    <div className="mt-1 overflow-hidden rounded-md border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50 px-1.5 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          {mode === "write" &&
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
            <span>Markdown is supported: headings, lists, quotes, links, images and code.</span>
            <span>{words} word{words === 1 ? "" : "s"}</span>
          </div>
        </>
      ) : (
        <div className="min-h-32 bg-white px-4 py-3" aria-live="polite">
          {value.trim() ? (
            <LessonContent content={value} compact />
          ) : (
            <p className="text-sm text-slate-400">Write the lesson notes, then open Preview to see how students will read them.</p>
          )}
        </div>
      )}
    </div>
  );
}

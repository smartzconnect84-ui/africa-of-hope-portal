import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import {
  Bold,
  Code2,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Undo2,
  Underline as UnderlineIcon,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";

/**
 * TipTap rich-text editor for lesson notes. Output is sanitised HTML and
 * stored with content_format = 'html'; the student reader renders exactly this
 * markup through DOMPurify.
 */
export default function RichTextEditor({
  id,
  value,
  onChange,
  placeholder,
  disabled,
  className,
}: {
  id?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastEmitted = useRef(value);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
      }),
      Image.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({ placeholder: placeholder ?? "Write the lesson notes…" }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: value || "",
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        "aria-label": "Rich text lesson content",
        class:
          "lesson-rich-content min-h-[190px] max-w-none px-3 py-2.5 text-sm leading-7 text-slate-800 outline-none focus:outline-none [&_a]:font-semibold [&_a]:text-emerald-700 [&_a]:underline [&_blockquote]:my-2 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-400 [&_blockquote]:bg-amber-50/40 [&_blockquote]:py-1 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_h2]:mb-2 [&_h2]:mt-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-emerald-950 [&_h3]:mb-1.5 [&_h3]:mt-2 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-emerald-900 [&_h4]:mt-2 [&_h4]:font-bold [&_hr]:my-3 [&_hr]:border-slate-200 [&_img]:my-2 [&_img]:max-h-[420px] [&_img]:max-w-full [&_img]:rounded-lg [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-1.5 [&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0 [&_p.is-editor-empty:first-child::before]:text-slate-400 [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)] [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:text-xs [&_pre]:text-slate-100 [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:min-w-[70px] [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1 [&_td]:align-top [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6",
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.isEmpty ? "" : ed.getHTML();
      lastEmitted.current = html;
      onChangeRef.current(html);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    if (value === lastEmitted.current) return;
    if (editor.getHTML() === value) return;
    lastEmitted.current = value;
    editor.commands.setContent(value || "", { emitUpdate: false });
  }, [editor, value]);

  if (!editor) {
    return <div className="min-h-[220px] animate-pulse rounded-b-md bg-slate-50" aria-hidden="true" />;
  }

  const btn = (active: boolean, extra?: string) =>
    cn(
      "inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-emerald-100 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-40",
      active && "bg-emerald-700 text-white hover:bg-emerald-800 hover:text-white",
      extra,
    );

  const setLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL (https://…)", previous ?? "https://");
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    if (!/^https?:\/\//i.test(trimmed) && !/^mailto:/i.test(trimmed)) {
      window.alert("Use a full URL that starts with https://");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
  };

  const addImage = () => {
    const url = window.prompt("Image URL (https://…)");
    if (!url) return;
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      window.alert("Use a full image URL that starts with https://");
      return;
    }
    editor.chain().focus().setImage({ src: trimmed }).run();
  };

  const tools: { key: string; label: string; icon: typeof Bold; run: () => void; active?: boolean; disabled?: boolean }[] = [
    { key: "undo", label: "Undo", icon: Undo2, run: () => editor.chain().focus().undo().run(), disabled: !editor.can().undo() },
    { key: "redo", label: "Redo", icon: Redo2, run: () => editor.chain().focus().redo().run(), disabled: !editor.can().redo() },
    { key: "h2", label: "Heading 2", icon: Heading2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(), active: editor.isActive("heading", { level: 2 }) },
    { key: "h3", label: "Heading 3", icon: Heading3, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(), active: editor.isActive("heading", { level: 3 }) },
    { key: "bold", label: "Bold", icon: Bold, run: () => editor.chain().focus().toggleBold().run(), active: editor.isActive("bold") },
    { key: "italic", label: "Italic", icon: Italic, run: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive("italic") },
    { key: "underline", label: "Underline", icon: UnderlineIcon, run: () => editor.chain().focus().toggleUnderline().run(), active: editor.isActive("underline") },
    { key: "strike", label: "Strike-through", icon: Strikethrough, run: () => editor.chain().focus().toggleStrike().run(), active: editor.isActive("strike") },
    { key: "bullet", label: "Bullet list", icon: List, run: () => editor.chain().focus().toggleBulletList().run(), active: editor.isActive("bulletList") },
    { key: "number", label: "Numbered list", icon: ListOrdered, run: () => editor.chain().focus().toggleOrderedList().run(), active: editor.isActive("orderedList") },
    { key: "quote", label: "Quote", icon: Quote, run: () => editor.chain().focus().toggleBlockquote().run(), active: editor.isActive("blockquote") },
    { key: "code", label: "Code block", icon: Code2, run: () => editor.chain().focus().toggleCodeBlock().run(), active: editor.isActive("codeBlock") },
    { key: "link", label: "Link", icon: Link2, run: setLink, active: editor.isActive("link") },
    { key: "image", label: "Image by URL", icon: ImageIcon, run: addImage },
    { key: "table", label: "Insert table", icon: Table2, run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { key: "hr", label: "Divider", icon: Minus, run: () => editor.chain().focus().setHorizontalRule().run() },
  ];

  return (
    <div className={cn("overflow-hidden rounded-b-md bg-white", className)}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-1.5 py-1.5" role="toolbar" aria-label="Rich text formatting">
        {tools.map((tool) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.key}
              type="button"
              title={tool.label}
              aria-label={tool.label}
              aria-pressed={tool.active ?? undefined}
              disabled={disabled || tool.disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={tool.run}
              className={btn(Boolean(tool.active))}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>
      {editor.isActive("table") && (
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-emerald-50/60 px-1.5 py-1 text-[11px]">
          <span className="mr-1 font-semibold text-emerald-900">Table:</span>
          {[
            { key: "row-after", label: "Add row", run: () => editor.chain().focus().addRowAfter().run() },
            { key: "row-del", label: "Delete row", run: () => editor.chain().focus().deleteRow().run() },
            { key: "col-after", label: "Add column", run: () => editor.chain().focus().addColumnAfter().run() },
            { key: "col-del", label: "Delete column", run: () => editor.chain().focus().deleteColumn().run() },
            { key: "head", label: "Toggle header", run: () => editor.chain().focus().toggleHeaderRow().run() },
            { key: "del", label: "Delete table", run: () => editor.chain().focus().deleteTable().run() },
          ].map((action) => (
            <button
              key={action.key}
              type="button"
              disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={action.run}
              className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}

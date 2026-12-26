import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown, ArrowUp, Eye, FileText, Loader2, Plus, Trash2,
} from "lucide-react";
import type { WebsiteSettings } from "@/aoh/types";
import {
  brochureFingerprint,
  resolveBrochure,
  type BrochureBlock,
  type BrochureBlockType,
  type BrochureContent,
} from "@/aoh/data/brochureContent";
import { prepareBrochureImages } from "@/aoh/lib/brochureAssets";
import { renderBrochurePdf } from "@/aoh/lib/brochurePdf";
import { useApp } from "@/aoh/context/AppContext";
import { panelClass } from "./Navigation";
import { Area, Field, ImageBox, ListEditor, Toggle, genId } from "./CmsPrimitives";

interface Props {
  draft: WebsiteSettings;
  patch: (fields: Partial<WebsiteSettings>) => void;
}

const BLOCK_TYPES: { type: BrochureBlockType; label: string }[] = [
  { type: "text", label: "Paragraph" },
  { type: "subheading", label: "Subheading" },
  { type: "bullets", label: "Bullets" },
  { type: "steps", label: "Numbered steps" },
  { type: "callout", label: "Callout box" },
  { type: "table", label: "Table" },
];

const BLOCK_LABELS: Record<BrochureBlockType, string> = {
  text: "Paragraph",
  subheading: "Subheading",
  bullets: "Bullets",
  steps: "Numbered steps",
  callout: "Callout box",
  table: "Table",
};

function newBlock(type: BrochureBlockType): BrochureBlock {
  const id = genId("blk");
  switch (type) {
    case "subheading":
      return { id, type, text: "New subheading" };
    case "bullets":
      return { id, type, items: ["New point"] };
    case "steps":
      return { id, type, items: ["New step"] };
    case "callout":
      return { id, type, title: "Note", text: "Callout text." };
    case "table":
      return { id, type, head: ["Column 1", "Column 2"], rows: [["", ""]] };
    default:
      return { id, type, text: "New paragraph." };
  }
}

const toLines = (items?: string[]) => (items ?? []).join("\n");
const fromLines = (value: string) => value.split("\n").map((line) => line.trim()).filter(Boolean);
const toTable = (block: BrochureBlock) =>
  [block.head ?? [], ...(block.rows ?? [])].map((row) => row.join(" | ")).join("\n");
const fromTable = (value: string) => {
  const rows = value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split("|").map((cell) => cell.trim()));
  return { head: rows[0] ?? [], rows: rows.slice(1) };
};

function IconButton({
  label, onClick, disabled, danger, children,
}: {
  label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid h-8 w-8 place-items-center rounded-lg border text-slate-500 enabled:hover:bg-slate-50 disabled:opacity-30 ${
        danger ? "border-rose-200 text-rose-600" : "border-slate-200"
      }`}
    >
      {children}
    </button>
  );
}

export default function BrochureEditor({ draft, patch }: Props) {
  const { state } = useApp();
  const [previewing, setPreviewing] = useState(false);
  const content = resolveBrochure(draft.brochure);
  const set = (next: BrochureContent) => patch({ brochure: next });
  const setCover = (fields: Partial<BrochureContent["cover"]>) => set({ ...content, cover: { ...content.cover, ...fields } });
  const setClosing = (fields: Partial<BrochureContent["closing"]>) => set({ ...content, closing: { ...content.closing, ...fields } });
  const setHeader = (fields: Partial<BrochureContent["pageHeader"]>) => set({ ...content, pageHeader: { ...content.pageHeader, ...fields } });
  const setSections = (sections: BrochureContent["sections"]) => set({ ...content, sections });

  const fingerprint = brochureFingerprint(content);
  const pdfUpToDate = Boolean(content.downloads.pdfUrl) && content.downloads.fingerprint === fingerprint;

  const preview = async () => {
    // Open the tab during the click so pop-up blockers allow it.
    const win = window.open("about:blank", "_blank");
    setPreviewing(true);
    try {
      const images = await prepareBrochureImages(content);
      const { bytes, pages } = renderBrochurePdf(content, images, state.programs.filter((p) => p.published !== false));
      const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([body], { type: "application/pdf" }));
      if (win) win.location.href = url;
      else window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 120000);
      toast.success(`Preview ready (${pages} pages). Nothing is published until you click Publish changes.`);
    } catch (error) {
      win?.close();
      toast.error(`The preview could not be built: ${error instanceof Error ? error.message : "unknown error"}`);
    } finally {
      setPreviewing(false);
    }
  };

  const updateSection = (id: string, fields: Partial<BrochureContent["sections"][number]>) =>
    setSections(content.sections.map((section) => (section.id === id ? { ...section, ...fields } : section)));
  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= content.sections.length) return;
    const next = [...content.sections];
    [next[index], next[target]] = [next[target], next[index]];
    setSections(next);
  };
  const removeSection = (section: BrochureContent["sections"][number]) => {
    if (!window.confirm(`Delete the section "${section.title}"? This cannot be undone until you discard changes.`)) return;
    setSections(content.sections.filter((item) => item.id !== section.id));
  };
  const addSection = () => setSections([...content.sections, { id: genId("sec"), title: "New section", blocks: [] }]);

  const addBlock = (sectionId: string, type: BrochureBlockType) => {
    const section = content.sections.find((item) => item.id === sectionId);
    if (!section) return;
    updateSection(sectionId, { blocks: [...section.blocks, newBlock(type)] });
  };
  const updateBlock = (sectionId: string, blockId: string, fields: Partial<BrochureBlock>) => {
    const section = content.sections.find((item) => item.id === sectionId);
    if (!section) return;
    updateSection(sectionId, { blocks: section.blocks.map((entry) => (entry.id === blockId ? { ...entry, ...fields } : entry)) });
  };
  const moveBlock = (sectionId: string, index: number, dir: -1 | 1) => {
    const section = content.sections.find((item) => item.id === sectionId);
    if (!section) return;
    const target = index + dir;
    if (target < 0 || target >= section.blocks.length) return;
    const blocks = [...section.blocks];
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    updateSection(sectionId, { blocks });
  };
  const removeBlock = (sectionId: string, blockId: string) => {
    const section = content.sections.find((item) => item.id === sectionId);
    if (!section) return;
    if (!window.confirm("Delete this block? This cannot be undone until you discard changes.")) return;
    updateSection(sectionId, { blocks: section.blocks.filter((entry) => entry.id !== blockId) });
  };

  const renderBlock = (sectionId: string, entry: BrochureBlock) => {
    const update = (fields: Partial<BrochureBlock>) => updateBlock(sectionId, entry.id, fields);
    switch (entry.type) {
      case "text":
        return <Area label="Text (use **bold** and *italic*)" value={entry.text ?? ""} onChange={(text) => update({ text })} rows={3} />;
      case "subheading":
        return <Field label="Subheading" value={entry.text ?? ""} onChange={(text) => update({ text })} />;
      case "callout":
        return (
          <>
            <Field label="Callout heading (optional)" value={entry.title ?? ""} onChange={(title) => update({ title })} />
            <Area label="Callout text (use **bold** and *italic*)" value={entry.text ?? ""} onChange={(text) => update({ text })} rows={2} />
          </>
        );
      case "bullets":
      case "steps":
        return (
          <Area
            label="One item per line (use **bold** and *italic*)"
            value={toLines(entry.items)}
            onChange={(value) => update({ items: fromLines(value) })}
            rows={Math.min(10, Math.max(2, (entry.items?.length ?? 1) + 1))}
          />
        );
      case "table":
        return (
          <Area
            label="Table rows — first line is the headings. Separate cells with |"
            value={toTable(entry)}
            onChange={(value) => update(fromTable(value))}
            rows={Math.min(12, Math.max(3, (entry.rows?.length ?? 1) + 2))}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className={`${panelClass} space-y-4 p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Prospectus / brochure</h2>
              <p className="mt-0.5 max-w-2xl text-sm text-slate-500">
                Edit every word, table, image and contact line in the brochure. Click <strong>Preview PDF</strong> to check it, then{" "}
                <strong>Publish changes</strong> to rebuild the PDF and put it on the public site.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void preview()}
            disabled={previewing}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
          >
            {previewing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
            {previewing ? "Building preview…" : "Preview PDF"}
          </button>
        </div>
        <Toggle
          label="Show prospectus links on the public site"
          hint="Controls the links on the Admissions page and in the footer."
          checked={content.enabled !== false}
          onChange={(enabled) => set({ ...content, enabled })}
        />
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600">
          {content.downloads.outdated ? (
            <><span className="font-semibold text-rose-800">Published prospectus is outdated.</span> Programme, fee or admission data changed. Click Publish changes to generate and publish a new version.</>
          ) : pdfUpToDate ? (
            <>
              <span className="font-semibold text-emerald-800">Published PDF is current.</span>{" "}
              Last built {content.downloads.publishedAt ? new Date(content.downloads.publishedAt).toLocaleString() : "—"}.{" "}
              <a href={content.downloads.pdfUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-800 underline">
                Open live PDF
              </a>
            </>
          ) : content.downloads.pdfUrl ? (
            <><span className="font-semibold text-amber-800">You changed the brochure.</span> Click Publish changes to rebuild the PDF and replace the live file.</>
          ) : (
            <><span className="font-semibold text-slate-700">No admin-built PDF yet.</span> The site shows the built-in prospectus file. Click Publish changes to build and publish your own PDF.</>
          )}
        </div>
        {Array.isArray(content.versions) && content.versions.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-600">
            <p className="font-semibold text-slate-800">Previous versions</p>
            <ul className="mt-1 space-y-1">
              {content.versions.map((v, i) => (
                <li key={`${v.pdfUrl}-${i}`} className="flex flex-wrap items-center gap-2">
                  <span>{v.publishedAt ? new Date(v.publishedAt).toLocaleString() : "—"}</span>
                  <a href={v.pdfUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-800 underline">Open</a>
                  <a href={v.downloadUrl} className="font-semibold text-emerald-800 underline">Download</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className={`${panelClass} grid gap-4 p-5`}>
        <h3 className="text-sm font-semibold text-slate-900">Cover</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Top-right label" value={content.cover.eyebrow} onChange={(eyebrow) => setCover({ eyebrow })} />
          <Field label="Institution name" value={content.cover.institution} onChange={(institution) => setCover({ institution })} />
          <Field label="School line" value={content.cover.school} onChange={(school) => setCover({ school })} />
          <Field label="Cover title" value={content.cover.title} onChange={(title) => setCover({ title })} />
        </div>
        <Area label="Tagline" value={content.cover.tagline} onChange={(tagline) => setCover({ tagline })} rows={2} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Apply bar label" value={content.cover.applyLabel} onChange={(applyLabel) => setCover({ applyLabel })} />
          <Field label="Apply bar link text" value={content.cover.applyText} onChange={(applyText) => setCover({ applyText })} />
          <Field label="Apply bar URL (https://…)" value={content.cover.applyUrl} onChange={(applyUrl) => setCover({ applyUrl })} />
        </div>
        <Field label="Bottom motto" value={content.cover.motto} onChange={(motto) => setCover({ motto })} />
        <div className="grid gap-5 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <ImageBox
            label="Brochure logo (cover)"
            folder="brochure/logo"
            value={content.cover.logoUrl}
            onChange={(logoUrl) => setCover({ logoUrl })}
          />
          <ImageBox
            label="Brochure cover image"
            folder="brochure/cover"
            value={content.cover.imageUrl}
            onChange={(imageUrl) => setCover({ imageUrl })}
          />
        </div>
        <p className="text-xs leading-5 text-slate-500">
          The cover image is centre-cropped to fit the wide frame. Upload a PNG logo for the cleanest result. Images are
          built into the PDF when you publish.
        </p>
      </div>

      <div className={`${panelClass} p-5`}>
        <h3 className="mb-3 text-sm font-semibold text-slate-900">At a glance (cover facts)</h3>
        <ListEditor
          title="Fact"
          items={content.facts}
          onChange={(facts) => set({ ...content, facts })}
          addLabel="Add fact"
          newItem={() => ({ id: genId("fact"), label: "New label", value: "New value" })}
          renderItem={(fact, update) => (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Label" value={fact.label} onChange={(label) => update({ label })} />
              <Field label="Value" value={fact.value} onChange={(value) => update({ value })} />
            </div>
          )}
        />
      </div>

      <div className={`${panelClass} space-y-4 p-5`}>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Sections</h3>
          <p className="mt-1 text-xs text-slate-500">
            Sections are numbered on the PDF in this order. Each section can hold paragraphs, bullets, numbered steps,
            callouts and tables.
          </p>
        </div>
        {content.sections.map((section, sectionIndex) => (
          <div key={section.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                Section {sectionIndex + 1}
              </span>
              <div className="min-w-0 flex-1">
                <Field label="Section title" value={section.title} onChange={(title) => updateSection(section.id, { title })} />
              </div>
              <div className="flex items-center gap-1 self-end">
                <IconButton label="Move section up" onClick={() => moveSection(sectionIndex, -1)} disabled={sectionIndex === 0}>
                  <ArrowUp className="h-4 w-4" />
                </IconButton>
                <IconButton label="Move section down" onClick={() => moveSection(sectionIndex, 1)} disabled={sectionIndex === content.sections.length - 1}>
                  <ArrowDown className="h-4 w-4" />
                </IconButton>
                <IconButton label="Delete section" danger onClick={() => removeSection(section)}>
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            </div>
            <div className="space-y-3">
              {section.blocks.map((entry, blockIndex) => (
                <div key={entry.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {BLOCK_LABELS[entry.type] ?? entry.type}
                    </span>
                    <div className="flex items-center gap-1">
                      <IconButton label="Move block up" onClick={() => moveBlock(section.id, blockIndex, -1)} disabled={blockIndex === 0}>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton label="Move block down" onClick={() => moveBlock(section.id, blockIndex, 1)} disabled={blockIndex === section.blocks.length - 1}>
                        <ArrowDown className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton label="Delete block" danger onClick={() => removeBlock(section.id, entry.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  </div>
                  <div className="grid gap-3">{renderBlock(section.id, entry)}</div>
                </div>
              ))}
              {section.blocks.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-500">
                  This section has no blocks yet. Add one below.
                </p>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs font-semibold text-slate-500">Add block:</span>
              {BLOCK_TYPES.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => addBlock(section.id, item.type)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> {item.label}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={addSection}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/60 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
        >
          <Plus className="h-4 w-4" /> Add section
        </button>
      </div>

      <div className={`${panelClass} grid gap-4 p-5`}>
        <h3 className="text-sm font-semibold text-slate-900">Closing panel</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" value={content.closing.title} onChange={(title) => setClosing({ title })} />
          <Field label="Line under the title" value={content.closing.text} onChange={(text) => setClosing({ text })} />
          <Field label="Link text" value={content.closing.linkText} onChange={(linkText) => setClosing({ linkText })} />
          <Field label="Link URL (https://…)" value={content.closing.linkUrl} onChange={(linkUrl) => setClosing({ linkUrl })} />
          <Field label="Contact line" value={content.closing.contact} onChange={(contact) => setClosing({ contact })} />
          <Field label="Last line" value={content.closing.note} onChange={(note) => setClosing({ note })} />
        </div>
      </div>

      <div className={`${panelClass} grid gap-4 p-5`}>
        <h3 className="text-sm font-semibold text-slate-900">Page header, footer and small print</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Header brand" value={content.pageHeader.brand} onChange={(brand) => setHeader({ brand })} />
          <Field label="Header school line" value={content.pageHeader.school} onChange={(school) => setHeader({ school })} />
          <Field label="Header label (right)" value={content.pageHeader.label} onChange={(label) => setHeader({ label })} />
        </div>
        <Field label="Footer line on every page" value={content.pageFooter} onChange={(pageFooter) => set({ ...content, pageFooter })} />
        <Area label="Disclaimer (end of brochure)" value={content.disclaimer} onChange={(disclaimer) => set({ ...content, disclaimer })} rows={2} />
      </div>
    </div>
  );
}

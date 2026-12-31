import { useMemo, useState, type Dispatch, type DragEvent, type SetStateAction } from "react";
import {
  ArrowDown, ArrowUp, Copy, Eye, EyeOff, GripVertical, ImagePlus, Plus, Trash2, Type,
} from "lucide-react";
import type {
  InstitutionalProfileMediaRow,
  ProfileBlock,
  ProfileDesign,
  ProfileDocument,
  ProfileExportSettings,
  ProfilePage,
  ProfileSection,
} from "@/aoh/lib/institutionalProfileTypes";
import {
  PROFILE_CATEGORIES,
  PROFILE_FONTS,
  PROFILE_TEMPLATES,
  createBlankSection,
  profileId,
} from "@/aoh/data/institutionalProfileDefaults";
import ProfileDocumentView, { PROFILE_FONT_CSS } from "./ProfileDocumentView";
import ProfileBlockFields, { newBlock } from "./ProfileBlockFields";
import { PROFILE_BLOCK_LABELS } from "@/aoh/data/institutionalProfileDefaults";

export type OpenPicker = (pageId: string, sectionId: string, blockId: string, imageIndex?: number) => void;

const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200";
const areaCls = "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs leading-5 text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200";
const btnCls = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primaryBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const labelCls = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

function Lbl({ children }: { children: React.ReactNode }) {
  return <span className={labelCls}>{children}</span>;
}

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Move, duplicate and delete a block inside one section. */
export function BlockActions({
  page,
  section,
  block,
  blockIndex,
  onPage,
}: {
  page: ProfilePage;
  section: ProfileSection;
  block: ProfileBlock;
  blockIndex: number;
  onPage: (updater: (page: ProfilePage) => ProfilePage) => void;
}) {
  const updateSection = (updater: (section: ProfileSection) => ProfileSection) =>
    onPage((p) => ({ ...p, sections: p.sections.map((s) => (s.id === section.id ? updater(s) : s)) }));
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={btnCls} title="Move block up" disabled={blockIndex === 0} onClick={() => updateSection((s) => ({ ...s, blocks: moveItem(s.blocks, blockIndex, blockIndex - 1) }))}>
        <ArrowUp className="h-3.5 w-3.5" />
      </button>
      <button type="button" className={btnCls} title="Move block down" disabled={blockIndex === section.blocks.length - 1} onClick={() => updateSection((s) => ({ ...s, blocks: moveItem(s.blocks, blockIndex, blockIndex + 1) }))}>
        <ArrowDown className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className={btnCls}
        title="Duplicate block"
        onClick={() => updateSection((s) => {
          const copy = JSON.parse(JSON.stringify(block)) as ProfileBlock;
          copy.id = profileId("block");
          if (copy.type === "gallery") copy.images = copy.images.map((im) => ({ ...im, id: profileId("image") }));
          if (copy.type === "orgchart") copy.nodes = copy.nodes.map((n) => ({ ...n, id: profileId("org") }));
          const blocks = [...s.blocks];
          blocks.splice(blockIndex + 1, 0, copy);
          return { ...s, blocks };
        })}
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className={`${btnCls} border-rose-200 text-rose-700 hover:bg-rose-50`}
        title="Delete block"
        onClick={() => {
          if (!window.confirm("Delete this block from the section?")) return;
          updateSection((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== block.id) }));
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function BlockAddMenu({ onAdd }: { onAdd: (type: ProfileBlock["type"]) => void }) {
  const types = Object.keys(PROFILE_BLOCK_LABELS) as ProfileBlock["type"][];
  return (
    <select
      className="h-8 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900 outline-none focus:border-emerald-500"
      value=""
      onChange={(e) => {
        if (e.target.value) onAdd(e.target.value as ProfileBlock["type"]);
        e.target.value = "";
      }}
    >
      <option value="">+ Add block…</option>
      {types.map((type) => (
        <option key={type} value={type}>{PROFILE_BLOCK_LABELS[type]}</option>
      ))}
    </select>
  );
}

/** Structured content editing mode. */
export function ContentEditor({
  doc,
  setDoc,
  markDirty,
  openPicker,
  activePageId,
  setActivePageId,
}: {
  doc: ProfileDocument;
  setDoc: Dispatch<SetStateAction<ProfileDocument>>;
  markDirty: () => void;
  openPicker: OpenPicker;
  activePageId: string;
  setActivePageId: (id: string) => void;
}) {
  const page = doc.pages.find((p) => p.id === activePageId) ?? doc.pages[0];
  const [expandedBlock, setExpandedBlock] = useState<string | null>(null);
  const updatePage = (updater: (page: ProfilePage) => ProfilePage) => {
    if (!page) return;
    setDoc((d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? updater(p) : p)) }));
    markDirty();
  };
  if (!page) return <p className="text-sm text-slate-500">No pages yet. Add a page in the Section Manager.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="rounded-2xl border border-slate-200 bg-white p-3">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Pages ({doc.pages.length})</p>
        <div className="max-h-[65vh] space-y-1 overflow-y-auto pr-1">
          {doc.pages.map((p, index) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePageId(p.id)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${p.id === page.id ? "bg-emerald-700 font-semibold text-white" : "text-slate-700 hover:bg-slate-100"} ${p.hidden ? "opacity-50" : ""}`}
            >
              <span className={`w-5 text-[10px] font-bold ${p.id === page.id ? "text-amber-300" : "text-amber-600"}`}>{String(index + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 truncate">{p.sections.filter((s) => s.visible).map((s) => s.title).join(" · ") || p.title}</span>
              {p.hidden ? <EyeOff className="h-3 w-3 shrink-0" /> : null}
            </button>
          ))}
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Page settings</h3>
            <button
              type="button"
              className={btnCls}
              onClick={() => {
                if (!window.confirm("Hide or show this page in the published profile?")) return;
                updatePage((p) => ({ ...p, hidden: !p.hidden }));
              }}
            >
              {page.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />} {page.hidden ? "Show page" : "Hide page"}
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label>
              <Lbl>Page / section title</Lbl>
              <input className={inputCls} value={page.sections[0]?.title ?? page.title} onChange={(e) => {
                const value = e.target.value;
                updatePage((p) => ({ ...p, title: value, sections: p.sections.map((s, i) => (i === 0 ? { ...s, title: value } : s)) }));
              }} />
            </label>
            <label>
              <Lbl>Page layout</Lbl>
              <select className={inputCls} value={page.layout} onChange={(e) => updatePage((p) => ({ ...p, layout: e.target.value as ProfilePage["layout"] }))}>
                <option value="cover">Cover page</option>
                <option value="standard">Standard</option>
                <option value="split">Split (text + photo)</option>
                <option value="feature">Feature</option>
                <option value="gallery">Gallery</option>
                <option value="stat">Statistics</option>
                <option value="closing">Closing statement</option>
              </select>
            </label>
            <label>
              <Lbl>Page background colour</Lbl>
              <div className="flex gap-1.5">
                <input type="color" className="h-9 w-12 rounded-lg border border-slate-200" value={page.background || "#FFFFFF"} onChange={(e) => updatePage((p) => ({ ...p, background: e.target.value }))} />
                <button type="button" className={btnCls} onClick={() => updatePage((p) => ({ ...p, background: "" }))}>Use design colour</button>
              </div>
            </label>
            <label>
              <Lbl>Background image URL</Lbl>
              <input className={inputCls} value={page.backgroundImage} placeholder="Optional" onChange={(e) => updatePage((p) => ({ ...p, backgroundImage: e.target.value }))} />
            </label>
          </div>
        </div>

        {page.sections.map((section) => (
          <div key={section.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{section.title || "Untitled section"}</h3>
                <p className="text-[11px] text-slate-500">{section.blocks.length} content blocks</p>
              </div>
              <BlockAddMenu onAdd={(type) => {
                const block = newBlock(type);
                updatePage((p) => ({ ...p, sections: p.sections.map((s) => (s.id === section.id ? { ...s, blocks: [...s.blocks, block] } : s)) }));
                setExpandedBlock(block.id);
              }} />
            </div>
            <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <label>
                <Lbl>Section title</Lbl>
                <input className={inputCls} value={section.title} onChange={(e) => updatePage((p) => ({ ...p, sections: p.sections.map((s) => (s.id === section.id ? { ...s, title: e.target.value } : s)) }))} />
              </label>
              <label className="sm:w-44">
                <Lbl>Visibility</Lbl>
                <button
                  type="button"
                  className={`${btnCls} h-9 w-full justify-center ${section.visible ? "" : "border-amber-300 bg-amber-50 text-amber-800"}`}
                  onClick={() => updatePage((p) => ({ ...p, sections: p.sections.map((s) => (s.id === section.id ? { ...s, visible: !s.visible } : s)) }))}
                >
                  {section.visible ? <><Eye className="h-3.5 w-3.5" /> Visible</> : <><EyeOff className="h-3.5 w-3.5" /> Hidden</>}
                </button>
              </label>
            </div>

            <div className="space-y-3">
              {section.blocks.map((block, blockIndex) => (
                <div key={block.id} className="rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-2">
                    <button type="button" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700" onClick={() => setExpandedBlock((v) => (v === block.id ? null : block.id))}>
                      <Type className="h-3.5 w-3.5 text-emerald-700" /> {PROFILE_BLOCK_LABELS[block.type]}
                      {block.type === "paragraph" || block.type === "heading" ? <span className="max-w-[240px] truncate font-normal text-slate-500">— {block.text}</span> : null}
                    </button>
                    <BlockActions page={page} section={section} block={block} blockIndex={blockIndex} onPage={updatePage} />
                  </div>
                  {expandedBlock === block.id || section.blocks.length <= 3 ? (
                    <div className="p-3">
                      <ProfileBlockFields
                        block={block}
                        onChange={(next) => updatePage((p) => ({
                          ...p,
                          sections: p.sections.map((s) => (s.id === section.id ? { ...s, blocks: s.blocks.map((b) => (b.id === block.id ? next : b)) } : s)),
                        }))}
                        onPickImage={() => openPicker(page.id, section.id, block.id)}
                        onPickGalleryImage={(index) => openPicker(page.id, section.id, block.id, index)}
                        onAddGalleryImage={() => openPicker(page.id, section.id, block.id, block.type === "gallery" ? block.images.length : 0)}
                      />
                    </div>
                  ) : null}
                </div>
              ))}
              {!section.blocks.length ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  This section has no blocks yet. Use “+ Add block” to add text, a photo, a table, a chart or an organisation chart.
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Visual document editor: click text, choose images, select blocks and edit them. */
export function PageDesigner({
  doc,
  setDoc,
  design,
  settings,
  markDirty,
  openPicker,
  activePageId,
  setActivePageId,
}: {
  doc: ProfileDocument;
  setDoc: Dispatch<SetStateAction<ProfileDocument>>;
  design: ProfileDesign;
  settings: ProfileExportSettings;
  markDirty: () => void;
  openPicker: OpenPicker;
  activePageId: string;
  setActivePageId: (id: string) => void;
}) {
  const page = doc.pages.find((p) => p.id === activePageId) ?? doc.pages[0];
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const updatePage = (updater: (page: ProfilePage) => ProfilePage) => {
    if (!page) return;
    setDoc((d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? updater(p) : p)) }));
    markDirty();
  };
  const selected = useMemo(() => {
    if (!page || !selectedBlockId) return null;
    for (const section of page.sections) {
      const index = section.blocks.findIndex((b) => b.id === selectedBlockId);
      if (index >= 0) return { section, block: section.blocks[index], index };
    }
    return null;
  }, [page, selectedBlockId]);

  if (!page) return <p className="text-sm text-slate-500">Create the profile to start designing.</p>;

  const onDropPage = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    setDoc((d) => {
      const from = d.pages.findIndex((p) => p.id === dragId);
      const to = d.pages.findIndex((p) => p.id === targetId);
      return { ...d, pages: moveItem(d.pages, from, to) };
    });
    markDirty();
    setDragId(null);
  };

  const editApi = {
    updateBlock: (pageId: string, sectionId: string, blockId: string, updater: (block: ProfileBlock) => ProfileBlock) => {
      setDoc((d) => ({
        ...d,
        pages: d.pages.map((p) => p.id === pageId
          ? { ...p, sections: p.sections.map((s) => s.id === sectionId ? { ...s, blocks: s.blocks.map((b) => b.id === blockId ? updater(b) : b) } : s) }
          : p),
      }));
      markDirty();
    },
    updateSectionTitle: (pageId: string, sectionId: string, title: string) => {
      setDoc((d) => ({
        ...d,
        pages: d.pages.map((p) => p.id === pageId
          ? { ...p, title: p.sections[0]?.id === sectionId ? title : p.title, sections: p.sections.map((s) => s.id === sectionId ? { ...s, title } : s) }
          : p),
      }));
      markDirty();
    },
    updateMeta: (field: keyof ProfileDocument["meta"], value: string) => {
      setDoc((d) => ({ ...d, meta: { ...d.meta, [field]: value } }));
      markDirty();
    },
    selectBlock: (pageId: string, sectionId: string, blockId: string) => {
      if (pageId === page.id) setSelectedBlockId(blockId);
    },
    pickImage: openPicker,
    selectedBlockId,
  };

  const pageDoc: ProfileDocument = page.layout === "cover"
    ? { meta: doc.meta, pages: [page] }
    : { meta: doc.meta, pages: [page] };
  const pageBlocks = page.sections.flatMap((s) => s.blocks);

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Pages · drag to reorder</p>
          <div className="max-h-[58vh] space-y-1 overflow-y-auto pr-1">
            {doc.pages.map((p, index) => (
              <div
                key={p.id}
                draggable
                onDragStart={() => setDragId(p.id)}
                onDragOver={(e: DragEvent<HTMLDivElement>) => e.preventDefault()}
                onDrop={() => onDropPage(p.id)}
                className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-1.5 text-xs ${p.id === page.id ? "border-emerald-600 bg-emerald-50" : "border-transparent hover:bg-slate-100"} ${p.hidden ? "opacity-50" : ""}`}
              >
                <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-400" aria-hidden="true" />
                <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => { setActivePageId(p.id); setSelectedBlockId(null); }}>
                  <span className="w-4 shrink-0 text-[10px] font-bold text-amber-600">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1 truncate">{p.sections[0]?.title ?? p.title}</span>
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className={`${btnCls} mt-2 w-full justify-center`}
            onClick={() => {
              const next = createBlankSection("New Section");
              setDoc((d) => ({ ...d, pages: [...d.pages, next] }));
              markDirty();
              setActivePageId(next.id);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add page
          </button>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[11px] leading-4 text-slate-500">
          <p className="font-semibold text-slate-700">Visual mode tips</p>
          <p className="mt-1">Click any text on the page to edit it directly. Click a photo or block edge to select the block, then edit its settings below. Use “Replace photo” to swap or crop photographs.</p>
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label>
              <Lbl>Page title</Lbl>
              <input className={inputCls} value={page.sections[0]?.title ?? page.title} onChange={(e) => {
                const value = e.target.value;
                updatePage((p) => ({ ...p, title: value, sections: p.sections.map((s, i) => (i === 0 ? { ...s, title: value } : s)) }));
              }} />
            </label>
            <label>
              <Lbl>Layout</Lbl>
              <select className={inputCls} value={page.layout} onChange={(e) => updatePage((p) => ({ ...p, layout: e.target.value as ProfilePage["layout"] }))}>
                <option value="cover">Cover page</option>
                <option value="standard">Standard</option>
                <option value="split">Split</option>
                <option value="feature">Feature</option>
                <option value="gallery">Gallery</option>
                <option value="stat">Statistics</option>
                <option value="closing">Closing</option>
              </select>
            </label>
            <label>
              <Lbl>Background colour</Lbl>
              <div className="flex gap-1.5">
                <input type="color" className="h-9 w-12 rounded-lg border border-slate-200" value={page.background || "#FFFFFF"} onChange={(e) => updatePage((p) => ({ ...p, background: e.target.value }))} />
                <button type="button" className={btnCls} onClick={() => updatePage((p) => ({ ...p, background: "" }))}>Design colour</button>
              </div>
            </label>
            <div className="flex flex-wrap items-end gap-1.5">
              <button
                type="button"
                className={btnCls}
                title="Duplicate page"
                onClick={() => {
                  const copy = JSON.parse(JSON.stringify(page)) as ProfilePage;
                  copy.id = profileId("page");
                  copy.sections = copy.sections.map((s) => ({
                    ...s,
                    id: profileId("section"),
                    blocks: s.blocks.map((b) => {
                      const nb = JSON.parse(JSON.stringify(b)) as ProfileBlock;
                      nb.id = profileId("block");
                      if (nb.type === "gallery") nb.images = nb.images.map((im) => ({ ...im, id: profileId("image") }));
                      if (nb.type === "orgchart") nb.nodes = nb.nodes.map((n) => ({ ...n, id: profileId("org") }));
                      return nb;
                    }),
                  }));
                  setDoc((d) => {
                    const idx = d.pages.findIndex((p) => p.id === page.id);
                    const pages = [...d.pages];
                    pages.splice(idx + 1, 0, copy);
                    return { ...d, pages };
                  });
                  markDirty();
                  setActivePageId(copy.id);
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
              <button
                type="button"
                className={btnCls}
                title={page.hidden ? "Show page" : "Hide page"}
                onClick={() => updatePage((p) => ({ ...p, hidden: !p.hidden }))}
              >
                {page.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />} {page.hidden ? "Show" : "Hide"}
              </button>
              <button
                type="button"
                className={`${btnCls} border-rose-200 text-rose-700 hover:bg-rose-50`}
                title="Delete page"
                onClick={() => {
                  if (!window.confirm("Delete this page and its sections? This cannot be undone after you save.")) return;
                  if (doc.pages.length <= 1) return;
                  const idx = doc.pages.findIndex((p) => p.id === page.id);
                  setDoc((d) => ({ ...d, pages: d.pages.filter((p) => p.id !== page.id) }));
                  markDirty();
                  setActivePageId(doc.pages[Math.max(0, idx - 1)]?.id ?? doc.pages[0].id);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-[#e9efea] p-2 sm:p-4">
          <div className="mx-auto max-w-[860px]">
            <ProfileDocumentView
              document={pageDoc}
              design={design}
              settings={{ ...settings, includeToc: false }}
              editable={editApi}
              includeTocPage={false}
              hideCover={page.layout !== "cover"}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Block settings</h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="h-8 max-w-[240px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                value={selectedBlockId || ""}
                onChange={(e) => setSelectedBlockId(e.target.value || null)}
              >
                <option value="">Select a block…</option>
                {pageBlocks.map((b, i) => (
                  <option key={b.id} value={b.id}>{i + 1}. {PROFILE_BLOCK_LABELS[b.type]}{b.type === "paragraph" || b.type === "heading" ? ` — ${b.text.slice(0, 28)}` : ""}</option>
                ))}
              </select>
              <BlockAddMenu onAdd={(type) => {
                if (!page.sections[0]) return;
                const block = newBlock(type);
                const sectionId = page.sections[0].id;
                updatePage((p) => ({ ...p, sections: p.sections.map((s) => (s.id === sectionId ? { ...s, blocks: [...s.blocks, block] } : s)) }));
                setSelectedBlockId(block.id);
              }} />
              <button
                type="button"
                className={btnCls}
                onClick={() => openPicker(page.id, page.sections[0]?.id ?? "", selectedBlockId || "", undefined)}
                disabled={!selected || (selected.block.type !== "image" && selected.block.type !== "gallery")}
                title="Open media picker for the selected photograph or gallery block"
              >
                <ImagePlus className="h-3.5 w-3.5" /> Pick image
              </button>
            </div>
          </div>
          {selected ? (
            <div className="space-y-3">
              <BlockActions
                page={page}
                section={selected.section}
                block={selected.block}
                blockIndex={selected.index}
                onPage={updatePage}
              />
              <ProfileBlockFields
                block={selected.block}
                onChange={(next) => editApi.updateBlock(page.id, selected.section.id, selected.block.id, () => next)}
                onPickImage={() => openPicker(page.id, selected.section.id, selected.block.id)}
                onPickGalleryImage={(index) => openPicker(page.id, selected.section.id, selected.block.id, index)}
                onAddGalleryImage={() => openPicker(page.id, selected.section.id, selected.block.id, selected.block.type === "gallery" ? selected.block.images.length : 0)}
              />
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
              Select a block on the page or from the list above to edit its text, photograph, crop, table, chart or layout.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Section and page manager: visibility, rename, reorder, add unlimited sections. */
export function SectionManager({
  doc,
  setDoc,
  markDirty,
  setActivePageId,
}: {
  doc: ProfileDocument;
  setDoc: Dispatch<SetStateAction<ProfileDocument>>;
  markDirty: () => void;
  setActivePageId: (id: string) => void;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [openPages, setOpenPages] = useState<Record<string, boolean>>({});

  const reorder = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    setDoc((d) => ({ ...d, pages: moveItem(d.pages, d.pages.findIndex((p) => p.id === dragId), d.pages.findIndex((p) => p.id === targetId)) }));
    markDirty();
    setDragId(null);
  };

  const addSection = () => {
    const title = newTitle.trim() || `New Section ${doc.pages.length + 1}`;
    const page = createBlankSection(title);
    setDoc((d) => ({ ...d, pages: [...d.pages, page] }));
    markDirty();
    setNewTitle("");
    setActivePageId(page.id);
    setOpenPages((v) => ({ ...v, [page.id]: true }));
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[220px] flex-1">
            <Lbl>Add a new custom section (unlimited)</Lbl>
            <input className={inputCls} value={newTitle} placeholder="e.g. Youth Empowerment Programme" onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addSection()} />
          </label>
          <button type="button" onClick={addSection} className={primaryBtn}><Plus className="h-4 w-4" /> Add section</button>
        </div>
        <p className="mt-2 text-[11px] leading-4 text-slate-500">Every section can be renamed, reordered, hidden or removed. Hidden sections stay out of the preview, PDF and DOCX.</p>
      </div>

      <div className="space-y-2">
        {doc.pages.map((page, index) => {
          const expanded = openPages[page.id] ?? false;
          const visibleSections = page.sections.filter((s) => s.visible).length;
          return (
            <div
              key={page.id}
              draggable
              onDragStart={() => setDragId(page.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => reorder(page.id)}
              className={`rounded-2xl border bg-white p-3 ${page.hidden ? "border-amber-200 bg-amber-50/40" : "border-slate-200"}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <GripVertical className="h-4 w-4 cursor-grab text-slate-400" aria-hidden="true" />
                <span className="w-6 text-[11px] font-bold text-amber-600">{String(index + 1).padStart(2, "0")}</span>
                <input
                  className="h-8 min-w-[160px] flex-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-800"
                  value={page.sections[0]?.title ?? page.title}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDoc((d) => ({ ...d, pages: d.pages.map((p) => p.id === page.id ? { ...p, title: value, sections: p.sections.map((s, i) => (i === 0 ? { ...s, title: value } : s)) } : p) }));
                    markDirty();
                  }}
                />
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${page.hidden ? "bg-amber-100 text-amber-800" : visibleSections ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>
                  {page.hidden ? "Page hidden" : `${visibleSections} visible section${visibleSections === 1 ? "" : "s"}`}
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" className={btnCls} title="Move up" disabled={index === 0} onClick={() => { setDoc((d) => ({ ...d, pages: moveItem(d.pages, index, index - 1) })); markDirty(); }}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" className={btnCls} title="Move down" disabled={index === doc.pages.length - 1} onClick={() => { setDoc((d) => ({ ...d, pages: moveItem(d.pages, index, index + 1) })); markDirty(); }}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" className={btnCls} onClick={() => setOpenPages((v) => ({ ...v, [page.id]: !expanded }))}>{expanded ? "Close" : "Edit"}</button>
                  <button
                    type="button"
                    className={btnCls}
                    title={page.hidden ? "Show page" : "Hide page"}
                    onClick={() => { setDoc((d) => ({ ...d, pages: d.pages.map((p) => p.id === page.id ? { ...p, hidden: !p.hidden } : p) })); markDirty(); }}
                  >
                    {page.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    className={`${btnCls} border-rose-200 text-rose-700 hover:bg-rose-50`}
                    title="Delete page"
                    onClick={() => {
                      if (doc.pages.length <= 1) return;
                      if (!window.confirm(`Delete “${page.sections[0]?.title || page.title}”?`)) return;
                      setDoc((d) => ({ ...d, pages: d.pages.filter((p) => p.id !== page.id) }));
                      markDirty();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {expanded ? (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  {page.sections.map((section) => (
                    <div key={section.id} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 sm:grid-cols-[1fr_1fr_auto_auto]">
                      <input
                        className={inputCls}
                        value={section.title}
                        placeholder="Section title"
                        onChange={(e) => {
                          const value = e.target.value;
                          setDoc((d) => ({ ...d, pages: d.pages.map((p) => p.id === page.id ? { ...p, title: p.sections[0]?.id === section.id ? value : p.title, sections: p.sections.map((s) => (s.id === section.id ? { ...s, title: value } : s)) } : p) }));
                          markDirty();
                        }}
                      />
                      <input
                        className={inputCls}
                        value={section.subtitle || ""}
                        placeholder="Optional subtitle"
                        onChange={(e) => {
                          setDoc((d) => ({ ...d, pages: d.pages.map((p) => p.id === page.id ? { ...p, sections: p.sections.map((s) => (s.id === section.id ? { ...s, subtitle: e.target.value } : s)) } : p) }));
                          markDirty();
                        }}
                      />
                      <button
                        type="button"
                        className={`${btnCls} ${section.visible ? "" : "border-amber-300 bg-amber-50 text-amber-800"}`}
                        onClick={() => {
                          setDoc((d) => ({ ...d, pages: d.pages.map((p) => p.id === page.id ? { ...p, sections: p.sections.map((s) => (s.id === section.id ? { ...s, visible: !s.visible } : s)) } : p) }));
                          markDirty();
                        }}
                      >
                        {section.visible ? <><Eye className="h-3.5 w-3.5" /> Visible</> : <><EyeOff className="h-3.5 w-3.5" /> Hidden</>}
                      </button>
                      <button
                        type="button"
                        className={btnCls}
                        onClick={() => setActivePageId(page.id)}
                        title="Open in Content Editor"
                      >
                        Edit content
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Branding & design settings. */
export function BrandingEditor({
  design,
  setDesign,
  markDirty,
  onUploadLogo,
  onPickCover,
  busyAsset,
  meta,
  onMetaChange,
  onPickAmbassador,
}: {
  design: ProfileDesign;
  setDesign: Dispatch<SetStateAction<ProfileDesign>>;
  markDirty: () => void;
  onUploadLogo: (file: File) => void;
  onPickCover: (file: File) => void;
  busyAsset: string | null;
  meta?: ProfileDocument["meta"];
  onMetaChange?: (field: keyof ProfileDocument["meta"], value: string) => void;
  onPickAmbassador?: (file: File) => void;
}) {
  const patch = (fields: Partial<ProfileDesign>) => {
    setDesign((d) => ({ ...d, ...fields }));
    markDirty();
  };
  const patchColors = (fields: Partial<ProfileDesign["colors"]>) => {
    setDesign((d) => ({ ...d, colors: { ...d.colors, ...fields } }));
    markDirty();
  };
  const patchMargins = (fields: Partial<ProfileDesign["margins"]>) => {
    setDesign((d) => ({ ...d, margins: { ...d.margins, ...fields } }));
    markDirty();
  };
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Document layout template</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {PROFILE_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => patch({ template: template.id })}
              className={`rounded-xl border p-3 text-left transition ${design.template === template.id ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-500" : "border-slate-200 bg-white hover:border-emerald-300"}`}
            >
              <span className="block text-xs font-bold text-slate-900">{template.label}</span>
              <span className="mt-1 block text-[11px] leading-4 text-slate-500">{template.hint}</span>
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label>
            <Lbl>Master page orientation</Lbl>
            <select className={inputCls} value={design.orientation} onChange={(e) => patch({ orientation: e.target.value as ProfileDesign["orientation"] })}>
              <option value="portrait">A4 portrait</option>
              <option value="landscape">A4 landscape (slides)</option>
            </select>
          </label>
          <label>
            <Lbl>Heading font</Lbl>
            <select className={inputCls} value={design.headingFont} onChange={(e) => patch({ headingFont: e.target.value as ProfileDesign["headingFont"] })}>
              {PROFILE_FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
          <label>
            <Lbl>Body font</Lbl>
            <select className={inputCls} value={design.bodyFont} onChange={(e) => patch({ bodyFont: e.target.value as ProfileDesign["bodyFont"] })}>
              {PROFILE_FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
          <label>
            <Lbl>Default page background</Lbl>
            <div className="flex gap-1.5">
              <input type="color" className="h-9 w-12 rounded-lg border border-slate-200" value={design.pageBackground || "#FFFFFF"} onChange={(e) => patch({ pageBackground: e.target.value })} />
              <button type="button" className={btnCls} onClick={() => patch({ pageBackground: "#FFFFFF" })}>White</button>
            </div>
          </label>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Brand colours</h3>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {([
            ["primary", "Primary (green)"],
            ["accent", "Accent (gold)"],
            ["dark", "Dark"],
            ["ink", "Body text"],
            ["paper", "Paper"],
            ["muted", "Muted text"],
          ] as const).map(([key, label]) => (
            <label key={key}>
              <Lbl>{label}</Lbl>
              <div className="flex gap-1.5">
                <input type="color" className="h-9 w-10 rounded-lg border border-slate-200" value={design.colors[key]} onChange={(e) => patchColors({ [key]: e.target.value })} />
                <input className={inputCls} value={design.colors[key]} onChange={(e) => patchColors({ [key]: e.target.value })} />
              </div>
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label>
            <Lbl>Body text size ({design.bodyFontSize} pt)</Lbl>
            <input type="range" min={8} max={16} step={0.5} value={design.bodyFontSize} onChange={(e) => patch({ bodyFontSize: Number(e.target.value) })} className="w-full accent-emerald-700" />
          </label>
          <label>
            <Lbl>Heading scale ({Math.round((design.headingScale || 1) * 100)}%)</Lbl>
            <input type="range" min={0.75} max={1.5} step={0.05} value={design.headingScale || 1} onChange={(e) => patch({ headingScale: Number(e.target.value) })} className="w-full accent-emerald-700" />
          </label>
          <div className="sm:col-span-2">
            <Lbl>Preview font styles</Lbl>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-sm font-bold text-emerald-800" style={{ fontFamily: PROFILE_FONT_CSS[design.headingFont] }}>Heading style</p>
              <p className="text-xs text-slate-600" style={{ fontFamily: PROFILE_FONT_CSS[design.bodyFont] }}>Body text style — AFRICA OF HOPE, INC.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Logo, cover and spacing</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Lbl>Institutional logo</Lbl>
            <div className="flex items-center gap-2">
              {design.logoUrl ? <img src={design.logoUrl} alt="Logo preview" className="h-12 w-12 rounded-lg border border-slate-200 bg-white object-contain p-1" /> : <span className="grid h-12 w-12 place-items-center rounded-lg border border-dashed border-slate-300 text-[10px] text-slate-400">No logo</span>}
              <label className={`${btnCls} cursor-pointer`}>
                {busyAsset === "logo" ? "Uploading…" : "Upload logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUploadLogo(f); e.target.value = ""; }} />
              </label>
              {design.logoUrl ? <button type="button" className={btnCls} onClick={() => patch({ logoUrl: "" })}>Remove</button> : null}
            </div>
            <input className={`${inputCls} mt-2`} value={design.logoUrl} placeholder="Logo URL" onChange={(e) => patch({ logoUrl: e.target.value })} />
          </div>
          <div>
            <Lbl>Cover background photograph</Lbl>
            <div className="flex items-center gap-2">
              {design.cover.backgroundImage ? <img src={design.cover.backgroundImage} alt="Cover preview" className="h-12 w-20 rounded-lg border border-slate-200 object-cover" /> : <span className="grid h-12 w-20 place-items-center rounded-lg border border-dashed border-slate-300 text-[10px] text-slate-400">No image</span>}
              <label className={`${btnCls} cursor-pointer`}>
                {busyAsset === "cover" ? "Uploading…" : "Upload cover"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPickCover(f); e.target.value = ""; }} />
              </label>
              {design.cover.backgroundImage ? <button type="button" className={btnCls} onClick={() => { setDesign((d) => ({ ...d, cover: { ...d.cover, backgroundImage: "" } })); markDirty(); }}>Remove</button> : null}
            </div>
            <input className={`${inputCls} mt-2`} value={design.cover.backgroundImage} placeholder="Cover image URL" onChange={(e) => { setDesign((d) => ({ ...d, cover: { ...d.cover, backgroundImage: e.target.value } })); markDirty(); }} />
          </div>
          <div className="grid gap-2">
            <label>
              <Lbl>Cover style</Lbl>
              <select className={inputCls} value={design.cover.style} onChange={(e) => { setDesign((d) => ({ ...d, cover: { ...d.cover, style: e.target.value as ProfileDesign["cover"]["style"] } })); markDirty(); }}>
                <option value="full">Full bleed</option>
                <option value="framed">Framed</option>
                <option value="minimal">Minimal</option>
              </select>
            </label>
            <label>
              <Lbl>Cover overlay strength ({design.cover.overlay}%)</Lbl>
              <input type="range" min={30} max={96} value={design.cover.overlay} onChange={(e) => { setDesign((d) => ({ ...d, cover: { ...d.cover, overlay: Number(e.target.value) } })); markDirty(); }} className="w-full accent-emerald-700" />
            </label>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(["top", "right", "bottom", "left"] as const).map((side) => (
            <label key={side}>
              <Lbl>Margin {side} ({design.margins[side]} mm)</Lbl>
              <input type="range" min={8} max={40} value={design.margins[side]} onChange={(e) => patchMargins({ [side]: Number(e.target.value) })} className="w-full accent-emerald-700" />
            </label>
          ))}
        </div>
      </div>

      {meta && onMetaChange ? (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50/40 p-4">
          <h3 className="text-sm font-bold text-slate-900">Cover ambassador</h3>
          <p className="mt-1 text-[11px] leading-5 text-slate-600">This portrait and caption appear on the cover of the online profile, the portrait output, the landscape slides, the PDF and the Word document.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Lbl>Ambassador photograph</Lbl>
              <div className="flex items-center gap-2">
                {meta.ambassadorImage ? <img src={meta.ambassadorImage} alt="Ambassador preview" className="h-14 w-11 rounded-lg border border-slate-200 object-cover object-top" /> : <span className="grid h-14 w-11 place-items-center rounded-lg border border-dashed border-slate-300 text-[9px] text-slate-400">No photo</span>}
                {onPickAmbassador ? (
                  <label className={`${btnCls} cursor-pointer`}>
                    {busyAsset === "ambassador" ? "Uploading…" : "Upload photo"}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPickAmbassador(f); e.target.value = ""; }} />
                  </label>
                ) : null}
                {meta.ambassadorImage ? <button type="button" className={btnCls} onClick={() => onMetaChange("ambassadorImage", "")}>Remove</button> : null}
              </div>
              <input className={`${inputCls} mt-2`} value={meta.ambassadorImage || ""} placeholder="/images/favor-n-gweh-ambassador.jpg" onChange={(e) => onMetaChange("ambassadorImage", e.target.value)} />
            </div>
            <label>
              <Lbl>Ambassador name</Lbl>
              <input className={inputCls} value={meta.ambassadorName || ""} placeholder="Ms. Favor N. Gweh" onChange={(e) => onMetaChange("ambassadorName", e.target.value)} />
            </label>
            <label className="sm:col-span-2">
              <Lbl>Ambassador title</Lbl>
              <input className={inputCls} value={meta.ambassadorTitle || ""} placeholder="Ambassador for AFRICA OF HOPE, INC." onChange={(e) => onMetaChange("ambassadorTitle", e.target.value)} />
            </label>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Headers, footers and page numbers</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <Lbl>Running header text</Lbl>
            <input className={inputCls} value={design.headerText} onChange={(e) => patch({ headerText: e.target.value })} />
          </label>
          <label>
            <Lbl>Running footer text</Lbl>
            <input className={inputCls} value={design.footerText} onChange={(e) => patch({ footerText: e.target.value })} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={design.showHeader} onChange={(e) => patch({ showHeader: e.target.checked })} /> Show header
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={design.showFooter} onChange={(e) => patch({ showFooter: e.target.checked })} /> Show footer
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={design.showPageNumbers} onChange={(e) => patch({ showPageNumbers: e.target.checked })} /> Show page numbers
          </label>
        </div>
      </div>
    </div>
  );
}

/** Media picker modal shared by visual and structured editors. */
export function MediaPicker({
  media,
  busy,
  onUpload,
  onChoose,
  onClose,
}: {
  media: InstitutionalProfileMediaRow[];
  busy: boolean;
  onUpload: (files: FileList) => void;
  onChoose: (row: InstitutionalProfileMediaRow) => void;
  onClose: () => void;
}) {
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const filtered = media.filter((m) => {
    if (category !== "All" && m.category !== category) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [m.title, m.alt_text, m.caption, m.file_name].some((v) => (v || "").toLowerCase().includes(q));
  });
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true" aria-label="Choose or upload media">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Choose or upload a photograph</h3>
            <p className="text-[11px] text-slate-500">JPG, JPEG, PNG, WEBP, SVG (safe) and GIF. Images are stored in the existing Supabase storage bucket.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Close</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
          <label className={`${primaryBtn} cursor-pointer`}>
            {busy ? "Uploading…" : "Upload new image"}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" multiple className="hidden" disabled={busy} onChange={(e) => { if (e.target.files?.length) onUpload(e.target.files); e.target.value = ""; }} />
          </label>
          <select className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="All">All categories</option>
            {PROFILE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input className="h-9 min-w-[160px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs" value={query} placeholder="Search media…" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {filtered.length ? (
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((row) => (
                <button key={row.id} type="button" onClick={() => onChoose(row)} className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-emerald-500 hover:shadow-md">
                  <span className="block aspect-[4/3] overflow-hidden bg-slate-100">
                    <img src={row.url} alt={row.alt_text || row.title} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
                  </span>
                  <span className="block p-2">
                    <span className="block truncate text-xs font-semibold text-slate-800">{row.title || row.file_name}</span>
                    <span className="block truncate text-[10px] text-slate-500">{row.category} · {row.width}×{row.height}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
              No media yet. Upload the first institutional photograph above.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

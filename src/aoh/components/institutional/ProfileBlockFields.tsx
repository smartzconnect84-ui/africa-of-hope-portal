import type { ProfileBlock, ProfileChartBlock, ProfileGalleryBlock, ProfileImageBlock, ProfileOrgChartBlock, ProfileTableBlock } from "@/aoh/lib/institutionalProfileTypes";
import { profileId } from "@/aoh/data/institutionalProfileDefaults";

const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200";
const labelCls = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const smallBtn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

function Lbl({ children }: { children: React.ReactNode }) {
  return <span className={labelCls}>{children}</span>;
}

export default function ProfileBlockFields({
  block,
  onChange,
  onPickImage,
  onPickGalleryImage,
  onAddGalleryImage,
}: {
  block: ProfileBlock;
  onChange: (block: ProfileBlock) => void;
  onPickImage?: () => void;
  onPickGalleryImage?: (index: number) => void;
  onAddGalleryImage?: () => void;
}) {
  const patch = (fields: Record<string, unknown>) => onChange({ ...block, ...fields } as ProfileBlock);

  if (block.type === "heading") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <Lbl>Heading text</Lbl>
          <textarea className="min-h-[58px] w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs" value={block.text} onChange={(e) => patch({ text: e.target.value })} />
        </label>
        <label>
          <Lbl>Level</Lbl>
          <select className={inputCls} value={block.level} onChange={(e) => patch({ level: Number(e.target.value) as 1 | 2 | 3 })}>
            <option value={1}>Large heading</option>
            <option value={2}>Medium heading</option>
            <option value={3}>Small heading</option>
          </select>
        </label>
        <label>
          <Lbl>Alignment</Lbl>
          <select className={inputCls} value={block.align || "left"} onChange={(e) => patch({ align: e.target.value })}>
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </label>
        <label>
          <Lbl>Colour (optional)</Lbl>
          <input type="color" className={inputCls} value={block.color || "#16803C"} onChange={(e) => patch({ color: e.target.value })} />
        </label>
      </div>
    );
  }

  if (block.type === "paragraph") {
    return (
      <div className="grid gap-2">
        <label>
          <Lbl>Paragraph text</Lbl>
          <textarea className="min-h-[84px] w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs leading-5" value={block.text} onChange={(e) => patch({ text: e.target.value })} />
        </label>
        <p className="text-[11px] leading-4 text-slate-500">
          Add a link with Markdown: <code>[link text](https://example.com)</code>. Use <code>**bold**</code> and <code>*italic*</code> for emphasis.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <label>
            <Lbl>Size</Lbl>
            <select className={inputCls} value={block.size || "normal"} onChange={(e) => patch({ size: e.target.value })}>
              <option value="small">Small</option>
              <option value="normal">Normal</option>
              <option value="large">Large</option>
            </select>
          </label>
          <label>
            <Lbl>Alignment</Lbl>
            <select className={inputCls} value={block.align || "left"} onChange={(e) => patch({ align: e.target.value })}>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
              <option value="justify">Justify</option>
            </select>
          </label>
          <div className="flex items-end gap-3 pb-1">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <input type="checkbox" checked={Boolean(block.bold)} onChange={(e) => patch({ bold: e.target.checked })} /> Bold
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <input type="checkbox" checked={Boolean(block.italic)} onChange={(e) => patch({ italic: e.target.checked })} /> Italic
            </label>
          </div>
        </div>
      </div>
    );
  }

  if (block.type === "list") {
    return (
      <div className="grid gap-2">
        <label>
          <Lbl>List items (one per line)</Lbl>
          <textarea
            className="min-h-[84px] w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs leading-5"
            value={block.items.join("\n")}
            onChange={(e) => patch({ items: e.target.value.split("\n").map((v) => v.trim()).filter(Boolean) })}
          />
        </label>
        <label className="inline-flex items-center gap-2 text-xs text-slate-700">
          <input type="checkbox" checked={block.ordered} onChange={(e) => patch({ ordered: e.target.checked })} /> Numbered list
        </label>
      </div>
    );
  }

  if (block.type === "quote") {
    return (
      <div className="grid gap-2">
        <label>
          <Lbl>Quote text</Lbl>
          <textarea className="min-h-[64px] w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs" value={block.text} onChange={(e) => patch({ text: e.target.value })} />
        </label>
        <label>
          <Lbl>Attribution (optional)</Lbl>
          <input className={inputCls} value={block.cite || ""} onChange={(e) => patch({ cite: e.target.value })} />
        </label>
      </div>
    );
  }

  if (block.type === "image") {
    return (
      <div className="grid gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[180px] flex-1">
            <Lbl>Image URL</Lbl>
            <input className={inputCls} value={block.url} onChange={(e) => patch({ url: e.target.value })} placeholder="Upload from Media Library or paste a URL" />
          </label>
          {onPickImage ? <button type="button" className={smallBtn} onClick={onPickImage}>Choose / upload photo</button> : null}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            <Lbl>Alternative text (accessibility)</Lbl>
            <input className={inputCls} value={block.alt} onChange={(e) => patch({ alt: e.target.value })} />
          </label>
          <label>
            <Lbl>Caption</Lbl>
            <input className={inputCls} value={block.caption} onChange={(e) => patch({ caption: e.target.value })} />
          </label>
          <label>
            <Lbl>Description (internal notes)</Lbl>
            <input className={inputCls} value={block.description || ""} onChange={(e) => patch({ description: e.target.value })} />
          </label>
          <label>
            <Lbl>Image fit</Lbl>
            <select className={inputCls} value={block.fit || "cover"} onChange={(e) => patch({ fit: e.target.value })}>
              <option value="cover">Crop to fill frame</option>
              <option value="contain">Show whole image</option>
            </select>
          </label>
          <label>
            <Lbl>Size ({block.widthPercent || 100}% of page width)</Lbl>
            <input type="range" min={20} max={100} step={5} value={block.widthPercent || 100} onChange={(e) => patch({ widthPercent: Number(e.target.value) })} className="w-full accent-emerald-700" />
          </label>
          <label>
            <Lbl>Alignment</Lbl>
            <select className={inputCls} value={block.align || "center"} onChange={(e) => patch({ align: e.target.value })}>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </label>
          <label>
            <Lbl>Horizontal crop position ({block.positionX ?? 50}%)</Lbl>
            <input type="range" min={0} max={100} value={block.positionX ?? 50} onChange={(e) => patch({ positionX: Number(e.target.value) })} className="w-full accent-emerald-700" />
          </label>
          <label>
            <Lbl>Vertical crop position ({block.positionY ?? 50}%)</Lbl>
            <input type="range" min={0} max={100} value={block.positionY ?? 50} onChange={(e) => patch({ positionY: Number(e.target.value) })} className="w-full accent-emerald-700" />
          </label>
          <label>
            <Lbl>Zoom ({block.zoom ?? 100}%)</Lbl>
            <input type="range" min={100} max={220} step={5} value={block.zoom ?? 100} onChange={(e) => patch({ zoom: Number(e.target.value) })} className="w-full accent-emerald-700" />
          </label>
          <label className="inline-flex items-center gap-2 pt-5 text-xs text-slate-700">
            <input type="checkbox" checked={Boolean(block.rounded)} onChange={(e) => patch({ rounded: e.target.checked })} /> Rounded corners
          </label>
        </div>
      </div>
    );
  }

  if (block.type === "gallery") {
    const gallery = block as ProfileGalleryBlock;
    const updateImage = (index: number, fields: Partial<ProfileGalleryBlock["images"][number]>) => {
      onChange({ ...gallery, images: gallery.images.map((im, i) => (i === index ? { ...im, ...fields } : im)) });
    };
    return (
      <div className="grid gap-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            <Lbl>Columns</Lbl>
            <select className={inputCls} value={gallery.columns} onChange={(e) => patch({ columns: Number(e.target.value) as 2 | 3 })}>
              <option value={2}>2 columns</option>
              <option value={3}>3 columns</option>
            </select>
          </label>
          <label>
            <Lbl>Gallery caption</Lbl>
            <input className={inputCls} value={gallery.caption || ""} onChange={(e) => patch({ caption: e.target.value })} />
          </label>
        </div>
        {gallery.images.map((asset, index) => (
          <div key={asset.id || index} className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600">Photo {index + 1}</span>
              <div className="flex gap-1.5">
                {onPickGalleryImage ? <button type="button" className={smallBtn} onClick={() => onPickGalleryImage(index)}>Replace</button> : null}
                <button type="button" className={smallBtn} onClick={() => onChange({ ...gallery, images: gallery.images.filter((_, i) => i !== index) })}>Remove</button>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="sm:col-span-2">
                <Lbl>Image URL</Lbl>
                <input className={inputCls} value={asset.url} onChange={(e) => updateImage(index, { url: e.target.value })} />
              </label>
              <label>
                <Lbl>Caption</Lbl>
                <input className={inputCls} value={asset.caption} onChange={(e) => updateImage(index, { caption: e.target.value })} />
              </label>
              <label className="sm:col-span-2">
                <Lbl>Alternative text</Lbl>
                <input className={inputCls} value={asset.alt} onChange={(e) => updateImage(index, { alt: e.target.value })} />
              </label>
              <label>
                <Lbl>Crop position X ({asset.positionX ?? 50}%)</Lbl>
                <input type="range" min={0} max={100} value={asset.positionX ?? 50} onChange={(e) => updateImage(index, { positionX: Number(e.target.value) })} className="w-full accent-emerald-700" />
              </label>
            </div>
          </div>
        ))}
        <div>
          <button
            type="button"
            className={smallBtn}
            onClick={() => {
              if (onAddGalleryImage) onAddGalleryImage();
              else onChange({ ...gallery, images: [...gallery.images, { id: profileId("image"), url: "", alt: "", caption: "" }] });
            }}
          >
            + Add gallery photo
          </button>
        </div>
      </div>
    );
  }

  if (block.type === "table") {
    const table = block as ProfileTableBlock;
    const setHeader = (c: number, value: string) => onChange({ ...table, headers: table.headers.map((h, i) => (i === c ? value : h)) });
    const setCell = (r: number, c: number, value: string) => onChange({
      ...table,
      rows: table.rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row)),
    });
    const addRow = () => onChange({ ...table, rows: [...table.rows, table.headers.map(() => "")] });
    const addColumn = () => onChange({ ...table, headers: [...table.headers, `Column ${table.headers.length + 1}`], rows: table.rows.map((r) => [...r, ""]) });
    return (
      <div className="grid gap-2 overflow-x-auto">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={smallBtn} onClick={addRow}>+ Add row</button>
          <button type="button" className={smallBtn} onClick={addColumn}>+ Add column</button>
          {table.headers.length > 1 ? (
            <button type="button" className={smallBtn} onClick={() => onChange({ ...table, headers: table.headers.slice(0, -1), rows: table.rows.map((r) => r.slice(0, -1)) })}>Remove last column</button>
          ) : null}
        </div>
        <table className="min-w-[520px] border-collapse text-xs">
          <thead>
            <tr>
              {table.headers.map((header, c) => (
                <th key={c} className="border border-slate-200 bg-emerald-50 p-1">
                  <input className="w-full rounded border border-transparent bg-transparent px-1 py-1 font-semibold text-emerald-900 outline-none focus:border-emerald-400" value={header} onChange={(e) => setHeader(c, e.target.value)} />
                </th>
              ))}
              <th className="w-8 border border-slate-200 bg-slate-50" />
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, r) => (
              <tr key={r}>
                {table.headers.map((_, c) => (
                  <td key={c} className="border border-slate-200 p-1">
                    <input className="w-full rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 outline-none focus:border-emerald-400" value={row[c] ?? ""} onChange={(e) => setCell(r, c, e.target.value)} />
                  </td>
                ))}
                <td className="border border-slate-200 text-center">
                  <button type="button" onClick={() => onChange({ ...table, rows: table.rows.filter((_, ri) => ri !== r) })} className="text-rose-600" title="Remove row" aria-label="Remove row">×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label>
          <Lbl>Table caption</Lbl>
          <input className={inputCls} value={table.caption || ""} onChange={(e) => patch({ caption: e.target.value })} />
        </label>
        <label className="inline-flex items-center gap-2 text-xs text-slate-700">
          <input type="checkbox" checked={Boolean(table.striped)} onChange={(e) => patch({ striped: e.target.checked })} /> Striped rows
        </label>
      </div>
    );
  }

  if (block.type === "chart") {
    const chart = block as ProfileChartBlock;
    return (
      <div className="grid gap-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            <Lbl>Chart type</Lbl>
            <select className={inputCls} value={chart.chartType} onChange={(e) => patch({ chartType: e.target.value })}>
              <option value="bar">Bar chart</option>
              <option value="line">Line chart</option>
              <option value="pie">Pie chart</option>
              <option value="donut">Donut chart</option>
            </select>
          </label>
          <label>
            <Lbl>Chart title</Lbl>
            <input className={inputCls} value={chart.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
        </div>
        <label>
          <Lbl>Labels (one per line)</Lbl>
          <textarea className="min-h-[64px] w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs" value={chart.labels.join("\n")} onChange={(e) => patch({ labels: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} />
        </label>
        <label>
          <Lbl>Values (comma separated numbers)</Lbl>
          <input className={inputCls} value={chart.values.join(", ")} onChange={(e) => patch({ values: e.target.value.split(",").map((v) => Number(v.trim())).filter((n) => Number.isFinite(n)) })} />
        </label>
        <label>
          <Lbl>Caption</Lbl>
          <input className={inputCls} value={chart.caption || ""} onChange={(e) => patch({ caption: e.target.value })} />
        </label>
      </div>
    );
  }

  if (block.type === "orgchart") {
    const chart = block as ProfileOrgChartBlock;
    const updateNode = (index: number, fields: Partial<ProfileOrgChartBlock["nodes"][number]>) => {
      onChange({ ...chart, nodes: chart.nodes.map((n, i) => (i === index ? { ...n, ...fields } : n)) });
    };
    return (
      <div className="grid gap-2">
        <label>
          <Lbl>Chart title</Lbl>
          <input className={inputCls} value={chart.title} onChange={(e) => patch({ title: e.target.value })} />
        </label>
        {chart.nodes.map((node, index) => (
          <div key={node.id} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-[1fr_1fr_150px_auto]">
            <input className={inputCls} value={node.label} placeholder="Role / unit name" onChange={(e) => updateNode(index, { label: e.target.value })} />
            <input className={inputCls} value={node.role} placeholder="Responsibility" onChange={(e) => updateNode(index, { role: e.target.value })} />
            <select
              className={inputCls}
              value={typeof node.parentIndex === "number" ? node.parentIndex : -1}
              onChange={(e) => updateNode(index, { parentIndex: Number(e.target.value), parentId: undefined })}
            >
              <option value={-1}>Top level</option>
              {chart.nodes.map((other, oi) => (oi < index ? <option key={other.id} value={oi}>Under: {other.label || `Node ${oi + 1}`}</option> : null))}
            </select>
            <button type="button" className={smallBtn} onClick={() => onChange({ ...chart, nodes: chart.nodes.filter((_, i) => i !== index) })}>Remove</button>
          </div>
        ))}
        <div>
          <button type="button" className={smallBtn} onClick={() => onChange({ ...chart, nodes: [...chart.nodes, { id: profileId("org"), label: "New role", role: "Responsibility", parentIndex: Math.max(0, chart.nodes.length - 1) }] })}>
            + Add role
          </button>
        </div>
        <label>
          <Lbl>Caption</Lbl>
          <input className={inputCls} value={chart.caption || ""} onChange={(e) => patch({ caption: e.target.value })} />
        </label>
      </div>
    );
  }

  if (block.type === "stats") {
    return (
      <div className="grid gap-2">
        {block.items.map((item, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <input className={inputCls} value={item.value} placeholder="Value" onChange={(e) => patch({ items: block.items.map((it, i) => (i === index ? { ...it, value: e.target.value } : it)) })} />
            <input className={inputCls} value={item.label} placeholder="Label" onChange={(e) => patch({ items: block.items.map((it, i) => (i === index ? { ...it, label: e.target.value } : it)) })} />
            <button type="button" className={smallBtn} onClick={() => patch({ items: block.items.filter((_, i) => i !== index) })}>Remove</button>
          </div>
        ))}
        <div>
          <button type="button" className={smallBtn} onClick={() => patch({ items: [...block.items, { value: "0", label: "New statistic" }] })}>+ Add statistic</button>
        </div>
        <label>
          <Lbl>Caption</Lbl>
          <input className={inputCls} value={block.caption || ""} onChange={(e) => patch({ caption: e.target.value })} />
        </label>
      </div>
    );
  }

  if (block.type === "contact") {
    return (
      <div className="grid gap-2">
        {block.items.map((item, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <input className={inputCls} value={item.label} placeholder="Label" onChange={(e) => patch({ items: block.items.map((it, i) => (i === index ? { ...it, label: e.target.value } : it)) })} />
            <input className={inputCls} value={item.value} placeholder="Value" onChange={(e) => patch({ items: block.items.map((it, i) => (i === index ? { ...it, value: e.target.value } : it)) })} />
            <button type="button" className={smallBtn} onClick={() => patch({ items: block.items.filter((_, i) => i !== index) })}>Remove</button>
          </div>
        ))}
        <div>
          <button type="button" className={smallBtn} onClick={() => patch({ items: [...block.items, { label: "Label", value: "" }] })}>+ Add contact line</button>
        </div>
      </div>
    );
  }

  if (block.type === "spacer") {
    return (
      <label>
        <Lbl>Spacer height ({block.height}px)</Lbl>
        <input type="range" min={8} max={120} value={block.height} onChange={(e) => patch({ height: Number(e.target.value) })} className="w-full accent-emerald-700" />
      </label>
    );
  }

  return <p className="text-xs text-slate-500">This block has no text settings.</p>;
}

export function newBlock(type: ProfileBlock["type"]): ProfileBlock {
  const id = profileId("block");
  switch (type) {
    case "heading":
      return { id, type: "heading", text: "New heading", level: 2 };
    case "paragraph":
      return { id, type: "paragraph", text: "Write your paragraph here." };
    case "list":
      return { id, type: "list", ordered: false, items: ["First point", "Second point"] };
    case "quote":
      return { id, type: "quote", text: "Add a quotation.", cite: "" };
    case "image":
      return { id, type: "image", url: "", alt: "", caption: "", description: "", fit: "cover", positionX: 50, positionY: 50, zoom: 100, widthPercent: 100, align: "center", rounded: true };
    case "gallery":
      return { id, type: "gallery", columns: 2, images: [] };
    case "table":
      return { id, type: "table", headers: ["Column 1", "Column 2"], rows: [["", ""], ["", ""]], striped: true };
    case "chart":
      return { id, type: "chart", chartType: "bar", title: "Chart title", labels: ["Item A", "Item B"], values: [50, 75], caption: "" };
    case "orgchart":
      return { id, type: "orgchart", title: "Organisation chart", nodes: [{ id: profileId("org"), label: "Top level", role: "Leadership" }], caption: "" };
    case "stats":
      return { id, type: "stats", items: [{ value: "100", label: "Statistic label" }], caption: "" };
    case "contact":
      return { id, type: "contact", items: [{ label: "Email", value: "" }] };
    case "divider":
      return { id, type: "divider" };
    case "spacer":
      return { id, type: "spacer", height: 24 };
    default:
      return { id, type: "paragraph", text: "" };
  }
}

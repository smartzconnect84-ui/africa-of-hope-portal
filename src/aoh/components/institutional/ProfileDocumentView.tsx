import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type {
  ProfileBlock,
  ProfileDesign,
  ProfileDocument,
  ProfileExportSettings,
  ProfileFontId,
  ProfileImageAsset,
  ProfileOrgChartBlock,
  ProfilePage,
  ProfileSection,
  ProfileTableBlock,
  ProfileChartBlock,
} from "@/aoh/lib/institutionalProfileTypes";

export const PROFILE_FONT_CSS: Record<ProfileFontId, string> = {
  georgia: "Georgia, 'Times New Roman', serif",
  times: "'Times New Roman', Georgia, serif",
  garamond: "Garamond, 'Palatino Linotype', 'Book Antiqua', serif",
  helvetica: "'Helvetica Neue', Arial, Helvetica, sans-serif",
  trebuchet: "'Trebuchet MS', 'Segoe UI', sans-serif",
};

const FONT_CSS: Record<ProfileFontId, string> = PROFILE_FONT_CSS;

const LINK_RE = /\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:|\/)[^\s)]+)\)/g;

/** Turns simple Markdown links and line breaks into safe React nodes. */
export function renderInlineText(text: string): ReactNode {
  const value = String(text ?? "");
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  LINK_RE.lastIndex = 0;
  while ((match = LINK_RE.exec(value))) {
    if (match.index > last) parts.push(...withBreaks(value.slice(last, match.index)));
    const label = match[1];
    const href = match[2];
    parts.push(
      <a key={`link-${match.index}`} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="aoh-ip-link">
        {label}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < value.length) parts.push(...withBreaks(value.slice(last)));
  return parts;
}

function withBreaks(text: string): ReactNode[] {
  return text.split("\n").map((line, i) => (
    <Fragment key={`t-${i}`}>
      {i > 0 ? <br /> : null}
      {line}
    </Fragment>
  ));
}

type EditApi = {
  updateBlock: (pageId: string, sectionId: string, blockId: string, updater: (block: ProfileBlock) => ProfileBlock) => void;
  updateSectionTitle?: (pageId: string, sectionId: string, title: string) => void;
  updateMeta?: (field: keyof ProfileDocument["meta"], value: string) => void;
  selectBlock?: (pageId: string, sectionId: string, blockId: string) => void;
  pickImage?: (pageId: string, sectionId: string, blockId: string, imageIndex?: number) => void;
  selectedBlockId?: string | null;
};

export interface ProfileDocumentViewProps {
  document: ProfileDocument;
  design: ProfileDesign;
  settings?: ProfileExportSettings;
  editable?: EditApi;
  /** Compact hide default chrome when the public page shows its own TOC. */
  includeTocPage?: boolean;
  /** Page-designer mode: render only content pages, not the cover. */
  hideCover?: boolean;
  className?: string;
  id?: string;
}

function Editable({
  as: Tag = "span",
  value,
  onChange,
  className,
  style,
  editable,
  placeholder,
}: {
  as?: keyof React.JSX.IntrinsicElements;
  value: string;
  onChange?: (value: string) => void;
  className?: string;
  style?: CSSProperties;
  editable?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  if (!editable || !onChange) {
    const Comp = Tag as React.ElementType;
    return <Comp className={className} style={style}>{renderInlineText(value || placeholder || "")}</Comp>;
  }
  const Comp = Tag as React.ElementType;
  return (
    <Comp
      ref={ref as never}
      className={`${className || ""} aoh-ip-editable`}
      style={style}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder}
      onBlur={(event: React.FocusEvent<HTMLElement>) => {
        const next = (event.currentTarget.innerText || "").replace(/\u00a0/g, " ").trimEnd();
        if (next !== value) onChange(next);
      }}
      onKeyDown={(event: React.KeyboardEvent<HTMLElement>) => event.stopPropagation()}
      onClick={(event: React.MouseEvent) => event.stopPropagation()}
    >
      {value}
    </Comp>
  );
}

function ChartView({ block }: { block: ProfileChartBlock }) {
  const values = block.values.map((v) => (Number.isFinite(v) ? v : 0));
  const max = Math.max(1, ...values);
  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0) || 1;
  const palette = ["var(--ip-primary)", "var(--ip-accent)", "#2D6A4F", "#8A6D3B", "#4C956C", "#B08968", "#6B9080"];
  if (block.chartType === "pie" || block.chartType === "donut") {
    let acc = 0;
    const stops = values.map((v, i) => {
      const start = (acc / total) * 100;
      acc += Math.max(0, v);
      const end = (acc / total) * 100;
      return `${palette[i % palette.length]} ${start}% ${end}%`;
    });
    return (
      <div className="aoh-ip-chart">
        {block.title ? <p className="aoh-ip-chart-title">{block.title}</p> : null}
        <div className="aoh-ip-pie-row">
          <div
            className={`aoh-ip-pie ${block.chartType === "donut" ? "is-donut" : ""}`}
            style={{ background: `conic-gradient(${stops.join(", ")})` }}
          />
          <ul className="aoh-ip-legend">
            {block.labels.map((label, i) => (
              <li key={`${label}-${i}`}>
                <span className="swatch" style={{ background: palette[i % palette.length] }} />
                {label} — {values[i] ?? 0} ({Math.round(((values[i] ?? 0) / total) * 100)}%)
              </li>
            ))}
          </ul>
        </div>
        {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
      </div>
    );
  }
  if (block.chartType === "line") {
    const w = 320;
    const h = 150;
    const pad = 24;
    const points = values.map((v, i) => {
      const x = pad + (values.length > 1 ? (i / (values.length - 1)) * (w - pad * 2) : (w - pad * 2) / 2);
      const y = h - pad - (Math.max(0, v) / max) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return (
      <div className="aoh-ip-chart">
        {block.title ? <p className="aoh-ip-chart-title">{block.title}</p> : null}
        <svg viewBox={`0 0 ${w} ${h}`} className="aoh-ip-line-svg" role="img" aria-label={block.title || "Line chart"}>
          <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--ip-muted)" strokeWidth="1" />
          <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="var(--ip-muted)" strokeWidth="1" />
          <polyline fill="none" stroke="var(--ip-primary)" strokeWidth="2.6" points={points.join(" ")} />
          {values.map((v, i) => {
            const [x, y] = points[i].split(",").map(Number);
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="3" fill="var(--ip-accent)" />
                <text x={x} y={h - 8} textAnchor="middle" fontSize="9" fill="var(--ip-muted)">{block.labels[i] ?? ""}</text>
              </g>
            );
          })}
        </svg>
        {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
      </div>
    );
  }
  return (
    <div className="aoh-ip-chart">
      {block.title ? <p className="aoh-ip-chart-title">{block.title}</p> : null}
      <div className="aoh-ip-bars">
        {block.labels.map((label, i) => (
          <div className="aoh-ip-bar-col" key={`${label}-${i}`}>
            <span className="aoh-ip-bar-val">{values[i] ?? 0}</span>
            <span className="aoh-ip-bar" style={{ height: `${Math.max(4, ((values[i] ?? 0) / max) * 100)}%`, background: palette[i % palette.length] }} />
            <span className="aoh-ip-bar-label">{label}</span>
          </div>
        ))}
      </div>
      {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
    </div>
  );
}

function OrgChartView({ block }: { block: ProfileOrgChartBlock }) {
  const nodes = block.nodes || [];
  const parentOf = (node: ProfileOrgChartBlock["nodes"][number], index: number): number => {
    if (typeof node.parentIndex === "number") return node.parentIndex;
    if (node.parentId) {
      const found = nodes.findIndex((n) => n.id === node.parentId);
      return found;
    }
    return index === 0 ? -1 : 0;
  };
  const depthOf = (index: number, guard = 0): number => {
    if (index < 0 || guard > 12) return 0;
    const p = parentOf(nodes[index], index);
    return p >= 0 && p !== index ? depthOf(p, guard + 1) + 1 : 0;
  };
  const levels: { node: ProfileOrgChartBlock["nodes"][number]; index: number }[][] = [];
  nodes.forEach((node, index) => {
    const depth = depthOf(index);
    (levels[depth] ||= []).push({ node, index });
  });
  return (
    <div className="aoh-ip-orgchart">
      {block.title ? <p className="aoh-ip-chart-title">{block.title}</p> : null}
      {levels.map((level, li) => (
        <Fragment key={li}>
          {li > 0 ? <div className="aoh-ip-org-connector" aria-hidden="true" /> : null}
          <div className="aoh-ip-org-level">
            {level.map(({ node }) => (
              <div className="aoh-ip-org-node" key={node.id}>
                <strong>{node.label}</strong>
                {node.role ? <span>{node.role}</span> : null}
              </div>
            ))}
          </div>
        </Fragment>
      ))}
      {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
    </div>
  );
}

function TableView({ block, editable, onChange }: { block: ProfileTableBlock; editable?: boolean; onChange?: (next: ProfileTableBlock) => void }) {
  const updateCell = (r: number, c: number, value: string) => {
    if (!onChange) return;
    const rows = block.rows.map((row) => [...row]);
    rows[r] = rows[r] || [];
    rows[r][c] = value;
    onChange({ ...block, rows });
  };
  const updateHeader = (c: number, value: string) => {
    if (!onChange) return;
    const headers = [...block.headers];
    headers[c] = value;
    onChange({ ...block, headers });
  };
  return (
    <div className="aoh-ip-table-wrap">
      <table className={`aoh-ip-table ${block.striped ? "is-striped" : ""}`}>
        <thead>
          <tr>
            {block.headers.map((header, c) => (
              <th key={c}>
                <Editable as="span" value={header} editable={editable} onChange={(v) => updateHeader(c, v)} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {block.headers.map((_, c) => (
                <td key={c}>
                  <Editable as="span" value={row[c] ?? ""} editable={editable} onChange={(v) => updateCell(r, c, v)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
    </div>
  );
}

function BlockView({
  block,
  pageId,
  sectionId,
  edit,
}: {
  block: ProfileBlock;
  pageId: string;
  sectionId: string;
  edit?: EditApi;
}) {
  const editable = Boolean(edit);
  const selected = edit?.selectedBlockId === block.id;
  const click = () => edit?.selectBlock?.(pageId, sectionId, block.id);
  const update = (updater: (b: ProfileBlock) => ProfileBlock) => edit?.updateBlock(pageId, sectionId, block.id, updater);
  const image = (asset: ProfileImageAsset, imageIndex?: number, extraClass = "") => {
    if (!asset.url) {
      if (!editable) return null;
      return (
        <button
          type="button"
          className={`aoh-ip-image-empty ${extraClass}`}
          onClick={(event) => { event.stopPropagation(); edit?.pickImage?.(pageId, sectionId, block.id, imageIndex); }}
        >
          + Add photograph
        </button>
      );
    }
    return (
      <figure className={`aoh-ip-figure fit-${asset.fit === "contain" ? "contain" : "cover"} ${extraClass}`}>
        <img
          src={asset.url}
          alt={asset.alt || asset.caption || ""}
          loading="lazy"
          style={{
            objectFit: asset.fit === "contain" ? "contain" : "cover",
            objectPosition: `${asset.positionX ?? 50}% ${asset.positionY ?? 50}%`,
            transform: asset.zoom && asset.zoom !== 100 ? `scale(${asset.zoom / 100})` : undefined,
          }}
        />
        {asset.caption ? (
          <figcaption>
            <Editable
              as="span"
              value={asset.caption}
              editable={editable}
              onChange={(v) => update((b) => {
                if (b.type === "image") return { ...b, caption: v };
                if (b.type === "gallery" && typeof imageIndex === "number") {
                  return { ...b, images: b.images.map((im, i) => (i === imageIndex ? { ...im, caption: v } : im)) };
                }
                return b;
              })}
            />
          </figcaption>
        ) : null}
        {editable ? (
          <button type="button" className="aoh-ip-image-edit" onClick={(event) => { event.stopPropagation(); edit?.pickImage?.(pageId, sectionId, block.id, imageIndex); }}>
            Replace photo
          </button>
        ) : null}
      </figure>
    );
  };

  switch (block.type) {
    case "heading":
      return (
        <Editable
          as={block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4"}
          className={`aoh-ip-heading level-${block.level}`}
          style={{ textAlign: block.align || "left", color: block.color || undefined }}
          value={block.text}
          editable={editable}
          onChange={(v) => update((b) => (b.type === "heading" ? { ...b, text: v } : b))}
        />
      );
    case "paragraph":
      return (
        <Editable
          as="p"
          className={`aoh-ip-para size-${block.size || "normal"} ${block.align ? `align-${block.align}` : ""} ${block.bold ? "is-bold" : ""} ${block.italic ? "is-italic" : ""}`}
          style={block.color ? { color: block.color } : undefined}
          value={block.text}
          editable={editable}
          onChange={(v) => update((b) => (b.type === "paragraph" ? { ...b, text: v } : b))}
        />
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className="aoh-ip-list">
          {block.items.map((item, i) => (
            <li key={i}>
              <Editable
                as="span"
                value={item}
                editable={editable}
                onChange={(v) => update((b) => (b.type === "list" ? { ...b, items: b.items.map((it, idx) => (idx === i ? v : it)) } : b))}
              />
            </li>
          ))}
        </Tag>
      );
    }
    case "quote":
      return (
        <blockquote className="aoh-ip-quote">
          <Editable as="p" value={block.text} editable={editable} onChange={(v) => update((b) => (b.type === "quote" ? { ...b, text: v } : b))} />
          {block.cite ? (
            <cite>
              <Editable as="span" value={block.cite} editable={editable} onChange={(v) => update((b) => (b.type === "quote" ? { ...b, cite: v } : b))} />
            </cite>
          ) : null}
        </blockquote>
      );
    case "image":
      if (!block.url && !editable) return null;
      return (
        <div className={`aoh-ip-image-block align-${block.align || "center"} ${block.rounded ? "is-rounded" : ""}`} style={{ width: `${block.widthPercent || 100}%` }}>
          {image(block)}
        </div>
      );
    case "gallery":
      if (!block.images.some((im) => im.url) && !editable) return null;
      return (
        <div className="aoh-ip-gallery-block">
          <div className={`aoh-ip-gallery cols-${block.columns || 2}`}>
            {block.images.map((asset, index) => (
              <div key={asset.id || index}>{image(asset, index)}</div>
            ))}
          </div>
          {editable ? (
            <button
              type="button"
              className="aoh-ip-inline-add"
              onClick={(event) => {
                event.stopPropagation();
                edit?.pickImage?.(pageId, sectionId, block.id, block.images.length);
              }}
            >
              + Add gallery photo
            </button>
          ) : null}
          {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
        </div>
      );
    case "table":
      return (
        <div onClick={(event) => event.stopPropagation()}>
          <TableView
            block={block}
            editable={editable}
            onChange={(next) => update(() => next)}
          />
        </div>
      );
    case "chart":
      return <ChartView block={block} />;
    case "orgchart":
      return <OrgChartView block={block} />;
    case "stats":
      return (
        <div className="aoh-ip-stats">
          <div className="aoh-ip-stats-grid">
            {block.items.map((item, i) => (
              <div className="aoh-ip-stat" key={i}>
                <Editable
                  as="strong"
                  value={item.value}
                  editable={editable}
                  onChange={(v) => update((b) => (b.type === "stats" ? { ...b, items: b.items.map((it, idx) => (idx === i ? { ...it, value: v } : it)) } : b))}
                />
                <Editable
                  as="span"
                  value={item.label}
                  editable={editable}
                  onChange={(v) => update((b) => (b.type === "stats" ? { ...b, items: b.items.map((it, idx) => (idx === i ? { ...it, label: v } : it)) } : b))}
                />
              </div>
            ))}
          </div>
          {block.caption ? <p className="aoh-ip-caption">{block.caption}</p> : null}
        </div>
      );
    case "contact":
      return (
        <dl className="aoh-ip-contact">
          {block.items.map((item, i) => (
            <div key={i} className="aoh-ip-contact-row">
              <dt>
                <Editable
                  as="span"
                  value={item.label}
                  editable={editable}
                  onChange={(v) => update((b) => (b.type === "contact" ? { ...b, items: b.items.map((it, idx) => (idx === i ? { ...it, label: v } : it)) } : b))}
                />
              </dt>
              <dd>
                <Editable
                  as="span"
                  value={item.value}
                  editable={editable}
                  onChange={(v) => update((b) => (b.type === "contact" ? { ...b, items: b.items.map((it, idx) => (idx === i ? { ...it, value: v } : it)) } : b))}
                />
              </dd>
            </div>
          ))}
        </dl>
      );
    case "divider":
      return <hr className="aoh-ip-divider" />;
    case "spacer":
      return <div style={{ height: `${block.height || 24}px` }} aria-hidden="true" />;
    default:
      return null;
  }
}

function pageDimensions(design: ProfileDesign) {
  // Widescreen 16:9 slide deck: 320 mm × 180 mm.
  const widthMm = 320;
  const heightMm = 180;
  const cqw = (mm: number) => `${((mm * 100) / widthMm).toFixed(2)}cqw`;
  const body = ((design.bodyFontSize || 10.5) * 0.3528 * 100) / widthMm;
  return { widthMm, heightMm, cqw, bodyCqw: body.toFixed(2) };
}

function pageStyle(design: ProfileDesign, page: ProfilePage): CSSProperties {
  const { cqw } = pageDimensions(design);
  const c = design.colors;
  return {
    "--ip-primary": c.primary,
    "--ip-accent": c.accent,
    "--ip-dark": c.dark,
    "--ip-ink": c.ink,
    "--ip-muted": c.muted,
    "--ip-paper": c.paper,
    "--ip-body": `${((design.bodyFontSize || 10.5) * 0.3528 * 100) / 320}cqw`,
    "--ip-hscale": String(design.headingScale || 1),
    "--ip-mt": cqw(design.margins.top),
    "--ip-mr": cqw(design.margins.right),
    "--ip-mb": cqw(design.margins.bottom),
    "--ip-ml": cqw(design.margins.left),
    "--ip-heading-font": FONT_CSS[design.headingFont] || FONT_CSS.georgia,
    "--ip-body-font": FONT_CSS[design.bodyFont] || FONT_CSS.helvetica,
    aspectRatio: "16 / 9",
    backgroundColor: page.background || design.pageBackground || c.paper,
  } as CSSProperties;
}

function CoverPage({ document, design, edit }: { document: ProfileDocument; design: ProfileDesign; edit?: EditApi }) {
  const { meta } = document;
  const editable = Boolean(edit);
  const coverImage = design.cover.backgroundImage || meta.coverImage;
  const ambassadorImage = meta.ambassadorImage?.trim() || "";
  const hasAmbassador = Boolean(ambassadorImage || meta.ambassadorName);
  const style = {
    ...pageStyle(design, { id: "cover", title: "Cover", layout: "cover", background: "", backgroundImage: "", hidden: false, sections: [] }),
    "--ip-overlay": String(Math.min(100, Math.max(0, design.cover.overlay ?? 76)) / 100),
  } as CSSProperties;
  return (
    <div className={`aoh-ip-page aoh-ip-cover style-${design.cover.style || "full"} tpl-${design.template} ${hasAmbassador ? "has-ambassador" : ""}`} style={style} data-profile-cover="true">
      {coverImage ? <div className="aoh-ip-cover-bg" style={{ backgroundImage: `url("${coverImage}")` }} aria-hidden="true" /> : null}
      <div className="aoh-ip-cover-shade" aria-hidden="true" />
      <div className="aoh-ip-cover-inner">
        <div className="aoh-ip-cover-top">
          {design.logoUrl ? <img src={design.logoUrl} alt={meta.institutionName} className="aoh-ip-cover-logo" /> : null}
          <div className="aoh-ip-cover-org">
            <Editable as="p" className="aoh-ip-cover-inst" value={meta.institutionName} editable={editable} onChange={(v) => edit?.updateMeta?.("institutionName", v)} />
            <Editable as="p" className="aoh-ip-cover-tagline" value={meta.tagline} editable={editable} onChange={(v) => edit?.updateMeta?.("tagline", v)} />
          </div>
        </div>
        <div className="aoh-ip-cover-main">
          <span className="aoh-ip-cover-rule" aria-hidden="true" />
          <Editable as="h1" className="aoh-ip-cover-title" value={meta.title} editable={editable} onChange={(v) => edit?.updateMeta?.("title", v)} />
          <Editable as="p" className="aoh-ip-cover-subtitle" value={meta.subtitle} editable={editable} onChange={(v) => edit?.updateMeta?.("subtitle", v)} />
          <Editable as="p" className="aoh-ip-cover-intro" value={meta.intro} editable={editable} onChange={(v) => edit?.updateMeta?.("intro", v)} />
        </div>
        {hasAmbassador ? (
          <figure className="aoh-ip-cover-ambassador">
            {ambassadorImage ? <img src={ambassadorImage} alt={meta.ambassadorName || "Ambassador"} /> : null}
            {meta.ambassadorName ? (
              <figcaption>
                <Editable as="strong" className="aoh-ip-cover-ambassador-name" value={meta.ambassadorName} editable={editable} onChange={(v) => edit?.updateMeta?.("ambassadorName", v)} />
                <Editable as="span" className="aoh-ip-cover-ambassador-title" value={meta.ambassadorTitle || ""} editable={editable} onChange={(v) => edit?.updateMeta?.("ambassadorTitle", v)} placeholder="Ambassador for AFRICA OF HOPE, INC." />
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        <div className="aoh-ip-cover-bottom">
          <span>{meta.edition}</span>
          <span>{meta.website}</span>
          <span>{meta.address}</span>
        </div>
      </div>
      {editable && edit ? (
        <button
          type="button"
          className="aoh-ip-cover-photo-edit"
          onClick={(event) => { event.stopPropagation(); edit.updateMeta?.("coverImage", prompt("Paste a cover image URL, or set it in Media Library and Branding & Design.", meta.coverImage) ?? meta.coverImage); }}
        >
          {coverImage ? "Change cover background" : "Add cover background"}
        </button>
      ) : null}
    </div>
  );
}

export default function ProfileDocumentView({
  document,
  design,
  settings,
  editable,
  includeTocPage = true,
  hideCover = false,
  className = "",
  id,
}: ProfileDocumentViewProps) {
  const { pages } = document;
  const visiblePages = useMemo(
    () => pages.filter((page) => !page.hidden && page.layout !== "cover" && (page.sections.some((s) => s.visible) || Boolean(editable))),
    [pages, editable],
  );
  const coverPage = hideCover ? undefined : pages.find((p) => p.layout === "cover");
  const showToc = includeTocPage && (settings?.includeToc ?? true) && visiblePages.length > 0;
  const contentPages = visiblePages;
  const totalPages = 1 + (showToc ? 1 : 0) + contentPages.length;
  const headerVisible = design.showHeader && (settings?.includeHeaderFooter ?? true);
  const footerVisible = design.showFooter && (settings?.includeHeaderFooter ?? true);
  const pageNumbers = design.showPageNumbers && (settings?.includePageNumbers ?? true);

  return (
    <div id={id} className={`aoh-ip-doc tpl-${design.template} orient-landscape ${className}`} style={{ "--ip-primary": design.colors.primary, "--ip-accent": design.colors.accent } as CSSProperties}>
      <style>{PROFILE_VIEW_CSS}</style>
      {coverPage ? <CoverPage document={document} design={design} edit={editable} /> : null}

      {showToc ? (
        <div className={`aoh-ip-page aoh-ip-toc-page tpl-${design.template}`} style={pageStyle(design, { id: "toc", title: "Contents", layout: "standard", background: "", backgroundImage: "", hidden: false, sections: [] })}>
          <div className="aoh-ip-page-chrome-header">
            <span>{design.headerText}</span>
          </div>
          <div className="aoh-ip-page-content">
            <h2 className="aoh-ip-section-title">Table of Contents</h2>
            <ol className="aoh-ip-toc-list">
              {contentPages.map((page, index) => (
                <li key={page.id}>
                  <a href={`#profile-page-${page.id}`}>
                    <span>{page.sections.filter((s) => s.visible).map((s) => s.title).join(" · ") || page.title}</span>
                    <span className="dots" aria-hidden="true" />
                    <span>{index + 3}</span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
          <div className="aoh-ip-page-chrome-footer">
            <span>{footerVisible ? design.footerText : ""}</span>
            {pageNumbers ? <span>2</span> : null}
          </div>
        </div>
      ) : null}

      {contentPages.map((page, pageIndex) => {
        const style = pageStyle(design, page);
        const appPageNumber = pageIndex + (showToc ? 3 : 2);
        const showHead = headerVisible && page.showHeader !== false;
        const showFoot = footerVisible && page.showFooter !== false;
        return (
          <article
            key={page.id}
            id={`profile-page-${page.id}`}
            className={`aoh-ip-page layout-${page.layout} tpl-${design.template}`}
            style={style}
            data-page-id={page.id}
          >
            {page.backgroundImage ? <div className="aoh-ip-page-bg" style={{ backgroundImage: `url("${page.backgroundImage}")` }} aria-hidden="true" /> : null}
            {showHead ? (
              <div className="aoh-ip-page-chrome-header">
                {design.logoUrl ? <img src={design.logoUrl} alt="" /> : null}
                <span>{design.headerText}</span>
              </div>
            ) : null}
            <div className="aoh-ip-page-content">
              {page.sections
                .filter((section) => section.visible || Boolean(editable))
                .map((section, sIndex) => (
                  <section key={section.id} className={`aoh-ip-section ${section.visible ? "" : "is-hidden"}`}>
                    {sIndex === 0 && section.key !== "cover" ? (
                      <div className="aoh-ip-section-head">
                        <span className="aoh-ip-section-kicker">{String(pageIndex + 1).padStart(2, "0")}</span>
                        <Editable
                          as="h2"
                          className="aoh-ip-section-title"
                          value={section.title}
                          editable={Boolean(editable)}
                          onChange={(v) => editable?.updateSectionTitle?.(page.id, section.id, v)}
                        />
                        {section.subtitle ? <p className="aoh-ip-section-sub">{section.subtitle}</p> : null}
                      </div>
                    ) : null}
                    {wordGrid(section, page, editable, Boolean(editable))}
                  </section>
                ))}
              {!page.sections.length && editable ? (
                <p className="aoh-ip-empty">This page has no sections. Add a section in the Content Editor.</p>
              ) : null}
            </div>
            {showFoot || pageNumbers ? (
              <div className="aoh-ip-page-chrome-footer">
                <span>{showFoot ? design.footerText : ""}</span>
                {pageNumbers ? <span>{appPageNumber} / {totalPages}</span> : null}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function wordGrid(section: ProfileSection, page: ProfilePage, edit: EditApi | undefined, editable: boolean) {
  return (
    <div className={`aoh-ip-blocks layout-${page.layout}`}>
      {section.blocks.map((block) => {
        const selected = edit?.selectedBlockId === block.id;
        return (
          <div
            key={block.id}
            className={`aoh-ip-block block-${block.type} ${selected ? "is-selected" : ""}`}
            data-block-id={block.id}
            onClick={(event) => { event.stopPropagation(); edit?.selectBlock?.(page.id, section.id, block.id); }}
          >
            <BlockView block={block} pageId={page.id} sectionId={section.id} edit={edit} />
            {editable && block.type !== "paragraph" && block.type !== "heading" && block.type !== "table" && edit ? (
              <span className="aoh-ip-block-tag">{block.type}</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Print-ready stylesheet also used by the print window. */
export const PROFILE_VIEW_CSS = `
.aoh-ip-doc{display:flex;flex-direction:column;gap:22px;align-items:center;width:100%;}
.aoh-ip-page{position:relative;width:100%;max-width:1120px;container-type:inline-size;overflow:hidden;color:var(--ip-ink);
  background:var(--ip-paper);box-shadow:0 18px 50px -30px rgba(2,44,34,.45);font-family:var(--ip-body-font);line-height:1.48;}
.aoh-ip-doc .aoh-ip-page:hover{transform:none !important;box-shadow:0 18px 50px -30px rgba(2,44,34,.45) !important;}
.aoh-ip-doc .aoh-ip-page img{transform:none !important;scale:none !important;transition:none !important;}
.aoh-ip-page > *{font-size:var(--ip-body);}
.aoh-ip-page-bg,.aoh-ip-cover-bg{position:absolute;inset:0;background-size:cover;background-position:center;pointer-events:none;}
.aoh-ip-page-bg{opacity:.16;}
.aoh-ip-page-content{position:relative;z-index:2;height:100%;padding:calc(var(--ip-mt) + 2.6cqw) var(--ip-mr) calc(var(--ip-mb) + 2.8cqw) var(--ip-ml);display:flex;flex-direction:column;gap:1.2cqw;overflow:hidden;}
.aoh-ip-page-chrome-header,.aoh-ip-page-chrome-footer{position:absolute;left:var(--ip-ml);right:var(--ip-mr);z-index:3;display:flex;align-items:center;justify-content:space-between;gap:1cqw;
  font-family:var(--ip-body-font);font-size:.68em;letter-spacing:.08em;text-transform:uppercase;color:var(--ip-muted);}
.aoh-ip-page-chrome-header{top:2.1cqw;}
.aoh-ip-page-chrome-footer{bottom:2.1cqw;border-top:.08cqw solid color-mix(in srgb,var(--ip-primary) 25%,transparent);padding-top:.8cqw;}
.aoh-ip-page-chrome-header img{height:2.2em;width:auto;object-fit:contain;}
.aoh-ip-page-chrome-header span:only-child{flex:1;text-align:left;}

.aoh-ip-section-head{margin-bottom:.65cqw;}
.aoh-ip-section-kicker{display:inline-block;font-family:var(--ip-body-font);font-weight:800;font-size:.8em;letter-spacing:.16em;color:var(--ip-accent);
  border-bottom:.12cqw solid var(--ip-accent);padding-bottom:.3cqw;margin-bottom:.6cqw;text-transform:uppercase;}
.aoh-ip-section-title{font-family:var(--ip-heading-font) !important;font-size:2.35em;line-height:1.1;font-weight:700;color:var(--ip-primary);margin:0;}
.aoh-ip-section-sub{margin:.6cqw 0 0;color:var(--ip-muted);font-size:1em;}
.tpl-editorial .aoh-ip-section-title{font-size:2.7em;letter-spacing:-.01em;color:var(--ip-dark);}
.tpl-editorial .aoh-ip-section-kicker{color:var(--ip-primary);border-color:var(--ip-primary);}
.tpl-annual .aoh-ip-section-head{border-left:.5cqw solid var(--ip-primary);padding-left:1.2cqw;}
.tpl-annual .aoh-ip-section-kicker{border:0;padding:0;}
.tpl-modern .aoh-ip-section-title{font-family:var(--ip-body-font) !important;font-weight:800;letter-spacing:-.02em;text-transform:uppercase;}
.tpl-modern .aoh-ip-section-kicker{background:var(--ip-primary);color:#fff;border:0;padding:.35cqw .7cqw;border-radius:.3cqw;}
.tpl-education .aoh-ip-section-head{text-align:center;border-bottom:.12cqw solid color-mix(in srgb,var(--ip-accent) 60%,transparent);padding-bottom:1cqw;}
.tpl-education .aoh-ip-section-kicker{border:0;margin:0 auto .4cqw;display:block;}

.aoh-ip-blocks{display:flex;flex-direction:column;gap:1cqw;}
.aoh-ip-blocks.layout-split{display:grid;grid-template-columns:1.06fr .94fr;gap:2.6cqw;align-items:start;}
.aoh-ip-blocks.layout-split .aoh-ip-block:first-child{grid-column:1;}
.aoh-ip-blocks.layout-split .block-image{grid-column:2;grid-row:1 / span 6;align-self:start;width:100% !important;}
.aoh-ip-blocks.layout-split .aoh-ip-figure img{height:30.5cqw;}
.aoh-ip-blocks.layout-feature{display:grid;grid-template-columns:1fr;gap:1.4cqw;}
.aoh-ip-blocks.layout-stat .aoh-ip-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr));}
.aoh-ip-heading{font-family:var(--ip-heading-font) !important;color:var(--ip-primary);line-height:1.22;margin:.6cqw 0 0;font-weight:700;}
.aoh-ip-heading.level-1{font-size:1.65em;}
.aoh-ip-heading.level-2{font-size:1.35em;}
.aoh-ip-heading.level-3{font-size:1.12em;}
.aoh-ip-para{margin:0;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;}
.aoh-ip-para.size-small{font-size:.88em;color:var(--ip-muted);}
.aoh-ip-para.size-large{font-size:1.16em;}
.aoh-ip-para.align-center{text-align:center;}
.aoh-ip-para.align-right{text-align:right;}
.aoh-ip-para.align-justify{text-align:justify;}
.aoh-ip-para.is-bold{font-weight:700;}
.aoh-ip-para.is-italic{font-style:italic;}
.aoh-ip-link{color:var(--ip-primary);text-decoration:underline;text-underline-offset:.15em;}
.aoh-ip-list{margin:0;padding-left:1.35em;list-style:disc;display:flex;flex-direction:column;gap:.45cqw;}
ol.aoh-ip-list{list-style:decimal;}
.aoh-ip-list li{line-height:1.48;padding-left:.15em;}
.aoh-ip-list li::marker{color:var(--ip-primary);font-weight:700;}
.aoh-ip-quote{margin:.4cqw 0;padding:1.1cqw 1.5cqw;border-left:.4cqw solid var(--ip-accent);background:color-mix(in srgb,var(--ip-primary) 7%,transparent);border-radius:0 .5cqw .5cqw 0;}
.aoh-ip-quote p{margin:0;font-family:var(--ip-heading-font);font-style:italic;font-size:1.2em;color:var(--ip-dark);line-height:1.4;white-space:pre-wrap;}
.aoh-ip-quote cite{display:block;margin-top:.5cqw;font-family:var(--ip-body-font);font-style:normal;font-size:.82em;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ip-primary);}

.aoh-ip-image-block{margin:0 auto;}
.aoh-ip-image-block.align-left{margin-left:0;}
.aoh-ip-image-block.align-right{margin-right:0;}
.aoh-ip-figure{position:relative;margin:0;display:flex;flex-direction:column;gap:.45cqw;}
.aoh-ip-figure img{display:block;width:100%;height:34cqw;object-fit:cover;border-radius:.5cqw;background:#e8efea;}
.aoh-ip-figure.fit-contain img{object-fit:contain;background:#ffffff;padding:1.4cqw;height:25cqw;border:.08cqw solid color-mix(in srgb,var(--ip-primary) 15%,transparent);}
.is-rounded .aoh-ip-figure img{border-radius:1.2cqw;}
.aoh-ip-figure figcaption{font-size:.78em;color:var(--ip-muted);text-align:center;line-height:1.35;}
.aoh-ip-image-edit{position:absolute;top:.6cqw;right:.6cqw;border:0;border-radius:.4cqw;background:rgba(4,38,22,.82);color:#fff;font-size:.72em;padding:.35cqw .65cqw;cursor:pointer;opacity:0;transition:opacity .15s;}
.aoh-ip-figure:hover .aoh-ip-image-edit,.is-selected .aoh-ip-image-edit{opacity:1;}
.aoh-ip-image-empty{width:100%;min-height:16cqw;border:.16cqw dashed color-mix(in srgb,var(--ip-primary) 45%,transparent);border-radius:.7cqw;background:color-mix(in srgb,var(--ip-primary) 5%,transparent);
  color:var(--ip-primary);font-family:var(--ip-body-font);font-size:.9em;font-weight:700;cursor:pointer;}
.aoh-ip-gallery{display:grid;gap:.9cqw;}
.aoh-ip-gallery.cols-2{grid-template-columns:repeat(2,minmax(0,1fr));}
.aoh-ip-gallery.cols-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.aoh-ip-gallery .aoh-ip-figure img{height:20cqw;}
.aoh-ip-inline-add{margin-top:.5cqw;border:.12cqw dashed var(--ip-primary);background:transparent;color:var(--ip-primary);border-radius:.4cqw;font-size:.8em;padding:.35cqw .8cqw;cursor:pointer;}

.aoh-ip-table-wrap{overflow:hidden;border-radius:.5cqw;border:.08cqw solid color-mix(in srgb,var(--ip-primary) 22%,transparent);}
.aoh-ip-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:.86em;line-height:1.38;}
.aoh-ip-table th{background:var(--ip-primary);color:#fff;text-align:left;padding:.55cqw .8cqw;font-family:var(--ip-body-font);font-size:.82em;letter-spacing:.05em;text-transform:uppercase;}
.aoh-ip-table td{padding:.45cqw .8cqw;vertical-align:top;border-top:.07cqw solid color-mix(in srgb,var(--ip-primary) 14%,transparent);}
.aoh-ip-table.is-striped tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--ip-primary) 5%,transparent);}
.aoh-ip-table th:first-child{width:32%;}
.aoh-ip-caption{margin:.45cqw 0 0;font-size:.76em;color:var(--ip-muted);line-height:1.35;}
.aoh-ip-chart{margin:.3cqw 0;}
.aoh-ip-chart-title{margin:0 0 .7cqw;font-weight:700;font-size:.92em;color:var(--ip-dark);}
.aoh-ip-bars{display:flex;align-items:flex-end;gap:1.2cqw;height:18cqw;padding:.8cqw 1cqw 0;border-bottom:.1cqw solid color-mix(in srgb,var(--ip-muted) 35%,transparent);}
.aoh-ip-bar-col{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:.35cqw;}
.aoh-ip-bar{width:70%;max-width:5cqw;border-radius:.35cqw .35cqw 0 0;min-height:.4cqw;}
.aoh-ip-bar-val{font-size:.72em;font-weight:700;color:var(--ip-dark);}
.aoh-ip-bar-label{font-size:.72em;color:var(--ip-muted);text-align:center;line-height:1.2;overflow-wrap:normal;word-break:normal;}
.aoh-ip-line-svg{width:100%;height:auto;display:block;}
.aoh-ip-pie-row{display:flex;align-items:center;gap:2cqw;flex-wrap:wrap;}
.aoh-ip-pie{width:18cqw;height:18cqw;border-radius:50%;flex:none;}
.aoh-ip-pie.is-donut{position:relative;}
.aoh-ip-pie.is-donut::after{content:"";position:absolute;inset:26%;border-radius:50%;background:var(--ip-paper);}
.aoh-ip-legend{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.45cqw;font-size:.82em;}
.aoh-ip-legend li{display:flex;align-items:center;gap:.5cqw;}
.aoh-ip-legend .swatch{width:.9em;height:.9em;border-radius:.2em;flex:none;}
.aoh-ip-orgchart{display:flex;flex-direction:column;align-items:center;gap:.22cqw;}
.aoh-ip-org-level{display:flex;justify-content:center;gap:1.2cqw;flex-wrap:wrap;width:100%;}
.aoh-ip-org-node{flex:1 1 14cqw;max-width:24cqw;min-width:12cqw;background:color-mix(in srgb,var(--ip-primary) 8%,#fff);border:.1cqw solid color-mix(in srgb,var(--ip-primary) 30%,transparent);
  border-top:.35cqw solid var(--ip-primary);border-radius:.5cqw;padding:.55cqw .75cqw;text-align:center;display:flex;flex-direction:column;gap:.2cqw;}
.aoh-ip-org-node strong{font-size:.82em;color:var(--ip-dark);line-height:1.22;}
.aoh-ip-org-node span{font-size:.68em;color:var(--ip-muted);line-height:1.22;}
.aoh-ip-org-connector{width:.1cqw;height:.75cqw;background:color-mix(in srgb,var(--ip-primary) 45%,transparent);}
.aoh-ip-stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1cqw;}
.aoh-ip-stat{background:color-mix(in srgb,var(--ip-primary) 7%,transparent);border:.08cqw solid color-mix(in srgb,var(--ip-primary) 20%,transparent);border-radius:.5cqw;padding:.9cqw .8cqw;text-align:center;display:flex;flex-direction:column;gap:.25cqw;}
.aoh-ip-stat strong{font-family:var(--ip-heading-font);font-size:1.45em;color:var(--ip-primary);line-height:1.1;}
.aoh-ip-stat span{font-size:.72em;color:var(--ip-muted);line-height:1.3;}
.aoh-ip-contact{margin:0;display:flex;flex-direction:column;gap:.7cqw;}
.aoh-ip-contact-row{display:grid;grid-template-columns:minmax(8cqw,28%) 1fr;gap:1cqw;padding-bottom:.6cqw;border-bottom:.07cqw solid color-mix(in srgb,var(--ip-primary) 16%,transparent);}
.aoh-ip-contact dt{font-weight:700;color:var(--ip-primary);font-size:.86em;text-transform:uppercase;letter-spacing:.05em;}
.aoh-ip-contact dd{margin:0;font-size:.95em;overflow-wrap:anywhere;}
.aoh-ip-divider{border:0;border-top:.12cqw solid color-mix(in srgb,var(--ip-accent) 65%,transparent);margin:.6cqw 0;}
.aoh-ip-empty{padding:2cqw;border:.14cqw dashed color-mix(in srgb,var(--ip-primary) 35%,transparent);border-radius:.6cqw;color:var(--ip-muted);text-align:center;}

.aoh-ip-editable{outline:none;border-radius:.25cqw;cursor:text;transition:box-shadow .12s,background .12s;}
.aoh-ip-editable:hover{box-shadow:0 0 0 .08cqw color-mix(in srgb,var(--ip-accent) 70%,transparent);}
.aoh-ip-editable:focus{box-shadow:0 0 0 .16cqw var(--ip-accent);background:color-mix(in srgb,var(--ip-accent) 8%,transparent);}
.aoh-ip-editable:empty::before{content:attr(data-placeholder);color:var(--ip-muted);}
.aoh-ip-block{position:relative;border-radius:.4cqw;}
.aoh-ip-doc .aoh-ip-block.is-selected{outline:.16cqw dashed var(--ip-accent);outline-offset:.35cqw;}
.aoh-ip-block-tag{position:absolute;top:-.4cqw;right:0;transform:translateY(-100%);background:var(--ip-primary);color:#fff;font-family:var(--ip-body-font);font-size:.58em;font-weight:700;text-transform:uppercase;letter-spacing:.06em;padding:.15cqw .45cqw;border-radius:.3cqw;pointer-events:none;}
.aoh-ip-section.is-hidden{opacity:.5;outline:.12cqw dashed #b91c1c;padding:.6cqw;border-radius:.4cqw;}

/* Cover */
.aoh-ip-cover{background:var(--ip-dark);color:#fff;}
.aoh-ip-cover-bg{background-size:cover;background-position:center;}
.aoh-ip-cover-shade{position:absolute;inset:0;background:linear-gradient(125deg,color-mix(in srgb,var(--ip-dark) 94%,transparent),color-mix(in srgb,var(--ip-primary) 68%,transparent));opacity:var(--ip-overlay,.76);}
.aoh-ip-cover-inner{position:relative;z-index:2;height:100%;padding:5.2cqw 6cqw;display:flex;flex-direction:column;justify-content:space-between;}
.aoh-ip-cover.style-framed .aoh-ip-cover-inner::before{content:"";position:absolute;inset:3.2cqw;border:.12cqw solid color-mix(in srgb,var(--ip-accent) 80%,transparent);pointer-events:none;}
.aoh-ip-cover-top{display:flex;align-items:center;gap:1.6cqw;}
.aoh-ip-doc .aoh-ip-cover-logo{height:6.5cqw;width:auto;max-width:17cqw;object-fit:contain;background:rgba(255,255,255,.95);padding:.5cqw;border-radius:.6cqw;}
.aoh-ip-cover-org p{margin:0;}
.aoh-ip-cover-inst{font-family:var(--ip-body-font);font-weight:800;font-size:1.35em;letter-spacing:.09em;text-transform:uppercase;color:#fff;}
.aoh-ip-cover-tagline{font-family:var(--ip-heading-font);font-style:italic;font-size:.95em;color:#f5e6b8;margin-top:.25em !important;}
.aoh-ip-cover-main{margin-top:auto;margin-bottom:auto;max-width:78%;}
.aoh-ip-cover-rule{display:block;width:16%;height:.45cqw;background:var(--ip-accent);margin-bottom:1.8cqw;border-radius:1cqw;}
.aoh-ip-cover-title{font-family:var(--ip-heading-font) !important;font-size:4.1em;line-height:1.02;margin:0;color:#fff;font-weight:700;letter-spacing:-.01em;}
.tpl-editorial .aoh-ip-cover-title{font-size:4.7em;}
.tpl-modern .aoh-ip-cover-title{font-family:var(--ip-body-font) !important;text-transform:uppercase;font-weight:800;letter-spacing:-.03em;}
.aoh-ip-cover-subtitle{margin:1.1cqw 0 0;font-size:1.22em;color:#f5e6b8;font-family:var(--ip-heading-font);font-style:italic;}
.aoh-ip-cover-intro{margin:1.1cqw 0 0;font-size:.92em;line-height:1.5;color:rgba(255,255,255,.88);max-width:88%;}
.aoh-ip-cover-bottom{display:flex;flex-wrap:wrap;gap:.8cqw 2cqw;font-size:.72em;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.8);border-top:.08cqw solid rgba(255,255,255,.25);padding-top:1.2cqw;}
.aoh-ip-cover-main{position:relative;z-index:2;}
.aoh-ip-cover.has-ambassador .aoh-ip-cover-main{max-width:62%;}
.aoh-ip-cover-ambassador{position:absolute;z-index:3;right:5.5cqw;bottom:12cqw;width:19%;margin:0;text-align:center;}
.aoh-ip-doc.orient-landscape .aoh-ip-cover-main{max-width:62%;}
.aoh-ip-doc.orient-landscape .aoh-ip-cover-ambassador{width:19%;right:5.5cqw;bottom:12cqw;}
.aoh-ip-cover-ambassador img{display:block;width:100%;aspect-ratio:3/4;object-fit:cover;object-position:50% 18%;border-radius:1.2cqw;border:.28cqw solid var(--ip-accent);background:#d7dce0;box-shadow:0 1.2cqw 2.6cqw rgba(0,0,0,.35);}
.aoh-ip-cover-ambassador figcaption{margin-top:.8cqw;padding:.7cqw .6cqw;border-radius:.6cqw;background:rgba(6,18,12,.78);border:.06cqw solid rgba(255,255,255,.18);}
.aoh-ip-cover-ambassador-name{display:block;font-family:var(--ip-heading-font);font-size:.92em;line-height:1.2;color:#fff;font-weight:700;}
.aoh-ip-cover-ambassador-title{display:block;margin-top:.2cqw;font-family:var(--ip-body-font);font-size:.62em;line-height:1.35;letter-spacing:.04em;text-transform:uppercase;color:#f5e6b8;}
.aoh-ip-cover-photo-edit{position:absolute;z-index:5;bottom:2.5cqw;right:2.5cqw;border:0;border-radius:.5cqw;background:rgba(255,255,255,.92);color:#0b2417;font-size:.75em;font-weight:700;padding:.5cqw .9cqw;cursor:pointer;}

/* Generated TOC page on screen */
.aoh-ip-toc-list{list-style:none;margin:1cqw 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65cqw 2.4cqw;counter-reset:toc;}
.aoh-ip-toc-list li{counter-increment:toc;font-size:.96em;}
.aoh-ip-toc-list a{display:flex;align-items:baseline;gap:.7cqw;color:var(--ip-ink);text-decoration:none;}
.aoh-ip-toc-list a::before{content:counter(toc,decimal-leading-zero);font-weight:800;color:var(--ip-accent);font-size:.82em;}
.aoh-ip-toc-list .dots{flex:1;border-bottom:.08cqw dotted color-mix(in srgb,var(--ip-muted) 55%,transparent);}
.aoh-ip-toc-list a:hover span:first-of-type{color:var(--ip-primary);}

@media (max-width:640px){
  .aoh-ip-doc{gap:14px;}
}
@media print{
  @page{size:320mm 180mm landscape;margin:0;}
  .aoh-ip-doc{gap:0;}
  .aoh-ip-page{box-shadow:none !important;max-width:none !important;width:320mm;height:180mm;break-after:page;page-break-after:always;}
  .aoh-ip-doc.orient-landscape .aoh-ip-page{width:320mm;height:180mm;}
  .aoh-ip-page:last-child{break-after:auto;page-break-after:auto;}
  .aoh-ip-image-edit,.aoh-ip-inline-add,.aoh-ip-cover-photo-edit,.aoh-ip-block-tag{display:none !important;}
  .aoh-ip-block.is-selected{outline:0 !important;}
}
`;

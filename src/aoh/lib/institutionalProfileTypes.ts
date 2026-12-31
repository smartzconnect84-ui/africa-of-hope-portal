/** Data model for the editable Institutional Profile builder. Everything in the
 * profile document is data (stored in Supabase), never hardcoded in components. */

export type ProfileOrientation = "portrait" | "landscape";

export type ProfileTemplateId = "corporate" | "editorial" | "annual" | "modern" | "education";

export type ProfileFontId = "georgia" | "times" | "helvetica" | "trebuchet" | "garamond";

export type ProfilePageLayout =
  | "cover"
  | "standard"
  | "split"
  | "feature"
  | "gallery"
  | "stat"
  | "closing";

export interface ProfileColors {
  primary: string;
  accent: string;
  dark: string;
  ink: string;
  paper: string;
  muted: string;
}

export interface ProfileMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ProfileDesign {
  template: ProfileTemplateId;
  orientation: ProfileOrientation;
  colors: ProfileColors;
  headingFont: ProfileFontId;
  bodyFont: ProfileFontId;
  bodyFontSize: number;
  headingScale: number;
  margins: ProfileMargins;
  logoUrl: string;
  headerText: string;
  footerText: string;
  showHeader: boolean;
  showFooter: boolean;
  showPageNumbers: boolean;
  pageBackground: string;
  cover: {
    backgroundImage: string;
    overlay: number;
    style: "full" | "framed" | "minimal";
  };
}

export interface ProfileExportSettings {
  fileName: string;
  includeToc: boolean;
  includePageNumbers: boolean;
  includeHeaderFooter: boolean;
  includeCover: boolean;
}

export interface ProfileImageAsset {
  id: string;
  url: string;
  alt: string;
  caption: string;
  description?: string;
  fit?: "cover" | "contain";
  positionX?: number;
  positionY?: number;
  zoom?: number;
}

export interface ProfileParagraphBlock {
  id: string;
  type: "paragraph";
  text: string;
  align?: "left" | "center" | "right" | "justify";
  size?: "small" | "normal" | "large";
  color?: string;
  bold?: boolean;
  italic?: boolean;
  linkUrl?: string;
}

export interface ProfileHeadingBlock {
  id: string;
  type: "heading";
  text: string;
  level: 1 | 2 | 3;
  align?: "left" | "center" | "right";
  color?: string;
}

export interface ProfileListBlock {
  id: string;
  type: "list";
  ordered: boolean;
  items: string[];
}

export interface ProfileQuoteBlock {
  id: string;
  type: "quote";
  text: string;
  cite?: string;
}

export interface ProfileImageBlock extends ProfileImageAsset {
  type: "image";
  widthPercent: number;
  align: "left" | "center" | "right";
  rounded?: boolean;
}

export interface ProfileGalleryBlock {
  id: string;
  type: "gallery";
  columns: 2 | 3;
  images: ProfileImageAsset[];
  caption?: string;
}

export interface ProfileTableBlock {
  id: string;
  type: "table";
  headers: string[];
  rows: string[][];
  caption?: string;
  striped?: boolean;
}

export interface ProfileChartBlock {
  id: string;
  type: "chart";
  chartType: "bar" | "line" | "pie" | "donut";
  title: string;
  labels: string[];
  values: number[];
  caption?: string;
}

export interface ProfileOrgNode {
  id: string;
  label: string;
  role: string;
  parentId?: string;
  /** Index of the parent node in the same list; used when parentId is absent. */
  parentIndex?: number;
}

export interface ProfileOrgChartBlock {
  id: string;
  type: "orgchart";
  title: string;
  nodes: ProfileOrgNode[];
  caption?: string;
}

export interface ProfileStatsBlock {
  id: string;
  type: "stats";
  items: { label: string; value: string }[];
  caption?: string;
}

export interface ProfileContactBlock {
  id: string;
  type: "contact";
  items: { label: string; value: string }[];
}

export interface ProfileDividerBlock {
  id: string;
  type: "divider";
}

export interface ProfileSpacerBlock {
  id: string;
  type: "spacer";
  height: number;
}

export type ProfileBlock =
  | ProfileParagraphBlock
  | ProfileHeadingBlock
  | ProfileListBlock
  | ProfileQuoteBlock
  | ProfileImageBlock
  | ProfileGalleryBlock
  | ProfileTableBlock
  | ProfileChartBlock
  | ProfileOrgChartBlock
  | ProfileStatsBlock
  | ProfileContactBlock
  | ProfileDividerBlock
  | ProfileSpacerBlock;

export type ProfileBlockType = ProfileBlock["type"];

export interface ProfileSection {
  id: string;
  key: string;
  title: string;
  subtitle?: string;
  visible: boolean;
  blocks: ProfileBlock[];
}

export interface ProfilePage {
  id: string;
  title: string;
  layout: ProfilePageLayout;
  background: string;
  backgroundImage: string;
  hidden: boolean;
  showHeader?: boolean;
  showFooter?: boolean;
  sections: ProfileSection[];
}

export interface ProfileMeta {
  institutionName: string;
  title: string;
  subtitle: string;
  intro: string;
  tagline: string;
  edition: string;
  preparedBy: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  coverImage: string;
  ambassadorName?: string;
  ambassadorTitle?: string;
  ambassadorImage?: string;
}

export interface ProfileDocument {
  meta: ProfileMeta;
  pages: ProfilePage[];
}

export interface InstitutionalProfileRow {
  id: string;
  slug: string;
  title: string;
  status: "draft" | "pending_approval" | "published" | "unpublished";
  approval_required: boolean;
  document: ProfileDocument;
  design: ProfileDesign;
  settings: ProfileExportSettings;
  has_unpublished_changes: boolean;
  published_version_id: string | null;
  published_at: string | null;
  submitted_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InstitutionalProfileVersionRow {
  id: string;
  profile_id: string;
  slug: string;
  version_number: number;
  title: string;
  document: ProfileDocument;
  design: ProfileDesign;
  settings: ProfileExportSettings;
  label: string;
  is_current: boolean;
  published_at: string;
  published_by: string | null;
  published_by_name: string;
  created_at: string;
}

export interface InstitutionalProfileMediaRow {
  id: string;
  profile_id: string | null;
  url: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  width: number;
  height: number;
  category: string;
  title: string;
  alt_text: string;
  caption: string;
  description: string;
  focal_x: number;
  focal_y: number;
  zoom: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InstitutionalProfileHistoryRow {
  id: string;
  profile_id: string | null;
  action: string;
  version_number: number | null;
  actor_id: string | null;
  actor_name: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface InstitutionalProfileExportRow {
  id: string;
  profile_id: string | null;
  version_number: number | null;
  format: "pdf" | "docx";
  file_name: string;
  size_bytes: number;
  source: "admin" | "public";
  actor_id: string | null;
  actor_name: string;
  created_at: string;
}

export interface ProfileDataBundle {
  profileId?: string;
  title: string;
  document: ProfileDocument;
  design: ProfileDesign;
  settings: ProfileExportSettings;
}

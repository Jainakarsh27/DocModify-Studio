export type DocType = "pdf" | "docx" | "xlsx" | "pptx" | "image";

export type ToolId =
  | "hub"
  | "ai-edit"
  | "ai-edit-word"
  | "ai-edit-excel"
  | "ai-edit-ppt"
  | "merge-pdf"
  | "split-pdf"
  | "compress-pdf"
  | "pdf-to-word"
  | "word-to-pdf"
  | "compare-pdf";

export interface StyleBadge {
  font: string;
  size: number;
  color: string;
  bold?: boolean;
  italic?: boolean;
}

export interface PdfLineSpan {
  text: string;
  font: string;
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
}

export interface PdfPageInfo {
  page: number;
  width: number;
  height: number;
  text: string;
  lines: {
    text: string;
    bbox?: number[];
    spans: PdfLineSpan[];
  }[];
}

export interface DocxRun {
  text: string;
  font: string;
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface DocxParagraphBlock {
  type: "paragraph";
  text: string;
  align: "left" | "center" | "right" | "justify";
  style_name: string;
  runs: DocxRun[];
}

export interface DocxTableBlock {
  type: "table";
  rows: DocxParagraphBlock[][][];
}

export interface XlsxCell {
  coord: string;
  value: string;
  bold: boolean;
  color: string;
  bg: string | null;
}

export interface XlsxSheet {
  name: string;
  rows: XlsxCell[][];
}

export interface PptxSlide {
  slide: number;
  items: {
    text: string;
    runs: {
      text: string;
      font: string;
      size: number;
      color: string;
      bold: boolean;
      italic: boolean;
    }[];
  }[];
}

export interface EmbeddedPdfImage {
  xref: number;
  page: number;
  width: number;
  height: number;
  bbox: number[];
  ocr_text?: string;
  thumbnail_url?: string | null;
}

export interface DocPreview {
  doc_type: DocType;
  styles_detected: StyleBadge[];
  text_preview: string;
  page_count?: number;
  image_urls?: string[];
  original_image_urls?: string[];
  pages?: PdfPageInfo[];
  embedded_images?: EmbeddedPdfImage[];
  lines?: {
    text: string;
    color: string;
    bold: boolean;
    font_px: number;
  }[];
  paragraph_count?: number;
  table_count?: number;
  blocks?: (DocxParagraphBlock | DocxTableBlock)[];
  sheet_count?: number;
  sheets?: XlsxSheet[];
  slide_count?: number;
  slides?: PptxSlide[];
}

export interface DocumentHistoryEntry {
  version: number;
  instruction: string;
  planner: string;
  changes: AppliedChange[];
}

export interface DocumentSession {
  doc_id: string;
  file_name: string;
  doc_type: DocType;
  version: number;
  max_version?: number;
  can_undo?: boolean;
  can_redo?: boolean;
  preview: DocPreview;
  download_url: string;
  original_download_url?: string;
  history?: DocumentHistoryEntry[];
}

export interface AppliedChange {
  op: string;
  target: string;
  replacement: string;
  locations: number;
  preserved_style: string;
  note?: string;
}

export interface EditResponse {
  doc_id: string;
  file_name: string;
  doc_type: DocType;
  version: number;
  max_version: number;
  can_undo: boolean;
  can_redo: boolean;
  planner_used: string;
  summary: string;
  changes: AppliedChange[];
  preview: DocPreview;
  download_url: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  provider: "local" | "google";
  role?: "owner" | "user";
  is_admin?: boolean;
  avatar_url?: string | null;
  login_count?: number;
  last_login_at?: number | null;
  created_at?: number;
}

export interface AdminToolUsage {
  action: string;
  count: number;
}

export interface AdminUserRecord extends UserProfile {
  is_gmail: boolean;
  doc_count: number;
  edit_count: number;
  template_count: number;
  tools_used: AdminToolUsage[];
  last_action?: string;
  last_activity_at?: number;
}

export interface AdminActivityRecord extends ActivityLogRecord {
  user_name?: string | null;
  user_email?: string | null;
  user_provider?: string | null;
}

export interface AdminUsersOverview {
  summary: {
    total_users: number;
    google_users: number;
    manual_users: number;
    gmail_users: number;
    owner_users: number;
    total_logins: number;
    total_documents: number;
    total_edits: number;
  };
  users: AdminUserRecord[];
  recent_activity: AdminActivityRecord[];
}

export interface AdminUserDetailResponse {
  user: UserProfile;
  stats: {
    documents: number;
    edits: number;
    templates: number;
  };
  documents: VaultDocRecord[];
  activity: ActivityLogRecord[];
}

export interface ActivityLogRecord {
  id: string;
  user_id: string;
  doc_id?: string | null;
  action: string;
  details: string;
  file_name?: string | null;
  doc_type?: string | null;
  version: number;
  created_at: number;
}

export interface UserActivityResponse {
  stats: {
    documents: number;
    edits: number;
    templates: number;
  };
  activity: ActivityLogRecord[];
}

export interface VaultDocRecord {
  doc_id: string;
  file_name: string;
  doc_type: DocType;
  version: number;
  max_version: number;
  thumbnail_url?: string | null;
  created_at: number;
  updated_at: number;
}

export interface TemplateRecord {
  id: string;
  name: string;
  doc_id: string;
  placeholders: string[];
  created_at: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  fileName?: string;
  docType?: DocType;
  plannerUsed?: string;
  changes?: AppliedChange[];
  downloadUrl?: string;
  timestamp: string;
}

import type {
  AdminUserDetailResponse,
  AdminUsersOverview,
  DocumentSession,
  EditResponse,
  TemplateRecord,
  UserActivityResponse,
  UserProfile,
  VaultDocRecord,
} from "@/types/doc";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const LS_AUTH_TOKEN = "docmodify_auth_token";

export function getAuthToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(LS_AUTH_TOKEN) || "";
}

export function setAuthToken(token: string) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(LS_AUTH_TOKEN, token);
  else localStorage.removeItem(LS_AUTH_TOKEN);
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAuthToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

export function resolveBackendUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return "";
  let full =
    pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")
      ? pathOrUrl
      : `${API_BASE}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;

  if (
    typeof window !== "undefined" &&
    (full.includes("/api/preview/") ||
      full.includes("/api/download/") ||
      full.includes("/api/export/") ||
      full.includes("/api/tool-download/") ||
      full.includes("/api/admin/export-csv"))
  ) {
    const token = getAuthToken();
    if (token && !full.includes("token=")) {
      full += `${full.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
    }
  }
  return full;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || err.message || msg;
    } catch {
      // ignore non-json
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

async function fetchWithWakeRetry(
  url: string,
  init: RequestInit,
  attempts = 5
): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if ((res.status === 502 || res.status === 503 || res.status === 504) && i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        throw new Error("Backend server on Render is waking up or restarting (502). Please wait 20–30 seconds and try again.");
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : "";
  if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("networkerror")) {
    throw new Error("Backend server on Render is temporarily unavailable or waking up. Please wait 20–30 seconds and try again.");
  }
  throw lastErr instanceof Error ? lastErr : new Error("Backend is waking up, please retry in a few seconds.");
}

export async function checkHealth(timeoutMs = 15000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}/api/health`, {
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// --- Auth ---

export async function authRegister(params: { name: string; email: string; password: string }) {
  const res = await fetchWithWakeRetry(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<{ user: UserProfile; token: string }>(res);
}

export async function authLogin(params: { email: string; password: string }) {
  const res = await fetchWithWakeRetry(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<{ user: UserProfile; token: string }>(res);
}

export async function authGoogle(credential: string) {
  const res = await fetchWithWakeRetry(`${API_BASE}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential }),
  });
  return parseJsonOrThrow<{ user: UserProfile; token: string }>(res);
}

export async function authMe(): Promise<{ user: UserProfile | null }> {
  const res = await fetchWithWakeRetry(`${API_BASE}/api/auth/me`, {
    headers: authHeaders(),
    cache: "no-store",
  }, 2);
  if (!res.ok) return { user: null };
  return res.json();
}

export async function getUserActivity(): Promise<UserActivityResponse> {
  const res = await fetch(`${API_BASE}/api/activity`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return parseJsonOrThrow<UserActivityResponse>(res);
}

// --- Owner / Admin User Registry ---

export async function adminGetUsers(): Promise<AdminUsersOverview> {
  const res = await fetch(`${API_BASE}/api/admin/users`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return parseJsonOrThrow<AdminUsersOverview>(res);
}

export async function adminGetUserDetail(userId: string): Promise<AdminUserDetailResponse> {
  const res = await fetch(`${API_BASE}/api/admin/users/${userId}`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return parseJsonOrThrow<AdminUserDetailResponse>(res);
}

export async function adminCreateUser(params: {
  name: string;
  email: string;
  password?: string;
  role?: "user" | "owner";
}): Promise<{ user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/admin/users`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<{ user: UserProfile }>(res);
}

export async function adminUpdateUserRole(
  userId: string,
  role: "user" | "owner"
): Promise<{ user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/admin/users/${userId}/role`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ role }),
  });
  return parseJsonOrThrow<{ user: UserProfile }>(res);
}

// --- Documents & Vault ---

export async function uploadDocument(file: File): Promise<DocumentSession> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE}/api/upload`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function getDocument(docId: string): Promise<DocumentSession> {
  const res = await fetch(`${API_BASE}/api/document/${docId}`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function listVaultDocuments(): Promise<{ documents: VaultDocRecord[] }> {
  const res = await fetch(`${API_BASE}/api/documents`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return parseJsonOrThrow(res);
}

export async function deleteVaultDocument(docId: string) {
  const res = await fetch(`${API_BASE}/api/documents/${docId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJsonOrThrow<{ deleted: string }>(res);
}

export async function duplicateVaultDocument(docId: string): Promise<DocumentSession> {
  const res = await fetch(`${API_BASE}/api/documents/${docId}/duplicate`, {
    method: "POST",
    headers: authHeaders(),
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function loadSampleDocument(
  kind: "project-pdf" | "assignment-docx" | "invoice-pdf" | "contract-docx"
): Promise<DocumentSession> {
  const res = await fetch(`${API_BASE}/api/sample/${kind}`, {
    method: "POST",
    headers: authHeaders(),
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function createFromText(params: {
  text: string;
  title?: string;
  format: "docx" | "pdf";
}): Promise<DocumentSession> {
  const fd = new FormData();
  fd.append("text", params.text);
  fd.append("title", params.title || "Pasted_Document");
  fd.append("format", params.format);
  const res = await fetch(`${API_BASE}/api/create-from-text`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

// --- Editing, Undo/Redo, Reset ---

export async function applyAiEdit(params: {
  docId: string;
  instruction: string;
  openaiApiKey?: string;
  model: string;
}): Promise<EditResponse> {
  const res = await fetchWithWakeRetry(
    `${API_BASE}/api/edit`,
    {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        doc_id: params.docId,
        instruction: params.instruction,
        openai_api_key: params.openaiApiKey || undefined,
        model: params.model,
      }),
    },
    2
  );
  return parseJsonOrThrow<EditResponse>(res);
}

export async function applyDirectOperations(params: {
  docId: string;
  operations: {
    op: "replace" | "insert_after" | "delete" | "update_cell";
    target: string;
    replacement: string;
    occurrence?: "all" | "first" | "last";
    cell?: string;
  }[];
  summaryLabel?: string;
}): Promise<EditResponse> {
  const res = await fetchWithWakeRetry(
    `${API_BASE}/api/edit`,
    {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        doc_id: params.docId,
        instruction: params.summaryLabel || "Direct batch modification",
        operations: params.operations,
      }),
    },
    2
  );
  return parseJsonOrThrow<EditResponse>(res);
}

export async function resetDocument(docId: string): Promise<DocumentSession> {
  const res = await fetchWithWakeRetry(
    `${API_BASE}/api/reset/${docId}`,
    {
      method: "POST",
      headers: authHeaders(),
    },
    2
  );
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function undoDocument(docId: string): Promise<DocumentSession> {
  const res = await fetchWithWakeRetry(
    `${API_BASE}/api/undo/${docId}`,
    {
      method: "POST",
      headers: authHeaders(),
    },
    2
  );
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function redoDocument(docId: string): Promise<DocumentSession> {
  const res = await fetchWithWakeRetry(
    `${API_BASE}/api/redo/${docId}`,
    {
      method: "POST",
      headers: authHeaders(),
    },
    2
  );
  return parseJsonOrThrow<DocumentSession>(res);
}

// --- Advanced Studio (Page Organizer, Signatures, Templates) ---

export async function organizePdfPages(params: {
  docId: string;
  pageOrder?: number[];
  rotations?: Record<number, number>;
}): Promise<DocumentSession> {
  const res = await fetch(`${API_BASE}/api/pdf/${params.docId}/organize`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      page_order: params.pageOrder,
      rotations: params.rotations,
    }),
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function stampImageOnPdf(params: {
  docId: string;
  image: File | Blob;
  page: number;
  xPct: number;
  yPct: number;
  widthPct: number;
}): Promise<DocumentSession> {
  const fd = new FormData();
  fd.append("image", params.image, "signature.png");
  fd.append("page", String(params.page));
  fd.append("x_pct", String(params.xPct));
  fd.append("y_pct", String(params.yPct));
  fd.append("width_pct", String(params.widthPct));
  const res = await fetch(`${API_BASE}/api/pdf/${params.docId}/stamp-image`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function replaceEmbeddedPdfImage(params: {
  docId: string;
  xref: number;
  page: number;
  image: File;
}): Promise<DocumentSession> {
  const fd = new FormData();
  fd.append("xref", String(params.xref));
  fd.append("page", String(params.page));
  fd.append("image", params.image);
  const res = await fetch(`${API_BASE}/api/pdf/${params.docId}/replace-image`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession>(res);
}

export async function detectTemplatePlaceholders(docId: string): Promise<{ placeholders: string[] }> {
  const res = await fetch(`${API_BASE}/api/templates/${docId}/detect`, {
    method: "POST",
    headers: authHeaders(),
  });
  return parseJsonOrThrow(res);
}

export async function saveTemplate(params: {
  name: string;
  docId: string;
  placeholders?: string[];
}): Promise<TemplateRecord> {
  const res = await fetch(`${API_BASE}/api/templates`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      name: params.name,
      doc_id: params.docId,
      placeholders: params.placeholders,
    }),
  });
  return parseJsonOrThrow(res);
}

export async function listTemplates(): Promise<{ templates: TemplateRecord[] }> {
  const res = await fetch(`${API_BASE}/api/templates`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return parseJsonOrThrow(res);
}

export async function generateBulkFromTemplate(
  templateId: string,
  rows: Record<string, string>[]
): Promise<{ generated: number; files: string[]; download_url: string }> {
  const res = await fetch(`${API_BASE}/api/templates/${templateId}/generate`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ rows }),
  });
  return parseJsonOrThrow(res);
}

// --- Fonts ---

export async function listFonts(): Promise<{
  total: number;
  custom: string[];
  library_count: number;
  fonts?: { name: string; source: "custom" | "library" }[];
}> {
  const res = await fetch(`${API_BASE}/api/fonts`, { headers: authHeaders(), cache: "no-store" });
  return parseJsonOrThrow(res);
}

export async function uploadCustomFont(file: File): Promise<{
  uploaded: string;
  total: number;
  custom: string[];
}> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE}/api/fonts/upload`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow(res);
}

// --- PDF Utilities ---

export async function runMergePdfs(files: File[]) {
  const fd = new FormData();
  for (const f of files) {
    fd.append("files", f);
  }
  const res = await fetch(`${API_BASE}/api/tools/merge`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession & { files_merged: number; total_pages: number }>(res);
}

export async function runSplitPdf(file: File, ranges: string) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("ranges", ranges);
  const res = await fetch(`${API_BASE}/api/tools/split`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<
    Partial<DocumentSession> & {
      mode: string;
      extracted_pages: number;
      total_pages: number;
      file_name: string;
      download_url: string;
    }
  >(res);
}

export async function runCompressPdf(file: File) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE}/api/tools/compress`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<
    DocumentSession & {
      original_bytes: number;
      compressed_bytes: number;
      saved_percent: number;
    }
  >(res);
}

export async function runPdfToWord(file: File) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE}/api/tools/pdf-to-word`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession & { paragraphs: number; tables: number }>(res);
}

export async function runWordToPdf(file: File) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE}/api/tools/word-to-pdf`, {
    method: "POST",
    headers: authHeaders(),
    body: fd,
  });
  return parseJsonOrThrow<DocumentSession & { pages: number }>(res);
}

export async function downloadViaBlob(pathOrUrl: string, fallbackFileName: string) {
  const url = resolveBackendUrl(pathOrUrl);
  const res = await fetch(url, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  let fileName = fallbackFileName;
  const cd = res.headers.get("content-disposition") || "";
  const m = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  if (m && m[1]) {
    fileName = decodeURIComponent(m[1].trim());
  }
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
}

export interface PdfFontDetail {
  raw_name: string;
  clean_name: string;
  type: string;
  encoding: string;
  is_subset: boolean;
  pages: number[];
}

export interface PdfIntegrityAudit {
  status: string;
  eof_count: number;
  file_size_bytes?: number;
  page_count?: number;
  pdf_format?: string;
  date_mismatch: boolean;
  mixed_subsets: boolean;
  fonts: string[];
  font_details?: PdfFontDetail[];
  styles?: string[];
  producer: string;
  creator: string;
  creation_date?: string;
  mod_date?: string;
  creation_date_readable?: string;
  mod_date_readable?: string;
  flags: string[];
}

export interface ComparePdfResult {
  page_count_a: number;
  page_count_b: number;
  similarity_percent: number;
  added_count: number;
  removed_count: number;
  diff_lines: Array<{ type: "added" | "removed"; text: string }>;
  changed_pairs?: Array<{ page: number; before: string; after: string }>;
  added_items?: Array<{ page: number; text: string }>;
  removed_items?: Array<{ page: number; text: string }>;
  page_breakdown?: Array<{
    page: number;
    similarity_percent: number;
    chars_a: number;
    chars_b: number;
    words_a: number;
    words_b: number;
    changed_count: number;
  }>;
  stats?: {
    words_a: number;
    words_b: number;
    chars_a: number;
    chars_b: number;
    lines_a: number;
    lines_b: number;
    modified_pairs: number;
    added_lines: number;
    removed_lines: number;
  };
  metadata_comparison?: Array<{
    field: string;
    file_a: string;
    file_b: string;
    changed: boolean;
  }>;
  font_comparison?: {
    fonts_a: string[];
    fonts_b: string[];
    raw_fonts_a: PdfFontDetail[];
    raw_fonts_b: PdfFontDetail[];
    added_fonts: string[];
    removed_fonts: string[];
    common_fonts: string[];
    styles_a: string[];
    styles_b: string[];
    added_styles: string[];
    removed_styles: string[];
  };
  executive_summary?: string[];
  audit_a?: PdfIntegrityAudit;
  audit_b?: PdfIntegrityAudit;
  summary: string;
}

export async function runComparePdfs(fileA: File, fileB: File) {
  const fd = new FormData();
  fd.append("file_a", fileA);
  fd.append("file_b", fileB);
  const res = await fetchWithWakeRetry(
    `${API_BASE}/api/tools/compare`,
    {
      method: "POST",
      headers: authHeaders(),
      body: fd,
    },
    2
  );
  return parseJsonOrThrow<ComparePdfResult>(res);
}

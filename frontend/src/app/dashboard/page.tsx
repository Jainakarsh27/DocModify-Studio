"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Clock,
  Copy,
  Database,
  Download,
  FileText,
  FolderKanban,
  Layers,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import { useApp } from "@/context/AppContext";
import {
  deleteVaultDocument,
  duplicateVaultDocument,
  getUserActivity,
  listVaultDocuments,
  resolveBackendUrl,
} from "@/lib/api";
import type { ActivityLogRecord, VaultDocRecord } from "@/types/doc";

function DashboardVaultContent() {
  const router = useRouter();
  const { user } = useApp();
  const [docs, setDocs] = useState<VaultDocRecord[]>([]);
  const [activity, setActivity] = useState<ActivityLogRecord[]>([]);
  const [stats, setStats] = useState({ documents: 0, edits: 0, templates: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, actRes] = await Promise.all([
        listVaultDocuments(),
        getUserActivity(),
      ]);
      setDocs(docsRes.documents);
      setActivity(actRes.activity || []);
      setStats(actRes.stats || { documents: docsRes.documents.length, edits: 0, templates: 0 });
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      refresh();
    }
  }, [user, refresh]);

  const handleDuplicate = async (docId: string) => {
    setBusyId(docId);
    try {
      const copy = await duplicateVaultDocument(docId);
      router.push(`/studio?docId=${copy.doc_id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (docId: string) => {
    setBusyId(docId);
    try {
      await deleteVaultDocument(docId);
      setDocs((prev) => prev.filter((d) => d.doc_id !== docId));
      setStats((s) => ({ ...s, documents: Math.max(0, s.documents - 1) }));
    } finally {
      setBusyId(null);
    }
  };

  const actionLabel = (action: string) => {
    const map: Record<string, string> = {
      register: "Account Created",
      login: "Signed In",
      google_login: "Google Sign-In",
      upload: "Uploaded File",
      create_from_text: "Created from Text",
      sample_loaded: "Loaded Sample",
      edit: "Modified Document",
      undo: "Undo Version",
      redo: "Redo Version",
      reset: "Reset to Original",
      duplicate: "Duplicated File",
      delete_doc: "Deleted File",
      stamp: "Added Signature/Stamp",
      organize_pages: "Organized PDF Pages",
      export: "Exported Document",
      save_template: "Saved Template",
      generate_bulk_template: "Generated Bulk ZIP",
      merge_pdf: "Merged PDFs",
      split_pdf: "Split PDF",
      compress_pdf: "Compressed PDF",
      pdf_to_word: "PDF to Word",
      word_to_pdf: "Word to PDF",
    };
    return map[action] || action;
  };

  return (
    <div className="mx-auto max-w-[1380px] w-full px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <FolderKanban className="w-4 h-4" />
            Private SQL Document Vault
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
            {user ? `${user.name}'s Workspace` : "Workspace Documents"}
          </h1>
          {user && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Signed in as <strong>{user.email}</strong> • All documents, edit versions &amp; audit
              logs are persisted in SQLite for future logins.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.is_admin && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-slate-950 shadow-md"
            >
              <ShieldCheck className="w-4 h-4" />
              Open Owner Admin Console →
            </Link>
          )}
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md"
          >
            <Plus className="w-4 h-4" />
            New Document in Studio
          </Link>
        </div>
      </div>

      {/* SQL Account Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Saved Documents</span>
            <Database className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {stats.documents}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Recorded Edits</span>
            <Activity className="w-4 h-4 text-fuchsia-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {stats.edits}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Saved Templates</span>
            <Layers className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {stats.templates}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Total Sign-Ins</span>
            <ShieldCheck className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {user?.login_count ?? 1}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-20 flex items-center justify-center text-slate-500 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Loading your SQL document vault...
        </div>
      ) : docs.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-indigo-300 dark:border-white/15 bg-white dark:bg-[#161822] p-12 text-center space-y-4">
          <FileText className="w-12 h-12 text-indigo-500 mx-auto" />
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            No documents saved yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Upload a PDF, Word, Excel, PowerPoint, or image in the Studio and it will automatically
            save to your private SQL vault with full version history.
          </p>
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white"
          >
            <Sparkles className="w-4 h-4" />
            Open Studio
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {docs.map((doc) => (
            <div
              key={doc.doc_id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] overflow-hidden shadow-sm hover:shadow-lg transition flex flex-col"
            >
              <div
                onClick={() => router.push(`/studio?docId=${doc.doc_id}`)}
                className="h-44 bg-slate-100 dark:bg-[#0f1118] border-b border-slate-200 dark:border-white/10 overflow-hidden cursor-pointer flex items-center justify-center relative"
              >
                {doc.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveBackendUrl(doc.thumbnail_url)}
                    alt={doc.file_name}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <FileText className="w-12 h-12 text-indigo-400" />
                )}
                <span className="absolute top-2.5 right-2.5 rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  {doc.doc_type}
                </span>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {doc.file_name}
                  </h3>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{doc.version === 0 ? "Original" : `v${doc.version} edited`}</span>
                    <span>{new Date(doc.updated_at * 1000).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-white/10">
                  <Link
                    href={`/studio?docId=${doc.doc_id}`}
                    className="flex-1 text-center rounded-lg bg-indigo-600 hover:bg-indigo-500 py-1.5 text-xs font-bold text-white"
                  >
                    Open
                  </Link>
                  <a
                    href={resolveBackendUrl(`/api/download/${doc.doc_id}`)}
                    download
                    title="Download"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={busyId === doc.doc_id}
                    onClick={() => handleDuplicate(doc.doc_id)}
                    title="Duplicate"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === doc.doc_id}
                    onClick={() => handleDelete(doc.doc_id)}
                    title="Delete"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-rose-50 hover:text-rose-600 text-slate-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Persistent SQL Activity History */}
      {activity.length > 0 && (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Saved Account Activity History (SQLite Audit Log)
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              Latest {activity.length} actions
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/10 max-h-80 overflow-y-auto">
            {activity.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0 rounded-md bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                    {actionLabel(item.action)}
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {item.details || item.file_name || item.action}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                  {item.file_name && (
                    <span className="max-w-[180px] truncate font-mono">{item.file_name}</span>
                  )}
                  {item.version > 0 && <span>v{item.version}</span>}
                  <span>{new Date(item.created_at * 1000).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardVaultPage() {
  return (
    <AuthGuard>
      <DashboardVaultContent />
    </AuthGuard>
  );
}

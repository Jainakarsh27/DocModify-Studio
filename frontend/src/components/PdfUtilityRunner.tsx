"use client";

import React, { useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Download, Sparkles, UploadCloud } from "lucide-react";
import {
  type ComparePdfResult,
  downloadViaBlob,
  runComparePdfs,
  runCompressPdf,
  runMergePdfs,
  runPdfToWord,
  runSplitPdf,
  runWordToPdf,
} from "@/lib/api";
import type { DocumentSession, ToolId } from "@/types/doc";

interface PdfUtilityRunnerProps {
  tool: ToolId;
  onBack: () => void;
  onOpenInStudio: (doc: DocumentSession) => void;
}

const TOOL_META: Record<
  string,
  { title: string; subtitle: string; accept: string; multiple: boolean; cta: string }
> = {
  "merge-pdf": {
    title: "Merge PDF Files",
    subtitle: "Combine 2 or more PDF files into one ordered PDF.",
    accept: ".pdf",
    multiple: true,
    cta: "Merge PDFs Now",
  },
  "split-pdf": {
    title: "Split PDF",
    subtitle: "Extract specific page ranges (e.g. 1-3, 5) or leave blank to split all pages into a ZIP.",
    accept: ".pdf",
    multiple: false,
    cta: "Split PDF Now",
  },
  "compress-pdf": {
    title: "Compress PDF",
    subtitle: "Optimize streams and reduce PDF file size cleanly.",
    accept: ".pdf",
    multiple: false,
    cta: "Compress PDF",
  },
  "pdf-to-word": {
    title: "PDF to Word (.docx)",
    subtitle: "Convert your PDF into an editable Word document preserving layout.",
    accept: ".pdf",
    multiple: false,
    cta: "Convert to Word",
  },
  "word-to-pdf": {
    title: "Word to PDF",
    subtitle: "Convert any .docx Word document into a crisp styled PDF.",
    accept: ".docx",
    multiple: false,
    cta: "Convert to PDF",
  },
  "compare-pdf": {
    title: "Compare Two PDFs",
    subtitle: "Select 2 PDFs to inspect text differences, similarity percentage, and structural integrity.",
    accept: ".pdf",
    multiple: true,
    cta: "Compare PDFs Now",
  },
};

export default function PdfUtilityRunner({
  tool,
  onBack,
  onOpenInStudio,
}: PdfUtilityRunnerProps) {
  const meta = TOOL_META[tool] || TOOL_META["merge-pdf"];
  const [files, setFiles] = useState<File[]>([]);
  const [ranges, setRanges] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    message: string;
    downloadUrl: string;
    fileName: string;
    docSession?: DocumentSession;
  } | null>(null);
  const [compareResult, setCompareResult] = useState<ComparePdfResult | null>(null);
  const [compareTab, setCompareTab] = useState<"overview" | "metadata" | "fonts" | "diff">("overview");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSelect = (fileList: FileList | null) => {
    if (!fileList) return;
    const arr = Array.from(fileList);
    setFiles((prev) => (meta.multiple ? [...prev, ...arr] : arr.slice(0, 1)));
    setResult(null);
    setCompareResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      if (tool === "merge-pdf") {
        const res = await runMergePdfs(files);
        setResult({
          message: `Merged ${res.files_merged} files (${res.total_pages} pages total).`,
          downloadUrl: res.download_url,
          fileName: res.file_name,
          docSession: res,
        });
      } else if (tool === "split-pdf") {
        const res = await runSplitPdf(files[0], ranges);
        setResult({
          message: `Extracted ${res.extracted_pages} of ${res.total_pages} pages.`,
          downloadUrl: res.download_url,
          fileName: res.file_name,
          docSession: res.doc_id ? (res as DocumentSession) : undefined,
        });
      } else if (tool === "compress-pdf") {
        const res = await runCompressPdf(files[0]);
        setResult({
          message: `Compressed by ${res.saved_percent}% (${Math.round(
            res.original_bytes / 1024
          )} KB → ${Math.round(res.compressed_bytes / 1024)} KB).`,
          downloadUrl: res.download_url,
          fileName: res.file_name,
          docSession: res,
        });
      } else if (tool === "pdf-to-word") {
        const res = await runPdfToWord(files[0]);
        setResult({
          message: `Converted PDF to Word (${res.paragraphs} paragraphs, ${res.tables} tables).`,
          downloadUrl: res.download_url,
          fileName: res.file_name,
          docSession: res,
        });
      } else if (tool === "word-to-pdf") {
        const res = await runWordToPdf(files[0]);
        setResult({
          message: `Converted Word document to PDF (${res.pages} page(s)).`,
          downloadUrl: res.download_url,
          fileName: res.file_name,
          docSession: res,
        });
      } else if (tool === "compare-pdf") {
        const res = await runComparePdfs(files[0], files[1]);
        setCompareResult(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full bg-[#f8f9fc] p-6 lg:p-10 flex flex-col items-center">
      <div className={`w-full ${compareResult ? "max-w-5xl" : "max-w-2xl"} transition-all`}>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to All Tools
        </button>

        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm text-center">
          <h2 className="text-2xl font-extrabold text-slate-900">{meta.title}</h2>
          <p className="mt-1.5 text-sm text-slate-500">{meta.subtitle}</p>

          <input
            ref={inputRef}
            type="file"
            accept={meta.accept}
            multiple={meta.multiple}
            className="hidden"
            onChange={(e) => handleSelect(e.target.files)}
          />

          <div
            onClick={() => inputRef.current?.click()}
            className="mt-6 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 hover:border-[#e5322d] hover:bg-red-50/30 p-8 cursor-pointer transition"
          >
            <UploadCloud className="w-10 h-10 text-[#e5322d] mx-auto" />
            <p className="mt-2.5 text-sm font-bold text-slate-800">
              Click to select {meta.multiple ? "files" : "a file"} ({meta.accept})
            </p>
            {files.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {files.map((f, i) => (
                  <span
                    key={`${f.name}-${i}`}
                    className="rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700"
                  >
                    {f.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {tool === "split-pdf" && (
            <div className="mt-4 text-left">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Page Ranges (optional)
              </label>
              <input
                type="text"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
                placeholder="e.g. 1-3, 5 (leave blank for all pages ZIP)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-[#e5322d]"
              />
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="mt-6 flex justify-center gap-3">
            {files.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFiles([]);
                  setResult(null);
                  setCompareResult(null);
                }}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={
                busy ||
                files.length === 0 ||
                ((tool === "merge-pdf" || tool === "compare-pdf") && files.length < 2)
              }
              onClick={handleRun}
              className="rounded-xl bg-[#e5322d] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#cc2621] disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Processing..." : meta.cta}
            </button>
          </div>

          {result && (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                {result.message}
              </div>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await downloadViaBlob(result.downloadUrl, result.fileName);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Download failed");
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download {result.fileName}
                </button>
                {result.docSession && (
                  <button
                    type="button"
                    onClick={() => onOpenInStudio(result.docSession!)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                    Edit Result with AI →
                  </button>
                )}
              </div>
            </div>
          )}
          {compareResult && (
            <div className="mt-7 space-y-5 text-left">
              {/* Top Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Similarity</div>
                  <div className="mt-0.5 text-xl font-extrabold text-slate-900">
                    {compareResult.similarity_percent}%
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                  <div className="text-[11px] font-semibold text-amber-700">Modified Pairs</div>
                  <div className="mt-0.5 text-xl font-extrabold text-amber-900">
                    {compareResult.stats?.modified_pairs ?? compareResult.changed_pairs?.length ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="text-[11px] font-semibold text-emerald-700">Added Lines</div>
                  <div className="mt-0.5 text-xl font-extrabold text-emerald-900">
                    +{compareResult.stats?.added_lines ?? compareResult.added_count}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                  <div className="text-[11px] font-semibold text-rose-700">Removed Lines</div>
                  <div className="mt-0.5 text-xl font-extrabold text-rose-900">
                    -{compareResult.stats?.removed_lines ?? compareResult.removed_count}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 col-span-2 sm:col-span-1">
                  <div className="text-[11px] font-semibold text-slate-500">Pages / Words</div>
                  <div className="mt-0.5 text-xs font-bold text-slate-800">
                    {compareResult.page_count_a} vs {compareResult.page_count_b} pg
                  </div>
                  {compareResult.stats && (
                    <div className="text-[11px] text-slate-500">
                      {compareResult.stats.words_a} vs {compareResult.stats.words_b} words
                    </div>
                  )}
                </div>
              </div>

              {/* Sub-Navigation Tabs */}
              <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { id: "overview", label: "All Details & Brief" },
                    { id: "diff", label: "Side-by-Side Content Diff" },
                    { id: "metadata", label: "Timestamps & Metadata" },
                    { id: "fonts", label: "Font Families & Styles" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCompareTab(t.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      compareTab === t.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Executive Brief (Shown in overview) */}
              {(compareTab === "overview") && compareResult.executive_summary && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                    Brief Comparison Summary
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-800 list-disc pl-4">
                    {compareResult.executive_summary.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Integrity Audit Cards */}
              {(compareTab === "overview" || compareTab === "metadata") && (compareResult.audit_a || compareResult.audit_b) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {compareResult.audit_a && (
                    <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-slate-900">File 1: {files[0]?.name || "PDF A"}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            compareResult.audit_a.flags.length > 0
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {compareResult.audit_a.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Created: <span className="font-semibold">{compareResult.audit_a.creation_date_readable || "Not set"}</span> · Modified:{" "}
                        <span className="font-semibold">{compareResult.audit_a.mod_date_readable || "Not set"}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Producer: {compareResult.audit_a.producer || "Not set"} · EOF markers: {compareResult.audit_a.eof_count}
                      </div>
                      {compareResult.audit_a.flags.length > 0 && (
                        <div className="text-[11px] text-amber-700 font-medium pt-0.5">
                          Flags: {compareResult.audit_a.flags.join(" ")}
                        </div>
                      )}
                    </div>
                  )}
                  {compareResult.audit_b && (
                    <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-slate-900">File 2: {files[1]?.name || "PDF B"}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            compareResult.audit_b.flags.length > 0
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {compareResult.audit_b.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Created: <span className="font-semibold">{compareResult.audit_b.creation_date_readable || "Not set"}</span> · Modified:{" "}
                        <span className="font-semibold">{compareResult.audit_b.mod_date_readable || "Not set"}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Producer: {compareResult.audit_b.producer || "Not set"} · EOF markers: {compareResult.audit_b.eof_count}
                      </div>
                      {compareResult.audit_b.flags.length > 0 && (
                        <div className="text-[11px] text-amber-700 font-medium pt-0.5">
                          Flags: {compareResult.audit_b.flags.join(" ")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Metadata & Timestamps Comparison Table */}
              {(compareTab === "overview" || compareTab === "metadata") && compareResult.metadata_comparison && (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-xs font-extrabold text-slate-800">
                    Metadata &amp; Timestamp Comparison
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50/60 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-4 py-2 font-bold">Field</th>
                          <th className="text-left px-4 py-2 font-bold">File 1 ({files[0]?.name || "A"})</th>
                          <th className="text-left px-4 py-2 font-bold">File 2 ({files[1]?.name || "B"})</th>
                          <th className="text-left px-4 py-2 font-bold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {compareResult.metadata_comparison.map((row) => (
                          <tr key={row.field} className={row.changed ? "bg-amber-50/40" : ""}>
                            <td className="px-4 py-2 font-semibold text-slate-800">{row.field}</td>
                            <td className="px-4 py-2 text-slate-600 font-mono text-[11px]">{row.file_a}</td>
                            <td className="px-4 py-2 text-slate-600 font-mono text-[11px]">{row.file_b}</td>
                            <td className="px-4 py-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  row.changed
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {row.changed ? "Changed" : "Match"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Font Family & Encoding Inventory Comparison */}
              {(compareTab === "overview" || compareTab === "fonts") && compareResult.font_comparison && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      Font Family &amp; Subset Inventory Comparison
                    </span>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-800">
                        +{compareResult.font_comparison.added_fonts.length} Added Font(s)
                      </span>
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 font-semibold text-rose-800">
                        -{compareResult.font_comparison.removed_fonts.length} Removed Font(s)
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                        {compareResult.font_comparison.common_fonts.length} Shared
                      </span>
                    </div>
                  </div>

                  {(compareResult.font_comparison.added_fonts.length > 0 ||
                    compareResult.font_comparison.removed_fonts.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2.5">
                        <div className="font-bold text-emerald-900">New Fonts in File 2</div>
                        <div className="mt-1 text-emerald-800 font-mono">
                          {compareResult.font_comparison.added_fonts.join(", ") || "None"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-2.5">
                        <div className="font-bold text-rose-900">Missing from File 2</div>
                        <div className="mt-1 text-rose-800 font-mono">
                          {compareResult.font_comparison.removed_fonts.join(", ") || "None"}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div className="rounded-lg border border-slate-200 p-3">
                      <div className="font-bold text-slate-800 mb-1.5">
                        File 1 Embedded Fonts ({compareResult.font_comparison.raw_fonts_a.length})
                      </div>
                      <div className="space-y-1 max-h-40 overflow-y-auto">
                        {compareResult.font_comparison.raw_fonts_a.map((f, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                            <span className="font-mono text-slate-800 truncate">{f.raw_name}</span>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {f.type} · {f.is_subset ? "Subset" : "Full"} · p.{f.pages.join(",")}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <div className="font-bold text-slate-800 mb-1.5">
                        File 2 Embedded Fonts ({compareResult.font_comparison.raw_fonts_b.length})
                      </div>
                      <div className="space-y-1 max-h-40 overflow-y-auto">
                        {compareResult.font_comparison.raw_fonts_b.map((f, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                            <span className="font-mono text-slate-800 truncate">{f.raw_name}</span>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {f.type} · {f.is_subset ? "Subset" : "Full"} · p.{f.pages.join(",")}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Side-by-Side Content Differences (Before vs After Pairs + Added/Removed + Per-Page) */}
              {(compareTab === "overview" || compareTab === "diff") && (
                <div className="space-y-4">
                  {/* Paired Before -> After Changes */}
                  {compareResult.changed_pairs && compareResult.changed_pairs.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-xs font-extrabold text-slate-800">
                        Side-by-Side Modified Content ({compareResult.changed_pairs.length} change(s))
                      </div>
                      <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {compareResult.changed_pairs.map((pair, idx) => (
                          <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 px-4 py-2.5 text-xs items-start">
                            <div className="sm:col-span-1">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                                p.{pair.page}
                              </span>
                            </div>
                            <div className="sm:col-span-5 rounded-md bg-rose-50 border border-rose-200/70 px-2.5 py-1.5 font-mono text-[11px] text-rose-900 break-words">
                              - {pair.before}
                            </div>
                            <div className="sm:col-span-1 text-center text-slate-400 font-bold hidden sm:block">→</div>
                            <div className="sm:col-span-5 rounded-md bg-emerald-50 border border-emerald-200/70 px-2.5 py-1.5 font-mono text-[11px] text-emerald-900 break-words">
                              + {pair.after}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Pure Added & Removed Lines */}
                  {((compareResult.added_items && compareResult.added_items.length > 0) ||
                    (compareResult.removed_items && compareResult.removed_items.length > 0)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-rose-200 bg-white p-3.5">
                        <div className="text-xs font-extrabold text-rose-900 mb-2">
                          Removed Lines ({compareResult.removed_items?.length || 0})
                        </div>
                        <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px]">
                          {(compareResult.removed_items || []).map((it, idx) => (
                            <div key={idx} className="rounded bg-rose-50 px-2 py-1 text-rose-900 break-words">
                              <span className="text-[10px] font-bold text-rose-600 mr-1.5">[p.{it.page}]</span>
                              - {it.text}
                            </div>
                          ))}
                          {(compareResult.removed_items?.length || 0) === 0 && (
                            <p className="text-slate-400 font-sans">No standalone lines removed.</p>
                          )}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-white p-3.5">
                        <div className="text-xs font-extrabold text-emerald-900 mb-2">
                          Added Lines ({compareResult.added_items?.length || 0})
                        </div>
                        <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px]">
                          {(compareResult.added_items || []).map((it, idx) => (
                            <div key={idx} className="rounded bg-emerald-50 px-2 py-1 text-emerald-900 break-words">
                              <span className="text-[10px] font-bold text-emerald-700 mr-1.5">[p.{it.page}]</span>
                              + {it.text}
                            </div>
                          ))}
                          {(compareResult.added_items?.length || 0) === 0 && (
                            <p className="text-slate-400 font-sans">No standalone lines added.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Per-Page Similarity Breakdown */}
                  {compareResult.page_breakdown && compareResult.page_breakdown.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <div className="text-xs font-extrabold text-slate-800 mb-2">Per-Page Breakdown</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
                        {compareResult.page_breakdown.map((pg) => (
                          <div key={pg.page} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between">
                            <div>
                              <div className="font-bold text-slate-800">Page {pg.page}</div>
                              <div className="text-slate-500">
                                {pg.words_a} vs {pg.words_b} words · {pg.changed_count} change(s)
                              </div>
                            </div>
                            <span className="text-sm font-extrabold text-slate-900">{pg.similarity_percent}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {compareResult.diff_lines.length === 0 && (
                    <p className="text-xs text-emerald-700 font-semibold">
                      No text content differences found between both PDFs.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Download, Sparkles, UploadCloud } from "lucide-react";
import {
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
  const [compareResult, setCompareResult] = useState<{
    page_count_a: number;
    page_count_b: number;
    similarity_percent: number;
    added_count: number;
    removed_count: number;
    diff_lines: Array<{ type: "added" | "removed"; text: string }>;
    audit_a?: { status: string; eof_count: number; date_mismatch: boolean; mixed_subsets: boolean; flags: string[] };
    audit_b?: { status: string; eof_count: number; date_mismatch: boolean; mixed_subsets: boolean; flags: string[] };
    summary: string;
  } | null>(null);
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
      <div className="w-full max-w-2xl">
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
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">
                  Similarity: {compareResult.similarity_percent}%
                </span>
                <span className="text-xs font-semibold text-slate-600">
                  +{compareResult.added_count} added · -{compareResult.removed_count} removed
                </span>
              </div>
              <p className="text-xs text-slate-600">{compareResult.summary}</p>
              {(compareResult.audit_a || compareResult.audit_b) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  {compareResult.audit_a && (
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <div className="font-bold text-slate-800">File 1 Integrity: {compareResult.audit_a.status}</div>
                      <div className="text-slate-500 mt-0.5">EOF markers: {compareResult.audit_a.eof_count}</div>
                    </div>
                  )}
                  {compareResult.audit_b && (
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <div className="font-bold text-slate-800">File 2 Integrity: {compareResult.audit_b.status}</div>
                      <div className="text-slate-500 mt-0.5">EOF markers: {compareResult.audit_b.eof_count}</div>
                    </div>
                  )}
                </div>
              )}
              {compareResult.diff_lines.length > 0 ? (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] space-y-1">
                  {compareResult.diff_lines.map((d, i) => (
                    <div
                      key={i}
                      className={
                        d.type === "added"
                          ? "bg-emerald-50 text-emerald-800 px-1.5 py-0.5 rounded"
                          : "bg-rose-50 text-rose-800 px-1.5 py-0.5 rounded"
                      }
                    >
                      {d.type === "added" ? "+ " : "- "}
                      {d.text}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-emerald-700 font-semibold">No text differences found between both PDFs.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useRef, useState } from "react";
import {
  FileEdit,
  FileSpreadsheet,
  FileText,
  FileUp,
  Layers,
  Minimize2,
  Presentation,
  Scissors,
  Sparkles,
  Wand2,
} from "lucide-react";
import type { ToolId } from "@/types/doc";

interface ToolHubProps {
  uploading: boolean;
  onUploadFile: (file: File) => void;
  onLoadSample: (kind: "project-pdf" | "assignment-docx" | "invoice-pdf" | "contract-docx") => void;
  onSelectTool: (tool: ToolId) => void;
}

type Category = "All" | "AI Edit" | "Organize PDF" | "Optimize PDF" | "Convert" | "Office Docs";

interface ToolCard {
  id: ToolId;
  title: string;
  description: string;
  category: Category[];
  badge?: string;
  iconBg: string;
  iconColor: string;
  icon: React.ReactNode;
}

const TOOL_CARDS: ToolCard[] = [
  {
    id: "ai-edit",
    title: "AI Edit PDF (Exact Style)",
    description:
      "Change any heading, date, name, or paragraph in a PDF while keeping the exact font, size, color & layout.",
    category: ["AI Edit"],
    badge: "Same-to-Same",
    iconBg: "bg-rose-100",
    iconColor: "text-rose-600",
    icon: <Sparkles className="w-6 h-6" />,
  },
  {
    id: "ai-edit-word",
    title: "AI Edit Word (.docx)",
    description:
      "Edit paragraphs, values, tables, headers & footers in Word docs at the XML run level with 100% style fidelity.",
    category: ["AI Edit", "Office Docs"],
    badge: "Run-Level",
    iconBg: "bg-blue-100",
    iconColor: "text-blue-600",
    icon: <FileEdit className="w-6 h-6" />,
  },
  {
    id: "merge-pdf",
    title: "Merge PDF",
    description:
      "Combine multiple PDFs in the exact order you want with fast, clean, lossless page merging.",
    category: ["Organize PDF"],
    iconBg: "bg-orange-100",
    iconColor: "text-[#e5322d]",
    icon: <Layers className="w-6 h-6" />,
  },
  {
    id: "split-pdf",
    title: "Split PDF",
    description:
      "Extract specific page ranges (e.g. 1-3, 5) or split every page into individual PDFs in one ZIP.",
    category: ["Organize PDF"],
    iconBg: "bg-rose-100",
    iconColor: "text-rose-600",
    icon: <Scissors className="w-6 h-6" />,
  },
  {
    id: "compress-pdf",
    title: "Compress PDF",
    description:
      "Reduce PDF file size while keeping text crisp and maintaining optimal document quality.",
    category: ["Optimize PDF"],
    iconBg: "bg-emerald-100",
    iconColor: "text-emerald-600",
    icon: <Minimize2 className="w-6 h-6" />,
  },
  {
    id: "pdf-to-word",
    title: "PDF to Word",
    description:
      "Convert PDF files into editable .docx Word documents preserving layout, tables, and text formatting.",
    category: ["Convert"],
    iconBg: "bg-sky-100",
    iconColor: "text-sky-600",
    icon: <FileText className="w-6 h-6" />,
  },
  {
    id: "word-to-pdf",
    title: "Word to PDF",
    description:
      "Turn .docx files into clean, styled PDF documents ready to share, print, or edit further.",
    category: ["Convert"],
    iconBg: "bg-amber-100",
    iconColor: "text-amber-600",
    icon: <FileUp className="w-6 h-6" />,
  },
  {
    id: "compare-pdf",
    title: "Compare PDF",
    description:
      "Upload two PDFs to inspect line-by-line changes, similarity percentage, and structural integrity.",
    category: ["Optimize PDF"],
    badge: "Similarity + Diff",
    iconBg: "bg-violet-100",
    iconColor: "text-violet-600",
    icon: <FileText className="w-6 h-6" />,
  },
  {
    id: "ai-edit-excel",
    title: "AI Edit Excel (.xlsx)",
    description:
      "Update numbers, totals, cell values & labels across sheets while preserving cell fonts, colors & number formats.",
    category: ["AI Edit", "Office Docs"],
    iconBg: "bg-green-100",
    iconColor: "text-green-700",
    icon: <FileSpreadsheet className="w-6 h-6" />,
  },
  {
    id: "ai-edit-ppt",
    title: "AI Edit PowerPoint (.pptx)",
    description:
      "Modify slide titles, figures, and bullet points across slides while preserving your presentation theme.",
    category: ["AI Edit", "Office Docs"],
    iconBg: "bg-purple-100",
    iconColor: "text-purple-600",
    icon: <Presentation className="w-6 h-6" />,
  },
];

const CATEGORIES: Category[] = [
  "All",
  "AI Edit",
  "Organize PDF",
  "Optimize PDF",
  "Convert",
  "Office Docs",
];

export default function ToolHub({
  uploading,
  onUploadFile,
  onLoadSample,
  onSelectTool,
}: ToolHubProps) {
  const [selectedCategory, setSelectedCategory] = useState<Category>("All");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleTools =
    selectedCategory === "All"
      ? TOOL_CARDS
      : TOOL_CARDS.filter((t) => t.category.includes(selectedCategory));

  const handleFiles = (files: FileList | null) => {
    if (files && files[0]) {
      onUploadFile(files[0]);
    }
  };

  return (
    <div className="relative min-h-full bg-gradient-to-b from-[#f9f5f6] via-[#f8f9fc] to-white px-5 py-8 lg:px-10">
      {/* Subtle decorative corner glow like iLovePDF */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-64 bg-[radial-gradient(ellipse_at_top,_rgba(229,50,45,0.06),transparent_65%)]" />

      <div className="relative mx-auto max-w-6xl">
        {/* Hero */}
        <div className="text-center max-w-3xl mx-auto">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Every tool you need to edit any document in one place
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
            Upload a <strong>PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx)</strong> and
            tell the AI Assistant on the right what to change — any name, number, amount, or line —
            preserving <strong>exact font, size, color &amp; style</strong>.
          </p>
        </div>

        {/* Instant Upload & Sample Bar */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`mt-7 rounded-2xl border-2 border-dashed p-5 transition flex flex-col sm:flex-row items-center justify-between gap-4 bg-white shadow-sm ${
            dragActive ? "border-[#e5322d] bg-red-50/40" : "border-slate-300 hover:border-slate-400"
          }`}
        >
          <div className="flex items-center gap-3.5 text-left">
            <div className="h-11 w-11 rounded-xl bg-red-50 text-[#e5322d] flex items-center justify-center shrink-0">
              <Wand2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Drop any PDF, Word, Excel, or PPTX file to open in AI Edit Studio
              </p>
              <p className="text-xs text-slate-500">
                Or attach a file directly inside the Antigravity AI prompt box on the right →
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl bg-[#e5322d] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#cc2621] disabled:opacity-50 transition cursor-pointer"
            >
              {uploading ? "Uploading..." : "Select Document"}
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => onLoadSample("project-pdf")}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Try Sample Project PDF
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => onLoadSample("assignment-docx")}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Try Sample Lab Doc
            </button>
          </div>
        </div>

        {/* Category Pills — matching Screenshot 1 */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer border ${
                  active
                    ? "bg-[#1a1d24] text-white border-[#1a1d24] shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Tool Cards Grid — matching Screenshot 1 */}
        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleTools.map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                if (
                  tool.id === "ai-edit" ||
                  tool.id === "ai-edit-word" ||
                  tool.id === "ai-edit-excel" ||
                  tool.id === "ai-edit-ppt"
                ) {
                  fileInputRef.current?.click();
                } else {
                  onSelectTool(tool.id);
                }
              }}
              className="group text-left rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition flex flex-col justify-between cursor-pointer"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`h-11 w-11 rounded-lg ${tool.iconBg} ${tool.iconColor} flex items-center justify-center transition-transform group-hover:scale-105`}
                  >
                    {tool.icon}
                  </div>
                  {tool.badge && (
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-100">
                      {tool.badge}
                    </span>
                  )}
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-[#e5322d] transition">
                  {tool.title}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  {tool.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

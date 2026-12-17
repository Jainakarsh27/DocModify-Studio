"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Columns2, FileText, FileUp, Layers, Minimize2, Scissors, Wrench } from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import PdfUtilityRunner from "@/components/PdfUtilityRunner";
import type { ToolId } from "@/types/doc";

const TOOLS: {
  id: ToolId;
  title: string;
  desc: string;
  icon: React.ReactNode;
  accent: string;
}[] = [
  {
    id: "merge-pdf",
    title: "Merge PDF",
    desc: "Combine 2 or more PDF files in order into one document.",
    icon: <Layers className="w-6 h-6" />,
    accent: "from-indigo-500 to-blue-600",
  },
  {
    id: "split-pdf",
    title: "Split PDF",
    desc: "Extract specific page ranges or split all pages into a ZIP.",
    icon: <Scissors className="w-6 h-6" />,
    accent: "from-rose-500 to-pink-600",
  },
  {
    id: "compress-pdf",
    title: "Compress PDF",
    desc: "Optimize PDF streams and shrink file size cleanly.",
    icon: <Minimize2 className="w-6 h-6" />,
    accent: "from-emerald-500 to-teal-600",
  },
  {
    id: "pdf-to-word",
    title: "PDF to Word",
    desc: "Convert PDF pages into editable .docx Word documents.",
    icon: <FileText className="w-6 h-6" />,
    accent: "from-sky-500 to-indigo-600",
  },
  {
    id: "word-to-pdf",
    title: "Word to PDF",
    desc: "Convert .docx documents into crisp styled PDFs.",
    icon: <FileUp className="w-6 h-6" />,
    accent: "from-amber-500 to-orange-600",
  },
  {
    id: "compare-pdf",
    title: "Compare PDF",
    desc: "Compare two PDFs for text changes, similarity score, and structural integrity.",
    icon: <Columns2 className="w-6 h-6" />,
    accent: "from-violet-500 to-purple-600",
  },
];

function ToolsHubContent() {
  const router = useRouter();
  const [selectedTool, setSelectedTool] = useState<ToolId | null>(null);

  if (selectedTool) {
    return (
      <PdfUtilityRunner
        tool={selectedTool}
        onBack={() => setSelectedTool(null)}
        onOpenInStudio={(doc) => router.push(`/studio?docId=${doc.doc_id}`)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1300px] w-full px-4 sm:px-6 py-10 space-y-8">
      <div className="text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          <Wrench className="w-3.5 h-3.5 text-[#e5322d]" />
          PDF Utilities
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Merge, Split, Compress &amp; Convert PDFs
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Process any PDF or Word file and send the output straight into DocModify Studio for
          exact-style text editing.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSelectedTool(t.id)}
            className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] p-6 shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-white/20 transition cursor-pointer group"
          >
            <div className="h-11 w-11 rounded-lg bg-red-50 dark:bg-red-500/10 text-[#e5322d] flex items-center justify-center transition group-hover:bg-[#e5322d] group-hover:text-white">
              {t.icon}
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              {t.title}
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.desc}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ToolsHubPage() {
  return (
    <AuthGuard>
      <ToolsHubContent />
    </AuthGuard>
  );
}

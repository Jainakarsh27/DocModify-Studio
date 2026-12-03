"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, FileUp, Layers, Minimize2, Scissors, Wrench } from "lucide-react";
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
        <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 dark:bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-300">
          <Wrench className="w-3.5 h-3.5" />
          PDF Utilities Hub
        </div>
        <h1 className="mt-3 text-3xl font-black text-slate-900 dark:text-white">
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
            className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-sm hover:shadow-xl hover:border-indigo-300 transition cursor-pointer group"
          >
            <div
              className={`h-12 w-12 rounded-xl bg-gradient-to-br ${t.accent} text-white flex items-center justify-center shadow-md group-hover:scale-105 transition`}
            >
              {t.icon}
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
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

"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Search, Sparkles, Type, UploadCloud } from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import { listFonts, uploadCustomFont } from "@/lib/api";

function FontsVaultContent() {
  const [fonts, setFonts] = useState<{ name: string; source: "custom" | "library" }[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "custom" | "library">("all");
  const [sampleText, setSampleText] = useState("Thanks for riding, John Doe — Total ₹1,567.09");
  const [status, setStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const res = await listFonts();
      setFonts(res.fonts || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (file: File) => {
    try {
      const res = await uploadCustomFont(file);
      setStatus(`Installed "${res.uploaded}" (${res.total} fonts ready).`);
      await load();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Upload failed");
    }
  };

  const visible = fonts.filter((f) => {
    if (filter !== "all" && f.source !== filter) return false;
    if (query.trim() && !f.name.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-[1380px] w-full px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Type className="w-4 h-4" />
            Font Library &amp; Brand Kits
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
            {fonts.length} Installed Static TTF Fonts
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Google Docs, Microsoft Office-compatible, Indian e-commerce (₹ ready), plus your
            custom licensed `.ttf` / `.otf` fonts.
          </p>
        </div>

        <div>
          <input
            ref={inputRef}
            type="file"
            accept=".ttf,.otf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            Upload Custom Font (.ttf / .otf)
          </button>
        </div>
      </div>

      {status && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {status}
        </div>
      )}

      {/* Search + Live Sample Preview Input */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search fonts (e.g. Inter, Poppins, Mukta)..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div className="md:col-span-5">
          <input
            type="text"
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            placeholder="Type sample preview text..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div className="md:col-span-3 flex gap-1.5">
          {(["all", "custom", "library"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`flex-1 rounded-xl py-2 text-xs font-bold capitalize cursor-pointer ${
                filter === tab
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((f) => (
          <div
            key={`${f.source}-${f.name}`}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {f.name}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  f.source === "custom"
                    ? "bg-fuchsia-100 text-fuchsia-700"
                    : "bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                }`}
              >
                {f.source === "custom" ? "Custom Brand" : "Open Source"}
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 truncate">{sampleText}</p>
            <div className="text-[10px] text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-indigo-400" />
              Ready for PDF &amp; OCR exact-size rendering
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FontsVaultPage() {
  return (
    <AuthGuard>
      <FontsVaultContent />
    </AuthGuard>
  );
}

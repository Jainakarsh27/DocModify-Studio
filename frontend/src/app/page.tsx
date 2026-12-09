"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  MousePointerClick,
  Palette,
  PenTool,
  ScanText,
  ShieldCheck,
  Sparkles,
  Type,
  UploadCloud,
  Wand2,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { loadSampleDocument, uploadDocument } from "@/lib/api";

export default function LandingHomePage() {
  const router = useRouter();
  const { user } = useApp();
  const [sliderPos, setSliderPos] = useState(52);
  const [showcaseTab, setShowcaseTab] = useState<"vector" | "mixed" | "replace">("vector");
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    if (!user) {
      router.push("/login?next=/studio");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const doc = await uploadDocument(file);
      router.push(`/studio?docId=${doc.doc_id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSample = async (kind: "project-pdf" | "assignment-docx" | "invoice-pdf" | "contract-docx") => {
    if (!user) {
      router.push("/login?next=/studio");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const doc = await loadSampleDocument(kind);
      router.push(`/studio?docId=${doc.doc_id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load sample");
    } finally {
      setBusy(false);
    }
  };

  const features = [
    {
      title: "Click Directly on PDF Text",
      desc: "Hover & click any heading, date, or paragraph right on the rendered PDF page to modify inline.",
      icon: <MousePointerClick className="w-5 h-5" />,
      color: "from-rose-600 to-red-500",
    },
    {
      title: "Mixed PDF + Embedded Image OCR",
      desc: "Detects & edits text inside embedded screenshots or scans on mixed PDF pages without touching vector text.",
      icon: <ScanText className="w-5 h-5" />,
      color: "from-orange-500 to-rose-500",
    },
    {
      title: "Replace Embedded PDF Images",
      desc: "Swap diagrams, badges, or figures directly inside existing PDFs in place with Undo/Redo support.",
      icon: <ImageIcon className="w-5 h-5" />,
      color: "from-teal-500 to-cyan-600",
    },
    {
      title: "115+ Fonts & Signatures",
      desc: "Includes Google Docs, LaTeX Serif & Office-compatible fonts plus drawn/PNG signatures.",
      icon: <Type className="w-5 h-5" />,
      color: "from-emerald-500 to-teal-600",
    },
    {
      title: "Word, Excel & PowerPoint",
      desc: "XML run-level Word editing, Excel cell/number format preservation, and PPTX slide edits.",
      icon: <FileSpreadsheet className="w-5 h-5" />,
      color: "from-amber-500 to-orange-600",
    },
    {
      title: "SQLite Vault & Bulk Templates",
      desc: "Private per-user document storage, persistent edit audit history, and {{student}}/{{course}} bulk generation.",
      icon: <Database className="w-5 h-5" />,
      color: "from-cyan-500 to-sky-600",
    },
  ];

  const demos = {
    vector: {
      badge: "Exact-Font Vector PDF Edit",
      title: "100% Exact Point Size, Weight & Color Preservation",
      prompt:
        'Prompt: Change "John Doe" to "Bob Miller", "Draft Proposal (v1)" to "Final Submission (v2)", "Nov 14, 2026" to "Dec 08, 2026"',
      summary:
        "Redacts only the targeted characters and re-renders using matched static TTF fonts at the exact 17.0pt / 13.0pt / 10.5pt coordinates — preserving right-column alignment and dark header contrast.",
      telemetry: "17.0pt Bold • 10.5pt Regular • Zero Layout Shift",
      beforeImg: "/demos/vector-before.png",
      afterImg: "/demos/vector-after.png",
      beforeCaption: "Original Synopsis PDF (John Doe • Draft v1)",
      afterCaption: "Modified PDF (Bob Miller • Final Submission v2)",
    },
    mixed: {
      badge: "Mixed Page (Vector Text + Embedded Image)",
      title: "Edit Text Inside an Image Embedded in a Normal PDF",
      prompt: 'Prompt: Change "Jane Smith" to "Bob Miller" and "Draft Copy" to "Verified Copy"',
      summary:
        "Pages with both regular PDF headings and embedded lab scan/diagram images are handled selectively: RapidOCR modifies text inside the embedded raster image in place while leaving surrounding vector PDF fonts 100% vector.",
      telemetry: "Vector Header Untouched • Embedded Image Updated via OCR",
      beforeImg: "/demos/mixed-before.png",
      afterImg: "/demos/mixed-after.png",
      beforeCaption: "Original Lab PDF (Embedded Card: Jane Smith • Draft Copy)",
      afterCaption: "Modified Lab PDF (Embedded Card: Bob Miller • Verified Copy)",
    },
    replace: {
      badge: "In-Place Embedded Image Replacement",
      title: "Swap Diagrams, Department Seals & Badges Inside Existing PDFs",
      prompt: "Action: Studio -> Replace Images -> Select embedded badge #xref -> Upload FACULTY_APPROVED.png",
      summary:
        "Automatically detects every embedded raster image inside uploaded PDFs, displays clickable thumbnails + OCR text inside the Studio modal, and swaps the image bytes at the exact original bounding box.",
      telemetry: "PyMuPDF In-Place XObject Swap • Full Undo/Redo History",
      beforeImg: "/demos/replace-before.png",
      afterImg: "/demos/replace-after.png",
      beforeCaption: "Original Thesis Cover PDF (Embedded DRAFT REVIEW)",
      afterCaption: "Updated PDF (In-Place Swap to FACULTY APPROVED)",
    },
  } as const;

  const activeDemo = demos[showcaseTab];

  return (
    <div className="relative overflow-hidden">
      {/* Clean Architectural Light Workspace Hero */}
      <section className="relative mx-auto max-w-[1380px] px-4 sm:px-6 pt-10 pb-14 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Hero Copy + Quick Upload */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7 space-y-5"
          >
            <div className="inline-flex items-center gap-2 rounded-md bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 shadow-2xs">
              <Layers className="w-3.5 h-3.5 text-[#e5322d]" />
              Exact-Layout PDF, OCR &amp; Office Editor
            </div>

            <h1 className="text-4xl sm:text-5xl xl:text-[56px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]">
              Modify Any PDF, Word, Excel or Image{" "}
              <span className="text-[#e5322d]">In Seconds.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Click directly on text inside your document, describe edits in plain English, or apply
              batch rules — with <strong>115+ fonts</strong>, <strong>Undo/Redo</strong>,{" "}
              <strong>Digital Signatures</strong>, and <strong>Scanned Image OCR</strong>.
            </p>

            {/* Instant Dropzone Card */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFile(f);
              }}
              className={`rounded-2xl border bg-white dark:bg-[#14171c] p-5 transition-all shadow-sm ${
                dragActive
                  ? "border-emerald-500 ring-2 ring-emerald-500/20"
                  : "border-slate-200 dark:border-white/15"
              }`}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = "";
                }}
              />
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.02] p-4">
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-red-50 dark:bg-red-500/15 text-[#e5322d] flex items-center justify-center shrink-0">
                    {busy ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Drop any file here to open in Studio
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      PDF, Image PDF, Word (.docx), Excel (.xlsx), PPTX, PNG/JPG
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {user ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => fileRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs cursor-pointer disabled:opacity-50 transition"
                      >
                        Upload File
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <Link
                        href="/studio"
                        className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-white transition"
                      >
                        Open Studio
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        href="/login?next=/studio"
                        className="inline-flex items-center gap-2 rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition"
                      >
                        <UploadCloud className="w-4 h-4" />
                        Select File to Edit
                      </Link>
                      <Link
                        href="/register?next=/studio"
                        className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-white transition"
                      >
                        Create Account
                      </Link>
                    </>
                  )}
                </div>
              </div>

              {err && (
                <div className="mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                  {err}
                </div>
              )}

              <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-white/10 flex flex-wrap items-center gap-2 text-xs">
                {user ? (
                  <>
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      Try a sample:
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSample("project-pdf")}
                      className="rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 px-2.5 py-1 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      Project Report PDF
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSample("assignment-docx")}
                      className="rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 px-2.5 py-1 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      Lab Report Word
                    </button>
                    <Link
                      href="/tools"
                      className="ml-auto font-semibold text-[#e5322d] hover:underline"
                    >
                      Merge / Split / Compress PDF →
                    </Link>
                  </>
                ) : (
                  <div className="w-full flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                    <span>
                      Free workspace with PDF, OCR, Office editing, 115+ fonts &amp; private Vault.
                    </span>
                    <Link
                      href="/login"
                      className="font-semibold text-slate-900 dark:text-white hover:text-[#e5322d] shrink-0"
                    >
                      Sign In →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          {/* Right Interactive Before / After Comparison Card */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-5"
          >
            <div className="rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#14171c] p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Before / After Comparison
                </span>
                <span className="rounded-md bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  100% Style Locked
                </span>
              </div>

              {/* Draggable Comparison Sheet */}
              <div className="relative h-72 rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden select-none bg-slate-50">
                {/* AFTER Layer */}
                <div className="absolute inset-0 bg-white p-6 flex flex-col justify-between text-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="text-base sm:text-lg font-extrabold tracking-tight">CS-402 CAPSTONE REPORT</span>
                    <span className="rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[11px] font-semibold">
                      Modified (v1)
                    </span>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Student Author</div>
                    <div className="text-2xl font-bold text-slate-900">Bob Miller</div>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                    <span className="text-sm font-semibold text-slate-600">Submission Track</span>
                    <span className="text-xl sm:text-2xl font-extrabold text-emerald-700">Final Ready (v2)</span>
                  </div>
                </div>

                {/* BEFORE Layer */}
                <div
                  className="absolute inset-0 bg-[#f8fafc] p-6 flex flex-col justify-between text-slate-900"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <span className="text-base sm:text-lg font-extrabold tracking-tight">CS-402 CAPSTONE REPORT</span>
                    <span className="rounded-md bg-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-semibold">
                      Original (v0)
                    </span>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Student Author</div>
                    <div className="text-2xl font-bold text-slate-900">John Doe</div>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                    <span className="text-sm font-semibold text-slate-600">Submission Track</span>
                    <span className="text-xl sm:text-2xl font-extrabold text-[#e5322d]">Draft Review (v1)</span>
                  </div>
                </div>

                {/* Clean Divider Handle */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-800 pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-8 w-8 rounded-full bg-white border-2 border-slate-800 text-slate-900 shadow-md flex items-center justify-center text-xs font-bold">
                    ↔
                  </div>
                </div>

                <input
                  type="range"
                  min={8}
                  max={92}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  aria-label="Before and after comparison slider"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                />
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Drag divider to compare Original vs Modified</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Original layout intact
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Live Output Comparison Section */}
      <section className="mx-auto max-w-[1380px] px-4 sm:px-6 pb-16 space-y-10">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-wider text-[#e5322d]">
                Real Output Examples
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                See Every Document Capability in Action
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Inspect actual Before &amp; After renders produced across vector PDFs, mixed
                vector+image PDFs, and embedded image swaps.
              </p>
            </div>

            <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 dark:bg-white/5 p-1 border border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowcaseTab("vector")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  showcaseTab === "vector"
                    ? "bg-white dark:bg-[#1e2229] text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                1. Exact-Font PDF
              </button>
              <button
                type="button"
                onClick={() => setShowcaseTab("mixed")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  showcaseTab === "mixed"
                    ? "bg-white dark:bg-[#1e2229] text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                2. Mixed PDF + Image OCR
              </button>
              <button
                type="button"
                onClick={() => setShowcaseTab("replace")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  showcaseTab === "replace"
                    ? "bg-white dark:bg-[#1e2229] text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                3. Swap Image Inside PDF
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0d1014] border border-slate-200 dark:border-white/10 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                {activeDemo.badge} — {activeDemo.title}
              </span>
              <span className="rounded-md bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                {activeDemo.telemetry}
              </span>
            </div>
            <div className="rounded-lg bg-[#14161b] text-slate-100 px-3.5 py-2 text-xs font-mono">
              {activeDemo.prompt}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeDemo.summary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0d1014] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-md bg-slate-200 dark:bg-white/15 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  BEFORE (Original v0)
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {activeDemo.beforeCaption}
                </span>
              </div>
              <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-white shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeDemo.beforeImg}
                  alt={activeDemo.beforeCaption}
                  className="w-full h-auto object-contain"
                />
              </div>
            </div>

            <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/30 dark:bg-emerald-950/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-md bg-emerald-600 text-white px-2 py-0.5 text-[11px] font-bold">
                  AFTER (Modified v1)
                </span>
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  {activeDemo.afterCaption}
                </span>
              </div>
              <div className="rounded-lg overflow-hidden border border-emerald-200 dark:border-emerald-500/30 bg-white shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeDemo.afterImg}
                  alt={activeDemo.afterCaption}
                  className="w-full h-auto object-contain"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Studio Architecture Showcase Card */}
        <div className="rounded-2xl border border-slate-800 bg-[#14161b] text-white p-6 sm:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 overflow-hidden rounded-xl border border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/demos/studio-showcase.jpg"
              alt="DocModify Studio Architecture: PDF, Word DOCX, Excel XLSX, Embedded Images & 115+ Fonts"
              className="w-full h-auto object-cover"
            />
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Multi-Format Architecture
            </div>
            <h3 className="text-2xl sm:text-3xl font-extrabold leading-tight">
              One Studio for Vector PDFs, Scanned Scans, Office Docs &amp; Custom Fonts
            </h3>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Inspect every font metric, click directly on rendered text or embedded images, organize
              pages, place transparent signatures, and keep full edit history in your private
              account vault.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1">
                <div className="font-bold text-white">Vector &amp; OCR Hybrid</div>
                <p className="text-zinc-400">
                  Edits PDF spans in vector space and embedded screenshots via RapidOCR without
                  flattening pages.
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1">
                <div className="font-bold text-white">XML Run Preservation</div>
                <p className="text-zinc-400">
                  Updates Word, Excel &amp; PowerPoint runs cleanly while locking cell styles and
                  table borders.
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1">
                <div className="font-bold text-white">115+ Fonts + Custom TTF</div>
                <p className="text-zinc-400">
                  Includes Noto Serif, DM Sans, Inter, Roboto, plus instant licensed .ttf/.otf font
                  upload.
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1">
                <div className="font-bold text-white">PostgreSQL Vault &amp; History</div>
                <p className="text-zinc-400">
                  Saves user files, edit versions, templates, and activity logs across every login.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto max-w-[1380px] px-4 sm:px-6 pb-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Built for Students, Researchers &amp; Teams
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Everything you need across Project Reports, Academic PDFs, Office Docs, Fonts,
            Signatures &amp; Bulk Templates.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f, idx) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.25, delay: idx * 0.04 }}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] p-6 shadow-2xs hover:shadow-md hover:border-slate-300 dark:hover:border-white/20 transition"
            >
              <div className="h-10 w-10 rounded-lg bg-red-50 dark:bg-red-500/10 text-[#e5322d] flex items-center justify-center mb-4">
                {f.icon}
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {f.title}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {f.desc}
              </p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="mx-auto max-w-[1380px] px-4 sm:px-6 pb-16">
        <div className="rounded-2xl border border-slate-800 bg-[#14161b] p-8 sm:p-10 text-white shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ShieldCheck className="w-4 h-4 text-[#e5322d]" />
              Ready for Everyday Workflows
            </div>
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {user
                ? "Your Studio & Document Vault are ready"
                : "Sign in or create a free account to start editing"}
            </h3>
            <p className="text-sm text-zinc-400">
              Save your modified files, edit versions, and custom `.ttf` fonts securely in your
              private Document Vault.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            {user ? (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-lg bg-white text-slate-900 hover:bg-slate-100 px-5 py-2.5 text-sm font-bold transition"
                >
                  Open Vault
                </Link>
                <Link
                  href="/studio"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-5 py-2.5 text-sm font-bold text-white transition"
                >
                  <Wand2 className="w-4 h-4" />
                  Open Studio
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login?next=/studio"
                  className="rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-5 py-2.5 text-sm font-bold text-white transition"
                >
                  Sign In / Google
                </Link>
                <Link
                  href="/register?next=/studio"
                  className="inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 px-5 py-2.5 text-sm font-bold text-white transition"
                >
                  Create Free Account
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200/80 dark:border-white/10 py-6 px-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-center gap-6">
        <span className="font-bold text-slate-700 dark:text-slate-200">DocModify Studio</span>
        <Link href="/studio" className="hover:underline">
          Studio
        </Link>
        <Link href="/dashboard" className="hover:underline">
          Document Vault
        </Link>
        <Link href="/tools" className="hover:underline">
          PDF Tools
        </Link>
        <Link href="/fonts" className="hover:underline">
          Font Library
        </Link>
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          PDF • OCR • DOCX • XLSX • PPTX
        </span>
      </footer>
    </div>
  );
}

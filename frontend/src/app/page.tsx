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
      desc: "Hover & click any name, number, or amount right on the rendered PDF page to modify inline.",
      icon: <MousePointerClick className="w-5 h-5" />,
      color: "from-indigo-500 to-blue-600",
    },
    {
      title: "Mixed PDF + Embedded Image OCR",
      desc: "Detects & edits text inside embedded screenshots or scans on mixed PDF pages without touching vector text.",
      icon: <ScanText className="w-5 h-5" />,
      color: "from-fuchsia-500 to-rose-500",
    },
    {
      title: "Replace Embedded PDF Images",
      desc: "Swap company stamps, logos, or photos directly inside existing PDFs in place with Undo/Redo support.",
      icon: <ImageIcon className="w-5 h-5" />,
      color: "from-violet-500 to-purple-600",
    },
    {
      title: "115+ Fonts & Signatures",
      desc: "Includes Google Docs, Office-compatible & Indian e-commerce fonts (₹ ready) plus drawn/PNG signatures.",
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
      {/* Aurora Mesh Background */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_at_top_left,_rgba(99,102,241,0.18),transparent_55%),radial-gradient(ellipse_at_top_right,_rgba(217,70,239,0.16),transparent_55%)]" />

      {/* Hero Section */}
      <section className="relative mx-auto max-w-[1380px] px-4 sm:px-6 pt-10 pb-16 lg:pt-14 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Hero Copy + Quick Upload */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-100/90 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 px-3.5 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
              <Sparkles className="w-3.5 h-3.5" />
              Same-to-Same Font, Size, Color &amp; Layout Preservation
            </div>

            <h1 className="text-4xl sm:text-5xl xl:text-6xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.08]">
              Modify Any{" "}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 bg-clip-text text-transparent">
                PDF, Word, Excel or Image
              </span>{" "}
              In Seconds.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Click directly on text inside your document, run natural prompts, or apply batch rules
              — with <strong>115+ built-in fonts</strong>, <strong>Undo/Redo</strong>,{" "}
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
              className={`rounded-2xl border-2 border-dashed p-5 transition-all bg-white/90 dark:bg-[#171a26]/90 backdrop-blur-md shadow-xl ${
                dragActive
                  ? "border-fuchsia-500 scale-[1.01] bg-indigo-50"
                  : "border-indigo-300 dark:border-indigo-500/40"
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
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white flex items-center justify-center shadow-md shrink-0">
                    {busy ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <UploadCloud className="w-6 h-6" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Drop any file here to open straight in Studio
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
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md cursor-pointer disabled:opacity-50"
                      >
                        Upload File
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <Link
                        href="/studio"
                        className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/10 hover:bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-800 dark:text-white transition"
                      >
                        Open Studio
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        href="/login?next=/studio"
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md"
                      >
                        <Lock className="w-4 h-4" />
                        Sign In to Upload &amp; Edit
                      </Link>
                      <Link
                        href="/register?next=/studio"
                        className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/10 hover:bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-800 dark:text-white transition"
                      >
                        Create Account
                      </Link>
                    </>
                  )}
                </div>
              </div>

              {err && (
                <div className="mt-3 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                  {err}
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center gap-2 text-xs">
                {user ? (
                  <>
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      Quick test:
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSample("project-pdf")}
                      className="rounded-lg bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 px-3 py-1 font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                    >
                      Sample Project PDF
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSample("assignment-docx")}
                      className="rounded-lg bg-fuchsia-50 dark:bg-fuchsia-500/15 hover:bg-fuchsia-100 px-3 py-1 font-bold text-fuchsia-700 dark:text-fuchsia-300 cursor-pointer"
                    >
                      Sample Lab Report
                    </button>
                    <Link
                      href="/tools"
                      className="ml-auto font-bold text-violet-600 dark:text-violet-300 hover:underline"
                    >
                      Merge / Split / Compress PDF →
                    </Link>
                  </>
                ) : (
                  <div className="w-full flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Lock className="w-3.5 h-3.5 text-indigo-500" />
                      Studio, Vault, PDF Tools &amp; 115+ Font Library unlock after sign-in.
                    </span>
                    <Link
                      href="/login"
                      className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                    >
                      Sign In →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          {/* Right Interactive Before / After Comparison Graphic */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="rounded-3xl border border-indigo-200/80 dark:border-white/15 bg-white dark:bg-[#161822] p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  <Palette className="w-3.5 h-3.5" />
                  Interactive Before / After Preview
                </span>
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  Exact 24.0pt • #0F172A
                </span>
              </div>

              {/* Draggable Comparison Mockup */}
              <div className="relative h-72 rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden select-none bg-slate-50">
                {/* AFTER Layer (Full width underneath) */}
                <div className="absolute inset-0 bg-white p-6 flex flex-col justify-between text-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="text-base sm:text-lg font-black tracking-tight">CS-402 CAPSTONE REPORT</span>
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                      Modified (v1)
                    </span>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Student Author</div>
                    <div className="text-2xl font-extrabold text-slate-900">Bob Miller</div>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                    <span className="text-sm font-bold text-slate-600">Submission Track</span>
                    <span className="text-xl sm:text-2xl font-black text-indigo-600">Final Ready (v2)</span>
                  </div>
                </div>

                {/* BEFORE Layer (Clipped by sliderPos) */}
                <div
                  className="absolute inset-0 bg-[#f8fafc] p-6 flex flex-col justify-between text-slate-900"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <span className="text-base sm:text-lg font-black tracking-tight">CS-402 CAPSTONE REPORT</span>
                    <span className="rounded-full bg-slate-200 text-slate-700 px-2.5 py-0.5 text-[11px] font-bold">
                      Original (v0)
                    </span>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Student Author</div>
                    <div className="text-2xl font-extrabold text-slate-900">John Doe</div>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                    <span className="text-sm font-bold text-slate-600">Submission Track</span>
                    <span className="text-xl sm:text-2xl font-black text-indigo-600">Draft Review (v1)</span>
                  </div>
                </div>

                {/* Divider Line */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-indigo-600 shadow-[0_0_12px_rgba(79,70,229,0.8)] pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-8 w-8 rounded-full bg-indigo-600 text-white shadow-lg flex items-center justify-center text-xs font-black">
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
                <span>Drag slider to compare Original vs Modified</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                  100% Font Size &amp; Color Locked
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Visual Project Showcase & Real Engine Demo Section */}
      <section className="mx-auto max-w-[1380px] px-4 sm:px-6 pb-16 space-y-10">
        {/* Interactive Real Engine Before/After Demo */}
        <div className="rounded-3xl border border-indigo-200/80 dark:border-white/15 bg-white/95 dark:bg-[#161822] p-6 sm:p-8 shadow-xl space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-100 dark:bg-fuchsia-500/15 px-3 py-1 text-xs font-extrabold text-fuchsia-700 dark:text-fuchsia-300">
                <Sparkles className="w-3.5 h-3.5" />
                Live Project Showcase — Real Engine Output
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                See Every Document &amp; Image-PDF Capability in Action
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Switch between demos below to inspect actual Before &amp; After renders produced by
                DocModify Studio across vector PDFs, mixed vector+image PDFs, and embedded image
                swaps.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowcaseTab("vector")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  showcaseTab === "vector"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md"
                    : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-indigo-50"
                }`}
              >
                1. Exact-Font PDF
              </button>
              <button
                type="button"
                onClick={() => setShowcaseTab("mixed")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  showcaseTab === "mixed"
                    ? "bg-gradient-to-r from-fuchsia-600 to-rose-600 text-white shadow-md"
                    : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-fuchsia-50"
                }`}
              >
                2. Mixed PDF + Image OCR
              </button>
              <button
                type="button"
                onClick={() => setShowcaseTab("replace")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  showcaseTab === "replace"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md"
                    : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-emerald-50"
                }`}
              >
                3. Swap Image Inside PDF
              </button>
            </div>
          </div>

          {/* Prompt & Details Bar */}
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0f1118] border border-slate-200 dark:border-white/10 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">
                {activeDemo.badge} — {activeDemo.title}
              </span>
              <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/15 px-3 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {activeDemo.telemetry}
              </span>
            </div>
            <div className="rounded-xl bg-slate-900 text-indigo-200 px-3.5 py-2 text-xs font-mono">
              {activeDemo.prompt}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeDemo.summary}
            </p>
          </div>

          {/* Real Side-by-Side Before & After Images */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-100/80 dark:bg-[#0f1118] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-slate-200 dark:bg-white/15 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                  BEFORE (Original v0)
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {activeDemo.beforeCaption}
                </span>
              </div>
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeDemo.beforeImg}
                  alt={activeDemo.beforeCaption}
                  className="w-full h-auto object-contain"
                />
              </div>
            </div>

            <div className="rounded-2xl border-2 border-emerald-400/70 dark:border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-emerald-500 text-slate-950 px-2.5 py-0.5 text-[11px] font-extrabold">
                  AFTER (Modified v1)
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {activeDemo.afterCaption}
                </span>
              </div>
              <div className="rounded-xl overflow-hidden border border-emerald-200 dark:border-emerald-500/30 bg-white shadow-md">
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

        {/* Studio Architecture & Multi-Format Showcase Card */}
        <div className="rounded-3xl border border-indigo-200/70 dark:border-white/15 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-6 sm:p-10 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/demos/studio-showcase.jpg"
              alt="DocModify Studio Architecture: PDF, Word DOCX, Excel XLSX, Embedded Images & 115+ Fonts"
              className="w-full h-auto object-cover"
            />
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-bold text-indigo-200">
              <Palette className="w-3.5 h-3.5 text-fuchsia-300" />
              Complete Document &amp; Image Architecture
            </div>
            <h3 className="text-2xl sm:text-3xl font-black leading-tight">
              One Studio for Vector PDFs, Scanned Image PDFs, Office Suites &amp; Font Packs
            </h3>
            <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
              Built for teams and high-precision document workflows: inspect every font metric, click
              directly on rendered lines or embedded images, organize pages, apply transparent
              signatures, and track every version in your private SQLite Vault.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white/10 border border-white/10 p-3 space-y-1">
                <div className="font-extrabold text-emerald-300">Vector &amp; OCR Hybrid</div>
                <p className="text-indigo-100/80">
                  Edits PDF spans in vector space and embedded screenshots via RapidOCR without
                  flattening pages.
                </p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/10 p-3 space-y-1">
                <div className="font-extrabold text-fuchsia-300">XML Run Preservation</div>
                <p className="text-indigo-100/80">
                  Updates Word, Excel &amp; PowerPoint runs at the XML level with cell styles &amp; table
                  formats locked.
                </p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/10 p-3 space-y-1">
                <div className="font-extrabold text-sky-300">115+ Fonts + Custom TTF</div>
                <p className="text-indigo-100/80">
                  Ships with Noto Serif, Plus Jakarta Sans, Inter, and instant licensed .ttf/.otf font
                  upload.
                </p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/10 p-3 space-y-1">
                <div className="font-extrabold text-amber-300">SQLite Auth &amp; Audit Log</div>
                <p className="text-indigo-100/80">
                  Protects user files, edit history, templates, and login records securely across
                  sessions.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto max-w-[1380px] px-4 sm:px-6 pb-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
            Built for Students, Researchers &amp; Teams
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Everything you need across Project Reports, Academic PDFs, Office Docs, Fonts, Signatures &amp;
            Bulk Templates.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f, idx) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.3, delay: idx * 0.05 }}
              className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-sm hover:shadow-lg transition"
            >
              <div
                className={`h-11 w-11 rounded-xl bg-gradient-to-br ${f.color} text-white flex items-center justify-center shadow-md mb-4`}
              >
                {f.icon}
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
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
        <div className="rounded-3xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 p-8 sm:p-10 text-white shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-100">
              <ShieldCheck className="w-4 h-4" />
              Ready for Testing &amp; Launch
            </div>
            <h3 className="text-2xl sm:text-3xl font-black">
              {user
                ? "Your Studio & SQL Vault are unlocked"
                : "Sign in or create an account to start editing"}
            </h3>
            <p className="text-sm text-indigo-100">
              Save your modified files, edit history, and custom brand `.ttf` fonts securely in your
              private SQL Document Vault.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            {user ? (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 px-5 py-3 text-sm font-extrabold shadow-md transition"
                >
                  Open Vault
                </Link>
                <Link
                  href="/studio"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-950/30 hover:bg-slate-950/45 border border-white/25 px-5 py-3 text-sm font-extrabold text-white transition"
                >
                  <Wand2 className="w-4 h-4" />
                  Open Studio
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login?next=/studio"
                  className="rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 px-5 py-3 text-sm font-extrabold shadow-md transition"
                >
                  Login / Google Sign-In
                </Link>
                <Link
                  href="/register?next=/studio"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-950/30 hover:bg-slate-950/45 border border-white/25 px-5 py-3 text-sm font-extrabold text-white transition"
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

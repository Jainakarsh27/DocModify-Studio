"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  Columns2,
  Download,
  Eraser,
  FileCheck2,
  FileSpreadsheet,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  MousePointerClick,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  UploadCloud,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  applyAiEdit,
  applyDirectOperations,
  createFromText,
  detectTemplatePlaceholders,
  downloadViaBlob,
  generateBulkFromTemplate,
  getDocument,
  listFonts,
  loadSampleDocument,
  organizePdfPages,
  redoDocument,
  replaceEmbeddedPdfImage,
  resetDocument,
  resolveBackendUrl,
  saveTemplate,
  stampImageOnPdf,
  undoDocument,
  uploadCustomFont,
  uploadDocument,
} from "@/lib/api";
import type {
  AppliedChange,
  DocumentSession,
  DocxParagraphBlock,
  DocxTableBlock,
} from "@/types/doc";

interface BatchRow {
  id: string;
  op: "replace" | "insert_after" | "delete";
  target: string;
  replacement: string;
}

interface ChangeLogItem {
  id: string;
  label: string;
  summary?: string;
  planner: string;
  changes: AppliedChange[];
  downloadUrl: string;
  time: string;
}

const LS_KEY_OPENAI = "docucraft_openai_api_key";

export default function StudioWorkspace() {
  const searchParams = useSearchParams();
  const initialDocId = searchParams.get("docId");

  const [session, setSession] = useState<DocumentSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Paste text box
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [pasteFormat, setPasteFormat] = useState<"docx" | "pdf">("docx");

  // Preview controls, direct click overlays & inline edit
  const [zoom, setZoom] = useState(100);
  const [compareMode, setCompareMode] = useState(false);
  const [overlayEnabled, setOverlayEnabled] = useState(true);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [inlineTarget, setInlineTarget] = useState("");
  const [inlineReplacement, setInlineReplacement] = useState("");
  const [popoverEdit, setPopoverEdit] = useState<{
    page: number;
    leftPct: number;
    topPct: number;
    target: string;
    value: string;
  } | null>(null);

  // Font stats & custom upload
  const [fontCount, setFontCount] = useState(0);
  const fontInputRef = useRef<HTMLInputElement>(null);

  // Export dropdown
  const [showExportMenu, setShowExportMenu] = useState(false);

  // Signature / Stamp Modal
  const [showSigModal, setShowSigModal] = useState(false);
  const [sigPage, setSigPage] = useState(1);
  const [sigPos, setSigPos] = useState<"bottom-right" | "bottom-left" | "top-right">("bottom-right");
  const [sigWidthPct, setSigWidthPct] = useState(22);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const sigFileRef = useRef<HTMLInputElement>(null);
  const isDrawingRef = useRef(false);

  // Page Organizer Modal
  const [showOrgModal, setShowOrgModal] = useState(false);
  const [orgPages, setOrgPages] = useState<{ origPage: number; rot: number }[]>([]);

  // Embedded Image Replacer Modal
  const [showEmbModal, setShowEmbModal] = useState(false);
  const [selectedEmb, setSelectedEmb] = useState<{ xref: number; page: number } | null>(null);
  const embFileRef = useRef<HTMLInputElement>(null);

  // Modification Console (Prompt + Batch + Templates)
  const [modeTab, setModeTab] = useState<"prompt" | "batch" | "templates">("prompt");
  const [promptInput, setPromptInput] = useState("");
  const [batchRows, setBatchRows] = useState<BatchRow[]>([
    { id: "row-1", op: "replace", target: "", replacement: "" },
  ]);

  // Templates state
  const [placeholders, setPlaceholders] = useState<string[]>([]);
  const [tplName, setTplName] = useState("My_Template");
  const [tplRows, setTplRows] = useState<Record<string, string>[]>([{}]);
  const [bulkResultUrl, setBulkResultUrl] = useState<string | null>(null);

  // Optional OpenAI Key, Antigravity Composer State & History
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [openAiKey, setOpenAiKey] = useState("");
  const [selectedModel, setSelectedModel] = useState<
    "smart-local" | "gemini-2.5-flash" | "gpt-4o-mini" | "gpt-4o"
  >("smart-local");
  const [aiDragActive, setAiDragActive] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [attachedImageMode, setAttachedImageMode] = useState<"stamp" | "replace-image" | "open-ocr">("stamp");
  const aiFileInputRef = useRef<HTMLInputElement>(null);
  const [logs, setLogs] = useState<ChangeLogItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(LS_KEY_OPENAI) || "" : "";
    setOpenAiKey(saved);
    listFonts()
      .then((f) => setFontCount(f.total))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!initialDocId) return;
    setBusy(true);
    getDocument(initialDocId)
      .then((doc) => {
        setSession(doc);
        setPopoverEdit(null);
        if (doc.history && doc.history.length > 0) {
          setLogs(
            [...doc.history].reverse().map((h, i) => ({
              id: `hist-${h.version}-${i}`,
              label: h.instruction || `Version ${h.version}`,
              planner: h.planner || "SQL Vault History",
              changes: h.changes || [],
              downloadUrl: doc.download_url,
              time: `v${h.version}`,
            }))
          );
        } else {
          setLogs([]);
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : "Could not load document";
        if (msg.toLowerCase().includes("not found") && typeof window !== "undefined") {
          window.history.replaceState(null, "", "/studio");
          setErrorMsg(
            `Document session '${initialDocId}' expired during an earlier server restart. Please re-upload your file — sessions now persist automatically.`
          );
        } else {
          setErrorMsg(msg);
        }
      })
      .finally(() => setBusy(false));
  }, [initialDocId]);

  const syncSessionFromAction = (res: DocumentSession) => {
    setSession((prev) => ({
      ...(prev || res),
      ...res,
      version: res.version,
      max_version: res.max_version ?? res.version,
      can_undo: res.can_undo ?? res.version > 0,
      can_redo: res.can_redo ?? false,
      preview: res.preview,
      download_url: res.download_url,
    }));
  };

  const saveApiKey = (val: string) => {
    setOpenAiKey(val);
    if (typeof window !== "undefined") {
      if (val) localStorage.setItem(LS_KEY_OPENAI, val);
      else localStorage.removeItem(LS_KEY_OPENAI);
    }
  };

  const handleUploadFile = async (file: File) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const doc = await uploadDocument(file);
      setSession(doc);
      setInlineTarget("");
      setInlineReplacement("");
      setPopoverEdit(null);
      setShowPasteBox(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSample = async (kind: "project-pdf" | "assignment-docx" | "invoice-pdf" | "contract-docx") => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const doc = await loadSampleDocument(kind);
      setSession(doc);
      setInlineTarget("");
      setInlineReplacement("");
      setPopoverEdit(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load sample");
    } finally {
      setBusy(false);
    }
  };

  const handlePasteEvent = async (e: React.ClipboardEvent) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      await handleUploadFile(files[0]);
      return;
    }
    const text = e.clipboardData?.getData("text");
    if (text && text.trim()) {
      setShowPasteBox(true);
      setPastedText(text);
    }
  };

  const handleCreateFromPastedText = async () => {
    if (!pastedText.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const doc = await createFromText({
        text: pastedText,
        title: "Pasted_Document",
        format: pasteFormat,
      });
      setSession(doc);
      setShowPasteBox(false);
      setPastedText("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create document");
    } finally {
      setBusy(false);
    }
  };

  const clearAttachedImage = () => {
    if (attachedImage) {
      URL.revokeObjectURL(attachedImage.previewUrl);
      setAttachedImage(null);
    }
  };

  const handleAiComposerFile = async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const isImage = file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp"].includes(ext);
    if (isImage) {
      if (attachedImage) URL.revokeObjectURL(attachedImage.previewUrl);
      const previewUrl = URL.createObjectURL(file);
      setAttachedImage({ file, previewUrl });
      if (!session || session.doc_type !== "pdf") {
        setAttachedImageMode("open-ocr");
      } else if (session.preview.embedded_images && session.preview.embedded_images.length > 0) {
        setAttachedImageMode("stamp");
      } else {
        setAttachedImageMode("stamp");
      }
      return;
    }
    await handleUploadFile(file);
  };

  const handleApplyPrompt = async () => {
    const instruction = promptInput.trim();
    if ((!instruction && !attachedImage) || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      // Case 1: Image attached directly inside Antigravity AI Box
      if (attachedImage) {
        const lower = instruction.toLowerCase();
        const effectiveMode =
          !session || session.doc_type !== "pdf"
            ? "open-ocr"
            : lower.includes("replace image") || lower.includes("swap image") || lower.includes("swap embedded")
            ? "replace-image"
            : attachedImageMode;

        if (effectiveMode === "open-ocr") {
          let activeDoc = await uploadDocument(attachedImage.file);
          setSession(activeDoc);
          setLogs([]);
          if (instruction) {
            const res = await applyAiEdit({
              docId: activeDoc.doc_id,
              instruction,
              openaiApiKey: openAiKey || undefined,
              model: openAiKey && selectedModel !== "smart-local" ? selectedModel : "smart-local",
            });
            syncSessionFromAction(res);
            setLogs((prev) => [
              {
                id: `${Date.now()}`,
                label: `${attachedImage.file.name} • ${instruction}`,
                summary: res.summary,
                planner: res.planner_used,
                changes: res.changes,
                downloadUrl: res.download_url,
                time: new Date().toLocaleTimeString(),
              },
              ...prev,
            ]);
          } else {
            setLogs((prev) => [
              {
                id: `${Date.now()}`,
                label: `Opened image ${attachedImage.file.name} for OCR`,
                summary: "Detected OCR lines from your attached image.",
                planner: "Image OCR Studio",
                changes: [],
                downloadUrl: activeDoc.download_url,
                time: new Date().toLocaleTimeString(),
              },
              ...prev,
            ]);
          }
          clearAttachedImage();
          setPromptInput("");
          return;
        }

        if (session && session.doc_type === "pdf" && effectiveMode === "replace-image") {
          const emb = session.preview.embedded_images || [];
          if (emb.length === 0) {
            throw new Error("No embedded raster images found in this PDF to replace. Switch image action to 'Stamp on PDF'.");
          }
          const targetEmb = emb[0];
          const res = await replaceEmbeddedPdfImage({
            docId: session.doc_id,
            xref: targetEmb.xref,
            page: targetEmb.page,
            image: attachedImage.file,
          });
          syncSessionFromAction(res);
          setLogs((prev) => [
            {
              id: `${Date.now()}`,
              label: instruction || `Swap embedded image #${targetEmb.xref} with ${attachedImage.file.name}`,
              summary: `Replaced embedded image #${targetEmb.xref} cleanly on page ${targetEmb.page}.`,
              planner: "Embedded Image Replacer",
              changes: [],
              downloadUrl: res.download_url,
              time: new Date().toLocaleTimeString(),
            },
            ...prev,
          ]);
          clearAttachedImage();
          setPromptInput("");
          return;
        }

        if (session && session.doc_type === "pdf") {
          const pgMatch = lower.match(/page\s+(\d+)/);
          const pageNo = pgMatch ? Math.max(1, Number(pgMatch[1])) : 1;
          const xPct = lower.includes("left") ? 0.08 : lower.includes("center") ? 0.38 : 0.68;
          const yPct = lower.includes("top") ? 0.08 : lower.includes("center") ? 0.42 : 0.78;
          const res = await stampImageOnPdf({
            docId: session.doc_id,
            image: attachedImage.file,
            page: pageNo,
            xPct,
            yPct,
            widthPct: 0.22,
          });
          syncSessionFromAction(res);
          setLogs((prev) => [
            {
              id: `${Date.now()}`,
              label: instruction || `Placed ${attachedImage.file.name} on page ${pageNo}`,
              summary: `Stamped ${attachedImage.file.name} onto PDF page ${pageNo}.`,
              planner: "AI Vision Stamp",
              changes: [],
              downloadUrl: res.download_url,
              time: new Date().toLocaleTimeString(),
            },
            ...prev,
          ]);
          clearAttachedImage();
          setPromptInput("");
          return;
        }
      }

      // Case 2: No active document yet -> create one directly from pasted content
      if (!session && instruction) {
        const doc = await createFromText({
          text: instruction,
          title: "AI_Created_Document",
          format: "pdf",
        });
        setSession(doc);
        setLogs([
          {
            id: `${Date.now()}`,
            label: "Created editable PDF from AI Composer content",
            summary: `Created ${doc.file_name} (${doc.preview.page_count || 1} page).`,
            planner: "Instant Document Builder",
            changes: [],
            downloadUrl: doc.download_url,
            time: new Date().toLocaleTimeString(),
          },
        ]);
        setPromptInput("");
        return;
      }

      if (!session || !instruction) return;

      // Case 3: Standard AI modification prompt on active document
      const useModel =
        selectedModel === "gemini-2.5-flash"
          ? "gemini-2.5-flash"
          : openAiKey && selectedModel !== "smart-local"
          ? selectedModel
          : "smart-local";
      const res = await applyAiEdit({
        docId: session.doc_id,
        instruction,
        openaiApiKey: openAiKey || undefined,
        model: useModel,
      });
      syncSessionFromAction(res);
      setLogs((prev) => [
        {
          id: `${Date.now()}`,
          label: instruction,
          summary: res.summary,
          planner: res.planner_used,
          changes: res.changes,
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      setPromptInput("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Modification failed");
    } finally {
      setBusy(false);
    }
  };

  const applySingleReplacement = async (target: string, replacement: string, plannerLabel: string) => {
    if (!session || !target.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await applyDirectOperations({
        docId: session.doc_id,
        operations: [
          {
            op: "replace",
            target,
            replacement,
            occurrence: "all",
          },
        ],
        summaryLabel: `Replace "${target}" → "${replacement}"`,
      });
      syncSessionFromAction(res);
      setLogs((prev) => [
        {
          id: `${Date.now()}`,
          label: `Replace "${target}" → "${replacement}"`,
          planner: plannerLabel,
          changes: res.changes,
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      setInlineTarget(replacement);
      setPopoverEdit(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Edit failed");
    } finally {
      setBusy(false);
    }
  };

  const handleApplyBatch = async () => {
    if (!session || busy) return;
    const valid = batchRows.filter((r) => r.target.trim().length > 0);
    if (valid.length === 0) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await applyDirectOperations({
        docId: session.doc_id,
        operations: valid.map((r) => ({
          op: r.op,
          target: r.target,
          replacement: r.replacement,
          occurrence: "all",
        })),
        summaryLabel: `Batch modification (${valid.length} rule${valid.length > 1 ? "s" : ""})`,
      });
      syncSessionFromAction(res);
      setLogs((prev) => [
        {
          id: `${Date.now()}`,
          label: `Applied ${valid.length} batch rule(s)`,
          planner: "Batch Direct Modifier",
          changes: res.changes,
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Batch modification failed");
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!session || busy || !(session.can_undo ?? session.version > 0)) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await undoDocument(session.doc_id);
      syncSessionFromAction(res);
      setPopoverEdit(null);
      setLogs((prev) => [
        {
          id: `${Date.now()}-u`,
          label: "Undo",
          summary: `Reverted to ${res.version === 0 ? "Original" : `Version ${res.version}`}.`,
          planner: "Undo",
          changes: [],
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Undo failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRedo = async () => {
    if (!session || busy || !session.can_redo) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await redoDocument(session.doc_id);
      syncSessionFromAction(res);
      setPopoverEdit(null);
      setLogs((prev) => [
        {
          id: `${Date.now()}-r`,
          label: "Redo",
          summary: `Restored Version ${res.version}.`,
          planner: "Redo",
          changes: [],
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Redo failed");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!session || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await resetDocument(session.doc_id);
      syncSessionFromAction(res);
      setInlineTarget("");
      setInlineReplacement("");
      setPopoverEdit(null);
      setLogs((prev) => [
        {
          id: `${Date.now()}-rst`,
          label: "Reset to original",
          summary: "Restored original file (Undo remains available).",
          planner: "System",
          changes: [],
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (session && (session.can_undo ?? session.version > 0) && !busy) {
          e.preventDefault();
          void handleUndo();
        }
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")
      ) {
        if (session && session.can_redo && !busy) {
          e.preventDefault();
          void handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Signature canvas handlers
  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    isDrawingRef.current = true;
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const placeSignatureBlob = async (blob: Blob) => {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    const coords =
      sigPos === "bottom-right"
        ? { x: 0.68, y: 0.80 }
        : sigPos === "bottom-left"
        ? { x: 0.08, y: 0.80 }
        : { x: 0.68, y: 0.08 };
    try {
      const res = await stampImageOnPdf({
        docId: session.doc_id,
        image: blob,
        page: sigPage,
        xPct: coords.x,
        yPct: coords.y,
        widthPct: sigWidthPct / 100,
      });
      syncSessionFromAction(res);
      setShowSigModal(false);
      setLogs((prev) => [
        {
          id: `${Date.now()}-sig`,
          label: `Placed signature on Page ${sigPage}`,
          summary: `Stamped image cleanly on page ${sigPage}.`,
          planner: "Signature Tool",
          changes: [],
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not stamp signature");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) void placeSignatureBlob(blob);
    }, "image/png");
  };

  const openOrganizerModal = () => {
    const total = session?.preview.page_count || 1;
    setOrgPages(Array.from({ length: total }, (_, i) => ({ origPage: i + 1, rot: 0 })));
    setShowOrgModal(true);
  };

  const applyOrganizer = async () => {
    if (!session || orgPages.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const pageOrder = orgPages.map((p) => p.origPage);
      const rotations: Record<number, number> = {};
      for (const p of orgPages) {
        if (p.rot !== 0) rotations[p.origPage] = p.rot;
      }
      const res = await organizePdfPages({
        docId: session.doc_id,
        pageOrder,
        rotations,
      });
      syncSessionFromAction(res);
      setShowOrgModal(false);
      setLogs((prev) => [
        {
          id: `${Date.now()}-org`,
          label: `Organized PDF pages (${orgPages.length} page(s))`,
          summary: `Updated PDF page order & rotations cleanly.`,
          planner: "Page Organizer",
          changes: [],
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not organize pages");
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceEmbeddedImage = async (file: File) => {
    if (!session || !selectedEmb) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await replaceEmbeddedPdfImage({
        docId: session.doc_id,
        xref: selectedEmb.xref,
        page: selectedEmb.page,
        image: file,
      });
      syncSessionFromAction(res);
      setShowEmbModal(false);
      setSelectedEmb(null);
      setLogs((prev) => [
        {
          id: `${Date.now()}-replimg`,
          label: `Replaced embedded image #${selectedEmb.xref} on Page ${selectedEmb.page}`,
          summary: `Swapped embedded PDF image with ${file.name} seamlessly.`,
          planner: "Embedded Image Replacer",
          changes: [],
          downloadUrl: res.download_url,
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not replace embedded image");
    } finally {
      setBusy(false);
    }
  };

  const handleDetectPlaceholders = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const res = await detectTemplatePlaceholders(session.doc_id);
      setPlaceholders(res.placeholders);
      if (res.placeholders.length > 0) {
        const initRow: Record<string, string> = {};
        for (const ph of res.placeholders) initRow[ph] = "";
        setTplRows([initRow]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not scan placeholders");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBulk = async () => {
    if (!session || placeholders.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const tpl = await saveTemplate({
        name: tplName || session.file_name,
        docId: session.doc_id,
        placeholders,
      });
      const res = await generateBulkFromTemplate(tpl.id, tplRows);
      setBulkResultUrl(res.download_url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Bulk generation failed");
    } finally {
      setBusy(false);
    }
  };

  const pickTextToEdit = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setInlineTarget(clean);
    setInlineReplacement(clean);
    if (modeTab === "batch") {
      setBatchRows((prev) => {
        const emptyIdx = prev.findIndex((r) => !r.target.trim());
        if (emptyIdx >= 0) {
          const copy = [...prev];
          copy[emptyIdx] = { ...copy[emptyIdx], target: clean, replacement: clean };
          return copy;
        }
        return [
          ...prev,
          { id: `row-${Date.now()}`, op: "replace", target: clean, replacement: clean },
        ];
      });
    }
  };

  const formatHelperAppend = (kind: "rupee" | "usd" | "date") => {
    if (kind === "date") {
      const today = new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      setInlineReplacement(today);
      return;
    }
    const rawNum = parseFloat((inlineReplacement || inlineTarget).replace(/[^\d.]/g, ""));
    if (Number.isNaN(rawNum)) return;
    if (kind === "rupee") {
      setInlineReplacement("₹" + rawNum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    } else {
      setInlineReplacement("$" + rawNum.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    }
  };

  const renderDocxParagraph = (p: DocxParagraphBlock, key: React.Key) => {
    const alignClass =
      p.align === "center"
        ? "text-center"
        : p.align === "right"
        ? "text-right"
        : p.align === "justify"
        ? "text-justify"
        : "text-left";
    return (
      <p
        key={key}
        onClick={() => p.text.trim() && pickTextToEdit(p.text)}
        title="Click to edit this exact line"
        className={`${alignClass} min-h-[1.3em] leading-relaxed cursor-pointer rounded-md px-2 py-1 hover:bg-rose-50 transition`}
      >
        {p.runs.length === 0 ? (
          <span>&nbsp;</span>
        ) : (
          p.runs.map((r, rIdx) => (
            <span
              key={rIdx}
              style={{
                fontFamily: r.font || "Calibri, sans-serif",
                fontSize: `${Math.max(11, Math.min(34, r.size * 1.15))}px`,
                color: r.color || "#111827",
                fontWeight: r.bold ? 700 : 400,
                fontStyle: r.italic ? "italic" : "normal",
                textDecoration: r.underline ? "underline" : "none",
              }}
            >
              {r.text}
            </span>
          ))
        )}
      </p>
    );
  };

  const styles = session?.preview.styles_detected || [];

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 sm:px-6 py-5 space-y-5">
      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-800 flex items-center justify-between shadow-sm">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs font-bold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TOP: Upload / Drop / Paste Bar */}
      <section
        onPaste={handlePasteEvent}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleUploadFile(f);
        }}
        tabIndex={0}
        className={`rounded-xl border transition-all shadow-2xs outline-none ${
          dragActive
            ? "border-[#e5322d] bg-red-50/40 dark:bg-zinc-950/60"
            : "border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c]"
        } ${session ? "p-3.5" : "p-6"}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleUploadFile(f);
            e.target.value = "";
          }}
        />

        <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-red-50 dark:bg-red-500/15 text-[#e5322d] flex items-center justify-center shrink-0">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <UploadCloud className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {session
                  ? `Active Document: ${session.file_name}`
                  : "Upload, Drag & Drop, or Paste (Ctrl+V) any PDF, Office Doc, or Image"}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supports PDF, Scanned/Image PDF (OCR), Word (.docx), Excel (.xlsx), PPTX, PNG/JPG
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-4 py-2 text-xs font-bold text-white shadow-2xs cursor-pointer disabled:opacity-50 transition"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {session ? "Change File" : "Choose File"}
            </button>
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Paste Text
            </button>
            {!session && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSample("project-pdf")}
                  className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Sample Project PDF
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSample("assignment-docx")}
                  className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Sample Lab Report
                </button>
              </>
            )}
          </div>
        </div>

        {showPasteBox && (
          <div className="mt-4 rounded-xl border border-rose-200 dark:border-white/15 bg-white dark:bg-[#0d1014] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold">Paste text to create an editable document:</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPasteFormat("docx")}
                  className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                    pasteFormat === "docx" ? "bg-rose-600 text-white" : "bg-slate-100 dark:bg-white/10"
                  }`}
                >
                  Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => setPasteFormat("pdf")}
                  className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                    pasteFormat === "pdf" ? "bg-emerald-600 text-white" : "bg-slate-100 dark:bg-white/10"
                  }`}
                >
                  PDF (.pdf)
                </button>
              </div>
            </div>
            <textarea
              rows={4}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste project synopsis, thesis notes, or study templates (even {{student}} / {{course}} placeholders)..."
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-transparent p-3 text-sm focus:outline-none focus:border-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!pastedText.trim() || busy}
                onClick={handleCreateFromPastedText}
                className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                Create &amp; Open
              </button>
            </div>
          </div>
        )}
      </section>

      {session && (
        /* STUDIO ACTION TOOLBAR */
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/15 overflow-hidden">
                <button
                  type="button"
                  disabled={busy || !(session.can_undo ?? session.version > 0)}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Undo
                </button>
                <div className="w-px h-4 bg-slate-200 dark:bg-white/15" />
                <button
                  type="button"
                  disabled={busy || !session.can_redo}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Y)"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  Redo
                </button>
              </div>

              {session.version > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-white/10 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}

              {session.doc_type === "pdf" && (
                <>
                  <button
                    type="button"
                    onClick={() => setOverlayEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      overlayEnabled
                        ? "bg-rose-600 text-white border-rose-600"
                        : "border-slate-200 dark:border-white/15 hover:bg-slate-50"
                    }`}
                  >
                    <MousePointerClick className="w-3.5 h-3.5" />
                    Click-on-PDF: {overlayEnabled ? "ON" : "OFF"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSigModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    Signature / Stamp
                  </button>

                  <button
                    type="button"
                    onClick={openOrganizerModal}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 dark:border-orange-500/30 bg-teal-50 dark:bg-orange-500/15 px-3 py-1.5 text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-100 cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Organize Pages ({session.preview.page_count || 1})
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEmbModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Replace Images ({session.preview.embedded_images?.length || 0})
                  </button>
                </>
              )}
            </div>

            {/* Export / Download Dropdown */}
            <div className="relative flex items-center gap-2">
              {session.doc_type === "pdf" && session.version > 0 && (
                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    compareMode
                      ? "bg-rose-600 text-white border-rose-600"
                      : "border-slate-200 dark:border-white/15 hover:bg-slate-50"
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  {compareMode ? "Single View" : "Before / After"}
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  try {
                    const stem = session.file_name.replace(/\.[^.]+$/, "");
                    const ext = session.doc_type === "image" ? "png" : session.doc_type;
                    await downloadViaBlob(session.download_url, `${stem}_edited.${ext}`);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : "Download failed");
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download {session.doc_type.toUpperCase()}
              </button>

              {(session.doc_type === "pdf" || session.doc_type === "docx") && (
                <button
                  type="button"
                  onClick={() => setShowExportMenu((v) => !v)}
                  className="rounded-xl border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-white/10 cursor-pointer"
                >
                  Export ▾
                </button>
              )}

              {showExportMenu && (
                <div className="absolute right-0 top-11 z-30 w-48 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#14171c] shadow-xl p-1.5 space-y-1">
                  <a
                    href={resolveBackendUrl(`/api/export/${session.doc_id}?format=original`)}
                    download
                    onClick={() => setShowExportMenu(false)}
                    className="block rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-white/10"
                  >
                    Original ({session.doc_type.toUpperCase()})
                  </a>
                  {session.doc_type === "pdf" && (
                    <>
                      <a
                        href={resolveBackendUrl(`/api/export/${session.doc_id}?format=docx`)}
                        download
                        onClick={() => setShowExportMenu(false)}
                        className="block rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-white/10"
                      >
                        Convert to Word (.docx)
                      </a>
                      <a
                        href={resolveBackendUrl(`/api/export/${session.doc_id}?format=png`)}
                        download
                        onClick={() => setShowExportMenu(false)}
                        className="block rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-white/10"
                      >
                        Export Pages (PNG ZIP)
                      </a>
                    </>
                  )}
                  {session.doc_type === "docx" && (
                    <a
                      href={resolveBackendUrl(`/api/export/${session.doc_id}?format=pdf`)}
                      download
                      onClick={() => setShowExportMenu(false)}
                      className="block rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-white/10"
                    >
                      Export as PDF (.pdf)
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
      )}

      {/* MAIN STUDIO SPLIT GRID: Left Document Canvas + Right Big Antigravity AI Assistant */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {session ? (
          /* LEFT/CENTER: Inline Bar + Interactive Document Canvas (7 cols) */
          <div className="lg:col-span-7 xl:col-span-7 space-y-4">
              {/* Quick Inline Modifier + Format Helpers */}
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] p-4 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <Wand2 className="w-3.5 h-3.5 text-[#e5322d]" />
                    Quick Inline Modifier
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => formatHelperAppend("rupee")}
                      className="rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 px-2 py-0.5 font-semibold cursor-pointer"
                    >
                      ₹ Format
                    </button>
                    <button
                      type="button"
                      onClick={() => formatHelperAppend("usd")}
                      className="rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 px-2 py-0.5 font-semibold cursor-pointer"
                    >
                      $ Format
                    </button>
                    <button
                      type="button"
                      onClick={() => formatHelperAppend("date")}
                      className="rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 px-2 py-0.5 font-semibold cursor-pointer"
                    >
                      Today&apos;s Date
                    </button>
                    <span className="rounded-md bg-slate-100 dark:bg-white/10 px-2 py-0.5 font-semibold text-slate-700 dark:text-slate-300">
                      {session.version === 0 ? "Original" : `v${session.version}`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-11 gap-2.5 items-center">
                  <input
                    type="text"
                    value={inlineTarget}
                    onChange={(e) => setInlineTarget(e.target.value)}
                    placeholder="Click any text on page or type target..."
                    className="sm:col-span-5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0d1014] px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-slate-500"
                  />
                  <input
                    type="text"
                    value={inlineReplacement}
                    onChange={(e) => setInlineReplacement(e.target.value)}
                    placeholder="New replacement value..."
                    className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0d1014] px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-[#e5322d]"
                  />
                  <button
                    type="button"
                    disabled={busy || !inlineTarget.trim()}
                    onClick={() =>
                      applySingleReplacement(inlineTarget, inlineReplacement, "Quick Inline Editor")
                    }
                    className="sm:col-span-2 rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-3 py-2 text-xs font-bold text-white shadow-2xs disabled:opacity-45 cursor-pointer transition"
                  >
                    {busy ? "..." : "Apply"}
                  </button>
                </div>
              </div>

              {/* Document Preview Card */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] shadow-sm overflow-hidden">
                <div className="border-b border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/5 px-4 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-emerald-500" />
                    <span className="text-xs font-bold truncate max-w-[260px]">
                      {session.file_name}
                    </span>
                    <span className="rounded bg-rose-100 dark:bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-rose-700 dark:text-rose-300">
                      {session.doc_type}
                    </span>
                  </div>

                  {(session.doc_type === "pdf" || session.doc_type === "image") && (
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0d1014] px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(60, z - 15))}
                        className="p-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-bold w-10 text-center">{zoom}%</span>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(150, z + 15))}
                        className="p-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Detected Styles + Custom .ttf Upload */}
                <div className="border-b border-slate-200 dark:border-white/10 px-4 py-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 overflow-x-auto light-scroll min-w-0">
                    <span className="text-[11px] font-bold text-slate-500 shrink-0">Styles:</span>
                    {styles.slice(0, 7).map((st, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-2.5 py-0.5 text-[11px] shrink-0"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-slate-300"
                          style={{ backgroundColor: st.color }}
                        />
                        <span className="font-semibold">{st.font}</span>
                        <span className="text-slate-400">{st.size}pt</span>
                      </span>
                    ))}
                  </div>
                  <div className="shrink-0">
                    <input
                      ref={fontInputRef}
                      type="file"
                      accept=".ttf,.otf"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const r = await uploadCustomFont(f);
                          setFontCount(r.total);
                        }
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fontInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                    >
                      <Type className="w-3 h-3" />
                      {fontCount > 0 ? `${fontCount} Fonts • + .ttf` : "+ .ttf"}
                    </button>
                  </div>
                </div>

                {/* Canvas */}
                <div className="bg-slate-100/90 dark:bg-[#0d0f17] p-4 sm:p-6 max-h-[70vh] overflow-auto light-scroll space-y-5 relative">
                  {(session.doc_type === "pdf" || session.doc_type === "image") &&
                    (session.preview.image_urls || []).map((url, idx) => {
                      const origUrl = session.preview.original_image_urls?.[idx];
                      const pageMeta = session.preview.pages?.[idx];

                      if (compareMode && origUrl && session.version > 0) {
                        return (
                          <div key={url} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden">
                              <div className="bg-slate-100 border-b px-3 py-1.5 text-[11px] font-bold text-slate-600">
                                Original — Page {idx + 1}
                              </div>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={resolveBackendUrl(origUrl)}
                                alt={`Original Page ${idx + 1}`}
                                className="w-full h-auto block"
                              />
                            </div>
                            <div className="bg-white rounded-xl shadow-md border-2 border-rose-500 overflow-hidden">
                              <div className="bg-rose-50 border-b px-3 py-1.5 text-[11px] font-bold text-rose-700">
                                Modified (v{session.version}) — Page {idx + 1}
                              </div>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={resolveBackendUrl(url)}
                                alt={`Modified Page ${idx + 1}`}
                                className="w-full h-auto block"
                              />
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={url}
                          className="mx-auto bg-white rounded-xl shadow-md border border-slate-200 overflow-visible"
                          style={{ width: `${Math.round((660 * zoom) / 100)}px`, maxWidth: "100%" }}
                        >
                          <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-500 rounded-t-xl flex items-center justify-between">
                            <span>
                              {session.doc_type === "image"
                                ? "Image Preview (OCR)"
                                : `Page ${idx + 1} of ${session.preview.page_count}`}
                            </span>
                            {session.doc_type === "pdf" && overlayEnabled && (
                              <span className="text-[10px] text-rose-600 font-semibold">
                                Hover &amp; click any text on page to modify
                              </span>
                            )}
                          </div>

                          <div className="relative">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={resolveBackendUrl(url)}
                              alt={`Page ${idx + 1}`}
                              className="w-full h-auto block rounded-b-xl select-none"
                            />

                            {/* Interactive Bounding-Box Overlays directly on PDF Page */}
                            {session.doc_type === "pdf" &&
                              overlayEnabled &&
                              pageMeta &&
                              pageMeta.width > 0 &&
                              pageMeta.height > 0 &&
                              pageMeta.lines.map((line, lIdx) => {
                                if (!line.bbox || line.bbox.length < 4) return null;
                                const [x0, y0, x1, y1] = line.bbox;
                                const leftPct = (x0 / pageMeta.width) * 100;
                                const topPct = (y0 / pageMeta.height) * 100;
                                const widthPct = Math.max(1.5, ((x1 - x0) / pageMeta.width) * 100);
                                const heightPct = Math.max(1.5, ((y1 - y0) / pageMeta.height) * 100);
                                return (
                                  <button
                                    key={`${idx}-${lIdx}`}
                                    type="button"
                                    title={`Click to edit: "${line.text}"`}
                                    onClick={() => {
                                      pickTextToEdit(line.text);
                                      setPopoverEdit({
                                        page: idx + 1,
                                        leftPct: Math.min(62, Math.max(2, leftPct)),
                                        topPct: Math.min(82, topPct + heightPct + 0.8),
                                        target: line.text,
                                        value: line.text,
                                      });
                                    }}
                                    style={{
                                      left: `${leftPct}%`,
                                      top: `${topPct}%`,
                                      width: `${widthPct}%`,
                                      height: `${heightPct}%`,
                                    }}
                                    className="absolute rounded-[3px] border border-transparent hover:border-rose-500 hover:bg-rose-500/15 transition cursor-pointer"
                                  />
                                );
                              })}

                            {/* Floating Popover Editor right on the clicked PDF element */}
                            {popoverEdit && popoverEdit.page === idx + 1 && (
                              <div
                                style={{
                                  left: `${popoverEdit.leftPct}%`,
                                  top: `${popoverEdit.topPct}%`,
                                }}
                                className="absolute z-30 w-72 rounded-xl border border-rose-300 bg-white p-3 shadow-2xl text-slate-900 space-y-2"
                              >
                                <div className="flex items-center justify-between text-[11px] font-bold text-rose-700">
                                  <span>Modify Selected Text</span>
                                  <button
                                    type="button"
                                    onClick={() => setPopoverEdit(null)}
                                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  autoFocus
                                  value={popoverEdit.value}
                                  onChange={(e) =>
                                    setPopoverEdit((p) => (p ? { ...p, value: e.target.value } : p))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      void applySingleReplacement(
                                        popoverEdit.target,
                                        popoverEdit.value,
                                        "Direct Click-on-PDF"
                                      );
                                    }
                                  }}
                                  className="w-full rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs focus:outline-none focus:border-rose-600"
                                />
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setPopoverEdit(null)}
                                    className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-500 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      applySingleReplacement(
                                        popoverEdit.target,
                                        popoverEdit.value,
                                        "Direct Click-on-PDF"
                                      )
                                    }
                                    className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                                  >
                                    {busy ? "Saving..." : "Apply Edit"}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {session.doc_type === "docx" && (
                    <div className="mx-auto max-w-3xl bg-white text-slate-900 rounded-xl shadow-md border border-slate-200 p-7 sm:p-10 space-y-2">
                      {(session.preview.blocks || []).map((block, bIdx) => {
                        if (block.type === "paragraph") {
                          return renderDocxParagraph(block as DocxParagraphBlock, bIdx);
                        }
                        const tbl = block as DocxTableBlock;
                        return (
                          <div key={bIdx} className="overflow-x-auto my-3">
                            <table className="w-full border-collapse border border-slate-300 text-sm">
                              <tbody>
                                {tbl.rows.map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {row.map((cellParas, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="border border-slate-300 px-3 py-2 align-top"
                                      >
                                        {cellParas.map((cp, cpIdx) => renderDocxParagraph(cp, cpIdx))}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {session.doc_type === "xlsx" && (
                    <div className="bg-white text-slate-900 rounded-xl shadow-md border border-slate-200 overflow-hidden">
                      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 flex items-center gap-2 overflow-x-auto">
                        {(session.preview.sheets || []).map((sh, sIdx) => (
                          <button
                            key={sh.name}
                            type="button"
                            onClick={() => setActiveSheetIdx(sIdx)}
                            className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                              sIdx === activeSheetIdx
                                ? "bg-rose-600 text-white"
                                : "bg-white text-slate-700 border border-slate-200"
                            }`}
                          >
                            {sh.name}
                          </button>
                        ))}
                      </div>
                      <div className="overflow-auto">
                        <table className="w-full border-collapse text-xs">
                          <tbody>
                            {(session.preview.sheets?.[activeSheetIdx]?.rows || []).map(
                              (row, rIdx) => (
                                <tr key={rIdx}>
                                  <td className="bg-slate-100 border border-slate-200 px-2 py-1.5 font-mono text-slate-500 text-center w-10">
                                    {rIdx + 1}
                                  </td>
                                  {row.map((cell) => (
                                    <td
                                      key={cell.coord}
                                      onClick={() => cell.value && pickTextToEdit(cell.value)}
                                      style={{
                                        color: cell.color,
                                        backgroundColor: cell.bg || "#ffffff",
                                        fontWeight: cell.bold ? 700 : 400,
                                      }}
                                      className="border border-slate-200 px-2.5 py-1.5 min-w-[88px] cursor-pointer hover:ring-2 hover:ring-inset hover:ring-rose-500"
                                    >
                                      {cell.value}
                                    </td>
                                  ))}
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {session.doc_type === "pptx" &&
                    (session.preview.slides || []).map((slide) => (
                      <div
                        key={slide.slide}
                        className="bg-white text-slate-900 rounded-xl shadow-md border border-slate-200 p-6 space-y-2"
                      >
                        <div className="text-[11px] font-extrabold uppercase text-rose-600">
                          Slide {slide.slide}
                        </div>
                        {slide.items.map((item, idx) => (
                          <div
                            key={idx}
                            onClick={() => pickTextToEdit(item.text)}
                            className="cursor-pointer rounded px-2 py-1 hover:bg-rose-50"
                          >
                            {item.runs.map((r, rIdx) => (
                              <span
                                key={rIdx}
                                style={{
                                  fontFamily: r.font || "Calibri, sans-serif",
                                  fontSize: `${Math.max(12, Math.min(28, r.size))}px`,
                                  color: r.color || "#111827",
                                  fontWeight: r.bold ? 700 : 400,
                                  fontStyle: r.italic ? "italic" : "normal",
                                }}
                              >
                                {r.text}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                </div>
              </div>
            </div>
        ) : (
          <div className="lg:col-span-7 xl:col-span-7 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14171c] p-8 sm:p-10 shadow-2xs space-y-6">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 dark:bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Wand2 className="w-3.5 h-3.5 text-[#e5322d]" />
                Exact-Format Document Canvas
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Upload a File or Use the Assistant Panel on the Right
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Drop a PDF, Scanned Image PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), or
                PNG/JPG above, or attach files &amp; images directly inside the{" "}
                <strong>AI Composer</strong> on the right.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSample("project-pdf")}
                className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 p-4 transition cursor-pointer"
              >
                <div className="font-bold text-slate-900 dark:text-white">
                  Open Sample Project Report PDF →
                </div>
                <div className="mt-1 text-slate-500 dark:text-slate-400">
                  Test click-on-text editing, report dates, signatures &amp; font inspection
                </div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSample("assignment-docx")}
                className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 p-4 transition cursor-pointer"
              >
                <div className="font-bold text-slate-900 dark:text-white">
                  Open Sample Lab Report Word →
                </div>
                <div className="mt-1 text-slate-500 dark:text-slate-400">
                  Test XML run-level Word editing &amp; exact font/color retention
                </div>
              </button>
            </div>
          </div>
        )}

            {/* RIGHT: Large Antigravity IDE-Style AI Assistant & Direct File/Image Composer */}
            <div className="lg:col-span-5 xl:col-span-5 lg:sticky lg:top-20">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setAiDragActive(true);
                }}
                onDragLeave={() => setAiDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setAiDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleAiComposerFile(f);
                }}
                className={`rounded-2xl bg-[#18191c] text-[#f1f3f8] shadow-2xl border transition overflow-hidden flex flex-col min-h-[600px] max-h-[calc(100vh-6rem)] ${
                  aiDragActive ? "border-blue-500 ring-2 ring-blue-500/40" : "border-white/10"
                }`}
              >
                {/* Hidden File/Image Picker inside AI Box */}
                <input
                  ref={aiFileInputRef}
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleAiComposerFile(f);
                    e.target.value = "";
                  }}
                />

                {/* Top Antigravity Header Bar */}
                <div className="border-b border-white/10 bg-[#18191c] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-blue-600 to-rose-600 flex items-center justify-center shadow-sm">
                      <Sparkles className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold tracking-tight text-white">
                        DocModify AI Assistant
                      </div>
                      <div className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        {openAiKey && selectedModel !== "smart-local"
                          ? `${selectedModel} Ready`
                          : "Smart Local Engine Online"}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowKeyBox((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      {openAiKey ? "OpenAI Key Set" : "Optional Key"}
                    </button>
                  </div>
                </div>

                {/* Mode Tabs */}
                <div className="px-4 pt-2.5 pb-2 border-b border-white/10 flex gap-1.5 bg-[#18191c]">
                  <button
                    type="button"
                    onClick={() => setModeTab("prompt")}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      modeTab === "prompt"
                        ? "bg-blue-600 text-white shadow-sm"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    AI Composer
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeTab("batch")}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      modeTab === "batch"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    Batch Rules
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModeTab("templates");
                      void handleDetectPlaceholders();
                    }}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      modeTab === "templates"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    Templates
                  </button>
                </div>

                {showKeyBox && (
                  <div className="border-b border-white/10 bg-[#1e1f22] p-3.5 space-y-2">
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      <span className="font-bold text-emerald-400">No key required!</span> Edits work free out of the box via{" "}
                      <span className="text-white font-semibold">Smart Local Engine</span> &amp; <span className="text-white font-semibold">Gemini</span>.
                      Only paste an <code className="text-slate-200">sk-...</code> key below if you want your own OpenAI GPT-4o quota.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={openAiKey}
                        onChange={(e) => saveApiKey(e.target.value)}
                        placeholder="sk-..."
                        className="flex-1 rounded-lg bg-[#11131b] border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKeyBox(false)}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}

                {modeTab === "prompt" && (
                  <>
                    {/* Scrollable Antigravity Chat / Modification Feed */}
                    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 dark-scroll">
                      {logs.length === 0 ? (
                        <div className="h-full min-h-[210px] flex flex-col items-center justify-center text-center px-3 space-y-4">
                          <div className="h-12 w-12 rounded-2xl bg-[#1e1f22] border border-white/10 flex items-center justify-center text-slate-300 shadow-inner">
                            <Wand2 className="w-6 h-6 text-blue-400" />
                          </div>
                          <div className="space-y-1">
                            <h3 className="text-base font-bold text-white">
                              What should we modify today?
                            </h3>
                            <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                              Attach any PDF, Word, Excel, or Image below, click text on the page,
                              or describe every change in plain English.
                            </p>
                          </div>
                          <div className="flex flex-wrap justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPromptInput('Change "John Doe" to "Bob Miller"')
                              }
                              className="rounded-full bg-[#1e1f22] hover:bg-white/10 border border-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
                            >
                              Change &quot;John Doe&quot; → &quot;Bob Miller&quot;
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPromptInput('Change "Draft Proposal (v1)" to "Final Submission (v2)"')
                              }
                              className="rounded-full bg-[#1e1f22] hover:bg-white/10 border border-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
                            >
                              Update Track → Final Submission
                            </button>
                            <button
                              type="button"
                              onClick={() => aiFileInputRef.current?.click()}
                              className="rounded-full bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 px-3 py-1 text-[11px] font-semibold text-blue-300 cursor-pointer"
                            >
                              + Upload File / Image
                            </button>
                          </div>
                        </div>
                      ) : (
                        logs.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl border border-white/10 bg-[#1e1f22] p-3.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-blue-400 truncate">{item.planner}</span>
                              <span className="text-slate-400 shrink-0">{item.time}</span>
                            </div>
                            <div className="text-xs font-semibold text-white">{item.label}</div>
                            {item.changes.length === 0 && item.summary && (
                              <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-xs text-blue-200">
                                {item.summary}
                              </div>
                            )}
                            {item.changes.map((c, cIdx) => (
                              <div
                                key={cIdx}
                                className={`rounded-lg px-2.5 py-1.5 text-xs border ${
                                  c.locations > 0
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                                    : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                }`}
                              >
                                <div className="flex items-start gap-1.5 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>
                                    &ldquo;{c.target}&rdquo; → &ldquo;{c.replacement}&rdquo; ({c.locations} match)
                                  </span>
                                </div>
                                <div className="text-[10px] opacity-80 mt-0.5 pl-5">
                                  Preserved: {c.preserved_style}
                                </div>
                              </div>
                            ))}
                            {item.downloadUrl && (
                              <div className="pt-1 flex justify-end">
                                <a
                                  href={resolveBackendUrl(item.downloadUrl)}
                                  download
                                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                                >
                                  <Download className="w-3 h-3" />
                                  Download Result
                                </a>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Big Antigravity-Style Bottom Unified Composer */}
                    <div className="p-3.5 pt-2 border-t border-white/10 bg-[#18191c]">
                      <div className="rounded-2xl bg-[#1e1f22] border border-white/15 p-3.5 space-y-3 shadow-inner focus-within:border-blue-500/60 transition">
                        {/* Attachment Chips Strip */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                            <FileCheck2 className="w-3.5 h-3.5 text-blue-400" />
                            {session
                              ? `${session.file_name} • ${session.doc_type.toUpperCase()} (v${session.version})`
                              : "Drop or + attach any file or image"}
                          </span>

                          {attachedImage && (
                            <div className="inline-flex items-center gap-2 rounded-lg bg-blue-600/20 border border-blue-500/40 px-2 py-1 text-[11px]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={attachedImage.previewUrl}
                                alt={attachedImage.file.name}
                                className="h-5 w-5 rounded object-cover"
                              />
                              <span className="font-semibold text-blue-200 max-w-[110px] truncate">
                                {attachedImage.file.name}
                              </span>
                              {session?.doc_type === "pdf" && (
                                <select
                                  value={attachedImageMode}
                                  onChange={(e) =>
                                    setAttachedImageMode(
                                      e.target.value as "stamp" | "replace-image" | "open-ocr"
                                    )
                                  }
                                  className="rounded bg-[#18191c] border border-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white"
                                >
                                  <option value="stamp">Stamp on PDF</option>
                                  <option value="replace-image">Swap Embedded Image</option>
                                  <option value="open-ocr">Open as OCR Image</option>
                                </select>
                              )}
                              <button
                                type="button"
                                onClick={clearAttachedImage}
                                className="text-slate-300 hover:text-rose-400 cursor-pointer"
                                title="Remove attachment"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {errorMsg && (
                          <div className="mb-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 flex items-center justify-between gap-2">
                            <span>{errorMsg}</span>
                            <button
                              type="button"
                              onClick={() => setErrorMsg(null)}
                              className="text-rose-300 hover:text-white shrink-0 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        {/* Spacious Multi-Line Antigravity Prompt Box */}
                        <textarea
                          rows={4}
                          value={promptInput}
                          onChange={(e) => setPromptInput(e.target.value)}
                          onPaste={(e) => {
                            const files = e.clipboardData?.files;
                            if (files && files.length > 0) {
                              e.preventDefault();
                              void handleAiComposerFile(files[0]);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleApplyPrompt();
                            }
                          }}
                          placeholder={
                            session
                              ? 'Ask anything or describe every edit...\ne.g. Change "John Doe" to "Bob Miller", "Draft Proposal (v1)" to "Final Submission (v2)"\nOr drop/attach an image (+) to stamp or swap inside this PDF'
                              : 'Paste content to build a PDF, OR click + / drop a PDF, Word, Excel or Image right here and tell AI what to modify...'
                          }
                          className="w-full min-h-[108px] resize-y bg-transparent text-xs sm:text-sm text-[#f1f3f8] placeholder-[#71788a] focus:outline-none leading-relaxed"
                        />

                        {/* Bottom Action Row: + Upload/Attach | Model Selector | Circular Blue Submit */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => aiFileInputRef.current?.click()}
                              title="Upload PDF/Word/Excel or attach PNG/JPG directly"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-1.5 text-xs font-bold text-white cursor-pointer transition"
                            >
                              <Plus className="w-3.5 h-3.5 text-blue-400" />
                              File / Image
                            </button>

                            <select
                              value={selectedModel}
                              onChange={(e) => {
                                const val = e.target.value as
                                  | "smart-local"
                                  | "gemini-2.5-flash"
                                  | "gpt-4o-mini"
                                  | "gpt-4o";
                                setSelectedModel(val);
                                if (val.startsWith("gpt") && !openAiKey) {
                                  setShowKeyBox(true);
                                }
                              }}
                              className="rounded-xl bg-[#18191c] border border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 focus:outline-none cursor-pointer"
                            >
                              <option value="smart-local">Smart Local Engine</option>
                              <option value="gemini-2.5-flash">Gemini 2.5 Flash (Server Key)</option>
                              <option value="gpt-4o-mini">GPT-4o Mini (OpenAI)</option>
                              <option value="gpt-4o">GPT-4o (OpenAI)</option>
                            </select>
                          </div>

                          <button
                            type="button"
                            disabled={busy || (!promptInput.trim() && !attachedImage)}
                            onClick={handleApplyPrompt}
                            title="Run AI Modification (Enter)"
                            className="h-9 w-9 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg flex items-center justify-center disabled:opacity-40 cursor-pointer transition shrink-0"
                          >
                            {busy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ArrowUp className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {modeTab === "batch" && (
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    {!session ? (
                      <p className="text-xs text-slate-400">
                        Upload or open a document first to run structured Batch Rules.
                      </p>
                    ) : (
                      <>
                        <div className="space-y-2.5 max-h-[380px] overflow-y-auto dark-scroll pr-1">
                          {batchRows.map((row) => (
                            <div
                              key={row.id}
                              className="rounded-xl bg-[#1e1f22] border border-white/10 p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <select
                                  value={row.op}
                                  onChange={(e) =>
                                    setBatchRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id
                                          ? { ...r, op: e.target.value as BatchRow["op"] }
                                          : r
                                      )
                                    )
                                  }
                                  className="rounded-lg bg-[#18191c] border border-white/10 px-2 py-1 text-[11px] font-semibold text-rose-200"
                                >
                                  <option value="replace">Replace</option>
                                  <option value="insert_after">Add Line After</option>
                                  <option value="delete">Delete</option>
                                </select>
                                {batchRows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBatchRows((prev) => prev.filter((r) => r.id !== row.id))
                                    }
                                    className="text-slate-400 hover:text-rose-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <input
                                type="text"
                                value={row.target}
                                onChange={(e) =>
                                  setBatchRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id ? { ...r, target: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder="Find exact text..."
                                className="w-full rounded-lg bg-[#18191c] border border-white/10 px-2.5 py-1.5 text-xs text-white"
                              />
                              {row.op !== "delete" && (
                                <input
                                  type="text"
                                  value={row.replacement}
                                  onChange={(e) =>
                                    setBatchRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id ? { ...r, replacement: e.target.value } : r
                                      )
                                    )
                                  }
                                  placeholder="Replace with..."
                                  className="w-full rounded-lg bg-[#18191c] border border-white/10 px-2.5 py-1.5 text-xs text-white"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() =>
                              setBatchRows((prev) => [
                                ...prev,
                                { id: `row-${Date.now()}`, op: "replace", target: "", replacement: "" },
                              ])
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-rose-200 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Row
                          </button>
                          <button
                            type="button"
                            disabled={busy || batchRows.every((r) => !r.target.trim())}
                            onClick={handleApplyBatch}
                            className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-45"
                          >
                            Modify All
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {modeTab === "templates" && (
                  <div className="p-4 flex-1 space-y-3 text-xs overflow-y-auto dark-scroll">
                    {!session ? (
                      <p className="text-xs text-slate-400">
                        Open a PDF/Word document containing <code className="text-emerald-300">{"{{name}}"}</code> placeholders to generate bulk personalized copies.
                      </p>
                    ) : (
                      <>
                        <p className="text-[11px] text-slate-300">
                          Use <code className="text-emerald-300">{"{{student}}"}</code> or{" "}
                          <code className="text-emerald-300">{"{{course}}"}</code> in any PDF/Word
                          document to generate bulk personalized copies.
                        </p>
                        {placeholders.length === 0 ? (
                          <div className="rounded-xl bg-[#1e1f22] border border-white/10 p-3 text-slate-400">
                            No <code>{"{{placeholder}}"}</code> tags detected in this document yet.
                            <button
                              type="button"
                              onClick={handleDetectPlaceholders}
                              className="block mt-2 text-emerald-400 font-bold hover:underline cursor-pointer"
                            >
                              Re-scan Document
                            </button>
                          </div>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={tplName}
                              onChange={(e) => setTplName(e.target.value)}
                              placeholder="Template name"
                              className="w-full rounded-lg bg-[#1e1f22] border border-white/15 px-2.5 py-1.5 text-xs text-white"
                            />
                            <div className="space-y-2 max-h-60 overflow-y-auto dark-scroll">
                              {tplRows.map((row, rIdx) => (
                                <div
                                  key={rIdx}
                                  className="rounded-xl bg-[#1e1f22] border border-white/10 p-2.5 space-y-1.5"
                                >
                                  <div className="text-[10px] font-bold text-emerald-300">
                                    Output #{rIdx + 1}
                                  </div>
                                  {placeholders.map((ph) => (
                                    <input
                                      key={ph}
                                      type="text"
                                      value={row[ph] || ""}
                                      onChange={(e) =>
                                        setTplRows((prev) =>
                                          prev.map((item, idx) =>
                                            idx === rIdx ? { ...item, [ph]: e.target.value } : item
                                          )
                                        )
                                      }
                                      placeholder={`Value for {{${ph}}}`}
                                      className="w-full rounded-lg bg-[#18191c] border border-white/10 px-2.5 py-1 text-xs text-white"
                                    />
                                  ))}
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setTplRows((prev) => [...prev, {}])}
                                className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 cursor-pointer"
                              >
                                + Add Row
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={handleGenerateBulk}
                                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 cursor-pointer"
                              >
                                Generate ZIP
                              </button>
                            </div>
                            {bulkResultUrl && (
                              <a
                                href={resolveBackendUrl(bulkResultUrl)}
                                download
                                className="block text-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 py-2 text-xs font-bold text-emerald-200"
                              >
                                Download Generated ZIP →
                              </a>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
      </section>

      {/* SIGNATURE / STAMP MODAL */}
      {showSigModal && session && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#14171c] border border-slate-200 dark:border-white/15 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <PenTool className="w-4 h-4 text-emerald-500" />
                Add Signature, Stamp or Logo
              </h3>
              <button
                type="button"
                onClick={() => setShowSigModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block font-bold mb-1">Page</label>
                <input
                  type="number"
                  min={1}
                  max={session.preview.page_count || 1}
                  value={sigPage}
                  onChange={(e) => setSigPage(Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1.5 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Position</label>
                <select
                  value={sigPos}
                  onChange={(e) => setSigPos(e.target.value as typeof sigPos)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1.5 bg-white dark:bg-[#0d1014]"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-right">Top Right</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Width ({sigWidthPct}%)</label>
                <input
                  type="range"
                  min={10}
                  max={45}
                  value={sigWidthPct}
                  onChange={(e) => setSigWidthPct(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1">
                <span>Draw Signature Below:</span>
                <button
                  type="button"
                  onClick={clearSigCanvas}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-500 cursor-pointer"
                >
                  <Eraser className="w-3 h-3" />
                  Clear
                </button>
              </div>
              <canvas
                ref={sigCanvasRef}
                width={440}
                height={150}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full rounded-xl border-2 border-dashed border-slate-300 bg-white touch-none cursor-crosshair"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <input
                ref={sigFileRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void placeSignatureBlob(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => sigFileRef.current?.click()}
                className="rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Or Upload PNG Logo / Stamp
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handlePlaceDrawnSignature}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950 cursor-pointer"
              >
                Place Signature on PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAGE ORGANIZER MODAL */}
      {showOrgModal && session && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#14171c] border border-slate-200 dark:border-white/15 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-orange-500" />
                Organize, Rotate &amp; Delete PDF Pages
              </h3>
              <button
                type="button"
                onClick={() => setShowOrgModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto light-scroll">
              {orgPages.map((pg, idx) => (
                <div
                  key={`${pg.origPage}-${idx}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold">
                    Page {pg.origPage} {pg.rot !== 0 ? `(Rotated ${pg.rot}°)` : ""}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        setOrgPages((prev) => {
                          const c = [...prev];
                          [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                          return c;
                        })
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orgPages.length - 1}
                      onClick={() =>
                        setOrgPages((prev) => {
                          const c = [...prev];
                          [c[idx + 1], c[idx]] = [c[idx], c[idx + 1]];
                          return c;
                        })
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOrgPages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, rot: (item.rot + 90) % 360 } : item
                          )
                        )
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 cursor-pointer"
                      title="Rotate 90°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={orgPages.length <= 1}
                      onClick={() =>
                        setOrgPages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-rose-500 disabled:opacity-30 cursor-pointer"
                      title="Delete page"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowOrgModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={applyOrganizer}
                className="rounded-xl bg-orange-500 hover:bg-orange-500 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Apply Page Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EMBEDDED PDF IMAGE REPLACER MODAL */}
      {showEmbModal && session && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#14171c] border border-slate-200 dark:border-white/15 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-500" />
                Embedded Images Inside This PDF
              </h3>
              <button
                type="button"
                onClick={() => setShowEmbModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Swap any embedded image in place without disturbing surrounding vector text, or click
              detected OCR text inside an image to edit that text directly.
            </p>

            <input
              ref={embFileRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleReplaceEmbeddedImage(f);
                e.target.value = "";
              }}
            />

            {!session.preview.embedded_images || session.preview.embedded_images.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/15 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No embedded raster images (≥ 24×24px) were found inside this PDF. You can still use{" "}
                <strong>Signature / Stamp</strong> to add a new image onto any page.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto light-scroll">
                {session.preview.embedded_images.map((emb) => (
                  <div
                    key={`${emb.page}-${emb.xref}`}
                    className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0d1014] p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div className="h-32 rounded-lg bg-white dark:bg-[#14171c] border border-slate-200 dark:border-white/10 overflow-hidden flex items-center justify-center">
                      {emb.thumbnail_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveBackendUrl(emb.thumbnail_url)}
                          alt={`Embedded image ${emb.xref}`}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <ImageIcon className="w-8 h-8 text-slate-300" />
                      )}
                    </div>
                    <div className="space-y-1 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                        <span>
                          Page {emb.page} • #{emb.xref}
                        </span>
                        <span className="text-slate-500">
                          {emb.width}×{emb.height}px
                        </span>
                      </div>
                      {emb.ocr_text && (
                        <p className="text-slate-500 dark:text-slate-400 line-clamp-2">
                          OCR: {emb.ocr_text}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSelectedEmb({ xref: emb.xref, page: emb.page });
                        embFileRef.current?.click();
                      }}
                      className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      Replace Image
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowEmbModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

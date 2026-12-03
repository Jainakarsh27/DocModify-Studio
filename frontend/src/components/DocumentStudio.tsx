"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  Copy,
  Download,
  FileCheck2,
  Palette,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { resolveBackendUrl } from "@/lib/api";
import type { DocxParagraphBlock, DocxTableBlock, DocumentSession } from "@/types/doc";

interface DocumentStudioProps {
  session: DocumentSession;
  busy: boolean;
  onBackToHub: () => void;
  onReset: () => void;
  onPickTextForPrompt: (snippet: string) => void;
}

export default function DocumentStudio({
  session,
  busy,
  onBackToHub,
  onReset,
  onPickTextForPrompt,
}: DocumentStudioProps) {
  const [zoom, setZoom] = useState(100);
  const [showTextInspector, setShowTextInspector] = useState(true);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  const { preview } = session;
  const styles = preview.styles_detected || [];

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
        onClick={() => p.text.trim() && onPickTextForPrompt(p.text.trim())}
        title="Click to insert this exact text into the AI prompt box"
        className={`${alignClass} min-h-[1.2em] leading-relaxed cursor-pointer rounded px-1.5 py-0.5 hover:bg-indigo-50/70 transition`}
      >
        {p.runs.length === 0 ? (
          <span>&nbsp;</span>
        ) : (
          p.runs.map((r, rIdx) => (
            <span
              key={rIdx}
              style={{
                fontFamily: r.font || "Calibri, sans-serif",
                fontSize: `${Math.max(10, Math.min(36, r.size * 1.15))}px`,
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

  return (
    <div className="flex flex-col h-full bg-[#eef1f6]">
      {/* Top Studio Bar */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Tools
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate text-sm font-bold text-slate-900 max-w-[240px]">
                {session.file_name}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                {session.doc_type}
              </span>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                {session.version === 0 ? "Original" : `v${session.version} Edited`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {session.doc_type === "pdf" && (
            <div className="hidden sm:flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(60, z - 15))}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-semibold text-slate-700 w-10 text-center">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(160, z + 15))}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {session.version > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}

          <a
            href={resolveBackendUrl(session.download_url)}
            download
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5322d] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#cc2621] transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download {session.doc_type.toUpperCase()}
          </a>
        </div>
      </div>

      {/* Preserved Styles Strip */}
      {styles.length > 0 && (
        <div className="shrink-0 border-b border-slate-200 bg-slate-50/90 px-4 py-1.5 flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 shrink-0">
              <Palette className="w-3.5 h-3.5 text-indigo-600" />
              Detected Fonts &amp; Colors:
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {styles.slice(0, 7).map((st, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 shrink-0"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-slate-300"
                    style={{ backgroundColor: st.color }}
                  />
                  <span className="font-medium">{st.font}</span>
                  <span className="text-slate-400">{st.size}pt</span>
                  {st.bold && <span className="font-bold text-slate-800">B</span>}
                  {st.italic && <span className="italic text-slate-800">I</span>}
                </span>
              ))}
            </div>
          </div>

          {session.doc_type === "pdf" && (
            <button
              type="button"
              onClick={() => setShowTextInspector((v) => !v)}
              className="text-[11px] font-semibold text-indigo-600 hover:underline shrink-0 cursor-pointer"
            >
              {showTextInspector ? "Hide Click-to-Copy Lines" : "Show Click-to-Copy Lines"}
            </button>
          )}
        </div>
      )}

      {/* Main Document Canvas */}
      <div className="flex-1 overflow-auto light-scroll p-5 flex gap-5">
        <div className="flex-1 flex flex-col items-center gap-5 min-w-0">
          {session.doc_type === "pdf" && (
            <>
              {(preview.image_urls || []).map((url, idx) => (
                <div
                  key={url}
                  className="bg-white shadow-md border border-slate-200 rounded-lg overflow-hidden"
                  style={{ width: `${Math.round((680 * zoom) / 100)}px`, maxWidth: "100%" }}
                >
                  <div className="bg-slate-100 border-b border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-500">
                    Page {idx + 1} of {preview.page_count}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveBackendUrl(url)}
                    alt={`PDF Page ${idx + 1}`}
                    className="w-full h-auto block select-none"
                  />
                </div>
              ))}
            </>
          )}

          {session.doc_type === "docx" && (
            <div className="w-full max-w-3xl bg-white shadow-md border border-slate-200 rounded-lg p-8 sm:p-12 space-y-2.5">
              <p className="text-[11px] text-slate-400 pb-2 border-b border-slate-100">
                Word Document Live Preview — click any line to copy exact text into the AI prompt
              </p>
              {(preview.blocks || []).map((block, bIdx) => {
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
            <div className="w-full max-w-5xl bg-white shadow-md border border-slate-200 rounded-lg overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 flex items-center gap-2 overflow-x-auto">
                {(preview.sheets || []).map((sh, sIdx) => (
                  <button
                    key={sh.name}
                    type="button"
                    onClick={() => setActiveSheetIdx(sIdx)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                      sIdx === activeSheetIdx
                        ? "bg-emerald-600 text-white"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {sh.name}
                  </button>
                ))}
                <span className="ml-auto text-[11px] text-slate-500">
                  Click any cell to target it in AI prompt
                </span>
              </div>
              <div className="overflow-auto max-h-[65vh]">
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {(preview.sheets?.[activeSheetIdx]?.rows || []).map((row, rIdx) => (
                      <tr key={rIdx}>
                        <td className="bg-slate-100 border border-slate-200 px-2 py-1.5 font-mono text-slate-500 text-center w-10">
                          {rIdx + 1}
                        </td>
                        {row.map((cell) => (
                          <td
                            key={cell.coord}
                            onClick={() =>
                              onPickTextForPrompt(
                                cell.value
                                  ? `Set cell ${cell.coord} to `
                                  : `Set cell ${cell.coord} to `
                              )
                            }
                            title={`Cell ${cell.coord} — click to edit via AI`}
                            style={{
                              color: cell.color,
                              backgroundColor: cell.bg || "#ffffff",
                              fontWeight: cell.bold ? 700 : 400,
                            }}
                            className="border border-slate-200 px-2.5 py-1.5 min-w-[90px] cursor-pointer hover:ring-2 hover:ring-inset hover:ring-indigo-500"
                          >
                            {cell.value}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {session.doc_type === "pptx" && (
            <div className="w-full max-w-3xl space-y-4">
              {(preview.slides || []).map((slide) => (
                <div
                  key={slide.slide}
                  className="bg-white shadow-md border border-slate-200 rounded-xl p-6 space-y-2.5"
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-purple-600">
                    Slide {slide.slide}
                  </div>
                  {slide.items.map((item, iIdx) => (
                    <div
                      key={iIdx}
                      onClick={() => onPickTextForPrompt(item.text)}
                      className="cursor-pointer rounded px-2 py-1 hover:bg-purple-50 transition"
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
          )}
        </div>

        {/* Click-to-Copy PDF Text Lines Inspector */}
        {session.doc_type === "pdf" && showTextInspector && (
          <aside className="hidden xl:flex w-72 shrink-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden max-h-full">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2.5">
              <h4 className="text-xs font-bold text-slate-800">Click Line to Target in AI</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Click any detected text below to send it to your prompt box.
              </p>
            </div>
            <div className="flex-1 overflow-y-auto light-scroll p-2.5 space-y-2">
              {(preview.pages || []).map((p) => (
                <div key={p.page} className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400 px-1">
                    Page {p.page}
                  </div>
                  {p.lines.map((line, lIdx) => {
                    const firstSpan = line.spans[0];
                    return (
                      <button
                        key={lIdx}
                        type="button"
                        onClick={() => onPickTextForPrompt(line.text)}
                        className="w-full text-left rounded-lg border border-slate-100 bg-slate-50/70 hover:bg-indigo-50 hover:border-indigo-200 px-2.5 py-1.5 transition group cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs text-slate-800 font-medium break-words">
                            {line.text}
                          </span>
                          <Copy className="w-3 h-3 text-slate-400 group-hover:text-indigo-600 shrink-0 mt-0.5" />
                        </div>
                        {firstSpan && (
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                            <span
                              className="h-2 w-2 rounded-full border border-slate-300"
                              style={{ backgroundColor: firstSpan.color }}
                            />
                            <span>
                              {firstSpan.font} • {firstSpan.size}pt
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

"use client";

import React from "react";
import { Heart, PanelRightClose, PanelRightOpen, Sparkles } from "lucide-react";
import type { ToolId } from "@/types/doc";

interface NavbarProps {
  activeTool: ToolId;
  hasActiveDoc: boolean;
  backendOnline: boolean | null;
  sidebarOpen: boolean;
  onSelectTool: (tool: ToolId) => void;
  onToggleSidebar: () => void;
  onReturnToStudio: () => void;
}

export default function Navbar({
  activeTool,
  hasActiveDoc,
  backendOnline,
  sidebarOpen,
  onSelectTool,
  onToggleSidebar,
  onReturnToStudio,
}: NavbarProps) {
  const navItems: { id: ToolId; label: string }[] = [
    { id: "ai-edit", label: "AI EDIT ANY DOC" },
    { id: "merge-pdf", label: "MERGE PDF" },
    { id: "split-pdf", label: "SPLIT PDF" },
    { id: "compress-pdf", label: "COMPRESS PDF" },
    { id: "pdf-to-word", label: "CONVERT PDF" },
    { id: "hub", label: "ALL TOOLS" },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-slate-200 bg-white px-4 lg:px-6 flex items-center justify-between gap-4 z-20">
      <div className="flex items-center gap-6 min-w-0">
        <button
          type="button"
          onClick={() => onSelectTool("hub")}
          className="flex items-center gap-1 text-xl font-black tracking-tight text-slate-900 cursor-pointer shrink-0"
        >
          <span>I</span>
          <Heart className="w-5 h-5 fill-[#e5322d] text-[#e5322d]" />
          <span>DOCS</span>
          <span className="ml-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
            AI
          </span>
        </button>

        <nav className="hidden md:flex items-center gap-1 lg:gap-2">
          {navItems.map((item) => {
            const isActive = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTool(item.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-bold tracking-wide transition cursor-pointer ${
                  isActive
                    ? "text-[#e5322d] bg-red-50"
                    : "text-slate-700 hover:text-[#e5322d] hover:bg-slate-50"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {hasActiveDoc && activeTool === "hub" && (
          <button
            type="button"
            onClick={onReturnToStudio}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Active Document
          </button>
        )}

        <div
          className="hidden sm:flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
          title="FastAPI Document Engine connection status"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              backendOnline === true
                ? "bg-emerald-500"
                : backendOnline === false
                ? "bg-rose-500"
                : "bg-amber-400 animate-pulse"
            }`}
          />
          {backendOnline === true
            ? "Engine Online"
            : backendOnline === false
            ? "Engine Offline"
            : "Checking..."}
        </div>

        <button
          type="button"
          onClick={onToggleSidebar}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#141518] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23262e] transition cursor-pointer shadow-sm"
          title={sidebarOpen ? "Collapse AI Assistant" : "Open Antigravity AI Assistant"}
        >
          {sidebarOpen ? (
            <>
              <PanelRightClose className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden sm:inline">Hide AI</span>
            </>
          ) : (
            <>
              <PanelRightOpen className="w-3.5 h-3.5 text-blue-400" />
              <span>AI Assistant</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}

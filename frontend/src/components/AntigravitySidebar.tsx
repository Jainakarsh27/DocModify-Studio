"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Download,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { resolveBackendUrl } from "@/lib/api";
import type { ChatMessage, DocumentSession } from "@/types/doc";

interface AntigravitySidebarProps {
  session: DocumentSession | null;
  messages: ChatMessage[];
  promptDraft: string;
  onChangePromptDraft: (val: string) => void;
  busy: boolean;
  model: string;
  onChangeModel: (m: string) => void;
  openAiKey: string;
  onSaveOpenAiKey: (k: string) => void;
  onUploadFile: (file: File) => void;
  onSubmitPrompt: (instruction: string) => void;
  onNewChat: () => void;
}

export default function AntigravitySidebar({
  session,
  messages,
  promptDraft,
  onChangePromptDraft,
  busy,
  model,
  onChangeModel,
  openAiKey,
  onSaveOpenAiKey,
  onUploadFile,
  onSubmitPrompt,
  onNewChat,
}: AntigravitySidebarProps) {
  const [showSettings, setShowSettings] = useState(false);
  const [keyInput, setKeyInput] = useState(openAiKey);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setKeyInput(openAiKey);
  }, [openAiKey]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const handleSend = () => {
    const trimmed = promptDraft.trim();
    if (!trimmed || busy) return;
    onSubmitPrompt(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const quickPrompts = session
    ? session.doc_type === "pdf"
      ? [
          'Change "John Doe" to "Bob Miller"',
          'Change "Draft Proposal (v1)" to "Final Submission (v2)"',
          'Add "Reviewed by Faculty Advisor" after "Notes:"',
        ]
      : session.doc_type === "docx"
      ? [
          'Change "John Doe" to "Bob Miller"',
          'Change "Draft Review" to "Approved Final"',
          'Add "Submitted on Time" after "Submission Date:"',
        ]
      : ['Change "1000" to "2500"']
    : [];

  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onUploadFile(f);
      }}
      className={`w-full lg:w-[410px] xl:w-[440px] shrink-0 h-full bg-[#141518] text-[#e6e8ee] border-l border-[#262932] flex flex-col relative select-text ${
        dragOver ? "ring-2 ring-inset ring-blue-500" : ""
      }`}
    >
      {/* Antigravity-Style Top Header */}
      <div className="h-12 shrink-0 border-b border-[#252830] px-3.5 flex items-center justify-between gap-2 bg-[#16181c]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-6 w-6 rounded-md bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-semibold text-[#eceef4] truncate">
            {session ? `Editing: ${session.file_name}` : "DocuCraft AI Assistant"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onNewChat}
            title="New conversation"
            className="p-1.5 rounded-md text-[#9aa0ac] hover:text-white hover:bg-[#252832] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            title="OpenAI API Key Settings"
            className={`p-1.5 rounded-md transition cursor-pointer ${
              showSettings
                ? "bg-blue-500/20 text-blue-400"
                : openAiKey
                ? "text-emerald-400 hover:bg-[#252832]"
                : "text-[#9aa0ac] hover:text-white hover:bg-[#252832]"
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible OpenAI API Key Drawer */}
      {showSettings && (
        <div className="shrink-0 border-b border-[#282c36] bg-[#1b1d23] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
              <KeyRound className="w-3.5 h-3.5 text-blue-400" />
              OpenAI API Key (Optional)
            </span>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="text-[#8e95a3] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-[#9aa0ac] leading-relaxed">
            Stored locally in your browser. With a key, GPT-4o plans arbitrary multi-line edits.
            Without a key, the built-in Smart Local Parser still executes edits directly.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="sk-..."
              className="flex-1 rounded-lg bg-[#111216] border border-[#2e323d] px-2.5 py-1.5 text-xs text-white placeholder-[#5e6472] focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => {
                onSaveOpenAiKey(keyInput.trim());
                setShowSettings(false);
              }}
              className="rounded-lg bg-[#2f81f7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Timeline / Messages */}
      <div className="flex-1 overflow-y-auto dark-scroll px-3.5 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="h-11 w-11 rounded-2xl bg-[#1e2129] border border-[#2c303b] flex items-center justify-center text-blue-400 mb-3">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-white">
              Upload any file &amp; ask for any change
            </h3>
            <p className="mt-1.5 text-xs text-[#8d94a3] leading-relaxed max-w-xs">
              Drop a <strong>PDF, Word, Excel, or PowerPoint</strong> file below and describe the
              change — a name, number, amount, line, or new clause — keeping exact font, size &amp;
              color.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="space-y-1.5">
              {msg.role === "user" ? (
                <div className="rounded-xl bg-[#22252d] border border-[#2e323d] p-3 space-y-2">
                  {msg.fileName && (
                    <div className="inline-flex items-center gap-1.5 rounded-md bg-[#16181d] border border-[#2d313b] px-2 py-1 text-[11px] text-[#cdd3df]">
                      <FileText className="w-3 h-3 text-blue-400" />
                      <span className="truncate max-w-[230px]">{msg.fileName}</span>
                    </div>
                  )}
                  <p className="text-xs text-[#f1f3f8] whitespace-pre-wrap leading-relaxed">
                    {msg.text}
                  </p>
                </div>
              ) : (
                <div className="px-1 space-y-2">
                  <p className="text-xs text-[#d6dae4] leading-relaxed">{msg.text}</p>

                  {msg.plannerUsed && (
                    <div className="text-[10px] font-medium text-[#7f8796]">
                      Planner: {msg.plannerUsed}
                    </div>
                  )}

                  {msg.changes && msg.changes.length > 0 && (
                    <div className="space-y-1.5">
                      {msg.changes.map((c, idx) => (
                        <div
                          key={idx}
                          className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                            c.locations > 0
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                              : "border-amber-500/25 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          <div className="flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="font-semibold break-words">
                                {c.op === "insert_after"
                                  ? `Added "${c.replacement}" after "${c.target}"`
                                  : c.op === "delete"
                                  ? `Deleted "${c.target}"`
                                  : `"${c.target}" → "${c.replacement}"`}
                              </div>
                              <div className="text-[10px] opacity-80 mt-0.5">
                                {c.locations} location(s) • Style: {c.preserved_style}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.downloadUrl && (
                    <a
                      href={resolveBackendUrl(msg.downloadUrl)}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#222630] border border-[#323746] px-2.5 py-1.5 text-[11px] font-semibold text-blue-300 hover:bg-[#2a2f3c] transition"
                    >
                      <Download className="w-3 h-3" />
                      Download Updated File
                    </a>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {busy && (
          <div className="flex items-center gap-2 px-1 text-xs text-blue-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Analyzing fonts, applying exact-style edit &amp; re-rendering...</span>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Quick Prompt Chips when doc is loaded */}
      {quickPrompts.length > 0 && (
        <div className="shrink-0 px-3.5 pb-2 flex gap-1.5 overflow-x-auto dark-scroll">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => onChangePromptDraft(qp)}
              className="shrink-0 rounded-full border border-[#2c303a] bg-[#1b1e24] px-2.5 py-1 text-[10px] text-[#aeb5c4] hover:text-white hover:border-[#3e4452] transition cursor-pointer"
            >
              {qp}
            </button>
          ))}
        </div>
      )}

      {/* Signature Antigravity Bottom Composer Box (matching Screenshot 2!) */}
      <div className="shrink-0 p-3 pt-1">
        <div className="rounded-2xl border border-[#2d313c] bg-[#1c1e24] p-3 shadow-lg focus-within:border-blue-500/70 transition">
          {/* Attached document pill inside prompt box */}
          {session ? (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-[#14161a] border border-[#2a2e38] px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate text-[11px] font-medium text-[#dce0ea]">
                  {session.file_name}
                </span>
                <span className="rounded bg-[#262a34] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#9aa2b3]">
                  {session.doc_type}
                </span>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[10px] text-blue-400 hover:underline shrink-0 cursor-pointer"
              >
                Replace
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mb-2 w-full rounded-lg border border-dashed border-[#343946] bg-[#16181d] px-2.5 py-1.5 text-[11px] text-[#98a0b0] hover:text-white hover:border-blue-500/60 transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-blue-400" />
              Drop or attach PDF, Word (.docx), Excel, or PPTX
            </button>
          )}

          <textarea
            rows={3}
            value={promptDraft}
            onChange={(e) => onChangePromptDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              session
                ? 'Ask me to edit anything... e.g. Change "John Doe" to "Bob Miller" and "Draft Proposal (v1)" to "Final Submission (v2)"'
                : "Upload a document first, then describe any edit..."
            }
            className="w-full resize-none bg-transparent text-xs text-[#f1f3f8] placeholder-[#6c7383] focus:outline-none leading-relaxed"
          />

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = "";
            }}
          />

          <div className="mt-2 flex items-center justify-between gap-2 pt-1.5 border-t border-[#262a33]">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach PDF, Word, Excel, or PowerPoint"
                className="h-7 w-7 rounded-full text-[#9aa0ac] hover:text-white hover:bg-[#2a2e38] flex items-center justify-center transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>

              <div className="relative flex items-center">
                <select
                  value={model}
                  onChange={(e) => onChangeModel(e.target.value)}
                  className="appearance-none bg-transparent pr-5 pl-1.5 py-1 text-[11px] font-medium text-[#b8becb] hover:text-white focus:outline-none cursor-pointer"
                >
                  <option value="gpt-4o-mini" className="bg-[#1c1e24]">
                    OpenAI GPT-4o Mini {openAiKey ? "" : "(Fallback Ready)"}
                  </option>
                  <option value="gpt-4o" className="bg-[#1c1e24]">
                    OpenAI GPT-4o
                  </option>
                  <option value="smart-local" className="bg-[#1c1e24]">
                    Smart Local Parser
                  </option>
                </select>
                <ChevronDown className="w-3 h-3 text-[#7e8594] pointer-events-none -ml-4" />
              </div>
            </div>

            <button
              type="button"
              disabled={busy || !promptDraft.trim() || !session}
              onClick={handleSend}
              title="Apply edit"
              className="h-8 w-8 rounded-full bg-[#2f81f7] text-white flex items-center justify-center shadow-sm hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shrink-0"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Copy,
  CornerDownLeft,
  Languages,
  RefreshCw,
} from "lucide-react";
import ListenControls from "@/components/audio/ListenControls";

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fallback
  }
  try {
    const el = document.createElement("textarea");
    el.value = value;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export default function MessageActionBar({
  content,
  speechLanguageCode,
  isStreaming,
  disableActions,
  translateOpen,
  onToggleTranslate,
  onRegenerate,
  onSaveToNotes,
  onFollowUp,
}: {
  content: string;
  speechLanguageCode?: string;
  isStreaming?: boolean;
  disableActions?: boolean;
  translateOpen: boolean;
  onToggleTranslate: () => void;
  onRegenerate: () => void;
  onSaveToNotes: () => void;
  onFollowUp: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  if (isStreaming || !content.trim()) return null;

  const handleCopy = async () => {
    const ok = await copyText(content);
    if (!ok) return;
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1800);
  };

  const handleSave = () => {
    onSaveToNotes();
    setSaved(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setSaved(false), 2200);
  };

  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 transition hover:bg-white/[0.06] hover:text-white"
          title="Copy answer"
        >
          {copied ? <Check size={12} className="text-emerald-300" /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>

        <button
          type="button"
          onClick={onRegenerate}
          disabled={disableActions}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 transition hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          title="Regenerate response"
        >
          <RefreshCw size={12} />
          <span>Regenerate</span>
        </button>

        <button
          type="button"
          onClick={onToggleTranslate}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
            translateOpen
              ? "border-violet-400/40 bg-violet-500/15 text-violet-200"
              : "border-white/10 text-gray-300 hover:bg-white/[0.06] hover:text-white"
          }`}
          title="Translate this answer with Sarvam Mayura"
        >
          <Languages size={12} />
          <span>Translate</span>
        </button>

        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 transition hover:bg-white/[0.06] hover:text-white"
          title="Save this answer to My Notes"
        >
          {saved ? <Check size={12} className="text-emerald-300" /> : <BookmarkPlus size={12} />}
          <span>{saved ? "Saved to Notes" : "Save to Notes"}</span>
        </button>

        <button
          type="button"
          onClick={onFollowUp}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 transition hover:bg-white/[0.06] hover:text-white"
          title="Ask a follow-up question"
        >
          <CornerDownLeft size={12} />
          <span>Ask follow-up</span>
        </button>
      </div>

      <div>
        <ListenControls text={content} defaultLanguageCode={speechLanguageCode} />
      </div>
    </div>
  );
}

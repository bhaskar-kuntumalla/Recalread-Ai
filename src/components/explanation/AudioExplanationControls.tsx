"use client";

import { Volume2 } from "lucide-react";
import ListenControls from "@/components/audio/ListenControls";

export default function AudioExplanationControls({
  languageLabel,
  text,
  defaultLanguageCode,
}: {
  languageLabel: string;
  text?: string;
  defaultLanguageCode?: string;
}) {
  const safeText = (text || "").trim();

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-gray-300">
          <Volume2 size={14} className="text-orange-300" />
          <span>Listen to explanation (Sarvam Bulbul v4)</span>
        </div>
        <span className="text-[10px] text-gray-500">{languageLabel}</span>
      </div>
      {safeText ? (
        <ListenControls
          text={safeText}
          defaultLanguageCode={defaultLanguageCode}
          label="Play audio"
        />
      ) : (
        <p className="text-[11px] text-gray-500">
          Generate an explanation first to play it aloud with Sarvam Bulbul TTS.
        </p>
      )}
    </div>
  );
}

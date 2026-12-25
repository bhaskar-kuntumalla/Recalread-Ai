"use client";

import { Pause, Play, Volume2 } from "lucide-react";
import { useState } from "react";

export default function AudioExplanationControls({ languageLabel }: { languageLabel: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-gray-300">
          <Volume2 size={14} className="text-violet-300" />
          <span>Listen to explanation (UI only)</span>
        </div>
        <span className="text-[10px] text-gray-500">{languageLabel}</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-white hover:bg-violet-500"
          aria-label={playing ? "Pause" : "Play"}
          title="Demo only - TTS not connected"
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
        <div className="flex-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-1/3 rounded-full bg-violet-500/70" />
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-gray-600"><span>0:00</span><span>0:00</span></div>
        </div>
      </div>
      <p className="mt-2 text-[10px] text-gray-500">Audio playback is a mock UI. Connect Sarvam Bulbul (TTS) for real voice output.</p>
    </div>
  );
}

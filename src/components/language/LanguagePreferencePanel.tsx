"use client";

import { useState } from "react";
import { Globe, MessageSquareText, Wand2 } from "lucide-react";
import LanguageSelector from "./LanguageSelector";
import ExplanationStyleSelector from "./ExplanationStyleSelector";
import { DEFAULT_LANGUAGE_PREFERENCES, getLanguagePreferences, setLanguagePreferences, type LanguagePreferences, type ScriptPreference } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";

function Toggle({ on, onChange, label, desc }: { on: boolean; onChange: () => void; label: string; desc: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4">
      <div>
        <p className="text-sm">{label}</p>
        <p className="mt-1 text-xs text-gray-500">{desc}</p>
      </div>
      <button onClick={onChange} aria-pressed={on} className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-violet-600" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}

export default function LanguagePreferencePanel({ compact = false }: { compact?: boolean }) {
  const [prefs, setPrefs] = useState<LanguagePreferences>(() => {
    if (typeof window === "undefined") return DEFAULT_LANGUAGE_PREFERENCES;
    return getLanguagePreferences();
  });
  const [saved, setSaved] = useState(false);

  const update = (patch: Partial<LanguagePreferences>) => {
    const next = setLanguagePreferences(patch);
    setPrefs(next);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1200);
  };

  return (
    <div className={compact ? "" : "rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6"}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-medium flex items-center gap-2"><Globe size={16} className="text-violet-400" /> Language & Learning Preferences</h2>
          <p className="mt-1 text-xs text-gray-500">Choose how RecallRead AI understands you and explains concepts across chat, PDF Q&amp;A, summaries, flashcards, quizzes, and voice.</p>
        </div>
        {saved && <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-400">Saved</span>}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <LanguageSelector label="Primary language" value={prefs.primaryLanguage} onChange={(v) => update({ primaryLanguage: v })} />
        <LanguageSelector label="Input language" value={prefs.inputLanguage} onChange={(v) => update({ inputLanguage: v })} includeAuto />
        <LanguageSelector label="Response language" value={prefs.responseLanguage} onChange={(v) => update({ responseLanguage: v })} includeSameAsInput />
        <div>
          <p className="mb-2 text-xs text-gray-400">Script preference</p>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: "native", label: "Native Script", desc: "e.g. తెలుగు" },
              { id: "roman", label: "Roman Script", desc: "e.g. Telugulo" },
            ] as { id: ScriptPreference; label: string; desc: string }[]).map((s) => (
              <button key={s.id} onClick={() => update({ scriptPreference: s.id })} className={`rounded-xl border p-3 text-left transition ${prefs.scriptPreference === s.id ? "border-violet-500/50 bg-violet-500/10" : "border-white/10 bg-white/[0.02] hover:bg-white/[0.05]"}`}>
                <p className="text-sm font-medium">{s.label}</p>
                <p className="mt-1 text-[11px] text-gray-500">{s.desc}</p>
              </button>
            ))}
          </div>
        </div>
        <ExplanationStyleSelector value={prefs.explanationStyle} onChange={(v) => update({ explanationStyle: v })} />
        <LanguageSelector label="Voice language preference (Saaras / Bulbul)" value={prefs.voiceLanguage} onChange={(v) => update({ voiceLanguage: v })} includeAuto />
      </div>

      <div className="mt-6 space-y-4">
        <Toggle on={prefs.mixedLanguageMode} onChange={() => update({ mixedLanguageMode: !prefs.mixedLanguageMode })} label="Mixed language mode" desc="Mix your language with English and preserve technical terms in English (recommended for learning)." />
        <Toggle on={prefs.autoDetectEnabled} onChange={() => update({ autoDetectEnabled: !prefs.autoDetectEnabled })} label="Auto-detect language" desc="Automatically detect the user's language and style (English, Telugu, Tanglish, Hindi, Hinglish, Telugu + English, Hindi + English, and more)." />
      </div>

      <div className="mt-6 rounded-xl border border-violet-500/15 bg-violet-500/[0.05] p-4">
        <p className="flex items-center gap-2 text-xs font-medium text-violet-200"><Wand2 size={14} /> Preview (sample/mock)</p>
        <p className="mt-2 text-sm leading-7 text-gray-300">
          Response language: <span className="text-white">{getLanguageLabel(prefs.responseLanguage)}</span> · Style: <span className="text-white">{prefs.scriptPreference === "roman" ? "Roman script" : "Native script"}</span> · Mixed mode: <span className="text-white">{prefs.mixedLanguageMode ? "On" : "Off"}</span>
        </p>
        <p className="mt-2 text-xs leading-6 text-gray-500">
          <MessageSquareText size={12} className="mr-1 inline text-violet-300" />
          Example: &quot;Photosynthesis&quot; can be explained in {getLanguageLabel(prefs.primaryLanguage)} while keeping technical terms like <span className="text-gray-300">photosynthesis</span> and <span className="text-gray-300">chlorophyll</span> in English.
        </p>
      </div>
    </div>
  );
}

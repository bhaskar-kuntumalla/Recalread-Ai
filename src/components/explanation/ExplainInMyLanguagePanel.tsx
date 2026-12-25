"use client";

import { useMemo, useState } from "react";
import { X, Sparkles, BookOpen, StickyNote, Layers, RefreshCw, Languages } from "lucide-react";
import LanguageSelector from "@/components/language/LanguageSelector";
import ExplanationStyleSelector from "@/components/language/ExplanationStyleSelector";
import AudioExplanationControls from "./AudioExplanationControls";
import { ExplanationStyle, getLanguageLabel } from "@/lib/languages";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { generateMockExplanation, type ExplanationResultData } from "@/lib/explanation-service";

export type ExplainAction = "explain" | "translate_explain" | "simplify" | "example" | "summarize";

export default function ExplainInMyLanguagePanel({
  text,
  sourceLabel,
  onClose,
  onGenerateNotes,
  onGenerateFlashcard,
  initialAction = "explain",
}: {
  text: string;
  sourceLabel?: string;
  onClose: () => void;
  onGenerateNotes?: (result: ExplanationResultData) => void;
  onGenerateFlashcard?: (result: ExplanationResultData) => void;
  initialAction?: ExplainAction;
}) {
  const prefs = getLanguagePreferences();
  const [targetLanguage, setTargetLanguage] = useState(prefs.responseLanguage === "same_as_input" ? prefs.primaryLanguage : prefs.responseLanguage);
  const [style, setStyle] = useState<ExplanationStyle>(prefs.explanationStyle || "simple");
  const [action, setAction] = useState<ExplainAction>(initialAction);
  const [result, setResult] = useState<ExplanationResultData>(() =>
    generateMockExplanation({ text, targetLanguage: prefs.responseLanguage === "same_as_input" ? prefs.primaryLanguage : prefs.responseLanguage, style: prefs.explanationStyle || "simple", sourceLabel })
  );

  const actionLabel = useMemo(() => {
    const map: Record<ExplainAction, string> = {
      explain: "Explain",
      translate_explain: "Translate + Explain",
      simplify: "Simplify",
      example: "Real-life example",
      summarize: "Summarize",
    };
    return map[action];
  }, [action]);

  const run = (nextAction: ExplainAction = action, nextLang = targetLanguage, nextStyle = style) => {
    setAction(nextAction);
    const styleForAction: ExplanationStyle = nextAction === "simplify" ? "simple" : nextAction === "summarize" ? "exam_ready" : nextStyle;
    setResult(generateMockExplanation({ text, targetLanguage: nextLang, style: styleForAction, sourceLabel }));
  };

  return (
    <div className="rounded-2xl border border-violet-500/20 bg-[#121722] shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-4 py-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium"><Sparkles size={15} className="text-violet-400" /> Explain in My Language <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">Sample mock</span></div>
          <p className="mt-1 text-[11px] text-gray-500">Original source is unchanged. Connect AI/translation service for real explanations.</p>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-gray-500 hover:bg-white/5 hover:text-white" aria-label="Close explanation panel"><X size={16} /></button>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-gray-500">Original selected text</p>
            <p className="mt-2 max-h-32 overflow-y-auto text-xs leading-6 text-gray-300">{text || "No text selected."}</p>
            {sourceLabel && <p className="mt-2 text-[10px] text-violet-300">Source: {sourceLabel}</p>}
          </div>

          <LanguageSelector label="Response language" value={targetLanguage} onChange={(v) => { setTargetLanguage(v); run(action, v, style); }} />
          <ExplanationStyleSelector value={style} onChange={(v) => { setStyle(v); run(action, targetLanguage, v); }} />

          <div>
            <p className="mb-2 text-xs text-gray-400">Quick actions</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["explain", "Explain"],
                ["translate_explain", "Translate+Explain"],
                ["simplify", "Simplify"],
                ["example", "Real-life example"],
                ["summarize", "Summarize"],
              ].map(([id, label]) => (
                <button key={id} onClick={() => run(id as ExplainAction)} className={`rounded-lg border px-3 py-2 text-[11px] transition ${action === id ? "border-violet-500/40 bg-violet-500/10 text-violet-200" : "border-white/10 bg-white/[0.02] text-gray-300 hover:bg-white/[0.05]"}`}>{label}</button>
              ))}
            </div>
          </div>

          <button onClick={() => run(action)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-xs text-gray-200 hover:bg-white/[0.05]"><RefreshCw size={14} /> Explain again</button>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#0f131b] p-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-400">
              <span className="rounded-full bg-violet-500/10 px-2 py-1 text-violet-300"><Languages size={11} className="mr-1 inline" />{getLanguageLabel(result.targetLanguage)}</span>
              <span className="rounded-full bg-white/[0.05] px-2 py-1">{actionLabel}</span>
              <span className="rounded-full bg-white/[0.05] px-2 py-1">{style.replace(/_/g, " ")}</span>
            </div>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-gray-200">{result.explanation}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-gray-500">Simple example</p>
              <p className="mt-2 text-sm leading-7 text-gray-300">{result.simpleExample}</p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-gray-500">Key takeaway</p>
              <p className="mt-2 text-sm leading-7 text-gray-300">{result.keyTakeaway}</p>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-gray-500">Important keywords</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {result.keywords.map((k) => <span key={k} className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-gray-300">{k}</span>)}
            </div>
          </div>

          <AudioExplanationControls languageLabel={getLanguageLabel(result.targetLanguage)} />

          <div className="flex flex-wrap gap-2">
            <button onClick={() => onGenerateNotes?.(result)} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/[0.05]"><StickyNote size={14} /> Generate Notes</button>
            <button onClick={() => onGenerateFlashcard?.(result)} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/[0.05]"><Layers size={14} /> Create Flashcard</button>
            <button onClick={() => run(action)} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/[0.05]"><BookOpen size={14} /> Change / Refresh</button>
          </div>
          <p className="text-[10px] text-gray-600">{result.note}</p>
        </div>
      </div>
    </div>
  );
}

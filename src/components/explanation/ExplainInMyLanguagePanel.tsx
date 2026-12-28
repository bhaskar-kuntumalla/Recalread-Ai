"use client";

import { useMemo, useState } from "react";
import { X, Sparkles, BookOpen, StickyNote, Layers, RefreshCw, Languages, Loader2 } from "lucide-react";
import LanguageSelector from "@/components/language/LanguageSelector";
import ExplanationStyleSelector from "@/components/language/ExplanationStyleSelector";
import AudioExplanationControls from "./AudioExplanationControls";
import { ExplanationStyle, getLanguageLabel } from "@/lib/languages";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { mapAppLanguageToSarvamCode } from "@/lib/sarvam-options";
import type { ExplanationResultData } from "@/lib/explanation-service";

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
  const initialLang =
    prefs.responseLanguage === "same_as_input" ? "same_as_input" : prefs.responseLanguage;
  const [targetLanguage, setTargetLanguage] = useState(initialLang);
  const [style, setStyle] = useState<ExplanationStyle>(prefs.explanationStyle || "simple");
  const [action, setAction] = useState<ExplainAction>(initialAction);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExplanationResultData>({
    originalText: text,
    detectedLanguage: initialLang,
    targetLanguage: initialLang,
    style: prefs.explanationStyle || "simple",
    explanation: "",
    simpleExample: "",
    keyTakeaway: "",
    keywords: [],
    note: "Powered by Sarvam 105B. Click any action to generate a live explanation.",
    isMock: false,
  });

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

  const run = async (nextAction: ExplainAction = action, nextLang = targetLanguage, nextStyle = style) => {
    if (!text.trim()) {
      setError("No text provided to explain.");
      return;
    }
    setAction(nextAction);
    setLoading(true);
    setError(null);
    const styleForAction: ExplanationStyle =
      nextAction === "simplify" ? "simple" : nextAction === "summarize" ? "exam_ready" : nextStyle;
    const actionInstruction: Record<ExplainAction, string> = {
      explain: "Explain this concept clearly.",
      translate_explain: "First give a clear translation/meaning, then explain it simply.",
      simplify: "Explain this in the simplest possible everyday language.",
      example: "Explain this concept with a relatable real-life example.",
      summarize: "Summarize the key points concisely for quick revision.",
    };
    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `${actionInstruction[nextAction]}\n\nText:\n${text.trim().slice(0, 4000)}`,
          languageHint: nextLang,
          style: styleForAction,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { answer?: unknown; error?: unknown };
      if (!resp.ok || typeof data.answer !== "string" || !data.answer.trim()) {
        setError(typeof data.error === "string" ? data.error : "Could not generate explanation.");
        return;
      }
      setResult({
        originalText: text,
        detectedLanguage: nextLang,
        targetLanguage: nextLang,
        style: styleForAction,
        explanation: data.answer.trim(),
        simpleExample: "Generated live via Sarvam 105B above.",
        keyTakeaway: "Use Listen below to hear this explanation aloud via Sarvam Bulbul v4.",
        keywords: [],
        note: "Generated live with Sarvam 105B.",
        isMock: false,
      });
    } catch {
      setError("Network error while contacting Sarvam AI.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-orange-500/20 bg-[var(--surface)] shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium"><Sparkles size={15} className="text-orange-400" /> Explain in My Language <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] text-orange-700 dark:text-orange-200">Sarvam 105B</span></div>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Original source is unchanged. Live multilingual explanations powered by Sarvam AI.</p>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]" aria-label="Close explanation panel"><X size={16} /></button>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-[var(--muted)]">Original selected text</p>
            <p className="mt-2 max-h-32 overflow-y-auto text-xs leading-6 text-[var(--foreground)]/85">{text || "No text selected."}</p>
            {sourceLabel && <p className="mt-2 text-[10px] text-orange-700 dark:text-orange-300">Source: {sourceLabel}</p>}
          </div>

          <LanguageSelector label="Response language" value={targetLanguage} onChange={(v) => { setTargetLanguage(v); run(action, v, style); }} />
          <ExplanationStyleSelector value={style} onChange={(v) => { setStyle(v); run(action, targetLanguage, v); }} />

          <div>
            <p className="mb-2 text-xs text-[var(--muted)]">Quick actions</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["explain", "Explain"],
                ["translate_explain", "Translate+Explain"],
                ["simplify", "Simplify"],
                ["example", "Real-life example"],
                ["summarize", "Summarize"],
              ].map(([id, label]) => (
                <button key={id} onClick={() => run(id as ExplainAction)} className={`rounded-lg border px-3 py-2 text-[11px] transition ${action === id ? "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-200" : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"}`}>{label}</button>
              ))}
            </div>
          </div>

          <button onClick={() => void run(action)} disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-3 py-2.5 text-xs font-medium text-white hover:bg-orange-500 disabled:opacity-50">{loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {loading ? "Generating..." : "Explain with Sarvam AI"}</button>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]">
              <span className="rounded-full bg-orange-500/10 px-2 py-1 text-orange-700 dark:text-orange-300"><Languages size={11} className="mr-1 inline" />{getLanguageLabel(result.targetLanguage)}</span>
              <span className="rounded-full bg-[var(--surface-elevated)] px-2 py-1">{actionLabel}</span>
              <span className="rounded-full bg-[var(--surface-elevated)] px-2 py-1">{style.replace(/_/g, " ")}</span>
            </div>
            {error && <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-200">{error}</p>}
            {loading ? (
              <div className="mt-4 flex items-center gap-2 text-xs text-[var(--muted)]"><Loader2 size={14} className="animate-spin" /> Generating explanation in {getLanguageLabel(targetLanguage)}...</div>
            ) : result.explanation ? (
              <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[var(--foreground)]">{result.explanation}</p>
            ) : (
              <p className="mt-4 text-xs text-[var(--muted)]">Click &ldquo;Explain with Sarvam AI&rdquo; or any quick action on the left to generate a live explanation.</p>
            )}
          </div>

          <AudioExplanationControls
            languageLabel={getLanguageLabel(result.targetLanguage)}
            text={result.explanation}
            defaultLanguageCode={mapAppLanguageToSarvamCode(result.targetLanguage) || undefined}
          />

          <div className="flex flex-wrap gap-2">
            <button onClick={() => onGenerateNotes?.(result)} className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"><StickyNote size={14} /> Generate Notes</button>
            <button onClick={() => onGenerateFlashcard?.(result)} className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"><Layers size={14} /> Create Flashcard</button>
            <button onClick={() => run(action)} className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"><BookOpen size={14} /> Change / Refresh</button>
          </div>
          <p className="text-[10px] text-[var(--muted)]/80">{result.note}</p>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Languages, Loader2, Send, X } from "lucide-react";
import {
  SARVAM_LANGUAGES,
  detectSarvamLanguageFromText,
  getSarvamLanguageByCode,
  mapAppLanguageToSarvamCode,
} from "@/lib/sarvam-options";
import { translatePreservingCitations, type TranslatePreservingResult } from "@/lib/translation-client";
import ListenControls from "@/components/audio/ListenControls";

const MAX_UI_TRANSLATION_CHARS = 5000;
const CITATION_SPLIT = /(\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\])/g;
const CITATION_EXACT = /^\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\]$/;

function renderTranslatedCitations(text: string) {
  return text.split(CITATION_SPLIT).map((part, index) =>
    CITATION_EXACT.test(part) ? (
      <span
        key={index}
        className="mx-0.5 inline-flex items-center rounded bg-orange-500/20 px-1.5 py-0.5 align-middle text-[11px] font-medium text-orange-700 dark:text-orange-200"
      >
        {part}
      </span>
    ) : (
      <span key={index}>{part}</span>
    )
  );
}

async function writeClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall back below.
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

export default function TranslationPanel({
  initialText,
  defaultTargetLanguageId,
  sourceLabel,
  documentName,
  onUseText,
  onClose,
}: {
  initialText: string;
  defaultTargetLanguageId?: string;
  sourceLabel?: string;
  documentName?: string;
  onUseText?: (text: string) => void;
  onClose?: () => void;
}) {
  const initialTargetCode = useMemo(() => {
    const preferred = mapAppLanguageToSarvamCode(defaultTargetLanguageId);
    const detected = detectSarvamLanguageFromText(initialText);
    if (preferred && preferred !== detected) return preferred;
    return detected === "te-IN" ? "en-IN" : "te-IN";
  }, [defaultTargetLanguageId, initialText]);

  const [text, setText] = useState(initialText);
  const [sourceCode, setSourceCode] = useState("auto");
  const [targetCode, setTargetCode] = useState(initialTargetCode);
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TranslatePreservingResult | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const resultTargetLabel = result
    ? getSarvamLanguageByCode(result.targetLanguageCode)?.label || result.targetLanguageCode
    : null;
  const sameLanguage = sourceCode !== "auto" && sourceCode === targetCode;
  const tooLong = text.length > MAX_UI_TRANSLATION_CHARS;
  const canTranslate =
    text.trim().length > 0 && !tooLong && !sameLanguage && !isTranslating;
  const detectedLabel = result
    ? getSarvamLanguageByCode(result.sourceLanguageCode)?.label || result.sourceLanguageCode
    : null;

  const handleTranslate = async () => {
    if (!canTranslate) return;
    setIsTranslating(true);
    setError(null);
    setCopied(false);
    setResult(null);
    try {
      const translated = await translatePreservingCitations({
        text,
        sourceLanguageCode: sourceCode,
        targetLanguageCode: targetCode,
      });
      if (!translated.translatedText.trim()) {
        throw new Error("Translation service returned an empty result. Please try again.");
      }
      setResult(translated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed. Please try again.");
    } finally {
      setIsTranslating(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const ok = await writeClipboard(result.translatedText);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } else {
      setError("Could not copy automatically. Please select the translated text and copy it.");
    }
  };

  return (
    <div className="rounded-xl border border-orange-500/20 bg-[var(--surface)] p-3 text-left">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-orange-700 dark:text-orange-200">
            <Languages size={14} className="shrink-0 text-orange-700 dark:text-orange-300" />
            <span>Translate with Sarvam Mayura</span>
            <span className="rounded-full border border-orange-500/20 bg-orange-500/10 px-1.5 py-0.5 text-[9px] font-normal uppercase tracking-[0.8px] text-orange-700 dark:text-orange-300">
              Official API
            </span>
          </div>
          <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
            {sourceLabel ? `Source: ${sourceLabel}. ` : ""}
            Original text is unchanged. Mayura supports 11 verified languages and up to 1,000
            characters per request (longer text is split safely).
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            aria-label="Close translation panel"
            title="Close"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="mt-3">
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-[1px] text-[var(--muted)]">
            Text to translate (selected answer, PDF text or your own text)
          </span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResult(null);
              setError(null);
              setCopied(false);
            }}
            rows={4}
            maxLength={MAX_UI_TRANSLATION_CHARS}
            placeholder="Paste or type text to translate..."
            className="max-h-44 min-h-[84px] w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs leading-6 text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]/75 focus:border-orange-500/40"
          />
        </label>
        <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
          <span className={tooLong ? "text-red-300" : "text-gray-600"}>
            {text.length.toLocaleString()} / {MAX_UI_TRANSLATION_CHARS.toLocaleString()} characters
          </span>
          {sourceLabel?.toLowerCase().includes("pdf") && (
            <span className="text-orange-300/80">
              Translated wording is not the literal original PDF text.
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-[1px] text-[var(--muted)]">
            Source language
          </span>
          <select
            aria-label="Translation source language"
            value={sourceCode}
            onChange={(e) => {
              setSourceCode(e.target.value);
              setError(null);
            }}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/40"
          >
            <option value="auto" className="bg-[var(--background)]">
              Auto-detect (Mayura)
            </option>
            {SARVAM_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-[var(--background)]">
                {lang.label} · {lang.nativeLabel}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-[1px] text-[var(--muted)]">
            Target language
          </span>
          <select
            aria-label="Translation target language"
            value={targetCode}
            onChange={(e) => {
              setTargetCode(e.target.value);
              setError(null);
            }}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/40"
          >
            {SARVAM_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-[var(--background)]">
                {lang.label} · {lang.nativeLabel}
              </option>
            ))}
          </select>
        </label>
      </div>

      {sameLanguage && (
        <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-300">
          Source and target languages must be different. Choose another target language.
        </p>
      )}
      {tooLong && (
        <p className="mt-2 text-[10px] text-red-700 dark:text-red-300">
          Text is too long. Please translate up to {MAX_UI_TRANSLATION_CHARS.toLocaleString()}{" "}
          characters at a time.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleTranslate}
          disabled={!canTranslate}
          className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isTranslating ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Languages size={13} />
          )}
          <span>{isTranslating ? "Translating with Mayura..." : "Translate"}</span>
        </button>
        {result && (
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-[11px] text-[var(--foreground)]/85 transition hover:bg-[var(--surface-elevated)]"
          >
            {copied ? <Check size={12} className="text-emerald-700 dark:text-emerald-300" /> : <Copy size={12} />}
            <span>{copied ? "Copied" : "Copy translation"}</span>
          </button>
        )}
        {result && onUseText && (
          <button
            type="button"
            onClick={() => onUseText(result.translatedText)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/25 bg-orange-500/10 px-2.5 py-1.5 text-[11px] text-orange-700 dark:text-orange-200 transition hover:bg-orange-500/20"
          >
            <Send size={12} />
            <span>Use in chat</span>
          </button>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] leading-5 text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3">
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full bg-orange-500/15 px-2 py-0.5 font-medium text-orange-700 dark:text-orange-200">
              Mayura translation · {resultTargetLabel}
            </span>
            {detectedLabel && (
              <span className="rounded-full bg-[var(--surface-elevated)] px-2 py-0.5 text-[var(--muted)]">
                Detected source: {detectedLabel}
              </span>
            )}
            {result.hadCitations && (
              <span className="rounded-full bg-[var(--surface-elevated)] px-2 py-0.5 text-[var(--muted)]">
                Page citations preserved
              </span>
            )}
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[var(--foreground)]">
            {renderTranslatedCitations(result.translatedText)}
          </p>
          <p className="mt-2 text-[10px] leading-4 text-[var(--muted)]">
            {documentName
              ? `Translated from the AI answer about "${documentName}". The original answer is unchanged; this is a translation of the explanation, not direct text from the PDF.`
              : "Translated by Sarvam Mayura. Original text is unchanged; translated wording is not the literal original source text."}
          </p>
          <div className="mt-2">
            <ListenControls
              key={`${result.targetLanguageCode}-${result.translatedText}`}
              text={result.translatedText}
              defaultLanguageCode={result.targetLanguageCode}
              label="Listen to translation"
            />
          </div>
        </div>
      )}
    </div>
  );
}

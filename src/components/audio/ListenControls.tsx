"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, Square, Volume2 } from "lucide-react";
import {
  SARVAM_LANGUAGES,
  detectSarvamLanguageFromText,
  getSarvamLanguageByCode,
} from "@/lib/sarvam-options";

type ListenStatus = "idle" | "loading" | "playing" | "paused" | "stopped" | "error";

const AUDIO_START_EVENT = "rr-audio-start";
const MAX_SPEECH_CHARS = 2500;

export function cleanTextForSpeech(text: string): string {
  // Strip ATX Markdown heading markers (# .. ######) only at the start of lines,
  // preserving legitimate # characters inside code or normal text.
  return text
    .replace(/\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\]/g, " ")
    .replace(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*$/gm, "$1.")
    .replace(/^ {0,3}[-*+][ \t]+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\.\./g, ".")
    .trim();
}

/**
 * Splits speech text into chunks that respect Sarvam Bulbul's 2,500-character limit,
 * preferring sentence boundaries, then clause/word boundaries.
 */
export function splitSpeechChunks(text: string, maxChars = MAX_SPEECH_CHARS): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let remaining = clean;

  while (remaining.length > maxChars) {
    const windowSlice = remaining.slice(0, maxChars + 1);
    let splitAt = -1;

    // Prefer sentence-ending punctuation with space.
    for (const sep of [". ", "? ", "! ", "। ", "; "]) {
      const idx = windowSlice.lastIndexOf(sep);
      if (idx > Math.floor(maxChars * 0.45)) {
        splitAt = Math.max(splitAt, idx + 1);
      }
    }

    // Fallback to comma or whitespace boundary.
    if (splitAt === -1) {
      const commaIdx = windowSlice.lastIndexOf(", ");
      if (commaIdx > Math.floor(maxChars * 0.45)) {
        splitAt = commaIdx + 1;
      }
    }
    if (splitAt === -1) {
      const spaceIdx = windowSlice.lastIndexOf(" ");
      if (spaceIdx > Math.floor(maxChars * 0.3)) {
        splitAt = spaceIdx;
      }
    }
    if (splitAt <= 0) {
      splitAt = maxChars;
    }

    const piece = remaining.slice(0, splitAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

async function parseSpeechError(resp: Response): Promise<string> {
  const fallback = "Could not generate audio. Please try again.";
  try {
    const text = await resp.text();
    if (!text.trim()) return fallback;
    try {
      const data: unknown = JSON.parse(text);
      const err = data && typeof data === "object" ? (data as { error?: unknown }).error : null;
      if (typeof err === "string" && err.trim()) return err;
    } catch {
      // Plain text fallback.
    }
    return text.trim().slice(0, 300) || fallback;
  } catch {
    return fallback;
  }
}

export default function ListenControls({
  text,
  defaultLanguageCode,
  className,
  label,
  autoPlayKey,
  onStatusChange,
}: {
  text: string;
  defaultLanguageCode?: string;
  className?: string;
  label?: string;
  /** Change to a new non-empty value to auto-trigger playback (e.g., Voice Tutor). */
  autoPlayKey?: string;
  onStatusChange?: (status: ListenStatus, errorMessage: string | null) => void;
}) {
  const initialLanguage = useMemo(() => {
    if (defaultLanguageCode && getSarvamLanguageByCode(defaultLanguageCode)) {
      return defaultLanguageCode;
    }
    return detectSarvamLanguageFromText(text);
  }, [defaultLanguageCode, text]);

  const initialLangObj = getSarvamLanguageByCode(initialLanguage) || SARVAM_LANGUAGES[0];
  const [languageCode, setLanguageCode] = useState(initialLangObj.code);
  const [voice, setVoice] = useState(initialLangObj.voices[0].id);
  const [status, setStatus] = useState<ListenStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [chunkProgress, setChunkProgress] = useState<{ current: number; total: number } | null>(null);

  const ownerRef = useRef<symbol>(Symbol("listen-owner"));
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef(0);
  const lastAutoPlayKeyRef = useRef<string | undefined>(undefined);
  const playChunkAtRef = useRef<((idx: number, seq: number, lang: string, speaker: string) => Promise<void>) | null>(null);

  const currentLanguage = getSarvamLanguageByCode(languageCode) || SARVAM_LANGUAGES[0];
  const speechText = useMemo(() => cleanTextForSpeech(text), [text]);
  const speechChunks = useMemo(() => splitSpeechChunks(speechText, MAX_SPEECH_CHARS), [speechText]);
  const audioLoaded = status === "playing" || status === "paused" || status === "stopped";

  useEffect(() => {
    onStatusChange?.(status, error);
  }, [status, error, onStatusChange]);

  const detachAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  useEffect(() => {
    const owner = ownerRef.current;
    // Another message started audio: pause/cancel this one so only one plays.
    const handleOtherAudioStart = (event: Event) => {
      const detail = (event as CustomEvent<{ owner?: unknown }>).detail;
      if (!detail || detail.owner === owner) return;
      requestSeqRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      setStatus((previous) => {
        if (previous === "playing" || previous === "paused") return "stopped";
        if (previous === "loading") return "idle";
        return previous;
      });
      setHint(null);
    };
    window.addEventListener(AUDIO_START_EVENT, handleOtherAudioStart);
    return () => {
      window.removeEventListener(AUDIO_START_EVENT, handleOtherAudioStart);
      requestSeqRef.current += 1;
      abortRef.current?.abort();
      detachAudio();
    };
  }, [detachAudio]);

  const resetAudio = useCallback(() => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    chunksRef.current = [];
    chunkIndexRef.current = 0;
    detachAudio();
    setChunkProgress(null);
    setStatus("idle");
    setError(null);
    setHint(null);
  }, [detachAudio]);

  const switchLanguage = (nextCode: string) => {
    const nextLang = getSarvamLanguageByCode(nextCode);
    if (!nextLang) return;
    resetAudio();
    setLanguageCode(nextLang.code);
    setVoice(nextLang.voices[0].id);
  };

  const switchVoice = (nextVoice: string) => {
    if (!currentLanguage.voices.some((v) => v.id === nextVoice)) return;
    resetAudio();
    setVoice(nextVoice);
  };

  const announceAudioStart = useCallback(() => {
    window.dispatchEvent(
      new CustomEvent(AUDIO_START_EVENT, { detail: { owner: ownerRef.current } })
    );
  }, []);

  const playChunkAt = useCallback(
    async (idx: number, seq: number, lang: string, speaker: string) => {
      const chunks = chunksRef.current;
      if (seq !== requestSeqRef.current || idx < 0 || idx >= chunks.length) return;

      chunkIndexRef.current = idx;
      setChunkProgress(chunks.length > 1 ? { current: idx + 1, total: chunks.length } : null);
      setStatus("loading");
      setError(null);
      setHint(null);

      abortRef.current?.abort();
      detachAudio();

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const resp = await fetch("/api/speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: chunks[idx], languageCode: lang, voice: speaker }),
          signal: controller.signal,
        });
        if (seq !== requestSeqRef.current) return;
        if (!resp.ok) {
          throw new Error(await parseSpeechError(resp));
        }
        const blob = await resp.blob();
        if (seq !== requestSeqRef.current) return;
        if (!blob.size) {
          throw new Error("Speech service returned empty audio. Please try again.");
        }

        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => {
          if (seq !== requestSeqRef.current || audioRef.current !== audio) return;
          const nextIdx = idx + 1;
          if (nextIdx < chunksRef.current.length) {
            void playChunkAtRef.current?.(nextIdx, seq, lang, speaker);
          } else {
            audio.currentTime = 0;
            setStatus("stopped");
          }
        };

        audio.onerror = () => {
          if (seq !== requestSeqRef.current || audioRef.current !== audio) return;
          setStatus("error");
          setError("Audio playback failed. Please try again.");
        };

        try {
          await audio.play();
          if (seq === requestSeqRef.current) setStatus("playing");
        } catch (playError) {
          if (seq === requestSeqRef.current) {
            const name = playError instanceof Error ? playError.name : "";
            if (name === "NotAllowedError") {
              setStatus("paused");
              setHint("Audio is ready. Press Resume to play.");
            } else {
              throw playError;
            }
          }
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
          setStatus("idle");
          return;
        }
        setError(err instanceof Error ? err.message : "Could not generate audio. Please try again.");
        setStatus("error");
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [detachAudio]
  );

  useEffect(() => {
    playChunkAtRef.current = playChunkAt;
  }, [playChunkAt]);

  const startFreshPlayback = useCallback(() => {
    if (!speechChunks.length) {
      setError("There is no text to read.");
      setStatus("error");
      return;
    }
    announceAudioStart();
    requestSeqRef.current += 1;
    const seq = requestSeqRef.current;
    chunksRef.current = speechChunks;
    chunkIndexRef.current = 0;
    void playChunkAt(0, seq, languageCode, voice);
  }, [announceAudioStart, languageCode, playChunkAt, speechChunks, voice]);

  useEffect(() => {
    if (!autoPlayKey || autoPlayKey === lastAutoPlayKeyRef.current) return;
    lastAutoPlayKeyRef.current = autoPlayKey;
    if (!speechChunks.length) return;
    queueMicrotask(() => {
      startFreshPlayback();
    });
  }, [autoPlayKey, speechChunks.length, startFreshPlayback]);

  const handleReplay = async () => {
    if (chunksRef.current.length > 1) {
      startFreshPlayback();
      return;
    }
    const audio = audioRef.current;
    if (!audio) {
      startFreshPlayback();
      return;
    }
    announceAudioStart();
    audio.currentTime = 0;
    try {
      await audio.play();
      setError(null);
      setHint(null);
      setStatus("playing");
    } catch {
      setError("Audio playback failed. Please try again.");
      setStatus("error");
    }
  };

  const handleStop = () => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    chunkIndexRef.current = 0;
    setChunkProgress(null);
    setHint(null);
    setError(null);
    setStatus("stopped");
  };

  const handlePrimary = async () => {
    if (status === "loading") return;

    if (status === "playing") {
      audioRef.current?.pause();
      setStatus("paused");
      return;
    }

    if (status === "paused" && audioRef.current) {
      announceAudioStart();
      try {
        await audioRef.current.play();
        setHint(null);
        setError(null);
        setStatus("playing");
      } catch {
        setError("Audio playback failed. Please try again.");
        setStatus("error");
      }
      return;
    }

    if (status === "stopped") {
      if (chunksRef.current.length <= 1 && audioRef.current) {
        announceAudioStart();
        audioRef.current.currentTime = 0;
        try {
          await audioRef.current.play();
          setHint(null);
          setError(null);
          setStatus("playing");
        } catch {
          setError("Audio playback failed. Please try again.");
          setStatus("error");
        }
        return;
      }
      startFreshPlayback();
      return;
    }

    startFreshPlayback();
  };

  const chunkSuffix =
    chunkProgress && chunkProgress.total > 1 ? ` (${chunkProgress.current}/${chunkProgress.total})` : "";
  const primaryLabel =
    status === "loading"
      ? `Generating audio${chunkSuffix}...`
      : status === "playing"
        ? `Pause${chunkSuffix}`
        : status === "paused"
          ? `Resume${chunkSuffix}`
          : label || "Listen";

  return (
    <div className={`inline-flex min-w-0 flex-col gap-1 ${className || ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handlePrimary}
          disabled={status === "loading"}
          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/25 bg-violet-500/10 px-2 py-1 text-[11px] text-violet-200 transition hover:bg-violet-500/20 disabled:cursor-wait disabled:opacity-70"
          title={primaryLabel}
        >
          {status === "loading" ? (
            <Loader2 size={12} className="animate-spin" />
          ) : status === "playing" ? (
            <Pause size={12} />
          ) : status === "paused" ? (
            <Play size={12} />
          ) : (
            <Volume2 size={12} />
          )}
          <span>{primaryLabel}</span>
        </button>

        {audioLoaded && (
          <>
            <button
              type="button"
              onClick={handleStop}
              disabled={status === "stopped"}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 transition hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-40"
              title="Stop"
              aria-label="Stop audio"
            >
              <Square size={10} />
              <span>Stop</span>
            </button>
            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 transition hover:bg-white/[0.05]"
              title="Replay"
              aria-label="Replay audio"
            >
              <RotateCcw size={11} />
              <span>Replay</span>
            </button>
          </>
        )}

        <select
          aria-label="Speech language"
          value={languageCode}
          onChange={(e) => switchLanguage(e.target.value)}
          className="max-w-[96px] rounded-md border border-white/10 bg-[#121722] px-1.5 py-1 text-[10px] text-gray-300 outline-none focus:border-violet-500/40"
          title="Speech language"
        >
          {SARVAM_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code} className="bg-[#121722]">
              {lang.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Speech voice"
          value={voice}
          onChange={(e) => switchVoice(e.target.value)}
          className="max-w-[128px] rounded-md border border-white/10 bg-[#121722] px-1.5 py-1 text-[10px] text-gray-300 outline-none focus:border-violet-500/40"
          title="Speech voice"
        >
          {currentLanguage.voices.map((v) => (
            <option key={v.id} value={v.id} className="bg-[#121722]">
              {v.label}
            </option>
          ))}
        </select>
      </div>

      {(error || hint) && (
        <p className={`text-[10px] leading-4 ${error ? "text-red-300" : "text-violet-200/80"}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

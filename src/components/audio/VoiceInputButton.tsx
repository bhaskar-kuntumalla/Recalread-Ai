"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { mapAppLanguageToSarvamCode } from "@/lib/sarvam-options";

const MAX_RECORD_SECONDS = 30;

export default function VoiceInputButton({
  languageHint,
  disabled = false,
  onTranscript,
  onError,
  onStatusChange,
}: {
  languageHint?: string;
  disabled?: boolean;
  onTranscript: (text: string) => void;
  onError?: (message: string | null) => void;
  onStatusChange?: (status: "idle" | "recording" | "transcribing") => void;
}) {
  const [status, setStatus] = useState<"idle" | "recording" | "transcribing">("idle");
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const levelStatsRef = useRef<{ maxRms: number; activeFrames: number; analyserActive: boolean }>({
    maxRms: 0,
    activeFrames: 0,
    analyserActive: false,
  });

  const stopTracks = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (levelTimerRef.current) {
      clearInterval(levelTimerRef.current);
      levelTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      stopTracks();
    };
  }, []);

  const transcribeBlob = async (blob: Blob, mimeType: string) => {
    setStatus("transcribing");
    onError?.(null);
    try {
      const ext = mimeType.includes("mp4")
        ? "mp4"
        : mimeType.includes("ogg")
          ? "ogg"
          : mimeType.includes("wav")
            ? "wav"
            : "webm";
      const baseMime = (mimeType || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
      const file = new File([blob], `voice-question.${ext}`, {
        type: baseMime,
      });

      const prefs = getLanguagePreferences();
      const effectiveLang =
        languageHint && languageHint !== "same_as_input" && languageHint !== "auto"
          ? languageHint
          : prefs.voiceLanguage && prefs.voiceLanguage !== "auto" && prefs.voiceLanguage !== "same_as_input"
            ? prefs.voiceLanguage
            : "";
      const sarvamCode = effectiveLang ? mapAppLanguageToSarvamCode(effectiveLang) || "unknown" : "unknown";

      const form = new FormData();
      form.append("file", file);
      form.append("languageCode", sarvamCode);
      form.append("mode", "codemix");

      const resp = await fetch("/api/speech-to-text", { method: "POST", body: form });
      const data = (await resp.json().catch(() => ({}))) as {
        transcript?: unknown;
        error?: unknown;
      };
      if (!resp.ok) {
        onError?.(
          typeof data.error === "string" && data.error.trim()
            ? data.error
            : "Could not transcribe voice input. Please try again."
        );
        return;
      }
      if (typeof data.transcript === "string" && data.transcript.trim()) {
        onTranscript(data.transcript.trim());
      } else {
        onError?.("No speech detected. Please speak clearly and try again.");
      }
    } catch {
      onError?.("Network error while transcribing voice input.");
    } finally {
      setStatus("idle");
      setSeconds(0);
    }
  };

  const handleToggle = async () => {
    if (disabled || status === "transcribing") return;

    if (status === "recording") {
      recorderRef.current?.stop();
      return;
    }

    onError?.(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError?.("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
            ? "audio/ogg;codecs=opus"
            : MediaRecorder.isTypeSupported("audio/mp4")
              ? "audio/mp4"
              : "";

      const stats = { maxRms: 0, activeFrames: 0, analyserActive: false };
      levelStatsRef.current = stats;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          if (ctx.state === "suspended") {
            void ctx.resume().catch(() => undefined);
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          stats.analyserActive = true;
          levelTimerRef.current = setInterval(() => {
            analyser.getFloatTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i++) {
              sumSq += buf[i] * buf[i];
            }
            const rms = Math.sqrt(sumSq / buf.length);
            if (rms > stats.maxRms) stats.maxRms = rms;
            if (rms >= 0.012) stats.activeFrames += 1;
          }, 80);
        }
      } catch {
        stats.analyserActive = false;
      }

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const mime = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        const finalStats = levelStatsRef.current;
        stopTracks();
        recorderRef.current = null;

        const looksSilent =
          (finalStats.analyserActive &&
            finalStats.maxRms < 0.012 &&
            finalStats.activeFrames < 2) ||
          (blob.size < 1200 && finalStats.maxRms < 0.015);

        if (blob.size === 0 || looksSilent) {
          onError?.(
            "No audible voice detected. Check that your microphone is not muted and the right input device is selected in Chrome and Windows sound settings."
          );
          setStatus("idle");
          setSeconds(0);
          return;
        }
        void transcribeBlob(blob, mime);
      };

      recorderRef.current = recorder;
      setSeconds(0);
      setStatus("recording");
      recorder.start();

      timerRef.current = setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS && recorder.state !== "inactive") {
            recorder.stop();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopTracks();
      onError?.("Microphone access was denied or unavailable. Please allow mic permission in your browser.");
      setStatus("idle");
    }
  };

  const formattedTime = `0:${String(seconds).padStart(2, "0")}`;

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      disabled={disabled || status === "transcribing"}
      className={`inline-flex items-center gap-1.5 rounded-lg p-2 text-xs transition ${
        status === "recording"
          ? "bg-red-500/20 px-2.5 text-red-700 dark:text-red-200 ring-1 ring-red-400/40 hover:bg-red-500/30"
          : status === "transcribing"
            ? "bg-orange-500/15 px-2.5 text-orange-700 dark:text-orange-200"
            : "text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
      } disabled:cursor-not-allowed disabled:opacity-50`}
      title={
        status === "recording"
          ? "Stop recording and transcribe (Saaras v4)"
          : status === "transcribing"
            ? "Transcribing speech..."
            : "Voice input (Sarvam Saaras v4 · up to 30s)"
      }
      aria-label={
        status === "recording"
          ? "Stop recording"
          : status === "transcribing"
            ? "Transcribing speech"
            : "Start voice input"
      }
    >
      {status === "recording" ? (
        <>
          <Square size={12} fill="currentColor" />
          <span className="tabular-nums text-[11px]">{formattedTime}</span>
        </>
      ) : status === "transcribing" ? (
        <>
          <Loader2 size={14} className="animate-spin" />
          <span className="hidden text-[11px] sm:inline">Listening...</span>
        </>
      ) : (
        <Mic size={18} />
      )}
    </button>
  );
}

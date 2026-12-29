"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mic, Plus, Send, Trash2, Volume2, X } from "lucide-react";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import ListenControls from "@/components/audio/ListenControls";
import VoiceInputButton from "@/components/audio/VoiceInputButton";
import { MAX_PDF_AI_CHAT_BYTES } from "@/lib/file-validation";
import {
  DEFAULT_LANGUAGE_PREFERENCES,
  getChatLanguageOverride,
  getLanguagePreferences,
  setChatLanguageOverride,
} from "@/lib/language-preferences";
import type { ExplanationStyle } from "@/lib/languages";
import { mapAppLanguageToSarvamCode } from "@/lib/sarvam-options";
import { getConversationRepository } from "@/lib/repositories";
import { hydrateConversationsFromCloud } from "@/lib/repositories/local/conversations.local";
import { ensureBookBlob, resolveCanonicalDocumentId } from "@/lib/cloud-library-sync";
import type { BookRecord, ConversationRecord } from "@/lib/repositories/types";
import { setActiveStorageScope } from "@/lib/storage-scope";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type VoiceTutorStage =
  | "idle"
  | "recording"
  | "transcribing"
  | "review"
  | "answering"
  | "speaking"
  | "error";

export default function ReaderChatPane({
  book,
  initialConvId,
  currentPage,
  onPageCitationClick,
  externalPrompt,
  onExternalPromptConsumed,
}: {
  book: BookRecord;
  initialConvId?: string | null;
  currentPage?: number;
  onPageCitationClick: (page: number) => void;
  externalPrompt?: { id: string; text: string; autoSend?: boolean } | null;
  onExternalPromptConsumed?: () => void;
}) {
  const router = useRouter();
  const convRepo = getConversationRepository();

  const [bookConvs, setBookConvs] = useState<ConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [chatLang, setChatLang] = useState(DEFAULT_LANGUAGE_PREFERENCES.responseLanguage);
  const [chatStyle, setChatStyle] = useState<ExplanationStyle>(
    DEFAULT_LANGUAGE_PREFERENCES.explanationStyle
  );
  const [hasChatOverride, setHasChatOverride] = useState(false);

  // Hands-Free Voice Tutor state (strictly scoped to the currently opened book)
  const [voiceTutorOpen, setVoiceTutorOpen] = useState(false);
  const [tutorStage, setTutorStage] = useState<VoiceTutorStage>("idle");
  const [tutorDraft, setTutorDraft] = useState("");
  const [tutorError, setTutorError] = useState<string | null>(null);
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [autoPlayVoice, setAutoPlayVoice] = useState(true);
  const [voicePrompt, setVoicePrompt] = useState<{
    id: string;
    text: string;
    autoSend?: boolean;
  } | null>(null);
  const [tutorAnswer, setTutorAnswer] = useState<{ id: string; content: string } | null>(null);
  const awaitingVoiceAnswerRef = useRef(false);

  const reloadBookConvs = useCallback(() => {
    const list = convRepo
      .listConversations()
      .filter((c) => c.contextType === "book" && c.bookId === book.id);
    setBookConvs(list);
    return list;
  }, [book.id, convRepo]);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    const applyUser = (nextUserId: string | null) => {
      if (cancelled) return;
      if (!nextUserId) {
        setActiveStorageScope(null);
        router.replace("/login");
        return;
      }
      setActiveStorageScope(nextUserId);
      const list = reloadBookConvs();
      setActiveConvId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        const validInitial =
          initialConvId && list.some((c) => c.id === initialConvId) ? initialConvId : null;
        return validInitial ?? list[0]?.id ?? null;
      });
      void hydrateConversationsFromCloud().then((hydrated) => {
        if (cancelled || !hydrated) return;
        const refreshed = reloadBookConvs();
        setActiveConvId((prev) => {
          if (prev && refreshed.some((c) => c.id === prev)) return prev;
          const validInitial =
            initialConvId && refreshed.some((c) => c.id === initialConvId) ? initialConvId : null;
          return validInitial ?? refreshed[0]?.id ?? null;
        });
      });
    };

    if (!supabase) {
      router.replace("/login");
      return () => {
        cancelled = true;
      };
    }

    void supabase.auth.getUser().then(({ data }) => {
      applyUser(data.user?.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user?.id ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [initialConvId, reloadBookConvs, router]);

  // Strict context isolation: reject any ?conv= ID belonging to a DIFFERENT book or general chat,
  // and reset any active Voice Tutor state when switching books.
  useEffect(() => {
    const list = convRepo
      .listConversations()
      .filter((c) => c.contextType === "book" && c.bookId === book.id);
    const prefs = getLanguagePreferences();
    const override = getChatLanguageOverride();

    const validInitial =
      initialConvId && list.some((c) => c.id === initialConvId) ? initialConvId : null;

    awaitingVoiceAnswerRef.current = false;
    queueMicrotask(() => {
      setBookConvs(list);
      setActiveConvId(validInitial ?? list[0]?.id ?? null);
      setChatLang(override?.responseLanguage || prefs.responseLanguage);
      setChatStyle(override?.explanationStyle || prefs.explanationStyle);
      setHasChatOverride(override !== null);
      setTutorStage("idle");
      setTutorDraft("");
      setTutorError(null);
      setVoicePrompt(null);
      setTutorAnswer(null);
    });
  }, [book.id, convRepo, initialConvId]);

  const activeConv = activeConvId
    ? bookConvs.find((c) => c.id === activeConvId) ?? null
    : null;

  const aiEligible =
    book.extractionStatus !== "failed" &&
    book.fileSizeBytes <= MAX_PDF_AI_CHAT_BYTES;

  const aiIneligibleReason =
    book.extractionStatus === "failed"
      ? book.extractionError || "This PDF could not be parsed for AI chat."
      : `Readable here. AI Document Chat currently supports PDFs up to 20 MB.`;

  const canonicalDocumentId = resolveCanonicalDocumentId(book) ?? undefined;

  const loadBookFile = useCallback(async (): Promise<File | null> => {
    const blob = await ensureBookBlob(book.blobKey, canonicalDocumentId);
    if (!blob) return null;
    return new File([blob], book.fileName, { type: "application/pdf" });
  }, [book.blobKey, book.fileName, canonicalDocumentId]);

  const handleNewConversation = () => {
    awaitingVoiceAnswerRef.current = false;
    setActiveConvId(null);
    setTutorStage("idle");
    setTutorDraft("");
    setTutorError(null);
    setVoicePrompt(null);
    setTutorAnswer(null);
  };

  const submitVoiceQuestion = useCallback(
    (questionText: string) => {
      const clean = questionText.trim();
      if (!clean || !aiEligible) return;
      setTutorError(null);
      setTutorAnswer(null);
      awaitingVoiceAnswerRef.current = true;
      setTutorStage("answering");
      setVoicePrompt({
        id: `vt-${book.id}-${Date.now()}`,
        text: clean,
        autoSend: true,
      });
    },
    [aiEligible, book.id]
  );

  const handleAssistantResponse = useCallback(
    (msg: { id: string; content: string; status: "complete" | "error" }) => {
      if (!awaitingVoiceAnswerRef.current) return;
      awaitingVoiceAnswerRef.current = false;

      if (msg.status === "error" || !msg.content.trim()) {
        setTutorStage("error");
        setTutorError("Could not generate an answer from the book. Check the message below to retry.");
        return;
      }

      setTutorError(null);
      setTutorDraft("");
      setTutorAnswer({ id: msg.id, content: msg.content });
      setTutorStage("speaking");
    },
    []
  );

  const activeExternalPrompt = voicePrompt ?? externalPrompt;
  const handleExternalPromptConsumed = useCallback(() => {
    if (voicePrompt) {
      setVoicePrompt(null);
    } else {
      onExternalPromptConsumed?.();
    }
  }, [onExternalPromptConsumed, voicePrompt]);

  const defaultSpeechLang =
    chatLang !== "auto" && chatLang !== "same_as_input"
      ? mapAppLanguageToSarvamCode(chatLang) || undefined
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--background)]">
      {/* Book-scoped conversation switcher + Voice Tutor toggle */}
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
        <select
          value={activeConvId || "__new__"}
          onChange={(e) => setActiveConvId(e.target.value === "__new__" ? null : e.target.value)}
          aria-label="Book conversation"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
        >
          <option value="__new__">New chat for this book</option>
          {bookConvs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setVoiceTutorOpen((v) => !v)}
          disabled={!aiEligible}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
            voiceTutorOpen
              ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200"
              : "border-[var(--border)] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
          } disabled:cursor-not-allowed disabled:opacity-40`}
          title={aiEligible ? "Hands-Free Voice Tutor (Saaras + 105B + Bulbul)" : aiIneligibleReason}
          aria-pressed={voiceTutorOpen}
        >
          <Mic size={13} />
          <span className="hidden sm:inline">Voice Tutor</span>
        </button>

        <button
          type="button"
          onClick={handleNewConversation}
          className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
          title="New conversation for this book"
          aria-label="New book conversation"
        >
          <Plus size={14} />
        </button>

        {activeConvId && (
          <button
            type="button"
            onClick={() => {
              convRepo.deleteConversation(activeConvId);
              const next = reloadBookConvs();
              setActiveConvId(next[0]?.id ?? null);
            }}
            className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-600 dark:hover:text-red-300"
            title="Delete current book conversation"
            aria-label="Delete book conversation"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>

      {/* Voice Tutor Panel */}
      {voiceTutorOpen && (
        <div className="shrink-0 border-b border-orange-500/20 bg-[var(--surface)] px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Volume2 size={14} className="shrink-0 text-orange-400" />
              <span className="truncate text-xs font-medium text-[var(--foreground)]">
                Voice Tutor · {book.title}
              </span>
              <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] text-orange-700 dark:text-orange-300">
                {tutorStage === "recording"
                  ? "Recording"
                  : tutorStage === "transcribing"
                    ? "Transcribing"
                    : tutorStage === "review"
                      ? "Review"
                      : tutorStage === "answering"
                        ? "Answering"
                        : tutorStage === "speaking"
                          ? "Audio Ready"
                          : tutorStage === "error"
                            ? "Error"
                            : "Ready"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoPlayVoice((v) => !v)}
                aria-pressed={autoPlayVoice}
                className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                  autoPlayVoice
                    ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200"
                    : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)]"
                }`}
              >
                Auto-play {autoPlayVoice ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={handleNewConversation}
                className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[10px] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
              >
                New session
              </button>
              <button
                type="button"
                onClick={() => {
                  awaitingVoiceAnswerRef.current = false;
                  setVoiceTutorOpen(false);
                  setTutorAnswer(null);
                  setTutorStage("idle");
                }}
                className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                aria-label="Close Voice Tutor"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1">
              <VoiceInputButton
                languageHint={chatLang}
                disabled={!aiEligible || tutorStage === "answering"}
                onStatusChange={(s) => {
                  if (s === "recording") {
                    setTutorError(null);
                    setTutorStage("recording");
                  } else if (s === "transcribing") {
                    setTutorStage("transcribing");
                  }
                }}
                onError={(msg) => {
                  if (msg) {
                    setTutorError(msg);
                    setTutorStage("error");
                  } else {
                    setTutorError(null);
                  }
                }}
                onTranscript={(transcript) => {
                  if (autoSendVoice) {
                    setTutorDraft(transcript);
                    submitVoiceQuestion(transcript);
                  } else {
                    setTutorDraft(transcript);
                    setTutorStage("review");
                  }
                }}
              />
              <span className="text-[11px] text-[var(--foreground)]/85">
                {tutorStage === "recording"
                  ? "Tap stop when finished"
                  : tutorStage === "transcribing"
                    ? "Sarvam Saaras v4..."
                    : "Tap mic to ask by voice"}
              </span>
            </div>

            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--muted)]">
              <input
                type="checkbox"
                checked={autoSendVoice}
                onChange={(e) => setAutoSendVoice(e.target.checked)}
                className="accent-orange-500"
              />
              <span>Auto-send</span>
            </label>
          </div>

          {(tutorDraft || tutorStage === "review") && tutorStage !== "answering" && (
            <div className="mt-2.5 space-y-2">
              <textarea
                rows={2}
                value={tutorDraft}
                onChange={(e) => setTutorDraft(e.target.value)}
                placeholder="Review or edit your spoken question..."
                className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTutorDraft("");
                    setTutorStage("idle");
                  }}
                  className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={!tutorDraft.trim() || !aiEligible}
                  onClick={() => submitVoiceQuestion(tutorDraft)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-orange-500 disabled:opacity-40"
                >
                  <Send size={11} />
                  <span>Ask &amp; Speak Answer</span>
                </button>
              </div>
            </div>
          )}

          {tutorStage === "answering" && (
            <div className="mt-2.5 flex items-center gap-2 text-xs text-orange-700 dark:text-orange-200">
              <Loader2 size={13} className="animate-spin" />
              <span>Answering from &ldquo;{book.title}&rdquo; with Sarvam 105B...</span>
            </div>
          )}

          {tutorError && (
            <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-200">
              {tutorError}
            </p>
          )}

          {tutorAnswer && (
            <div className="mt-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5">
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-orange-700 dark:text-orange-300">
                Bulbul Spoken Answer
              </p>
              <ListenControls
                text={tutorAnswer.content}
                defaultLanguageCode={defaultSpeechLang}
                autoPlayKey={autoPlayVoice ? tutorAnswer.id : undefined}
                label="Speak answer"
              />
            </div>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <ChatWorkspace
          conversationId={activeConvId}
          conversationMeta={activeConv}
          recentConversations={bookConvs}
          onConversationCreated={(conv) => {
            setActiveConvId(conv.id);
            reloadBookConvs();
          }}
          onConversationsChanged={reloadBookConvs}
          onSelectConversation={(conv) => setActiveConvId(conv.id)}
          onOpenLibrary={() => undefined}
          onOpenNotes={() => undefined}
          chatLang={chatLang}
          chatStyle={chatStyle}
          hasChatOverride={hasChatOverride}
          onChatLangChange={(v) => {
            setChatLang(v);
            setChatLanguageOverride({ responseLanguage: v, explanationStyle: chatStyle });
            setHasChatOverride(true);
          }}
          onChatStyleChange={(v) => {
            setChatStyle(v);
            setChatLanguageOverride({ responseLanguage: chatLang, explanationStyle: v });
            setHasChatOverride(true);
          }}
          onResetLanguage={() => {
            const p = getLanguagePreferences();
            setChatLang(p.responseLanguage);
            setChatStyle(p.explanationStyle);
            setChatLanguageOverride(null);
            setHasChatOverride(false);
          }}
          isGuest={false}
          lockedBook={{
            id: book.id,
            documentId: canonicalDocumentId,
            fileName: book.fileName,
            aiEligible,
            aiIneligibleReason,
            loadFile: loadBookFile,
          }}
          currentPage={currentPage}
          onPageCitationClick={onPageCitationClick}
          externalPrompt={activeExternalPrompt}
          onExternalPromptConsumed={handleExternalPromptConsumed}
          onAssistantResponse={handleAssistantResponse}
          compact
        />
      </div>
    </div>
  );
}

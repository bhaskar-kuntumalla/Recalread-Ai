"use client";

import { useEffect, useRef } from "react";
import { BookOpen, FileText, Image as ImageIcon, Loader2 } from "lucide-react";
import AssistantMessage from "@/components/chat/AssistantMessage";
import { mapAppLanguageToSarvamCode } from "@/lib/sarvam-options";
import type { MessageRecord } from "@/lib/repositories/types";

export default function MessageList({
  messages,
  streamingMessageId,
  isBusy,
  loadingStatusText,
  chatLang,
  translateMessageId,
  hasAttachedPdf,
  onToggleTranslate,
  onRetry,
  onRegenerate,
  onSaveToNotes,
  onFollowUp,
  onUseTranslatedText,
  onPageCitationClick,
}: {
  messages: MessageRecord[];
  streamingMessageId: string | null;
  isBusy: boolean;
  loadingStatusText?: string | null;
  chatLang: string;
  translateMessageId: string | null;
  hasAttachedPdf: boolean;
  onToggleTranslate: (messageId: string) => void;
  onRetry: (retryText: string) => void;
  onRegenerate: (message: MessageRecord, index: number) => void;
  onSaveToNotes: (message: MessageRecord) => void;
  onFollowUp: (message: MessageRecord) => void;
  onUseTranslatedText: (text: string) => void;
  onPageCitationClick?: (page: number) => void;
}) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const lastContentLen = messages[messages.length - 1]?.content.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: streamingMessageId ? "auto" : "smooth", block: "end" });
  }, [messages.length, lastContentLen, streamingMessageId]);

  const speechLang = mapAppLanguageToSarvamCode(chatLang) ?? undefined;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[780px] space-y-7 py-6 sm:space-y-8 sm:py-8">
      {messages.map((message, index) => {
        if (message.role === "user") {
          const atts = message.attachments ?? [];
          return (
            <div key={message.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl bg-orange-600 px-4 py-2.5 text-[14.5px] leading-7 text-white shadow-sm">
                {atts.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {atts.map((att) =>
                      att.kind === "image" ? (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-black/20 p-1.5 pr-2.5"
                        >
                          {att.previewUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-[var(--border)]"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                              <ImageIcon size={15} className="text-orange-100" />
                            </div>
                          )}
                          <span className="max-w-[160px] truncate text-xs font-medium text-[var(--foreground)]">
                            {att.name}
                          </span>
                        </div>
                      ) : (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-black/20 px-2.5 py-1.5"
                        >
                          {att.kind === "library_book" ? (
                            <BookOpen size={14} className="shrink-0 text-orange-100" />
                          ) : (
                            <FileText size={14} className="shrink-0 text-orange-100" />
                          )}
                          <span className="max-w-[190px] truncate text-xs font-medium text-[var(--foreground)]">
                            {att.name}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}
                {atts.length === 0 && message.meta && (
                  <p className="mb-1 text-[10px] text-orange-100/80">{message.meta}</p>
                )}
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
              </div>
            </div>
          );
        }

        return (
          <AssistantMessage
            key={message.id}
            message={message}
            isStreaming={streamingMessageId === message.id}
            isBusy={isBusy}
            chatLang={chatLang}
            speechLanguageCode={speechLang}
            translateOpen={translateMessageId === message.id}
            onToggleTranslate={() => onToggleTranslate(message.id)}
            onRetry={onRetry}
            onRegenerate={() => onRegenerate(message, index)}
            onSaveToNotes={() => onSaveToNotes(message)}
            onFollowUp={() => onFollowUp(message)}
            onUseTranslatedText={onUseTranslatedText}
            onPageCitationClick={onPageCitationClick}
            hasAttachedPdf={hasAttachedPdf}
          />
        );
      })}
      {isBusy && !streamingMessageId && (
        <div className="flex items-center gap-2.5 pl-1 text-xs text-[var(--muted)]" role="status" aria-live="polite">
          <Loader2 size={14} className="shrink-0 text-orange-700 dark:text-orange-300 motion-safe:animate-spin" />
          <span>{loadingStatusText || "Thinking..."}</span>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

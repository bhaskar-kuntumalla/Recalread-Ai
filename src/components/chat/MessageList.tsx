"use client";

import { useEffect, useRef } from "react";
import AssistantMessage from "@/components/chat/AssistantMessage";
import { mapAppLanguageToSarvamCode } from "@/lib/sarvam-options";
import type { MessageRecord } from "@/lib/repositories/types";

export default function MessageList({
  messages,
  streamingMessageId,
  isBusy,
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
    <div className="mx-auto w-full max-w-[790px] space-y-8 py-8">
      {messages.map((message, index) => {
        if (message.role === "user") {
          return (
            <div key={message.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl bg-violet-600 px-4 py-2.5 text-[14.5px] leading-7 text-white shadow-sm">
                {message.meta && (
                  <p className="mb-1 text-[10px] text-violet-100/80">{message.meta}</p>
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
      <div ref={endRef} />
    </div>
  );
}

"use client";

import { useState } from "react";
import { FileText, Sparkles } from "lucide-react";
import MarkdownRenderer from "@/components/chat/MarkdownRenderer";
import MessageActionBar from "@/components/chat/MessageActionBar";
import TranslationPanel from "@/components/translation/TranslationPanel";
import type { MessageRecord } from "@/lib/repositories/types";

export default function AssistantMessage({
  message,
  isStreaming,
  isBusy,
  chatLang,
  speechLanguageCode,
  translateOpen,
  onToggleTranslate,
  onRetry,
  onRegenerate,
  onSaveToNotes,
  onFollowUp,
  onUseTranslatedText,
  onPageCitationClick,
  hasAttachedPdf,
}: {
  message: MessageRecord;
  isStreaming?: boolean;
  isBusy?: boolean;
  chatLang: string;
  speechLanguageCode?: string;
  translateOpen: boolean;
  onToggleTranslate: () => void;
  onRetry: (retryText: string) => void;
  onRegenerate: () => void;
  onSaveToNotes: () => void;
  onFollowUp: () => void;
  onUseTranslatedText: (text: string) => void;
  onPageCitationClick?: (page: number) => void;
  hasAttachedPdf: boolean;
}) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [highlightedPage, setHighlightedPage] = useState<number | null>(null);
  const isError = message.status === "error" || (message.meta || "").startsWith("Error:");

  const handleCitationClick = (page: number) => {
    setHighlightedPage(page);
    setSourcesOpen(true);
    onPageCitationClick?.(page);
  };

  return (
    <article className="flex gap-3.5">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600/90 text-white shadow-sm shadow-violet-900/30">
        <Sparkles size={15} />
      </div>

      {/* ChatGPT-style unboxed conversational flow */}
      <div className="min-w-0 flex-1">
        {(message.documentName || message.meta) && (
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            {message.documentName && (
              <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-violet-500/20 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                <FileText size={10} className="shrink-0" />
                <span className="truncate">PDF: {message.documentName}</span>
              </span>
            )}
            {message.meta && (
              <span
                className={`text-[10px] uppercase tracking-[1.1px] ${
                  isError ? "text-red-300/90" : "text-gray-500"
                }`}
              >
                {message.meta}
              </span>
            )}
          </div>
        )}

        {isError ? (
          <div className="space-y-2.5 rounded-xl border border-red-500/20 bg-red-500/[0.07] px-3.5 py-2.5 text-sm text-red-200">
            <p className="whitespace-pre-wrap leading-6">{message.content}</p>
            {message.retryText && (
              <button
                type="button"
                onClick={() => onRetry(message.retryText!)}
                disabled={isBusy}
                className="rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-100 transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isBusy
                  ? "Retrying..."
                  : hasAttachedPdf
                    ? "Retry with attached PDF"
                    : "Retry"}
              </button>
            )}
          </div>
        ) : (
          <>
            {message.content ? (
              <MarkdownRenderer
                content={message.content}
                onCitationClick={
                  onPageCitationClick || (message.sources && message.sources.length > 0)
                    ? handleCitationClick
                    : undefined
                }
              />
            ) : isStreaming ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-gray-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-violet-400" />
                Thinking...
              </span>
            ) : null}

            {isStreaming && message.content && (
              <span
                className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-violet-400 align-middle"
                aria-hidden="true"
              />
            )}

            <MessageActionBar
              content={message.content}
              speechLanguageCode={speechLanguageCode}
              isStreaming={isStreaming}
              disableActions={isBusy}
              translateOpen={translateOpen}
              onToggleTranslate={onToggleTranslate}
              onRegenerate={onRegenerate}
              onSaveToNotes={onSaveToNotes}
              onFollowUp={onFollowUp}
            />

            {translateOpen && !isStreaming && (
              <div className="mt-3">
                <TranslationPanel
                  key={`translate-${message.id}`}
                  initialText={message.content}
                  defaultTargetLanguageId={chatLang}
                  sourceLabel={
                    message.documentName
                      ? `AI answer about PDF "${message.documentName}"`
                      : "AI explanation"
                  }
                  documentName={message.documentName}
                  onUseText={onUseTranslatedText}
                  onClose={onToggleTranslate}
                />
              </div>
            )}

            {message.sources && message.sources.length > 0 && (
              <details
                open={sourcesOpen}
                onToggle={(e) => setSourcesOpen(e.currentTarget.open)}
                className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2"
              >
                <summary className="cursor-pointer select-none text-[10px] font-medium uppercase tracking-[1px] text-gray-400">
                  Sources · {message.sources.map((s) => `Page ${s.page}`).join(", ")}
                </summary>
                <div className="mt-2 space-y-2">
                  {message.sources.map((s, si) => {
                    const active = highlightedPage === s.page;
                    return (
                      <div
                        key={`${s.page}-${si}`}
                        className={`rounded-md px-2 py-1 text-xs leading-5 transition ${
                          active ? "bg-violet-500/10 text-gray-200" : "text-gray-400"
                        }`}
                      >
                        <span className="mr-2 inline-flex rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                          Page {s.page}
                        </span>
                        <span>{s.excerpt}</span>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </article>
  );
}

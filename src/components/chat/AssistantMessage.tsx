"use client";

import { useRef, useState } from "react";
import { ExternalLink, FileText, Globe, Sparkles } from "lucide-react";
import MarkdownRenderer from "@/components/chat/MarkdownRenderer";
import MessageActionBar from "@/components/chat/MessageActionBar";
import TranslationPanel from "@/components/translation/TranslationPanel";
import type { MessageRecord } from "@/lib/repositories/types";

function getSafeWebHref(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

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
  const hasWebSources = Boolean(message.webSources && message.webSources.length > 0);
  const [userSourcesOpen, setUserSourcesOpen] = useState<boolean | null>(null);
  const [highlightedPage, setHighlightedPage] = useState<number | null>(null);
  const sourcesRef = useRef<HTMLDetailsElement | null>(null);
  const isError = message.status === "error" || (message.meta || "").startsWith("Error:");
  const sourcesOpen = userSourcesOpen ?? (hasWebSources && !isStreaming);

  const handleCitationClick = (page: number) => {
    setHighlightedPage(page);
    setUserSourcesOpen(true);
    onPageCitationClick?.(page);
  };

  const handleJumpToSources = () => {
    setUserSourcesOpen(true);
    requestAnimationFrame(() => {
      sourcesRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  return (
    <article className="group flex gap-3.5">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400">
        <Sparkles size={14} />
      </div>

      {/* Perplexity/Notion-style unboxed conversational flow */}
      <div className="min-w-0 flex-1">
        {(message.documentName || message.meta || hasWebSources) && (
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            {message.documentName && (
              <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-orange-500/20 bg-orange-500/10 px-2 py-0.5 text-[11px] font-medium text-orange-700 dark:text-orange-200">
                <FileText size={10} className="shrink-0" />
                <span className="truncate">PDF: {message.documentName}</span>
              </span>
            )}
            {message.meta && (
              <span
                className={`text-[11px] ${
                  isError ? "text-red-500 dark:text-red-300/90" : "text-[var(--muted)]"
                }`}
              >
                {message.meta}
              </span>
            )}
            {hasWebSources && !isError && (
              <button
                type="button"
                onClick={handleJumpToSources}
                className="inline-flex items-center gap-1 rounded-md border border-orange-500/25 bg-orange-500/10 px-2 py-0.5 text-[11px] font-medium text-orange-700 transition hover:bg-orange-500/20 dark:text-orange-300"
              >
                <Globe size={10} className="shrink-0" />
                <span>View {message.webSources!.length} sources</span>
              </button>
            )}
          </div>
        )}

        {isError ? (
          <div className="space-y-2.5 rounded-xl border border-red-500/20 bg-red-500/[0.07] px-3.5 py-2.5 text-sm text-red-700 dark:text-red-200">
            <p className="whitespace-pre-wrap leading-6">{message.content}</p>
            {message.retryText && (
              <button
                type="button"
                onClick={() => onRetry(message.retryText!)}
                disabled={isBusy}
                className="rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-700 transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-100"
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
              <span className="inline-flex items-center gap-1.5 text-sm text-[var(--muted)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-orange-400" />
                Thinking...
              </span>
            ) : null}

            {isStreaming && message.content && (
              <span
                className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-orange-400 align-middle"
                aria-hidden="true"
              />
            )}

            <div className="transition-opacity duration-150 md:opacity-75 md:group-hover:opacity-100 md:focus-within:opacity-100">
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
            </div>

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

            {message.webStatus === "unavailable" && !isStreaming && (
              <p
                role="status"
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200"
              >
                <Globe size={12} className="shrink-0" />
                <span>Web search is unavailable right now — answered without live web results.</span>
              </p>
            )}

            {((message.sources && message.sources.length > 0) || hasWebSources) && (
              <details
                ref={sourcesRef}
                open={sourcesOpen}
                onToggle={(e) => setUserSourcesOpen(e.currentTarget.open)}
                className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2"
              >
                <summary className="cursor-pointer select-none text-[10px] font-medium uppercase tracking-[1px] text-[var(--muted)]">
                  {[
                    "Sources",
                    message.sources && message.sources.length > 0
                      ? message.sources.map((s) => `Page ${s.page}`).join(", ")
                      : null,
                    hasWebSources ? `${message.webSources!.length} web` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </summary>
                <div className="mt-2 space-y-2">
                  {message.sources && message.sources.length > 0 && (
                    <div className="space-y-1.5">
                      {message.sources.map((s, si) => {
                        const active = highlightedPage === s.page;
                        return (
                          <div
                            key={`pdf-${s.page}-${si}`}
                            className={`rounded-md px-2 py-1 text-xs leading-5 transition ${
                              active ? "bg-orange-500/10 text-[var(--foreground)]" : "text-[var(--muted)]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleCitationClick(s.page)}
                              className="mr-2 inline-flex rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-medium text-orange-700 transition hover:bg-orange-500/25 dark:text-orange-200"
                            >
                              Page {s.page}
                            </button>
                            <span>{s.excerpt}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {message.webSources && message.webSources.length > 0 && (
                    <div
                      className={
                        message.sources && message.sources.length > 0
                          ? "space-y-1.5 border-t border-[var(--border)] pt-2"
                          : "space-y-1.5"
                      }
                    >
                      <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[1px] text-[var(--muted)]">
                        <Globe size={11} className="text-orange-600 dark:text-orange-400" />
                        Web Sources
                      </p>
                      {message.webSources.map((ws, wi) => {
                        const safeHref = getSafeWebHref(ws.url);
                        if (!safeHref) return null;
                        const labelDomain = ws.domain || new URL(safeHref).hostname.replace(/^www\./i, "");
                        return (
                          <a
                            key={`web-${safeHref}-${wi}`}
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs transition hover:border-orange-500/40 hover:bg-orange-500/[0.06]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex min-w-0 items-center gap-1.5">
                                <span className="shrink-0 rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-medium text-orange-700 dark:text-orange-300">
                                  {labelDomain}
                                </span>
                                <span className="truncate font-medium text-[var(--foreground)]">
                                  {ws.title || labelDomain}
                                </span>
                              </span>
                              <ExternalLink size={12} className="shrink-0 text-[var(--muted)]" />
                            </div>
                            {ws.snippet && (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-[var(--muted)]">
                                {ws.snippet}
                              </p>
                            )}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </article>
  );
}

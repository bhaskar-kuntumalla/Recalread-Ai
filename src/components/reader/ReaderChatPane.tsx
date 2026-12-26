"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import { MAX_PDF_AI_CHAT_BYTES, MAX_PDF_AI_CHAT_PAGES } from "@/lib/file-validation";
import {
  DEFAULT_LANGUAGE_PREFERENCES,
  getChatLanguageOverride,
  getLanguagePreferences,
  setChatLanguageOverride,
} from "@/lib/language-preferences";
import type { ExplanationStyle } from "@/lib/languages";
import { getBlobStore, getConversationRepository } from "@/lib/repositories";
import type { BookRecord, ConversationRecord } from "@/lib/repositories/types";

export default function ReaderChatPane({
  book,
  initialConvId,
  onPageCitationClick,
  externalPrompt,
  onExternalPromptConsumed,
}: {
  book: BookRecord;
  initialConvId?: string | null;
  onPageCitationClick: (page: number) => void;
  externalPrompt?: { id: string; text: string; autoSend?: boolean } | null;
  onExternalPromptConsumed?: () => void;
}) {
  const convRepo = getConversationRepository();
  const blobs = getBlobStore();

  const [bookConvs, setBookConvs] = useState<ConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [chatLang, setChatLang] = useState(DEFAULT_LANGUAGE_PREFERENCES.responseLanguage);
  const [chatStyle, setChatStyle] = useState<ExplanationStyle>(
    DEFAULT_LANGUAGE_PREFERENCES.explanationStyle
  );
  const [hasChatOverride, setHasChatOverride] = useState(false);

  const reloadBookConvs = useCallback(() => {
    const list = convRepo
      .listConversations()
      .filter((c) => c.contextType === "book" && c.bookId === book.id);
    setBookConvs(list);
    return list;
  }, [book.id, convRepo]);

  // Strict context isolation: reject any ?conv= ID belonging to a DIFFERENT book or general chat.
  useEffect(() => {
    const list = convRepo
      .listConversations()
      .filter((c) => c.contextType === "book" && c.bookId === book.id);
    const prefs = getLanguagePreferences();
    const override = getChatLanguageOverride();

    const validInitial =
      initialConvId && list.some((c) => c.id === initialConvId) ? initialConvId : null;

    queueMicrotask(() => {
      setBookConvs(list);
      setActiveConvId(validInitial ?? list[0]?.id ?? null);
      setChatLang(override?.responseLanguage || prefs.responseLanguage);
      setChatStyle(override?.explanationStyle || prefs.explanationStyle);
      setHasChatOverride(override !== null);
    });
  }, [book.id, convRepo, initialConvId]);

  const activeConv = activeConvId
    ? bookConvs.find((c) => c.id === activeConvId) ?? null
    : null;

  const aiEligible =
    book.extractionStatus !== "failed" &&
    book.fileSizeBytes <= MAX_PDF_AI_CHAT_BYTES &&
    (book.pageCount === null || book.pageCount <= MAX_PDF_AI_CHAT_PAGES);

  const aiIneligibleReason =
    book.extractionStatus === "failed"
      ? book.extractionError || "This PDF could not be parsed for AI chat."
      : `Readable here. AI Document Chat currently supports PDFs up to 10 MB / 25 pages (this file is ${book.pageCount ?? "?"} pages).`;

  const loadBookFile = useCallback(async (): Promise<File | null> => {
    const blob = await blobs.getBlob(book.blobKey);
    if (!blob) return null;
    return new File([blob], book.fileName, { type: "application/pdf" });
  }, [blobs, book.blobKey, book.fileName]);

  const handleNewConversation = () => {
    setActiveConvId(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0d1017]">
      {/* Book-scoped conversation switcher */}
      <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.07] bg-[#10131b] px-3 py-2">
        <select
          value={activeConvId || "__new__"}
          onChange={(e) => setActiveConvId(e.target.value === "__new__" ? null : e.target.value)}
          aria-label="Book conversation"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d12] px-2.5 py-1.5 text-xs text-gray-200 outline-none focus:border-violet-500/50"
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
          onClick={handleNewConversation}
          className="rounded-lg border border-white/10 p-1.5 text-gray-300 hover:bg-white/10 hover:text-white"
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
            className="rounded-lg border border-white/10 p-1.5 text-gray-400 hover:bg-white/10 hover:text-red-300"
            title="Delete current book conversation"
            aria-label="Delete book conversation"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>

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
          isGuest={true}
          lockedBook={{
            id: book.id,
            fileName: book.fileName,
            aiEligible,
            aiIneligibleReason,
            loadFile: loadBookFile,
          }}
          onPageCitationClick={onPageCitationClick}
          externalPrompt={externalPrompt}
          onExternalPromptConsumed={onExternalPromptConsumed}
          compact
        />
      </div>
    </div>
  );
}

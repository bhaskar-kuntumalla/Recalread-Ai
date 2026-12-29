"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Languages,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import VoiceInputButton from "@/components/audio/VoiceInputButton";
import LibraryPickerModal from "@/components/chat/LibraryPickerModal";
import LanguageSelector from "@/components/language/LanguageSelector";
import TranslationPanel from "@/components/translation/TranslationPanel";
import { getLanguageLabel, getStyleLabel, type ExplanationStyle } from "@/lib/languages";
import type { OcrProgressView } from "@/lib/pdf-ocr-client";
import type { UploadedPdfDocument } from "@/lib/pdf-upload-client";
import type { BookRecord, SourceMode } from "@/lib/repositories/types";

const SOURCE_MODE_OPTIONS: Array<{
  value: SourceMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: "resources_only",
    label: "My Resources Only",
    shortLabel: "Resources",
    description: "Answer strictly from attached PDFs",
  },
  {
    value: "resources_web",
    label: "My Resources + Web",
    shortLabel: "Web",
    description: "Combine PDFs with live Tavily web results",
  },
];

export type QueuedPdfItem = {
  id: string;
  file: File;
  phase: "uploading" | "ocr" | "ready" | "failed";
  doc: UploadedPdfDocument | null;
  ocrProgress: OcrProgressView | null;
  error: string | null;
};

export type QueuedImageItem = {
  id: string;
  file: File;
  previewUrl: string;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ChatComposer({
  inputRef,
  input,
  onInputChange,
  onSend,
  onStopStreaming,
  isLoading,
  isStreaming,
  selectedPdf,
  uploadedDoc,
  pdfPhase = "idle",
  ocrProgress,
  onSelectPdf,
  onRemovePdf,
  onRetryPdf,
  pdfError,
  missingPdfNotice,
  sourceMode,
  onSourceModeChange,
  hasDocumentContext = false,
  chatLang,
  chatStyle,
  hasChatOverride,
  onChatLangChange,
  onChatStyleChange,
  onResetLanguage,
  composerTranslateOpen,
  composerTranslationSeed,
  onToggleComposerTranslate,
  onUseTranslatedText,
  onQuickPrompt,
  hideAttachButton = false,
  selectedImage,
  imagePreviewUrl,
  onSelectImage,
  onRemoveImage,
  imageError,
  libraryBooks = [],
  pdfQueue = [],
  imageQueue = [],
  onSelectFiles,
  onAttachLibraryBooks,
  onRemoveLibraryBook,
  onRemovePdfQueueItem,
  onRetryPdfQueueItem,
  onRemoveImageQueueItem,
  loadingStatusText,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onStopStreaming: () => void;
  isLoading: boolean;
  isStreaming: boolean;
  selectedPdf: File | null;
  uploadedDoc?: UploadedPdfDocument | null;
  pdfPhase?: "idle" | "uploading" | "ocr" | "ready" | "failed";
  ocrProgress?: OcrProgressView | null;
  onSelectPdf: (file: File | null) => void;
  onRemovePdf: () => void;
  onRetryPdf?: () => void;
  pdfError: string | null;
  missingPdfNotice?: string | null;
  sourceMode: SourceMode;
  onSourceModeChange: (mode: SourceMode) => void;
  hasDocumentContext?: boolean;
  chatLang: string;
  chatStyle: ExplanationStyle;
  hasChatOverride: boolean;
  onChatLangChange: (lang: string) => void;
  onChatStyleChange: (style: ExplanationStyle) => void;
  onResetLanguage: () => void;
  composerTranslateOpen: boolean;
  composerTranslationSeed: string;
  onToggleComposerTranslate: () => void;
  onUseTranslatedText: (text: string) => void;
  onQuickPrompt: (kind: "simpler" | "example") => void;
  hideAttachButton?: boolean;
  selectedImage: File | null;
  imagePreviewUrl: string | null;
  onSelectImage: (file: File | null) => void;
  onRemoveImage: () => void;
  imageError: string | null;
  libraryBooks?: BookRecord[];
  pdfQueue?: QueuedPdfItem[];
  imageQueue?: QueuedImageItem[];
  onSelectFiles?: (files: File[]) => void;
  onAttachLibraryBooks?: (books: BookRecord[]) => void;
  onRemoveLibraryBook?: (bookId: string) => void;
  onRemovePdfQueueItem?: (id: string) => void;
  onRetryPdfQueueItem?: (id: string) => void;
  onRemoveImageQueueItem?: (id: string) => void;
  loadingStatusText?: string | null;
}) {
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [chatLangOpen, setChatLangOpen] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!modeOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(event.target as Node)) {
        setModeOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModeOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [modeOpen]);

  const activeModeOption =
    SOURCE_MODE_OPTIONS.find((o) => o.value === sourceMode) ?? SOURCE_MODE_OPTIONS[0];

  return (
    <div className="shrink-0 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:px-4 sm:pb-5">
      <div className="mx-auto max-w-[780px]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
            <Globe size={13} className="text-orange-700 dark:text-orange-300" />
            <span>
              Response: <span className="text-[var(--foreground)]/85">{getLanguageLabel(chatLang)}</span> ·{" "}
              <span className="text-[var(--foreground)]/85">{getStyleLabel(chatStyle)}</span>
            </span>
            {hasChatOverride && (
              <span className="rounded bg-orange-500/10 px-1.5 py-0.5 text-[10px] text-orange-700 dark:text-orange-300">
                This chat only
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickPrompt("simpler")}
              className="rounded-md px-1.5 py-0.5 text-[11px] text-[var(--muted)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            >
              Simpler
            </button>
            <button
              type="button"
              onClick={() => onQuickPrompt("example")}
              className="rounded-md px-1.5 py-0.5 text-[11px] text-[var(--muted)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            >
              Example
            </button>
            <button
              type="button"
              onClick={onToggleComposerTranslate}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition ${
                composerTranslateOpen
                  ? "bg-orange-500/10 text-orange-700 dark:text-orange-300"
                  : "text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
              }`}
              title="Translate selected text, an AI answer, or your own text with Sarvam Mayura"
            >
              <Languages size={12} />
              <span>Translate</span>
            </button>
            <button
              type="button"
              onClick={() => setChatLangOpen((v) => !v)}
              className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--foreground)]/85 transition hover:border-orange-500/40 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            >
              Language
            </button>
          </div>
        </div>

        {composerTranslateOpen && (
          <div className="mb-3">
            <TranslationPanel
              key={`composer-translate-${composerTranslationSeed.length}-${composerTranslationSeed.slice(0, 24)}`}
              initialText={composerTranslationSeed}
              defaultTargetLanguageId={chatLang}
              sourceLabel={
                selectedPdf ? `Text while PDF "${selectedPdf.name}" is attached` : "Selected text or your own text"
              }
              documentName={selectedPdf?.name}
              onUseText={onUseTranslatedText}
              onClose={onToggleComposerTranslate}
            />
          </div>
        )}

        {chatLangOpen && (
          <div className="mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <LanguageSelector
                label="Response language (this chat)"
                value={chatLang}
                onChange={onChatLangChange}
                includeSameAsInput
              />
              <label className="block">
                <span className="mb-2 block text-xs text-[var(--muted)]">Explanation style</span>
                <select
                  value={chatStyle}
                  onChange={(e) => onChatStyleChange(e.target.value as ExplanationStyle)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none focus:border-orange-500/50"
                >
                  <option value="simple">Simple Explanation</option>
                  <option value="detailed">Detailed Explanation</option>
                  <option value="academic">Academic / Textbook Style</option>
                  <option value="step_by_step">Step-by-Step</option>
                  <option value="beginner_friendly">Beginner Friendly</option>
                  <option value="exam_ready">Short Exam-Ready Answer</option>
                </select>
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] text-[var(--muted)]">Per-chat override saved locally.</p>
              <button
                type="button"
                onClick={onResetLanguage}
                className="text-[11px] text-orange-700 dark:text-orange-300 hover:text-orange-200"
              >
                Reset to global
              </button>
            </div>
          </div>
        )}

        <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl shadow-black/20 transition focus-within:border-orange-500/50">
          {missingPdfNotice && !selectedPdf && !uploadedDoc && (
            <div className="mx-3 mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              {missingPdfNotice}
            </div>
          )}

          {pdfQueue.length > 0 && !hideAttachButton && (
            <div className="mx-3 mt-3 space-y-2">
              {pdfQueue.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${
                    item.phase === "failed"
                      ? "border-red-500/30 bg-red-500/10"
                      : "border-orange-500/20 bg-orange-500/10"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/20 text-orange-700 dark:text-orange-200">
                      {item.phase === "uploading" || item.phase === "ocr" ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <FileText size={15} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-orange-100">
                        {item.doc?.fileName || item.file.name}
                      </p>
                      <p className="text-[10px] text-orange-200/70">
                        PDF · {formatBytes(item.doc?.byteSize ?? item.file.size)}
                        {item.doc?.pageCount ? ` · ${item.doc.pageCount} pages` : ""}
                        {item.phase === "uploading" && " · Uploading..."}
                        {item.phase === "ocr" &&
                          (item.ocrProgress && item.ocrProgress.pagesTotal > 0
                            ? ` · OCR: ${item.ocrProgress.pagesReady}/${item.ocrProgress.pagesTotal} pages`
                            : " · Running OCR...")}
                        {item.phase === "ready" && " · Ready"}
                        {item.phase === "failed" && ` · ${item.error || "Upload failed"}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.phase === "failed" && onRetryPdfQueueItem && (
                      <button
                        type="button"
                        onClick={() => onRetryPdfQueueItem(item.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-orange-400/30 bg-orange-500/20 px-2 py-1 text-[10px] font-medium text-orange-100 hover:bg-orange-500/30"
                        title="Retry upload"
                      >
                        <RotateCcw size={11} />
                        <span>Retry</span>
                      </button>
                    )}
                    {onRemovePdfQueueItem && (
                      <button
                        type="button"
                        onClick={() => onRemovePdfQueueItem(item.id)}
                        className="rounded-md p-1 text-orange-200/80 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                        title={`Remove ${item.file.name}`}
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {imageQueue.length > 0 && !hideAttachButton && (
            <div className="mx-3 mt-3 flex flex-wrap gap-2">
              {imageQueue.map((img) => (
                <div
                  key={img.id}
                  className="flex max-w-full items-center gap-2 rounded-xl border border-orange-500/25 bg-orange-500/10 p-1.5 pr-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.previewUrl}
                    alt={`Preview of ${img.file.name}`}
                    className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-[var(--border)]"
                  />
                  <div className="min-w-0">
                    <p className="max-w-[140px] truncate text-xs font-medium text-orange-100">
                      {img.file.name}
                    </p>
                    <p className="text-[10px] text-orange-200/70">
                      Image · {formatBytes(img.file.size)}
                    </p>
                  </div>
                  {onRemoveImageQueueItem && (
                    <button
                      type="button"
                      onClick={() => onRemoveImageQueueItem(img.id)}
                      className="rounded p-0.5 text-orange-200/80 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                      title={`Remove ${img.file.name}`}
                      aria-label={`Remove ${img.file.name}`}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {selectedPdf && !hideAttachButton && pdfQueue.length === 0 && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-orange-500/20 bg-orange-500/10 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/20 text-orange-700 dark:text-orange-200">
                  {pdfPhase === "uploading" || pdfPhase === "ocr" ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <FileText size={15} />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-orange-100">
                    {uploadedDoc?.fileName || selectedPdf?.name}
                  </p>
                  <p className="text-[10px] text-orange-200/70">
                    {formatBytes(uploadedDoc?.byteSize ?? selectedPdf?.size ?? 0)}
                    {uploadedDoc?.pageCount ? ` · ${uploadedDoc.pageCount} pages` : ""}
                    {pdfPhase === "uploading" && " · Uploading directly to private storage..."}
                    {pdfPhase === "ocr" &&
                      (ocrProgress && ocrProgress.pagesTotal > 0
                        ? ` · OCR: ${ocrProgress.pagesReady}/${ocrProgress.pagesTotal} pages ready (pauses if tab closes)`
                        : " · Running OCR (pauses if tab closes)...")}
                    {pdfPhase === "ready" && " · Ready · grounded answers with page citations"}
                    {pdfPhase === "failed" && " · Processing failed"}
                    {pdfPhase === "idle" && " · Preparing PDF..."}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {pdfPhase === "failed" && onRetryPdf && (
                  <button
                    type="button"
                    onClick={onRetryPdf}
                    className="inline-flex items-center gap-1 rounded-md border border-orange-400/30 bg-orange-500/20 px-2 py-1 text-[10px] font-medium text-orange-100 hover:bg-orange-500/30"
                    title="Retry PDF processing"
                  >
                    <RotateCcw size={11} />
                    <span>Retry</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRemovePdf}
                  className="rounded-md p-1 text-orange-200/80 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                  title="Remove PDF"
                  aria-label="Remove PDF"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {selectedImage && imagePreviewUrl && imageQueue.length === 0 && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-orange-500/20 bg-orange-500/10 px-3 py-2">
              <div className="flex min-w-0 items-center gap-3">
                {/* Local blob preview of the user's own file; next/image does not apply to blob URLs. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreviewUrl}
                  alt={`Preview of ${selectedImage.name}`}
                  className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-[var(--border)]"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-orange-100">{selectedImage.name}</p>
                  <p className="text-[10px] text-orange-200/70">
                    {formatBytes(selectedImage.size)} · Image attached · add an optional question, then send
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <label
                  className="cursor-pointer rounded-md px-2 py-1 text-[10px] text-orange-200/80 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                  title="Replace image"
                >
                  Replace
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={isLoading}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      if (f) onSelectImage(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={onRemoveImage}
                  disabled={isLoading}
                  className="rounded-md p-1 text-orange-200/80 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] disabled:opacity-40"
                  title="Remove image"
                  aria-label="Remove image"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {pdfError && (
            <div className="mx-3 mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-200">
              {pdfError}
            </div>
          )}

          {imageError && (
            <div className="mx-3 mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-200">
              {imageError}
            </div>
          )}

          {voiceError && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-200">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                className="rounded p-0.5 text-red-200/80 hover:bg-[var(--surface-elevated)]"
                aria-label="Dismiss voice error"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {libraryBooks.length > 0 && !hideAttachButton && (
            <div className="mx-3 mt-3 flex flex-wrap gap-2">
              {libraryBooks.map((book) => (
                <div
                  key={book.id}
                  className="flex max-w-full items-center gap-2 rounded-xl border border-orange-500/25 bg-orange-500/10 px-2.5 py-1.5"
                >
                  <BookOpen size={13} className="shrink-0 text-orange-700 dark:text-orange-300" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-orange-100">{book.title}</p>
                    <p className="text-[10px] text-orange-200/70">
                      My Library · PDF{book.pageCount ? ` · ${book.pageCount}p` : ""}
                    </p>
                  </div>
                  {onRemoveLibraryBook && (
                    <button
                      type="button"
                      onClick={() => onRemoveLibraryBook(book.id)}
                      className="rounded p-0.5 text-orange-200/70 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                      title={`Remove ${book.title}`}
                      aria-label={`Remove ${book.title}`}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {isLoading && (selectedPdf || uploadedDoc || libraryBooks.length > 0) && (
            <div className="mx-3 mt-3 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] text-[var(--foreground)]/85">
              <Loader2 size={12} className="shrink-0 animate-spin text-orange-700 dark:text-orange-300" />
              <span>{loadingStatusText || "Retrieving book content and generating a grounded answer..."}</span>
            </div>
          )}

          {isLoading && selectedImage && (
            <div className="mx-3 mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] text-[var(--foreground)]/85">
              Analyzing image with Gemma 4...
            </div>
          )}

          {/* Paste-first textarea: Ctrl+V preserves line breaks & never auto-sends. */}
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!isLoading) onSend();
              }
            }}
            placeholder={
              uploadedDoc || selectedPdf
                ? `Ask a question about "${uploadedDoc?.fileName || selectedPdf?.name}"...`
                : selectedImage
                  ? "Ask about this image (optional), then press send..."
                  : "Ask anything, paste text with Ctrl+V, or attach a PDF or image..."
            }
            rows={2}
            className="max-h-48 min-h-[76px] w-full resize-y bg-transparent px-5 pt-4 text-sm leading-6 text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]/75"
          />

          <div className="flex items-center justify-between px-3 pb-3">
            <div className="flex items-center gap-1">
              {!hideAttachButton && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAttachmentOpen((v) => !v)}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] ${
                    selectedPdf || uploadedDoc || selectedImage || libraryBooks.length > 0
                      ? "text-orange-700 dark:text-orange-300"
                      : "text-[var(--foreground)]/85"
                  }`}
                  title="Add files or attach books from My Library"
                  aria-label="Add attachment"
                  aria-expanded={attachmentOpen}
                >
                  {(selectedPdf || uploadedDoc || selectedImage || libraryBooks.length > 0) && (
                    <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-orange-400" />
                  )}
                  <Plus size={18} />
                </button>

                {attachmentOpen && (
                  <div className="absolute bottom-12 left-0 z-30 w-60 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-1.5 shadow-2xl">
                    <label className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[var(--surface-elevated)]">
                      <Paperclip size={16} className="shrink-0 text-orange-700 dark:text-orange-300" />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-[var(--foreground)]">Files</span>
                        <span className="block text-[10px] text-[var(--muted)]">PDF, Images</span>
                      </span>
                      <input
                        type="file"
                        multiple
                        accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp"
                        className="hidden"
                        onChange={(e) => {
                          const list = Array.from(e.target.files ?? []);
                          if (list.length > 0) {
                            if (onSelectFiles) {
                              onSelectFiles(list);
                            } else {
                              const first = list[0];
                              if (
                                first.type.startsWith("image/") ||
                                /\.(jpe?g|png|webp)$/i.test(first.name)
                              ) {
                                onSelectImage(first);
                              } else {
                                onSelectPdf(first);
                              }
                            }
                          }
                          setAttachmentOpen(false);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachmentOpen(false);
                        setLibraryOpen(true);
                      }}
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[var(--surface-elevated)]"
                    >
                      <BookOpen size={16} className="shrink-0 text-orange-700 dark:text-orange-300" />
                      <span className="block text-xs font-medium text-[var(--foreground)]">Open My Library</span>
                    </button>
                  </div>
                )}
              </div>
              )}

              <div ref={modeMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setModeOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={modeOpen}
                  title={
                    !hasDocumentContext && sourceMode === "resources_only"
                      ? "General AI (attach a PDF for grounded answers)"
                      : activeModeOption.description
                  }
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-2 text-[10px] transition hover:bg-orange-500/10 sm:text-xs ${
                    sourceMode === "resources_web"
                      ? "text-orange-700 dark:text-orange-300"
                      : "text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {sourceMode === "resources_web" ? (
                    <Globe size={13} className="shrink-0 text-orange-600 dark:text-orange-400" />
                  ) : (
                    <FileText size={13} className="shrink-0" />
                  )}
                  <span className="hidden sm:inline">{activeModeOption.label}</span>
                  <span className="sm:hidden">{activeModeOption.shortLabel}</span>
                  <ChevronDown size={13} className="shrink-0" />
                </button>
                {modeOpen && (
                  <div
                    role="menu"
                    aria-label="Grounding source mode"
                    className="absolute bottom-12 left-0 z-20 w-64 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-1.5 shadow-xl"
                  >
                    {SOURCE_MODE_OPTIONS.map((option) => {
                      const active = sourceMode === option.value;
                      return (
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          key={option.value}
                          onClick={() => {
                            onSourceModeChange(option.value);
                            setModeOpen(false);
                          }}
                          className={`flex w-full items-start justify-between gap-2 rounded-lg p-2.5 text-left transition hover:bg-orange-500/10 ${
                            active
                              ? "bg-orange-500/10 text-[var(--foreground)]"
                              : "text-[var(--foreground)]/85"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block text-xs font-medium">{option.label}</span>
                            <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                              {option.description}
                            </span>
                          </span>
                          {active && (
                            <Check
                              size={14}
                              className="mt-0.5 shrink-0 text-orange-600 dark:text-orange-400"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {!hasDocumentContext && sourceMode === "resources_only" && (
                <span
                  className="hidden text-[10px] text-[var(--muted)] md:inline"
                  title="No PDF is currently attached to this chat"
                >
                  General AI (attach a PDF for grounded answers)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <VoiceInputButton
                languageHint={chatLang}
                disabled={isLoading}
                onError={setVoiceError}
                onTranscript={(transcript) => {
                  const next = input.trim() ? `${input.trim()} ${transcript}` : transcript;
                  onInputChange(next);
                  inputRef.current?.focus();
                }}
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/20 text-red-700 dark:text-red-200 ring-1 ring-red-400/30 transition hover:bg-red-500/30"
                  title="Stop generating"
                  aria-label="Stop generating"
                >
                  <Square size={14} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={(!input.trim() && !selectedImage) || isLoading}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
                  title={isLoading ? "Please wait..." : selectedImage ? "Send image" : "Send"}
                  aria-label="Send message"
                >
                  <ArrowUp size={19} />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2.5 text-center text-[10px] text-[var(--muted)]/80">
          RecallRead AI can make mistakes. Verify important information with your original resources.
        </p>
      </div>

      <LibraryPickerModal
        open={libraryOpen}
        alreadyAttachedIds={libraryBooks.map((b) => b.id)}
        onClose={() => setLibraryOpen(false)}
        onAttach={(picked) => onAttachLibraryBooks?.(picked)}
      />
    </div>
  );
}

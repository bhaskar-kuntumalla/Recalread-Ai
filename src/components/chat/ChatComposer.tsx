"use client";

import { useState, type RefObject } from "react";
import {
  ArrowUp,
  BookOpen,
  ChevronDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Languages,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import VoiceInputButton from "@/components/audio/VoiceInputButton";
import LanguageSelector from "@/components/language/LanguageSelector";
import TranslationPanel from "@/components/translation/TranslationPanel";
import { getLanguageLabel, getStyleLabel, type ExplanationStyle } from "@/lib/languages";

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
  onSelectPdf,
  onRemovePdf,
  pdfError,
  missingPdfNotice,
  mode,
  onModeChange,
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
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onStopStreaming: () => void;
  isLoading: boolean;
  isStreaming: boolean;
  selectedPdf: File | null;
  onSelectPdf: (file: File | null) => void;
  onRemovePdf: () => void;
  pdfError: string | null;
  missingPdfNotice?: string | null;
  mode: string;
  onModeChange: (mode: string) => void;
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
}) {
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [chatLangOpen, setChatLangOpen] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  return (
    <div className="shrink-0 px-4 pb-5 pt-2">
      <div className="mx-auto max-w-[790px]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-[11px] text-gray-500">
            <Globe size={13} className="text-violet-300" />
            <span>
              Response: <span className="text-gray-300">{getLanguageLabel(chatLang)}</span> ·{" "}
              <span className="text-gray-300">{getStyleLabel(chatStyle)}</span>
            </span>
            {hasChatOverride && (
              <span className="rounded bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-300">
                This chat only
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickPrompt("simpler")}
              className="text-[11px] text-gray-500 hover:text-gray-300"
            >
              Simpler
            </button>
            <button
              type="button"
              onClick={() => onQuickPrompt("example")}
              className="text-[11px] text-gray-500 hover:text-gray-300"
            >
              Example
            </button>
            <button
              type="button"
              onClick={onToggleComposerTranslate}
              className={`inline-flex items-center gap-1 text-[11px] ${
                composerTranslateOpen ? "text-violet-300" : "text-gray-500 hover:text-gray-300"
              }`}
              title="Translate selected text, an AI answer, or your own text with Sarvam Mayura"
            >
              <Languages size={12} />
              <span>Translate</span>
            </button>
            <button
              type="button"
              onClick={() => setChatLangOpen((v) => !v)}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-gray-300 hover:bg-white/[0.05]"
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
          <div className="mb-3 rounded-xl border border-white/10 bg-[#121722] p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <LanguageSelector
                label="Response language (this chat)"
                value={chatLang}
                onChange={onChatLangChange}
                includeSameAsInput
              />
              <label className="block">
                <span className="mb-2 block text-xs text-gray-400">Explanation style</span>
                <select
                  value={chatStyle}
                  onChange={(e) => onChatStyleChange(e.target.value as ExplanationStyle)}
                  className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50"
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
              <p className="text-[10px] text-gray-500">Per-chat override saved locally.</p>
              <button
                type="button"
                onClick={onResetLanguage}
                className="text-[11px] text-violet-300 hover:text-violet-200"
              >
                Reset to global
              </button>
            </div>
          </div>
        )}

        <div className="relative rounded-2xl border border-white/10 bg-[#151923] shadow-2xl shadow-black/20 transition focus-within:border-violet-500/50">
          {missingPdfNotice && !selectedPdf && (
            <div className="mx-3 mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              {missingPdfNotice}
            </div>
          )}

          {selectedPdf && !hideAttachButton && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-violet-500/20 bg-violet-500/10 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/20 text-violet-200">
                  <FileText size={15} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-violet-100">{selectedPdf.name}</p>
                  <p className="text-[10px] text-violet-200/70">
                    {formatBytes(selectedPdf.size)} · PDF attached · used for every question until removed
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onRemovePdf}
                className="rounded-md p-1 text-violet-200/80 hover:bg-white/10 hover:text-white"
                title="Remove PDF"
                aria-label="Remove PDF"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {selectedImage && imagePreviewUrl && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-violet-500/20 bg-violet-500/10 px-3 py-2">
              <div className="flex min-w-0 items-center gap-3">
                {/* Local blob preview of the user's own file; next/image does not apply to blob URLs. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreviewUrl}
                  alt={`Preview of ${selectedImage.name}`}
                  className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-violet-100">{selectedImage.name}</p>
                  <p className="text-[10px] text-violet-200/70">
                    {formatBytes(selectedImage.size)} · Image attached · add an optional question, then send
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <label
                  className="cursor-pointer rounded-md px-2 py-1 text-[10px] text-violet-200/80 hover:bg-white/10 hover:text-white"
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
                  className="rounded-md p-1 text-violet-200/80 hover:bg-white/10 hover:text-white disabled:opacity-40"
                  title="Remove image"
                  aria-label="Remove image"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {pdfError && (
            <div className="mx-3 mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
              {pdfError}
            </div>
          )}

          {imageError && (
            <div className="mx-3 mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
              {imageError}
            </div>
          )}

          {voiceError && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                className="rounded p-0.5 text-red-200/80 hover:bg-white/10"
                aria-label="Dismiss voice error"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {isLoading && selectedPdf && (
            <div className="mx-3 mt-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-gray-300">
              Reading PDF and generating a document-grounded answer...
            </div>
          )}

          {isLoading && selectedImage && (
            <div className="mx-3 mt-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-gray-300">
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
              selectedPdf
                ? `Ask a question about "${selectedPdf.name}"...`
                : selectedImage
                  ? "Ask about this image (optional), then press send..."
                  : "Ask anything, paste text with Ctrl+V, or attach a PDF or image..."
            }
            rows={2}
            className="max-h-48 min-h-[76px] w-full resize-y bg-transparent px-5 pt-4 text-sm leading-6 text-white outline-none placeholder:text-gray-600"
          />

          <div className="flex items-center justify-between px-3 pb-3">
            <div className="flex items-center gap-1">
              {!hideAttachButton && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAttachmentOpen((v) => !v)}
                  className={`relative rounded-lg p-2 transition hover:bg-white/10 hover:text-white ${
                    selectedPdf || selectedImage ? "text-violet-300" : "text-gray-400"
                  }`}
                  title={
                    selectedPdf
                      ? `PDF attached: ${selectedPdf.name}`
                      : selectedImage
                        ? `Image attached: ${selectedImage.name}`
                        : "Attach a PDF or image"
                  }
                  aria-label="Attach resource"
                >
                  {(selectedPdf || selectedImage) && (
                    <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-violet-400" />
                  )}
                  <Paperclip size={18} />
                </button>

                {attachmentOpen && (
                  <div className="absolute bottom-12 left-0 z-20 w-56 rounded-xl border border-white/10 bg-[#202531] p-2 shadow-xl">
                    <label className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2.5 text-xs text-gray-300 hover:bg-white/10">
                      <FileText size={16} /> Upload PDF
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          onSelectPdf(f);
                          setAttachmentOpen(false);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <label className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2.5 text-xs text-gray-300 hover:bg-white/10">
                      <ImageIcon size={16} /> Upload Image (JPG, PNG, WebP)
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          // Cancelling the file dialog fires change with no file; keep any attached image.
                          if (f) onSelectImage(f);
                          setAttachmentOpen(false);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="flex w-full cursor-not-allowed items-center gap-3 rounded-lg p-2.5 text-xs text-gray-500"
                      disabled
                      title="Manage books in My Library"
                    >
                      <BookOpen size={16} /> Open My Library
                    </button>
                  </div>
                )}
              </div>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setModeOpen((v) => !v)}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-[10px] text-gray-400 hover:bg-white/5 sm:text-xs"
                >
                  <span className="hidden sm:inline">{mode}</span>
                  <span className="sm:hidden">Mode</span>
                  <ChevronDown size={13} />
                </button>
                {modeOpen && (
                  <div className="absolute bottom-12 left-0 z-20 w-52 rounded-xl border border-white/10 bg-[#202531] p-2 shadow-xl">
                    {["My Resources Only", "My Resources + Web"].map((option) => (
                      <button
                        type="button"
                        key={option}
                        onClick={() => {
                          onModeChange(option);
                          setModeOpen(false);
                        }}
                        className="w-full rounded-lg p-2.5 text-left text-xs text-gray-300 hover:bg-white/10"
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
              </div>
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
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/20 text-red-200 ring-1 ring-red-400/30 transition hover:bg-red-500/30"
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
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                  title={isLoading ? "Please wait..." : selectedImage ? "Send image" : "Send"}
                  aria-label="Send message"
                >
                  <ArrowUp size={19} />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2.5 text-center text-[10px] text-gray-600">
          RecallRead AI can make mistakes. Verify important information with your original resources.
        </p>
      </div>
    </div>
  );
}

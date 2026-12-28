"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  NotebookPen,
  Send,
  Sparkles,
  Trash2,
  Unlink,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import MarkdownRenderer from "@/components/chat/MarkdownRenderer";
import ListenControls from "@/components/audio/ListenControls";
import TranslationPanel from "@/components/translation/TranslationPanel";
import { formatFileSize } from "@/lib/file-validation";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";
import { getBlobStore, getConversationRepository, getLibraryRepository } from "@/lib/repositories";
import { addLearningNote } from "@/lib/repositories/local/learning.local";
import type { BookRecord, ImageRecord, MessageRecord } from "@/lib/repositories/types";

export default function ImageViewerView({ imageId }: { imageId: string }) {
  const lib = getLibraryRepository();
  const blobs = getBlobStore();
  const convRepo = getConversationRepository();
  const urlRef = useRef<string | null>(null);

  const [hydrated, setHydrated] = useState(false);
  const [image, setImage] = useState<ImageRecord | null>(null);
  const [linkedBooks, setLinkedBooks] = useState<BookRecord[]>([]);
  const [allBooks, setAllBooks] = useState<BookRecord[]>([]);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [bookQuery, setBookQuery] = useState("");
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [missingBlob, setMissingBlob] = useState(false);
  const [zoom, setZoom] = useState(100);

  // Isolated image AI conversation state
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [translateText, setTranslateText] = useState<string | null>(null);

  useEffect(() => {
    if (!translateText && !showLinkModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (translateText) setTranslateText(null);
      else if (showLinkModal) setShowLinkModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [translateText, showLinkModal]);

  const revokeCurrent = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  const reload = useCallback(() => {
    const rec = lib.getImage(imageId);
    setImage(rec);
    setLinkedBooks(rec ? lib.getBooksForImage(rec.id) : []);
    setAllBooks(lib.listBooks());
    const existingConv = convRepo
      .listConversations()
      .find((c) => c.contextType === "image" && c.imageId === imageId);
    if (existingConv) {
      setConvId(existingConv.id);
      setMessages(convRepo.listMessages(existingConv.id));
    } else {
      setConvId(null);
      setMessages([]);
    }
  }, [convRepo, imageId, lib]);

  const linkedBookIds = useMemo(() => new Set(linkedBooks.map((b) => b.id)), [linkedBooks]);
  const filteredBooks = useMemo(() => {
    const q = bookQuery.trim().toLowerCase();
    if (!q) return allBooks;
    return allBooks.filter((b) =>
      `${b.title} ${b.author || ""} ${b.fileName} ${b.tags.join(" ")}`.toLowerCase().includes(q)
    );
  }, [allBooks, bookQuery]);

  useEffect(() => {
    const rec = lib.getImage(imageId);
    if (rec) {
      lib.updateImage(rec.id, { lastOpenedAt: new Date().toISOString() });
    }
    let cancelled = false;

    queueMicrotask(() => {
      reload();
      setHydrated(true);
    });

    if (rec) {
      void blobs.getBlob(rec.blobKey).then((blob) => {
        if (cancelled) return;
        revokeCurrent();
        if (!blob) {
          setMissingBlob(true);
          setObjectUrl(null);
          return;
        }
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setObjectUrl(url);
        setMissingBlob(false);
      });
    }

    return () => {
      cancelled = true;
      revokeCurrent();
    };
  }, [blobs, imageId, lib, reload, revokeCurrent]);

  const askVision = async (mode: "explain" | "extract_text" | "ask", customText?: string) => {
    if (!image || busy) return;
    const text =
      mode === "explain"
        ? "Explain this image clearly in simple language."
        : mode === "extract_text"
          ? "Extract all visible text, labels, tables, and equations from this image."
          : (customText ?? prompt).trim();
    if (!text) return;

    setBusy(true);
    setAiError(null);
    setNotice(null);

    try {
      const imgBlob = await blobs.getBlob(image.blobKey);
      if (!imgBlob) {
        setAiError("Local image binary is missing. Re-upload this image in My Library.");
        return;
      }

      let activeId = convId;
      if (!activeId) {
        const created = convRepo.createConversation({
          contextType: "image",
          imageId: image.id,
          resourceName: image.fileName,
          title: `Image: ${image.title}`,
        });
        activeId = created.data.id;
        setConvId(activeId);
      }

      const history = messages
        .filter((m) => m.status !== "error" && m.content.trim())
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));

      const userSaved = convRepo.appendMessage({
        conversationId: activeId,
        role: "user",
        content: text,
        status: "complete",
      });
      setMessages((prev) => [...prev, userSaved.data]);
      if (mode === "ask") setPrompt("");

      const prefs = getLanguagePreferences();
      const langLabel = getLanguageLabel(
        prefs.responseLanguage === "same_as_input" ? prefs.primaryLanguage : prefs.responseLanguage
      );

      const form = new FormData();
      form.append("file", new File([imgBlob], image.fileName, { type: image.mimeType }));
      form.append("mode", mode);
      form.append("message", text);
      form.append("language", langLabel);
      if (history.length > 0) form.append("history", JSON.stringify(history));

      const resp = await fetch("/api/image-chat", { method: "POST", body: form });
      const data = (await resp.json()) as {
        error?: string;
        answer?: string;
        modelUsed?: string;
        fallbackUsed?: boolean;
      };

      if (!resp.ok || !data.answer) {
        setAiError(data.error || "Image analysis failed. Please retry.");
        return;
      }

      const modelTag = data.modelUsed || "gemma4";
      const saved = convRepo.appendMessage({
        conversationId: activeId,
        role: "assistant",
        content: data.answer,
        meta: `Vision model: ${modelTag}`,
        modelId: data.modelUsed || "gemma4",
        status: "complete",
      });
      setMessages((prev) => [...prev, saved.data]);
    } catch {
      setAiError("Network error while analyzing image. Please retry.");
    } finally {
      setBusy(false);
    }
  };

  if (!hydrated) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-xs text-[var(--muted)]">
        Loading image...
      </div>
    );
  }

  if (!image) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
        <ImageIcon size={32} className="mb-3 text-[var(--muted)]/80" />
        <h1 className="text-lg font-semibold text-[var(--foreground)]">Image not found</h1>
        <Link
          href="/library"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500"
        >
          <ArrowLeft size={14} /> Back to My Library
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[var(--background)] lg:flex-row">
      {/* Left: Image Viewer */}
      <div className="flex min-h-[340px] flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <ImageIcon size={15} className="shrink-0 text-sky-400" />
            <span className="truncate text-xs font-medium text-[var(--foreground)]">{image.title}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(50, z - 25))}
              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <span className="w-11 text-center text-[11px] text-[var(--foreground)]/85">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(250, z + 25))}
              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto p-6">
          {missingBlob ? (
            <div className="max-w-sm rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-center text-xs text-amber-800 dark:text-amber-200">
              Local image binary is missing from this browser. Re-upload this image in My Library to restore preview.
            </div>
          ) : objectUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={objectUrl}
              alt={image.title}
              style={{ width: `${zoom}%`, maxWidth: zoom <= 100 ? "100%" : "none" }}
              className="rounded-lg border border-[var(--border)] shadow-2xl transition-[width]"
            />
          ) : (
            <p className="text-xs text-[var(--muted)]">Loading preview...</p>
          )}
        </div>
      </div>

      {/* Right: Vision AI Tutor + Details + Linked Books */}
      <aside className="flex w-full shrink-0 flex-col border-t border-[var(--border)] bg-[var(--surface)] lg:w-[420px] lg:border-l lg:border-t-0">
        <div className="border-b border-[var(--border)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
              <Sparkles size={15} className="text-orange-400" /> Image Intelligence
            </h2>
            {convId && (
              <button
                type="button"
                onClick={() => {
                  convRepo.deleteConversation(convId);
                  reload();
                }}
                className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                title="Clear image chat"
                aria-label="Clear image conversation"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
          <p className="mt-1 text-[10px] text-[var(--muted)]">
            Powered by Gemma 4 · {formatFileSize(image.fileSizeBytes)}
            {image.width && image.height ? ` · ${image.width}×${image.height}px` : ""}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy || missingBlob}
              onClick={() => void askVision("explain")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-xs font-medium text-white hover:bg-orange-500 disabled:opacity-60"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              Explain Image
            </button>
            <button
              type="button"
              disabled={busy || missingBlob}
              onClick={() => void askVision("extract_text")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--foreground)] hover:bg-[var(--surface-elevated)] disabled:opacity-60"
            >
              <FileText size={13} /> Extract Text
            </button>
          </div>
        </div>

        {/* Image chat messages */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {notice && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-200">
              {notice}
            </div>
          )}
          {aiError && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-200">
              {aiError}
            </div>
          )}
          {messages.length === 0 ? (
            <p className="py-6 text-center text-xs leading-5 text-[var(--muted)]">
              Click <strong>Explain Image</strong> or <strong>Extract Text</strong>, or ask a follow-up question about this diagram, chart, handwriting, or equation.
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
                {m.role === "user" ? (
                  <div className="max-w-[88%] rounded-2xl bg-orange-600/90 px-3.5 py-2 text-xs text-white">
                    {m.content}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3">
                    {m.meta && <p className="mb-1.5 text-[10px] text-orange-300/80">{m.meta}</p>}
                    <div className="rr-markdown text-xs text-[var(--foreground)]">
                      <MarkdownRenderer content={m.content} />
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          addLearningNote({
                            bookId: linkedBooks[0]?.id ?? null,
                            kind: "ai",
                            title: `Image Note: ${image.title}`,
                            content: m.content,
                            tags: ["image-ai"],
                          });
                          setNotice("Saved explanation to Notes.");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-[10px] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                      >
                        <NotebookPen size={11} /> Save to Notes
                      </button>
                      <button
                        type="button"
                        onClick={() => setTranslateText(m.content)}
                        className="rounded-lg border border-[var(--border)] px-2 py-1 text-[10px] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                      >
                        Translate
                      </button>
                      <ListenControls text={m.content} />
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Follow-up input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askVision("ask");
          }}
          className="flex items-center gap-2 border-t border-[var(--border)] p-3"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask a follow-up about this image..."
            disabled={busy || missingBlob}
            className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
          />
          <button
            type="submit"
            disabled={busy || missingBlob || !prompt.trim()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white hover:bg-orange-500 disabled:opacity-50"
            aria-label="Send image question"
          >
            <Send size={14} />
          </button>
        </form>

        {/* Linked Books section */}
        <div className="border-t border-[var(--border)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--muted)]">
              Linked Books ({linkedBooks.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                setBookQuery("");
                setAllBooks(lib.listBooks());
                setShowLinkModal(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-orange-500/30 bg-orange-500/10 px-2.5 py-1 text-[11px] font-medium text-orange-700 dark:text-orange-200 transition hover:bg-orange-500/20"
            >
              <Link2 size={12} /> Link to book
            </button>
          </div>
          {linkedBooks.length === 0 ? (
            <p className="mt-1.5 text-[11px] text-[var(--muted)]">Not linked to any book yet.</p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {linkedBooks.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5"
                >
                  <Link href={`/books/${b.id}`} className="flex min-w-0 items-center gap-2 text-xs text-[var(--foreground)] hover:text-orange-200">
                    <BookOpen size={13} className="shrink-0 text-orange-700 dark:text-orange-300" />
                    <span className="truncate">{b.title}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      lib.unlinkImageFromBook(b.id, image.id);
                      reload();
                    }}
                    className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-amber-300"
                    title="Unlink from book"
                    aria-label={`Unlink from ${b.title}`}
                  >
                    <Unlink size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {translateText && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTranslateText(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Translate Image Explanation</h2>
              <button type="button" onClick={() => setTranslateText(null)} className="rounded p-1 text-[var(--muted)] hover:text-[var(--foreground)]" aria-label="Close translation modal">
                <X size={15} />
              </button>
            </div>
            <TranslationPanel initialText={translateText} onClose={() => setTranslateText(null)} />
          </div>
        </div>
      )}

      {showLinkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowLinkModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--foreground)]">Link Image to Books</h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {image.title} · Linking does not duplicate this image or delete it when unlinked.
                </p>
              </div>
              <button type="button" onClick={() => setShowLinkModal(false)} className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]" aria-label="Close modal">
                <X size={16} />
              </button>
            </div>

            <input
              type="text"
              value={bookQuery}
              onChange={(e) => setBookQuery(e.target.value)}
              placeholder="Search library books..."
              className="mt-4 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
            />

            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {filteredBooks.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--muted)]">
                  {allBooks.length === 0 ? "No books uploaded to My Library yet." : "No matching books found."}
                </p>
              ) : (
                filteredBooks.map((b) => {
                  const linked = linkedBookIds.has(b.id);
                  return (
                    <div key={b.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-700 dark:text-orange-300">
                          <BookOpen size={15} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[var(--foreground)]">{b.title}</p>
                          <p className="truncate text-[10px] text-[var(--muted)]">
                            {b.pageCount ? `${b.pageCount} pages · ` : ""}
                            {formatFileSize(b.fileSizeBytes)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (linked) lib.unlinkImageFromBook(b.id, image.id);
                          else lib.linkImageToBook(b.id, image.id);
                          reload();
                        }}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                          linked
                            ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 hover:border-red-500/30 hover:bg-red-500/15 hover:text-red-200"
                            : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)] hover:border-orange-500/40 hover:bg-orange-500/15 hover:text-orange-200"
                        }`}
                      >
                        {linked ? <Unlink size={12} /> : <Link2 size={12} />}
                        <span>{linked ? "Unlink" : "Link"}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setShowLinkModal(false)} className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

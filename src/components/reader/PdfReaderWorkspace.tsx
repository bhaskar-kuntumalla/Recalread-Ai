"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  FileText,
  Highlighter,
  Image as ImageIcon,
  MessageSquare,
  Trash2,
  X,
} from "lucide-react";
import PdfCanvasViewer, { type PdfSelectionAction } from "@/components/reader/PdfCanvasViewer";
import PdfToolbar from "@/components/reader/PdfToolbar";
import ReaderChatPane from "@/components/reader/ReaderChatPane";
import TranslationPanel from "@/components/translation/TranslationPanel";
import { generateId } from "@/lib/conversation-utils";
import { formatFileSize } from "@/lib/file-validation";
import { recordReadingActivity } from "@/lib/learning-profile";
import { getBlobStore, getLibraryRepository } from "@/lib/repositories";
import { ensureBookBlob, resolveCanonicalDocumentId, syncCloudLibrary } from "@/lib/cloud-library-sync";
import { hydrateConversationsFromCloud } from "@/lib/repositories/local/conversations.local";
import type { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import { scopedStorageKey, setActiveStorageScope } from "@/lib/storage-scope";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  addBookmark,
  addHighlight,
  addLearningNote,
  deleteBookmark,
  deleteHighlight,
  hydrateLearningFromCloud,
  listBookmarks,
  listHighlights,
  updateBookmark,
  type BookmarkRecord,
  type HighlightColor,
  type HighlightRecord,
} from "@/lib/repositories/local/learning.local";
import type { BookRecord, ImageRecord } from "@/lib/repositories/types";

const READER_PREFS_KEY = "recallread.reader-prefs.v1";

type ReaderPrefs = {
  splitPercent: number;
  zoom: number;
  fitWidth: boolean;
};

const DEFAULT_PREFS: ReaderPrefs = { splitPercent: 70, zoom: 100, fitWidth: true };

const HIGHLIGHT_BORDER: Record<HighlightColor, string> = {
  yellow: "border-yellow-400/50 bg-yellow-400/10",
  green: "border-emerald-400/50 bg-emerald-400/10",
  blue: "border-sky-400/50 bg-sky-400/10",
  pink: "border-pink-400/50 bg-pink-400/10",
};

function loadReaderPrefs(): ReaderPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(READER_PREFS_KEY));
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<ReaderPrefs>;
    return {
      splitPercent:
        typeof p.splitPercent === "number" ? Math.max(40, Math.min(82, p.splitPercent)) : 70,
      zoom: typeof p.zoom === "number" ? Math.max(50, Math.min(250, p.zoom)) : 100,
      fitWidth: typeof p.fitWidth === "boolean" ? p.fitWidth : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function saveReaderPrefs(prefs: ReaderPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedStorageKey(READER_PREFS_KEY), JSON.stringify(prefs));
  } catch {
    // non-fatal
  }
}

export default function PdfReaderWorkspace({
  bookId,
  initialPageParam,
  initialConvParam,
}: {
  bookId: string;
  initialPageParam?: number | null;
  initialConvParam?: string | null;
}) {
  const router = useRouter();
  const lib = getLibraryRepository();
  const blobs = getBlobStore();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const citationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageNumberRef = useRef(1);

  const [authResolved, setAuthResolved] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [book, setBook] = useState<BookRecord | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [missingBlob, setMissingBlob] = useState(false);
  const [linkedImages, setLinkedImages] = useState<ImageRecord[]>([]);
  const [showLinkedDrawer, setShowLinkedDrawer] = useState(false);
  const [showAnnotationsDrawer, setShowAnnotationsDrawer] = useState(false);
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);

  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [percentComplete, setPercentComplete] = useState(0);
  const [prefs, setPrefs] = useState<ReaderPrefs>(DEFAULT_PREFS);
  const [mobileTab, setMobileTab] = useState<"reader" | "chat">("reader");
  const [citationNotice, setCitationNotice] = useState<string | null>(null);

  const [externalPrompt, setExternalPrompt] = useState<{
    id: string;
    text: string;
    autoSend?: boolean;
  } | null>(null);
  const [translateExcerpt, setTranslateExcerpt] = useState<string | null>(null);
  const [bookmarkModal, setBookmarkModal] = useState<{
    existingId: string | null;
    title: string;
    note: string;
  } | null>(null);
  const [highlightCommentModal, setHighlightCommentModal] = useState<{
    text: string;
    pageNumber: number;
    color: HighlightColor;
    comment: string;
  } | null>(null);

  useEffect(() => {
    if (!translateExcerpt && !bookmarkModal && !highlightCommentModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (highlightCommentModal) setHighlightCommentModal(null);
      else if (bookmarkModal) setBookmarkModal(null);
      else if (translateExcerpt) setTranslateExcerpt(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [translateExcerpt, bookmarkModal, highlightCommentModal]);

  const reloadAnnotations = useCallback(() => {
    setHighlights(listHighlights(bookId));
    setBookmarks(listBookmarks(bookId));
  }, [bookId]);

  const flashNotice = useCallback((msg: string) => {
    setCitationNotice(msg);
    if (citationTimerRef.current) clearTimeout(citationTimerRef.current);
    citationTimerRef.current = setTimeout(() => setCitationNotice(null), 2400);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const applyUser = (nextUserId: string | null) => {
      if (cancelled) return;
      setActiveStorageScope(nextUserId);
      if (!nextUserId) {
        setUserId(null);
        setAuthResolved(true);
        router.replace(`/login?next=${encodeURIComponent(`/books/${bookId}/read`)}`);
        return;
      }
      setUserId(nextUserId);
      setAuthResolved(true);
    };

    if (!supabase) {
      queueMicrotask(() => applyUser(null));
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
  }, [bookId, router]);

  useEffect(() => {
    if (!authResolved || !userId) return;
    let cancelled = false;

    const loadBookIntoState = (loadedBook: BookRecord | null) => {
      if (cancelled) return;
      const savedPrefs = loadReaderPrefs();
      const savedProgress = loadedBook ? lib.getReadingProgress(loadedBook.id) : null;
      const imgs = loadedBook ? lib.getImagesForBook(loadedBook.id) : [];

      if (loadedBook) {
        lib.updateBook(loadedBook.id, { lastOpenedAt: new Date().toISOString() });
      }

      const startPage =
        typeof initialPageParam === "number" &&
        Number.isSafeInteger(initialPageParam) &&
        initialPageParam >= 1
          ? initialPageParam
          : savedProgress?.lastPage || 1;
      pageNumberRef.current = startPage;

      setBook(loadedBook);
      setLinkedImages(imgs);
      setHighlights(listHighlights(bookId));
      setBookmarks(listBookmarks(bookId));
      setPrefs(savedPrefs);
      setPageNumber(startPage);
      setPageCount(loadedBook?.pageCount || 1);
      setPercentComplete(savedProgress?.percentComplete ?? 0);
      setHydrated(true);

      if (loadedBook) {
        const canonicalDocId = resolveCanonicalDocumentId(loadedBook) ?? undefined;
        void ensureBookBlob(loadedBook.blobKey, canonicalDocId).then((fetched) => {
          if (cancelled) return;
          if (!fetched) {
            setMissingBlob(true);
            setBlob(null);
          } else {
            setBlob(fetched);
            setMissingBlob(false);
          }
        });
      }
    };

    const localBook = lib.getBook(bookId);
    if (localBook) {
      queueMicrotask(() => {
        if (cancelled) return;
        setBlob(null);
        setMissingBlob(false);
        loadBookIntoState(localBook);
      });
      void Promise.allSettled([
        hydrateConversationsFromCloud(),
        hydrateLearningFromCloud(),
      ]).then(() => {
        if (cancelled) return;
        setHighlights(listHighlights(bookId));
        setBookmarks(listBookmarks(bookId));
      });
    } else {
      void Promise.allSettled([
        syncCloudLibrary(lib as LocalLibraryRepository),
        hydrateConversationsFromCloud(),
        hydrateLearningFromCloud(),
      ]).then(() => {
        if (cancelled) return;
        loadBookIntoState(lib.getBook(bookId));
      });
    }

    return () => {
      cancelled = true;
      if (citationTimerRef.current) clearTimeout(citationTimerRef.current);
    };
  }, [authResolved, blobs, bookId, initialPageParam, lib, userId]);

  const updatePrefs = useCallback((patch: Partial<ReaderPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveReaderPrefs(next);
      return next;
    });
  }, []);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(nextPage, Math.max(1, pageCount)));
      const changed = clamped !== pageNumberRef.current;
      pageNumberRef.current = clamped;
      setPageNumber(clamped);
      if (book) {
        const saved = lib.saveReadingProgress(book.id, clamped, book.pageCount || pageCount);
        setPercentComplete(saved.data.percentComplete);
        if (changed) recordReadingActivity(1, 0);
      }
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("page", String(clamped));
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      }
    },
    [book, lib, pageCount]
  );

  const handleDocumentLoaded = useCallback(
    (count: number) => {
      const safeCount = Math.max(1, count);
      setPageCount(safeCount);
      const clamped = Math.max(1, Math.min(pageNumberRef.current, safeCount));
      pageNumberRef.current = clamped;
      setPageNumber(clamped);
      if (book) {
        if (book.pageCount !== safeCount) {
          lib.updateBook(book.id, { pageCount: safeCount });
        }
        const saved = lib.saveReadingProgress(book.id, clamped, safeCount);
        setPercentComplete(saved.data.percentComplete);
      }
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        const currentParam = url.searchParams.get("page");
        if (currentParam !== String(clamped)) {
          url.searchParams.set("page", String(clamped));
          window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        }
      }
    },
    [book, lib]
  );

  const handleCitationJump = useCallback(
    (page: number) => {
      handlePageChange(page);
      flashNotice(`Jumped to Page ${page}`);
      if (typeof window !== "undefined" && window.innerWidth < 1024 && mobileTab === "chat") {
        setMobileTab("reader");
      }
    },
    [flashNotice, handlePageChange, mobileTab]
  );

  const handleSelectionAction = useCallback(
    (action: PdfSelectionAction) => {
      if (!book) return;
      if (action.kind === "ask") {
        setExternalPrompt({
          id: generateId(),
          text: `Regarding this excerpt from Page ${action.pageNumber}:\n"${action.text}"\n\n`,
          autoSend: false,
        });
        if (typeof window !== "undefined" && window.innerWidth < 1024 && mobileTab === "reader") {
          setMobileTab("chat");
        }
      } else if (action.kind === "explain") {
        setExternalPrompt({
          id: generateId(),
          text: `Explain this excerpt from Page ${action.pageNumber} clearly with a simple example:\n"${action.text}"`,
          autoSend: true,
        });
        if (typeof window !== "undefined" && window.innerWidth < 1024 && mobileTab === "reader") {
          setMobileTab("chat");
        }
      } else if (action.kind === "translate") {
        setTranslateExcerpt(action.text);
      } else if (action.kind === "note") {
        addLearningNote({
          bookId: book.id,
          pageNumber: action.pageNumber,
          kind: "personal",
          title: `${book.title} — Page ${action.pageNumber}`,
          content: action.text,
          sourceText: action.text,
          tags: ["pdf-excerpt"],
        });
        flashNotice(`Saved excerpt (p.${action.pageNumber}) to Notes`);
      } else if (action.kind === "highlight") {
        setHighlightCommentModal({
          text: action.text,
          pageNumber: action.pageNumber,
          color: action.color,
          comment: "",
        });
      }
    },
    [book, flashNotice, mobileTab]
  );

  const currentBookmark = bookmarks.find((b) => b.pageNumber === pageNumber) ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") handlePageChange(pageNumber - 1);
      if (e.key === "ArrowRight") handlePageChange(pageNumber + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlePageChange, pageNumber]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      updatePrefs({ splitPercent: Math.max(40, Math.min(82, Math.round(pct))) });
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [updatePrefs]);

  if (!hydrated) {
    return (
      <div className="flex h-dvh flex-col overflow-hidden bg-[var(--background)] lg:flex-row" aria-busy="true" aria-label="Loading PDF Reader">
        <div className="flex flex-1 flex-col lg:w-[70%] lg:flex-none">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4">
            <div className="h-4 w-40 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
            <div className="h-6 w-24 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
            <div className="h-6 w-28 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
          </div>
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="h-full w-full max-w-2xl animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)]" />
          </div>
        </div>
        <div className="hidden min-w-[300px] flex-1 flex-col border-l border-[var(--border)] bg-[var(--background)] p-5 lg:flex">
          <div className="h-5 w-32 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
          <div className="mt-6 space-y-3">
            <div className="h-14 w-3/4 animate-pulse rounded-2xl bg-[var(--surface-elevated)]" />
            <div className="ml-auto h-10 w-2/3 animate-pulse rounded-2xl bg-orange-500/15" />
            <div className="h-24 w-5/6 animate-pulse rounded-2xl bg-[var(--surface-elevated)]" />
          </div>
        </div>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center bg-[var(--background)] px-6 text-center text-[var(--foreground)]">
        <FileText size={34} className="mb-3 text-[var(--muted)]/80" />
        <h1 className="text-lg font-semibold">Book not found</h1>
        <p className="mt-1.5 max-w-sm text-xs text-[var(--muted)]">
          This book is not stored in this browser profile. Upload it from My Library to read.
        </p>
        <Link
          href="/library"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-orange-500"
        >
          <ArrowLeft size={14} /> Open My Library
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <div className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 backdrop-blur-xs lg:hidden">
        <Link
          href={`/books/${book.id}`}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-[var(--foreground)]/85 transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
        >
          <ArrowLeft size={14} />
          <span className="hidden sm:inline">Workspace</span>
          <span className="sm:hidden">Back</span>
        </Link>
        <div
          role="tablist"
          aria-label="Reader view toggle"
          className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px] font-medium"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "reader"}
            onClick={() => setMobileTab("reader")}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
              mobileTab === "reader"
                ? "bg-orange-600 text-white shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <BookOpen size={12} /> Read
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "chat"}
            onClick={() => setMobileTab("chat")}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
              mobileTab === "chat"
                ? "bg-orange-600 text-white shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <MessageSquare size={12} /> AI Chat
          </button>
        </div>
        <span className="hidden shrink-0 tabular-nums text-[11px] text-[var(--muted)] sm:inline">
          p.{pageNumber}/{pageCount || 1}
        </span>
      </div>

      <div
        ref={containerRef}
        style={{ ["--rr-split" as string]: `${prefs.splitPercent}%` }}
        className="relative flex min-h-0 flex-1 flex-row overflow-hidden"
      >
        <section
          className={`min-h-0 min-w-0 flex-col overflow-hidden ${
            mobileTab === "chat" ? "hidden" : "flex flex-1"
          } lg:flex lg:w-[var(--rr-split)] lg:flex-none`}
        >
          <PdfToolbar
            bookId={book.id}
            bookTitle={book.title}
            pageNumber={pageNumber}
            pageCount={pageCount}
            zoom={prefs.zoom}
            fitWidth={prefs.fitWidth}
            percentComplete={percentComplete}
            linkedImageCount={linkedImages.length}
            annotationCount={highlights.length + bookmarks.length}
            isCurrentPageBookmarked={Boolean(currentBookmark)}
            citationNotice={citationNotice}
            onPageChange={handlePageChange}
            onZoomChange={(z) => updatePrefs({ zoom: z, fitWidth: false })}
            onToggleFitWidth={() => updatePrefs({ fitWidth: !prefs.fitWidth })}
            onToggleLinkedImages={() => {
              setShowAnnotationsDrawer(false);
              setShowLinkedDrawer((v) => !v);
            }}
            onToggleAnnotations={() => {
              setShowLinkedDrawer(false);
              setShowAnnotationsDrawer((v) => !v);
            }}
            onToggleBookmark={() => {
              setBookmarkModal({
                existingId: currentBookmark?.id ?? null,
                title: currentBookmark?.title ?? `Page ${pageNumber}`,
                note: currentBookmark?.note ?? "",
              });
            }}
          />

          {showLinkedDrawer && (
            <div className="shrink-0 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                  <ImageIcon size={13} /> Linked Images ({linkedImages.length})
                </span>
                <button type="button" onClick={() => setShowLinkedDrawer(false)} className="text-[var(--muted)] hover:text-[var(--foreground)]" aria-label="Close linked images drawer">
                  <X size={14} />
                </button>
              </div>
              {linkedImages.length === 0 ? (
                <p className="text-[11px] text-[var(--muted)]">
                  No images linked to this book yet. Link images from My Library or the Book Workspace.
                </p>
              ) : (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {linkedImages.map((img) => (
                    <Link
                      key={img.id}
                      href={`/images/${img.id}`}
                      className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-[11px] text-[var(--foreground)] hover:border-sky-400/40"
                    >
                      {img.title} · {formatFileSize(img.fileSizeBytes)}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {showAnnotationsDrawer && (
            <div className="max-h-56 shrink-0 overflow-y-auto border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-yellow-800 dark:text-yellow-200">
                  <Highlighter size={13} /> Highlights ({highlights.length}) &amp; Bookmarks ({bookmarks.length})
                </span>
                <button type="button" onClick={() => setShowAnnotationsDrawer(false)} className="text-[var(--muted)] hover:text-[var(--foreground)]" aria-label="Close annotations drawer">
                  <X size={14} />
                </button>
              </div>
              {bookmarks.length === 0 && highlights.length === 0 ? (
                <p className="text-[11px] text-[var(--muted)]">
                  Select text inside the PDF to highlight/save notes, or click the Bookmark icon in the toolbar.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {bookmarks.map((bm) => (
                    <div key={bm.id} className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handlePageChange(bm.pageNumber)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left text-amber-900 hover:underline dark:text-amber-100"
                      >
                        <Bookmark size={12} className="shrink-0 text-amber-700 dark:text-amber-300" />
                        <span className="truncate font-medium">p.{bm.pageNumber}: {bm.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteBookmark(bm.id);
                          reloadAnnotations();
                        }}
                        className="rounded p-0.5 text-[var(--muted)] hover:text-red-600 dark:hover:text-red-300"
                        aria-label={`Delete bookmark ${bm.title}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  {highlights.map((hl) => (
                    <div key={hl.id} className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${HIGHLIGHT_BORDER[hl.color]}`}>
                      <button
                        type="button"
                        onClick={() => handlePageChange(hl.pageNumber)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="font-medium text-[var(--foreground)]">p.{hl.pageNumber}: </span>
                        <span className="text-[var(--foreground)]">{hl.text}</span>
                        {hl.comment && <p className="mt-0.5 text-[10px] text-[var(--muted)]">{hl.comment}</p>}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteHighlight(hl.id);
                          reloadAnnotations();
                        }}
                        className="rounded p-0.5 text-[var(--muted)] hover:text-red-600 dark:hover:text-red-300"
                        aria-label="Delete highlight"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {missingBlob ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center">
              <div className="max-w-sm rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-xs leading-5 text-amber-800 dark:text-amber-200">
                {resolveCanonicalDocumentId(book) ? (
                  <>
                    Could not load <strong>{book.fileName}</strong> from cloud storage. Please refresh the page or re-upload it in{" "}
                    <Link href="/library" className="underline">
                      My Library
                    </Link>
                    . Your conversations and notes are preserved.
                  </>
                ) : (
                  <>
                    The local PDF file is missing from this browser. Re-upload{" "}
                    <strong>{book.fileName}</strong> in{" "}
                    <Link href="/library" className="underline">
                      My Library
                    </Link>{" "}
                    to restore reading. Your conversations and metadata are preserved.
                  </>
                )}
              </div>
            </div>
          ) : blob ? (
            <PdfCanvasViewer
              blob={blob}
              pageNumber={pageNumber}
              zoom={prefs.zoom}
              fitWidth={prefs.fitWidth}
              onDocumentLoaded={handleDocumentLoaded}
              onLoadError={() => undefined}
              onSelectionAction={handleSelectionAction}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-[var(--muted)]">
              {resolveCanonicalDocumentId(book)
                ? "Loading PDF from cloud..."
                : "Loading PDF from local storage..."}
            </div>
          )}
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize PDF reader and AI chat panels"
          onPointerDown={() => {
            draggingRef.current = true;
          }}
          className="hidden w-1.5 shrink-0 cursor-col-resize bg-[var(--surface-elevated)] transition hover:bg-orange-500/50 lg:block"
          title="Drag to resize Reader and Chat"
        />

        <aside
          className={`min-h-0 min-w-0 flex-col overflow-hidden border-[var(--border)] ${
            mobileTab === "chat" ? "flex flex-1" : "hidden"
          } lg:flex lg:min-w-[300px] lg:flex-1 lg:border-l`}
        >
          <ReaderChatPane
            key={book.id}
            book={book}
            initialConvId={initialConvParam}
            currentPage={pageNumber}
            onPageCitationClick={handleCitationJump}
            externalPrompt={externalPrompt}
            onExternalPromptConsumed={() => setExternalPrompt(null)}
          />
        </aside>
      </div>

      {/* Inline Translation Modal for Selected PDF Excerpt */}
      {translateExcerpt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTranslateExcerpt(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Translate PDF Excerpt</h2>
              <button
                type="button"
                onClick={() => setTranslateExcerpt(null)}
                className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                aria-label="Close translation modal"
              >
                <X size={15} />
              </button>
            </div>
            <TranslationPanel
              initialText={translateExcerpt}
              sourceLabel={`${book.title} · Page ${pageNumber}`}
              documentName={book.fileName}
              onClose={() => setTranslateExcerpt(null)}
              onUseText={(translated) => {
                setExternalPrompt({ id: generateId(), text: translated, autoSend: false });
                setTranslateExcerpt(null);
              }}
            />
          </div>
        </div>
      )}

      {/* Bookmark Modal */}
      {bookmarkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBookmarkModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              {bookmarkModal.existingId ? "Edit Bookmark" : "Add Bookmark"} (Page {pageNumber})
            </h2>
            <input
              type="text"
              value={bookmarkModal.title}
              onChange={(e) => setBookmarkModal({ ...bookmarkModal, title: e.target.value })}
              placeholder="Bookmark title..."
              className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-amber-400/50"
            />
            <textarea
              value={bookmarkModal.note}
              onChange={(e) => setBookmarkModal({ ...bookmarkModal, note: e.target.value })}
              placeholder="Optional note..."
              rows={3}
              className="mt-2.5 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-amber-400/50"
            />
            <div className="mt-4 flex items-center justify-between gap-2">
              {bookmarkModal.existingId ? (
                <button
                  type="button"
                  onClick={() => {
                    deleteBookmark(bookmarkModal.existingId!);
                    reloadAnnotations();
                    setBookmarkModal(null);
                    flashNotice("Bookmark removed");
                  }}
                  className="text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                >
                  Remove
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBookmarkModal(null)}
                  className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (bookmarkModal.existingId) {
                      updateBookmark(bookmarkModal.existingId, {
                        title: bookmarkModal.title,
                        note: bookmarkModal.note,
                      });
                    } else {
                      addBookmark({
                        bookId: book.id,
                        pageNumber,
                        title: bookmarkModal.title,
                        note: bookmarkModal.note,
                      });
                    }
                    reloadAnnotations();
                    setBookmarkModal(null);
                    flashNotice(`Bookmarked Page ${pageNumber}`);
                  }}
                  className="rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-medium text-black hover:bg-amber-400"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Highlight Comment Modal */}
      {highlightCommentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHighlightCommentModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Save Highlight (Page {highlightCommentModal.pageNumber})
            </h2>
            <p className={`mt-2 rounded-lg border p-2.5 text-xs text-[var(--foreground)] ${HIGHLIGHT_BORDER[highlightCommentModal.color]}`}>
              &ldquo;{highlightCommentModal.text}&rdquo;
            </p>
            <textarea
              value={highlightCommentModal.comment}
              onChange={(e) =>
                setHighlightCommentModal({ ...highlightCommentModal, comment: e.target.value })
              }
              placeholder="Optional comment..."
              rows={2}
              className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHighlightCommentModal(null)}
                className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  addHighlight({
                    bookId: book.id,
                    pageNumber: highlightCommentModal.pageNumber,
                    text: highlightCommentModal.text,
                    color: highlightCommentModal.color,
                    comment: highlightCommentModal.comment,
                  });
                  reloadAnnotations();
                  setHighlightCommentModal(null);
                  flashNotice(`Saved ${highlightCommentModal.color} highlight (p.${highlightCommentModal.pageNumber})`);
                }}
                className="rounded-xl bg-orange-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-orange-500"
              >
                Save Highlight
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

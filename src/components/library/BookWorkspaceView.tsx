"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Brain,
  CheckCircle2,
  FileText,
  Highlighter,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  NotebookPen,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Unlink,
} from "lucide-react";
import MarkdownRenderer from "@/components/chat/MarkdownRenderer";
import StudyStudioPanel from "@/components/library/StudyStudioPanel";
import LinkImagesModal from "@/components/library/LinkImagesModal";
import { formatRelativeTime } from "@/lib/conversation-utils";
import { formatFileSize } from "@/lib/file-validation";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { generateBookLearningMaterial } from "@/lib/learning-client";
import { getConversationRepository, getLibraryRepository } from "@/lib/repositories";
import { syncCloudLibrary } from "@/lib/cloud-library-sync";
import { hydrateConversationsFromCloud } from "@/lib/repositories/local/conversations.local";
import type { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import { setActiveStorageScope } from "@/lib/storage-scope";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  addFlashcardsBatch,
  addLearningNote,
  addQuiz,
  addSummary,
  deleteBookmark,
  deleteFlashcard,
  deleteHighlight,
  deleteLearningNote,
  deleteQuiz,
  deleteSummary,
  hydrateLearningFromCloud,
  listBookmarks,
  listFlashcards,
  listHighlights,
  listLearningNotes,
  listQuizAttempts,
  listQuizzes,
  listSummaries,
  recordQuizAttempt,
  updateFlashcard,
  type BookmarkRecord,
  type FlashcardMastery,
  type FlashcardRecord,
  type HighlightColor,
  type HighlightRecord,
  type LearningNoteKind,
  type LearningNoteRecord,
  type QuizAttemptRecord,
  type QuizDifficulty,
  type QuizQuestion,
  type QuizRecord,
  type SummaryRecord,
  type SummaryScope,
} from "@/lib/repositories/local/learning.local";
import type {
  BookRecord,
  ConversationRecord,
  ImageRecord,
  ReadingProgressRecord,
} from "@/lib/repositories/types";

type TabKey = "overview" | "summaries" | "notes" | "annotations" | "flashcards" | "quizzes" | "studio";

const COLOR_BADGE: Record<HighlightColor, string> = {
  yellow: "border-yellow-400/40 bg-yellow-400/10 text-yellow-200",
  green: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  blue: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  pink: "border-pink-400/40 bg-pink-400/10 text-pink-200",
};

export default function BookWorkspaceView({ bookId }: { bookId: string }) {
  const router = useRouter();
  const lib = getLibraryRepository();
  const convRepo = getConversationRepository();

  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<TabKey>("overview");
  const [book, setBook] = useState<BookRecord | null>(null);
  const [progress, setProgress] = useState<ReadingProgressRecord | null>(null);
  const [linkedImages, setLinkedImages] = useState<ImageRecord[]>([]);
  const [allImages, setAllImages] = useState<ImageRecord[]>([]);
  const [bookConversations, setBookConversations] = useState<ConversationRecord[]>([]);
  const [linkModalOpen, setLinkModalOpen] = useState(false);

  const [summaries, setSummaries] = useState<SummaryRecord[]>([]);
  const [notes, setNotes] = useState<LearningNoteRecord[]>([]);
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardRecord[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);

  const [busyGen, setBusyGen] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Summaries form
  const [summaryScope, setSummaryScope] = useState<SummaryScope>("book");
  const [summaryFrom, setSummaryFrom] = useState("");
  const [summaryTo, setSummaryTo] = useState("");
  const [summaryLabel, setSummaryLabel] = useState("");

  // Notes form
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteKindFilter, setNoteKindFilter] = useState<"all" | LearningNoteKind>("all");
  const [noteSearch, setNoteSearch] = useState("");

  // Annotations filter
  const [hlColorFilter, setHlColorFilter] = useState<"all" | HighlightColor>("all");

  // Flashcards state
  const [cardCount, setCardCount] = useState(5);
  const [flippedIds, setFlippedIds] = useState<Set<string>>(new Set());

  // Quiz state
  const [quizDifficulty, setQuizDifficulty] = useState<QuizDifficulty>("medium");
  const [quizCount, setQuizCount] = useState(5);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<QuizAttemptRecord | null>(null);

  const reload = useCallback(() => {
    const b = lib.getBook(bookId);
    setBook(b);
    setProgress(b ? lib.getReadingProgress(b.id) : null);
    setLinkedImages(b ? lib.getImagesForBook(b.id) : []);
    setAllImages(lib.listImages());
    setBookConversations(
      convRepo.listConversations().filter((c) => c.contextType === "book" && c.bookId === bookId)
    );
    setSummaries(listSummaries(bookId));
    setNotes(listLearningNotes({ bookId }));
    setHighlights(listHighlights(bookId));
    setBookmarks(listBookmarks(bookId));
    setFlashcards(listFlashcards(bookId));
    setQuizzes(listQuizzes(bookId));
    setAttempts(listQuizAttempts());
  }, [bookId, convRepo, lib]);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    const hydrateWorkspace = (nextUserId: string | null) => {
      if (cancelled) return;
      setActiveStorageScope(nextUserId);
      if (!nextUserId) {
        router.replace(`/login?next=${encodeURIComponent(`/books/${bookId}`)}`);
        return;
      }

      const localBook = lib.getBook(bookId);
      if (localBook) {
        lib.updateBook(localBook.id, { lastOpenedAt: new Date().toISOString() });
        reload();
        setHydrated(true);
        void Promise.allSettled([
          hydrateConversationsFromCloud(),
          hydrateLearningFromCloud(),
        ]).then(() => {
          if (!cancelled) reload();
        });
      } else {
        void Promise.allSettled([
          syncCloudLibrary(lib as LocalLibraryRepository),
          hydrateConversationsFromCloud(),
          hydrateLearningFromCloud(),
        ]).then(() => {
          if (cancelled) return;
          const loaded = lib.getBook(bookId);
          if (loaded) {
            lib.updateBook(loaded.id, { lastOpenedAt: new Date().toISOString() });
          }
          reload();
          setHydrated(true);
        });
      }
    };

    if (!supabase) {
      queueMicrotask(() => hydrateWorkspace(null));
      return () => {
        cancelled = true;
      };
    }

    void supabase.auth.getUser().then(({ data }) => {
      hydrateWorkspace(data.user?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [bookId, lib, reload, router]);

  const handleStartNewBookChat = () => {
    if (!book) return;
    const created = convRepo.createConversation({
      contextType: "book",
      bookId: book.id,
      resourceName: book.fileName,
      title: `${book.title} — Chat`,
    });
    const pageQuery = progress?.lastPage ? `&page=${progress.lastPage}` : "";
    router.push(`/books/${book.id}/read?conv=${created.data.id}${pageQuery}`);
  };

  const runGenerator = async (params: {
    mode: "summary" | "flashcards" | "quiz";
    scope?: SummaryScope;
    fromPage?: string;
    toPage?: string;
    label?: string;
    count?: number;
    difficulty?: QuizDifficulty;
  }) => {
    if (!book || busyGen) return;
    setBusyGen(true);
    setGenError(null);
    try {
      const langPrefs = getLanguagePreferences();
      const data = await generateBookLearningMaterial(book, {
        mode: params.mode,
        language: langPrefs.responseLanguage || "same_as_input",
        scope: params.scope,
        fromPage: params.fromPage,
        toPage: params.toPage,
        label: params.label,
        count: params.count,
        difficulty: params.difficulty,
      });
      if (params.mode === "summary" && data.summary) {
        addSummary({
          bookId: book.id,
          scope: params.scope || "book",
          label:
            params.label ||
            (params.scope === "page" && params.fromPage
              ? `Pages ${params.fromPage}–${params.toPage || params.fromPage}`
              : params.scope === "chapter"
                ? "Chapter Summary"
                : "Full Book Summary"),
          content: data.summary,
        });
      } else if (params.mode === "flashcards" && Array.isArray(data.cards)) {
        addFlashcardsBatch(book.id, data.cards);
      } else if (params.mode === "quiz" && Array.isArray(data.questions)) {
        const created = addQuiz({
          bookId: book.id,
          title: `${book.title} — ${params.difficulty || "medium"} Quiz`,
          difficulty: params.difficulty || "medium",
          questions: data.questions,
        });
        setActiveQuizId(created.id);
        setQuizAnswers({});
        setQuizSubmitted(null);
      }
      reload();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Network error while generating learning material. Please retry.");
    } finally {
      setBusyGen(false);
    }
  };

  if (!hydrated) {
    return (
      <div className="flex-1 overflow-y-auto bg-[var(--background)]" aria-busy="true" aria-label="Loading book workspace">
        <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
          <div className="h-4 w-32 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
          <div className="mt-5 h-36 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
          <div className="mt-6 flex gap-2 border-b border-[var(--border)] pb-3">
            <div className="h-5 w-20 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
            <div className="h-5 w-24 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
            <div className="h-5 w-20 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
            <div className="h-5 w-24 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="h-48 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
            <div className="h-48 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
          </div>
        </div>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
        <FileText size={32} className="mb-3 text-[var(--muted)]/80" />
        <h1 className="text-lg font-semibold text-[var(--foreground)]">Book not found</h1>
        <Link
          href="/library"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500"
        >
          <ArrowLeft size={14} /> Back to My Library
        </Link>
      </div>
    );
  }

  const linkedIds = new Set(linkedImages.map((i) => i.id));
  const resumePage = progress?.lastPage || 1;
  const filteredNotes = notes.filter((n) => {
    if (noteKindFilter !== "all" && n.kind !== noteKindFilter) return false;
    const q = noteSearch.trim().toLowerCase();
    if (!q) return true;
    return `${n.title} ${n.content} ${n.sourceText || ""}`.toLowerCase().includes(q);
  });
  const filteredHighlights = highlights.filter(
    (h) => hlColorFilter === "all" || h.color === hlColorFilter
  );
  const activeQuiz = activeQuizId ? quizzes.find((q) => q.id === activeQuizId) ?? null : null;

  const submitQuiz = () => {
    if (!activeQuiz) return;
    let score = 0;
    for (const q of activeQuiz.questions) {
      const userAns = (quizAnswers[q.id] || "").trim().toLowerCase();
      const correct = q.correctAnswer.trim().toLowerCase();
      if (q.type === "short_answer") {
        if (userAns && (correct.includes(userAns) || userAns.includes(correct))) score += 1;
      } else if (userAns === correct) {
        score += 1;
      }
    }
    const attempt = recordQuizAttempt({
      quizId: activeQuiz.id,
      bookId: book.id,
      score,
      total: activeQuiz.questions.length,
      answers: quizAnswers,
    });
    setQuizSubmitted(attempt);
    reload();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <Link href="/library" className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--foreground)]">
          <ArrowLeft size={14} /> Back to My Library
        </Link>

        {/* Book Header */}
        <div className="mt-5 flex flex-col justify-between gap-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-0.5 font-medium text-orange-700 dark:text-orange-200">
                <BookOpen size={11} /> Book Workspace
              </span>
              {book.extractionStatus === "too_large_for_ai" && (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-amber-800 dark:text-amber-200">
                  Readable · AI limit: 20 MB / 500 pages
                </span>
              )}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">{book.title}</h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Author: {book.author || "Unknown"} · {formatFileSize(book.fileSizeBytes)}
              {book.pageCount ? ` · ${book.pageCount} pages` : ""}
            </p>
            {progress && (
              <div className="mt-4 max-w-sm">
                <div className="flex justify-between text-[11px] text-[var(--muted)]">
                  <span>Last read: Page {progress.lastPage}{book.pageCount ? ` of ${book.pageCount}` : ""}</span>
                  <span>{progress.percentComplete}%</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-orange-500" style={{ width: `${Math.min(100, progress.percentComplete)}%` }} />
                </div>
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <Link
              href={`/books/${book.id}/read?page=${resumePage}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-orange-500"
            >
              <BookOpen size={16} />
              <span>{progress && progress.lastPage > 1 ? `Continue reading (p.${progress.lastPage})` : "Open 70:30 Reader"}</span>
            </Link>
            <button
              type="button"
              onClick={handleStartNewBookChat}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] px-4 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            >
              <Plus size={14} /> New book conversation
            </button>
          </div>
        </div>

        {/* Workspace Tabs */}
        <div className="mt-6 flex flex-wrap gap-1 border-b border-[var(--border)]">
          {[
            { key: "overview", label: "Overview", icon: BookOpen },
            { key: "summaries", label: `Summaries (${summaries.length})`, icon: Sparkles },
            { key: "notes", label: `Notes (${notes.length})`, icon: NotebookPen },
            { key: "annotations", label: `Highlights (${highlights.length + bookmarks.length})`, icon: Highlighter },
            { key: "flashcards", label: `Flashcards (${flashcards.length})`, icon: Layers },
            { key: "quizzes", label: `Quizzes (${quizzes.length})`, icon: Brain },
            { key: "studio", label: "Study Studio", icon: Sparkles },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key as TabKey);
                  setGenError(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs transition ${
                  tab === item.key ? "border-orange-500 text-orange-700 dark:text-orange-300" : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <Icon size={13} /> {item.label}
              </button>
            );
          })}
        </div>

        {genError && (
          <div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
            {genError}
          </div>
        )}

        {/* OVERVIEW */}
        {tab === "overview" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <MessageSquare size={15} className="text-orange-400" /> Book Conversations ({bookConversations.length})
                </h2>
                <button type="button" onClick={handleStartNewBookChat} className="text-[11px] text-orange-700 dark:text-orange-300 hover:text-orange-200">
                  + New chat
                </button>
              </div>
              {bookConversations.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--muted)]">No conversations for this book yet.</p>
              ) : (
                <div className="space-y-2">
                  {bookConversations.map((conv) => (
                    <div key={conv.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5">
                      <Link href={`/books/${book.id}/read?conv=${conv.id}&page=${resumePage}`} className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[var(--foreground)] hover:text-orange-200">{conv.title}</p>
                        <p className="mt-0.5 text-[10px] text-[var(--muted)]">{formatRelativeTime(conv.lastMessageAt)}</p>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          convRepo.deleteConversation(conv.id);
                          reload();
                        }}
                        className="rounded p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                        aria-label={`Delete ${conv.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <ImageIcon size={15} className="text-sky-400" /> Linked Images ({linkedImages.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
                >
                  <Link2 size={12} /> Manage links
                </button>
              </div>
              {linkedImages.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--muted)]">No images linked yet.</p>
              ) : (
                <div className="space-y-2">
                  {linkedImages.map((img) => (
                    <div key={img.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5">
                      <Link href={`/images/${img.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                        <ImageIcon size={15} className="shrink-0 text-sky-700 dark:text-sky-300" />
                        <span className="truncate text-xs font-medium text-[var(--foreground)] hover:text-sky-200">{img.title}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          lib.unlinkImageFromBook(book.id, img.id);
                          reload();
                        }}
                        className="rounded p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-amber-300"
                        aria-label={`Unlink ${img.title}`}
                      >
                        <Unlink size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SUMMARIES */}
        {tab === "summaries" && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <label className="text-xs text-[var(--muted)]">
                Scope
                <select
                  value={summaryScope}
                  onChange={(e) => setSummaryScope(e.target.value as SummaryScope)}
                  className="mt-1 block rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                >
                  <option value="book">Full Book</option>
                  <option value="chapter">Chapter / Topic</option>
                  <option value="page">Selected Pages</option>
                </select>
              </label>
              <label className="text-xs text-[var(--muted)]">
                From Page
                <input
                  type="number"
                  min={1}
                  value={summaryFrom}
                  onChange={(e) => setSummaryFrom(e.target.value)}
                  placeholder="1"
                  className="mt-1 block w-20 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                />
              </label>
              <label className="text-xs text-[var(--muted)]">
                To Page
                <input
                  type="number"
                  min={1}
                  value={summaryTo}
                  onChange={(e) => setSummaryTo(e.target.value)}
                  placeholder={String(book.pageCount || "")}
                  className="mt-1 block w-20 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                />
              </label>
              <label className="flex-1 text-xs text-[var(--muted)]">
                Label (optional)
                <input
                  type="text"
                  value={summaryLabel}
                  onChange={(e) => setSummaryLabel(e.target.value)}
                  placeholder="e.g. Chapter 2 Key Ideas"
                  className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                />
              </label>
              <button
                type="button"
                disabled={busyGen}
                onClick={() =>
                  void runGenerator({
                    mode: "summary",
                    scope: summaryScope,
                    fromPage: summaryFrom,
                    toPage: summaryTo,
                    label: summaryLabel,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500 disabled:opacity-60"
              >
                {busyGen ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                Generate Summary
              </button>
            </div>
            {summaries.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--muted)]">No summaries yet. Generate a book, chapter, or page-range summary above.</p>
            ) : (
              summaries.map((s) => (
                <div key={s.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <span className="rounded bg-orange-500/15 px-2 py-0.5 text-[10px] uppercase text-orange-700 dark:text-orange-200">{s.scope}</span>
                      <h3 className="mt-1 text-sm font-semibold text-[var(--foreground)]">{s.label}</h3>
                    </div>
                    <button type="button" onClick={() => { deleteSummary(s.id); reload(); }} className="rounded p-1.5 text-[var(--muted)] hover:text-red-300" aria-label="Delete summary">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="rr-markdown text-sm text-[var(--foreground)]">
                    <MarkdownRenderer content={s.content} />
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* NOTES (Personal vs AI) */}
        {tab === "notes" && (
          <div className="mt-6 space-y-5">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="mb-2 text-xs font-medium text-[var(--foreground)]">Add Personal Note</p>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none"
              />
              <textarea
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                rows={3}
                placeholder="Write your thoughts or paste study notes..."
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none"
              />
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (!noteContent.trim() && !noteTitle.trim()) return;
                    addLearningNote({
                      bookId: book.id,
                      pageNumber: resumePage,
                      kind: "personal",
                      title: noteTitle || `Note — ${book.title}`,
                      content: noteContent,
                    });
                    setNoteTitle("");
                    setNoteContent("");
                    reload();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-orange-500"
                >
                  <Plus size={13} /> Save Personal Note
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(["all", "personal", "ai"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNoteKindFilter(k)}
                    className={`rounded-lg border px-2.5 py-1 text-xs ${
                      noteKindFilter === k ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200" : "border-[var(--border)] text-[var(--muted)]"
                    }`}
                  >
                    {k === "all" ? "All Notes" : k === "personal" ? "Personal" : "AI-Generated"}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
                <Search size={13} className="text-[var(--muted)]" />
                <input
                  type="text"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  placeholder="Search book notes..."
                  className="bg-transparent text-xs text-[var(--foreground)] outline-none"
                />
              </div>
            </div>

            {filteredNotes.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--muted)]">No notes yet for this filter.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredNotes.map((n) => (
                  <div key={n.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${n.kind === "ai" ? "bg-sky-500/15 text-sky-700 dark:text-sky-200" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-200"}`}>
                          {n.kind === "ai" ? "AI Note" : "Personal"}
                        </span>
                        {n.pageNumber && (
                          <Link href={`/books/${book.id}/read?page=${n.pageNumber}`} className="ml-2 text-[10px] text-orange-700 dark:text-orange-300 hover:underline">
                            Page {n.pageNumber}
                          </Link>
                        )}
                        <h3 className="mt-1 text-sm font-medium text-[var(--foreground)]">{n.title}</h3>
                      </div>
                      <button type="button" onClick={() => { deleteLearningNote(n.id); reload(); }} className="rounded p-1 text-[var(--muted)] hover:text-red-300" aria-label="Delete note">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--foreground)]/85">{n.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* HIGHLIGHTS & BOOKMARKS */}
        {tab === "annotations" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <Highlighter size={15} className="text-yellow-700 dark:text-yellow-300" /> Highlights ({filteredHighlights.length})
                </h2>
                <div className="flex gap-1">
                  {(["all", "yellow", "green", "blue", "pink"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setHlColorFilter(c)}
                      className={`rounded-md border px-2 py-0.5 text-[10px] capitalize ${
                        hlColorFilter === c ? "border-orange-400 bg-orange-500/20 text-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              {filteredHighlights.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--muted)]">Select text inside the PDF Reader to add colored highlights.</p>
              ) : (
                <div className="space-y-2">
                  {filteredHighlights.map((h) => (
                    <div key={h.id} className={`rounded-xl border p-3 text-xs ${COLOR_BADGE[h.color]}`}>
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/books/${book.id}/read?page=${h.pageNumber}`} className="font-medium hover:underline">
                          Page {h.pageNumber}
                        </Link>
                        <button type="button" onClick={() => { deleteHighlight(h.id); reload(); }} className="text-[var(--muted)] hover:text-red-300" aria-label="Delete highlight">
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <p className="mt-1 text-[var(--foreground)]">&ldquo;{h.text}&rdquo;</p>
                      {h.comment && <p className="mt-1 text-[11px] opacity-80">{h.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                <Bookmark size={15} className="text-amber-700 dark:text-amber-300" /> Bookmarks ({bookmarks.length})
              </h2>
              {bookmarks.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--muted)]">Click the Bookmark icon in the PDF Reader toolbar to save pages.</p>
              ) : (
                <div className="space-y-2">
                  {bookmarks.map((bm) => (
                    <div key={bm.id} className="flex items-start justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs">
                      <Link href={`/books/${book.id}/read?page=${bm.pageNumber}`} className="min-w-0 flex-1">
                        <p className="font-medium text-amber-800 dark:text-amber-200 hover:underline">Page {bm.pageNumber}: {bm.title}</p>
                        {bm.note && <p className="mt-1 text-[11px] text-amber-100/75">{bm.note}</p>}
                      </Link>
                      <button type="button" onClick={() => { deleteBookmark(bm.id); reload(); }} className="text-[var(--muted)] hover:text-red-300" aria-label="Delete bookmark">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* FLASHCARDS */}
        {tab === "flashcards" && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center gap-3 text-xs text-[var(--foreground)]/85">
                <label className="inline-flex items-center gap-2">
                  Cards
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={cardCount}
                    onChange={(e) => setCardCount(Math.max(2, Math.min(12, Number(e.target.value) || 5)))}
                    className="w-16 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[var(--foreground)]"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busyGen}
                onClick={() => void runGenerator({ mode: "flashcards", count: cardCount })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500 disabled:opacity-60"
              >
                {busyGen ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                Generate Flashcards from PDF
              </button>
            </div>

            {flashcards.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--muted)]">No flashcards yet. Generate active-recall cards from this PDF above.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {flashcards.map((card) => {
                  const flipped = flippedIds.has(card.id);
                  return (
                    <div key={card.id} className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="rounded bg-[var(--surface-elevated)] px-2 py-0.5 uppercase text-[var(--foreground)]/85">{card.mastery}</span>
                        <div className="flex items-center gap-2">
                          {card.sourcePage && (
                            <Link href={`/books/${book.id}/read?page=${card.sourcePage}`} className="text-orange-700 dark:text-orange-300 hover:underline">
                              p.{card.sourcePage}
                            </Link>
                          )}
                          <button type="button" onClick={() => { deleteFlashcard(card.id); reload(); }} className="text-[var(--muted)] hover:text-red-300" aria-label="Delete flashcard">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFlippedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(card.id)) next.delete(card.id);
                            else next.add(card.id);
                            return next;
                          })
                        }
                        className="my-3 flex min-h-[84px] flex-1 flex-col items-start justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-left text-xs leading-5 transition hover:border-orange-500/30"
                      >
                        <span className="mb-1 inline-flex items-center gap-1 text-[10px] text-[var(--muted)]">
                          <RotateCw size={10} /> {flipped ? "Answer" : "Question (click to flip)"}
                        </span>
                        <p className={flipped ? "text-emerald-700 dark:text-emerald-200" : "text-[var(--foreground)]"}>{flipped ? card.answer : card.question}</p>
                        {flipped && card.explanation && (
                          <p className="mt-1.5 text-[11px] text-[var(--muted)]">{card.explanation}</p>
                        )}
                      </button>
                      <div className="flex gap-1.5 text-[10px]">
                        {(["new", "learning", "mastered"] as FlashcardMastery[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              updateFlashcard(card.id, { mastery: m, incrementReview: true });
                              reload();
                            }}
                            className={`flex-1 rounded-lg border py-1 capitalize transition ${
                              card.mastery === m
                                ? "border-orange-400/50 bg-orange-500/20 text-orange-700 dark:text-orange-200"
                                : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]"
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* QUIZZES */}
        {tab === "quizzes" && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--foreground)]/85">
                <label className="inline-flex items-center gap-2">
                  Difficulty
                  <select
                    value={quizDifficulty}
                    onChange={(e) => setQuizDifficulty(e.target.value as QuizDifficulty)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-[var(--foreground)]"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-2">
                  Questions
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={quizCount}
                    onChange={(e) => setQuizCount(Math.max(2, Math.min(10, Number(e.target.value) || 5)))}
                    className="w-16 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[var(--foreground)]"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busyGen}
                onClick={() => void runGenerator({ mode: "quiz", difficulty: quizDifficulty, count: quizCount })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500 disabled:opacity-60"
              >
                {busyGen ? <Loader2 size={13} className="animate-spin" /> : <Brain size={13} />}
                Generate Quiz from PDF
              </button>
            </div>

            {activeQuiz ? (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">{activeQuiz.title}</h3>
                    <span className="text-[10px] uppercase text-orange-700 dark:text-orange-300">{activeQuiz.difficulty}</span>
                  </div>
                  <button type="button" onClick={() => { setActiveQuizId(null); setQuizSubmitted(null); }} className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]">
                    Back to quizzes
                  </button>
                </div>

                {quizSubmitted && (
                  <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-200">
                    <CheckCircle2 size={15} /> Score: {quizSubmitted.score} / {quizSubmitted.total} ({Math.round((quizSubmitted.score / quizSubmitted.total) * 100)}%)
                  </div>
                )}

                <div className="space-y-4">
                  {activeQuiz.questions.map((q, idx) => (
                    <div key={q.id} className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <p className="font-medium text-[var(--foreground)]">{idx + 1}. {q.question}</p>
                        {q.sourcePage && (
                          <Link href={`/books/${book.id}/read?page=${q.sourcePage}`} className="shrink-0 text-[10px] text-orange-700 dark:text-orange-300 hover:underline">
                            [Page {q.sourcePage}]
                          </Link>
                        )}
                      </div>
                      {q.type === "short_answer" ? (
                        <input
                          type="text"
                          value={quizAnswers[q.id] || ""}
                          onChange={(e) => setQuizAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                          disabled={Boolean(quizSubmitted)}
                          placeholder="Type short answer..."
                          className="mt-2.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--foreground)]"
                        />
                      ) : (
                        <div className="mt-2.5 space-y-1.5">
                          {(q.options || []).map((opt) => (
                            <label key={opt} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--foreground)] hover:bg-[var(--surface-elevated)]">
                              <input
                                type="radio"
                                name={q.id}
                                value={opt}
                                disabled={Boolean(quizSubmitted)}
                                checked={quizAnswers[q.id] === opt}
                                onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              />
                              {opt}
                            </label>
                          ))}
                        </div>
                      )}
                      {quizSubmitted && (
                        <div className="mt-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] text-[var(--foreground)]/85">
                          <span className="font-medium text-emerald-700 dark:text-emerald-300">Answer: {q.correctAnswer}</span>
                          {q.explanation && <p className="mt-0.5 text-[var(--muted)]">{q.explanation}</p>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {!quizSubmitted && (
                  <button
                    type="button"
                    onClick={submitQuiz}
                    className="mt-5 rounded-xl bg-orange-600 px-5 py-2 text-xs font-medium text-white hover:bg-orange-500"
                  >
                    Submit Quiz
                  </button>
                )}
              </div>
            ) : quizzes.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--muted)]">No quizzes yet. Generate an MCQ, True/False &amp; short-answer quiz above.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {quizzes.map((qz) => {
                  const qAttempts = attempts.filter((a) => a.quizId === qz.id);
                  const best = qAttempts.length > 0 ? Math.max(...qAttempts.map((a) => Math.round((a.score / a.total) * 100))) : null;
                  return (
                    <div key={qz.id} className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--foreground)]">{qz.title}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                          {qz.questions.length} questions · {qz.difficulty}
                          {best !== null ? ` · Best: ${best}% (${qAttempts.length} attempt${qAttempts.length === 1 ? "" : "s"})` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveQuizId(qz.id);
                            setQuizAnswers({});
                            setQuizSubmitted(null);
                          }}
                          className="rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-500"
                        >
                          Take
                        </button>
                        <button type="button" onClick={() => { deleteQuiz(qz.id); reload(); }} className="rounded p-1.5 text-[var(--muted)] hover:text-red-300" aria-label="Delete quiz">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {tab === "studio" && (
        <StudyStudioPanel
          bookId={book.id}
          bookTitle={book.title}
          documentId={book.documentId}
          pageCount={book.pageCount}
          onSavedToNotes={reload}
        />
      )}

      {linkModalOpen && (
        <LinkImagesModal
          book={book}
          allImages={allImages}
          linkedImageIds={linkedIds}
          onToggleLink={(imageId, shouldLink) => {
            if (shouldLink) lib.linkImageToBook(book.id, imageId);
            else lib.unlinkImageFromBook(book.id, imageId);
            reload();
          }}
          onClose={() => setLinkModalOpen(false)}
        />
      )}
    </div>
  );
}

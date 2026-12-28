"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Compass,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import {
  listFlashcards,
  listQuizAttempts,
  listQuizzes,
  type FlashcardRecord,
  type QuizAttemptRecord,
  type QuizRecord,
} from "@/lib/repositories/local/learning.local";
import type { BookRecord } from "@/lib/repositories/types";
import {
  buildLearningIntelligencePayload,
  computeRealLearningAnalytics,
} from "@/lib/learning-analytics";
import type {
  LearningIntelligenceInsufficientData,
  LearningIntelligenceResult,
} from "@/lib/learning-intelligence";

interface AnalyticsPageProps {
  onOpenLibrary?: () => void;
  onOpenFlashcards?: () => void;
  onOpenQuizzes?: () => void;
}

type PrismState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "insufficient"; data: LearningIntelligenceInsufficientData }
  | { status: "ready"; data: LearningIntelligenceResult }
  | { status: "error"; message: string };

export default function AnalyticsPage({
  onOpenLibrary,
  onOpenFlashcards,
  onOpenQuizzes,
}: AnalyticsPageProps) {
  const router = useRouter();
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardRecord[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [prismState, setPrismState] = useState<PrismState>({ status: "idle" });

  const lastFetchedSignatureRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  const loadLocalData = useCallback(() => {
    setBooks(new LocalLibraryRepository().listBooks());
    setQuizzes(listQuizzes());
    setAttempts(listQuizAttempts());
    setFlashcards(listFlashcards());
    setHydrated(true);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      loadLocalData();
    });
  }, [loadLocalData]);

  const analytics = useMemo(
    () => computeRealLearningAnalytics({ books, quizzes, attempts, flashcards }),
    [books, quizzes, attempts, flashcards],
  );

  const fetchPrismIntelligence = useCallback(
    async (force = false) => {
      if (!hydrated) return;
      if (!force && lastFetchedSignatureRef.current === analytics.dataSignature) {
        return;
      }
      if (inFlightRef.current) return;

      if (attempts.length === 0 && flashcards.length === 0) {
        lastFetchedSignatureRef.current = analytics.dataSignature;
        setPrismState({
          status: "insufficient",
          data: {
            ok: true,
            sufficientData: false,
            message:
              books.length === 0
                ? "Upload a book, generate flashcards, or take a quiz to unlock Sarvam Prism Learning Intelligence."
                : "Complete at least one quiz or create flashcards to generate Learning Intelligence.",
            summary: {
              totalBooks: analytics.totalBooks,
              totalQuizzes: analytics.totalQuizzes,
              totalAttempts: analytics.totalAttempts,
              totalFlashcards: analytics.totalFlashcards,
              averageAccuracyPercent: analytics.averageAccuracyPercent,
              masteredFlashcards: analytics.masteredFlashcards,
              learningFlashcards: analytics.learningFlashcards,
              newFlashcards: analytics.newFlashcards,
              weakArea: null,
            },
          },
        });
        return;
      }

      inFlightRef.current = true;
      setPrismState({ status: "loading" });

      try {
        const payload = buildLearningIntelligencePayload({
          books,
          quizzes,
          attempts,
          flashcards,
        });
        const res = await fetch("/api/learning/intelligence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();

        if (!res.ok || !json.ok) {
          setPrismState({
            status: "error",
            message:
              json?.error ||
              `Learning Intelligence request failed (${res.status}).`,
          });
          return;
        }

        lastFetchedSignatureRef.current = analytics.dataSignature;
        if (json.sufficientData === false) {
          setPrismState({ status: "insufficient", data: json });
        } else {
          setPrismState({ status: "ready", data: json });
        }
      } catch {
        setPrismState({
          status: "error",
          message: "Could not reach Learning Intelligence service.",
        });
      } finally {
        inFlightRef.current = false;
      }
    },
    [hydrated, analytics, books, quizzes, attempts, flashcards],
  );

  useEffect(() => {
    if (hydrated) {
      queueMicrotask(() => {
        void fetchPrismIntelligence(false);
      });
    }
  }, [hydrated, fetchPrismIntelligence]);

  const navigateLibrary = () => {
    if (onOpenLibrary) onOpenLibrary();
    else router.push("/library");
  };

  const navigateFlashcards = () => {
    if (onOpenFlashcards) onOpenFlashcards();
    else router.push("/dashboard");
  };

  const navigateQuizzes = () => {
    if (onOpenQuizzes) onOpenQuizzes();
    else router.push("/dashboard");
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-[1300px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-orange-400">
              <BarChart3 size={14} /> LEARNING ANALYTICS &amp; PRISM INTELLIGENCE
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">
              Progress &amp; Analytics
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Real-time metrics from your library, quizzes, and flashcards,
              paired with Sarvam Prism readiness analysis.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={navigateLibrary}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--foreground)]/85 transition hover:border-orange-500/40 hover:text-[var(--foreground)]"
            >
              Open Library
            </button>
            <button
              type="button"
              onClick={navigateFlashcards}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--foreground)]/85 transition hover:border-orange-500/40 hover:text-[var(--foreground)]"
            >
              Flashcards
            </button>
            <button
              type="button"
              onClick={navigateQuizzes}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--foreground)]/85 transition hover:border-orange-500/40 hover:text-[var(--foreground)]"
            >
              Quizzes
            </button>
          </div>
        </div>

        {/* Overview Cards */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-white/15">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--muted)]">Total Books</span>
              <BookOpen size={17} className="text-orange-400" />
            </div>
            <p className="mt-3 tabular-nums text-2xl font-semibold" data-testid="metric-books">
              {hydrated ? analytics.totalBooks : <span className="inline-block h-7 w-12 animate-pulse rounded-md bg-[var(--surface-elevated)]" />}
            </p>
            <p className="mt-1 tabular-nums text-[11px] text-[var(--muted)]">
              {analytics.totalQuizzes} quiz{analytics.totalQuizzes === 1 ? "" : "zes"} created
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-white/15">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--muted)]">Quiz Attempts</span>
              <Brain size={17} className="text-blue-400" />
            </div>
            <p className="mt-3 tabular-nums text-2xl font-semibold" data-testid="metric-attempts">
              {hydrated ? analytics.totalAttempts : <span className="inline-block h-7 w-12 animate-pulse rounded-md bg-[var(--surface-elevated)]" />}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {analytics.totalAttempts === 0
                ? "No attempts recorded yet"
                : "Completed assessments"}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-white/15">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--muted)]">Average Accuracy</span>
              <Target size={17} className="text-emerald-400" />
            </div>
            <p className="mt-3 tabular-nums text-2xl font-semibold" data-testid="metric-accuracy">
              {!hydrated ? (
                <span className="inline-block h-7 w-16 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
              ) : analytics.averageAccuracyPercent !== null ? (
                `${analytics.averageAccuracyPercent}%`
              ) : (
                "—"
              )}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {analytics.averageAccuracyPercent !== null
                ? "Across all quiz attempts"
                : "Take a quiz to measure accuracy"}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-white/15">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--muted)]">Flashcards Mastered</span>
              <Layers size={17} className="text-amber-400" />
            </div>
            <p className="mt-3 tabular-nums text-2xl font-semibold" data-testid="metric-flashcards">
              {hydrated ? (
                `${analytics.masteredFlashcards} / ${analytics.totalFlashcards}`
              ) : (
                <span className="inline-block h-7 w-20 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
              )}
            </p>
            <p className="mt-1 tabular-nums text-[11px] text-[var(--muted)]">
              {analytics.learningFlashcards} learning · {analytics.newFlashcards} new
            </p>
          </div>
        </div>

        {/* Sarvam Prism Intelligence */}
        <div
          className="mt-6 rounded-2xl border border-orange-500/20 bg-[var(--surface)] p-5 sm:p-6"
          data-testid="prism-intelligence-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles size={17} className="text-orange-400" />
              <h2 className="text-base font-medium">
                Sarvam Prism Learning Intelligence
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void fetchPrismIntelligence(true)}
              disabled={prismState.status === "loading"}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs text-[var(--foreground)]/85 transition hover:bg-[var(--surface-elevated)] disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                className={prismState.status === "loading" ? "animate-spin" : ""}
              />
              Refresh
            </button>
          </div>

          {prismState.status === "loading" && (
            <div className="mt-4 space-y-2.5" aria-busy="true">
              <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                <Loader2 size={14} className="animate-spin text-orange-400" />
                Analyzing your learning readiness with Sarvam Prism...
              </div>
              <div className="h-4 w-5/6 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
              <div className="h-4 w-2/3 animate-pulse rounded-md bg-[var(--surface-elevated)]" />
            </div>
          )}

          {prismState.status === "insufficient" && (
            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-sm text-[var(--muted)]">
              {prismState.data.message}
            </div>
          )}

          {prismState.status === "error" && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <div>
                <p>{prismState.message}</p>
                <p className="mt-1 text-xs text-red-300/80">
                  Local analytics above remain accurate and available.
                </p>
              </div>
            </div>
          )}

          {prismState.status === "ready" && (
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                <p className="text-xs text-[var(--muted)]">Readiness Level</p>
                <p className="mt-2 text-lg font-semibold text-orange-700 dark:text-orange-300">
                  {prismState.data.readiness.label} (
                  {prismState.data.readiness.score}/4)
                </p>
                {prismState.data.readiness.confidence !== null && (
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Confidence:{" "}
                    {Math.round(prismState.data.readiness.confidence * 100)}%
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                <p className="text-xs text-[var(--muted)]">Recommended Next Action</p>
                <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                  {prismState.data.nextAction.label}
                </p>
                {prismState.data.nextAction.confidence !== null && (
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Confidence:{" "}
                    {Math.round(prismState.data.nextAction.confidence * 100)}%
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                <p className="text-xs text-[var(--muted)]">Priority Revision Area</p>
                {prismState.data.revisionPriority ? (
                  <>
                    <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-300">
                      {prismState.data.revisionPriority.label}
                    </p>
                    {prismState.data.revisionPriority.confidence !== null && (
                      <p className="mt-1 text-[11px] text-[var(--muted)]">
                        Confidence:{" "}
                        {Math.round(
                          prismState.data.revisionPriority.confidence * 100,
                        )}
                        %
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    {prismState.data.summary.weakArea
                      ? `${prismState.data.summary.weakArea.bookTitle ?? "Current book"} — ${prismState.data.summary.weakArea.reason}`
                      : "No specific weak area flagged."}
                  </p>
                )}
                {prismState.data.summary.weakArea?.sourcePage && (
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Source reference: Page{" "}
                    {prismState.data.summary.weakArea.sourcePage}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Book Performance & Flashcard Mastery */}
        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-medium">Book Performance</h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Per-book quiz accuracy and flashcard progress.
                </p>
              </div>
              <Compass size={16} className="text-[var(--muted)]" />
            </div>

            {analytics.bookPerformance.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
                No books in your library yet. Upload a PDF to start tracking
                book-level progress.
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {analytics.bookPerformance.map((bp) => (
                  <div
                    key={bp.bookId}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        {bp.bookTitle}
                      </p>
                      <span className="text-xs text-[var(--muted)]">
                        {bp.averageAccuracyPercent !== null
                          ? `${bp.averageAccuracyPercent}% accuracy`
                          : "No quiz attempts"}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-[var(--muted)]">
                      <span>{bp.quizCount} quizzes</span>
                      <span>{bp.attemptCount} attempts</span>
                      <span>
                        {bp.masteredFlashcards}/{bp.flashcardCount} flashcards
                        mastered
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <h2 className="text-base font-medium">Flashcard Mastery</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Breakdown across your {analytics.totalFlashcards} flashcards.
              </p>

              <div className="mt-5 space-y-4">
                {[
                  {
                    label: "Mastered",
                    count: analytics.masteredFlashcards,
                    color: "bg-emerald-500",
                  },
                  {
                    label: "Learning",
                    count: analytics.learningFlashcards,
                    color: "bg-amber-500",
                  },
                  {
                    label: "New",
                    count: analytics.newFlashcards,
                    color: "bg-orange-500",
                  },
                ].map((row) => {
                  const pct =
                    analytics.totalFlashcards > 0
                      ? Math.round((row.count / analytics.totalFlashcards) * 100)
                      : 0;
                  return (
                    <div key={row.label}>
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="text-[var(--muted)]">{row.label}</span>
                        <span className="text-[var(--foreground)]/85">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {analytics.recentActivity.length > 0 && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                <h2 className="text-base font-medium">Recent Activity</h2>
                <div className="mt-4 space-y-3">
                  {analytics.recentActivity.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-start gap-2.5 rounded-lg bg-[var(--surface-elevated)] p-3 text-xs"
                    >
                      <CheckCircle2
                        size={14}
                        className="mt-0.5 shrink-0 text-orange-400"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[var(--foreground)]">
                          {act.title}
                        </p>
                        <p className="text-[var(--muted)]">{act.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

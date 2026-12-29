"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Brain,
  Clock3,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Trophy,
  RotateCcw,
  FileText,
  Sparkles,
  Loader2,
} from "lucide-react";
import { getLibraryRepository } from "@/lib/repositories";
import type { BookRecord } from "@/lib/repositories/types";
import {
  addQuiz,
  listQuizAttempts,
  listQuizzes,
  recordQuizAttempt,
  type QuizAttemptRecord,
  type QuizDifficulty,
  type QuizQuestion,
  type QuizRecord,
} from "@/lib/repositories/local/learning.local";
import { generateBookLearningMaterial } from "@/lib/learning-client";
import { getLanguagePreferences } from "@/lib/language-preferences";
import ModuleLanguageBar from "@/components/language/ModuleLanguageBar";

function isCorrectAnswer(q: QuizQuestion, given: string | undefined): boolean {
  if (!given) return false;
  return given.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
}

export default function QuizzesPage() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [savedQuizzes, setSavedQuizzes] = useState<QuizRecord[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);

  const [stage, setStage] = useState<"setup" | "active" | "result">("setup");
  const [selectedBookId, setSelectedBookId] = useState<string>("");
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("medium");
  const [count, setCount] = useState<number>(5);
  const [fromPage, setFromPage] = useState<string>("");
  const [toPage, setToPage] = useState<string>("");
  const [lang, setLang] = useState(() => {
    const p = getLanguagePreferences();
    return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage;
  });

  const [busyGen, setBusyGen] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [activeQuiz, setActiveQuiz] = useState<QuizRecord | null>(null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const reload = useCallback(() => {
    const libBooks = getLibraryRepository().listBooks();
    setBooks(libBooks);
    setSavedQuizzes(listQuizzes());
    setAttempts(listQuizAttempts());
    if (libBooks.length > 0 && !selectedBookId) {
      setSelectedBookId(libBooks[0].id);
    }
  }, [selectedBookId]);

  useEffect(() => {
    queueMicrotask(() => reload());
  }, [reload]);

  const questions = useMemo(() => activeQuiz?.questions ?? [], [activeQuiz]);
  const q = questions[current];

  const score = useMemo(
    () => questions.filter((qq) => isCorrectAnswer(qq, answers[qq.id])).length,
    [questions, answers]
  );
  const percent = Math.round((score / Math.max(questions.length, 1)) * 100);

  const quizStats = useMemo(() => {
    if (attempts.length === 0) {
      return { avg: 0, totalTaken: 0 };
    }
    const sumPct = attempts.reduce(
      (acc, a) => acc + (a.total > 0 ? Math.round((a.score / a.total) * 100) : 0),
      0
    );
    return {
      avg: Math.round(sumPct / attempts.length),
      totalTaken: attempts.length,
    };
  }, [attempts]);

  const quizTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const qz of savedQuizzes) {
      map.set(qz.id, qz.title);
    }
    return map;
  }, [savedQuizzes]);

  const sortedAttempts = useMemo(
    () =>
      [...attempts].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [attempts]
  );

  const launchQuiz = (quiz: QuizRecord) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setCurrent(0);
    setStage("active");
  };

  const handleGenerateAndStart = async () => {
    const book = books.find((b) => b.id === selectedBookId);
    if (!book || busyGen) return;
    setBusyGen(true);
    setGenError(null);
    try {
      const result = await generateBookLearningMaterial(book, {
        mode: "quiz",
        language: lang,
        difficulty,
        count,
        fromPage: fromPage.trim() || undefined,
        toPage: toPage.trim() || undefined,
      });
      const rawQuestions = Array.isArray(result.questions) ? result.questions : [];
      if (rawQuestions.length === 0) {
        setGenError("No valid quiz questions were returned. Please try again.");
        return;
      }
      const created = addQuiz({
        bookId: book.id,
        title: `${book.title} — ${difficulty.charAt(0).toUpperCase() + difficulty.slice(1)} Quiz`,
        difficulty,
        questions: rawQuestions,
      });
      reload();
      launchQuiz(created);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Failed to generate quiz.");
    } finally {
      setBusyGen(false);
    }
  };

  const submit = () => {
    if (activeQuiz) {
      recordQuizAttempt({
        quizId: activeQuiz.id,
        bookId: activeQuiz.bookId,
        score,
        total: questions.length,
        answers,
      });
      reload();
    }
    setStage("result");
  };

  const restart = () => {
    setStage("setup");
    setAnswers({});
    setCurrent(0);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-[1250px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-orange-600 dark:text-orange-400">
              <Brain size={14} /> TEST YOUR KNOWLEDGE
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">Quizzes</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Generate page-cited quizzes directly from your uploaded books with Sarvam 105B.
            </p>
          </div>
        </div>

        {stage === "setup" && (
          <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h2 className="text-lg font-semibold">Generate a book quiz</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Choose an uploaded book, difficulty, and number of questions.
              </p>

              {books.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-[var(--border)] p-6 text-center">
                  <FileText size={28} className="mx-auto text-[var(--muted)]/80" />
                  <p className="mt-3 text-sm text-[var(--foreground)]/85">No books in My Library yet</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Upload a PDF book first to generate real, page-cited quizzes.
                  </p>
                  <Link
                    href="/library"
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-orange-500"
                  >
                    Go to My Library
                  </Link>
                </div>
              ) : (
                <>
                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    <label className="block sm:col-span-2">
                      <span className="mb-2 block text-xs text-[var(--muted)]">Book source</span>
                      <select
                        value={selectedBookId}
                        onChange={(e) => setSelectedBookId(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none"
                      >
                        {books.map((b) => (
                          <option key={b.id} value={b.id} className="bg-[var(--surface)]">
                            {b.title} ({b.pageCount ?? "?"} pages)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-xs text-[var(--muted)]">Difficulty</span>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none"
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-xs text-[var(--muted)]">Number of questions</span>
                      <select
                        value={count}
                        onChange={(e) => setCount(Number(e.target.value))}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none"
                      >
                        <option value={3}>3 questions</option>
                        <option value={5}>5 questions</option>
                        <option value={8}>8 questions</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-xs text-[var(--muted)]">From page (optional)</span>
                      <input
                        type="number"
                        min={1}
                        placeholder="1"
                        value={fromPage}
                        onChange={(e) => setFromPage(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-xs text-[var(--muted)]">To page (optional)</span>
                      <input
                        type="number"
                        min={1}
                        placeholder="All"
                        value={toPage}
                        onChange={(e) => setToPage(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none"
                      />
                    </label>
                  </div>

                  <div className="mt-4">
                    <ModuleLanguageBar
                      value={lang}
                      onChange={setLang}
                      label="Quiz language"
                      note="Sarvam 105B generates questions and explanations in this language."
                    />
                  </div>

                  {genError && (
                    <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-200">
                      {genError}
                    </div>
                  )}

                  <button
                    onClick={handleGenerateAndStart}
                    disabled={busyGen || !selectedBookId}
                    className="mt-6 flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-medium text-white hover:bg-orange-500 disabled:opacity-50"
                  >
                    {busyGen ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                    {busyGen ? "Generating quiz with Sarvam 105B..." : "Generate & Start quiz"}
                  </button>
                </>
              )}
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-sm font-medium">Saved book quizzes</h3>
                {savedQuizzes.length === 0 ? (
                  <p className="mt-3 text-xs text-[var(--muted)]">No quizzes generated yet.</p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {savedQuizzes.slice(0, 6).map((qz) => (
                      <button
                        key={qz.id}
                        onClick={() => launchQuiz(qz)}
                        className="flex w-full items-center justify-between rounded-xl bg-[var(--surface-elevated)] p-3 text-left transition hover:bg-[var(--surface-elevated)]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 text-orange-700 dark:text-orange-300">
                            <FileText size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm text-[var(--foreground)]">{qz.title}</p>
                            <p className="text-[11px] text-[var(--muted)]">{qz.questions.length} questions</p>
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 text-xs font-medium text-orange-700 dark:text-orange-300">Start</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-sm font-medium">Your quiz stats</h3>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[var(--surface-elevated)] p-3">
                    <p className="text-[11px] text-[var(--muted)]">Average score</p>
                    <p className="mt-1 text-xl font-semibold">
                      {quizStats.totalTaken > 0 ? `${quizStats.avg}%` : "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-elevated)] p-3">
                    <p className="text-[11px] text-[var(--muted)]">Quizzes taken</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{quizStats.totalTaken}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-sm font-medium">Recent quiz attempts</h3>
                {sortedAttempts.length === 0 ? (
                  <p className="mt-3 text-xs text-[var(--muted)]">No quiz attempts recorded yet.</p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {sortedAttempts.slice(0, 8).map((attempt) => {
                      const pct =
                        attempt.total > 0
                          ? Math.round((attempt.score / attempt.total) * 100)
                          : 0;
                      const title = quizTitleById.get(attempt.quizId) || "Book quiz";
                      const dateLabel = new Date(attempt.createdAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      });
                      return (
                        <div
                          key={attempt.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-[var(--foreground)]">{title}</p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-[var(--muted)]">
                              {dateLabel}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="text-xs font-semibold text-orange-700 dark:text-orange-300">{pct}%</p>
                            <p className="text-[11px] text-[var(--muted)]">
                              {attempt.score}/{attempt.total}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {stage === "active" && q && activeQuiz && (
          <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-orange-600 dark:text-orange-400">
                    {activeQuiz.title} · {activeQuiz.difficulty}
                    {q.sourcePage ? ` · Page ${q.sourcePage}` : ""}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold">
                    Question {current + 1} of {questions.length}
                  </h2>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--foreground)]/85">
                  <Clock3 size={14} className="text-orange-600 dark:text-orange-400" />
                  {q.type.replace("_", " ").toUpperCase()}
                </div>
              </div>

              <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                <div
                  className="h-full rounded-full bg-orange-500 transition-all"
                  style={{ width: `${((current + 1) / questions.length) * 100}%` }}
                />
              </div>

              <p className="mt-8 text-xl leading-9 text-[var(--foreground)]">{q.question}</p>

              {q.type === "short_answer" || !q.options || q.options.length === 0 ? (
                <div className="mt-6">
                  <input
                    type="text"
                    value={answers[q.id] || ""}
                    onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    placeholder="Type your answer..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--foreground)] outline-none focus:border-orange-500/50"
                  />
                </div>
              ) : (
                <div className="mt-6 space-y-3">
                  {q.options.map((opt, i) => {
                    const selected = answers[q.id] === opt;
                    return (
                      <button
                        key={i}
                        onClick={() => setAnswers((a) => ({ ...a, [q.id]: opt }))}
                        className={`flex w-full items-center gap-3 rounded-xl border px-4 py-4 text-left text-sm transition ${
                          selected
                            ? "border-orange-500/60 bg-orange-500/12 text-orange-950 dark:text-orange-100"
                            : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]/90 hover:border-orange-500/35"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${
                            selected ? "border-orange-400 bg-orange-500 text-white" : "border-[var(--border)] text-[var(--muted)]"
                          }`}
                        >
                          {String.fromCharCode(65 + i)}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-8 flex items-center justify-between">
                <button
                  onClick={() => setCurrent((c) => Math.max(0, c - 1))}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                >
                  <ChevronLeft size={16} /> Previous
                </button>
                {current < questions.length - 1 ? (
                  <button
                    onClick={() => setCurrent((c) => Math.min(questions.length - 1, c + 1))}
                    className="flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-orange-500"
                  >
                    Next <ChevronRight size={16} />
                  </button>
                ) : (
                  <button
                    onClick={submit}
                    className="rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-orange-500"
                  >
                    Submit quiz
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="text-sm font-medium">Questions</h3>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {questions.map((qq, i) => {
                  const answered = Boolean(answers[qq.id]?.trim());
                  const active = i === current;
                  return (
                    <button
                      key={qq.id}
                      onClick={() => setCurrent(i)}
                      className={`h-9 rounded-lg text-xs font-medium ${
                        active
                          ? "bg-orange-600 text-white"
                          : answered
                            ? "bg-orange-500/20 text-orange-700 dark:text-orange-300"
                            : "bg-[var(--surface-elevated)] text-[var(--muted)] hover:bg-[var(--surface-elevated)]"
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <p className="mt-4 text-[11px] text-[var(--muted)]">
                {Object.values(answers).filter((v) => v?.trim()).length}/{questions.length} answered
              </p>
              <button
                onClick={submit}
                className="mt-6 w-full rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
              >
                Submit quiz
              </button>
            </div>
          </div>
        )}

        {stage === "result" && activeQuiz && (
          <div className="mt-8 space-y-6">
            <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-700 dark:text-orange-300">
                  <Trophy size={30} />
                </div>
                <h2 className="mt-4 text-2xl font-semibold">Quiz complete</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">{activeQuiz.title}</p>
                <p className="mt-6 text-5xl font-semibold text-orange-700 dark:text-orange-300">{percent}%</p>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {score} out of {questions.length} correct
                </p>
                <div className="mt-6 grid grid-cols-2 gap-3 text-left">
                  <div className="rounded-xl bg-[var(--surface-elevated)] p-3">
                    <p className="text-[11px] text-[var(--muted)]">Correct</p>
                    <p className="mt-1 text-lg font-semibold text-emerald-600 dark:text-emerald-400">{score}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-elevated)] p-3">
                    <p className="text-[11px] text-[var(--muted)]">Incorrect</p>
                    <p className="mt-1 text-lg font-semibold text-red-600 dark:text-red-400">{questions.length - score}</p>
                  </div>
                </div>
                <button
                  onClick={restart}
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-medium text-white hover:bg-orange-500"
                >
                  <RotateCcw size={16} /> Back to quizzes
                </button>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
                <h3 className="text-base font-medium">Answer review</h3>
                <div className="mt-4 space-y-4">
                  {questions.map((qq, i) => {
                    const user = answers[qq.id];
                    const correct = isCorrectAnswer(qq, user);
                    return (
                      <div key={qq.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                        <div className="flex items-start gap-3">
                          {correct ? (
                            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <XCircle size={18} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
                          )}
                          <div>
                            <p className="text-sm text-[var(--foreground)]">
                              {i + 1}. {qq.question}
                              {qq.sourcePage ? (
                                <span className="ml-2 rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] text-orange-700 dark:text-orange-300">
                                  Page {qq.sourcePage}
                                </span>
                              ) : null}
                            </p>
                            <p className="mt-2 text-xs text-[var(--muted)]">
                              Your answer:{" "}
                              <span className={correct ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                                {user?.trim() ? user : "Not answered"}
                              </span>
                            </p>
                            {!correct && (
                              <p className="mt-1 text-xs text-[var(--muted)]">
                                Correct answer: <span className="text-emerald-600 dark:text-emerald-400">{qq.correctAnswer}</span>
                              </p>
                            )}
                            {qq.explanation && (
                              <p className="mt-2 text-xs leading-6 text-[var(--muted)]">{qq.explanation}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

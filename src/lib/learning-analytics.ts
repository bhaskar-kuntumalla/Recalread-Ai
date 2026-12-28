import type { BookRecord } from "@/lib/repositories/types";
import type {
  FlashcardRecord,
  QuizAttemptRecord,
  QuizRecord,
} from "@/lib/repositories/local/learning.local";
import type { LearningIntelligenceRequestBody } from "@/lib/learning-intelligence";

export interface BookPerformanceItem {
  bookId: string;
  bookTitle: string;
  quizCount: number;
  attemptCount: number;
  averageAccuracyPercent: number | null;
  flashcardCount: number;
  masteredFlashcards: number;
}

export interface RecentActivityItem {
  id: string;
  kind: "quiz_attempt" | "quiz_created" | "flashcard_created";
  title: string;
  detail: string;
  timestamp: string;
}

export interface ComputedLearningAnalytics {
  totalBooks: number;
  totalQuizzes: number;
  totalAttempts: number;
  averageAccuracyPercent: number | null;
  totalFlashcards: number;
  newFlashcards: number;
  learningFlashcards: number;
  masteredFlashcards: number;
  bookPerformance: BookPerformanceItem[];
  recentActivity: RecentActivityItem[];
  dataSignature: string;
}

export function computeRealLearningAnalytics(input: {
  books: BookRecord[];
  quizzes: QuizRecord[];
  attempts: QuizAttemptRecord[];
  flashcards: FlashcardRecord[];
}): ComputedLearningAnalytics {
  const { books, quizzes, attempts, flashcards } = input;

  const bookMap = new Map<string, BookRecord>();
  for (const b of books) {
    bookMap.set(b.id, b);
  }

  const quizMap = new Map<string, QuizRecord>();
  for (const q of quizzes) {
    quizMap.set(q.id, q);
  }

  let totalScore = 0;
  let totalQuestions = 0;
  for (const a of attempts) {
    totalScore += a.score;
    totalQuestions += a.total;
  }

  const averageAccuracyPercent =
    totalQuestions > 0 ? Math.round((totalScore / totalQuestions) * 100) : null;

  let newFlashcards = 0;
  let learningFlashcards = 0;
  let masteredFlashcards = 0;
  for (const f of flashcards) {
    if (f.mastery === "mastered") masteredFlashcards++;
    else if (f.mastery === "learning") learningFlashcards++;
    else newFlashcards++;
  }

  const bookPerfMap = new Map<
    string,
    {
      bookId: string;
      bookTitle: string;
      quizCount: number;
      attemptCount: number;
      scoreSum: number;
      totalSum: number;
      flashcardCount: number;
      masteredFlashcards: number;
    }
  >();

  for (const b of books) {
    bookPerfMap.set(b.id, {
      bookId: b.id,
      bookTitle: b.title,
      quizCount: 0,
      attemptCount: 0,
      scoreSum: 0,
      totalSum: 0,
      flashcardCount: 0,
      masteredFlashcards: 0,
    });
  }

  for (const q of quizzes) {
    if (!q.bookId) continue;
    const entry = bookPerfMap.get(q.bookId);
    if (entry) entry.quizCount += 1;
  }

  for (const a of attempts) {
    const resolvedBookId = a.bookId ?? quizMap.get(a.quizId)?.bookId ?? null;
    if (!resolvedBookId) continue;
    const entry = bookPerfMap.get(resolvedBookId);
    if (entry) {
      entry.attemptCount += 1;
      entry.scoreSum += a.score;
      entry.totalSum += a.total;
    }
  }

  for (const f of flashcards) {
    if (!f.bookId) continue;
    const entry = bookPerfMap.get(f.bookId);
    if (entry) {
      entry.flashcardCount += 1;
      if (f.mastery === "mastered") entry.masteredFlashcards += 1;
    }
  }

  const bookPerformance: BookPerformanceItem[] = Array.from(
    bookPerfMap.values(),
  ).map((entry) => ({
    bookId: entry.bookId,
    bookTitle: entry.bookTitle,
    quizCount: entry.quizCount,
    attemptCount: entry.attemptCount,
    averageAccuracyPercent:
      entry.totalSum > 0
        ? Math.round((entry.scoreSum / entry.totalSum) * 100)
        : null,
    flashcardCount: entry.flashcardCount,
    masteredFlashcards: entry.masteredFlashcards,
  }));

  const recentActivity: RecentActivityItem[] = [];
  for (const a of attempts) {
    if (!a.createdAt) continue;
    const quiz = quizMap.get(a.quizId);
    const pct = a.total > 0 ? Math.round((a.score / a.total) * 100) : 0;
    recentActivity.push({
      id: `attempt-${a.id}`,
      kind: "quiz_attempt",
      title: quiz?.title ?? "Quiz Attempt",
      detail: `Scored ${a.score}/${a.total} (${pct}%)`,
      timestamp: a.createdAt,
    });
  }
  for (const q of quizzes) {
    if (!q.createdAt) continue;
    recentActivity.push({
      id: `quiz-${q.id}`,
      kind: "quiz_created",
      title: q.title,
      detail: `Created ${q.difficulty} quiz (${q.questions.length} questions)`,
      timestamp: q.createdAt,
    });
  }
  for (const f of flashcards) {
    if (!f.createdAt) continue;
    const bookTitle = f.bookId ? bookMap.get(f.bookId)?.title : null;
    recentActivity.push({
      id: `card-${f.id}`,
      kind: "flashcard_created",
      title: (f.question ?? "Flashcard").slice(0, 60),
      detail: bookTitle ? `Flashcard (${bookTitle})` : `Flashcard (${f.mastery})`,
      timestamp: f.createdAt,
    });
  }

  recentActivity.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const dataSignature = JSON.stringify({
    b: books.map((x) => x.id),
    q: quizzes.map((x) => x.id),
    a: attempts.map((x) => `${x.id}:${x.score}/${x.total}`),
    f: flashcards.map((x) => `${x.id}:${x.mastery}`),
  });

  return {
    totalBooks: books.length,
    totalQuizzes: quizzes.length,
    totalAttempts: attempts.length,
    averageAccuracyPercent,
    totalFlashcards: flashcards.length,
    newFlashcards,
    learningFlashcards,
    masteredFlashcards,
    bookPerformance,
    recentActivity: recentActivity.slice(0, 8),
    dataSignature,
  };
}

export function buildLearningIntelligencePayload(input: {
  books: BookRecord[];
  quizzes: QuizRecord[];
  attempts: QuizAttemptRecord[];
  flashcards: FlashcardRecord[];
}): LearningIntelligenceRequestBody {
  return {
    books: input.books.slice(0, 25).map((b) => ({
      id: b.id,
      title: b.title.slice(0, 500),
      fileName: b.fileName,
      pageCount: b.pageCount ?? null,
    })),
    quizzes: input.quizzes.slice(0, 30),
    attempts: input.attempts.slice(-50),
    flashcards: input.flashcards.slice(0, 100),
  };
}

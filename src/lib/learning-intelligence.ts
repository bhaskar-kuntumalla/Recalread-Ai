import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  callSarvamPrism,
  type PrismCallResult,
  type PrismQuestion,
  type PrismQuestionContent,
  type PrismResponse,
} from "@/lib/sarvam-prism";
import type {
  FlashcardMastery,
  FlashcardRecord,
  QuizAttemptRecord,
  QuizDifficulty,
  QuizRecord,
} from "@/lib/repositories/local/learning.local";

export const MAX_LEARNING_INTELLIGENCE_BODY_BYTES = 128 * 1024;
export const MAX_BOOKS_COUNT = 25;
export const MAX_QUIZZES_COUNT = 30;
export const MAX_ATTEMPTS_COUNT = 50;
export const MAX_FLASHCARDS_COUNT = 100;
export const MAX_QUESTIONS_PER_QUIZ = 30;
export const MAX_STRING_LENGTH = 500;
export const MAX_ID_LENGTH = 120;

const VALID_MASTERY: ReadonlySet<FlashcardMastery> = new Set([
  "new",
  "learning",
  "mastered",
]);

const VALID_DIFFICULTY: ReadonlySet<QuizDifficulty> = new Set([
  "easy",
  "medium",
  "hard",
]);

export interface LearningIntelligenceBookInput {
  id: string;
  title: string;
  fileName?: string;
  pageCount?: number | null;
}

export interface LearningIntelligenceRequestBody {
  books: LearningIntelligenceBookInput[];
  quizzes: QuizRecord[];
  attempts: QuizAttemptRecord[];
  flashcards: FlashcardRecord[];
}

export interface LearningIntelligenceSummary {
  totalBooks: number;
  totalQuizzes: number;
  totalAttempts: number;
  totalFlashcards: number;
  averageAccuracyPercent: number | null;
  masteredFlashcards: number;
  learningFlashcards: number;
  newFlashcards: number;
  weakArea: {
    bookId: string | null;
    bookTitle: string | null;
    sourcePage: number | null;
    missedCount: number;
    reason: string;
  } | null;
}

export type LearningActionId =
  | "review_flashcards"
  | "revisit_book_pages"
  | "practice_quiz"
  | "advance_difficulty";

export interface LearningIntelligenceResult {
  ok: true;
  sufficientData: true;
  summary: LearningIntelligenceSummary;
  readiness: {
    score: number;
    label: string;
    confidence: number | null;
  };
  nextAction: {
    action: LearningActionId;
    label: string;
    confidence: number | null;
  };
  revisionPriority: {
    targetId: string | null;
    label: string;
    confidence: number | null;
  } | null;
  model: string;
}

export interface LearningIntelligenceInsufficientData {
  ok: true;
  sufficientData: false;
  message: string;
  summary: LearningIntelligenceSummary;
}

export interface LearningIntelligenceError {
  ok: false;
  error: string;
  code: string;
}

export interface LearningIntelligenceDeps {
  callPrism?: (options: {
    state: PrismQuestionContent;
    questions: Record<string, PrismQuestion>;
  }) => Promise<PrismCallResult>;
  rateLimit?: (request: NextRequest) => Promise<NextResponse | null>;
}

const READINESS_CRITERIA = [
  "Not Ready: major knowledge gaps, low quiz accuracy (<50%) and minimal flashcard mastery.",
  "Developing: partial understanding, inconsistent quiz accuracy (50-69%) or many unmastered flashcards.",
  "Proficient: solid understanding, good quiz accuracy (70-84%) and steady flashcard mastery.",
  "Exam Ready: strong mastery, high quiz accuracy (>=85%) and most flashcards mastered.",
];

const NEXT_ACTION_CRITERIA: Record<LearningActionId, string> = {
  review_flashcards:
    "Review due or unmastered flashcards to strengthen recall.",
  revisit_book_pages:
    "Revisit specific weak book pages where quiz questions were missed.",
  practice_quiz:
    "Take a practice quiz to test comprehension and identify gaps.",
  advance_difficulty:
    "Move to harder difficulty or new material because current mastery is strong.",
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateShortString(
  value: unknown,
  field: string,
  maxLen: number,
  allowEmpty = false,
): string | null {
  if (typeof value !== "string") {
    return `${field} must be a string.`;
  }
  const trimmed = value.trim();
  if (!allowEmpty && trimmed.length === 0) {
    return `${field} must not be empty.`;
  }
  if (trimmed.length > maxLen) {
    return `${field} exceeds maximum length of ${maxLen}.`;
  }
  return null;
}

function validateOptionalPage(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 20000
  ) {
    return `${field} must be a positive integer or null.`;
  }
  return null;
}

export function validateLearningIntelligencePayload(
  raw: unknown,
):
  | { ok: true; data: LearningIntelligenceRequestBody }
  | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const { books, quizzes, attempts, flashcards } = raw;

  if (!Array.isArray(books)) {
    return { ok: false, error: "books must be an array." };
  }
  if (!Array.isArray(quizzes)) {
    return { ok: false, error: "quizzes must be an array." };
  }
  if (!Array.isArray(attempts)) {
    return { ok: false, error: "attempts must be an array." };
  }
  if (!Array.isArray(flashcards)) {
    return { ok: false, error: "flashcards must be an array." };
  }

  if (books.length > MAX_BOOKS_COUNT) {
    return {
      ok: false,
      error: `books exceeds maximum of ${MAX_BOOKS_COUNT} records.`,
    };
  }
  if (quizzes.length > MAX_QUIZZES_COUNT) {
    return {
      ok: false,
      error: `quizzes exceeds maximum of ${MAX_QUIZZES_COUNT} records.`,
    };
  }
  if (attempts.length > MAX_ATTEMPTS_COUNT) {
    return {
      ok: false,
      error: `attempts exceeds maximum of ${MAX_ATTEMPTS_COUNT} records.`,
    };
  }
  if (flashcards.length > MAX_FLASHCARDS_COUNT) {
    return {
      ok: false,
      error: `flashcards exceeds maximum of ${MAX_FLASHCARDS_COUNT} records.`,
    };
  }

  for (let i = 0; i < books.length; i++) {
    const b = books[i];
    if (!isPlainObject(b)) {
      return { ok: false, error: `books[${i}] must be an object.` };
    }
    const idErr = validateShortString(b.id, `books[${i}].id`, MAX_ID_LENGTH);
    if (idErr) return { ok: false, error: idErr };
    const titleErr = validateShortString(
      b.title,
      `books[${i}].title`,
      MAX_STRING_LENGTH,
    );
    if (titleErr) return { ok: false, error: titleErr };
    if (b.pageCount !== undefined) {
      const pageErr = validateOptionalPage(
        b.pageCount,
        `books[${i}].pageCount`,
      );
      if (pageErr) return { ok: false, error: pageErr };
    }
  }

  for (let i = 0; i < quizzes.length; i++) {
    const q = quizzes[i];
    if (!isPlainObject(q)) {
      return { ok: false, error: `quizzes[${i}] must be an object.` };
    }
    const idErr = validateShortString(q.id, `quizzes[${i}].id`, MAX_ID_LENGTH);
    if (idErr) return { ok: false, error: idErr };
    const titleErr = validateShortString(
      q.title,
      `quizzes[${i}].title`,
      MAX_STRING_LENGTH,
    );
    if (titleErr) return { ok: false, error: titleErr };
    if (!VALID_DIFFICULTY.has(q.difficulty as QuizDifficulty)) {
      return {
        ok: false,
        error: `quizzes[${i}].difficulty must be easy, medium, or hard.`,
      };
    }
    if (!Array.isArray(q.questions)) {
      return {
        ok: false,
        error: `quizzes[${i}].questions must be an array.`,
      };
    }
    if (q.questions.length > MAX_QUESTIONS_PER_QUIZ) {
      return {
        ok: false,
        error: `quizzes[${i}].questions exceeds maximum of ${MAX_QUESTIONS_PER_QUIZ}.`,
      };
    }
    for (let j = 0; j < q.questions.length; j++) {
      const qq = q.questions[j];
      if (!isPlainObject(qq)) {
        return {
          ok: false,
          error: `quizzes[${i}].questions[${j}] must be an object.`,
        };
      }
      const qidErr = validateShortString(
        qq.id,
        `quizzes[${i}].questions[${j}].id`,
        MAX_ID_LENGTH,
      );
      if (qidErr) return { ok: false, error: qidErr };
      const pageErr = validateOptionalPage(
        qq.sourcePage,
        `quizzes[${i}].questions[${j}].sourcePage`,
      );
      if (pageErr) return { ok: false, error: pageErr };
    }
  }

  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i];
    if (!isPlainObject(a)) {
      return { ok: false, error: `attempts[${i}] must be an object.` };
    }
    const idErr = validateShortString(
      a.id,
      `attempts[${i}].id`,
      MAX_ID_LENGTH,
    );
    if (idErr) return { ok: false, error: idErr };
    const qidErr = validateShortString(
      a.quizId,
      `attempts[${i}].quizId`,
      MAX_ID_LENGTH,
    );
    if (qidErr) return { ok: false, error: qidErr };
    if (
      typeof a.total !== "number" ||
      !Number.isInteger(a.total) ||
      a.total <= 0 ||
      a.total > MAX_QUESTIONS_PER_QUIZ
    ) {
      return {
        ok: false,
        error: `attempts[${i}].total must be a positive integer <= ${MAX_QUESTIONS_PER_QUIZ}.`,
      };
    }
    if (
      typeof a.score !== "number" ||
      !Number.isInteger(a.score) ||
      a.score < 0 ||
      a.score > a.total
    ) {
      return {
        ok: false,
        error: `attempts[${i}].score must be an integer between 0 and total.`,
      };
    }
    if (!isPlainObject(a.answers)) {
      return { ok: false, error: `attempts[${i}].answers must be an object.` };
    }
  }

  for (let i = 0; i < flashcards.length; i++) {
    const f = flashcards[i];
    if (!isPlainObject(f)) {
      return { ok: false, error: `flashcards[${i}] must be an object.` };
    }
    const idErr = validateShortString(
      f.id,
      `flashcards[${i}].id`,
      MAX_ID_LENGTH,
    );
    if (idErr) return { ok: false, error: idErr };
    if (!VALID_MASTERY.has(f.mastery as FlashcardMastery)) {
      return {
        ok: false,
        error: `flashcards[${i}].mastery must be new, learning, or mastered.`,
      };
    }
    const pageErr = validateOptionalPage(
      f.sourcePage,
      `flashcards[${i}].sourcePage`,
    );
    if (pageErr) return { ok: false, error: pageErr };
  }

  return {
    ok: true,
    data: {
      books: books as LearningIntelligenceBookInput[],
      quizzes: quizzes as QuizRecord[],
      attempts: attempts as QuizAttemptRecord[],
      flashcards: flashcards as FlashcardRecord[],
    },
  };
}

export function computeLearningSummary(
  data: LearningIntelligenceRequestBody,
): LearningIntelligenceSummary {
  const bookMap = new Map<string, LearningIntelligenceBookInput>();
  for (const b of data.books) {
    bookMap.set(b.id, b);
  }

  const quizMap = new Map<string, QuizRecord>();
  for (const q of data.quizzes) {
    quizMap.set(q.id, q);
  }

  let totalScore = 0;
  let totalQuestions = 0;

  const weaknessByKey = new Map<
    string,
    {
      bookId: string | null;
      sourcePage: number | null;
      missedCount: number;
    }
  >();

  for (const attempt of data.attempts) {
    totalScore += attempt.score;
    totalQuestions += attempt.total;

    const quiz = quizMap.get(attempt.quizId);
    if (!quiz) continue;

    for (const q of quiz.questions) {
      const userAnswer = attempt.answers[q.id];
      const normalizedUser =
        typeof userAnswer === "string" ? userAnswer.trim().toLowerCase() : "";
      const normalizedCorrect =
        typeof q.correctAnswer === "string"
          ? q.correctAnswer.trim().toLowerCase()
          : "";
      if (!normalizedUser || normalizedUser !== normalizedCorrect) {
        const bookId = attempt.bookId ?? quiz.bookId ?? null;
        const page = q.sourcePage ?? null;
        const key = `${bookId ?? "none"}::${page ?? "none"}`;
        const prev = weaknessByKey.get(key) ?? {
          bookId,
          sourcePage: page,
          missedCount: 0,
        };
        prev.missedCount += 1;
        weaknessByKey.set(key, prev);
      }
    }
  }

  let masteredFlashcards = 0;
  let learningFlashcards = 0;
  let newFlashcards = 0;
  for (const card of data.flashcards) {
    if (card.mastery === "mastered") masteredFlashcards++;
    else if (card.mastery === "learning") learningFlashcards++;
    else newFlashcards++;
  }

  let topWeak: {
    bookId: string | null;
    sourcePage: number | null;
    missedCount: number;
  } | null = null;
  for (const entry of weaknessByKey.values()) {
    if (!topWeak || entry.missedCount > topWeak.missedCount) {
      topWeak = entry;
    }
  }

  const weakArea = topWeak
    ? {
        bookId: topWeak.bookId,
        bookTitle: topWeak.bookId
          ? (bookMap.get(topWeak.bookId)?.title ?? null)
          : null,
        sourcePage: topWeak.sourcePage,
        missedCount: topWeak.missedCount,
        reason: topWeak.sourcePage
          ? `${topWeak.missedCount} missed quiz question(s) around page ${topWeak.sourcePage}`
          : `${topWeak.missedCount} missed quiz question(s)`,
      }
    : null;

  return {
    totalBooks: data.books.length,
    totalQuizzes: data.quizzes.length,
    totalAttempts: data.attempts.length,
    totalFlashcards: data.flashcards.length,
    averageAccuracyPercent:
      totalQuestions > 0 ? Math.round((totalScore / totalQuestions) * 100) : null,
    masteredFlashcards,
    learningFlashcards,
    newFlashcards,
    weakArea,
  };
}

function buildPrismPayload(
  data: LearningIntelligenceRequestBody,
  summary: LearningIntelligenceSummary,
): {
  state: PrismQuestionContent;
  questions: Record<string, PrismQuestion>;
  revisionTargets: Record<string, string>;
} {
  const bookMap = new Map<string, string>();
  for (const b of data.books) {
    bookMap.set(b.id, b.title);
  }

  const revisionTargets: Record<string, string> = {};
  for (const b of data.books) {
    revisionTargets[`book_${b.id}`] = `Revise "${b.title}"`;
  }
  if (Object.keys(revisionTargets).length === 1 && summary.weakArea?.sourcePage) {
    const onlyBookId = data.books[0]?.id ?? "general";
    revisionTargets[`page_${summary.weakArea.sourcePage}`] =
      `Focus on page ${summary.weakArea.sourcePage} of "${bookMap.get(onlyBookId) ?? "current book"}"`;
  }

  const recentAttempts = data.attempts.slice(-5).map((a) => ({
    quizId: a.quizId,
    bookId: a.bookId,
    accuracyPercent: Math.round((a.score / a.total) * 100),
    score: `${a.score}/${a.total}`,
  }));

  const stateText = [
    `Student Learning Snapshot:`,
    `- Books: ${summary.totalBooks}`,
    `- Quizzes: ${summary.totalQuizzes}, Attempts: ${summary.totalAttempts}`,
    `- Average Quiz Accuracy: ${summary.averageAccuracyPercent !== null ? `${summary.averageAccuracyPercent}%` : "No quiz attempts"}`,
    `- Flashcards: ${summary.totalFlashcards} total (${summary.masteredFlashcards} mastered, ${summary.learningFlashcards} learning, ${summary.newFlashcards} new)`,
    summary.weakArea
      ? `- Weakest Area: ${summary.weakArea.bookTitle ?? "General"} (${summary.weakArea.reason})`
      : `- Weakest Area: None identified`,
    recentAttempts.length > 0
      ? `- Recent Attempts: ${JSON.stringify(recentAttempts)}`
      : `- Recent Attempts: None`,
  ].join("\n");

  const questions: Record<string, PrismQuestion> = {
    readiness: {
      instructions: "Evaluate the student's overall readiness level.",
      type: "score",
      criteria: READINESS_CRITERIA,
    },
    next_action: {
      instructions: "Select the single best next learning action for the student.",
      type: "choice",
      criteria: NEXT_ACTION_CRITERIA,
    },
  };

  if (Object.keys(revisionTargets).length >= 2) {
    questions.revision_priority = {
      instructions: "Which book or section should the student prioritize revising next?",
      type: "choice",
      criteria: revisionTargets,
    };
  }

  return {
    state: [{ type: "text", text: stateText }],
    questions,
    revisionTargets,
  };
}

function parsePrismOutputs(
  prismData: PrismResponse,
  revisionTargets: Record<string, string>,
): Omit<LearningIntelligenceResult, "ok" | "sufficientData" | "summary"> | null {
  const answers = prismData.answers;
  if (!isPlainObject(answers)) return null;

  const readinessAns = answers.readiness;
  const nextActionAns = answers.next_action;
  if (
    !readinessAns ||
    readinessAns.type !== "score" ||
    !nextActionAns ||
    nextActionAns.type !== "choice"
  ) {
    return null;
  }

  const rawScore = Number(readinessAns.score);
  if (
    !Number.isFinite(rawScore) ||
    rawScore < 0 ||
    rawScore > READINESS_CRITERIA.length - 1
  ) {
    return null;
  }
  const scoreIndex = Math.min(
    READINESS_CRITERIA.length - 1,
    Math.max(0, Math.round(rawScore)),
  );
  const readinessLabel =
    READINESS_CRITERIA[scoreIndex]?.split(":")[0] ?? "Developing";

  const actionVal = String(nextActionAns.choice) as LearningActionId;
  if (!(actionVal in NEXT_ACTION_CRITERIA)) {
    return null;
  }

  let revisionPriority: LearningIntelligenceResult["revisionPriority"] = null;
  const revAns = answers.revision_priority;
  if (revAns && revAns.type === "choice") {
    const revKey = String(revAns.choice);
    if (revKey in revisionTargets) {
      revisionPriority = {
        targetId: revKey.startsWith("book_") ? revKey.slice(5) : revKey,
        label: revisionTargets[revKey],
        confidence:
          typeof revAns.confidence === "number" ? revAns.confidence : null,
      };
    }
  }

  return {
    readiness: {
      score: scoreIndex + 1,
      label: readinessLabel,
      confidence:
        typeof readinessAns.confidence === "number"
          ? readinessAns.confidence
          : null,
    },
    nextAction: {
      action: actionVal,
      label: NEXT_ACTION_CRITERIA[actionVal],
      confidence:
        typeof nextActionAns.confidence === "number"
          ? nextActionAns.confidence
          : null,
    },
    revisionPriority,
    model: prismData.model || "sarvam-prism",
  };
}

export async function processLearningIntelligenceRequest(
  request: NextRequest,
  deps: LearningIntelligenceDeps = {},
): Promise<NextResponse> {
  const rateLimitFn =
    deps.rateLimit ?? ((req: NextRequest) => enforceRateLimit(req, "ai"));
  const rateLimited = await rateLimitFn(request);
  if (rateLimited) {
    return rateLimited;
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to read request body.", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_LEARNING_INTELLIGENCE_BODY_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: `Request body exceeds maximum size of ${MAX_LEARNING_INTELLIGENCE_BODY_BYTES} bytes.`,
        code: "PAYLOAD_TOO_LARGE",
      },
      { status: 413 },
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Malformed JSON request body.", code: "INVALID_JSON" },
      { status: 400 },
    );
  }

  const validation = validateLearningIntelligencePayload(parsedJson);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: validation.error, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const data = validation.data;
  const summary = computeLearningSummary(data);

  if (data.attempts.length === 0 && data.flashcards.length === 0) {
    const insufficient: LearningIntelligenceInsufficientData = {
      ok: true,
      sufficientData: false,
      message:
        "Complete at least one quiz or create flashcards to generate Learning Intelligence.",
      summary,
    };
    return NextResponse.json(insufficient, { status: 200 });
  }

  const { state, questions, revisionTargets } = buildPrismPayload(data, summary);
  const callPrismFn = deps.callPrism ?? callSarvamPrism;

  const prismResult = await callPrismFn({ state, questions });
  if (!prismResult.ok) {
    const status =
      prismResult.status >= 400 && prismResult.status < 600
        ? prismResult.status
        : 502;
    return NextResponse.json(
      {
        ok: false,
        error: prismResult.error,
        code: prismResult.code,
      } satisfies LearningIntelligenceError,
      { status },
    );
  }

  const parsed = parsePrismOutputs(prismResult.data, revisionTargets);
  if (!parsed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Sarvam Prism returned an unexpected or incomplete decision format.",
        code: "MALFORMED_RESPONSE",
      } satisfies LearningIntelligenceError,
      { status: 502 },
    );
  }

  const responsePayload: LearningIntelligenceResult = {
    ok: true,
    sufficientData: true,
    summary,
    ...parsed,
  };

  return NextResponse.json(responsePayload, { status: 200 });
}

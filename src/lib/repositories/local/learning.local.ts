import { generateId } from "@/lib/conversation-utils";
import { setCloudSyncStatus } from "@/lib/cloud-sync";
import { getActiveStorageScope, isGuestStorageScope, scopedStorageKey } from "@/lib/storage-scope";
import type { StudyStudioMode, StudyStudioOutput } from "@/lib/study-studio";

const LEARNING_STORAGE_KEY = "recallread.learning.v1";

export type HighlightColor = "yellow" | "green" | "blue" | "pink";

export type HighlightRecord = {
  id: string;
  bookId: string;
  pageNumber: number;
  text: string;
  color: HighlightColor;
  comment: string;
  createdAt: string;
  updatedAt: string;
};

export type BookmarkRecord = {
  id: string;
  bookId: string;
  pageNumber: number;
  title: string;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export type LearningNoteKind = "personal" | "ai";

export type LearningNoteRecord = {
  id: string;
  bookId: string | null;
  pageNumber: number | null;
  kind: LearningNoteKind;
  title: string;
  content: string;
  sourceText?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type SummaryScope = "book" | "chapter" | "page";

export type SummaryRecord = {
  id: string;
  bookId: string;
  scope: SummaryScope;
  label: string;
  content: string;
  createdAt: string;
};

export type FlashcardMastery = "new" | "learning" | "mastered";

export type FlashcardRecord = {
  id: string;
  bookId: string | null;
  question: string;
  answer: string;
  explanation: string;
  sourcePage: number | null;
  mastery: FlashcardMastery;
  reviewCount: number;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type QuizDifficulty = "easy" | "medium" | "hard";
export type QuizQuestionType = "mcq" | "true_false" | "short_answer";

export type QuizQuestion = {
  id: string;
  type: QuizQuestionType;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  sourcePage: number | null;
};

export type QuizRecord = {
  id: string;
  bookId: string | null;
  title: string;
  difficulty: QuizDifficulty;
  questions: QuizQuestion[];
  createdAt: string;
};

export type QuizAttemptRecord = {
  id: string;
  quizId: string;
  bookId: string | null;
  score: number;
  total: number;
  answers: Record<string, string>;
  createdAt: string;
};

export type StudyMaterialRecord = {
  id: string;
  bookId: string;
  materialType: StudyStudioMode;
  title: string;
  content: StudyStudioOutput;
  fromPage?: number | null;
  toPage?: number | null;
  language?: string;
  createdAt: string;
  updatedAt: string;
};

export type LearningStorePayload = {
  version: 1;
  highlights: HighlightRecord[];
  bookmarks: BookmarkRecord[];
  notes: LearningNoteRecord[];
  summaries: SummaryRecord[];
  flashcards: FlashcardRecord[];
  quizzes: QuizRecord[];
  quizAttempts: QuizAttemptRecord[];
  studyMaterials?: StudyMaterialRecord[];
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function emptyStore(): LearningStorePayload {
  return {
    version: 1,
    highlights: [],
    bookmarks: [],
    notes: [],
    summaries: [],
    flashcards: [],
    quizzes: [],
    quizAttempts: [],
    studyMaterials: [],
  };
}

export function readLearningStore(scopeOverride?: string): LearningStorePayload {
  if (!canUseStorage()) return emptyStore();
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(LEARNING_STORAGE_KEY, scopeOverride));
    if (!raw) return emptyStore();
    const p = JSON.parse(raw) as Partial<LearningStorePayload>;
    if (!p || p.version !== 1) return emptyStore();
    return {
      version: 1,
      highlights: Array.isArray(p.highlights) ? p.highlights : [],
      bookmarks: Array.isArray(p.bookmarks) ? p.bookmarks : [],
      notes: Array.isArray(p.notes) ? p.notes : [],
      summaries: Array.isArray(p.summaries) ? p.summaries : [],
      flashcards: Array.isArray(p.flashcards) ? p.flashcards : [],
      quizzes: Array.isArray(p.quizzes) ? p.quizzes : [],
      quizAttempts: Array.isArray(p.quizAttempts) ? p.quizAttempts : [],
      studyMaterials: Array.isArray(p.studyMaterials) ? p.studyMaterials : [],
    };
  } catch {
    return emptyStore();
  }
}

function writeLearningStore(data: LearningStorePayload, scopeOverride?: string): boolean {
  if (!canUseStorage()) return true;
  try {
    window.localStorage.setItem(
      scopedStorageKey(LEARNING_STORAGE_KEY, scopeOverride),
      JSON.stringify(data),
    );
    return true;
  } catch {
    return false;
  }
}

// Highlights
export function listHighlights(bookId?: string): HighlightRecord[] {
  const all = readLearningStore().highlights;
  return (bookId ? all.filter((h) => h.bookId === bookId) : all).sort(
    (a, b) => a.pageNumber - b.pageNumber || b.createdAt.localeCompare(a.createdAt)
  );
}

export function addHighlight(input: {
  bookId: string;
  pageNumber: number;
  text: string;
  color: HighlightColor;
  comment?: string;
}): HighlightRecord {
  const store = readLearningStore();
  const now = new Date().toISOString();
  const rec: HighlightRecord = {
    id: generateId(),
    bookId: input.bookId,
    pageNumber: Math.max(1, Math.floor(input.pageNumber)),
    text: input.text.trim().slice(0, 2000),
    color: input.color,
    comment: (input.comment || "").trim().slice(0, 1000),
    createdAt: now,
    updatedAt: now,
  };
  store.highlights.unshift(rec);
  writeLearningStore(store);
  fireCloudLearningSync("highlights", "upsert", {
    id: rec.id,
    book_id: rec.bookId,
    page_number: rec.pageNumber,
    text: rec.text,
    color: rec.color,
    comment: rec.comment,
    created_at: rec.createdAt,
    updated_at: rec.updatedAt,
  });
  return rec;
}

export function updateHighlight(
  id: string,
  patch: Partial<Pick<HighlightRecord, "color" | "comment">>
): HighlightRecord | null {
  const store = readLearningStore();
  const idx = store.highlights.findIndex((h) => h.id === id);
  if (idx < 0) return null;
  const updated = { ...store.highlights[idx], ...patch, updatedAt: new Date().toISOString() };
  store.highlights[idx] = updated;
  writeLearningStore(store);
  fireCloudLearningSync("highlights", "upsert", {
    id: updated.id,
    book_id: updated.bookId,
    page_number: updated.pageNumber,
    text: updated.text,
    color: updated.color,
    comment: updated.comment,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
  return updated;
}

export function deleteHighlight(id: string): boolean {
  const store = readLearningStore();
  const before = store.highlights.length;
  store.highlights = store.highlights.filter((h) => h.id !== id);
  writeLearningStore(store);
  if (store.highlights.length < before) {
    fireCloudLearningSync("highlights", "delete", id);
    return true;
  }
  return false;
}

// Bookmarks
export function listBookmarks(bookId?: string): BookmarkRecord[] {
  const all = readLearningStore().bookmarks;
  return (bookId ? all.filter((b) => b.bookId === bookId) : all).sort(
    (a, b) => a.pageNumber - b.pageNumber
  );
}

export function addBookmark(input: {
  bookId: string;
  pageNumber: number;
  title: string;
  note?: string;
}): BookmarkRecord {
  const store = readLearningStore();
  const now = new Date().toISOString();
  const rec: BookmarkRecord = {
    id: generateId(),
    bookId: input.bookId,
    pageNumber: Math.max(1, Math.floor(input.pageNumber)),
    title: input.title.trim().slice(0, 120) || `Page ${input.pageNumber}`,
    note: (input.note || "").trim().slice(0, 1000),
    createdAt: now,
    updatedAt: now,
  };
  store.bookmarks.push(rec);
  writeLearningStore(store);
  fireCloudLearningSync("bookmarks", "upsert", {
    id: rec.id,
    book_id: rec.bookId,
    page_number: rec.pageNumber,
    title: rec.title,
    note: rec.note,
    created_at: rec.createdAt,
    updated_at: rec.updatedAt,
  });
  return rec;
}

export function updateBookmark(
  id: string,
  patch: Partial<Pick<BookmarkRecord, "title" | "note">>
): BookmarkRecord | null {
  const store = readLearningStore();
  const idx = store.bookmarks.findIndex((b) => b.id === id);
  if (idx < 0) return null;
  const updated = { ...store.bookmarks[idx], ...patch, updatedAt: new Date().toISOString() };
  store.bookmarks[idx] = updated;
  writeLearningStore(store);
  fireCloudLearningSync("bookmarks", "upsert", {
    id: updated.id,
    book_id: updated.bookId,
    page_number: updated.pageNumber,
    title: updated.title,
    note: updated.note,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
  return updated;
}

export function deleteBookmark(id: string): boolean {
  const store = readLearningStore();
  const before = store.bookmarks.length;
  store.bookmarks = store.bookmarks.filter((b) => b.id !== id);
  writeLearningStore(store);
  if (store.bookmarks.length < before) {
    fireCloudLearningSync("bookmarks", "delete", id);
    return true;
  }
  return false;
}

// Notes (Personal vs AI kept strictly distinct)
export function listLearningNotes(options?: {
  bookId?: string | null;
  kind?: LearningNoteKind;
}): LearningNoteRecord[] {
  let all = readLearningStore().notes;
  if (options?.bookId !== undefined) {
    all = all.filter((n) => n.bookId === options.bookId);
  }
  if (options?.kind) {
    all = all.filter((n) => n.kind === options.kind);
  }
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function addLearningNote(input: {
  bookId: string | null;
  pageNumber?: number | null;
  kind: LearningNoteKind;
  title: string;
  content: string;
  sourceText?: string;
  tags?: string[];
}): LearningNoteRecord {
  const store = readLearningStore();
  const now = new Date().toISOString();
  const rec: LearningNoteRecord = {
    id: generateId(),
    bookId: input.bookId,
    pageNumber:
      typeof input.pageNumber === "number" && input.pageNumber >= 1
        ? Math.floor(input.pageNumber)
        : null,
    kind: input.kind,
    title: input.title.trim().slice(0, 140) || "Untitled note",
    content: input.content.trim().slice(0, 12000),
    sourceText: input.sourceText?.trim().slice(0, 2000) || undefined,
    tags: Array.isArray(input.tags)
      ? Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 12)
      : [],
    createdAt: now,
    updatedAt: now,
  };
  store.notes.unshift(rec);
  writeLearningStore(store);
  fireCloudLearningSync("learning_notes", "upsert", {
    id: rec.id,
    book_id: rec.bookId,
    page_number: rec.pageNumber,
    kind: rec.kind,
    title: rec.title,
    content: rec.content,
    source_text: rec.sourceText ?? null,
    tags: rec.tags,
    created_at: rec.createdAt,
    updated_at: rec.updatedAt,
  });
  return rec;
}

export function updateLearningNote(
  id: string,
  patch: Partial<Pick<LearningNoteRecord, "title" | "content" | "tags">>
): LearningNoteRecord | null {
  const store = readLearningStore();
  const idx = store.notes.findIndex((n) => n.id === id);
  if (idx < 0) return null;
  const updated = { ...store.notes[idx], ...patch, updatedAt: new Date().toISOString() };
  store.notes[idx] = updated;
  writeLearningStore(store);
  fireCloudLearningSync("learning_notes", "upsert", {
    id: updated.id,
    book_id: updated.bookId,
    page_number: updated.pageNumber,
    kind: updated.kind,
    title: updated.title,
    content: updated.content,
    source_text: updated.sourceText ?? null,
    tags: updated.tags,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
  return updated;
}

export function deleteLearningNote(id: string): boolean {
  const store = readLearningStore();
  const before = store.notes.length;
  store.notes = store.notes.filter((n) => n.id !== id);
  writeLearningStore(store);
  if (store.notes.length < before) {
    fireCloudLearningSync("learning_notes", "delete", id);
    return true;
  }
  return false;
}

// Summaries
export function listSummaries(bookId?: string): SummaryRecord[] {
  const all = readLearningStore().summaries;
  return (bookId ? all.filter((s) => s.bookId === bookId) : all).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function addSummary(input: {
  bookId: string;
  scope: SummaryScope;
  label: string;
  content: string;
}): SummaryRecord {
  const store = readLearningStore();
  const rec: SummaryRecord = {
    id: generateId(),
    bookId: input.bookId,
    scope: input.scope,
    label: input.label.trim().slice(0, 140) || "Summary",
    content: input.content.trim().slice(0, 20000),
    createdAt: new Date().toISOString(),
  };
  store.summaries.unshift(rec);
  writeLearningStore(store);
  fireCloudLearningSync("summaries", "upsert", {
    id: rec.id,
    book_id: rec.bookId,
    scope: rec.scope,
    label: rec.label,
    content: rec.content,
    created_at: rec.createdAt,
  });
  return rec;
}

export function deleteSummary(id: string): boolean {
  const store = readLearningStore();
  const before = store.summaries.length;
  store.summaries = store.summaries.filter((s) => s.id !== id);
  writeLearningStore(store);
  if (store.summaries.length < before) {
    fireCloudLearningSync("summaries", "delete", id);
    return true;
  }
  return false;
}

// Flashcards
export function listFlashcards(bookId?: string | null): FlashcardRecord[] {
  const all = readLearningStore().flashcards;
  return (bookId !== undefined ? all.filter((f) => f.bookId === bookId) : all).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function addFlashcardsBatch(
  bookId: string | null,
  cards: Array<{
    question: string;
    answer: string;
    explanation?: string;
    sourcePage?: number | null;
  }>
): FlashcardRecord[] {
  const store = readLearningStore();
  const now = new Date().toISOString();
  const created: FlashcardRecord[] = cards
    .filter((c) => c.question.trim() && c.answer.trim())
    .map((c) => ({
      id: generateId(),
      bookId,
      question: c.question.trim().slice(0, 600),
      answer: c.answer.trim().slice(0, 1000),
      explanation: (c.explanation || "").trim().slice(0, 1000),
      sourcePage:
        typeof c.sourcePage === "number" && Number.isFinite(c.sourcePage) && c.sourcePage >= 1
          ? Math.floor(c.sourcePage)
          : null,
      mastery: "new",
      reviewCount: 0,
      lastReviewedAt: null,
      createdAt: now,
      updatedAt: now,
    }));
  store.flashcards.unshift(...created);
  writeLearningStore(store);
  for (const rec of created) {
    fireCloudLearningSync("flashcards", "upsert", {
      id: rec.id,
      book_id: rec.bookId,
      question: rec.question,
      answer: rec.answer,
      explanation: rec.explanation,
      source_page: rec.sourcePage,
      mastery: rec.mastery,
      review_count: rec.reviewCount,
      last_reviewed_at: rec.lastReviewedAt,
      created_at: rec.createdAt,
      updated_at: rec.updatedAt,
    });
  }
  return created;
}

export function updateFlashcard(
  id: string,
  patch: Partial<Pick<FlashcardRecord, "question" | "answer" | "explanation" | "mastery">> & {
    incrementReview?: boolean;
  }
): FlashcardRecord | null {
  const store = readLearningStore();
  const idx = store.flashcards.findIndex((f) => f.id === id);
  if (idx < 0) return null;
  const cur = store.flashcards[idx];
  const now = new Date().toISOString();
  const updated: FlashcardRecord = {
    ...cur,
    question: patch.question ?? cur.question,
    answer: patch.answer ?? cur.answer,
    explanation: patch.explanation ?? cur.explanation,
    mastery: patch.mastery ?? cur.mastery,
    reviewCount: patch.incrementReview ? cur.reviewCount + 1 : cur.reviewCount,
    lastReviewedAt: patch.incrementReview ? now : cur.lastReviewedAt,
    updatedAt: now,
  };
  store.flashcards[idx] = updated;
  writeLearningStore(store);
  fireCloudLearningSync("flashcards", "upsert", {
    id: updated.id,
    book_id: updated.bookId,
    question: updated.question,
    answer: updated.answer,
    explanation: updated.explanation,
    source_page: updated.sourcePage,
    mastery: updated.mastery,
    review_count: updated.reviewCount,
    last_reviewed_at: updated.lastReviewedAt,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
  return updated;
}

export function deleteFlashcard(id: string): boolean {
  const store = readLearningStore();
  const before = store.flashcards.length;
  store.flashcards = store.flashcards.filter((f) => f.id !== id);
  writeLearningStore(store);
  if (store.flashcards.length < before) {
    fireCloudLearningSync("flashcards", "delete", id);
    return true;
  }
  return false;
}

// Quizzes & Attempts
export function listQuizzes(bookId?: string | null): QuizRecord[] {
  const all = readLearningStore().quizzes;
  return (bookId !== undefined ? all.filter((q) => q.bookId === bookId) : all).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function addQuiz(input: {
  bookId: string | null;
  title: string;
  difficulty: QuizDifficulty;
  questions: Omit<QuizQuestion, "id">[];
}): QuizRecord {
  const store = readLearningStore();
  const rec: QuizRecord = {
    id: generateId(),
    bookId: input.bookId,
    title: input.title.trim().slice(0, 140) || "Quiz",
    difficulty: input.difficulty,
    questions: input.questions.map((q) => ({ ...q, id: generateId() })),
    createdAt: new Date().toISOString(),
  };
  store.quizzes.unshift(rec);
  writeLearningStore(store);
  fireCloudLearningSync("quizzes", "upsert", {
    id: rec.id,
    book_id: rec.bookId,
    title: rec.title,
    difficulty: rec.difficulty,
    questions_json: rec.questions,
    created_at: rec.createdAt,
  });
  return rec;
}

export function deleteQuiz(id: string): boolean {
  const store = readLearningStore();
  const before = store.quizzes.length;
  store.quizzes = store.quizzes.filter((q) => q.id !== id);
  store.quizAttempts = store.quizAttempts.filter((a) => a.quizId !== id);
  writeLearningStore(store);
  if (store.quizzes.length < before) {
    fireCloudLearningSync("quizzes", "delete", id);
    return true;
  }
  return false;
}

export function listQuizAttempts(quizId?: string): QuizAttemptRecord[] {
  const all = readLearningStore().quizAttempts;
  return (quizId ? all.filter((a) => a.quizId === quizId) : all).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function recordQuizAttempt(input: {
  quizId: string;
  bookId: string | null;
  score: number;
  total: number;
  answers: Record<string, string>;
}): QuizAttemptRecord {
  const store = readLearningStore();
  const rec: QuizAttemptRecord = {
    id: generateId(),
    quizId: input.quizId,
    bookId: input.bookId,
    score: input.score,
    total: input.total,
    answers: input.answers,
    createdAt: new Date().toISOString(),
  };
  store.quizAttempts.unshift(rec);
  writeLearningStore(store);
  fireCloudLearningSync("quiz_attempts", "upsert", {
    id: rec.id,
    quiz_id: rec.quizId,
    book_id: rec.bookId,
    score: rec.score,
    total: rec.total,
    answers_json: rec.answers,
    created_at: rec.createdAt,
  });
  return rec;
}

// Cascade cleanup when a book is deleted (leaves general/other-book learning items untouched)
export function deleteLearningByBookId(bookId: string): void {
  if (!bookId) return;
  const store = readLearningStore();
  const removedQuizIds = new Set(store.quizzes.filter((q) => q.bookId === bookId).map((q) => q.id));
  store.highlights = store.highlights.filter((h) => h.bookId !== bookId);
  store.bookmarks = store.bookmarks.filter((b) => b.bookId !== bookId);
  store.notes = store.notes.filter((n) => n.bookId !== bookId);
  store.summaries = store.summaries.filter((s) => s.bookId !== bookId);
  store.flashcards = store.flashcards.filter((f) => f.bookId !== bookId);
  store.quizzes = store.quizzes.filter((q) => q.bookId !== bookId);
  store.quizAttempts = store.quizAttempts.filter(
    (a) => a.bookId !== bookId && !removedQuizIds.has(a.quizId)
  );
  writeLearningStore(store);
}

export function getLearningSnapshot(): LearningStorePayload {
  return readLearningStore();
}

function safeWriteLearningStore(store: LearningStorePayload, scopeOverride?: string): boolean {
  if (!canUseStorage()) return false;
  try {
    window.localStorage.setItem(
      scopedStorageKey(LEARNING_STORAGE_KEY, scopeOverride),
      JSON.stringify(store),
    );
    return true;
  } catch {
    return false;
  }
}

export function listStudyMaterials(bookId?: string | null): StudyMaterialRecord[] {
  const all = readLearningStore().studyMaterials ?? [];
  const filtered = bookId ? all.filter((m) => m.bookId === bookId) : all;
  return [...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getStudyMaterialById(id: string): StudyMaterialRecord | null {
  if (!id || typeof id !== "string") return null;
  const all = readLearningStore().studyMaterials ?? [];
  return all.find((m) => m.id === id) ?? null;
}

export function addStudyMaterial(input: {
  bookId: string;
  materialType: StudyStudioMode;
  title: string;
  content: StudyStudioOutput;
  fromPage?: number | null;
  toPage?: number | null;
  language?: string;
}): StudyMaterialRecord | null {
  const bookId = typeof input.bookId === "string" ? input.bookId.trim() : "";
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!bookId || !title || !input.content || input.content.mode !== input.materialType) {
    return null;
  }

  const now = new Date().toISOString();
  const record: StudyMaterialRecord = {
    id: generateId(),
    bookId,
    materialType: input.materialType,
    title,
    content: input.content,
    fromPage: input.fromPage ?? null,
    toPage: input.toPage ?? null,
    language: input.language,
    createdAt: now,
    updatedAt: now,
  };

  const store = readLearningStore();
  const nextMaterials = [record, ...(store.studyMaterials ?? [])];
  if (!safeWriteLearningStore({ ...store, studyMaterials: nextMaterials })) {
    return null;
  }
  fireCloudLearningSync("summaries", "upsert", {
    id: record.id,
    book_id: record.bookId,
    scope: "book",
    label: `[studio:${record.materialType}] ${record.title}`,
    content: JSON.stringify(record.content),
    created_at: record.createdAt,
  });
  return record;
}

export function updateStudyMaterial(
  id: string,
  patch: { title?: string; content?: StudyStudioOutput },
): StudyMaterialRecord | null {
  if (!id || typeof id !== "string") return null;
  const store = readLearningStore();
  const existingList = store.studyMaterials ?? [];
  const idx = existingList.findIndex((m) => m.id === id);
  if (idx === -1) return null;

  const current = existingList[idx];
  const nextTitle =
    typeof patch.title === "string" ? patch.title.trim() : current.title;
  if (!nextTitle) return null;

  if (patch.content && patch.content.mode !== current.materialType) {
    return null;
  }

  const updated: StudyMaterialRecord = {
    ...current,
    title: nextTitle,
    content: patch.content ?? current.content,
    updatedAt: new Date().toISOString(),
  };

  const nextList = [...existingList];
  nextList[idx] = updated;
  if (!safeWriteLearningStore({ ...store, studyMaterials: nextList })) {
    return null;
  }
  fireCloudLearningSync("summaries", "upsert", {
    id: updated.id,
    book_id: updated.bookId,
    scope: "book",
    label: `[studio:${updated.materialType}] ${updated.title}`,
    content: JSON.stringify(updated.content),
    created_at: updated.createdAt,
  });
  return updated;
}

export function deleteStudyMaterial(id: string): boolean {
  if (!id || typeof id !== "string") return false;
  const store = readLearningStore();
  const existingList = store.studyMaterials ?? [];
  const nextList = existingList.filter((m) => m.id !== id);
  if (nextList.length === existingList.length) return false;
  const ok = safeWriteLearningStore({ ...store, studyMaterials: nextList });
  if (ok) {
    fireCloudLearningSync("summaries", "delete", id);
  }
  return ok;
}

let cloudLearningQueue: Promise<void> = Promise.resolve();

function fireCloudLearningSync(
  table: string,
  op: "upsert" | "delete",
  payload: Record<string, unknown> | string,
): void {
  if (typeof window === "undefined" || isGuestStorageScope()) return;
  const body =
    op === "delete"
      ? { table, op: "delete", id: String(payload) }
      : { table, op: "upsert", record: payload };
  setCloudSyncStatus("saving");
  cloudLearningQueue = cloudLearningQueue
    .then(async () => {
      if (isGuestStorageScope()) return;
      const res = await fetch("/api/cloud/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        setCloudSyncStatus("idle");
        return;
      }
      if (!res.ok) {
        setCloudSyncStatus("error");
        return;
      }
      setCloudSyncStatus("synced");
    })
    .catch(() => {
      setCloudSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
      );
    });
}

const LEARNING_HYDRATE_COOLDOWN_MS = 15_000;
let inFlightLearningHydrate: { scope: string; promise: Promise<boolean> } | null = null;
const lastLearningHydrateAt = new Map<string, number>();

export async function hydrateLearningFromCloud(options?: { force?: boolean }): Promise<boolean> {
  if (!canUseStorage() || isGuestStorageScope()) return false;
  const scope = getActiveStorageScope();
  if (inFlightLearningHydrate && inFlightLearningHydrate.scope === scope) {
    return inFlightLearningHydrate.promise;
  }
  const lastAt = lastLearningHydrateAt.get(scope) ?? 0;
  if (!options?.force && Date.now() - lastAt < LEARNING_HYDRATE_COOLDOWN_MS) {
    return true;
  }

  const run = async (): Promise<boolean> => {
  try {
    const res = await fetch("/api/cloud/learning", { cache: "no-store" });
    if (!res.ok) return false;
    lastLearningHydrateAt.set(scope, Date.now());
    const data = (await res.json()) as {
      ok?: boolean;
      flashcards?: Array<Record<string, unknown>>;
      quizzes?: Array<Record<string, unknown>>;
      quizAttempts?: Array<Record<string, unknown>>;
      learningNotes?: Array<Record<string, unknown>>;
      bookmarks?: Array<Record<string, unknown>>;
      highlights?: Array<Record<string, unknown>>;
      summaries?: Array<Record<string, unknown>>;
    };
    if (!data.ok) return false;

    const store = readLearningStore();

    const fcIds = new Set(store.flashcards.map((f) => f.id));
    for (const r of data.flashcards ?? []) {
      const id = String(r.id ?? "");
      if (!id || fcIds.has(id)) continue;
      store.flashcards.push({
        id,
        bookId: (r.book_id as string | null) ?? null,
        question: String(r.question ?? ""),
        answer: String(r.answer ?? ""),
        explanation: String(r.explanation ?? ""),
        sourcePage: typeof r.source_page === "number" ? r.source_page : null,
        mastery: (r.mastery as FlashcardMastery) ?? "new",
        reviewCount: typeof r.review_count === "number" ? r.review_count : 0,
        lastReviewedAt: (r.last_reviewed_at as string | null) ?? null,
        createdAt: String(r.created_at ?? new Date().toISOString()),
        updatedAt: String(r.updated_at ?? new Date().toISOString()),
      });
    }

    const qzIds = new Set(store.quizzes.map((q) => q.id));
    for (const r of data.quizzes ?? []) {
      const id = String(r.id ?? "");
      if (!id || qzIds.has(id)) continue;
      const questionsRaw = r.questions_json ?? r.questions;
      store.quizzes.push({
        id,
        bookId: (r.book_id as string | null) ?? null,
        title: String(r.title ?? "Quiz"),
        difficulty: (r.difficulty as QuizDifficulty) ?? "medium",
        questions: Array.isArray(questionsRaw) ? (questionsRaw as QuizQuestion[]) : [],
        createdAt: String(r.created_at ?? new Date().toISOString()),
      });
    }

    const qaIds = new Set(store.quizAttempts.map((a) => a.id));
    for (const r of data.quizAttempts ?? []) {
      const id = String(r.id ?? "");
      const quizId = String(r.quiz_id ?? "");
      if (!id || !quizId || qaIds.has(id)) continue;
      const answersRaw = r.answers_json ?? r.answers;
      store.quizAttempts.push({
        id,
        quizId,
        bookId: (r.book_id as string | null) ?? null,
        score: typeof r.score === "number" ? r.score : 0,
        total: typeof r.total === "number" ? r.total : 0,
        answers:
          answersRaw && typeof answersRaw === "object" && !Array.isArray(answersRaw)
            ? (answersRaw as Record<string, string>)
            : {},
        createdAt: String(r.created_at ?? new Date().toISOString()),
      });
    }

    const noteIds = new Set(store.notes.map((n) => n.id));
    for (const r of data.learningNotes ?? []) {
      const id = String(r.id ?? "");
      if (!id || noteIds.has(id)) continue;
      store.notes.push({
        id,
        bookId: (r.book_id as string | null) ?? null,
        pageNumber: typeof r.page_number === "number" ? r.page_number : null,
        kind: r.kind === "ai" ? "ai" : "personal",
        title: String(r.title ?? "Untitled note"),
        content: String(r.content ?? ""),
        sourceText: typeof r.source_text === "string" ? r.source_text : undefined,
        tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
        createdAt: String(r.created_at ?? new Date().toISOString()),
        updatedAt: String(r.updated_at ?? new Date().toISOString()),
      });
    }

    const bmIds = new Set(store.bookmarks.map((b) => b.id));
    for (const r of data.bookmarks ?? []) {
      const id = String(r.id ?? "");
      const bookId = String(r.book_id ?? "");
      if (!id || !bookId || bmIds.has(id)) continue;
      store.bookmarks.push({
        id,
        bookId,
        pageNumber: typeof r.page_number === "number" ? r.page_number : 1,
        title: String(r.title ?? "Bookmark"),
        note: String(r.note ?? ""),
        createdAt: String(r.created_at ?? new Date().toISOString()),
        updatedAt: String(r.updated_at ?? new Date().toISOString()),
      });
    }

    const hlIds = new Set(store.highlights.map((h) => h.id));
    for (const r of data.highlights ?? []) {
      const id = String(r.id ?? "");
      const bookId = String(r.book_id ?? "");
      if (!id || !bookId || hlIds.has(id)) continue;
      store.highlights.push({
        id,
        bookId,
        pageNumber: typeof r.page_number === "number" ? r.page_number : 1,
        text: String(r.text ?? ""),
        color:
          r.color === "green" || r.color === "blue" || r.color === "pink"
            ? r.color
            : "yellow",
        comment: String(r.comment ?? ""),
        createdAt: String(r.created_at ?? new Date().toISOString()),
        updatedAt: String(r.updated_at ?? new Date().toISOString()),
      });
    }

    const sumIds = new Set(store.summaries.map((s) => s.id));
    const smIds = new Set((store.studyMaterials ?? []).map((m) => m.id));
    if (!store.studyMaterials) store.studyMaterials = [];
    for (const r of data.summaries ?? []) {
      const id = String(r.id ?? "");
      const bookId = String(r.book_id ?? "");
      if (!id || !bookId) continue;
      const label = String(r.label ?? "");
      const studioMatch = /^\[studio:([^\]]+)\]\s*(.*)$/.exec(label);
      if (studioMatch) {
        if (smIds.has(id)) continue;
        try {
          const parsedContent = JSON.parse(String(r.content ?? "{}")) as StudyStudioOutput;
          const createdAt = String(r.created_at ?? new Date().toISOString());
          store.studyMaterials.push({
            id,
            bookId,
            materialType: studioMatch[1] as StudyStudioMode,
            title: studioMatch[2] || "Study Material",
            content: parsedContent,
            createdAt,
            updatedAt: createdAt,
          });
          smIds.add(id);
        } catch {
          // ignore malformed studio JSON
        }
        continue;
      }
      if (sumIds.has(id)) continue;
      store.summaries.push({
        id,
        bookId,
        scope:
          r.scope === "chapter" || r.scope === "page" ? r.scope : "book",
        label: label || "Summary",
        content: String(r.content ?? ""),
        createdAt: String(r.created_at ?? new Date().toISOString()),
      });
    }

    safeWriteLearningStore(store);
    return true;
  } catch {
    return false;
  } finally {
    if (inFlightLearningHydrate?.promise === promise) {
      inFlightLearningHydrate = null;
    }
  }
  };

  const promise = run();
  inFlightLearningHydrate = { scope, promise };
  return promise;
}

export { fireCloudLearningSync };

import { readLearningStore } from "@/lib/repositories/local/learning.local";

const MIGRATION_FLAG_KEY = "recallread.cloud-migrated.v1";

/**
 * Safely migrates existing local-only learning records to Supabase for
 * authenticated users without deleting local data until cloud save succeeds.
 */
export async function migrateLocalDataToCloud(): Promise<{
  migrated: number;
  skipped: boolean;
}> {
  if (typeof window === "undefined") return { migrated: 0, skipped: true };
  if (window.localStorage.getItem(MIGRATION_FLAG_KEY) === "1") {
    return { migrated: 0, skipped: true };
  }

  const store = readLearningStore();
  let migrated = 0;

  const pushRecord = async (table: string, record: Record<string, unknown>) => {
    const res = await fetch("/api/cloud/learning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ table, op: "upsert", record }),
    });
    if (res.status === 401) throw new Error("UNAUTHENTICATED");
    if (res.ok) migrated++;
  };

  try {
    for (const f of store.flashcards) {
      await pushRecord("flashcards", {
        id: f.id,
        book_id: f.bookId,
        question: f.question,
        answer: f.answer,
        explanation: f.explanation,
        source_page: f.sourcePage,
        mastery: f.mastery,
        review_count: f.reviewCount,
        last_reviewed_at: f.lastReviewedAt,
        created_at: f.createdAt,
        updated_at: f.updatedAt,
      });
    }
    for (const q of store.quizzes) {
      await pushRecord("quizzes", {
        id: q.id,
        book_id: q.bookId,
        title: q.title,
        difficulty: q.difficulty,
        questions: q.questions,
        created_at: q.createdAt,
      });
    }
    for (const a of store.quizAttempts) {
      await pushRecord("quiz_attempts", {
        id: a.id,
        quiz_id: a.quizId,
        book_id: a.bookId,
        score: a.score,
        total: a.total,
        answers: a.answers,
        created_at: a.createdAt,
      });
    }
    window.localStorage.setItem(MIGRATION_FLAG_KEY, "1");
    return { migrated, skipped: false };
  } catch {
    return { migrated, skipped: true };
  }
}

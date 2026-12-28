import { runBatchedTasks } from "@/lib/bounded-concurrency";
import { markGuestMigrated, readGuestAuthState } from "@/lib/guest-auth";
import { readConversationsPayload } from "@/lib/repositories/local/conversations.local";
import { readLearningStore } from "@/lib/repositories/local/learning.local";

const MIGRATION_FLAG_PREFIX = "recallread.cloud-migrated.v1";
const MIGRATION_BATCH_SIZE = 6;

type MigrationTask = {
  url: "/api/cloud/learning" | "/api/cloud/conversations";
  body: Record<string, unknown>;
};

function migrationFlagKey(userId: string): string {
  return `${MIGRATION_FLAG_PREFIX}.${userId}`;
}

export function hasCompletedCloudMigration(userId: string): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(userId && userId.trim()) &&
    window.localStorage.getItem(migrationFlagKey(userId)) === "1"
  );
}

/**
 * Collects all local-only learning & conversation records for `userId` into
 * dependency-ordered phases of bounded upload tasks. Phases run sequentially so
 * parent records (quizzes, conversations) always finish before their children
 * (quiz attempts, messages), even though tasks inside a phase run concurrently.
 */
function collectMigrationPhases(userId: string): {
  phases: MigrationTask[][];
  canMigrateGuest: boolean;
} {
  const guestState = readGuestAuthState();
  const canMigrateGuest =
    !guestState.migratedToUserId || guestState.migratedToUserId === userId;

  const userLearning = readLearningStore(userId);
  const guestLearning = canMigrateGuest ? readLearningStore("guest") : null;

  const userConvs = readConversationsPayload(userId);
  const guestConvs = canMigrateGuest ? readConversationsPayload("guest") : null;

  const learningTasks: MigrationTask[] = [];
  const quizAttemptTasks: MigrationTask[] = [];
  const conversationTasks: MigrationTask[] = [];
  const messageTasks: MigrationTask[] = [];

  const pushLearning = (table: string, record: Record<string, unknown>) => {
    const target = table === "quiz_attempts" ? quizAttemptTasks : learningTasks;
    target.push({
      url: "/api/cloud/learning",
      body: { table, op: "upsert", record },
    });
  };

  const pushConversation = (
    op: "upsert_conversation" | "upsert_message",
    record: Record<string, unknown>,
  ) => {
    const target = op === "upsert_conversation" ? conversationTasks : messageTasks;
    target.push({ url: "/api/cloud/conversations", body: { op, record } });
  };

  const mergeUniqueById = <T extends { id: string }>(a: T[], b: T[] | undefined): T[] => {
    const map = new Map<string, T>();
    for (const item of b ?? []) map.set(item.id, item);
    for (const item of a) map.set(item.id, item);
    return Array.from(map.values());
  };

  const flashcards = mergeUniqueById(userLearning.flashcards, guestLearning?.flashcards);
  const quizzes = mergeUniqueById(userLearning.quizzes, guestLearning?.quizzes);
  const quizAttempts = mergeUniqueById(
    userLearning.quizAttempts,
    guestLearning?.quizAttempts,
  );
  const notes = mergeUniqueById(userLearning.notes, guestLearning?.notes);
  const bookmarks = mergeUniqueById(userLearning.bookmarks, guestLearning?.bookmarks);
  const highlights = mergeUniqueById(userLearning.highlights, guestLearning?.highlights);
  const summaries = mergeUniqueById(userLearning.summaries, guestLearning?.summaries);
  const studyMaterials = mergeUniqueById(
    userLearning.studyMaterials ?? [],
    guestLearning?.studyMaterials,
  );

  for (const f of flashcards) {
    pushLearning("flashcards", {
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

  for (const q of quizzes) {
    pushLearning("quizzes", {
      id: q.id,
      book_id: q.bookId,
      title: q.title,
      difficulty: q.difficulty,
      questions_json: q.questions,
      created_at: q.createdAt,
    });
  }

  for (const a of quizAttempts) {
    pushLearning("quiz_attempts", {
      id: a.id,
      quiz_id: a.quizId,
      book_id: a.bookId,
      score: a.score,
      total: a.total,
      answers_json: a.answers,
      created_at: a.createdAt,
    });
  }

  for (const n of notes) {
    pushLearning("learning_notes", {
      id: n.id,
      book_id: n.bookId,
      page_number: n.pageNumber,
      kind: n.kind,
      title: n.title,
      content: n.content,
      source_text: n.sourceText ?? null,
      tags: n.tags,
      created_at: n.createdAt,
      updated_at: n.updatedAt,
    });
  }

  for (const b of bookmarks) {
    pushLearning("bookmarks", {
      id: b.id,
      book_id: b.bookId,
      page_number: b.pageNumber,
      title: b.title,
      note: b.note,
      created_at: b.createdAt,
      updated_at: b.updatedAt,
    });
  }

  for (const h of highlights) {
    pushLearning("highlights", {
      id: h.id,
      book_id: h.bookId,
      page_number: h.pageNumber,
      text: h.text,
      color: h.color,
      comment: h.comment,
      created_at: h.createdAt,
      updated_at: h.updatedAt,
    });
  }

  for (const s of summaries) {
    pushLearning("summaries", {
      id: s.id,
      book_id: s.bookId,
      scope: s.scope,
      label: s.label,
      content: s.content,
      created_at: s.createdAt,
    });
  }

  for (const sm of studyMaterials) {
    pushLearning("summaries", {
      id: sm.id,
      book_id: sm.bookId,
      scope: "book",
      label: `[studio:${sm.materialType}] ${sm.title}`,
      content: JSON.stringify(sm.content),
      created_at: sm.createdAt,
    });
  }

  const conversations = mergeUniqueById(
    userConvs.conversations,
    guestConvs?.conversations,
  );
  for (const conv of conversations) {
    pushConversation("upsert_conversation", {
      id: conv.id,
      context_type: conv.contextType,
      book_id: conv.contextType === "book" ? conv.bookId : null,
      image_id: conv.contextType === "image" ? conv.imageId : null,
      resource_name: conv.resourceName,
      title: conv.title,
      title_source: conv.titleSource,
      last_message_at: conv.lastMessageAt,
      created_at: conv.createdAt,
      updated_at: conv.updatedAt,
    });
    const msgs = mergeUniqueById(
      userConvs.messagesByConversation[conv.id] ?? [],
      guestConvs?.messagesByConversation[conv.id],
    );
    for (const m of msgs) {
      pushConversation("upsert_message", {
        id: m.id,
        conversation_id: m.conversationId,
        role: m.role,
        content: m.content,
        meta: m.meta ?? null,
        language_code: m.languageCode ?? null,
        sources_json: m.sources ?? null,
        document_name: m.documentName ?? null,
        model_id: m.modelId ?? null,
        status: m.status,
        error_message: m.errorMessage ?? null,
        created_at: m.createdAt,
      });
    }
  }

  return {
    phases: [learningTasks, quizAttemptTasks, conversationTasks, messageTasks].filter(
      (phase) => phase.length > 0,
    ),
    canMigrateGuest,
  };
}

/**
 * Cheap synchronous check used on login to avoid even starting a migration
 * when the user already migrated or has no local records to upload.
 */
export function hasLocalDataToMigrate(userId: string): boolean {
  if (typeof window === "undefined" || !userId || !userId.trim()) return false;
  if (hasCompletedCloudMigration(userId)) return false;
  try {
    return collectMigrationPhases(userId).phases.length > 0;
  } catch {
    return false;
  }
}

async function pushMigrationTask(task: MigrationTask): Promise<boolean> {
  const res = await fetch(task.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(task.body),
  });
  if (res.status === 401) throw new Error("UNAUTHENTICATED");
  return res.ok;
}

/**
 * Safely migrates existing local-only learning & conversation records to
 * Supabase for a confirmed authenticated user (`userId`).
 * - User-scoped migration flag (`recallread.cloud-migrated.v1.<userId>`).
 * - Never swallows HTTP errors: only sets the flag when 100% of records succeed.
 * - Never migrates another user's guest data.
 */
export async function migrateLocalDataToCloud(userId: string): Promise<{
  migrated: number;
  failed: number;
  skipped: boolean;
}> {
  if (typeof window === "undefined" || !userId || !userId.trim()) {
    return { migrated: 0, failed: 0, skipped: true };
  }

  const flagKey = migrationFlagKey(userId);
  if (window.localStorage.getItem(flagKey) === "1") {
    return { migrated: 0, failed: 0, skipped: true };
  }

  try {
    const { phases, canMigrateGuest } = collectMigrationPhases(userId);
    const totalTasks = phases.reduce((sum, phase) => sum + phase.length, 0);
    if (totalTasks === 0) {
      return { migrated: 0, failed: 0, skipped: true };
    }

    let migrated = 0;
    let failed = 0;
    let aborted = false;
    for (const phase of phases) {
      const result = await runBatchedTasks(
        phase,
        pushMigrationTask,
        MIGRATION_BATCH_SIZE,
      );
      migrated += result.succeeded;
      failed += result.failed;
      if (result.aborted) {
        aborted = true;
        break;
      }
    }

    // Never mark the migration complete if any record failed or the run aborted.
    if (failed === 0 && !aborted && migrated === totalTasks) {
      window.localStorage.setItem(flagKey, "1");
      if (canMigrateGuest) {
        markGuestMigrated(userId);
      }
    }

    return { migrated, failed, skipped: false };
  } catch {
    return { migrated: 0, failed: 1, skipped: true };
  }
}

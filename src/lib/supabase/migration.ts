"use client";

import { markGuestMigrated, readGuestAuthState } from "@/lib/guest-auth";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { readLearningProfile } from "@/lib/learning-profile";
import { getBlobStore, getConversationRepository, getLibraryRepository } from "@/lib/repositories";
import { getLearningSnapshot } from "@/lib/repositories/local/learning.local";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  uploadPrivateBlob,
  upsertCloudBook,
  upsertCloudConversation,
  upsertCloudImage,
  upsertCloudMessagesBatch,
  upsertCloudProfile,
} from "@/lib/supabase/repositories";

export type GuestPendingSummary = {
  conversations: number;
  books: number;
  images: number;
  notes: number;
  flashcards: number;
  quizzes: number;
  collections: number;
  readingProgress: number;
  total: number;
};

export type MigrationResult = {
  ok: boolean;
  migratedCount: number;
  failedCount: number;
  errors: string[];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getPendingGuestSummary(userId: string): GuestPendingSummary {
  const guest = readGuestAuthState();
  if (guest.migratedToUserId === userId) {
    return {
      conversations: 0,
      books: 0,
      images: 0,
      notes: 0,
      flashcards: 0,
      quizzes: 0,
      collections: 0,
      readingProgress: 0,
      total: 0,
    };
  }
  const convRepo = getConversationRepository();
  const lib = getLibraryRepository();
  const learning = getLearningSnapshot();

  const conversations = convRepo.listConversations().length;
  const books = lib.listBooks().length;
  const images = lib.listImages().length;
  const notes = learning.notes.length;
  const flashcards = learning.flashcards.length;
  const quizzes = learning.quizzes.length;
  const collections = lib.listCollections().length;
  const readingProgress = lib.listAllReadingProgress().length;
  const total =
    conversations + books + images + notes + flashcards + quizzes + collections + readingProgress;
  return {
    conversations,
    books,
    images,
    notes,
    flashcards,
    quizzes,
    collections,
    readingProgress,
    total,
  };
}

/**
 * Explicit opt-in, idempotent guest-to-account migration.
 * - Preserves original UUIDs (ON CONFLICT DO NOTHING) to prevent duplicates.
 * - Never deletes local guest data until 100% of items succeed (even then, keeps local copy safely).
 * - Safe to retry on partial/network failure.
 */
export async function migrateGuestDataToSupabase(userId: string): Promise<MigrationResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, migratedCount: 0, failedCount: 1, errors: ["Supabase is not configured."] };
  }

  const errors: string[] = [];
  let migratedCount = 0;
  let failedCount = 0;

  const lib = getLibraryRepository();
  const blobs = getBlobStore();
  const convRepo = getConversationRepository();
  const learning = getLearningSnapshot();
  const profile = readLearningProfile();
  const langPrefs = getLanguagePreferences();

  // 1. Learning Profile
  const profRes = await upsertCloudProfile(userId, profile, langPrefs.responseLanguage);
  if (profRes.error) {
    failedCount += 1;
    errors.push(`Profile: ${profRes.error.message}`);
  } else {
    migratedCount += 1;
  }

  // 2. Folders, Collections & Tags (track successfully migrated IDs before migrating dependent rows!)
  const migratedFolderIds = new Set<string>();
  const folders = lib.listFolders().filter((f) => UUID_RE.test(f.id));
  if (folders.length > 0) {
    const { error } = await supabase.from("folders").upsert(
      folders.map((f) => ({
        id: f.id,
        user_id: userId,
        name: f.name,
        created_at: f.createdAt,
        updated_at: f.updatedAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Folders: ${error.message}`);
    } else {
      for (const f of folders) migratedFolderIds.add(f.id);
      migratedCount += folders.length;
    }
  }

  const migratedCollectionIds = new Set<string>();
  const collections = lib.listCollections().filter((c) => UUID_RE.test(c.id));
  if (collections.length > 0) {
    const { error } = await supabase.from("collections").upsert(
      collections.map((c) => ({
        id: c.id,
        user_id: userId,
        name: c.name,
        description: c.description,
        created_at: c.createdAt,
        updated_at: c.updatedAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Collections: ${error.message}`);
    } else {
      for (const c of collections) migratedCollectionIds.add(c.id);
      migratedCount += collections.length;
    }
  }

  const localBooks = lib.listBooks();
  const localImages = lib.listImages();
  const allTagNames = Array.from(
    new Set(
      [...localBooks, ...localImages]
        .flatMap((r) => r.tags || [])
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
  const tagIdByName = new Map<string, string>();
  if (allTagNames.length > 0) {
    const { error: tagUpsertErr } = await supabase.from("tags").upsert(
      allTagNames.map((name) => ({ user_id: userId, name })),
      { onConflict: "user_id,name", ignoreDuplicates: true }
    );
    if (tagUpsertErr) {
      failedCount += 1;
      errors.push(`Tags: ${tagUpsertErr.message}`);
    } else {
      const { data: tagRows, error: tagFetchErr } = await supabase
        .from("tags")
        .select("id,name")
        .eq("user_id", userId)
        .in("name", allTagNames);
      if (tagFetchErr) {
        failedCount += 1;
        errors.push(`Tags fetch: ${tagFetchErr.message}`);
      } else {
        for (const row of tagRows ?? []) {
          if (typeof row.id === "string" && typeof row.name === "string") {
            tagIdByName.set(row.name, row.id);
          }
        }
        migratedCount += tagIdByName.size;
      }
    }
  }

  // 3. Books (upload binary to private bucket first; only attach folder_id if folder migrated!)
  const migratedBookIds = new Set<string>();
  for (const book of localBooks) {
    if (!UUID_RE.test(book.id)) continue;
    const blob = await blobs.getBlob(book.blobKey);
    if (!blob) {
      failedCount += 1;
      errors.push(`Book "${book.title}": local PDF binary missing.`);
      continue;
    }
    const upload = await uploadPrivateBlob({
      bucket: "books",
      userId,
      resourceId: book.id,
      fileName: book.fileName,
      blob,
      contentType: "application/pdf",
    });
    if (!upload.ok) {
      failedCount += 1;
      errors.push(`Book "${book.title}": ${upload.error}`);
      continue;
    }
    const safeFolderId =
      book.folderId && migratedFolderIds.has(book.folderId) ? book.folderId : null;
    const dbRes = await upsertCloudBook(userId, { ...book, folderId: safeFolderId }, upload.path);
    if (dbRes.error) {
      failedCount += 1;
      errors.push(`Book "${book.title}": ${dbRes.error.message}`);
    } else {
      migratedBookIds.add(book.id);
      migratedCount += 1;
      // Repair folder relationship on retry if a prior run migrated this book with folder_id = null.
      if (safeFolderId) {
        const { error: repairErr } = await supabase
          .from("books")
          .update({ folder_id: safeFolderId })
          .eq("id", book.id)
          .eq("user_id", userId)
          .is("folder_id", null);
        if (repairErr) {
          failedCount += 1;
          errors.push(`Book folder repair "${book.title}": ${repairErr.message}`);
        }
      }
    }
  }

  // 4. Images (upload binary to private bucket first; only attach folder_id if folder migrated!)
  const migratedImageIds = new Set<string>();
  for (const img of localImages) {
    if (!UUID_RE.test(img.id)) continue;
    const blob = await blobs.getBlob(img.blobKey);
    if (!blob) {
      failedCount += 1;
      errors.push(`Image "${img.title}": local binary missing.`);
      continue;
    }
    const upload = await uploadPrivateBlob({
      bucket: "images",
      userId,
      resourceId: img.id,
      fileName: img.fileName,
      blob,
      contentType: img.mimeType,
    });
    if (!upload.ok) {
      failedCount += 1;
      errors.push(`Image "${img.title}": ${upload.error}`);
      continue;
    }
    const safeFolderId =
      img.folderId && migratedFolderIds.has(img.folderId) ? img.folderId : null;
    const dbRes = await upsertCloudImage(userId, { ...img, folderId: safeFolderId }, upload.path);
    if (dbRes.error) {
      failedCount += 1;
      errors.push(`Image "${img.title}": ${dbRes.error.message}`);
    } else {
      migratedImageIds.add(img.id);
      migratedCount += 1;
      // Repair folder relationship on retry if a prior run migrated this image with folder_id = null.
      if (safeFolderId) {
        const { error: repairErr } = await supabase
          .from("images")
          .update({ folder_id: safeFolderId })
          .eq("id", img.id)
          .eq("user_id", userId)
          .is("folder_id", null);
        if (repairErr) {
          failedCount += 1;
          errors.push(`Image folder repair "${img.title}": ${repairErr.message}`);
        }
      }
    }
  }

  // 5. M:N book_images, resource_collections, resource_tags & reading_progress
  const validLinks = lib
    .listBookImageLinks()
    .filter((l) => migratedBookIds.has(l.bookId) && migratedImageIds.has(l.imageId));
  if (validLinks.length > 0) {
    const { error } = await supabase.from("book_images").upsert(
      validLinks.map((l) => ({
        book_id: l.bookId,
        image_id: l.imageId,
        user_id: userId,
        sort_order: l.sortOrder,
        created_at: l.createdAt,
      })),
      { onConflict: "book_id,image_id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Book-image links: ${error.message}`);
    } else {
      migratedCount += validLinks.length;
    }
  }

  const resourceCollectionRows: Array<{
    collection_id: string;
    user_id: string;
    resource_type: "book" | "image";
    resource_id: string;
  }> = [];
  for (const book of localBooks) {
    if (!migratedBookIds.has(book.id)) continue;
    for (const cid of book.collectionIds || []) {
      if (migratedCollectionIds.has(cid)) {
        resourceCollectionRows.push({
          collection_id: cid,
          user_id: userId,
          resource_type: "book",
          resource_id: book.id,
        });
      }
    }
  }
  for (const img of localImages) {
    if (!migratedImageIds.has(img.id)) continue;
    for (const cid of img.collectionIds || []) {
      if (migratedCollectionIds.has(cid)) {
        resourceCollectionRows.push({
          collection_id: cid,
          user_id: userId,
          resource_type: "image",
          resource_id: img.id,
        });
      }
    }
  }
  if (resourceCollectionRows.length > 0) {
    const { error } = await supabase.from("resource_collections").upsert(
      resourceCollectionRows,
      { onConflict: "collection_id,resource_type,resource_id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Resource collections: ${error.message}`);
    } else {
      migratedCount += resourceCollectionRows.length;
    }
  }

  const resourceTagRows: Array<{
    tag_id: string;
    user_id: string;
    resource_type: "book" | "image";
    resource_id: string;
  }> = [];
  for (const book of localBooks) {
    if (!migratedBookIds.has(book.id)) continue;
    for (const rawTag of book.tags || []) {
      const tid = tagIdByName.get(rawTag.trim());
      if (tid) {
        resourceTagRows.push({
          tag_id: tid,
          user_id: userId,
          resource_type: "book",
          resource_id: book.id,
        });
      }
    }
  }
  for (const img of localImages) {
    if (!migratedImageIds.has(img.id)) continue;
    for (const rawTag of img.tags || []) {
      const tid = tagIdByName.get(rawTag.trim());
      if (tid) {
        resourceTagRows.push({
          tag_id: tid,
          user_id: userId,
          resource_type: "image",
          resource_id: img.id,
        });
      }
    }
  }
  if (resourceTagRows.length > 0) {
    const { error } = await supabase.from("resource_tags").upsert(
      resourceTagRows,
      { onConflict: "tag_id,resource_type,resource_id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Resource tags: ${error.message}`);
    } else {
      migratedCount += resourceTagRows.length;
    }
  }

  const validProgress = lib
    .listAllReadingProgress()
    .filter((p) => migratedBookIds.has(p.bookId));
  if (validProgress.length > 0) {
    const { error } = await supabase.from("reading_progress").upsert(
      validProgress.map((p) => ({
        user_id: userId,
        book_id: p.bookId,
        last_page: p.lastPage,
        max_page_reached: p.maxPageReached,
        percent_complete: p.percentComplete,
        status: p.status,
        updated_at: p.updatedAt,
      })),
      { onConflict: "user_id,book_id" }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Reading progress: ${error.message}`);
    } else {
      migratedCount += validProgress.length;
    }
  }

  // 6. Conversations & Messages (batched, skip book/image refs whose parent wasn't migrated)
  for (const conv of convRepo.listConversations()) {
    if (!UUID_RE.test(conv.id)) continue;
    if (conv.contextType === "book" && conv.bookId && !migratedBookIds.has(conv.bookId)) {
      continue; // preserve local book-scoped conversation without breaking FK constraint
    }
    if (conv.contextType === "image" && conv.imageId && !migratedImageIds.has(conv.imageId)) {
      continue;
    }
    const convRes = await upsertCloudConversation(userId, conv);
    if (convRes.error) {
      failedCount += 1;
      errors.push(`Conversation "${conv.title}": ${convRes.error.message}`);
      continue;
    }
    const msgs = convRepo.listMessages(conv.id).filter((m) => UUID_RE.test(m.id));
    for (let i = 0; i < msgs.length; i += 25) {
      const msgRes = await upsertCloudMessagesBatch(userId, msgs.slice(i, i + 25));
      if (msgRes.error) {
        failedCount += 1;
        errors.push(`Messages in "${conv.title}": ${msgRes.error.message}`);
      } else {
        migratedCount += msgs.slice(i, i + 25).length;
      }
    }
  }

  // 7. Learning notes, highlights, bookmarks, summaries, flashcards, quizzes
  const validNotes = learning.notes.filter(
    (n) => UUID_RE.test(n.id) && (n.bookId === null || migratedBookIds.has(n.bookId))
  );
  if (validNotes.length > 0) {
    const { error } = await supabase.from("learning_notes").upsert(
      validNotes.map((n) => ({
        id: n.id,
        user_id: userId,
        book_id: n.bookId,
        page_number: n.pageNumber,
        kind: n.kind,
        title: n.title,
        content: n.content,
        source_text: n.sourceText ?? null,
        tags: n.tags,
        created_at: n.createdAt,
        updated_at: n.updatedAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Notes: ${error.message}`);
    } else migratedCount += validNotes.length;
  }

  const validHighlights = learning.highlights.filter(
    (h) => UUID_RE.test(h.id) && migratedBookIds.has(h.bookId)
  );
  if (validHighlights.length > 0) {
    const { error } = await supabase.from("highlights").upsert(
      validHighlights.map((h) => ({
        id: h.id,
        user_id: userId,
        book_id: h.bookId,
        page_number: h.pageNumber,
        text: h.text,
        color: h.color,
        comment: h.comment,
        created_at: h.createdAt,
        updated_at: h.updatedAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Highlights: ${error.message}`);
    } else migratedCount += validHighlights.length;
  }

  const validBookmarks = learning.bookmarks.filter(
    (b) => UUID_RE.test(b.id) && migratedBookIds.has(b.bookId)
  );
  if (validBookmarks.length > 0) {
    const { error } = await supabase.from("bookmarks").upsert(
      validBookmarks.map((b) => ({
        id: b.id,
        user_id: userId,
        book_id: b.bookId,
        page_number: b.pageNumber,
        title: b.title,
        note: b.note,
        created_at: b.createdAt,
        updated_at: b.updatedAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Bookmarks: ${error.message}`);
    } else migratedCount += validBookmarks.length;
  }

  // 8. Summaries, flashcards, quizzes, quiz attempts & reminders
  const validSummaries = learning.summaries.filter(
    (s) => UUID_RE.test(s.id) && migratedBookIds.has(s.bookId)
  );
  if (validSummaries.length > 0) {
    const { error } = await supabase.from("summaries").upsert(
      validSummaries.map((s) => ({
        id: s.id,
        user_id: userId,
        book_id: s.bookId,
        scope: s.scope,
        label: s.label,
        content: s.content,
        created_at: s.createdAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Summaries: ${error.message}`);
    } else migratedCount += validSummaries.length;
  }

  const validCards = learning.flashcards.filter(
    (f) => UUID_RE.test(f.id) && (f.bookId === null || migratedBookIds.has(f.bookId))
  );
  if (validCards.length > 0) {
    const { error } = await supabase.from("flashcards").upsert(
      validCards.map((f) => ({
        id: f.id,
        user_id: userId,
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
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Flashcards: ${error.message}`);
    } else migratedCount += validCards.length;
  }

  const migratedQuizIds = new Set<string>();
  const validQuizzes = learning.quizzes.filter(
    (q) => UUID_RE.test(q.id) && (q.bookId === null || migratedBookIds.has(q.bookId))
  );
  if (validQuizzes.length > 0) {
    const { error } = await supabase.from("quizzes").upsert(
      validQuizzes.map((q) => ({
        id: q.id,
        user_id: userId,
        book_id: q.bookId,
        title: q.title,
        difficulty: q.difficulty,
        questions_json: q.questions,
        created_at: q.createdAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Quizzes: ${error.message}`);
    } else {
      for (const q of validQuizzes) migratedQuizIds.add(q.id);
      migratedCount += validQuizzes.length;
    }
  }

  const validAttempts = learning.quizAttempts.filter(
    (a) => UUID_RE.test(a.id) && migratedQuizIds.has(a.quizId)
  );
  if (validAttempts.length > 0) {
    const { error } = await supabase.from("quiz_attempts").upsert(
      validAttempts.map((a) => ({
        id: a.id,
        user_id: userId,
        quiz_id: a.quizId,
        book_id: a.bookId && migratedBookIds.has(a.bookId) ? a.bookId : null,
        score: a.score,
        total: a.total,
        answers_json: a.answers,
        created_at: a.createdAt,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Quiz attempts: ${error.message}`);
    } else migratedCount += validAttempts.length;
  }

  const activityRows = Object.entries(profile.activityByDate || {}).filter(([d]) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d)
  );
  if (activityRows.length > 0) {
    const { error } = await supabase.from("reading_activity").upsert(
      activityRows.map(([date, val]) => ({
        user_id: userId,
        activity_date: date,
        pages_read: val.pages,
        minutes_read: val.minutes,
      })),
      { onConflict: "user_id,activity_date" }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Reading activity: ${error.message}`);
    }
  }

  const validReminders = profile.reminders.filter((r) => UUID_RE.test(r.id));
  if (validReminders.length > 0) {
    const { error } = await supabase.from("study_reminders").upsert(
      validReminders.map((r) => ({
        id: r.id,
        user_id: userId,
        title: r.title,
        type: r.type,
        reminder_time: r.time,
        enabled: r.enabled,
        note: r.note ?? null,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) {
      failedCount += 1;
      errors.push(`Reminders: ${error.message}`);
    }
  }

  // Only mark complete if zero failures occurred (local guest data stays untouched for safety).
  if (failedCount === 0) {
    markGuestMigrated(userId);
  }
  return { ok: failedCount === 0, migratedCount, failedCount, errors };
}

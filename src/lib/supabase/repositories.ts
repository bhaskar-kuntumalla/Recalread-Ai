"use client";

import type {
  BookRecord,
  ConversationRecord,
  ImageRecord,
  MessageRecord,
} from "@/lib/repositories/types";
import type { LearningProfile } from "@/lib/learning-profile";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

function sanitizeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";
}

export function buildPrivateStoragePath(
  userId: string,
  resourceId: string,
  fileName: string
): string {
  return `${userId}/${resourceId}/${sanitizeFileName(fileName)}`;
}

export async function uploadPrivateBlob(params: {
  bucket: "books" | "covers" | "images";
  userId: string;
  resourceId: string;
  fileName: string;
  blob: Blob;
  contentType: string;
}): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const path = buildPrivateStoragePath(params.userId, params.resourceId, params.fileName);
  const { error } = await supabase.storage
    .from(params.bucket)
    .upload(path, params.blob, { contentType: params.contentType, upsert: false });

  // Treat "already exists" as success for idempotent retries.
  if (error && !/already exists|Duplicate/i.test(error.message)) {
    return { ok: false, error: error.message };
  }
  return { ok: true, path };
}

export async function getSignedPrivateUrl(
  bucket: "books" | "covers" | "images",
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !storagePath) return null;
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function upsertCloudBook(userId: string, book: BookRecord, storagePath: string) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: new Error("Supabase not configured") };
  return supabase.from("books").upsert(
    {
      id: book.id,
      user_id: userId,
      folder_id: book.folderId,
      title: book.title,
      author: book.author,
      file_storage_path: storagePath,
      file_name: book.fileName,
      mime_type: book.mimeType,
      file_size_bytes: book.fileSizeBytes,
      sha256_hash: book.sha256Hash,
      page_count: book.pageCount,
      extraction_status: book.extractionStatus,
      extraction_error: book.extractionError ?? null,
      last_opened_at: book.lastOpenedAt,
      created_at: book.createdAt,
      updated_at: book.updatedAt,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
}

export async function upsertCloudImage(userId: string, image: ImageRecord, storagePath: string) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: new Error("Supabase not configured") };
  return supabase.from("images").upsert(
    {
      id: image.id,
      user_id: userId,
      folder_id: image.folderId,
      title: image.title,
      file_storage_path: storagePath,
      file_name: image.fileName,
      mime_type: image.mimeType,
      file_size_bytes: image.fileSizeBytes,
      sha256_hash: image.sha256Hash,
      width: image.width,
      height: image.height,
      last_opened_at: image.lastOpenedAt,
      created_at: image.createdAt,
      updated_at: image.updatedAt,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
}

export async function upsertCloudConversation(userId: string, conv: ConversationRecord) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: new Error("Supabase not configured") };
  return supabase.from("conversations").upsert(
    {
      id: conv.id,
      user_id: userId,
      context_type: conv.contextType,
      book_id: conv.contextType === "book" ? conv.bookId : null,
      image_id: conv.contextType === "image" ? conv.imageId : null,
      resource_name: conv.resourceName,
      title: conv.title,
      title_source: conv.titleSource,
      last_message_at: conv.lastMessageAt,
      created_at: conv.createdAt,
      updated_at: conv.updatedAt,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
}

export async function upsertCloudMessagesBatch(userId: string, messages: MessageRecord[]) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: new Error("Supabase not configured") };
  if (messages.length === 0) return { error: null };
  return supabase.from("messages").upsert(
    messages.map((m) => ({
      id: m.id,
      conversation_id: m.conversationId,
      user_id: userId,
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
    })),
    { onConflict: "id", ignoreDuplicates: true }
  );
}

export async function upsertCloudProfile(userId: string, profile: LearningProfile, preferredLanguage: string) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: new Error("Supabase not configured") };
  return supabase.from("user_learning_profiles").upsert(
    {
      user_id: userId,
      display_name: profile.displayName,
      preferred_language: preferredLanguage,
      difficulty: profile.difficulty,
      simple_explanations: profile.simpleExplanations,
      include_examples: profile.includeExamples,
      step_by_step: profile.stepByStep,
      current_topics: profile.topics,
      daily_page_goal: profile.dailyPagesGoal,
      daily_minutes_goal: profile.dailyMinutesGoal,
    },
    { onConflict: "user_id" }
  );
}

export type CloudDeleteResult = {
  ok: boolean;
  error?: string;
  removedStorageFiles: number;
  failedBuckets: string[];
};

const PRIVATE_BUCKETS = ["books", "covers", "images"] as const;
const STORAGE_PAGE_SIZE = 100;

async function listUserStoragePaths(
  bucket: (typeof PRIVATE_BUCKETS)[number],
  userId: string
): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  if (!userId || userId.includes("/") || userId.includes("..")) {
    return { ok: false, error: "Invalid authenticated user identifier." };
  }

  const collected: string[] = [];
  const queue: string[] = [userId];

  // Iteratively traverse ONLY folders strictly under `${userId}/` with pagination.
  while (queue.length > 0) {
    const prefix = queue.shift()!;
    if (prefix !== userId && !prefix.startsWith(`${userId}/`)) continue;

    let offset = 0;
    while (true) {
      const { data, error } = await supabase.storage.from(bucket).list(prefix, {
        limit: STORAGE_PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) {
        return { ok: false, error: `List failed in bucket "${bucket}" (${prefix}): ${error.message}` };
      }
      const items = data ?? [];
      for (const item of items) {
        if (!item?.name) continue;
        const fullPath = `${prefix}/${item.name}`;
        // Double-check strict user-prefix boundary before ever queueing for delete.
        if (!fullPath.startsWith(`${userId}/`)) continue;
        if (item.id === null) {
          // Directory placeholder returned by Supabase Storage list().
          queue.push(fullPath);
        } else {
          collected.push(fullPath);
        }
      }
      if (items.length < STORAGE_PAGE_SIZE) break;
      offset += items.length;
    }
  }

  return { ok: true, paths: collected };
}

export async function deleteAllCloudUserData(userId: string): Promise<CloudDeleteResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured.", removedStorageFiles: 0, failedBuckets: [] };
  }
  if (!userId || userId.includes("/") || userId.includes("..")) {
    return { ok: false, error: "Invalid user ID for cloud deletion.", removedStorageFiles: 0, failedBuckets: [] };
  }

  // Verify the active authenticated Supabase user matches the requested userId before any deletion.
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    return {
      ok: false,
      error: authError?.message || "Authentication required before deleting cloud data.",
      removedStorageFiles: 0,
      failedBuckets: [],
    };
  }
  if (authData.user.id !== userId) {
    return {
      ok: false,
      error: "Authenticated user does not match the target cloud account.",
      removedStorageFiles: 0,
      failedBuckets: [],
    };
  }

  // Step 1: Delete ALL user Storage objects FIRST so a Storage failure leaves DB rows intact
  // for safe retry (prevents orphaned untracked Storage binaries).
  let removedStorageFiles = 0;
  const failedBuckets: string[] = [];
  const storageErrors: string[] = [];

  for (const bucket of PRIVATE_BUCKETS) {
    const listed = await listUserStoragePaths(bucket, userId);
    if (!listed.ok) {
      failedBuckets.push(bucket);
      storageErrors.push(listed.error);
      continue;
    }
    const safePaths = listed.paths.filter((p) => p.startsWith(`${userId}/`));
    for (let i = 0; i < safePaths.length; i += STORAGE_PAGE_SIZE) {
      const batch = safePaths.slice(i, i + STORAGE_PAGE_SIZE);
      const { error } = await supabase.storage.from(bucket).remove(batch);
      if (error) {
        failedBuckets.push(bucket);
        storageErrors.push(`Remove failed in bucket "${bucket}": ${error.message}`);
        break;
      }
      removedStorageFiles += batch.length;
    }
  }

  if (failedBuckets.length > 0) {
    return {
      ok: false,
      error: `Cloud deletion stopped before removing database records because Storage cleanup failed (${storageErrors.join("; ")}). Retry to complete deletion safely.`,
      removedStorageFiles,
      failedBuckets: Array.from(new Set(failedBuckets)),
    };
  }

  // Step 2: Only after Storage cleanup succeeds with zero errors, delete DB rows in FK-safe order.
  const tables = [
    "conversations",
    "books",
    "images",
    "folders",
    "collections",
    "tags",
    "learning_notes",
    "flashcards",
    "quizzes",
    "study_reminders",
    "reading_activity",
    "user_learning_profiles",
  ];
  for (const t of tables) {
    const { error } = await supabase.from(t).delete().eq("user_id", userId);
    if (error) {
      return {
        ok: false,
        error: `Storage files removed (${removedStorageFiles}), but failed clearing table "${t}": ${error.message}. Retry safely to finish.`,
        removedStorageFiles,
        failedBuckets: [],
      };
    }
  }

  return { ok: true, removedStorageFiles, failedBuckets: [] };
}

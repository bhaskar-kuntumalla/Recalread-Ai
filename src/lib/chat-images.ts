// Shared validation and path helpers for private chat image storage.
// Objects are strictly stored under <userId>/<conversationId>/<uuid>.<ext>
// in the private "chat-images" Supabase Storage bucket.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_IMAGES_BUCKET } from "@/lib/supabase/service";

export const ALLOWED_CHAT_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_CHAT_IMAGE_BYTES = 7 * 1024 * 1024;

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const IMAGE_FILENAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

export function mimeToChatImageExt(mimeType: string): "jpg" | "png" | "webp" | null {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return null;
}

export function extToChatImageMime(ext: string): "image/jpeg" | "image/png" | "image/webp" {
  const lower = ext.toLowerCase();
  if (lower === "png") return "image/png";
  if (lower === "webp") return "image/webp";
  return "image/jpeg";
}

export function sanitizeConversationFolder(raw: unknown): string {
  if (typeof raw !== "string") return "general";
  const trimmed = raw.trim();
  return SAFE_SEGMENT_RE.test(trimmed) ? trimmed : "general";
}

/**
 * Ensures a storage path strictly matches <userId>/<conversationId>/<uuid>.<ext>
 * so a user can never read or reference another user's image or traverse paths.
 */
export function isValidUserChatImagePath(storagePath: unknown, userId: string): storagePath is string {
  if (typeof storagePath !== "string" || !userId) return false;
  if (storagePath.includes("..") || storagePath.includes("\\") || storagePath.startsWith("/")) {
    return false;
  }
  const parts = storagePath.split("/");
  if (parts.length !== 3) return false;
  const [ownerSeg, convSeg, fileSeg] = parts;
  if (ownerSeg !== userId) return false;
  if (!SAFE_SEGMENT_RE.test(convSeg)) return false;
  return IMAGE_FILENAME_RE.test(fileSeg);
}

export function buildChatImageProxyUrl(storagePath: string): string {
  return `/api/chat/images?path=${encodeURIComponent(storagePath)}`;
}

export async function buildChatImageSignedUrl(
  service: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  try {
    const { data, error } = await service.storage
      .from(CHAT_IMAGES_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

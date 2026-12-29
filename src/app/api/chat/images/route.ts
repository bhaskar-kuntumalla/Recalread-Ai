import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_CHAT_IMAGE_MIME_TYPES,
  MAX_CHAT_IMAGE_BYTES,
  buildChatImageProxyUrl,
  buildChatImageSignedUrl,
  extToChatImageMime,
  isValidUserChatImagePath,
  mimeToChatImageExt,
  sanitizeConversationFolder,
} from "@/lib/chat-images";
import { requireAuthenticatedUser } from "@/lib/document-owner";
import { detectKindFromBytes } from "@/lib/file-validation";
import { enforceRateLimit } from "@/lib/rate-limit";
import { CHAT_IMAGES_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";

export const maxDuration = 30;

function jsonError(message: string, status = 400, code?: string) {
  return NextResponse.json(
    { ok: false, error: message, ...(code ? { code } : {}) },
    { status }
  );
}

/**
 * Authenticated upload of a chat image to the private "chat-images" Supabase Storage bucket.
 * Path layout: <userId>/<conversationId>/<uuid>.<ext>
 */
export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;
  if (auth.owner.ownerKind !== "user" || !auth.owner.userId) {
    return jsonError("Authentication required.", 401);
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return jsonError("Image storage is not configured on the server.", 503, "storage_unavailable");
    }
    throw e;
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Expected multipart/form-data request.", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return jsonError("Please upload a valid image file (JPG, PNG, or WebP).", 400);
  }
  if (file.size > MAX_CHAT_IMAGE_BYTES) {
    return jsonError("This image is too large. Maximum size is 7 MB.", 413);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectKindFromBytes(bytes);
  if (!detected || detected.kind !== "image" || !ALLOWED_CHAT_IMAGE_MIME_TYPES.has(detected.mimeType)) {
    return jsonError("Unsupported file type. Upload a valid JPG, PNG, or WebP image.", 415);
  }

  const ext = mimeToChatImageExt(detected.mimeType);
  if (!ext) {
    return jsonError("Unsupported image format.", 415);
  }

  const convFolder = sanitizeConversationFolder(form.get("conversationId"));
  const storagePath = `${auth.owner.userId}/${convFolder}/${crypto.randomUUID()}.${ext}`;

  const { error: uploadError } = await service.storage
    .from(CHAT_IMAGES_BUCKET)
    .upload(storagePath, bytes, {
      contentType: detected.mimeType,
      upsert: false,
      cacheControl: "3600",
    });

  if (uploadError) {
    console.error("[ChatImages] upload failed:", uploadError.message);
    return jsonError(
      "Could not save image to cloud storage. Using temporary local preview.",
      503,
      "storage_unavailable"
    );
  }

  const signedUrl = await buildChatImageSignedUrl(service, storagePath, 3600);
  return NextResponse.json(
    {
      ok: true,
      storagePath,
      url: buildChatImageProxyUrl(storagePath),
      signedUrl,
      mimeType: detected.mimeType,
      sizeBytes: file.size,
    },
    { status: 201, headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * Authenticated proxy serving a user's own image from private Supabase Storage
 * so thumbnails remain valid across F5 reloads and different devices without expiring.
 */
export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;
  if (auth.owner.ownerKind !== "user" || !auth.owner.userId) {
    return jsonError("Authentication required.", 401);
  }

  const storagePath = request.nextUrl.searchParams.get("path") || "";
  if (!isValidUserChatImagePath(storagePath, auth.owner.userId)) {
    return jsonError("Image not found.", 404);
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return jsonError("Image storage is not configured on the server.", 503, "storage_unavailable");
    }
    throw e;
  }

  const { data: blob, error } = await service.storage
    .from(CHAT_IMAGES_BUCKET)
    .download(storagePath);

  if (error || !blob) {
    return jsonError("Image not found.", 404);
  }

  const ext = storagePath.split(".").pop() || "jpg";
  const contentType = extToChatImageMime(ext);
  const body = await blob.arrayBuffer();

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}

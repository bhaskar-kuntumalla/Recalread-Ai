import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { requireAuthenticatedUser } from "@/lib/document-owner";
import { PDF_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { PDF_MAX_BYTES, PDF_MESSAGES } from "@/lib/pdf-validation";
import { jsonError } from "@/lib/pdf-documents";

export const maxDuration = 15;

const MAX_FILE_NAME_LENGTH = 180;
const ABANDONED_UPLOAD_AGE_MS = 24 * 60 * 60 * 1000;
const CLEANUP_BATCH = 10;

/**
 * Lazy cleanup without a scheduler: removes this owner's uploads that were never completed
 * and are older than a day. Best effort; failures never block a new upload.
 */
async function cleanupAbandonedUploads(service: SupabaseClient, ownerKey: string): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - ABANDONED_UPLOAD_AGE_MS).toISOString();
    const { data } = await service
      .from("pdf_documents")
      .select("id, storage_path")
      .eq("owner_key", ownerKey)
      .eq("status", "uploaded")
      .lt("updated_at", cutoff)
      .limit(CLEANUP_BATCH);
    const rows = (data ?? []) as { id: string; storage_path: string }[];
    if (rows.length === 0) return;
    await service.storage.from(PDF_BUCKET).remove(rows.map((r) => r.storage_path));
    await service
      .from("pdf_documents")
      .delete()
      .in("id", rows.map((r) => r.id))
      .eq("owner_key", ownerKey)
      .eq("status", "uploaded");
  } catch {
    // Cleanup is opportunistic. Never fail the user's upload because of it.
  }
}

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;
  const owner = auth.owner;
  let service: SupabaseClient;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return jsonError("Document storage is not configured on the server.", 503, "not_configured");
    }
    throw e;
  }

  const { data, error } = await service
    .from("pdf_documents")
    .select("id, file_name, byte_size, page_count, status, has_extractable_text, last_error, created_at, updated_at")
    .eq("owner_key", owner.ownerKey)
    .neq("status", "uploaded")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return jsonError("Could not load documents.", 500);
  }

  type DocRow = {
    id: string;
    file_name: string;
    byte_size: number;
    page_count: number | null;
    status: string;
    has_extractable_text: boolean | null;
    last_error: string | null;
    created_at: string;
    updated_at: string;
  };
  const rows = (data ?? []) as DocRow[];
  const byKey = new Map<string, DocRow>();
  for (const row of rows) {
    const key = `${row.file_name.trim().toLowerCase()}::${row.byte_size}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, row);
      continue;
    }
    const rowReady = row.status === "ready";
    const prevReady = prev.status === "ready";
    const rowTime = Date.parse(row.updated_at || row.created_at) || 0;
    const prevTime = Date.parse(prev.updated_at || prev.created_at) || 0;
    if ((rowReady && !prevReady) || (rowReady === prevReady && rowTime > prevTime)) {
      byKey.set(key, row);
    }
  }
  const deduped = Array.from(byKey.values()).sort(
    (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0),
  );

  const response = NextResponse.json(
    {
      ok: true,
      ownerKind: owner.ownerKind,
      documents: deduped.map((d) => ({
        id: d.id,
        fileName: d.file_name,
        byteSize: d.byte_size,
        pageCount: d.page_count,
        status: d.status,
        hasExtractableText: d.has_extractable_text,
        lastError: d.last_error,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
  return response;
}

/**
 * Creates a document record owned by the caller and returns a short-lived signed upload URL.
 * The browser then PUTs the PDF straight to private storage, so the bytes never pass through Vercel.
 */
export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;
  const owner = auth.owner;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Please provide the PDF file name and size.", 400);
  }
  const { fileName, byteSize } = (body ?? {}) as { fileName?: unknown; byteSize?: unknown };

  if (typeof fileName !== "string" || !fileName.trim()) {
    return jsonError(PDF_MESSAGES.invalid, 400);
  }
  const cleanName = fileName.trim().slice(0, MAX_FILE_NAME_LENGTH);
  if (!cleanName.toLowerCase().endsWith(".pdf")) {
    return jsonError(PDF_MESSAGES.invalid, 400, "invalid");
  }
  if (typeof byteSize !== "number" || !Number.isInteger(byteSize) || byteSize < 1) {
    return jsonError(PDF_MESSAGES.empty, 400, "empty");
  }
  if (byteSize > PDF_MAX_BYTES) {
    return jsonError(PDF_MESSAGES.tooLarge, 413, "too_large");
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return jsonError("Document storage is not configured on the server.", 503, "not_configured");
    }
    throw e;
  }

  await cleanupAbandonedUploads(service, owner.ownerKey);

  // Deduplicate: return an existing ready/processing document for the same owner, name, and byte size.
  const { data: existingRows } = await service
    .from("pdf_documents")
    .select("id, file_name, byte_size, page_count, status, has_extractable_text, last_error, created_at, updated_at")
    .eq("owner_key", owner.ownerKey)
    .eq("byte_size", byteSize)
    .in("status", ["ready", "ocr_pending", "ocr_running", "validating"])
    .order("updated_at", { ascending: false })
    .limit(20);
  const lowerTargetName = cleanName.toLowerCase();
  const existingMatch = (existingRows ?? []).find(
    (r) => typeof r.file_name === "string" && r.file_name.trim().toLowerCase() === lowerTargetName,
  );
  if (existingMatch) {
    return NextResponse.json(
      {
        alreadyExists: true,
        documentId: existingMatch.id,
        document: {
          id: existingMatch.id,
          fileName: existingMatch.file_name,
          byteSize: existingMatch.byte_size,
          pageCount: existingMatch.page_count,
          status: existingMatch.status,
          hasExtractableText: existingMatch.has_extractable_text,
          lastError: existingMatch.last_error,
          createdAt: existingMatch.created_at,
          updatedAt: existingMatch.updated_at,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const documentId = randomUUID();
  // Storage path is server-generated and namespaced by the owner key hash. It is never client-chosen.
  const storagePath = `${owner.ownerKey.slice(0, 70).replace(/[^a-z0-9_-]/gi, "_")}/${documentId}.pdf`;

  const { error: insertError } = await service.from("pdf_documents").insert({
    id: documentId,
    owner_key: owner.ownerKey,
    owner_kind: owner.ownerKind,
    file_name: cleanName,
    storage_path: storagePath,
    byte_size: byteSize,
    status: "uploaded",
  });
  if (insertError) {
    return jsonError("Unable to upload PDF. Please try again.", 500, "storage_failure");
  }

  const { data: signed, error: signError } = await service.storage
    .from(PDF_BUCKET)
    .createSignedUploadUrl(storagePath);
  if (signError || !signed?.signedUrl) {
    // Roll back the record so no orphan row points at a path that was never signed.
    await service.from("pdf_documents").delete().eq("id", documentId);
    return jsonError("Unable to upload PDF. Please try again.", 500, "storage_failure");
  }

  const response = NextResponse.json(
    {
      documentId,
      uploadUrl: signed.signedUrl,
      contentType: "application/pdf",
      maxBytes: PDF_MAX_BYTES,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
  return response;
}

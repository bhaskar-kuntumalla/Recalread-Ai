import { NextRequest, NextResponse } from "next/server";
import { invalidateCachedDocumentPages } from "@/lib/document-cache";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { UUID_PATTERN, getOwnedDocument, jsonError } from "@/lib/pdf-documents";

export const maxDuration = 15;

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Re-queues only the failed chunks. Chunks already done keep their results.
 * Attempts reset because the user explicitly asked to retry.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) return jsonError("Document not found.", 404);
  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (owner.issuedToken) return jsonError("Document not found.", 404);

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return jsonError("Document storage is not configured on the server.", 503, "not_configured");
    }
    throw e;
  }

  const doc = await getOwnedDocument(service, id, owner.ownerKey);
  if (!doc) return jsonError("Document not found.", 404);
  if (doc.status !== "failed") {
    return jsonError("Nothing to retry for this document.", 409, "not_failed");
  }

  // Clearing submission_key gives the re-run a fresh idempotency key. Reusing the old key
  // would make Sarvam replay the failed job.
  const now = new Date().toISOString();
  const { error: chunkError } = await service
    .from("pdf_ocr_chunks")
    .update({ status: "pending", attempts: 0, sarvam_job_id: null, submission_key: null, job_submitted_at: null, lease_token: null, lease_expires_at: null, last_error: null, updated_at: now })
    .eq("document_id", doc.id)
    .eq("status", "failed");
  if (chunkError) return jsonError("Unable to retry. Please try again.", 500);

  // Only move the document back if it is still failed, so a concurrent change is not overwritten.
  const { error: docError } = await service
    .from("pdf_documents")
    .update({ status: "ocr_pending", last_error: null, updated_at: now })
    .eq("id", doc.id)
    .eq("owner_key", owner.ownerKey)
    .eq("status", "failed");
  if (docError) return jsonError("Unable to retry. Please try again.", 500);

  invalidateCachedDocumentPages(doc.id);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

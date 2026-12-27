import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { applyGuestSessionCookie, resolveDocumentOwner } from "@/lib/document-owner";
import { PDF_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { pdfHasExtractableText, validatePdfBytes } from "@/lib/pdf-validation";
import {
  PDF_DOCUMENT_COLUMNS,
  UUID_PATTERN,
  VALIDATION_STALE_MS,
  getOwnedDocument,
  jsonError,
  toPublicDocument,
  type PdfDocumentRow,
} from "@/lib/pdf-documents";

export const runtime = "nodejs";
// Validation downloads at most 20 MB and counts pages. Well within the 60 s budget.
export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Validates an uploaded PDF after the browser's direct storage upload has finished.
 * Idempotent: repeated calls return the stored state instead of validating again.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return jsonError("Document not found.", 404);
  }

  const owner = resolveDocumentOwner(request);
  // A new owner has no documents. Respond the same way as a missing document.
  if (owner.issuedToken) {
    return jsonError("Document not found.", 404);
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

  let doc: PdfDocumentRow | null;
  try {
    doc = await getOwnedDocument(service, id, owner.ownerKey);
  } catch {
    return jsonError("Unable to check this document. Please try again.", 500);
  }
  if (!doc) {
    return jsonError("Document not found.", 404);
  }

  // Already validated or further along: return the stored state (idempotent).
  if (doc.status === "ocr_pending" || doc.status === "ocr_running" || doc.status === "ready") {
    return NextResponse.json({ document: toPublicDocument(doc) }, { headers: { "Cache-Control": "no-store" } });
  }
  if (doc.status === "failed") {
    return jsonError(doc.last_error || "Please upload a valid PDF file.", 422, "failed");
  }

  const updatedAtMs = Date.parse(doc.updated_at);
  const isFreshValidation =
    doc.status === "validating" && Number.isFinite(updatedAtMs) && Date.now() - updatedAtMs < VALIDATION_STALE_MS;
  if (isFreshValidation) {
    return jsonError("This document is already being checked. Please wait a moment.", 409, "in_progress");
  }

  // Compare-and-set claim with a validation token. Only the holder of the current token may
  // write the result, so a stale request cannot overwrite a newer validation.
  const validationToken = randomUUID();
  const { data: claimed, error: claimError } = await service
    .from("pdf_documents")
    .update({ status: "validating", validation_token: validationToken, updated_at: new Date().toISOString() })
    .eq("id", doc.id)
    .eq("owner_key", owner.ownerKey)
    .eq("status", doc.status)
    .eq("updated_at", doc.updated_at)
    .select("id")
    .maybeSingle();
  if (claimError) {
    return jsonError("Unable to check this document. Please try again.", 500);
  }
  if (!claimed) {
    return jsonError("This document is already being checked. Please wait a moment.", 409, "in_progress");
  }

  const releaseWithError = async (status: "uploaded" | "failed", message: string) => {
    await service
      .from("pdf_documents")
      .update({ status, last_error: message, validation_token: null, updated_at: new Date().toISOString() })
      .eq("id", doc.id)
      .eq("owner_key", owner.ownerKey)
      .eq("validation_token", validationToken);
  };

  const { data: blob, error: downloadError } = await service.storage
    .from(PDF_BUCKET)
    .download(doc.storage_path);
  if (downloadError || !blob) {
    // Not uploaded yet, or a transient storage error. Allow the client to retry.
    await releaseWithError("uploaded", "The uploaded file could not be found. Please upload it again.");
    return jsonError("The uploaded file could not be found. Please upload it again.", 409, "upload_missing");
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const result = await validatePdfBytes(bytes, doc.byte_size);

  if (!result.ok) {
    // Permanent rejection: record the reason and remove the object so it does not stay stored.
    await releaseWithError("failed", result.message);
    await service.storage.from(PDF_BUCKET).remove([doc.storage_path]).catch(() => undefined);
    return jsonError(result.message, 422, result.code);
  }

  // Digital PDFs keep their selectable text and skip OCR. Scanned PDFs go to chunked OCR.
  let hasText = false;
  try {
    hasText = await pdfHasExtractableText(bytes);
  } catch {
    hasText = false; // Unknown text layer: treat as scanned so OCR runs.
  }

  const { data: saved, error: saveError } = await service
    .from("pdf_documents")
    .update({
      status: hasText ? "ready" : "ocr_pending",
      page_count: result.pageCount,
      has_extractable_text: hasText,
      last_error: null,
      validation_token: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", doc.id)
    .eq("owner_key", owner.ownerKey)
    .eq("status", "validating")
    .eq("validation_token", validationToken)
    .select(PDF_DOCUMENT_COLUMNS)
    .maybeSingle();
  if (saveError || !saved) {
    return jsonError("Unable to check this document. Please try again.", 500);
  }

  const response = NextResponse.json(
    { document: toPublicDocument(saved as unknown as PdfDocumentRow) },
    { headers: { "Cache-Control": "no-store" } }
  );
  applyGuestSessionCookie(response, owner);
  return response;
}

import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { requireAuthenticatedUser } from "@/lib/document-owner";
import { PDF_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { UUID_PATTERN, getOwnedDocument, jsonError, toPublicDocument } from "@/lib/pdf-documents";

export const maxDuration = 15;

type RouteContext = { params: Promise<{ id: string }> };

/** Owner-checked document status. Used for progress display and recovery after a refresh. */
export async function GET(request: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return jsonError("Document not found.", 404);
  }

  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;
  const owner = auth.owner;

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return jsonError("Document storage is not configured on the server.", 503, "not_configured");
    }
    throw e;
  }

  try {
    const doc = await getOwnedDocument(service, id, owner.ownerKey);
    if (!doc) return jsonError("Document not found.", 404);
    return NextResponse.json({ document: toPublicDocument(doc) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("Unable to load this document. Please try again.", 500);
  }
}

/** Owner-checked deletion of a cloud PDF object and its pdf_documents row. */
export async function DELETE(request: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;
  const owner = auth.owner;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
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

  try {
    const doc = await getOwnedDocument(service, id, owner.ownerKey);
    if (!doc) return jsonError("Document not found.", 404);

    if (doc.storage_path) {
      const { error: storageError } = await service.storage
        .from(PDF_BUCKET)
        .remove([doc.storage_path]);
      if (storageError) {
        const msg = storageError.message?.toLowerCase() ?? "";
        if (!msg.includes("not found") && !msg.includes("no such")) {
          return jsonError("Unable to delete PDF file from storage.", 500);
        }
      }
    }

    const { error: deleteError } = await service
      .from("pdf_documents")
      .delete()
      .eq("id", id)
      .eq("owner_key", owner.ownerKey);
    if (deleteError) {
      return jsonError("Unable to delete this document. Please try again.", 500);
    }

    return NextResponse.json(
      { ok: true, deletedId: id },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return jsonError("Unable to delete this document. Please try again.", 500);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { UUID_PATTERN, getOwnedDocument, jsonError } from "@/lib/pdf-documents";
import { PDF_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";

export const maxDuration = 30;

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Streams an authorized PDF file from private Supabase Storage so any
 * authenticated device belonging to the owner can open it in the Reader.
 */
export async function GET(request: NextRequest, context: RouteContext) {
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

  const { data: blob, error } = await service.storage
    .from(PDF_BUCKET)
    .download(doc.storage_path);
  if (error || !blob) {
    return jsonError("Could not download PDF file.", 502);
  }

  const bytes = await blob.arrayBuffer();
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.file_name)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

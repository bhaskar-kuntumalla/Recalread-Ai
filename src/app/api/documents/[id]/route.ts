import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { UUID_PATTERN, getOwnedDocument, jsonError, toPublicDocument } from "@/lib/pdf-documents";

export const runtime = "nodejs";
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

  const owner = resolveDocumentOwner(request);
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

  try {
    const doc = await getOwnedDocument(service, id, owner.ownerKey);
    if (!doc) return jsonError("Document not found.", 404);
    return NextResponse.json({ document: toPublicDocument(doc) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("Unable to load this document. Please try again.", 500);
  }
}

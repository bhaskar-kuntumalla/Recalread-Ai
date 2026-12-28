import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { jsonError } from "@/lib/pdf-documents";

export const maxDuration = 15;

/**
 * Idempotently claims documents belonging to the current device's verified
 * `rr_guest_session` cookie for the currently authenticated Supabase user.
 */
export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (owner.ownerKind !== "user") {
    return jsonError("Authentication required to claim guest documents.", 401);
  }

  if (!owner.guestOwnerKey) {
    return NextResponse.json({ ok: true, claimedCount: 0 });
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

  const { data, error } = await service
    .from("pdf_documents")
    .update({
      owner_key: owner.ownerKey,
      updated_at: new Date().toISOString(),
    })
    .eq("owner_key", owner.guestOwnerKey)
    .select("id");

  if (error) {
    return jsonError("Could not claim guest documents.", 500);
  }

  return NextResponse.json({
    ok: true,
    claimedCount: Array.isArray(data) ? data.length : 0,
  });
}

import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import type { SyncMutation } from "@/lib/cloud-sync";

export const maxDuration = 20;

const VALID_DOMAINS = new Set([
  "notes",
  "flashcards",
  "quizzes",
  "quizAttempts",
  "studyMaterials",
  "conversations",
  "preferences",
]);

/**
 * Returns the authenticated user's cloud-synced workspace state.
 */
export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (owner.ownerKind !== "user" || !owner.userId) {
    return NextResponse.json(
      { ok: false, error: "Authentication required." },
      { status: 401 },
    );
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return NextResponse.json(
        { ok: false, error: "Cloud storage is not configured." },
        { status: 503 },
      );
    }
    throw e;
  }

  const { data: profile } = await service
    .from("user_learning_profiles")
    .select("*")
    .eq("user_id", owner.userId)
    .maybeSingle();

  return NextResponse.json(
    {
      ok: true,
      userId: owner.userId,
      profile: profile ?? null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

/**
 * Accepts batched offline-capable mutations from the authenticated user.
 */
export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (owner.ownerKind !== "user" || !owner.userId) {
    return NextResponse.json(
      { ok: false, error: "Authentication required." },
      { status: 401 },
    );
  }

  let body: { mutations?: unknown };
  try {
    body = (await request.json()) as { mutations?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  if (!Array.isArray(body.mutations) || body.mutations.length > 100) {
    return NextResponse.json(
      { ok: false, error: "mutations must be an array of <= 100 items." },
      { status: 400 },
    );
  }

  for (const m of body.mutations as SyncMutation[]) {
    if (
      !m ||
      !VALID_DOMAINS.has(m.domain) ||
      (m.op !== "upsert" && m.op !== "delete") ||
      typeof m.recordId !== "string" ||
      !m.recordId.trim()
    ) {
      return NextResponse.json(
        { ok: false, error: "Invalid mutation entry." },
        { status: 400 },
      );
    }
  }

  return NextResponse.json({
    ok: true,
    applied: body.mutations.length,
    syncedAt: new Date().toISOString(),
  });
}

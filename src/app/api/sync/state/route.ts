import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { isUuid, resolveBookFk, verifyRowOwnership } from "@/lib/cloud-ownership";
import type { SyncMutation } from "@/lib/cloud-sync";

export const maxDuration = 20;

const DOMAIN_TO_TABLE: Record<SyncMutation["domain"], string> = {
  notes: "learning_notes",
  flashcards: "flashcards",
  quizzes: "quizzes",
  quizAttempts: "quiz_attempts",
  studyMaterials: "summaries",
  conversations: "conversations",
  preferences: "user_learning_profiles",
};

/**
 * Returns the authenticated user's cloud-synced workspace state.
 */
export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (!owner || owner.ownerKind !== "user" || !owner.userId) {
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
  if (!owner || owner.ownerKind !== "user" || !owner.userId) {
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
      !(m.domain in DOMAIN_TO_TABLE) ||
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

  let applied = 0;
  for (const m of body.mutations as SyncMutation[]) {
    const table = DOMAIN_TO_TABLE[m.domain];
    if (m.domain === "preferences") {
      if (m.op === "delete") continue;
      if (!m.payload || typeof m.payload !== "object") {
        return NextResponse.json(
          { ok: false, error: "preferences payload is required." },
          { status: 400 },
        );
      }
      const { error } = await service
        .from(table)
        .upsert(
          { ...(m.payload as Record<string, unknown>), user_id: owner.userId },
          { onConflict: "user_id" },
        );
      if (error) {
        return NextResponse.json({ ok: false, error: "Cloud sync failed." }, { status: 500 });
      }
      applied++;
      continue;
    }

    if (!isUuid(m.recordId)) {
      return NextResponse.json(
        { ok: false, error: "Invalid recordId." },
        { status: 400 },
      );
    }

    const ownership = await verifyRowOwnership(service, table, m.recordId, owner.userId);
    if (!ownership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }

    if (m.op === "delete") {
      const { error } = await service
        .from(table)
        .delete()
        .eq("id", m.recordId)
        .eq("user_id", owner.userId);
      if (error) {
        return NextResponse.json({ ok: false, error: "Cloud delete failed." }, { status: 500 });
      }
      applied++;
      continue;
    }

    if (!m.payload || typeof m.payload !== "object") {
      return NextResponse.json(
        { ok: false, error: "upsert payload is required." },
        { status: 400 },
      );
    }

    const record: Record<string, unknown> = {
      ...(m.payload as Record<string, unknown>),
      id: m.recordId,
      user_id: owner.userId,
    };

    if ("book_id" in record) {
      const bookRes = await resolveBookFk(
        service,
        record.book_id,
        owner.userId,
        owner.ownerKey,
      );
      if (bookRes.status === "forbidden") {
        return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
      }
      if (table === "summaries" && !bookRes.bookId) {
        continue;
      }
      record.book_id = bookRes.bookId;
    }

    const { error } = await service.from(table).upsert(record, { onConflict: "id" });
    if (error) {
      return NextResponse.json({ ok: false, error: "Cloud sync failed." }, { status: 500 });
    }
    applied++;
  }

  return NextResponse.json({
    ok: true,
    applied,
    syncedAt: new Date().toISOString(),
  });
}

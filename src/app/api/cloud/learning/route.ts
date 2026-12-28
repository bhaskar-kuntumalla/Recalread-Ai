import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";

export const maxDuration = 20;

const ALLOWED_TABLES = new Set([
  "flashcards",
  "quizzes",
  "quiz_attempts",
  "learning_notes",
  "bookmarks",
  "highlights",
  "reading_progress",
  "summaries",
]);

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (owner.ownerKind !== "user" || !owner.userId) {
    return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return NextResponse.json({ ok: false, error: "Cloud storage not configured." }, { status: 503 });
    }
    throw e;
  }

  const uid = owner.userId;
  const [fc, qz, qa, ln, bm, hl, rp, sm] = await Promise.all([
    service.from("flashcards").select("*").eq("user_id", uid),
    service.from("quizzes").select("*").eq("user_id", uid),
    service.from("quiz_attempts").select("*").eq("user_id", uid),
    service.from("learning_notes").select("*").eq("user_id", uid),
    service.from("bookmarks").select("*").eq("user_id", uid),
    service.from("highlights").select("*").eq("user_id", uid),
    service.from("reading_progress").select("*").eq("user_id", uid),
    service.from("summaries").select("*").eq("user_id", uid),
  ]);

  return NextResponse.json(
    {
      ok: true,
      flashcards: fc.data ?? [],
      quizzes: qz.data ?? [],
      quizAttempts: qa.data ?? [],
      learningNotes: ln.data ?? [],
      bookmarks: bm.data ?? [],
      highlights: hl.data ?? [],
      readingProgress: rp.data ?? [],
      summaries: sm.data ?? [],
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (owner.ownerKind !== "user" || !owner.userId) {
    return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
  }

  let body: { table?: string; op?: "upsert" | "delete"; record?: Record<string, unknown>; id?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  if (!body.table || !ALLOWED_TABLES.has(body.table)) {
    return NextResponse.json({ ok: false, error: "Unsupported table." }, { status: 400 });
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return NextResponse.json({ ok: false, error: "Cloud storage not configured." }, { status: 503 });
    }
    throw e;
  }

  if (body.op === "delete") {
    if (!body.id) {
      return NextResponse.json({ ok: false, error: "id is required for delete." }, { status: 400 });
    }
    const { error } = await service
      .from(body.table)
      .delete()
      .eq("id", body.id)
      .eq("user_id", owner.userId);
    if (error) {
      return NextResponse.json({ ok: false, error: "Delete failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, deletedId: body.id });
  }

  if (!body.record || typeof body.record !== "object") {
    return NextResponse.json({ ok: false, error: "record is required." }, { status: 400 });
  }

  const payload = { ...body.record, user_id: owner.userId };
  const { data, error } = await service
    .from(body.table)
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: "Cloud save failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, record: data });
}

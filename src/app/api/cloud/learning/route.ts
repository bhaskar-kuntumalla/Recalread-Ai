import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { isUuid, resolveBookFk, verifyRowOwnership } from "@/lib/cloud-ownership";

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

const TABLES_REQUIRING_BOOK_ID = new Set([
  "reading_progress",
  "highlights",
  "bookmarks",
  "summaries",
]);

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (!owner || owner.ownerKind !== "user" || !owner.userId) {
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
  if (!owner || owner.ownerKind !== "user" || !owner.userId) {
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
    if (body.table === "reading_progress") {
      const bookResolution = await resolveBookFk(
        service,
        body.id,
        owner.userId,
        owner.ownerKey,
      );
      if (bookResolution.status === "forbidden") {
        return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
      }
      if (!bookResolution.bookId) {
        return NextResponse.json({ ok: true, deletedId: body.id });
      }
      const { error } = await service
        .from("reading_progress")
        .delete()
        .eq("book_id", bookResolution.bookId)
        .eq("user_id", owner.userId);
      if (error) {
        return NextResponse.json({ ok: false, error: "Delete failed." }, { status: 500 });
      }
      return NextResponse.json({ ok: true, deletedId: body.id });
    }

    if (!isUuid(body.id)) {
      return NextResponse.json({ ok: false, error: "Invalid id." }, { status: 400 });
    }
    const ownership = await verifyRowOwnership(service, body.table, body.id, owner.userId);
    if (!ownership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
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

  const record: Record<string, unknown> = { ...body.record };

  if (body.table !== "reading_progress" && typeof record.id === "string" && record.id.trim()) {
    if (!isUuid(record.id)) {
      return NextResponse.json({ ok: false, error: "Invalid record id." }, { status: 400 });
    }
    const ownership = await verifyRowOwnership(service, body.table, record.id.trim(), owner.userId);
    if (!ownership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
  }

  if (body.table === "quiz_attempts" && typeof record.quiz_id === "string" && record.quiz_id.trim()) {
    if (!isUuid(record.quiz_id)) {
      return NextResponse.json({ ok: false, error: "Invalid quiz_id." }, { status: 400 });
    }
    const quizOwnership = await verifyRowOwnership(
      service,
      "quizzes",
      record.quiz_id.trim(),
      owner.userId,
    );
    if (!quizOwnership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
  }

  if ("book_id" in record || TABLES_REQUIRING_BOOK_ID.has(body.table)) {
    const bookRes = await resolveBookFk(
      service,
      record.book_id,
      owner.userId,
      owner.ownerKey,
    );
    if (bookRes.status === "forbidden") {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
    if (TABLES_REQUIRING_BOOK_ID.has(body.table) && !bookRes.bookId) {
      return NextResponse.json({ ok: true, skipped: true, reason: "book_not_in_cloud" });
    }
    record.book_id = bookRes.bookId;
  }

  if (body.table === "quizzes" && "questions" in record && !("questions_json" in record)) {
    record.questions_json = record.questions;
    delete record.questions;
  }
  if (body.table === "quiz_attempts" && "answers" in record && !("answers_json" in record)) {
    record.answers_json = record.answers;
    delete record.answers;
  }

  const payload = { ...record, user_id: owner.userId };
  const onConflict = body.table === "reading_progress" ? "user_id,book_id" : "id";
  const { data, error } = await service
    .from(body.table)
    .upsert(payload, { onConflict })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: "Cloud save failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, record: data });
}

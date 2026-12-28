import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { isUuid, resolveBookFk, verifyRowOwnership } from "@/lib/cloud-ownership";

export const maxDuration = 20;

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

  const [convs, msgs] = await Promise.all([
    service
      .from("conversations")
      .select("*")
      .eq("user_id", owner.userId)
      .order("updated_at", { ascending: false }),
    service
      .from("messages")
      .select("*")
      .eq("user_id", owner.userId)
      .order("created_at", { ascending: true }),
  ]);

  return NextResponse.json(
    {
      ok: true,
      conversations: convs.data ?? [],
      messages: msgs.data ?? [],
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

  let body: {
    op?: "upsert_conversation" | "upsert_message" | "delete_conversation";
    record?: Record<string, unknown>;
    id?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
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

  if (body.op === "delete_conversation" && body.id) {
    if (!isUuid(body.id)) {
      return NextResponse.json({ ok: false, error: "Invalid conversation id." }, { status: 400 });
    }
    const ownership = await verifyRowOwnership(service, "conversations", body.id, owner.userId);
    if (!ownership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
    const { error } = await service
      .from("conversations")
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

  const table = body.op === "upsert_message" ? "messages" : "conversations";
  const record: Record<string, unknown> = { ...body.record };

  if (typeof record.id === "string" && record.id.trim()) {
    if (!isUuid(record.id)) {
      return NextResponse.json({ ok: false, error: "Invalid record id." }, { status: 400 });
    }
    const ownership = await verifyRowOwnership(service, table, record.id.trim(), owner.userId);
    if (!ownership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
  }

  if (table === "messages") {
    if (typeof record.conversation_id !== "string" || !isUuid(record.conversation_id)) {
      return NextResponse.json({ ok: false, error: "Valid conversation_id is required." }, { status: 400 });
    }
    const convOwnership = await verifyRowOwnership(
      service,
      "conversations",
      record.conversation_id.trim(),
      owner.userId,
    );
    if (!convOwnership.ok) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
  } else if (record.context_type === "book") {
    const bookRes = await resolveBookFk(
      service,
      record.book_id,
      owner.userId,
      owner.ownerKey,
    );
    if (bookRes.status === "forbidden") {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }
    if (bookRes.bookId) {
      record.book_id = bookRes.bookId;
      record.image_id = null;
    } else {
      // Local-only book not yet in cloud: keep conversation valid under context_isolation CHECK
      record.context_type = "general";
      record.book_id = null;
      record.image_id = null;
    }
  }

  const { data, error } = await service
    .from(table)
    .upsert({ ...record, user_id: owner.userId }, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: "Cloud save failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, record: data });
}

import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { isUuid, resolveBookFk, verifyRowOwnership } from "@/lib/cloud-ownership";
import { getOwnedDocument } from "@/lib/pdf-documents";

export const maxDuration = 20;

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    (typeof err.message === "string" && err.message.includes("pdf_document_id"))
  );
}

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
  } else {
    if (record.context_type === "book") {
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

    if ("pdf_document_id" in record) {
      const rawDocId = record.pdf_document_id;
      if (rawDocId === null || rawDocId === undefined || rawDocId === "") {
        record.pdf_document_id = null;
      } else if (typeof rawDocId !== "string" || !isUuid(rawDocId)) {
        return NextResponse.json({ ok: false, error: "Invalid pdf_document_id." }, { status: 400 });
      } else {
        const ownedDoc = await getOwnedDocument(service, rawDocId.trim(), owner.ownerKey);
        if (!ownedDoc) {
          // Verify whether the document belongs to another owner vs was simply deleted.
          const { data: existingDoc } = await service
            .from("pdf_documents")
            .select("id")
            .eq("id", rawDocId.trim())
            .maybeSingle();
          if (existingDoc) {
            return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
          }
          record.pdf_document_id = null;
        } else {
          record.pdf_document_id = ownedDoc.id;
        }
      }
    }
  }

  let { data, error } = await service
    .from(table)
    .upsert({ ...record, user_id: owner.userId }, { onConflict: "id" })
    .select("*")
    .single();

  if (table === "conversations" && error && "pdf_document_id" in record && isMissingColumnError(error)) {
    const fallbackRecord = { ...record };
    delete fallbackRecord.pdf_document_id;
    ({ data, error } = await service
      .from(table)
      .upsert({ ...fallbackRecord, user_id: owner.userId }, { onConflict: "id" })
      .select("*")
      .single());
  }

  if (error) {
    return NextResponse.json({ ok: false, error: "Cloud save failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, record: data });
}

export async function PATCH(request: NextRequest) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (!owner || owner.ownerKind !== "user" || !owner.userId) {
    return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
  }

  let body: { id?: unknown; pdf_document_id?: unknown; resource_name?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  if (typeof body.id !== "string" || !isUuid(body.id)) {
    return NextResponse.json({ ok: false, error: "Valid conversation id is required." }, { status: 400 });
  }
  const convId = body.id.trim();

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return NextResponse.json({ ok: false, error: "Cloud storage not configured." }, { status: 503 });
    }
    throw e;
  }

  const ownership = await verifyRowOwnership(service, "conversations", convId, owner.userId);
  if (!ownership.ok) {
    return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("pdf_document_id" in body) {
    if (body.pdf_document_id === null || body.pdf_document_id === "") {
      patch.pdf_document_id = null;
    } else if (typeof body.pdf_document_id !== "string" || !isUuid(body.pdf_document_id)) {
      return NextResponse.json({ ok: false, error: "Invalid pdf_document_id." }, { status: 400 });
    } else {
      const ownedDoc = await getOwnedDocument(service, body.pdf_document_id.trim(), owner.ownerKey);
      if (!ownedDoc) {
        const { data: existingDoc } = await service
          .from("pdf_documents")
          .select("id")
          .eq("id", body.pdf_document_id.trim())
          .maybeSingle();
        if (existingDoc) {
          return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
        }
        patch.pdf_document_id = null;
      } else {
        patch.pdf_document_id = ownedDoc.id;
      }
    }
  }
  if (typeof body.resource_name === "string" || body.resource_name === null) {
    patch.resource_name = body.resource_name;
  }

  let { data, error } = await service
    .from("conversations")
    .update(patch)
    .eq("id", convId)
    .eq("user_id", owner.userId)
    .select("*")
    .single();

  if (error && "pdf_document_id" in patch && isMissingColumnError(error)) {
    const fallbackPatch = { ...patch };
    delete fallbackPatch.pdf_document_id;
    ({ data, error } = await service
      .from("conversations")
      .update(fallbackPatch)
      .eq("id", convId)
      .eq("user_id", owner.userId)
      .select("*")
      .single());
  }

  if (error) {
    return NextResponse.json({ ok: false, error: "Cloud update failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, record: data });
}

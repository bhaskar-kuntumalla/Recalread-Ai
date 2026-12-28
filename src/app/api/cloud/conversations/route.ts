import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";

export const maxDuration = 20;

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
  if (owner.ownerKind !== "user" || !owner.userId) {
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
  const { data, error } = await service
    .from(table)
    .upsert({ ...body.record, user_id: owner.userId }, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: "Cloud save failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, record: data });
}

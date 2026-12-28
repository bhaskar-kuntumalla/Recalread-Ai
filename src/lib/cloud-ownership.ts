import type { SupabaseClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/**
 * Verifies that an existing row with `id` in `table` does not belong to a
 * different user. Returns `{ ok: false, status: 403 }` if owned by someone else.
 */
export async function verifyRowOwnership(
  service: SupabaseClient,
  table: string,
  id: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: 403 }> {
  const { data } = await service
    .from(table)
    .select("user_id")
    .eq("id", id)
    .maybeSingle();

  if (data && typeof data.user_id === "string" && data.user_id !== userId) {
    return { ok: false, status: 403 };
  }
  return { ok: true };
}

export type BookFkResolution =
  | { status: "none"; bookId: null }
  | { status: "ok"; bookId: string }
  | { status: "missing"; bookId: null }
  | { status: "forbidden" };

/**
 * Resolves a client `book_id` (which may be a `public.books.id`, a
 * `public.pdf_documents.id`, or `cloud_<id>`) against `public.books` and
 * `public.pdf_documents`. Enforces ownership (`403` on foreign IDs) and
 * ensures a `public.books` row exists for owned `pdf_documents` so child
 * table FKs never fail with 500.
 */
export async function resolveBookFk(
  service: SupabaseClient,
  rawBookId: unknown,
  userId: string,
  ownerKey: string,
): Promise<BookFkResolution> {
  if (rawBookId === null || rawBookId === undefined || rawBookId === "") {
    return { status: "none", bookId: null };
  }
  if (typeof rawBookId !== "string") {
    return { status: "missing", bookId: null };
  }

  const candidateId = rawBookId.startsWith("cloud_")
    ? rawBookId.slice("cloud_".length).trim()
    : rawBookId.trim();

  if (!isUuid(candidateId)) {
    return { status: "missing", bookId: null };
  }

  const { data: bookRow } = await service
    .from("books")
    .select("id, user_id")
    .eq("id", candidateId)
    .maybeSingle();

  if (bookRow) {
    if (bookRow.user_id !== userId) {
      return { status: "forbidden" };
    }
    return { status: "ok", bookId: candidateId };
  }

  const { data: pdfRow } = await service
    .from("pdf_documents")
    .select("id, owner_key, file_name, storage_path, byte_size, page_count, status, last_error, created_at, updated_at")
    .eq("id", candidateId)
    .maybeSingle();

  if (!pdfRow) {
    return { status: "missing", bookId: null };
  }

  if (pdfRow.owner_key !== ownerKey) {
    return { status: "forbidden" };
  }

  const fileName = String(pdfRow.file_name || "document.pdf");
  const title = fileName.replace(/\.pdf$/i, "") || fileName;
  const { error: bridgeErr } = await service.from("books").upsert(
    {
      id: pdfRow.id,
      user_id: userId,
      title,
      file_storage_path: pdfRow.storage_path,
      file_name: fileName,
      mime_type: "application/pdf",
      file_size_bytes: Math.max(1, Number(pdfRow.byte_size) || 1),
      sha256_hash: "",
      page_count:
        typeof pdfRow.page_count === "number" && pdfRow.page_count > 0
          ? pdfRow.page_count
          : null,
      extraction_status: pdfRow.status === "failed" ? "failed" : "ready",
      extraction_error: pdfRow.last_error ?? null,
      created_at: pdfRow.created_at,
      updated_at: pdfRow.updated_at,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );

  if (bridgeErr) {
    return { status: "missing", bookId: null };
  }

  return { status: "ok", bookId: candidateId };
}

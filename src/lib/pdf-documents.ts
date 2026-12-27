// Server-only: owner-scoped access to PDF document rows. Every lookup filters on the
// server-derived owner key, so a valid document ID alone is never enough to read or change it.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A validating document whose last update is older than this is treated as abandoned,
// so a crashed request cannot block a document forever.
export const VALIDATION_STALE_MS = 2 * 60 * 1000;

export type PdfDocumentStatus =
  | "uploaded"
  | "validating"
  | "ocr_pending"
  | "ocr_running"
  | "ready"
  | "failed";

export type PdfDocumentRow = {
  id: string;
  owner_key: string;
  owner_kind: "guest" | "user";
  file_name: string;
  storage_path: string;
  byte_size: number;
  page_count: number | null;
  status: PdfDocumentStatus;
  has_extractable_text: boolean | null;
  last_error: string | null;
  updated_at: string;
};

export const PDF_DOCUMENT_COLUMNS =
  "id, owner_key, owner_kind, file_name, storage_path, byte_size, page_count, status, has_extractable_text, last_error, updated_at";

/** Returns the document only when it belongs to this owner. Null covers both "missing" and "not yours". */
export async function getOwnedDocument(
  service: SupabaseClient,
  documentId: string,
  ownerKey: string
): Promise<PdfDocumentRow | null> {
  const { data, error } = await service
    .from("pdf_documents")
    .select(PDF_DOCUMENT_COLUMNS)
    .eq("id", documentId)
    .eq("owner_key", ownerKey)
    .maybeSingle();
  if (error) throw new Error("document lookup failed");
  return (data as PdfDocumentRow | null) ?? null;
}

/** Public view of a document. Never includes the storage path or owner key. */
export function toPublicDocument(row: PdfDocumentRow) {
  return {
    id: row.id,
    fileName: row.file_name,
    byteSize: row.byte_size,
    pageCount: row.page_count,
    status: row.status,
    hasExtractableText: row.has_extractable_text,
    lastError: row.status === "failed" ? row.last_error : null,
  };
}

export function jsonError(message: string, status: number, code?: string): NextResponse {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

// Server-only: one bounded OCR step per request. The browser calls this repeatedly until the
// document is ready. Supabase is the source of truth. No work outlives the request.
//
// Duplicate-submission protection:
//   * submission_key is persisted under the lease BEFORE any Sarvam call and reused on re-claim.
//   * The chunk PDF for a key is stored once in private storage, so a replayed key sends the same body.
//   * The job ID is saved under the lease. If that write is lost, the next claim replays the key.
//
// Stale-write protection:
//   * Polling results are written only where sarvam_job_id still matches the polled job.
//   * A new job ID is recorded only where lease_token still matches the claim.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PdfDocumentRow } from "@/lib/pdf-documents";
import { PDF_BUCKET } from "@/lib/supabase/service";
import { OCR_CHUNK_PAGES, computeChunkRanges, extractPdfPageRange } from "@/lib/pdf-chunks";
import { getChunkJobPages, getChunkJobState, submitChunkJob } from "@/lib/sarvam-chunk-ocr";

export const OCR_LEASE_SECONDS = 240;
export const OCR_MAX_ATTEMPTS = 3;
// A submitted job that has not completed within this time is treated as failed and retried.
export const OCR_JOB_MAX_AGE_MS = 30 * 60 * 1000;
// Work budget inside one request. Stays below the route's maxDuration (60 s).
const STEP_BUDGET_MS = 35000;
// Starting a submission needs this much headroom (download, extract, upload, submit timeout).
const SUBMIT_HEADROOM_MS = 25000;
const POLL_CHUNKS_PER_STEP = 3;
const CHUNK_OBJECT_DIR = "ocr-chunks";
export const DEFAULT_OCR_LANGUAGE = "en-IN";

export type ChunkRow = {
  id: string;
  document_id: string;
  chunk_index: number;
  start_page: number;
  end_page: number;
  status: "pending" | "processing" | "done" | "failed";
  attempts: number;
  lease_token: string | null;
  sarvam_job_id: string | null;
  submission_key: string | null;
  job_submitted_at: string | null;
  last_error: string | null;
};

export type OcrProgress = {
  total: number;
  done: number;
  processing: number;
  pending: number;
  failed: number;
  pagesReady: number;
  pagesTotal: number;
};

export type OcrStepOutcome = {
  state: "continue" | "ready" | "failed";
  progress: OcrProgress;
  message: string | null;
};

const CHUNK_COLUMNS =
  "id, document_id, chunk_index, start_page, end_page, status, attempts, lease_token, sarvam_job_id, submission_key, job_submitted_at, last_error";

function chunkObjectPath(documentId: string, chunkIndex: number, submissionKey: string): string {
  return `${CHUNK_OBJECT_DIR}/${documentId}/${chunkIndex}-${submissionKey}.pdf`;
}

export async function getOcrProgress(service: SupabaseClient, documentId: string): Promise<OcrProgress> {
  const { data, error } = await service
    .from("pdf_ocr_chunks")
    .select("status, start_page, end_page")
    .eq("document_id", documentId);
  if (error) throw new Error("progress lookup failed");
  const rows = (data ?? []) as { status: string; start_page: number; end_page: number }[];
  const progress: OcrProgress = { total: rows.length, done: 0, processing: 0, pending: 0, failed: 0, pagesReady: 0, pagesTotal: 0 };
  for (const r of rows) {
    const pages = r.end_page - r.start_page + 1;
    progress.pagesTotal += pages;
    if (r.status === "done") {
      progress.done++;
      progress.pagesReady += pages;
    } else if (r.status === "processing") progress.processing++;
    else if (r.status === "pending") progress.pending++;
    else if (r.status === "failed") progress.failed++;
  }
  return progress;
}

/** Creates the chunk rows once. The unique (document_id, chunk_index) constraint makes this safe to repeat. */
async function ensureChunks(service: SupabaseClient, doc: PdfDocumentRow): Promise<void> {
  if (!doc.page_count) throw new Error("document has no page count");
  const { count, error: countError } = await service
    .from("pdf_ocr_chunks")
    .select("id", { count: "exact", head: true })
    .eq("document_id", doc.id);
  if (countError) throw new Error("chunk lookup failed");
  if ((count ?? 0) > 0) return;

  const rows = computeChunkRanges(doc.page_count, OCR_CHUNK_PAGES).map((r) => ({
    document_id: doc.id,
    chunk_index: r.chunkIndex,
    start_page: r.startPage,
    end_page: r.endPage,
    status: "pending",
  }));
  const { error } = await service
    .from("pdf_ocr_chunks")
    .upsert(rows, { onConflict: "document_id,chunk_index", ignoreDuplicates: true });
  if (error) throw new Error("chunk creation failed");
}

/**
 * Chunks left in "processing" with no job, an expired lease and no attempts remaining can never be
 * claimed again. Mark them failed so the document reaches a terminal state instead of waiting forever.
 */
async function failExhaustedStaleChunks(service: SupabaseClient, documentId: string): Promise<void> {
  const now = new Date().toISOString();
  await service
    .from("pdf_ocr_chunks")
    .update({
      status: "failed",
      lease_token: null,
      lease_expires_at: null,
      last_error: "Processing was interrupted repeatedly. Use retry to try again.",
      updated_at: now,
    })
    .eq("document_id", documentId)
    .eq("status", "processing")
    .is("sarvam_job_id", null)
    .gte("attempts", OCR_MAX_ATTEMPTS)
    .lt("lease_expires_at", now);
}

/**
 * A job attempt failed. Clears the job and its key so the next attempt gets a fresh job.
 * Re-queues the chunk if attempts remain, otherwise marks it failed.
 * The write is applied only if this job is still the chunk's current job.
 */
async function failAttempt(service: SupabaseClient, chunk: ChunkRow, message: string, jobId: string): Promise<void> {
  const exhausted = chunk.attempts >= OCR_MAX_ATTEMPTS;
  const { data } = await service
    .from("pdf_ocr_chunks")
    .update({
      status: exhausted ? "failed" : "pending",
      sarvam_job_id: null,
      submission_key: null,
      job_submitted_at: null,
      lease_token: null,
      lease_expires_at: null,
      last_error: message.slice(0, 300),
      updated_at: new Date().toISOString(),
    })
    .eq("id", chunk.id)
    .eq("status", "processing")
    .eq("sarvam_job_id", jobId)
    .select("id");
  if (data && data.length > 0 && chunk.submission_key) {
    await service.storage
      .from(PDF_BUCKET)
      .remove([chunkObjectPath(chunk.document_id, chunk.chunk_index, chunk.submission_key)])
      .catch(() => undefined);
  }
}

async function pollInFlightChunks(
  service: SupabaseClient,
  apiKey: string,
  documentId: string,
  deadline: number
): Promise<void> {
  // Least recently touched first, so one stuck job cannot starve the others.
  const { data, error } = await service
    .from("pdf_ocr_chunks")
    .select(CHUNK_COLUMNS)
    .eq("document_id", documentId)
    .eq("status", "processing")
    .not("sarvam_job_id", "is", null)
    .order("updated_at", { ascending: true })
    .limit(POLL_CHUNKS_PER_STEP);
  if (error) throw new Error("in-flight lookup failed");

  for (const chunk of (data ?? []) as ChunkRow[]) {
    if (Date.now() > deadline) break;
    const jobId = chunk.sarvam_job_id as string;

    if (chunk.job_submitted_at && Date.now() - Date.parse(chunk.job_submitted_at) > OCR_JOB_MAX_AGE_MS) {
      await failAttempt(service, chunk, "OCR job did not finish in time.", jobId);
      continue;
    }

    const state = await getChunkJobState(apiKey, jobId);
    if (!state.ok) {
      if (!state.retryable) await failAttempt(service, chunk, state.error, jobId);
      continue; // retryable: leave the chunk for a later step
    }

    if (state.state === "pending" || state.state === "running") {
      // Renew the lease and touch updated_at so polling rotates across chunks.
      const now = new Date().toISOString();
      await service
        .from("pdf_ocr_chunks")
        .update({ lease_expires_at: new Date(Date.now() + OCR_LEASE_SECONDS * 1000).toISOString(), updated_at: now })
        .eq("id", chunk.id)
        .eq("sarvam_job_id", jobId)
        .eq("status", "processing");
      continue;
    }

    if (state.state === "failed") {
      await failAttempt(service, chunk, "OCR job failed on the service.", jobId);
      continue;
    }

    // completed or partially_completed: the page count and numbering are verified in getChunkJobPages.
    const expected = chunk.end_page - chunk.start_page + 1;
    const pages = await getChunkJobPages(apiKey, jobId, expected);
    if (!pages.ok) {
      if (!pages.retryable) await failAttempt(service, chunk, pages.error, jobId);
      continue;
    }

    const now = new Date().toISOString();
    const pageTexts = pages.pages.map((p) => ({
      page: chunk.start_page + p.localPage - 1, // original PDF page number
      text: p.text,
    }));
    const { data: saved } = await service
      .from("pdf_ocr_chunks")
      .update({
        status: "done",
        page_texts: pageTexts,
        lease_token: null,
        lease_expires_at: null,
        last_error: null,
        completed_at: now,
        updated_at: now,
      })
      .eq("id", chunk.id)
      .eq("sarvam_job_id", jobId)
      .eq("status", "processing")
      .select("id");
    if (saved && saved.length > 0 && chunk.submission_key) {
      // The result is saved, so the staged chunk PDF is no longer needed.
      await service.storage
        .from(PDF_BUCKET)
        .remove([chunkObjectPath(chunk.document_id, chunk.chunk_index, chunk.submission_key)])
        .catch(() => undefined);
    }
  }
}

async function submitNextChunk(
  service: SupabaseClient,
  apiKey: string,
  doc: PdfDocumentRow,
  languageCode: string,
  deadline: number
): Promise<void> {
  if (Date.now() > deadline - SUBMIT_HEADROOM_MS) return;

  const { data: claimedRows, error: claimError } = await service.rpc("claim_pdf_ocr_chunk", {
    p_document_id: doc.id,
    p_lease_seconds: OCR_LEASE_SECONDS,
    p_max_attempts: OCR_MAX_ATTEMPTS,
  });
  if (claimError) throw new Error("chunk claim failed");
  const claimed = (Array.isArray(claimedRows) ? claimedRows[0] : claimedRows) as ChunkRow | undefined;
  if (!claimed || !claimed.lease_token) return;
  const leaseToken = claimed.lease_token;

  const release = async (status: "pending" | "failed", message: string) => {
    // A chunk with no attempts left must not return to "pending", or it could never be claimed again.
    const finalStatus = status === "pending" && claimed.attempts >= OCR_MAX_ATTEMPTS ? "failed" : status;
    await service
      .from("pdf_ocr_chunks")
      .update({
        status: finalStatus,
        lease_token: null,
        lease_expires_at: null,
        last_error: message.slice(0, 300),
        updated_at: new Date().toISOString(),
      })
      .eq("id", claimed.id)
      .eq("lease_token", leaseToken);
  };

  // 1. Persist the idempotency key under the lease, BEFORE any Sarvam call.
  let submissionKey = claimed.submission_key;
  if (!submissionKey) {
    const newKey = randomUUID();
    const { data: keyed, error: keyError } = await service
      .from("pdf_ocr_chunks")
      .update({ submission_key: newKey, updated_at: new Date().toISOString() })
      .eq("id", claimed.id)
      .eq("lease_token", leaseToken)
      .select("id");
    if (keyError || !keyed || keyed.length === 0) return; // lease lost; nothing was sent to Sarvam
    submissionKey = newKey;
  }

  // 2. The chunk PDF for this key is stored once, so a replayed key always sends an identical body.
  const objectPath = chunkObjectPath(doc.id, claimed.chunk_index, submissionKey);
  let chunkBytes: Uint8Array;
  const stored = await service.storage.from(PDF_BUCKET).download(objectPath);
  if (stored.data) {
    chunkBytes = new Uint8Array(await stored.data.arrayBuffer());
  } else {
    const { data: blob, error: downloadError } = await service.storage.from(PDF_BUCKET).download(doc.storage_path);
    if (downloadError || !blob) {
      await release("pending", "The document could not be loaded. Will retry.");
      return;
    }
    try {
      const original = new Uint8Array(await blob.arrayBuffer());
      if (original.length !== doc.byte_size) {
        // The stored object no longer matches the validated file. Never OCR a different file.
        await release("failed", "The stored file no longer matches the validated PDF. Please upload it again.");
        return;
      }
      chunkBytes = await extractPdfPageRange(original, claimed.start_page, claimed.end_page);
    } catch {
      await release("failed", "Pages could not be extracted from this document.");
      return;
    }
    const { error: uploadError } = await service.storage
      .from(PDF_BUCKET)
      .upload(objectPath, chunkBytes, { contentType: "application/pdf", upsert: false });
    if (uploadError) {
      await release("pending", "Could not stage pages for OCR. Will retry.");
      return;
    }
  }

  // 3. Submit with the persisted key. A replay of the same key returns the original job.
  const submitted = await submitChunkJob({
    apiKey,
    pdfBytes: chunkBytes,
    fileName: `pages-${claimed.start_page}-${claimed.end_page}.pdf`,
    languageCode,
    idempotencyKey: submissionKey,
  });
  if (!submitted.ok) {
    // Keep the key on retryable errors: the request may have been accepted before the failure.
    await release(submitted.retryable ? "pending" : "failed", submitted.error);
    return;
  }

  // 4. Record the job under the lease. If this write is lost, the next claim replays the same key.
  const now = new Date().toISOString();
  await service
    .from("pdf_ocr_chunks")
    .update({ sarvam_job_id: submitted.jobId, job_submitted_at: now, updated_at: now })
    .eq("id", claimed.id)
    .eq("lease_token", leaseToken);
}

/** Recomputes the document status from its chunks. */
async function refreshDocumentStatus(service: SupabaseClient, doc: PdfDocumentRow): Promise<OcrStepOutcome> {
  const progress = await getOcrProgress(service, doc.id);
  const finished = progress.total > 0 && progress.done === progress.total;
  const stuck = progress.pending === 0 && progress.processing === 0 && progress.failed > 0;

  if (finished) {
    await service
      .from("pdf_documents")
      .update({ status: "ready", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", doc.id)
      .in("status", ["ocr_pending", "ocr_running"]);
    return { state: "ready", progress, message: null };
  }

  if (stuck) {
    const message = "Some pages could not be read after several attempts. Use retry to try again.";
    await service
      .from("pdf_documents")
      .update({ status: "failed", last_error: message, updated_at: new Date().toISOString() })
      .eq("id", doc.id)
      .eq("status", "ocr_running");
    return { state: "failed", progress, message };
  }

  return { state: "continue", progress, message: null };
}

/**
 * One bounded OCR step: fail chunks that can never finish, poll in-flight jobs, optionally
 * submit one new chunk, then refresh the document status. Returns quickly so the browser calls again.
 */
export async function runOcrStep(
  service: SupabaseClient,
  apiKey: string,
  doc: PdfDocumentRow,
  languageCode: string = DEFAULT_OCR_LANGUAGE
): Promise<OcrStepOutcome> {
  const deadline = Date.now() + STEP_BUDGET_MS;

  if (doc.status === "ocr_pending") {
    await service
      .from("pdf_documents")
      .update({ status: "ocr_running", updated_at: new Date().toISOString() })
      .eq("id", doc.id)
      .eq("status", "ocr_pending");
  }

  await ensureChunks(service, doc);
  await failExhaustedStaleChunks(service, doc.id);
  await pollInFlightChunks(service, apiKey, doc.id, deadline);
  await submitNextChunk(service, apiKey, doc, languageCode, deadline);

  const current: PdfDocumentRow = { ...doc, status: "ocr_running" };
  return refreshDocumentStatus(service, current);
}

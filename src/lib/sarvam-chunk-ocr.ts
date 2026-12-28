// Server-only: Sarvam Document AI calls for one OCR chunk. Each call is short and bounded,
// so no single request waits for a whole job to finish. Polling happens across requests.
// Endpoints and fields follow the existing src/lib/sarvam-doc-ai.ts (api-subscription-key, job_state).
const DOC_AI_BASE = "https://api.sarvam.ai/doc-ai/v1/job";
const SUBMIT_TIMEOUT_MS = 20000;
const STATUS_TIMEOUT_MS = 8000;
const RESULTS_TIMEOUT_MS = 10000;

export const SARVAM_TERMINAL_OK = new Set(["completed", "partially_completed"]);
export const SARVAM_TERMINAL_FAILED = new Set(["failed", "rejected", "error", "cancelled"]);

export type ChunkSubmitResult = { ok: true; jobId: string } | { ok: false; error: string; retryable: boolean };
export type ChunkStatusResult =
  | { ok: true; state: "pending" | "running" | "completed" | "partially_completed" | "failed" }
  | { ok: false; error: string; retryable: boolean };
export type ChunkPageText = { localPage: number; text: string };
export type ChunkResultsResult =
  | { ok: true; pages: ChunkPageText[] }
  | { ok: false; error: string; retryable: boolean };

function errorResult(message: string, retryable: boolean) {
  return { ok: false as const, error: message, retryable };
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number) {
  const resp = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  return resp;
}

/** Submits one chunk PDF. The Idempotency-Key lets Sarvam return the same job for a repeated submit. */
export async function submitChunkJob(params: {
  apiKey: string;
  pdfBytes: Uint8Array;
  fileName: string;
  languageCode: string;
  idempotencyKey: string;
}): Promise<ChunkSubmitResult> {
  const form = new FormData();
  const blob = new Blob([params.pdfBytes as BlobPart], { type: "application/pdf" });
  form.append("file", blob, params.fileName);
  form.append("language", params.languageCode);
  form.append("output_format", "md");

  let resp: Response;
  try {
    resp = await fetchJson(
      `${DOC_AI_BASE}/parse`,
      {
        method: "POST",
        headers: { "api-subscription-key": params.apiKey, "Idempotency-Key": params.idempotencyKey },
        body: form,
      },
      SUBMIT_TIMEOUT_MS
    );
  } catch {
    return errorResult("Could not reach Sarvam Document AI. Will retry.", true);
  }
  if (resp.status === 401 || resp.status === 403) {
    return errorResult("OCR service rejected the request. Check the server configuration.", false);
  }
  if (resp.status === 429) return errorResult("OCR service is busy. Will retry.", true);
  if (resp.status === 400 || resp.status === 422) return errorResult("OCR service rejected this document.", false);
  if (!resp.ok) return errorResult(`OCR service returned HTTP ${resp.status}. Will retry.`, true);

  const body = (await resp.json().catch(() => null)) as { job_id?: unknown } | null;
  if (!body || typeof body.job_id !== "string" || !body.job_id.trim()) {
    return errorResult("OCR service returned an unexpected response. Will retry.", true);
  }
  return { ok: true, jobId: body.job_id };
}

/** Reads the job state once. Does not wait. */
export async function getChunkJobState(apiKey: string, jobId: string): Promise<ChunkStatusResult> {
  let resp: Response;
  try {
    resp = await fetchJson(`${DOC_AI_BASE}/${encodeURIComponent(jobId)}/status`, {
      headers: { "api-subscription-key": apiKey },
    }, STATUS_TIMEOUT_MS);
  } catch {
    return errorResult("Could not check OCR progress. Will retry.", true);
  }
  if (resp.status === 404) return errorResult("OCR job was not found.", false);
  if (!resp.ok) return errorResult(`OCR status returned HTTP ${resp.status}. Will retry.`, true);

  const body = (await resp.json().catch(() => null)) as {
    job_state?: unknown;
    status?: unknown;
  } | null;
  const rawState =
    typeof body?.job_state === "string"
      ? body.job_state
      : typeof body?.status === "string"
        ? body.status
        : "";
  const state = rawState.toLowerCase();
  if (state === "completed") return { ok: true, state: "completed" };
  if (state === "partially_completed") return { ok: true, state: "partially_completed" };
  if (SARVAM_TERMINAL_FAILED.has(state)) return { ok: true, state: "failed" };
  if (state === "pending" || state === "running") return { ok: true, state };
  return errorResult("OCR status was unrecognised. Will retry.", true);
}

/**
 * Reads per-page text for a finished job. Page numbers are chunk-local (1..N). Pages are only
 * treated as blank when Sarvam reports their number. If numbers are missing, the page count
 * must match exactly, otherwise the chunk fails rather than guessing.
 */
export async function getChunkJobPages(
  apiKey: string,
  jobId: string,
  expectedPages: number
): Promise<ChunkResultsResult> {
  let resp: Response;
  try {
    resp = await fetchJson(`${DOC_AI_BASE}/${encodeURIComponent(jobId)}/results`, {
      headers: { "api-subscription-key": apiKey },
    }, RESULTS_TIMEOUT_MS);
  } catch {
    return errorResult("Could not read OCR results. Will retry.", true);
  }
  if (resp.status === 409) return errorResult("OCR results are not ready yet.", true);
  if (!resp.ok) return errorResult(`OCR results returned HTTP ${resp.status}. Will retry.`, true);

  const payload = (await resp.json().catch(() => null)) as { documents?: unknown } | null;
  if (!payload || !Array.isArray(payload.documents)) {
    return errorResult("OCR results had an unexpected format.", false);
  }

  const collected: { num: number | null; text: string }[] = [];
  for (const doc of payload.documents) {
    const pages = (doc as { pages?: unknown } | null)?.pages;
    if (!Array.isArray(pages)) continue;
    for (const page of pages) {
      const rec = page as { page_num?: unknown; blocks?: unknown } | null;
      if (!rec) continue;
      const blocks = Array.isArray(rec.blocks) ? (rec.blocks as Record<string, unknown>[]) : [];
      const text = blocks
        .filter((b) => b && typeof b.text === "string" && (b.text as string).trim())
        .sort((a, b) => {
          const ra = typeof a.reading_order === "number" ? a.reading_order : Number.MAX_SAFE_INTEGER;
          const rb = typeof b.reading_order === "number" ? b.reading_order : Number.MAX_SAFE_INTEGER;
          return ra - rb;
        })
        .map((b) => String(b.text).trim())
        .join("\n\n");
      collected.push({
        num: typeof rec.page_num === "number" && Number.isInteger(rec.page_num) ? rec.page_num : null,
        text,
      });
    }
  }

  const allNumbered = collected.length > 0 && collected.every((c) => c.num !== null);
  if (allNumbered) {
    const byPage = new Map<number, string>();
    for (const c of collected) {
      const n = c.num as number;
      if (n < 1 || n > expectedPages || byPage.has(n)) {
        return errorResult("OCR page numbers did not match the chunk. Will retry.", true);
      }
      byPage.set(n, c.text);
    }
    const pages: ChunkPageText[] = [];
    for (let p = 1; p <= expectedPages; p++) {
      // A page Sarvam did not report is treated as blank only in this numbered case.
      pages.push({ localPage: p, text: byPage.get(p) ?? "" });
    }
    return { ok: true, pages };
  }

  if (collected.length !== expectedPages) {
    return errorResult("OCR returned a different number of pages than the chunk. Will retry.", true);
  }
  return {
    ok: true,
    pages: collected.map((c, i) => ({ localPage: i + 1, text: c.text })),
  };
}

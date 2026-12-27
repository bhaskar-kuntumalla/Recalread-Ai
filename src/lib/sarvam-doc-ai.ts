// Official Sarvam Document AI (Sarvam Vision) async REST helper.
// Docs: https://docs.sarvam.ai/api/api-guides-tutorials/document-intelligence/overview
// Lifecycle: POST /doc-ai/v1/job/parse -> GET /doc-ai/v1/job/{job_id}/status -> GET /doc-ai/v1/job/{job_id}/results

const DOC_AI_BASE = "https://api.sarvam.ai/doc-ai/v1/job";

// Serverless timing. The document-chat route sets maxDuration = 60, and the LLM answer
// step runs after OCR, so the OCR step is capped well below that.
// The submit is a non-idempotent job creation, so it is sent once and never retried.
const SUBMIT_TIMEOUT_MS = 15000;
const OCR_TOTAL_BUDGET_MS = 25000;
const POLL_INTERVAL_MS = 2000;
const STATUS_TIMEOUT_MS = 8000;
const RESULTS_TIMEOUT_MS = 10000;

export type DocAiParseResult =
  | { ok: true; text: string; jobId: string }
  | { ok: false; error: string; jobId?: string };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Documented Parse results shape: { documents: [{ pages: [{ page_num, blocks: [{ text, reading_order }] }] }] }.
 * Pages carry no markdown field; text is per block, ordered by reading_order.
 */
function extractTextFromDocumentsPayload(obj: Record<string, unknown>): string {
  if (!Array.isArray(obj.documents)) return "";
  const parts: string[] = [];
  for (const doc of obj.documents) {
    if (!doc || typeof doc !== "object") continue;
    const pages = (doc as Record<string, unknown>).pages;
    if (!Array.isArray(pages)) continue;
    for (const page of pages) {
      if (!page || typeof page !== "object") continue;
      const pageRec = page as Record<string, unknown>;
      const blocks = Array.isArray(pageRec.blocks) ? (pageRec.blocks as Record<string, unknown>[]) : [];
      const body = blocks
        .filter((b) => b && typeof b.text === "string" && b.text.trim())
        .sort((a, b) => {
          const ra = typeof a.reading_order === "number" ? a.reading_order : Number.MAX_SAFE_INTEGER;
          const rb = typeof b.reading_order === "number" ? b.reading_order : Number.MAX_SAFE_INTEGER;
          return ra - rb;
        })
        .map((b) => String(b.text).trim())
        .join("\n\n");
      if (!body) continue;
      const num = typeof pageRec.page_num === "number" ? pageRec.page_num : parts.length + 1;
      parts.push(`--- Page ${num} ---\n${body}`);
    }
  }
  return parts.join("\n\n");
}

function extractTextFromResultsPayload(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const obj = payload as Record<string, unknown>;

  const fromDocuments = extractTextFromDocumentsPayload(obj);
  if (fromDocuments) return fromDocuments;

  if (typeof obj.markdown === "string" && obj.markdown.trim()) return obj.markdown.trim();
  if (typeof obj.content === "string" && obj.content.trim()) return obj.content.trim();
  if (typeof obj.text === "string" && obj.text.trim()) return obj.text.trim();

  if (Array.isArray(obj.pages)) {
    const pageTexts = obj.pages
      .map((p, idx) => {
        if (!p || typeof p !== "object") return "";
        const rec = p as Record<string, unknown>;
        const body =
          (typeof rec.markdown === "string" && rec.markdown) ||
          (typeof rec.text === "string" && rec.text) ||
          (typeof rec.content === "string" && rec.content) ||
          "";
        if (!body.trim()) return "";
        const num = typeof rec.page_number === "number" ? rec.page_number : idx + 1;
        return `--- Page ${num} ---\n${body.trim()}`;
      })
      .filter(Boolean);
    if (pageTexts.length > 0) return pageTexts.join("\n\n");
  }

  return "";
}

/**
 * Attempts to parse a scanned/image-only PDF via Sarvam Document AI.
 * Bounded polling avoids hanging serverless requests; returns an honest error
 * if the job times out or fails.
 */
export async function parsePdfWithSarvamDocAi(params: {
  apiKey: string;
  fileBytes: Uint8Array;
  fileName: string;
  languageCode?: string;
}): Promise<DocAiParseResult> {
  const { apiKey, fileBytes, fileName, languageCode = "en-IN" } = params;

  const form = new FormData();
  const safeBytes = new Uint8Array(fileBytes);
  form.append(
    "file",
    new Blob([safeBytes], { type: "application/pdf" }),
    fileName || "document.pdf"
  );
  form.append("language", languageCode);
  form.append("output_format", "md");

  const startedAt = Date.now();
  const deadline = startedAt + OCR_TOTAL_BUDGET_MS;

  let submitResp: Response;
  try {
    submitResp = await fetch(`${DOC_AI_BASE}/parse`, {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
      signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return {
      ok: false,
      error: timedOut
        ? "Sarvam Document AI did not accept the PDF in time. Please retry."
        : "Could not reach Sarvam Document AI service.",
    };
  }

  const submitData = (await submitResp.json().catch(() => null)) as Record<string, unknown> | null;
  if (!submitResp.ok) {
    console.error("Sarvam Document AI submit error:", submitResp.status);
    return {
      ok: false,
      error: `Sarvam Document AI returned HTTP ${submitResp.status}.`,
    };
  }

  const jobId =
    typeof submitData?.job_id === "string"
      ? submitData.job_id
      : typeof submitData?.id === "string"
        ? submitData.id
        : "";
  if (!jobId) {
    return { ok: false, error: "Sarvam Document AI did not return a job ID." };
  }

  // Bounded polling under one overall deadline. Transient status errors are skipped,
  // while auth and not-found responses stop immediately because they cannot recover.
  let finished = false;
  let lastState = "unknown";
  while (Date.now() < deadline) {
    await sleep(Math.min(POLL_INTERVAL_MS, Math.max(0, deadline - Date.now())));
    if (Date.now() >= deadline) break;

    const remainingMs = Math.max(1000, deadline - Date.now());
    let statusResp: Response;
    try {
      statusResp = await fetch(`${DOC_AI_BASE}/${encodeURIComponent(jobId)}/status`, {
        method: "GET",
        headers: { "api-subscription-key": apiKey },
        signal: AbortSignal.timeout(Math.min(STATUS_TIMEOUT_MS, remainingMs)),
      });
    } catch {
      continue;
    }
    if (statusResp.status === 401 || statusResp.status === 403) {
      return { ok: false, jobId, error: "Sarvam Document AI rejected the API credentials." };
    }
    if (statusResp.status === 404) {
      return { ok: false, jobId, error: "Sarvam Document AI could not find the submitted job." };
    }
    if (!statusResp.ok) continue;

    const statusData = (await statusResp.json().catch(() => null)) as Record<string, unknown> | null;
    const rawState = String(statusData?.status || statusData?.state || "").toLowerCase();
    lastState = /^[a-z_]{1,40}$/.test(rawState) ? rawState : "unknown";

    // Terminal states for Parse, per docs: completed, partially_completed, failed, rejected.
    if (lastState === "completed" || lastState === "partially_completed") {
      finished = true;
      break;
    }
    if (lastState === "rejected") {
      return { ok: false, jobId, error: "Sarvam Document AI rejected this file. Check the format and size." };
    }
    if (lastState === "failed" || lastState === "error" || lastState === "cancelled") {
      return { ok: false, jobId, error: "Sarvam Document AI job failed to process this PDF." };
    }
  }

  if (!finished) {
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    return {
      ok: false,
      jobId,
      error:
        `Sarvam Document AI has not finished this scanned PDF after ${seconds} seconds (last status: ${lastState}). ` +
        "Large scans can take longer. Retrying submits a new job.",
    };
  }

  let resultsResp: Response;
  try {
    resultsResp = await fetch(`${DOC_AI_BASE}/${encodeURIComponent(jobId)}/results`, {
      method: "GET",
      headers: { "api-subscription-key": apiKey },
      signal: AbortSignal.timeout(RESULTS_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, jobId, error: "Failed to fetch Sarvam Document AI results." };
  }

  if (resultsResp.status === 409) {
    return { ok: false, jobId, error: "Sarvam Document AI results are not ready yet. Please retry shortly." };
  }
  if (!resultsResp.ok) {
    return { ok: false, jobId, error: `Could not fetch Document AI results (HTTP ${resultsResp.status}).` };
  }

  const resultsPayload: unknown = await resultsResp.json().catch(() => null);
  const extractedText = extractTextFromResultsPayload(resultsPayload);
  if (!extractedText) {
    return { ok: false, jobId, error: "Sarvam Document AI returned no readable text for this PDF." };
  }

  return { ok: true, text: extractedText, jobId };
}

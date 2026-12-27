// Official Sarvam Document AI (Sarvam Vision) async REST helper.
// Docs: https://docs.sarvam.ai/api/api-guides-tutorials/document-intelligence/overview
// Lifecycle: POST /doc-ai/v1/job/parse -> GET /doc-ai/v1/job/{job_id}/status -> GET /doc-ai/v1/job/{job_id}/results

import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";

const DOC_AI_BASE = "https://api.sarvam.ai/doc-ai/v1/job";
const MAX_POLL_ATTEMPTS = 8;
const POLL_DELAY_MS = 1800;

export type DocAiParseResult =
  | { ok: true; text: string; jobId: string }
  | { ok: false; error: string; jobId?: string };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTextFromResultsPayload(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const obj = payload as Record<string, unknown>;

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

  let submitResp: Response;
  try {
    submitResp = await fetchSarvamWithRetry({
      service: "Sarvam Document AI (submit)",
      url: `${DOC_AI_BASE}/parse`,
      init: {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
      },
      timeoutMs: 30000,
    });
  } catch {
    return { ok: false, error: "Could not reach Sarvam Document AI service." };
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

  let finished = false;
  for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
    await sleep(POLL_DELAY_MS);
    let statusResp: Response;
    try {
      statusResp = await fetch(`${DOC_AI_BASE}/${encodeURIComponent(jobId)}/status`, {
        method: "GET",
        headers: { "api-subscription-key": apiKey },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      continue;
    }
    if (!statusResp.ok) continue;

    const statusData = (await statusResp.json().catch(() => null)) as Record<string, unknown> | null;
    const state = String(statusData?.status || statusData?.state || "").toLowerCase();

    if (state === "completed" || state === "succeeded" || state === "done") {
      finished = true;
      break;
    }
    if (state === "failed" || state === "error" || state === "cancelled") {
      return { ok: false, jobId, error: "Sarvam Document AI job failed to process this PDF." };
    }
  }

  if (!finished) {
    return {
      ok: false,
      jobId,
      error: "Sarvam Document AI is still processing this scanned PDF. Please retry shortly.",
    };
  }

  let resultsResp: Response;
  try {
    resultsResp = await fetch(`${DOC_AI_BASE}/${encodeURIComponent(jobId)}/results`, {
      method: "GET",
      headers: { "api-subscription-key": apiKey },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { ok: false, jobId, error: "Failed to fetch Sarvam Document AI results." };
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

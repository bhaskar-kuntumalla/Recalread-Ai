"use client";
// Browser orchestration for chunked OCR. The server stores all progress, so calling this again
// after a refresh simply resumes. Processing pauses when the tab closes; the UI should say so.
// Not yet wired into the chat UI.

export type OcrProgressView = {
  total: number;
  done: number;
  processing: number;
  pending: number;
  failed: number;
  pagesReady: number;
  pagesTotal: number;
};

export type OcrRunResult =
  | { state: "ready"; progress: OcrProgressView }
  | { state: "failed"; progress: OcrProgressView; message: string | null }
  | { state: "stopped"; progress: OcrProgressView | null };

type StepResponse = { state: "continue" | "ready" | "failed"; progress: OcrProgressView; message: string | null };

const STEP_DELAY_MS = 1500;
const MAX_CONSECUTIVE_ERRORS = 4;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("aborted", "AbortError"));
    });
  });
}

/**
 * Calls the owner-checked OCR step until the document is ready, failed, or the caller aborts.
 * Each call does a bounded amount of work on the server.
 */
export async function runDocumentOcr(
  documentId: string,
  options: { signal?: AbortSignal; onProgress?: (p: OcrProgressView) => void; languageCode?: string } = {}
): Promise<OcrRunResult> {
  let errors = 0;
  let last: OcrProgressView | null = null;

  while (true) {
    if (options.signal?.aborted) return { state: "stopped", progress: last };

    let step: StepResponse;
    try {
      const resp = await fetch(`/api/documents/${documentId}/ocr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ languageCode: options.languageCode ?? "en-IN" }),
        signal: options.signal,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      step = (await resp.json()) as StepResponse;
      errors = 0;
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return { state: "stopped", progress: last };
      errors++;
      if (errors >= MAX_CONSECUTIVE_ERRORS) return { state: "stopped", progress: last };
      await sleep(STEP_DELAY_MS * errors, options.signal).catch(() => undefined);
      continue;
    }

    last = step.progress;
    options.onProgress?.(step.progress);

    if (step.state === "ready") return { state: "ready", progress: step.progress };
    if (step.state === "failed") return { state: "failed", progress: step.progress, message: step.message };

    await sleep(STEP_DELAY_MS, options.signal).catch(() => undefined);
  }
}

// Bounded retry helper for Sarvam upstream REST calls.
// Handles transient network errors (TypeError), gateway errors (502, 503, 504),
// and upstream rate limits (429) using bounded exponential backoff with jitter
// while honoring Retry-After when available. Never retries indefinitely.
// Never logs API keys, request payloads, or response text.

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_RETRY_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5000;
const MAX_ATTEMPTS = 3;

export type SarvamFetchOptions = {
  service: string;
  url: string;
  init: Omit<RequestInit, "signal">;
  timeoutMs: number;
  retryDelayMs?: number;
  maxAttempts?: number;
  fetchImpl?: typeof fetch;
};

function getSafeCauseCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const cause = (error as { cause?: unknown }).cause;
  if (!cause || typeof cause !== "object") return undefined;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" && code ? code.slice(0, 64) : undefined;
}

function isRetryableNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") return false;
  return error instanceof TypeError;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(baseDelayMs: number, attempt: number, retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader.trim());
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.round(seconds * 1000), MAX_RETRY_DELAY_MS);
    }
  }
  const exp = baseDelayMs * Math.pow(2, attempt - 1);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(exp + jitter, MAX_RETRY_DELAY_MS);
}

export async function fetchSarvamWithRetry(options: SarvamFetchOptions): Promise<Response> {
  const {
    service,
    url,
    init,
    timeoutMs,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    maxAttempts = MAX_ATTEMPTS,
    fetchImpl = fetch,
  } = options;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (RETRYABLE_STATUSES.has(response.status) && attempt < maxAttempts) {
        const delayMs = computeBackoffMs(
          retryDelayMs,
          attempt,
          response.headers.get("retry-after")
        );
        console.warn(
          `${service} transient upstream HTTP ${response.status} (attempt ${attempt}/${maxAttempts}); retrying in ${delayMs}ms.`
        );
        // Drain body quietly so sockets can be released cleanly before retrying.
        await response.arrayBuffer().catch(() => undefined);
        await sleep(delayMs);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const causeCode = getSafeCauseCode(error);
      const canRetry = isRetryableNetworkError(error) && attempt < maxAttempts;

      console.error(`${service} network error:`, {
        attempt,
        maxAttempts,
        errorName,
        ...(causeCode ? { causeCode } : {}),
        retrying: canRetry,
      });

      if (!canRetry) {
        throw error;
      }

      const delayMs = computeBackoffMs(retryDelayMs, attempt, null);
      await sleep(delayMs);
    }
  }

  throw lastError;
}

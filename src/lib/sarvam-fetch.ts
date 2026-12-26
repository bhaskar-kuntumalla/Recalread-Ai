// Bounded retry helper for Sarvam upstream REST calls (Mayura / Bulbul).
// Performs at most ONE retry after a transient network error (TypeError) or
// temporary gateway/availability status (502, 503, 504), with a short delay.
// Never logs API keys, request payloads, or response text.

const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const DEFAULT_RETRY_DELAY_MS = 350;
const MAX_ATTEMPTS = 2;

export type SarvamFetchOptions = {
  service: string;
  url: string;
  init: Omit<RequestInit, "signal">;
  timeoutMs: number;
  retryDelayMs?: number;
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

export async function fetchSarvamWithRetry(options: SarvamFetchOptions): Promise<Response> {
  const {
    service,
    url,
    init,
    timeoutMs,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    fetchImpl = fetch,
  } = options;

  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (RETRYABLE_STATUSES.has(response.status) && attempt < MAX_ATTEMPTS) {
        console.warn(
          `${service} transient upstream HTTP ${response.status} (attempt ${attempt}/${MAX_ATTEMPTS}); retrying in ${retryDelayMs}ms.`
        );
        // Drain body quietly so sockets can be released cleanly before retrying.
        await response.arrayBuffer().catch(() => undefined);
        await sleep(retryDelayMs);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const causeCode = getSafeCauseCode(error);
      const canRetry = isRetryableNetworkError(error) && attempt < MAX_ATTEMPTS;

      console.error(`${service} network error:`, {
        attempt,
        maxAttempts: MAX_ATTEMPTS,
        errorName,
        ...(causeCode ? { causeCode } : {}),
        retrying: canRetry,
      });

      if (!canRetry) {
        throw error;
      }

      await sleep(retryDelayMs);
    }
  }

  throw lastError;
}

// Official Sarvam Prism (Decisions API) server-side client.
// Docs: https://docs.sarvam.ai/api/token-factory/decisions-api
// Endpoint: POST https://api.sarvam.ai/v2/systemone

import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";

export const SARVAM_PRISM_URL = "https://api.sarvam.ai/v2/systemone";
export const SARVAM_PRISM_MODEL = "sarvam-prism";
const DEFAULT_TIMEOUT_MS = 45000;

export type PrismQuestionContent = string | Record<string, unknown> | unknown[];

export type PrismNoulQuestion = {
  type: "noul";
  instructions?: PrismQuestionContent;
  criteria?: {
    true?: string;
    false?: string;
  };
};

export type PrismChoiceQuestion = {
  type: "choice";
  instructions?: PrismQuestionContent;
  /** 2 to 255 option IDs mapped to their descriptions/conditions. */
  criteria: Record<string, string>;
};

export type PrismScoreQuestion = {
  type: "score";
  instructions?: PrismQuestionContent;
  /** 2 to 10 ordered level descriptions, lowest first. */
  criteria: string[];
};

export type PrismQuestion = PrismNoulQuestion | PrismChoiceQuestion | PrismScoreQuestion;

export type PrismRequest = {
  model: typeof SARVAM_PRISM_MODEL;
  state: PrismQuestionContent;
  questions: Record<string, PrismQuestion>;
};

export type PrismNoulAnswer = {
  type: "noul";
  noul: number;
};

export type PrismChoiceAnswer = {
  type: "choice";
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
};

export type PrismScoreAnswer = {
  type: "score";
  score: number;
  confidence: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
};

export type PrismAnswer = PrismNoulAnswer | PrismChoiceAnswer | PrismScoreAnswer;

export type PrismResponse = {
  model: string;
  answers: Record<string, PrismAnswer>;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
};

export type PrismErrorCode =
  | "missing_api_key"
  | "invalid_request"
  | "bad_request"
  | "auth_error"
  | "rate_limited"
  | "upstream_error"
  | "timeout"
  | "network_error"
  | "malformed_response";

export type PrismCallResult =
  | { ok: true; data: PrismResponse }
  | { ok: false; status: number; code: PrismErrorCode; error: string };

export type CallSarvamPrismOptions = {
  state: PrismQuestionContent;
  questions: Record<string, PrismQuestion>;
  timeoutMs?: number;
  maxAttempts?: number;
  /** Server-only override for tests; defaults to process.env.SARVAM_API_KEY. */
  apiKey?: string;
  /** Fetch injection for unit tests so no real API credits are consumed. */
  fetchImpl?: typeof fetch;
};

function validatePrismInput(
  state: PrismQuestionContent,
  questions: Record<string, PrismQuestion>
): string | null {
  if (typeof state === "string" && !state.trim()) {
    return "Prism state cannot be empty.";
  }
  if (state === null || state === undefined) {
    return "Prism state is required.";
  }
  if (!questions || typeof questions !== "object" || Array.isArray(questions)) {
    return "Prism questions must be an object.";
  }
  const entries = Object.entries(questions);
  if (entries.length === 0) {
    return "At least one Prism question is required.";
  }
  for (const [id, q] of entries) {
    if (!q || typeof q !== "object") {
      return `Invalid Prism question "${id}".`;
    }
    if (q.type === "choice") {
      const optionCount = q.criteria ? Object.keys(q.criteria).length : 0;
      if (optionCount < 2 || optionCount > 255) {
        return `Prism choice question "${id}" requires 2 to 255 criteria options.`;
      }
    } else if (q.type === "score") {
      const levelCount = Array.isArray(q.criteria) ? q.criteria.length : 0;
      if (levelCount < 2 || levelCount > 10) {
        return `Prism score question "${id}" requires 2 to 10 criteria levels.`;
      }
    } else if (q.type !== "noul") {
      return `Unsupported Prism question type for "${id}".`;
    }
  }
  return null;
}

/**
 * Calls Sarvam Prism (`POST /v2/systemone`) server-side with bounded retries
 * and normalized error handling. Never exposes API keys.
 */
export async function callSarvamPrism(
  options: CallSarvamPrismOptions
): Promise<PrismCallResult> {
  const apiKey = (options.apiKey ?? process.env.SARVAM_API_KEY ?? "").trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 500,
      code: "missing_api_key",
      error: "Sarvam Prism is not configured. Missing SARVAM_API_KEY.",
    };
  }

  const validationError = validatePrismInput(options.state, options.questions);
  if (validationError) {
    return {
      ok: false,
      status: 400,
      code: "invalid_request",
      error: validationError,
    };
  }

  const payload: PrismRequest = {
    model: SARVAM_PRISM_MODEL,
    state: options.state,
    questions: options.questions,
  };

  let resp: Response;
  try {
    resp = await fetchSarvamWithRetry({
      service: "Sarvam Prism",
      url: SARVAM_PRISM_URL,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify(payload),
      },
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxAttempts: options.maxAttempts,
      fetchImpl: options.fetchImpl,
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "UnknownError";
    if (name === "TimeoutError" || name === "AbortError") {
      return {
        ok: false,
        status: 504,
        code: "timeout",
        error: "Sarvam Prism request timed out. Please try again.",
      };
    }
    return {
      ok: false,
      status: 502,
      code: "network_error",
      error: "Could not reach Sarvam Prism. Please try again.",
    };
  }

  const rawText = await resp.text().catch(() => "");
  let parsed: unknown = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      return {
        ok: false,
        status: 502,
        code: "auth_error",
        error: "Sarvam Prism authentication failed. Check SARVAM_API_KEY.",
      };
    }
    if (resp.status === 429) {
      return {
        ok: false,
        status: 429,
        code: "rate_limited",
        error: "Sarvam Prism rate limit reached. Please try again shortly.",
      };
    }
    if (resp.status === 400 || resp.status === 422) {
      return {
        ok: false,
        status: 400,
        code: "bad_request",
        error: "Invalid request sent to Sarvam Prism.",
      };
    }
    return {
      ok: false,
      status: 502,
      code: "upstream_error",
      error: "Sarvam Prism is temporarily unavailable. Please try again.",
    };
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    !("answers" in parsed) ||
    !parsed.answers ||
    typeof parsed.answers !== "object" ||
    Array.isArray(parsed.answers)
  ) {
    return {
      ok: false,
      status: 502,
      code: "malformed_response",
      error: "Sarvam Prism returned an unexpected response format.",
    };
  }

  return {
    ok: true,
    data: parsed as PrismResponse,
  };
}

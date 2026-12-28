import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest, NextResponse } from "next/server";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { enforceRateLimit } from "@/lib/rate-limit";

// Official Sarvam Translate (Mayura) REST API.
// Docs: https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura
const SARVAM_TRANSLATE_URL = "https://api.sarvam.ai/translate";
const MAYURA_MODEL = "mayura:v1";
const MAX_INPUT_CHARS = 1000;

// Officially supported `mayura:v1` language codes.
// en-IN, bn-IN, gu-IN, hi-IN, kn-IN, ml-IN, mr-IN, od-IN, pa-IN, ta-IN, te-IN
const TRANSLATE_LANGUAGES = new Set([
  "en-IN",
  "bn-IN",
  "gu-IN",
  "hi-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
]);

const ALLOWED_MODES = new Set([
  "formal",
  "modern-colloquial",
  "classic-colloquial",
  "code-mixed",
]);

const ALLOWED_OUTPUT_SCRIPTS = new Set([
  "roman",
  "fully-native",
  "spoken-form-in-native",
]);

const ALLOWED_NUMERALS_FORMATS = new Set(["international", "native"]);

type TranslateBody = {
  text?: unknown;
  input?: unknown;
  sourceLanguageCode?: unknown;
  targetLanguageCode?: unknown;
  source_language_code?: unknown;
  target_language_code?: unknown;
  mode?: unknown;
  outputScript?: unknown;
  output_script?: unknown;
  numeralsFormat?: unknown;
  numerals_format?: unknown;
  speakerGender?: unknown;
  speaker_gender?: unknown;
};

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string") return value.trim();
  }
  return null;
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  let body: TranslateBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError("Invalid request body.");
    }
    body = parsed as TranslateBody;
  } catch {
    return jsonError("Invalid request body.");
  }

  const rawText = pickString(body.text, body.input);
  if (rawText === null) {
    return jsonError("Please enter text to translate.");
  }
  const input = rawText.trim();
  if (!input) {
    return jsonError("Please enter text to translate.");
  }
  if (input.length > MAX_INPUT_CHARS) {
    return jsonError(
      `Text is too long for translation. Maximum ${MAX_INPUT_CHARS} characters per request.`
    );
  }

  const sourceLanguage = pickString(
    body.sourceLanguageCode,
    body.source_language_code
  );
  const targetLanguage = pickString(
    body.targetLanguageCode,
    body.target_language_code
  );

  if (!sourceLanguage) {
    return jsonError("Please select a source language.");
  }
  if (sourceLanguage !== "auto" && !TRANSLATE_LANGUAGES.has(sourceLanguage)) {
    return jsonError("Unsupported source language for Sarvam Mayura.");
  }
  if (!targetLanguage || !TRANSLATE_LANGUAGES.has(targetLanguage)) {
    return jsonError("Unsupported target language for Sarvam Mayura.");
  }
  if (sourceLanguage !== "auto" && sourceLanguage === targetLanguage) {
    return jsonError("Source and target languages must be different.");
  }

  const modeRaw = pickString(body.mode) || "formal";
  const mode = modeRaw.toLowerCase();
  if (!ALLOWED_MODES.has(mode)) {
    return jsonError("Unsupported translation mode.");
  }

  const outputScriptRaw = pickString(body.outputScript, body.output_script) || "fully-native";
  if (!ALLOWED_OUTPUT_SCRIPTS.has(outputScriptRaw)) {
    return jsonError("Unsupported output script.");
  }

  const numeralsRaw = pickString(body.numeralsFormat, body.numerals_format);
  if (numeralsRaw && !ALLOWED_NUMERALS_FORMATS.has(numeralsRaw)) {
    return jsonError("Unsupported numerals format.");
  }

  const speakerGender = pickString(body.speakerGender, body.speaker_gender);
  if (speakerGender && speakerGender !== "Male" && speakerGender !== "Female") {
    return jsonError("Unsupported speaker gender.");
  }

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError(
      "Translation service is not configured. Please add SARVAM_API_KEY on the server.",
      500
    );
  }

  const payload: Record<string, unknown> = {
    input,
    source_language_code: sourceLanguage,
    target_language_code: targetLanguage,
    model: MAYURA_MODEL,
    mode,
    output_script: outputScriptRaw,
  };
  if (numeralsRaw) payload.numerals_format = numeralsRaw;
  if (speakerGender) payload.speaker_gender = speakerGender;

  let upstream: Response;
  try {
    upstream = await fetchSarvamWithRetry({
      service: "Sarvam Mayura",
      url: SARVAM_TRANSLATE_URL,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify(payload),
      },
      timeoutMs: 30000,
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    if (name === "TimeoutError" || name === "AbortError") {
      return jsonError("Translation service timed out. Please try again.", 504);
    }
    return jsonError(
      "Could not reach the translation service. Please check your connection and try again.",
      502
    );
  }

  const responseText = await upstream.text();
  let data: unknown = null;
  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    data = null;
  }

  if (!upstream.ok) {
    // Never log input text or credentials. Only safe status/error metadata.
    const upstreamError =
      data && typeof data === "object"
        ? (data as { error?: { code?: unknown; message?: unknown } | unknown }).error
        : null;
    const safeCode =
      upstreamError && typeof upstreamError === "object"
        ? String((upstreamError as { code?: unknown }).code ?? "").slice(0, 80)
        : "";
    console.error("Sarvam Mayura API error:", upstream.status, safeCode);

    if (upstream.status === 401 || upstream.status === 403) {
      return jsonError(
        "Translation service authentication failed. Please check the Sarvam API key configuration.",
        502
      );
    }
    if (upstream.status === 429) {
      return jsonError(
        "Translation service rate limit reached. Please wait a moment and try again.",
        429
      );
    }
    if (upstream.status === 400 || upstream.status === 422) {
      return jsonError(
        "The translation request could not be processed. Check the text and selected languages.",
        400
      );
    }
    return jsonError(
      "Translation service is temporarily unavailable. Please try again.",
      502
    );
  }

  const obj = (data && typeof data === "object" ? data : {}) as {
    translated_text?: unknown;
    source_language_code?: unknown;
    request_id?: unknown;
  };
  if (typeof obj.translated_text !== "string" || !obj.translated_text.trim()) {
    return jsonError("Translation service returned an empty result. Please try again.", 502);
  }

  const detectedSource =
    typeof obj.source_language_code === "string" && obj.source_language_code
      ? obj.source_language_code
      : sourceLanguage;

  return NextResponse.json({
    translatedText: obj.translated_text.trim(),
    sourceLanguageCode: detectedSource,
    targetLanguageCode: targetLanguage,
    model: MAYURA_MODEL,
    mode,
    outputScript: outputScriptRaw,
    requestId: typeof obj.request_id === "string" ? obj.request_id : undefined,
  });
}

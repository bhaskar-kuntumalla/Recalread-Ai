import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest, NextResponse } from "next/server";
import { getSarvamLanguageByCode } from "@/lib/sarvam-options";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { enforceRateLimit } from "@/lib/rate-limit";
import { cleanTextForSpeech } from "@/lib/speech-text";

// Official Sarvam Bulbul REST text-to-speech API.
// Docs: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api
const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
const BULBUL_MODEL = "bulbul:v4-flash";
const MAX_TEXT_CHARS = 2500;

type SpeechBody = {
  text?: unknown;
  languageCode?: unknown;
  language_code?: unknown;
  voice?: unknown;
  speaker?: unknown;
  pace?: unknown;
};

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  let body: SpeechBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError("Invalid request body.");
    }
    body = parsed as SpeechBody;
  } catch {
    return jsonError("Invalid request body.");
  }

  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  const text = cleanTextForSpeech(rawText);
  if (!text) {
    return jsonError("Please enter text to convert to speech.");
  }
  if (text.length > MAX_TEXT_CHARS) {
    return jsonError(
      `Text is too long for speech. Maximum ${MAX_TEXT_CHARS} characters per request.`
    );
  }

  const languageCodeRaw =
    typeof body.languageCode === "string"
      ? body.languageCode
      : typeof body.language_code === "string"
        ? body.language_code
        : "";
  const language = getSarvamLanguageByCode(languageCodeRaw.trim());
  if (!language) {
    return jsonError(
      "Unsupported language. Choose one of the official Bulbul languages."
    );
  }

  const requestedVoice =
    typeof body.voice === "string"
      ? body.voice.trim()
      : typeof body.speaker === "string"
        ? body.speaker.trim()
        : "";
  const voice = requestedVoice || language.voices[0].id;
  if (!language.voices.some((v) => v.id === voice)) {
    return jsonError("Unsupported voice for the selected language.");
  }

  const payload: Record<string, unknown> = {
    text,
    language_code: language.code,
    model: BULBUL_MODEL,
    speaker: voice,
    output_audio_codec: "wav",
  };

  if (typeof body.pace === "number") {
    if (!Number.isFinite(body.pace) || body.pace < 0.5 || body.pace > 2.0) {
      return jsonError("Pace must be between 0.5 and 2.0.");
    }
    payload.pace = body.pace;
  }

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError(
      "Speech service is not configured. Please add SARVAM_API_KEY on the server.",
      500
    );
  }

  let upstream: Response;
  try {
    upstream = await fetchSarvamWithRetry({
      service: "Sarvam Bulbul",
      url: SARVAM_TTS_URL,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify(payload),
      },
      timeoutMs: 60000,
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    if (name === "TimeoutError" || name === "AbortError") {
      return jsonError("Speech generation timed out. Please try again.", 504);
    }
    return jsonError(
      "Could not reach the speech service. Please check your connection and try again.",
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
    // Never log spoken text or credentials. Only safe status/error metadata.
    const upstreamError =
      data && typeof data === "object"
        ? (data as { error?: { code?: unknown; message?: unknown } | unknown }).error
        : null;
    const safeCode =
      upstreamError && typeof upstreamError === "object"
        ? String((upstreamError as { code?: unknown }).code ?? "").slice(0, 80)
        : "";
    console.error("Sarvam Bulbul API error:", upstream.status, safeCode);

    if (upstream.status === 401 || upstream.status === 403) {
      return jsonError(
        "Speech service authentication failed. Please check the Sarvam API key configuration.",
        502
      );
    }
    if (upstream.status === 429) {
      return jsonError(
        "Speech service rate limit reached. Please wait a moment and try again.",
        429
      );
    }
    if (upstream.status === 400 || upstream.status === 422) {
      return jsonError(
        "The speech request could not be processed. Check the text, language and voice.",
        400
      );
    }
    return jsonError("Speech service is temporarily unavailable. Please try again.", 502);
  }

  const obj = (data && typeof data === "object" ? data : {}) as {
    audios?: unknown;
    request_id?: unknown;
  };
  const audioBase64 =
    Array.isArray(obj.audios) && typeof obj.audios[0] === "string" ? obj.audios[0] : "";
  if (!audioBase64) {
    return jsonError("Speech service returned empty audio. Please try again.", 502);
  }

  let audio: Buffer;
  try {
    audio = Buffer.from(audioBase64, "base64");
  } catch {
    return jsonError("Speech service returned unreadable audio. Please try again.", 502);
  }
  if (audio.length < 44 || audio.subarray(0, 4).toString("latin1") !== "RIFF") {
    return jsonError("Speech service returned invalid audio. Please try again.", 502);
  }

  const headers: Record<string, string> = {
    "Content-Type": "audio/wav",
    "Content-Length": String(audio.length),
    "Cache-Control": "no-store",
  };
  if (typeof obj.request_id === "string") {
    headers["X-Speech-Request-Id"] = obj.request_id;
  }

  return new NextResponse(new Uint8Array(audio), {
    status: 200,
    headers,
  });
}

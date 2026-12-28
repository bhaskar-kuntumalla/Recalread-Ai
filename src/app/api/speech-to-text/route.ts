import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest, NextResponse } from "next/server";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { enforceRateLimit } from "@/lib/rate-limit";

// Official Sarvam Saaras REST speech-to-text API.
// Docs: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api
const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
const SAARAS_MODEL = "saaras:v4";
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB guard (REST limit is 30 seconds)

const ALLOWED_MODES = new Set([
  "transcribe",
  "translate",
  "verbatim",
  "translit",
  "codemix",
]);

const ALLOWED_LANGUAGE_CODES = new Set([
  "unknown",
  "en-IN",
  "hi-IN",
  "bn-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
  "gu-IN",
]);

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return jsonError("Expected multipart/form-data with an audio file.");
  }

  const file = incoming.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return jsonError("Please provide a valid audio recording.");
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return jsonError("Audio file is too large. Please keep recordings under 30 seconds.");
  }

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError(
      "Voice input is not configured. Please add SARVAM_API_KEY on the server.",
      500
    );
  }

  const requestedLang = String(incoming.get("languageCode") || "unknown").trim();
  const languageCode = ALLOWED_LANGUAGE_CODES.has(requestedLang) ? requestedLang : "unknown";

  const requestedMode = String(incoming.get("mode") || "codemix").trim().toLowerCase();
  const mode = ALLOWED_MODES.has(requestedMode) ? requestedMode : "codemix";

  const outgoing = new FormData();
  const fileName = file.name && file.name.trim() ? file.name : "recording.webm";
  // Sarvam Saaras rejects MIME types with codec parameters (e.g. "audio/webm;codecs=opus").
  const baseMime = (file.type || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
  const normalizedBlob = new Blob([await file.arrayBuffer()], { type: baseMime });
  outgoing.append("file", normalizedBlob, fileName);
  outgoing.append("model", SAARAS_MODEL);
  outgoing.append("mode", mode);
  if (languageCode !== "unknown") {
    outgoing.append("language_code", languageCode);
  } else {
    outgoing.append("language_code", "unknown");
  }

  let upstream: Response;
  try {
    upstream = await fetchSarvamWithRetry({
      service: "Sarvam Saaras",
      url: SARVAM_STT_URL,
      init: {
        method: "POST",
        headers: {
          "api-subscription-key": apiKey,
        },
        body: outgoing,
      },
      timeoutMs: 45000,
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    if (name === "TimeoutError" || name === "AbortError") {
      return jsonError("Speech recognition timed out. Please try again.", 504);
    }
    return jsonError(
      "Could not reach Sarvam speech recognition. Please check your connection and try again.",
      502
    );
  }

  const responseText = await upstream.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = responseText ? (JSON.parse(responseText) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }

  if (!upstream.ok) {
    const upstreamErr =
      data && typeof data.error === "object" && data.error !== null
        ? (data.error as { code?: unknown; message?: unknown; request_id?: unknown })
        : null;
    console.error("Sarvam Saaras API error:", upstream.status, upstreamErr?.code, upstreamErr?.message);
    if (upstream.status === 401 || upstream.status === 403) {
      return jsonError(
        "Speech recognition authentication failed. Check the Sarvam API key configuration.",
        502
      );
    }
    if (upstream.status === 429) {
      return jsonError("Speech recognition rate limit reached. Please try again shortly.", 429);
    }
    if (upstream.status === 400 || upstream.status === 422) {
      return jsonError(
        "Could not transcribe this audio. Try speaking clearly for up to 30 seconds.",
        400
      );
    }
    return jsonError("Speech recognition service is temporarily unavailable.", 502);
  }

  const transcript = typeof data?.transcript === "string" ? data.transcript.trim() : "";
  if (!transcript) {
    return jsonError("No speech was detected in the recording. Please try again.", 422);
  }

  return NextResponse.json({
    transcript,
    languageCode:
      typeof data?.language_code === "string" ? data.language_code : languageCode,
    model: SAARAS_MODEL,
    mode,
    requestId: typeof data?.request_id === "string" ? data.request_id : undefined,
  });
}

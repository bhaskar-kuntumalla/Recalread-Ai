import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest, NextResponse } from "next/server";
import { isValidUserChatImagePath } from "@/lib/chat-images";
import { detectKindFromBytes } from "@/lib/file-validation";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { enforceRateLimit } from "@/lib/rate-limit";
import { CHAT_IMAGES_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";

// Dedicated Image Intelligence endpoint using a Sarvam vision-capable model.
// Docs: https://docs.sarvam.ai/api/getting-started/models/open-source/gemma-4-31b
// gemma4 is the only chat model documented to accept image input on POST /v2/chat/completions,
// sent as base64 data URIs inside an "image_url" content part.
// NEVER routes image requests through text-only sarvam-105b, and there is no text-only fallback.
const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const VISION_MODEL = "gemma4";
const ACCEPTED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
// 7 MiB raw is about 9.3 MiB once base64-encoded, leaving headroom under the 10 MiB request cap.
const MAX_VISION_IMAGE_BYTES = 7 * 1024 * 1024;

export const maxDuration = 60;

type HistoryItem = { role: "user" | "assistant"; content: string };

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function stripThinkBlocks(raw: string): string {
  return raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<think\b[^>]*>[\s\S]*$/gi, "")
    .trim();
}

function sanitizeHistory(raw: string | null): HistoryItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is HistoryItem =>
          !!m &&
          typeof m === "object" &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }));
  } catch {
    return [];
  }
}

async function callVisionModel(params: {
  apiKey: string;
  model: string;
  dataUri: string;
  prompt: string;
  history: HistoryItem[];
  languageHint: string;
}): Promise<{ ok: true; answer: string } | { ok: false; status: number; error: string }> {
  const targetLang = (params.languageHint || "English").trim();
  const strictLangRule =
    targetLang.toLowerCase() === "english" || targetLang.toLowerCase().includes("auto")
      ? `Answer clearly in ${targetLang || "English"} using clean Markdown.`
      : `CRITICAL LANGUAGE REQUIREMENT: Write ALL human-readable text strictly in ${targetLang} using clean Markdown. Do not fall back to English (keep code, symbols, and exact labels visible in the image accurate).`;
  const systemPrompt = `You are RecallRead AI's visual learning tutor. Analyze the uploaded image carefully (diagrams, flowcharts, architecture, charts, graphs, tables, screenshots, handwritten notes, or mathematical equations). ${strictLangRule} Never fabricate unreadable text — explicitly note uncertain portions. Never include internal reasoning.`;

  // The Gemma 4 docs do not confirm system-role messages, so the instructions are placed in the
  // user turn. History stays as plain text turns.
  const messages: Array<Record<string, unknown>> = [
    ...params.history.map((h) => ({ role: h.role, content: h.content })),
    {
      role: "user",
      content: [
        { type: "text", text: `${systemPrompt}\n\nUser request: ${params.prompt}` },
        { type: "image_url", image_url: { url: params.dataUri } },
      ],
    },
  ];

  const resp = await fetchSarvamWithRetry({
    service: `ImageChat:${params.model}`,
    url: SARVAM_CHAT_URL,
    init: {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": params.apiKey,
      },
      body: JSON.stringify({
        model: params.model,
        messages,
        temperature: 0.25,
        max_tokens: 1800,
      }),
    },
    timeoutMs: 45000,
  });

  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      error: `Vision model ${params.model} returned HTTP ${resp.status}.`,
    };
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const rawContent =
    typeof data.choices?.[0]?.message?.content === "string"
      ? data.choices[0].message.content
      : "";
  const content = stripThinkBlocks(rawContent);
  if (!content) {
    return {
      ok: false,
      status: 502,
      error: `Vision model ${params.model} returned an empty response.`,
    };
  }
  return { ok: true, answer: content };
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "vision");
  if (limited) return limited;

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError("Vision AI service is not configured. Missing SARVAM_API_KEY.", 500);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Expected multipart/form-data request.");
  }

  const file = form.get("file");
  const storagePathRaw = typeof form.get("storagePath") === "string" ? String(form.get("storagePath")).trim() : "";

  let bytes: Uint8Array;
  if (file instanceof File && file.size > 0) {
    // The Sarvam request body is capped at 10 MiB, and base64 adds about 33%. A raw image above
    // MAX_VISION_IMAGE_BYTES would exceed that cap, so it is rejected here with a clear message.
    if (file.size > MAX_VISION_IMAGE_BYTES) {
      return jsonError(
        "This image is too large for vision analysis. Please upload an image of 7 MB or less.",
        413
      );
    }
    bytes = new Uint8Array(await file.arrayBuffer());
  } else if (storagePathRaw) {
    if (authCheck.owner.ownerKind !== "user" || !authCheck.owner.userId) {
      return jsonError("Authentication required to reference stored images.", 401);
    }
    if (!isValidUserChatImagePath(storagePathRaw, authCheck.owner.userId)) {
      return jsonError("Image not found or access denied.", 403);
    }
    let service;
    try {
      service = getServiceSupabase();
    } catch (e) {
      if (e instanceof ServiceConfigError) {
        return jsonError("Image storage is not configured on the server.", 503);
      }
      throw e;
    }
    const { data: storedBlob, error: downloadError } = await service.storage
      .from(CHAT_IMAGES_BUCKET)
      .download(storagePathRaw);
    if (downloadError || !storedBlob) {
      return jsonError("Stored image could not be found. Please re-attach the image.", 404);
    }
    if (storedBlob.size === 0 || storedBlob.size > MAX_VISION_IMAGE_BYTES) {
      return jsonError(
        "This image is too large for vision analysis. Please upload an image of 7 MB or less.",
        413
      );
    }
    bytes = new Uint8Array(await storedBlob.arrayBuffer());
  } else {
    return jsonError("Please upload a valid image file (JPG, PNG, or WebP).");
  }

  const detected = detectKindFromBytes(bytes);
  if (!detected || detected.kind !== "image" || !ACCEPTED_MIME_TYPES.has(detected.mimeType)) {
    return jsonError("Unsupported file type. Upload a valid JPG, PNG, or WebP image.", 415);
  }

  const mode = String(form.get("mode") || "ask").trim();
  const userMessage = String(form.get("message") || "").trim();
  const languageHint = String(form.get("language") || "English").trim().slice(0, 40);
  const history = sanitizeHistory(typeof form.get("history") === "string" ? String(form.get("history")) : null);

  let prompt = userMessage;
  if (mode === "extract_text") {
    prompt =
      "Transcribe all clearly visible text, labels, tables, and equations from this image faithfully. Mark any blurry or uncertain text as [unclear].";
  } else if (mode === "explain" || !prompt) {
    prompt =
      "Explain this image clearly in simple language. Describe what type of visual it is (diagram, flowchart, chart, table, screenshot, handwritten note, or equation), summarize the key parts, and list the main takeaways.";
  }

  const base64 = Buffer.from(bytes).toString("base64");
  const dataUri = `data:${detected.mimeType};base64,${base64}`;

  try {
    const result = await callVisionModel({
      apiKey,
      model: VISION_MODEL,
      dataUri,
      prompt,
      history,
      languageHint,
    });

    if (result.ok) {
      return NextResponse.json({
        answer: result.answer,
        modelUsed: VISION_MODEL,
        // Kept for frontend compatibility. There is no fallback model any more.
        fallbackUsed: false,
      });
    }

    // Map upstream failures to accurate client-facing statuses. Never echo upstream bodies.
    if (result.status === 401 || result.status === 403) {
      console.error("[ImageChat] upstream authentication failed:", result.status);
      return jsonError("Vision service authentication failed. Please check the server configuration.", 502);
    }
    if (result.status === 429) {
      return jsonError("Vision service rate limit reached. Please wait a moment and try again.", 429);
    }
    if (result.status === 400 || result.status === 422) {
      return jsonError("This image could not be processed. Try a clearer JPG, PNG, or WebP image.", 400);
    }
    return jsonError("The vision service is unavailable right now. Please retry shortly.", 502);
  } catch (err) {
    console.error("[ImageChat] failed:", err instanceof Error ? err.name : "UnknownError");
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return jsonError(
      timedOut
        ? "The vision service took too long to respond. Please retry with a smaller image."
        : "Network error while reaching the vision service. Please retry.",
      timedOut ? 504 : 502
    );
  }
}

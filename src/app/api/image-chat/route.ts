import { NextRequest, NextResponse } from "next/server";
import { detectKindFromBytes, MAX_IMAGE_BYTES } from "@/lib/file-validation";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";

// Dedicated Image Intelligence endpoint using verified Sarvam vision models.
// NEVER routes image requests through text-only sarvam-105b.
const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const PRIMARY_VLM_MODEL = "gemma4";
const FALLBACK_VLM_MODEL = "glm5.3-flash";

type HistoryItem = { role: "user" | "assistant"; content: string };

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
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
  const systemPrompt = `You are RecallRead AI's visual learning tutor. Analyze the uploaded image carefully (diagrams, flowcharts, architecture, charts, graphs, tables, screenshots, handwritten notes, or mathematical equations). Answer clearly in ${params.languageHint || "English"} using clean Markdown. Never fabricate unreadable text — explicitly note uncertain portions. Never include internal reasoning.`;

  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt },
    ...params.history.map((h) => ({ role: h.role, content: h.content })),
    {
      role: "user",
      content: [
        { type: "text", text: params.prompt },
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
  const content =
    typeof data.choices?.[0]?.message?.content === "string"
      ? data.choices[0].message.content.trim()
      : "";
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
  if (!(file instanceof File) || file.size === 0) {
    return jsonError("Please upload a valid image file (JPG, PNG, or WebP).");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return jsonError("Image exceeds the 10 MB limit for vision analysis.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectKindFromBytes(bytes);
  if (!detected || detected.kind !== "image") {
    return jsonError("Unsupported file type. Upload a valid JPG, PNG, or WebP image.");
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
    const primary = await callVisionModel({
      apiKey,
      model: PRIMARY_VLM_MODEL,
      dataUri,
      prompt,
      history,
      languageHint,
    });
    if (primary.ok) {
      return NextResponse.json({
        answer: primary.answer,
        modelUsed: PRIMARY_VLM_MODEL,
        fallbackUsed: false,
      });
    }

    // Do not fall back on invalid credentials.
    if (primary.status === 401 || primary.status === 403) {
      return jsonError("Vision API authentication failed. Check server SARVAM_API_KEY.", primary.status);
    }

    const fallback = await callVisionModel({
      apiKey,
      model: FALLBACK_VLM_MODEL,
      dataUri,
      prompt,
      history,
      languageHint,
    });
    if (fallback.ok) {
      return NextResponse.json({
        answer: fallback.answer,
        modelUsed: FALLBACK_VLM_MODEL,
        fallbackUsed: true,
      });
    }

    return jsonError(
      "Could not analyze this image with either Gemma 4 or GLM 5.3 Flash. Please retry shortly.",
      502
    );
  } catch (err) {
    console.error("[ImageChat] failed:", err instanceof Error ? err.name : err);
    return jsonError("Network error while reaching Sarvam vision models. Please retry.", 502);
  }
}

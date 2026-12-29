// Browser SSE reader for /api/chat/stream.
// Emits only validated delta.content chunks and web grounding metadata, respecting AbortSignal cleanly.

import type { SourceMode, WebSource, WebStatus } from "@/lib/repositories/types";

export type SseStreamEvent =
  | { type: "meta"; webSources?: WebSource[]; webStatus?: WebStatus }
  | { type: "delta"; content: string }
  | { type: "done"; finishReason?: string; truncated?: boolean }
  | { type: "error"; error: string };

function sanitizeClientWebSources(raw: unknown): WebSource[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: WebSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { title?: unknown; url?: unknown; snippet?: unknown; domain?: unknown };
    if (typeof obj.url !== "string" || !obj.url.trim()) continue;
    try {
      const parsed = new URL(obj.url.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const domain =
        typeof obj.domain === "string" && obj.domain.trim()
          ? obj.domain.trim()
          : parsed.hostname.replace(/^www\./i, "");
      const title =
        typeof obj.title === "string" && obj.title.trim() ? obj.title.trim() : domain;
      const snippet = typeof obj.snippet === "string" ? obj.snippet.trim() : "";
      out.push({ title, url: parsed.toString(), snippet, domain });
    } catch {
      continue;
    }
  }
  return out.length > 0 ? out : undefined;
}

function normalizeWebStatus(raw: unknown): WebStatus | undefined {
  return raw === "ok" || raw === "empty" || raw === "unavailable" ? raw : undefined;
}

export async function parseSseEventLine(line: string): Promise<SseStreamEvent | null> {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.startsWith("data:")) return null;
  const raw = trimmed.slice(5).trim();
  if (!raw || raw === "[DONE]") return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as {
    type?: unknown;
    content?: unknown;
    error?: unknown;
    finishReason?: unknown;
    truncated?: unknown;
    webSources?: unknown;
    webStatus?: unknown;
  };
  if (obj.type === "meta") {
    return {
      type: "meta",
      webSources: sanitizeClientWebSources(obj.webSources),
      webStatus: normalizeWebStatus(obj.webStatus),
    };
  }
  if (obj.type === "delta" && typeof obj.content === "string") {
    return { type: "delta", content: obj.content };
  }
  if (obj.type === "done") {
    return {
      type: "done",
      finishReason: typeof obj.finishReason === "string" ? obj.finishReason : undefined,
      truncated: Boolean(obj.truncated),
    };
  }
  if (obj.type === "error" && typeof obj.error === "string") {
    return { type: "error", error: obj.error };
  }
  return null;
}

export async function streamChatCompletion(params: {
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  languageHint?: string;
  sourceMode?: SourceMode;
  learningProfile?: {
    difficulty: "beginner" | "intermediate" | "advanced";
    simpleExplanations: boolean;
    includeExamples: boolean;
    stepByStep: boolean;
  };
  signal: AbortSignal;
  onDelta: (chunk: string, accumulated: string) => void;
  onMeta?: (meta: { webSources?: WebSource[]; webStatus?: WebStatus }) => void;
}): Promise<{
  content: string;
  truncated: boolean;
  webSources?: WebSource[];
  webStatus?: WebStatus;
}> {
  const resp = await fetch("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      languageHint: params.languageHint,
      sourceMode: params.sourceMode ?? "resources_only",
      learningProfile: params.learningProfile,
    }),
    signal: params.signal,
  });

  if (!resp.ok) {
    let errMsg = "Request failed. Please try again.";
    try {
      const text = await resp.text();
      try {
        const j = JSON.parse(text) as { error?: unknown };
        if (typeof j?.error === "string" && j.error.trim()) errMsg = j.error;
      } catch {
        if (text.trim()) errMsg = text.trim().slice(0, 300);
      }
    } catch {
      // keep fallback
    }
    throw new Error(errMsg);
  }

  if (!resp.body) {
    throw new Error("Streaming response body was empty. Please try again.");
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let truncated = false;
  let webSources: WebSource[] | undefined;
  let webStatus: WebStatus | undefined;

  const handleEvent = (evt: SseStreamEvent) => {
    if (evt.type === "meta") {
      webSources = evt.webSources;
      webStatus = evt.webStatus;
      params.onMeta?.({ webSources, webStatus });
    } else if (evt.type === "delta") {
      accumulated += evt.content;
      params.onDelta(evt.content, accumulated);
    } else if (evt.type === "error") {
      throw new Error(evt.error);
    } else if (evt.type === "done") {
      truncated = Boolean(evt.truncated);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const evt = await parseSseEventLine(line);
        if (evt) handleEvent(evt);
      }
    }

    if (buffer.trim()) {
      const evt = await parseSseEventLine(buffer);
      if (evt) handleEvent(evt);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  if (!accumulated.trim()) {
    throw new Error("No answer received from Sarvam AI. Please try again.");
  }

  return { content: accumulated, truncated, webSources, webStatus };
}

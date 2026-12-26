// Browser SSE reader for /api/chat/stream.
// Emits only validated delta.content chunks and respects AbortSignal cleanly.

export type SseStreamEvent =
  | { type: "delta"; content: string }
  | { type: "done"; finishReason?: string; truncated?: boolean }
  | { type: "error"; error: string };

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
  };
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
  learningProfile?: {
    difficulty: "beginner" | "intermediate" | "advanced";
    simpleExplanations: boolean;
    includeExamples: boolean;
    stepByStep: boolean;
  };
  signal: AbortSignal;
  onDelta: (chunk: string, accumulated: string) => void;
}): Promise<{ content: string; truncated: boolean }> {
  const resp = await fetch("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      languageHint: params.languageHint,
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

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const evt = await parseSseEventLine(line);
        if (!evt) continue;
        if (evt.type === "delta") {
          accumulated += evt.content;
          params.onDelta(evt.content, accumulated);
        } else if (evt.type === "error") {
          throw new Error(evt.error);
        } else if (evt.type === "done") {
          truncated = Boolean(evt.truncated);
        }
      }
    }

    if (buffer.trim()) {
      const evt = await parseSseEventLine(buffer);
      if (evt?.type === "delta") {
        accumulated += evt.content;
        params.onDelta(evt.content, accumulated);
      } else if (evt?.type === "error") {
        throw new Error(evt.error);
      } else if (evt?.type === "done") {
        truncated = Boolean(evt.truncated);
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  if (!accumulated.trim()) {
    throw new Error("No answer received from Sarvam AI. Please try again.");
  }

  return { content: accumulated, truncated };
}

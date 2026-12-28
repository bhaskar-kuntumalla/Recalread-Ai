import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest, NextResponse } from "next/server";
import { resolveLanguagePreference } from "@/lib/language-intelligence";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { enforceRateLimit } from "@/lib/rate-limit";

// Separate streaming chat endpoint for ChatGPT-style progressive rendering.
// The existing non-streaming src/app/api/chat/route.ts remains completely untouched.
const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const SARVAM_MODEL = "sarvam-105b";
const SYSTEM_PROMPT =
  "You are RecallRead AI, a helpful learning assistant. Format answers naturally and proportionally to the question using clean Markdown (headings, bold terms, lists, tables, fenced code blocks with language tags, and LaTeX math with $...$ or $$...$$ when helpful). Support English, Telugu, Tanglish, Hindi, Hinglish, and other Indian language styles. Do not claim that an answer comes from an uploaded document unless its content was provided. Do not include internal reasoning.";

type HistoryEntry = { role: "user" | "assistant"; content: string };

type StreamBody = {
  message?: unknown;
  history?: unknown;
  languageHint?: unknown;
  learningProfile?: unknown;
};

function sanitizeHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const items: HistoryEntry[] = [];
  for (const entry of raw.slice(-16)) {
    if (!entry || typeof entry !== "object") continue;
    const role = (entry as { role?: unknown }).role;
    const content = (entry as { content?: unknown }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") continue;
    const clean = content.trim().slice(0, 2000);
    if (clean) items.push({ role, content: clean });
  }
  const budgeted: HistoryEntry[] = [];
  let total = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (total + item.content.length > 8000) break;
    budgeted.unshift(item);
    total += item.content.length;
  }
  return budgeted;
}

function encodeSse(payload: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function extractSafeDeltaContent(rawLine: string): {
  content?: string;
  finishReason?: string;
  isDone?: boolean;
} {
  const trimmed = rawLine.trim();
  if (!trimmed || !trimmed.startsWith("data:")) return {};
  const dataStr = trimmed.slice(5).trim();
  if (!dataStr) return {};
  if (dataStr === "[DONE]") return { isDone: true };

  let parsed: unknown;
  try {
    parsed = JSON.parse(dataStr);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object") return {};
  const choice = (parsed as { choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }> })
    .choices?.[0];
  if (!choice) return {};

  // Strictly extract ONLY delta.content. Never read or forward reasoning_content.
  const content = typeof choice.delta?.content === "string" ? choice.delta.content : undefined;
  const finishReason = typeof choice.finish_reason === "string" ? choice.finish_reason : undefined;
  return { content, finishReason };
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "ai");
  if (limited) return limited;

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Sarvam API key is not configured." }, { status: 500 });
  }

  let body: StreamBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    body = parsed as StreamBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "Please provide a valid message." }, { status: 400 });
  }
  if (message.length > 16000) {
    return NextResponse.json(
      { error: "Message is too long. Please shorten it to under 16,000 characters." },
      { status: 400 }
    );
  }

  const history = sanitizeHistory(body.history);
  const resolvedLang = resolveLanguagePreference(
    typeof body.languageHint === "string" ? body.languageHint : "auto",
    message
  );
  const languageHint = ` ${resolvedLang.promptInstruction}`;

  let profileHint = "";
  if (body.learningProfile && typeof body.learningProfile === "object") {
    const lp = body.learningProfile as {
      difficulty?: unknown;
      simpleExplanations?: unknown;
      includeExamples?: unknown;
      stepByStep?: unknown;
    };
    const parts: string[] = [];
    if (lp.difficulty === "beginner" || lp.difficulty === "intermediate" || lp.difficulty === "advanced") {
      parts.push(`level: ${lp.difficulty}`);
    }
    if (lp.simpleExplanations === true) parts.push("prefer simple clear explanations");
    if (lp.includeExamples === true) parts.push("include concrete examples");
    if (lp.stepByStep === true) parts.push("explain step by step when helpful");
    if (parts.length > 0) profileHint = ` Learner preferences: ${parts.join(", ")}.`;
  }

  const upstreamController = new AbortController();
  const timeoutId = setTimeout(() => upstreamController.abort(), 90000);
  const abortFromClient = () => upstreamController.abort();
  request.signal.addEventListener("abort", abortFromClient, { once: true });

  const cleanupAbort = () => {
    clearTimeout(timeoutId);
    request.signal.removeEventListener("abort", abortFromClient);
  };

  let upstream: Response;
  try {
    upstream = await fetchSarvamWithRetry({
      service: "Sarvam ChatStream",
      url: SARVAM_CHAT_URL,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model: SARVAM_MODEL,
          stream: true,
          messages: [
            { role: "system", content: `${SYSTEM_PROMPT}${languageHint}${profileHint}` },
            ...history,
            { role: "user", content: message },
          ],
          temperature: 0.6,
          max_tokens: 2200,
        }),
      },
      timeoutMs: 90000,
      maxAttempts: 2,
    });
  } catch (err) {
    cleanupAbort();
    const isAbort = request.signal.aborted;
    if (isAbort) {
      return new NextResponse(null, { status: 499 });
    }
    const name = err instanceof Error ? err.name : "UnknownError";
    const causeCode =
      err && typeof err === "object" && (err as { cause?: { code?: unknown } }).cause?.code;
    console.error("Sarvam stream network error:", {
      errorName: name,
      ...(typeof causeCode === "string" ? { causeCode } : {}),
    });
    return NextResponse.json(
      { error: "Could not reach Sarvam AI. Please check your connection and try again." },
      { status: 502 }
    );
  }

  if (!upstream.ok || !upstream.body) {
    cleanupAbort();
    const status = upstream.status || 502;
    console.error("Sarvam stream API error:", status);
    await upstream.arrayBuffer().catch(() => undefined);
    const errorMsg =
      status === 401 || status === 403
        ? "Sarvam AI authentication failed. Please check API access."
        : status === 429
          ? "Sarvam AI rate limit reached. Please wait a moment and try again."
          : "Sarvam AI request failed. Please try again.";
    return NextResponse.json({ error: errorMsg }, { status: status >= 400 ? status : 502 });
  }

  const upstreamReader = upstream.body.getReader();
  const decoder = new TextDecoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = "";
      let emittedChars = 0;
      let finishReason = "";
      let closed = false;

      const safeClose = () => {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by consumer.
          }
        }
      };

      const safeEnqueue = (chunk: Uint8Array) => {
        if (!closed && !request.signal.aborted) {
          try {
            controller.enqueue(chunk);
          } catch {
            closed = true;
          }
        }
      };

      try {
        while (!request.signal.aborted) {
          const { value, done } = await upstreamReader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const parsed = extractSafeDeltaContent(line);
            if (parsed.finishReason) finishReason = parsed.finishReason;
            if (parsed.content) {
              emittedChars += parsed.content.length;
              safeEnqueue(encodeSse({ type: "delta", content: parsed.content }));
            }
            if (parsed.isDone) {
              break;
            }
          }
        }

        // Flush any final buffered line without trailing newline.
        if (buffer.trim() && !request.signal.aborted) {
          const parsed = extractSafeDeltaContent(buffer);
          if (parsed.finishReason) finishReason = parsed.finishReason;
          if (parsed.content) {
            emittedChars += parsed.content.length;
            safeEnqueue(encodeSse({ type: "delta", content: parsed.content }));
          }
        }

        if (!request.signal.aborted) {
          if (emittedChars === 0) {
            safeEnqueue(
              encodeSse({
                type: "error",
                error: "The answer could not be completed. Please try again.",
              })
            );
          } else {
            safeEnqueue(
              encodeSse({
                type: "done",
                finishReason: finishReason || "stop",
                truncated: finishReason === "length",
              })
            );
          }
        }
      } catch (err) {
        if (!request.signal.aborted) {
          const name = err instanceof Error ? err.name : "UnknownError";
          console.error("Sarvam stream read error:", name);
          safeEnqueue(
            encodeSse({
              type: "error",
              error:
                name === "AbortError"
                  ? "The response timed out before finishing. Please try again."
                  : "Connection interrupted while receiving the answer. Please try again.",
            })
          );
        }
      } finally {
        cleanupAbort();
        await upstreamReader.cancel().catch(() => undefined);
        safeClose();
      }
    },
    async cancel() {
      cleanupAbort();
      upstreamController.abort();
      await upstreamReader.cancel().catch(() => undefined);
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

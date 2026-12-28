import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest, NextResponse } from "next/server";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { enforceRateLimit } from "@/lib/rate-limit";

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const SARVAM_MODEL = "sarvam-105b";
const MAX_TRANSCRIPT_CHARS = 12000;

export const maxDuration = 45;

const ALLOWED_TAGS = new Set([
  "h1",
  "h2",
  "h3",
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
]);

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * Strictly sanitizes HTML to only the plain structural tags supported by My Notes.
 * Strips scripts, styles, iframes, all attributes (including event handlers & URLs),
 * and any unrecognized tags.
 */
function sanitizeNoteHtml(input: string): string {
  let clean = input;
  for (let i = 0; i < 3; i++) {
    const next = clean
      .replace(/<(script|style|iframe|object|embed|svg|math)(?=[\s/>])[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<\/?([a-zA-Z0-9]+)(?:[\s/][^>]*)?>/g, (match, rawTag: string) => {
        const tag = rawTag.toLowerCase();
        if (!ALLOWED_TAGS.has(tag)) return "";
        const isClosing = match.startsWith("</");
        if (tag === "br") return "<br>";
        return isClosing ? `</${tag}>` : `<${tag}>`;
      })
      .replace(/<[a-zA-Z/!][^>]*$/g, "");
    if (next === clean) break;
    clean = next;
  }
  return clean.trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "ai");
  if (limited) return limited;

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError("Note organization is not configured. Missing SARVAM_API_KEY.", 500);
  }

  let body: { transcript?: unknown; title?: unknown; language?: unknown };
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError("Invalid request body.");
    }
    body = parsed as { transcript?: unknown; title?: unknown; language?: unknown };
  } catch {
    return jsonError("Invalid JSON request body.");
  }

  const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
  if (!transcript) {
    return jsonError("Please dictate or enter text before organizing.");
  }
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    return jsonError(`Transcript is too long (maximum ${MAX_TRANSCRIPT_CHARS} characters).`);
  }

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  const language = typeof body.language === "string" ? body.language.trim().slice(0, 40) : "";

  const systemPrompt =
    "You are RecallRead AI's study note organizer. Convert the user's spoken dictation into clean, well-structured study notes. " +
    "Output ONLY valid JSON matching {\"html\":\"...\",\"checklist\":[\"...\"]}. " +
    "In html, use ONLY these tags with NO attributes: <h2>, <h3>, <p>, <br>, <strong>, <em>, <ul>, <ol>, <li>. " +
    "Organize key concepts into headings and bullet points while strictly preserving technical terminology, formulas, numbers, and factual meaning. " +
    "Do not invent facts. Put any clear action items or to-do tasks in checklist (max 8 short strings; empty array if none). " +
    "Keep the same language as the transcript (including Telugu or code-mixed text).";

  const userPrompt = `${title ? `Note title: ${title}\n` : ""}${language ? `Preferred language: ${language}\n` : ""}Dictated transcript:\n${transcript}`;

  try {
    const resp = await fetchSarvamWithRetry({
      service: "NotesOrganize",
      url: SARVAM_CHAT_URL,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model: SARVAM_MODEL,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.2,
          max_tokens: 3000,
        }),
      },
      timeoutMs: 45000,
    });

    if (!resp.ok) {
      return jsonError("Could not organize note with Sarvam AI. Your raw transcript is preserved.", 502);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content =
      typeof data.choices?.[0]?.message?.content === "string"
        ? data.choices[0].message.content.trim()
        : "";
    if (!content) {
      return jsonError("Sarvam AI returned an empty response. Your raw transcript is preserved.", 502);
    }

    const parsed = extractJsonObject(content);
    const rawHtml =
      parsed && typeof parsed.html === "string" && parsed.html.trim()
        ? parsed.html
        : `<p>${escapeHtml(content)}</p>`;
    const html = sanitizeNoteHtml(rawHtml);

    const checklist =
      parsed && Array.isArray(parsed.checklist)
        ? parsed.checklist
            .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
            .map((item) => item.trim().slice(0, 200))
            .slice(0, 8)
        : [];

    if (!html && checklist.length === 0) {
      return jsonError("Could not produce structured note content. Your raw transcript is preserved.", 502);
    }

    return NextResponse.json({ html, checklist });
  } catch (err) {
    console.error("[NotesOrganize] request failed:", err instanceof Error ? err.name : err);
    return jsonError("Could not reach Sarvam AI. Your raw transcript is preserved.", 502);
  }
}

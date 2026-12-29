// Pure answer extraction helpers for the PDF document-chat route.
// Sarvam's reasoning model sometimes returns prose wrapped in markdown fences,
// trailing commas, unescaped newlines, or truncated JSON. Recover the readable
// answer instead of failing the request with HTTP 502.

import type { WebSource, WebStatus } from "@/lib/web-search";

export type Source = { page: number; excerpt: string; documentName?: string };

export type DocQAResponse = {
  answer: string;
  sources: Source[];
  usedOcr?: boolean;
  truncatedContext?: boolean;
  webSources?: WebSource[];
  webStatus?: WebStatus;
};

function validateModelResponse(data: unknown): DocQAResponse | null {
  const obj = data as { answer?: unknown; sources?: unknown } | null;
  const answer = obj?.answer;
  if (typeof answer !== "string" || !answer.trim()) return null;
  const sourcesRaw = Array.isArray(obj?.sources) ? (obj.sources as unknown[]) : [];
  const sources: Source[] = sourcesRaw
    .map((s) => {
      const r = s as { page?: unknown; excerpt?: unknown };
      return {
        page: Number(r?.page),
        excerpt: typeof r?.excerpt === "string" ? r.excerpt : "",
      };
    })
    .filter((s: Source) => Number.isFinite(s.page) && s.page > 0 && s.excerpt.trim().length > 0)
    .slice(0, 5);
  return { answer: answer.trim(), sources };
}

function stripCodeFences(text: string): string {
  return text
    .replace(/^\s*```[a-zA-Z0-9_-]*[ \t]*\r?\n?/, "")
    .replace(/\r?\n?```[ \t]*$/, "")
    .trim();
}

function extractFencedBlocks(text: string): string[] {
  const blocks: string[] = [];
  const re = /```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)```/g;
  for (const match of text.matchAll(re)) {
    const inner = match[2]?.trim();
    if (inner) blocks.push(inner);
  }
  return blocks;
}

function tryParseJsonObject(candidate: string): Record<string, unknown> | null {
  const attempts = [
    candidate,
    candidate.replace(/,\s*([}\]])/g, "$1"),
  ];
  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  if (first >= 0 && last > first) {
    const slice = candidate.slice(first, last + 1);
    attempts.push(slice, slice.replace(/,\s*([}\]])/g, "$1"));
  }
  for (const attempt of attempts) {
    try {
      const obj: unknown = JSON.parse(attempt);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        return obj as Record<string, unknown>;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

/**
 * Reads a JSON string field even when the surrounding JSON is malformed or
 * truncated before the closing quote/brace (common with max_tokens limits).
 */
function extractJsonStringValue(text: string, key: string): string | null {
  const keyRe = new RegExp(`"${key}"\\s*:\\s*"`, "i");
  const match = keyRe.exec(text);
  if (!match) return null;

  let i = match.index + match[0].length;
  let escaped = "";
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      const next = text[i + 1];
      if (next === undefined) break;
      if (next === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
        escaped += text.slice(i, i + 6);
        i += 6;
      } else {
        escaped += ch + next;
        i += 2;
      }
      continue;
    }
    if (ch === '"') break;
    if (ch === "\n") escaped += "\\n";
    else if (ch === "\r") escaped += "\\r";
    else if (ch === "\t") escaped += "\\t";
    else escaped += ch;
    i += 1;
  }

  try {
    const decoded: unknown = JSON.parse(`"${escaped}"`);
    if (typeof decoded === "string" && decoded.trim()) return decoded;
  } catch {
    const fallback = escaped
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\")
      .trim();
    if (fallback) return fallback;
  }
  return null;
}

export function parseModelAnswer(text: string): DocQAResponse | null {
  const trimmed = text
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<think\b[^>]*>[\s\S]*$/gi, "")
    .trim();
  if (!trimmed) return null;

  const candidates = new Set<string>([trimmed, stripCodeFences(trimmed)]);
  for (const block of extractFencedBlocks(trimmed)) {
    candidates.add(block);
    candidates.add(stripCodeFences(block));
  }
  const answerMatch = trimmed.match(/\{[\s\S]*"answer"[\s\S]*\}/);
  if (answerMatch) candidates.add(answerMatch[0]);

  for (const candidate of candidates) {
    const obj = tryParseJsonObject(candidate);
    if (obj) {
      const validated = validateModelResponse(obj);
      if (validated) return validated;
    }
  }

  // Salvage the answer field from slightly broken or truncated JSON.
  for (const candidate of candidates) {
    if (!/"answer"\s*:/i.test(candidate)) continue;
    const answer = extractJsonStringValue(candidate, "answer");
    if (answer) return { answer: answer.trim(), sources: [] };
  }
  return null;
}

function hasReadableCharacters(text: string): boolean {
  return /[\p{L}\p{N}]{2,}/u.test(text);
}

/**
 * Fallback extraction for valid markdown/prose that isn't valid JSON
 * (including prose wrapped in code fences).
 */
export function extractReadableAnswer(text: string): string | null {
  const withoutThink = text
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<think\b[^>]*>[\s\S]*$/gi, "")
    .trim();
  if (!withoutThink) return null;

  const structured = parseModelAnswer(withoutThink);
  if (structured) return structured.answer;

  const fenced = extractFencedBlocks(withoutThink);
  if (fenced.length > 0) {
    const readable = fenced.join("\n\n").trim();
    if (!/^[{\[]/.test(readable) && !/"reasoning_content"\s*:/i.test(readable) && hasReadableCharacters(readable)) {
      return readable;
    }
  }

  const unfenced = stripCodeFences(withoutThink);
  // Never surface raw JSON, reasoning fields, or dangling braces as a user-facing answer.
  if (/^[{\[]/.test(unfenced)) return null;
  if (/"(?:answer|sources|reasoning_content)"\s*:/i.test(unfenced)) return null;
  return hasReadableCharacters(unfenced) ? unfenced : null;
}

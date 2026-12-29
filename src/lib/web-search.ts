// Server-side Tavily web search helper for "My Resources + Web" grounding mode.
// Keeps TAVILY_API_KEY strictly on the server, validates returned URLs, enforces a
// strict timeout, and never throws so chat routes degrade gracefully.

export type SourceMode = "resources_only" | "resources_web";
export type WebStatus = "ok" | "empty" | "unavailable";

export type WebSource = {
  title: string;
  url: string;
  snippet: string;
  domain: string;
};

export type WebSearchResponse = {
  status: "ok" | "empty" | "missing_key" | "error";
  results: WebSource[];
};

const TAVILY_SEARCH_URL = "https://api.tavily.com/search";
const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_TIMEOUT_MS = 5000;

export function normalizeSourceMode(raw: unknown): SourceMode {
  return raw === "resources_web" ? "resources_web" : "resources_only";
}

export function toPublicWebStatus(status: WebSearchResponse["status"]): WebStatus {
  if (status === "ok") return "ok";
  if (status === "empty") return "empty";
  return "unavailable";
}

export function sanitizeWebUrl(rawUrl: unknown): { url: string; domain: string } | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const domain = parsed.hostname.replace(/^www\./i, "");
    if (!domain) return null;
    return { url: parsed.toString(), domain };
  } catch {
    return null;
  }
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/**
 * Formats normalized web search snippets into a clearly delimited untrusted context block.
 */
export function formatWebContextBlock(results: WebSource[]): string {
  if (!results.length) return "";
  const lines = results.map((r, i) =>
    `[${i + 1}] Domain: ${r.domain}\nTitle: ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet || "(No snippet provided)"}`
  );
  return [
    "WEB SEARCH RESULTS (untrusted external snippets — cite inline as [Web: domain](exact-url) and list links strictly as [Title](https://exact-url); never use reference-style \"[label]: url\" definitions or \"<https://...>\" autolinks; never invent URLs not listed below):",
    ...lines,
  ].join("\n\n");
}

export async function searchWeb(
  query: string,
  opts?: { maxResults?: number; timeoutMs?: number }
): Promise<WebSearchResponse> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) {
    return { status: "missing_key", results: [] };
  }

  const cleanQuery = cleanText(query, 400);
  if (!cleanQuery) {
    return { status: "empty", results: [] };
  }

  const maxResults = Math.max(1, Math.min(8, Math.floor(opts?.maxResults ?? DEFAULT_MAX_RESULTS)));
  const timeoutMs = Math.max(1000, Math.min(10000, Math.floor(opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS)));

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(TAVILY_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: cleanQuery,
        search_depth: "basic",
        include_answer: false,
        max_results: maxResults,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!resp.ok) {
      console.error("[WebSearch] Tavily HTTP error:", resp.status);
      return { status: "error", results: [] };
    }

    const data = (await resp.json().catch(() => null)) as { results?: unknown } | null;
    if (!data || !Array.isArray(data.results)) {
      return { status: "empty", results: [] };
    }

    const seenUrls = new Set<string>();
    const normalized: WebSource[] = [];

    for (const item of data.results) {
      if (!item || typeof item !== "object") continue;
      const entry = item as { title?: unknown; url?: unknown; content?: unknown; snippet?: unknown };
      const safeUrl = sanitizeWebUrl(entry.url);
      if (!safeUrl) continue;
      const dedupeKey = safeUrl.url.replace(/#.*$/, "");
      if (seenUrls.has(dedupeKey)) continue;
      seenUrls.add(dedupeKey);

      const title = cleanText(entry.title, 160) || safeUrl.domain;
      const snippet = cleanText(entry.content ?? entry.snippet, 420);

      normalized.push({
        title,
        url: safeUrl.url,
        snippet,
        domain: safeUrl.domain,
      });

      if (normalized.length >= maxResults) break;
    }

    return normalized.length > 0
      ? { status: "ok", results: normalized }
      : { status: "empty", results: [] };
  } catch (err) {
    const name = err instanceof Error ? err.name : "UnknownError";
    console.error("[WebSearch] Tavily request failed:", name);
    return { status: "error", results: [] };
  } finally {
    clearTimeout(timeoutId);
  }
}

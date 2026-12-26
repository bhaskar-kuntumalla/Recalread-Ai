// Client helper for the server-side Mayura translation endpoint.
// Keeps official language codes, chunking (1,000 char Mayura limit), and citation
// preservation in one place. No API credentials are ever present client-side.

export type TranslateApiResponse = {
  translatedText: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  model: string;
  mode?: string;
  outputScript?: string;
  requestId?: string;
};

export type TranslatePreservingResult = {
  translatedText: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  hadCitations: boolean;
};

const CITATION_SPLIT = /(\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\])/g;
const CITATION_EXACT = /^\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\]$/;
const MAX_CHUNK_CHARS = 1000;

function chunkText(text: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxChars) {
    const window = remaining.slice(0, maxChars);
    let breakAt = -1;
    for (const separator of ["\n\n", "\n", ". ", "! ", "? ", "। "]) {
      const idx = window.lastIndexOf(separator);
      if (idx > breakAt) breakAt = idx;
    }
    if (breakAt < Math.floor(maxChars * 0.4)) {
      breakAt = window.lastIndexOf(" ");
    }
    if (breakAt < 1) breakAt = maxChars;
    const piece = remaining.slice(0, breakAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(breakAt).trimStart();
  }
  if (remaining.trim()) chunks.push(remaining.trim());
  return chunks;
}

async function parseError(resp: Response): Promise<string> {
  const fallback = "Translation failed. Please try again.";
  try {
    const text = await resp.text();
    if (!text.trim()) return fallback;
    try {
      const data: unknown = JSON.parse(text);
      const err = data && typeof data === "object" ? (data as { error?: unknown }).error : null;
      if (typeof err === "string" && err.trim()) return err;
    } catch {
      // Plain text response.
    }
    return text.trim().slice(0, 300) || fallback;
  } catch {
    return fallback;
  }
}

export async function translateChunk(params: {
  text: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  mode?: "formal" | "modern-colloquial" | "classic-colloquial" | "code-mixed";
}): Promise<TranslateApiResponse> {
  const resp = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      sourceLanguageCode: params.sourceLanguageCode,
      targetLanguageCode: params.targetLanguageCode,
      mode: params.mode || "classic-colloquial",
      outputScript: "fully-native",
    }),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  const data: unknown = await resp.json();
  const obj = (data && typeof data === "object" ? data : {}) as Partial<TranslateApiResponse>;
  if (typeof obj.translatedText !== "string" || !obj.translatedText.trim()) {
    throw new Error("Translation service returned an empty result. Please try again.");
  }
  return {
    translatedText: obj.translatedText.trim(),
    sourceLanguageCode:
      typeof obj.sourceLanguageCode === "string" ? obj.sourceLanguageCode : params.sourceLanguageCode,
    targetLanguageCode:
      typeof obj.targetLanguageCode === "string" ? obj.targetLanguageCode : params.targetLanguageCode,
    model: typeof obj.model === "string" ? obj.model : "mayura:v1",
    mode: obj.mode,
    outputScript: obj.outputScript,
    requestId: obj.requestId,
  };
}

async function translatePlainText(
  text: string,
  sourceLanguageCode: string,
  targetLanguageCode: string
): Promise<{ translatedText: string; sourceLanguageCode: string }> {
  const chunks = chunkText(text);
  const translated: string[] = [];
  let detectedSource = "";
  for (const chunk of chunks) {
    const result = await translateChunk({
      text: chunk,
      sourceLanguageCode,
      targetLanguageCode,
    });
    translated.push(result.translatedText);
    if (!detectedSource && result.sourceLanguageCode && result.sourceLanguageCode !== "auto") {
      detectedSource = result.sourceLanguageCode;
    }
  }
  return {
    translatedText: translated.join(" "),
    sourceLanguageCode: sourceLanguageCode === "auto" ? detectedSource || "auto" : sourceLanguageCode,
  };
}

/**
 * Translates text while preserving `[Page N]` / `[Pages N-M]` citation markers in place.
 * Citations are never sent to or altered by the translation model.
 */
export async function translatePreservingCitations(params: {
  text: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
}): Promise<TranslatePreservingResult> {
  const { text, sourceLanguageCode, targetLanguageCode } = params;
  const parts = text.split(CITATION_SPLIT);
  const output: string[] = [];
  let hadCitations = false;
  let detectedSource = sourceLanguageCode === "auto" ? "" : sourceLanguageCode;

  for (const part of parts) {
    if (!part) continue;
    if (CITATION_EXACT.test(part)) {
      hadCitations = true;
      output.push(part);
      continue;
    }
    if (!part.trim()) {
      output.push(part);
      continue;
    }
    const match = part.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const lead = match?.[1] ?? "";
    const core = match?.[2] ?? part;
    const trail = match?.[3] ?? "";
    if (!core.trim() || !/[\p{L}\p{N}]/u.test(core)) {
      // Keep pure punctuation/whitespace chunks (for example a period right
      // after a [Page N] citation) as-is; Mayura rejects them as empty input.
      output.push(part);
      continue;
    }
    const result = await translatePlainText(
      core,
      sourceLanguageCode,
      targetLanguageCode
    );
    if (
      sourceLanguageCode === "auto" &&
      !detectedSource &&
      result.sourceLanguageCode &&
      result.sourceLanguageCode !== "auto"
    ) {
      detectedSource = result.sourceLanguageCode;
    }
    output.push(`${lead}${result.translatedText}${trail}`);
  }

  return {
    translatedText: output.join("").trim(),
    sourceLanguageCode: sourceLanguageCode === "auto" ? detectedSource || "auto" : sourceLanguageCode,
    targetLanguageCode,
    hadCitations,
  };
}

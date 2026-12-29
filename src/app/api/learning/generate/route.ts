import { NextRequest, NextResponse } from "next/server";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { resolveLanguagePreference } from "@/lib/language-intelligence";
import { enforceRateLimit } from "@/lib/rate-limit";
import { requireAuthenticatedUser, resolveAuthenticatedDocumentOwner } from "@/lib/document-owner";
import { getOwnedDocument, UUID_PATTERN } from "@/lib/pdf-documents";
import { PDF_BUCKET, ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { getCachedDocumentPages, setCachedDocumentPages } from "@/lib/document-cache";
import {
  buildStudyStudioPrompts,
  isStudyStudioMode,
  parseStudyStudioOutput,
} from "@/lib/study-studio";

// Dedicated learning artifact generator using existing Sarvam 105B (leaves /api/chat/route.ts untouched).
const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const SARVAM_MODEL = "sarvam-105b";
// Direct multipart upload is capped at 10 MB to protect serverless request body limits;
// the `documentId` path reads from Supabase Storage and supports up to 20 MB / 500 pages.
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 25;
const MAX_CONTEXT_CHARS = 30000;

export const maxDuration = 60;

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\r/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function formatPagesWithinBudget(
  pages: Array<{ page: number; text: string }>,
  fromPage?: number | null,
  toPage?: number | null
): string {
  const filtered = pages.filter((p) => {
    if (fromPage && p.page < fromPage) return false;
    if (toPage && p.page > toPage) return false;
    return p.text.trim().length > 0;
  });

  const chunks: string[] = [];
  let total = 0;
  for (const p of filtered) {
    const block = `[Page ${p.page}]\n${p.text.trim()}`;
    if (total + block.length > MAX_CONTEXT_CHARS) {
      const remaining = MAX_CONTEXT_CHARS - total;
      if (remaining > 80) {
        chunks.push(block.slice(0, remaining));
      }
      break;
    }
    chunks.push(block);
    total += block.length + 2;
  }
  return chunks.join("\n\n").trim();
}

async function extractAllPagesFromPdfBytes(
  bytes: Uint8Array,
  maxPagesToRead = 500
): Promise<{ pages: Array<{ page: number; text: string }>; totalPages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(bytes);
  type PdfDoc = {
    numPages: number;
    getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }>;
  };
  const task = (
    pdfjs as unknown as {
      getDocument: (args: Record<string, unknown>) => { promise: Promise<PdfDoc> };
    }
  ).getDocument({
    data,
    disableWorker: true,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  const pdf = await task.promise;
  const totalPages = pdf.numPages || 0;
  if (totalPages < 1) throw new Error("PDF has no readable pages.");

  const limit = Math.min(totalPages, maxPagesToRead);
  const pages: Array<{ page: number; text: string }> = [];
  for (let p = 1; p <= limit; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageText = normalizeWhitespace(
      (content.items || []).map((i) => (typeof i?.str === "string" ? i.str : "")).join(" ")
    );
    if (pageText) {
      pages.push({ page: p, text: pageText });
    }
  }
  return { pages, totalPages };
}

async function extractPagesFromPdf(
  bytes: Uint8Array,
  fromPage?: number | null,
  toPage?: number | null
): Promise<{ text: string; totalPages: number }> {
  const { pages, totalPages } = await extractAllPagesFromPdfBytes(bytes, MAX_PAGES + 1);
  if (totalPages > MAX_PAGES) {
    throw new Error(`PDF has ${totalPages} pages. Direct file generation supports up to ${MAX_PAGES} pages; use a stored document ID for larger books.`);
  }
  const combined = formatPagesWithinBudget(pages, fromPage, toPage);
  if (!combined) {
    throw new Error("No selectable text found in the selected PDF pages.");
  }
  return { text: combined, totalPages };
}

async function loadAuthorizedDocumentContext(params: {
  request: NextRequest;
  documentId: string;
  fromPage: number | null;
  toPage: number | null;
}): Promise<{ ok: true; text: string; fileName: string } | { ok: false; status: number; error: string }> {
  const { request, documentId, fromPage, toPage } = params;
  if (!UUID_PATTERN.test(documentId)) {
    return { ok: false, status: 404, error: "Document not found." };
  }

  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (!owner) {
    return { ok: false, status: 404, error: "Document not found." };
  }

  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return { ok: false, status: 503, error: "Document storage is not configured on the server." };
    }
    throw e;
  }

  const doc = await getOwnedDocument(service, documentId, owner.ownerKey).catch(() => null);
  if (!doc) {
    return { ok: false, status: 404, error: "Document not found." };
  }
  if (doc.status === "failed") {
    return {
      ok: false,
      status: 422,
      error: doc.last_error || `"${doc.file_name}" failed processing. Please retry or re-upload.`,
    };
  }
  if (doc.status !== "ready") {
    return {
      ok: false,
      status: 409,
      error: `"${doc.file_name}" is still being processed. Please wait until it is ready.`,
    };
  }

  let cached = getCachedDocumentPages(doc.id);
  if (!cached) {
    if (doc.has_extractable_text === false) {
      const { data: chunks, error: chunkErr } = await service
        .from("pdf_ocr_chunks")
        .select("chunk_index, page_texts")
        .eq("document_id", doc.id)
        .eq("status", "done")
        .order("chunk_index", { ascending: true });
      if (chunkErr) {
        return { ok: false, status: 500, error: `Unable to load OCR text for "${doc.file_name}".` };
      }
      const merged: Array<{ page: number; text: string }> = [];
      for (const chunk of chunks ?? []) {
        const pts = Array.isArray((chunk as { page_texts?: unknown }).page_texts)
          ? ((chunk as { page_texts: Array<{ page?: unknown; text?: unknown }> }).page_texts)
          : [];
        for (const pt of pts) {
          const pNum = Number(pt?.page);
          const pText = typeof pt?.text === "string" ? normalizeWhitespace(pt.text) : "";
          if (Number.isInteger(pNum) && pNum >= 1 && pText) {
            merged.push({ page: pNum, text: pText });
          }
        }
      }
      merged.sort((a, b) => a.page - b.page);
      cached = {
        pages: merged,
        totalPages: doc.page_count || (merged.length > 0 ? merged[merged.length - 1].page : 0),
        usedOcr: true,
        cachedAt: Date.now(),
      };
    } else {
      const { data: blob, error: downloadError } = await service.storage
        .from(PDF_BUCKET)
        .download(doc.storage_path);
      if (downloadError || !blob) {
        return { ok: false, status: 502, error: `Could not retrieve "${doc.file_name}" from storage.` };
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      try {
        const extracted = await extractAllPagesFromPdfBytes(bytes, 500);
        cached = {
          pages: extracted.pages,
          totalPages: doc.page_count || extracted.totalPages,
          usedOcr: false,
          cachedAt: Date.now(),
        };
      } catch {
        return { ok: false, status: 400, error: `Could not read "${doc.file_name}". It may be damaged or unsupported.` };
      }
    }
    setCachedDocumentPages(doc.id, {
      pages: cached.pages,
      totalPages: cached.totalPages,
      usedOcr: cached.usedOcr,
    });
  }

  const text = formatPagesWithinBudget(cached.pages, fromPage, toPage);
  if (!text) {
    return { ok: false, status: 422, error: `No readable text found in "${doc.file_name}" for the selected pages.` };
  }
  return { ok: true, text, fileName: doc.file_name };
}

const ROUTE_BUDGET_MS = 55000;
const LEARN_TOKEN_BUDGETS = [8192, 10240] as const;

function stripThinkBlocks(raw: string): string {
  return raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<think\b[^>]*>[\s\S]*$/gi, "")
    .trim();
}

function stripTrailingCommas(json: string): string {
  return json.replace(/,\s*([}\]])/g, "$1");
}

function salvageArrayItems(candidate: string, key: "cards" | "questions"): Record<string, unknown>[] {
  const keyMatch = new RegExp(`"${key}"\\s*:\\s*\\[`).exec(candidate);
  if (!keyMatch) return [];
  let idx = keyMatch.index + keyMatch[0].length;
  const items: Record<string, unknown>[] = [];
  let inString = false;
  let escaped = false;
  let depth = 0;
  let objStart = -1;

  for (; idx < candidate.length; idx++) {
    const ch = candidate[idx];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) objStart = idx;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && objStart >= 0) {
        const slice = stripTrailingCommas(candidate.slice(objStart, idx + 1));
        try {
          const parsed = JSON.parse(slice);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            items.push(parsed as Record<string, unknown>);
          }
        } catch {
          // Skip malformed element and continue salvaging earlier/other complete items.
        }
        objStart = -1;
      }
    } else if (ch === "]" && depth === 0) {
      break;
    }
  }

  return items;
}

function extractJsonObject(
  raw: string,
  expectedArrayKey?: "cards" | "questions"
): Record<string, unknown> | null {
  const cleaned = stripThinkBlocks(raw);
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : cleaned).trim();

  const tryParse = (text: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(stripTrailingCommas(text));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParse(candidate.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  if (expectedArrayKey) {
    const salvaged = salvageArrayItems(candidate, expectedArrayKey);
    if (salvaged.length > 0) {
      return { [expectedArrayKey]: salvaged };
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "ai");
  if (limited) return limited;

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError("AI service is not configured. Missing SARVAM_API_KEY.", 500);
  }

  let mode = "";
  let scope = "book";
  let difficulty = "medium";
  let count = 5;
  let fromPage: number | null = null;
  let toPage: number | null = null;
  let languageHint = "auto";
  let chapterLabel = "";
  let rawText = "";
  let documentId = "";
  let file: File | null = null;

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return jsonError("Invalid JSON request body.");
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return jsonError("Invalid JSON request body.");
    }
    mode = typeof body.mode === "string" ? body.mode.trim() : "";
    scope = typeof body.scope === "string" && body.scope.trim() ? body.scope.trim() : "book";
    difficulty = typeof body.difficulty === "string" && body.difficulty.trim() ? body.difficulty.trim() : "medium";
    count = Math.max(2, Math.min(12, Number.parseInt(String(body.count ?? "5"), 10) || 5));
    const fp = Number.parseInt(String(body.fromPage ?? ""), 10);
    const tp = Number.parseInt(String(body.toPage ?? ""), 10);
    fromPage = Number.isFinite(fp) && fp >= 1 ? fp : null;
    toPage = Number.isFinite(tp) && tp >= 1 ? tp : null;
    languageHint = typeof body.language === "string" && body.language.trim() ? body.language.trim().slice(0, 40) : "auto";
    chapterLabel = typeof body.chapterLabel === "string" ? body.chapterLabel.trim().slice(0, 120) : "";
    rawText = typeof body.text === "string" ? body.text.trim() : "";
    documentId = typeof body.documentId === "string" ? body.documentId.trim() : "";
  } else {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonError("Expected multipart/form-data or application/json request.");
    }
    mode = String(form.get("mode") || "").trim();
    scope = String(form.get("scope") || "book").trim();
    difficulty = String(form.get("difficulty") || "medium").trim();
    count = Math.max(2, Math.min(12, Number.parseInt(String(form.get("count") || "5"), 10) || 5));
    const fp = Number.parseInt(String(form.get("fromPage") || ""), 10);
    const tp = Number.parseInt(String(form.get("toPage") || ""), 10);
    fromPage = Number.isFinite(fp) && fp >= 1 ? fp : null;
    toPage = Number.isFinite(tp) && tp >= 1 ? tp : null;
    languageHint = String(form.get("language") || "auto").trim().slice(0, 40);
    chapterLabel = String(form.get("chapterLabel") || "").trim().slice(0, 120);
    rawText = String(form.get("text") || "").trim();
    documentId = String(form.get("documentId") || "").trim();
    const formFile = form.get("file");
    if (formFile instanceof File && formFile.size > 0) {
      file = formFile;
    }
  }

  if (
    mode !== "summary" &&
    mode !== "flashcards" &&
    mode !== "quiz" &&
    !isStudyStudioMode(mode)
  ) {
    return jsonError(
      "Invalid generation mode. Use summary, flashcards, quiz, revision_sheet, key_concepts, question_bank, or study_guide.",
    );
  }

  if (fromPage && toPage && fromPage > toPage) {
    return jsonError("Invalid page range: fromPage cannot exceed toPage.", 400);
  }

  let contextText = rawText.slice(0, MAX_CONTEXT_CHARS);
  if (documentId) {
    const loaded = await loadAuthorizedDocumentContext({ request, documentId, fromPage, toPage });
    if (!loaded.ok) {
      return jsonError(loaded.error, loaded.status);
    }
    contextText = loaded.text;
  } else if (file) {
    if (file.size > MAX_PDF_BYTES) {
      return jsonError("PDF exceeds the 10 MB limit for direct AI learning generation.");
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const extracted = await extractPagesFromPdf(bytes, fromPage, toPage);
      contextText = extracted.text;
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Could not read PDF content.", 400);
    }
  }

  if (!contextText) {
    return jsonError("Provide an authorized documentId, a PDF file, or text content to generate learning material.");
  }

  const resolvedLang = resolveLanguagePreference(languageHint, chapterLabel || contextText.slice(0, 400));
  const strictLangRule = resolvedLang.isAutoDetected
    ? ""
    : ` CRITICAL LANGUAGE REQUIREMENT: Write ALL human-readable fields strictly in ${resolvedLang.label}. Follow the required script/style with NO fallback to English (keep JSON keys in English exactly as specified, and keep standard code/formula terms accurate).`;

  let systemPrompt = "";
  let userPrompt = "";

  if (mode === "summary") {
    systemPrompt =
      `You are RecallRead AI. Produce a concise, accurate Markdown summary strictly grounded in the provided document text. Preserve [Page N] citations. Do not invent facts. Do not include internal reasoning or <think> tags. ${resolvedLang.promptInstruction}${strictLangRule}`;
    userPrompt = `Write a clear ${scope} summary${chapterLabel ? ` for "${chapterLabel}"` : ""} strictly in ${resolvedLang.label}. Include key takeaways and cite source pages as [Page N].\n\nDOCUMENT:\n${contextText}`;
  } else if (mode === "flashcards") {
    systemPrompt =
      `You are RecallRead AI. Output ONLY valid raw JSON (no markdown fences, no commentary, no <think> tags) matching {"cards":[{"question":"...","answer":"...","explanation":"...","sourcePage":1}]}. Keep JSON keys in English exactly as shown. Every card must come strictly from the document text. Use null for sourcePage if unknown. Do not fabricate facts. ${resolvedLang.promptInstruction}${strictLangRule}`;
    userPrompt = `Generate ${count} concise study flashcards strictly in ${resolvedLang.label} (every question, answer, and explanation must be in ${resolvedLang.label}) from the document below.\n\nDOCUMENT:\n${contextText}`;
  } else if (isStudyStudioMode(mode)) {
    const studioPrompts = buildStudyStudioPrompts({
      mode,
      contextText,
      languageLabel: resolvedLang.label,
      promptInstruction: `${resolvedLang.promptInstruction}${strictLangRule}`.trim(),
      chapterLabel,
      count,
      difficulty,
    });
    systemPrompt = studioPrompts.systemPrompt;
    userPrompt = studioPrompts.userPrompt;
  } else {
    systemPrompt =
      `You are RecallRead AI. Output ONLY valid raw JSON (no markdown fences, no commentary, no <think> tags) matching {"questions":[{"type":"mcq"|"true_false"|"short_answer","question":"...","options":["A","B","C","D"],"correctAnswer":"...","explanation":"...","sourcePage":1}]}. Keep JSON keys and "type" values in English exactly as shown. Include a mix of mcq, true_false, and short_answer. For true_false, options must be ["True","False"]. For short_answer, omit options. For mcq, ensure correctAnswer matches one of the options verbatim. Every question, option, answer, and explanation must be grounded strictly in the document text. ${resolvedLang.promptInstruction}${strictLangRule}`;
    userPrompt = `Generate ${count} ${difficulty} quiz questions strictly in ${resolvedLang.label} (every question, option, correctAnswer, and explanation must be in ${resolvedLang.label}) from the document below.\n\nDOCUMENT:\n${contextText}`;
  }

  const startedAt = Date.now();
  const expectedArrayKey = mode === "flashcards" ? "cards" : mode === "quiz" ? "questions" : undefined;

  const parseCards = (parsed: Record<string, unknown>) => {
    const rawCards = Array.isArray(parsed.cards) ? parsed.cards : [];
    return rawCards
      .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
      .map((c) => ({
        question: typeof c.question === "string" ? c.question.trim() : "",
        answer: typeof c.answer === "string" ? c.answer.trim() : "",
        explanation: typeof c.explanation === "string" ? c.explanation.trim() : "",
        sourcePage:
          typeof c.sourcePage === "number" && Number.isFinite(c.sourcePage) && c.sourcePage >= 1
            ? Math.floor(c.sourcePage)
            : null,
      }))
      .filter((c) => c.question && c.answer);
  };

  const parseQuestions = (parsed: Record<string, unknown>) => {
    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    return rawQuestions
      .filter((q): q is Record<string, unknown> => !!q && typeof q === "object")
      .map((q) => {
        const type =
          q.type === "true_false" || q.type === "short_answer" || q.type === "mcq"
            ? q.type
            : "mcq";
        const options = Array.isArray(q.options)
          ? q.options.filter((o): o is string => typeof o === "string" && o.trim().length > 0).slice(0, 6)
          : type === "true_false"
            ? ["True", "False"]
            : undefined;
        return {
          type,
          question: typeof q.question === "string" ? q.question.trim() : "",
          options,
          correctAnswer: typeof q.correctAnswer === "string" ? q.correctAnswer.trim() : "",
          explanation: typeof q.explanation === "string" ? q.explanation.trim() : "",
          sourcePage:
            typeof q.sourcePage === "number" && Number.isFinite(q.sourcePage) && q.sourcePage >= 1
              ? Math.floor(q.sourcePage)
              : null,
        };
      })
      .filter((q) => q.question && q.correctAnswer);
  };

  try {
    let lastFinishReason: string | undefined;
    let lastFailureMessage = "Could not parse structured learning output. Please retry.";

    for (let attempt = 0; attempt < LEARN_TOKEN_BUDGETS.length; attempt++) {
      const remainingMs = ROUTE_BUDGET_MS - (Date.now() - startedAt);
      if (attempt > 0 && remainingMs < 12000) break;

      const maxTokens = LEARN_TOKEN_BUDGETS[attempt];
      const retryNote =
        attempt > 0
          ? "\n\nIMPORTANT: Your previous response was empty, truncated, or invalid JSON. Respond concisely with ONLY the complete valid JSON object and zero extra text."
          : "";

      const resp = await fetchSarvamWithRetry({
        service: "LearningGenerate",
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
              { role: "user", content: userPrompt + retryNote },
            ],
            temperature: mode === "summary" ? 0.3 : 0.2,
            max_tokens: maxTokens,
          }),
        },
        timeoutMs: Math.max(10000, Math.min(52000, remainingMs)),
      });

      if (!resp.ok) {
        return jsonError("AI learning generation failed. Please try again shortly.", 502);
      }

      const data = (await resp.json()) as {
        choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown } }>;
      };
      const choice = data.choices?.[0];
      lastFinishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : undefined;
      const rawContent = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
      const content = stripThinkBlocks(rawContent);

      if (!content) {
        lastFailureMessage =
          lastFinishReason === "length"
            ? "AI ran out of response space before finishing. Try fewer items or a smaller page range."
            : "AI returned an empty response. Please try again.";
        continue;
      }

      if (mode === "summary") {
        return NextResponse.json({ summary: content });
      }

      if (isStudyStudioMode(mode)) {
        const studioOutput = parseStudyStudioOutput(mode, content, { fromPage, toPage });
        if (studioOutput) {
          return NextResponse.json(studioOutput);
        }
        lastFailureMessage =
          lastFinishReason === "length"
            ? "Study Studio output was truncated. Try a smaller page range."
            : "Could not parse structured Study Studio output. Please retry.";
        continue;
      }

      const parsed = extractJsonObject(content, expectedArrayKey);
      if (!parsed) {
        lastFailureMessage =
          lastFinishReason === "length"
            ? "AI output was truncated before finishing JSON. Try fewer cards/questions or a smaller page range."
            : "Could not parse structured learning output. Please retry.";
        continue;
      }

      if (mode === "flashcards") {
        const cards = parseCards(parsed);
        if (cards.length > 0) {
          return NextResponse.json({ cards });
        }
        lastFailureMessage = "No valid flashcards were generated. Try a richer page range.";
        continue;
      }

      const questions = parseQuestions(parsed);
      if (questions.length > 0) {
        return NextResponse.json({ questions });
      }
      lastFailureMessage = "No valid quiz questions were generated. Please retry.";
    }

    return jsonError(lastFailureMessage, 502);
  } catch (err) {
    console.error("[LearningGenerate] request failed:", err instanceof Error ? err.name : err);
    return jsonError("Could not reach Sarvam AI for learning generation. Please retry.", 502);
  }
}

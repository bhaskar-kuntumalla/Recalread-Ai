import { NextRequest, NextResponse } from "next/server";
import { createRequire } from "module";
import { pathToFileURL } from "url";
import { fetchSarvamWithRetry } from "@/lib/sarvam-fetch";
import { resolveLanguagePreference } from "@/lib/language-intelligence";
import { enforceRateLimit } from "@/lib/rate-limit";

// Dedicated learning artifact generator using existing Sarvam 105B (leaves /api/chat/route.ts untouched).
const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const SARVAM_MODEL = "sarvam-105b";
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 25;
const MAX_CONTEXT_CHARS = 30000;

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\r/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

async function extractPagesFromPdf(
  bytes: Uint8Array,
  fromPage?: number | null,
  toPage?: number | null
): Promise<{ text: string; totalPages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  try {
    const mod = pdfjs as unknown as { GlobalWorkerOptions?: { workerSrc?: string } };
    if (mod.GlobalWorkerOptions && !mod.GlobalWorkerOptions.workerSrc) {
      const req = createRequire(import.meta.url);
      mod.GlobalWorkerOptions.workerSrc = pathToFileURL(
        req.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")
      ).href;
    }
  } catch {
    // disableWorker still parses without worker
  }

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
  if (totalPages > MAX_PAGES) {
    throw new Error(`PDF has ${totalPages} pages. AI generation currently supports up to ${MAX_PAGES} pages.`);
  }

  const start = fromPage && fromPage >= 1 ? Math.min(fromPage, totalPages) : 1;
  const end = toPage && toPage >= start ? Math.min(toPage, totalPages) : totalPages;

  const chunks: string[] = [];
  let total = 0;
  for (let p = start; p <= end; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageText = normalizeWhitespace(
      (content.items || []).map((i) => (typeof i?.str === "string" ? i.str : "")).join(" ")
    );
    if (!pageText) continue;
    const block = `[Page ${p}]\n${pageText}`;
    if (total + block.length > MAX_CONTEXT_CHARS) {
      chunks.push(block.slice(0, MAX_CONTEXT_CHARS - total));
      break;
    }
    chunks.push(block);
    total += block.length;
  }

  const combined = chunks.join("\n\n").trim();
  if (!combined) {
    throw new Error("No selectable text found in the selected PDF pages.");
  }
  return { text: combined, totalPages };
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
  const limited = await enforceRateLimit(request, "ai");
  if (limited) return limited;

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return jsonError("AI service is not configured. Missing SARVAM_API_KEY.", 500);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Expected multipart/form-data request.");
  }

  const mode = String(form.get("mode") || "").trim();
  if (mode !== "summary" && mode !== "flashcards" && mode !== "quiz") {
    return jsonError("Invalid generation mode. Use summary, flashcards, or quiz.");
  }

  const scope = String(form.get("scope") || "book").trim();
  const difficulty = String(form.get("difficulty") || "medium").trim();
  const count = Math.max(2, Math.min(12, Number.parseInt(String(form.get("count") || "5"), 10) || 5));
  const fromPageRaw = Number.parseInt(String(form.get("fromPage") || ""), 10);
  const toPageRaw = Number.parseInt(String(form.get("toPage") || ""), 10);
  const fromPage = Number.isFinite(fromPageRaw) && fromPageRaw >= 1 ? fromPageRaw : null;
  const toPage = Number.isFinite(toPageRaw) && toPageRaw >= 1 ? toPageRaw : null;
  const languageHint = String(form.get("language") || "auto").trim().slice(0, 40);
  const chapterLabel = String(form.get("chapterLabel") || "").trim().slice(0, 120);
  const rawText = String(form.get("text") || "").trim();
  const file = form.get("file");

  let contextText = rawText.slice(0, MAX_CONTEXT_CHARS);
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PDF_BYTES) {
      return jsonError("PDF exceeds the 10 MB limit for AI learning generation.");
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
    return jsonError("Provide a PDF file or text content to generate learning material.");
  }

  const resolvedLang = resolveLanguagePreference(languageHint, chapterLabel || contextText.slice(0, 400));

  let systemPrompt = "";
  let userPrompt = "";

  if (mode === "summary") {
    systemPrompt =
      `You are RecallRead AI. Produce a concise, accurate Markdown summary strictly grounded in the provided document text. Preserve [Page N] citations. Do not invent facts. Do not include internal reasoning. ${resolvedLang.promptInstruction}`;
    userPrompt = `Write a clear ${scope} summary${chapterLabel ? ` for "${chapterLabel}"` : ""} (${resolvedLang.label}). Include key takeaways and cite source pages as [Page N].\n\nDOCUMENT:\n${contextText}`;
  } else if (mode === "flashcards") {
    systemPrompt =
      `You are RecallRead AI. Output ONLY valid JSON matching {"cards":[{"question":"...","answer":"...","explanation":"...","sourcePage":1}]}. Every card must come strictly from the document text. Use null for sourcePage if unknown. Do not fabricate facts. ${resolvedLang.promptInstruction}`;
    userPrompt = `Generate ${count} concise study flashcards (${resolvedLang.label}) from the document below.\n\nDOCUMENT:\n${contextText}`;
  } else {
    systemPrompt =
      `You are RecallRead AI. Output ONLY valid JSON matching {"questions":[{"type":"mcq"|"true_false"|"short_answer","question":"...","options":["A","B","C","D"],"correctAnswer":"...","explanation":"...","sourcePage":1}]}. Include a mix of mcq, true_false, and short_answer. For true_false, options must be ["True","False"]. For short_answer, omit options. Every question and answer must be grounded strictly in the document text. ${resolvedLang.promptInstruction}`;
    userPrompt = `Generate ${count} ${difficulty} quiz questions (${resolvedLang.label}) from the document below.\n\nDOCUMENT:\n${contextText}`;
  }

  try {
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
            { role: "user", content: userPrompt },
          ],
          temperature: mode === "summary" ? 0.3 : 0.2,
          max_tokens: 6000,
        }),
      },
      timeoutMs: 60000,
    });

    if (!resp.ok) {
      return jsonError("AI learning generation failed. Please try again shortly.", 502);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content =
      typeof data.choices?.[0]?.message?.content === "string"
        ? data.choices[0].message.content.trim()
        : "";
    if (!content) {
      return jsonError("AI returned an empty response. Please try again.", 502);
    }

    if (mode === "summary") {
      return NextResponse.json({ summary: content });
    }

    const parsed = extractJsonObject(content);
    if (!parsed) {
      return jsonError("Could not parse structured learning output. Please retry.", 502);
    }

    if (mode === "flashcards") {
      const rawCards = Array.isArray(parsed.cards) ? parsed.cards : [];
      const cards = rawCards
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
      if (cards.length === 0) {
        return jsonError("No valid flashcards were generated. Try a richer page range.", 502);
      }
      return NextResponse.json({ cards });
    }

    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const questions = rawQuestions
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

    if (questions.length === 0) {
      return jsonError("No valid quiz questions were generated. Please retry.", 502);
    }
    return NextResponse.json({ questions });
  } catch (err) {
    console.error("[LearningGenerate] request failed:", err instanceof Error ? err.name : err);
    return jsonError("Could not reach Sarvam AI for learning generation. Please retry.", 502);
  }
}

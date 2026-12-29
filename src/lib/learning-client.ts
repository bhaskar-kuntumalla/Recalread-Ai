"use client";

import { getBlobStore, getLibraryRepository } from "@/lib/repositories";
import type { BookRecord } from "@/lib/repositories/types";
import type { QuizDifficulty, QuizQuestion, SummaryScope } from "@/lib/repositories/local/learning.local";
import { PdfUploadError, uploadPdfDirect } from "@/lib/pdf-upload-client";
import { runDocumentOcr } from "@/lib/pdf-ocr-client";
import { resolveCanonicalDocumentId } from "@/lib/cloud-library-sync";

export type GenerateLearningParams = {
  mode: "summary" | "flashcards" | "quiz";
  language?: string;
  scope?: SummaryScope;
  fromPage?: string;
  toPage?: string;
  label?: string;
  count?: number;
  difficulty?: QuizDifficulty;
};

export type GenerateLearningResult = {
  summary?: string;
  cards?: Array<{ question: string; answer: string; explanation?: string; sourcePage?: number | null }>;
  questions?: Array<Omit<QuizQuestion, "id">>;
  documentId?: string;
};

async function callGenerateWithDocumentId(
  documentId: string,
  params: GenerateLearningParams
): Promise<{ ok: true; data: GenerateLearningResult } | { ok: false; status: number; error: string }> {
  const resp = await fetch("/api/learning/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      documentId,
      mode: params.mode,
      language: params.language || "same_as_input",
      scope: params.scope,
      fromPage: params.fromPage,
      toPage: params.toPage,
      chapterLabel: params.label,
      count: params.count,
      difficulty: params.difficulty,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as GenerateLearningResult & { error?: string };
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: data.error || "Generation failed. Please retry." };
  }
  return { ok: true, data: { ...data, documentId } };
}

/**
 * Generates real Sarvam 105B learning materials for a Library book.
 * Reuses stored server `documentId` (and its OCR/text) whenever available,
 * uploading the local IndexedDB PDF once if needed.
 */
export async function generateBookLearningMaterial(
  book: BookRecord,
  params: GenerateLearningParams
): Promise<GenerateLearningResult> {
  const lib = getLibraryRepository();
  const canonicalDocId = resolveCanonicalDocumentId(book);

  if (canonicalDocId) {
    if (book.documentId !== canonicalDocId) {
      lib.updateBook(book.id, { documentId: canonicalDocId });
    }
    const res = await callGenerateWithDocumentId(canonicalDocId, params);
    if (res.ok) return res.data;
    if (res.status !== 404) {
      throw new Error(res.error);
    }
    // 404 means the server document no longer exists for this session; fall through to re-link.
  }

  const pdfBlob = await getBlobStore().getBlob(book.blobKey);
  if (!pdfBlob) {
    throw new Error(
      canonicalDocId
        ? "Could not reach this PDF in cloud storage. Please refresh and try again."
        : "Local PDF binary is missing. Re-upload this book in My Library first."
    );
  }

  const file = new File([pdfBlob], book.fileName, { type: "application/pdf" });

  // Try direct signed-upload flow so large books (up to 500 pages / 20 MB) and OCR are reused.
  try {
    const uploaded = await uploadPdfDirect(file);
    let readyDocId = uploaded.id;
    if (uploaded.status !== "ready") {
      const ocr = await runDocumentOcr(uploaded.id);
      if (ocr.state !== "ready") {
        throw new Error(
          ocr.state === "failed" && ocr.message ? ocr.message : "Document OCR did not complete."
        );
      }
      readyDocId = uploaded.id;
    }
    lib.updateBook(book.id, { documentId: readyDocId });
    const res = await callGenerateWithDocumentId(readyDocId, params);
    if (res.ok) return res.data;
    throw new Error(res.error);
  } catch (err) {
    // Only fall back to direct FormData upload if server storage is unconfigured.
    if (!(err instanceof PdfUploadError && err.code === "not_configured")) {
      throw err instanceof Error ? err : new Error("Failed to prepare document for learning generation.");
    }
  }

  const form = new FormData();
  form.append("file", file);
  form.append("mode", params.mode);
  form.append("language", params.language || "same_as_input");
  if (params.scope) form.append("scope", params.scope);
  if (params.fromPage) form.append("fromPage", params.fromPage);
  if (params.toPage) form.append("toPage", params.toPage);
  if (params.label) form.append("chapterLabel", params.label);
  if (params.count) form.append("count", String(params.count));
  if (params.difficulty) form.append("difficulty", params.difficulty);

  const resp = await fetch("/api/learning/generate", { method: "POST", body: form });
  const data = (await resp.json().catch(() => ({}))) as GenerateLearningResult & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || "Generation failed. Please retry.");
  }
  return data;
}

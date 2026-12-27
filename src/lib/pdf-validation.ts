// Server-only PDF validation: size, file signature and real page count.
// Limits are defined once here and used by the upload routes and the storage bucket config.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const PDF_MAX_BYTES = 20 * 1024 * 1024; // 20 MB
export const PDF_MAX_PAGES = 500;

export const PDF_MESSAGES = {
  tooLarge: "PDF exceeds the 20 MB upload limit.",
  tooManyPages: "PDF exceeds the 500-page limit.",
  invalid: "Please upload a valid PDF file.",
  empty: "The selected PDF is empty.",
} as const;

export type PdfValidationFailure = { ok: false; code: "too_large" | "too_many_pages" | "invalid" | "empty"; message: string };
export type PdfValidationSuccess = { ok: true; pageCount: number };

/** True when the bytes start with a %PDF- header (allowing leading whitespace, as readers do). */
export function hasPdfSignature(bytes: Uint8Array): boolean {
  const scan = Math.min(bytes.length, 1024);
  const marker = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
  for (let i = 0; i + marker.length <= scan; i++) {
    let match = true;
    for (let j = 0; j < marker.length; j++) {
      if (bytes[i + j] !== marker[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      // Only whitespace or NUL bytes may precede the header.
      for (let k = 0; k < i; k++) {
        const b = bytes[k];
        if (b !== 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d && b !== 0x00) return false;
      }
      return true;
    }
  }
  return false;
}

/** Counts pages by parsing the document. Throws if the file cannot be parsed. */
export async function countPdfPages(bytes: Uint8Array): Promise<number> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdfjsWithWorker = pdfjs as unknown as { GlobalWorkerOptions?: { workerSrc?: string } };
  try {
    if (pdfjsWithWorker.GlobalWorkerOptions && !pdfjsWithWorker.GlobalWorkerOptions.workerSrc) {
      const req = createRequire(import.meta.url);
      pdfjsWithWorker.GlobalWorkerOptions.workerSrc = pathToFileURL(
        req.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")
      ).href;
    }
  } catch {
    // Parsing still works with disableWorker below.
  }

  const data = bytes.slice(); // detached-safe copy
  const loadingTask = (
    pdfjs as unknown as {
      getDocument: (args: Record<string, unknown>) => { promise: Promise<{ numPages: number; destroy: () => Promise<void> }> };
    }
  ).getDocument({ data, disableWorker: true, isEvalSupported: false, useSystemFonts: true });

  const doc = await loadingTask.promise;
  try {
    return doc.numPages || 0;
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

/**
 * Full server-side validation of uploaded bytes. The declared size must match the stored object,
 * so the client cannot claim a smaller file than the one it uploaded.
 */
export async function validatePdfBytes(
  bytes: Uint8Array,
  declaredByteSize: number
): Promise<PdfValidationSuccess | PdfValidationFailure> {
  if (bytes.length === 0) {
    return { ok: false, code: "empty", message: PDF_MESSAGES.empty };
  }
  if (bytes.length > PDF_MAX_BYTES || declaredByteSize > PDF_MAX_BYTES) {
    return { ok: false, code: "too_large", message: PDF_MESSAGES.tooLarge };
  }
  if (bytes.length !== declaredByteSize) {
    return { ok: false, code: "invalid", message: PDF_MESSAGES.invalid };
  }
  if (!hasPdfSignature(bytes)) {
    return { ok: false, code: "invalid", message: PDF_MESSAGES.invalid };
  }
  let pageCount: number;
  try {
    pageCount = await countPdfPages(bytes);
  } catch {
    return { ok: false, code: "invalid", message: PDF_MESSAGES.invalid };
  }
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    return { ok: false, code: "invalid", message: PDF_MESSAGES.invalid };
  }
  if (pageCount > PDF_MAX_PAGES) {
    return { ok: false, code: "too_many_pages", message: PDF_MESSAGES.tooManyPages };
  }
  return { ok: true, pageCount };
}

/**
 * True when the first pages contain selectable text. Digital PDFs use the text path and skip OCR.
 * Only the first `maxPages` are read, so this stays cheap on large files.
 */
export async function pdfHasExtractableText(bytes: Uint8Array, maxPages = 10): Promise<boolean> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = (
    pdfjs as unknown as {
      getDocument: (args: Record<string, unknown>) => {
        promise: Promise<{
          numPages: number;
          getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }>;
          destroy: () => Promise<void>;
        }>;
      };
    }
  ).getDocument({ data: bytes.slice(), disableWorker: true, isEvalSupported: false, useSystemFonts: true });
  const doc = await loadingTask.promise;
  try {
    const limit = Math.min(doc.numPages, maxPages);
    let chars = 0;
    for (let p = 1; p <= limit && chars < 40; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      for (const item of content.items) {
        chars += (item.str || "").replace(/\s+/g, "").length;
      }
    }
    return chars >= 40;
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

"use client";
// Browser-side direct upload: create record -> PUT to private signed URL -> validate on server.
// The PDF bytes go straight to storage. Only small JSON requests reach the Vercel functions.
// Not yet wired into ChatWorkspace; the existing /api/document-chat upload path is unchanged.

export const CLIENT_PDF_MAX_BYTES = 20 * 1024 * 1024;
export const CLIENT_PDF_MAX_COUNT = 3;
export const CLIENT_IMAGE_MAX_COUNT = 6;
export const CLIENT_MAX_ATTACHMENTS = 9;

export type UploadedPdfDocument = {
  id: string;
  fileName: string;
  byteSize: number;
  pageCount: number | null;
  status: string;
};

export class PdfUploadError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "PdfUploadError";
    this.code = code;
  }
}

async function readError(resp: Response, fallback: string): Promise<PdfUploadError> {
  let message = fallback;
  let code = "unknown";
  try {
    const body = (await resp.json()) as { error?: unknown; code?: unknown };
    if (typeof body.error === "string" && body.error.trim()) message = body.error;
    if (typeof body.code === "string") code = body.code;
  } catch {
    // Non-JSON error bodies keep the fallback message.
  }
  return new PdfUploadError(message, code);
}

/** Checks the cheap client-side rules. The server repeats every check. */
export function precheckPdfFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  if (!(lower.endsWith(".pdf") || type === "application/pdf" || type === "application/x-pdf")) {
    return "Please upload a valid PDF file.";
  }
  if (file.size === 0) return "The selected PDF is empty.";
  if (file.size > CLIENT_PDF_MAX_BYTES) return "PDF exceeds the 20 MB limit.";
  return null;
}

/**
 * Uploads a PDF and returns the validated document. Throws PdfUploadError with a user-facing message.
 * Safe to retry: a failed create or PUT leaves no validated record, and complete is idempotent.
 */
export async function uploadPdfDirect(file: File): Promise<UploadedPdfDocument> {
  const precheck = precheckPdfFile(file);
  if (precheck) throw new PdfUploadError(precheck, "invalid");

  // 1. Create the owned record and get a signed upload URL.
  const createResp = await fetch("/api/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: file.name, byteSize: file.size }),
  });
  if (!createResp.ok) {
    throw await readError(createResp, "Unable to upload PDF. Please try again.");
  }
  const created = (await createResp.json()) as {
    alreadyExists?: boolean;
    document?: UploadedPdfDocument;
    documentId: string;
    uploadUrl?: string;
    contentType?: string;
  };

  if (created.alreadyExists && created.document) {
    return created.document;
  }
  if (!created.uploadUrl) {
    throw new PdfUploadError("Unable to upload PDF. Please try again.", "storage_failure");
  }

  // 2. Upload directly to private storage with the signed URL.
  let putResp: Response;
  try {
    putResp = await fetch(created.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": created.contentType || "application/pdf" },
      body: file,
    });
  } catch {
    throw new PdfUploadError("Unable to upload PDF. Please try again.", "storage_failure");
  }
  if (!putResp.ok) {
    throw new PdfUploadError("Unable to upload PDF. Please try again.", "storage_failure");
  }

  // 3. Ask the server to validate the stored object (magic bytes, size, page count).
  const completeResp = await fetch(`/api/documents/${created.documentId}/complete`, { method: "POST" });
  if (!completeResp.ok) {
    throw await readError(completeResp, "Please upload a valid PDF file.");
  }
  const body = (await completeResp.json()) as { document: UploadedPdfDocument };
  return body.document;
}

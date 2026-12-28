// Unified upload validation & content hashing (no external deps).
// Supports: PDF, JPG/JPEG, PNG, WebP.

export const MAX_PDF_READER_BYTES = 20 * 1024 * 1024; // 20 MB (aligned with server & Supabase pdf-documents bucket)
export const MAX_PDF_AI_CHAT_BYTES = 20 * 1024 * 1024; // 20 MB direct Supabase upload limit
export const MAX_PDF_AI_CHAT_PAGES = 500; // 500 pages direct upload / chunked OCR limit
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB image storage

export const UNIFIED_UPLOAD_ACCEPT =
  "application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp";

export type DetectedResourceKind =
  | { kind: "book"; mimeType: "application/pdf" }
  | { kind: "image"; mimeType: "image/jpeg" | "image/png" | "image/webp" };

export type FileValidationResult =
  | {
      ok: true;
      kind: "book" | "image";
      mimeType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      fileName: string;
      fileSizeBytes: number;
      sha256Hash: string;
      bytes: Uint8Array;
    }
  | {
      ok: false;
      error: string;
    };

function hasPdfMagic(bytes: Uint8Array): boolean {
  const maxScan = Math.min(bytes.length, 1024);
  let i = 0;
  while (
    i < maxScan &&
    (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x00)
  ) {
    i++;
  }
  return (
    i + 4 < bytes.length &&
    bytes[i] === 0x25 && // %
    bytes[i + 1] === 0x50 && // P
    bytes[i + 2] === 0x44 && // D
    bytes[i + 3] === 0x46 && // F
    bytes[i + 4] === 0x2d // -
  );
}

function hasJpegMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasPngMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function hasWebpMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  );
}

export function detectKindFromBytes(bytes: Uint8Array): DetectedResourceKind | null {
  if (hasPdfMagic(bytes)) return { kind: "book", mimeType: "application/pdf" };
  if (hasJpegMagic(bytes)) return { kind: "image", mimeType: "image/jpeg" };
  if (hasPngMagic(bytes)) return { kind: "image", mimeType: "image/png" };
  if (hasWebpMagic(bytes)) return { kind: "image", mimeType: "image/webp" };
  return null;
}

export function deriveTitleFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, "").trim();
  return withoutExt || fileName.trim() || "Untitled resource";
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function arraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  const hashBytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < hashBytes.length; i++) {
    hex += hashBytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function validateAndHashUpload(file: File): Promise<FileValidationResult> {
  const fileName = file.name || "resource";
  const lower = fileName.toLowerCase();
  const mime = (file.type || "").toLowerCase();

  const looksSupported =
    lower.endsWith(".pdf") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp") ||
    mime === "application/pdf" ||
    mime === "application/x-pdf" ||
    mime === "image/jpeg" ||
    mime === "image/png" ||
    mime === "image/webp";

  if (!looksSupported) {
    return {
      ok: false,
      error: "Unsupported file type. Upload a PDF, JPG, JPEG, PNG, or WebP file.",
    };
  }

  if (file.size === 0) {
    return { ok: false, error: "The selected file is empty." };
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, error: "Could not read the selected file. Please try again." };
  }

  const detected = detectKindFromBytes(bytes);
  if (!detected) {
    return {
      ok: false,
      error: "File contents do not match a valid PDF, JPG, PNG, or WebP document.",
    };
  }

  if (detected.kind === "book" && file.size > MAX_PDF_READER_BYTES) {
    return {
      ok: false,
      error: "PDF exceeds the 20 MB upload limit.",
    };
  }
  if (detected.kind === "image" && file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Image is too large (maximum 10 MB).",
    };
  }

  const sha256Hash = await computeSha256Hex(bytes);

  return {
    ok: true,
    kind: detected.kind,
    mimeType: detected.mimeType,
    fileName,
    fileSizeBytes: file.size,
    sha256Hash,
    bytes,
  };
}

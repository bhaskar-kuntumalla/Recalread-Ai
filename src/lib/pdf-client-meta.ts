"use client";

// Browser-only metadata extraction helpers (never imported on server).
// Preserves honest metadata: missing embedded PDF title/author remain null.

export type ExtractedPdfMeta = {
  pageCount: number | null;
  title: string | null;
  author: string | null;
  status: "ready" | "failed";
  error?: string;
};

export async function extractPdfClientMeta(bytes: Uint8Array): Promise<ExtractedPdfMeta> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const data = new Uint8Array(bytes.byteLength);
    data.set(bytes);

    const loadingTask = pdfjs.getDocument({
      data,
      isEvalSupported: false,
      useSystemFonts: true,
    });

    let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
    try {
      pdfDoc = await loadingTask.promise;
      const pageCount = pdfDoc.numPages || null;
      let title: string | null = null;
      let author: string | null = null;

      try {
        const meta = await pdfDoc.getMetadata();
        const info = (meta?.info ?? {}) as Record<string, unknown>;
        if (typeof info.Title === "string" && info.Title.trim()) {
          title = info.Title.trim().slice(0, 160);
        }
        if (typeof info.Author === "string" && info.Author.trim()) {
          author = info.Author.trim().slice(0, 120);
        }
      } catch {
        // Embedded metadata is optional; leave null honestly.
      }

      return { pageCount, title, author, status: "ready" };
    } finally {
      await pdfDoc?.destroy().catch(() => undefined);
      await loadingTask.destroy().catch(() => undefined);
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const msg =
      name === "PasswordException"
        ? "This PDF is password-protected."
        : "Could not inspect this PDF. It may be damaged or unsupported.";
    return { pageCount: null, title: null, author: null, status: "failed", error: msg };
  }
}

export async function extractImageDimensions(
  blob: Blob
): Promise<{ width: number | null; height: number | null }> {
  if (typeof window === "undefined") return { width: null, height: null };
  const url = URL.createObjectURL(blob);
  try {
    const dims = await new Promise<{ width: number | null; height: number | null }>((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          width: Number.isFinite(img.naturalWidth) ? img.naturalWidth : null,
          height: Number.isFinite(img.naturalHeight) ? img.naturalHeight : null,
        });
      };
      img.onerror = () => resolve({ width: null, height: null });
      img.src = url;
    });
    return dims;
  } finally {
    URL.revokeObjectURL(url);
  }
}

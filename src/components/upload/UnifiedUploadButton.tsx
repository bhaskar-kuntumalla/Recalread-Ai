"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { generateId } from "@/lib/conversation-utils";
import {
  deriveTitleFromFileName,
  MAX_PDF_AI_CHAT_BYTES,
  MAX_PDF_AI_CHAT_PAGES,
  UNIFIED_UPLOAD_ACCEPT,
  validateAndHashUpload,
} from "@/lib/file-validation";
import { extractImageDimensions, extractPdfClientMeta } from "@/lib/pdf-client-meta";
import { getBlobStore, getLibraryRepository } from "@/lib/repositories";
import { clearUploadActive } from "@/lib/repositories/local/blob-store.idb";
import type { BookRecord, ImageRecord } from "@/lib/repositories/types";

export type UploadOutcome = {
  kind: "book" | "image";
  record: BookRecord | ImageRecord;
  deduplicated: boolean;
  message: string;
};

export default function UnifiedUploadButton({
  onUploaded,
  onError,
  label = "Upload PDF or Image",
  className,
  defaultFolderId = null,
}: {
  onUploaded: (outcome: UploadOutcome) => void;
  onError?: (message: string) => void;
  label?: string;
  className?: string;
  defaultFolderId?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);

  const processFile = async (file: File) => {
    setBusy(true);
    setStatusText("Validating file...");
    const lib = getLibraryRepository();
    const blobs = getBlobStore();
    let activeUploadId: string | null = null;

    try {
      const checked = await validateAndHashUpload(file);
      if (!checked.ok) {
        onError?.(checked.error);
        return;
      }

      // Check metadata for existing identical file (fast path before writing blob).
      if (checked.kind === "book") {
        const lowerName = checked.fileName.trim().toLowerCase();
        const existingBook =
          lib.findBookByHashAndSize(checked.sha256Hash, checked.fileSizeBytes) ??
          lib
            .listBooks()
            .find(
              (b) =>
                !b.sha256Hash &&
                b.fileName.trim().toLowerCase() === lowerName &&
                b.fileSizeBytes === checked.fileSizeBytes
            ) ??
          null;
        if (existingBook) {
          // Verify blob actually exists; if missing, repair it silently.
          const hasBlob = await blobs.getBlob(existingBook.blobKey);
          if (hasBlob) {
            onUploaded({
              kind: "book",
              record: existingBook,
              deduplicated: true,
              message: `"${existingBook.title}" is already in your Library (no duplicate stored).`,
            });
            return;
          }
          activeUploadId = existingBook.id;
          const restored = await blobs.putContentAddressed({
            sha256Hash: checked.sha256Hash,
            fileSizeBytes: checked.fileSizeBytes,
            bytes: checked.bytes,
            mimeType: checked.mimeType,
            refId: existingBook.id,
          });
          if (!restored.ok) {
            onError?.(restored.error);
            return;
          }
          onUploaded({
            kind: "book",
            record: existingBook,
            deduplicated: true,
            message: `Restored local PDF binary for "${existingBook.title}".`,
          });
          return;
        }
      } else {
        const existingImg = lib.findImageByHashAndSize(checked.sha256Hash, checked.fileSizeBytes);
        if (existingImg) {
          const hasBlob = await blobs.getBlob(existingImg.blobKey);
          if (hasBlob) {
            onUploaded({
              kind: "image",
              record: existingImg,
              deduplicated: true,
              message: `"${existingImg.title}" is already in your Library (no duplicate stored).`,
            });
            return;
          }
          activeUploadId = existingImg.id;
          const restored = await blobs.putContentAddressed({
            sha256Hash: checked.sha256Hash,
            fileSizeBytes: checked.fileSizeBytes,
            bytes: checked.bytes,
            mimeType: checked.mimeType,
            refId: existingImg.id,
          });
          if (!restored.ok) {
            onError?.(restored.error);
            return;
          }
          onUploaded({
            kind: "image",
            record: existingImg,
            deduplicated: true,
            message: `Restored local image binary for "${existingImg.title}".`,
          });
          return;
        }
      }

      const newId = generateId();
      activeUploadId = newId;
      const now = new Date().toISOString();

      // Atomic two-phase write step 1: commit binary blob to IndexedDB FIRST.
      setStatusText("Saving file locally...");
      const putResult = await blobs.putContentAddressed({
        sha256Hash: checked.sha256Hash,
        fileSizeBytes: checked.fileSizeBytes,
        bytes: checked.bytes,
        mimeType: checked.mimeType,
        refId: newId,
      });

      if (!putResult.ok) {
        onError?.(putResult.error);
        return;
      }

      // Extract honest metadata (never invent authors/titles).
      if (checked.kind === "book") {
        setStatusText("Inspecting PDF...");
        const pdfMeta = await extractPdfClientMeta(checked.bytes);
        const overAiLimit =
          checked.fileSizeBytes > MAX_PDF_AI_CHAT_BYTES ||
          (pdfMeta.pageCount !== null && pdfMeta.pageCount > MAX_PDF_AI_CHAT_PAGES);

        const bookRecord: BookRecord = {
          id: newId,
          title: pdfMeta.title || deriveTitleFromFileName(checked.fileName),
          author: pdfMeta.author,
          fileName: checked.fileName,
          mimeType: "application/pdf",
          fileSizeBytes: checked.fileSizeBytes,
          sha256Hash: checked.sha256Hash,
          blobKey: putResult.blobKey,
          pageCount: pdfMeta.pageCount,
          folderId: defaultFolderId,
          collectionIds: [],
          tags: [],
          extractionStatus:
            pdfMeta.status === "failed"
              ? "failed"
              : overAiLimit
                ? "too_large_for_ai"
                : "ready",
          extractionError: pdfMeta.error,
          lastOpenedAt: null,
          createdAt: now,
          updatedAt: now,
        };

        // Atomic two-phase write step 2: commit metadata. Roll back blob on failure!
        const saved = lib.saveBook(bookRecord);
        clearUploadActive(newId);
        if (!saved.ok) {
          await blobs.removeRefAndDeleteIfUnused(putResult.blobKey, newId);
          onError?.(saved.storageWarning || "Could not save book metadata.");
          return;
        }

        const aiNote =
          pdfMeta.status === "failed"
            ? ` Added to Library (${pdfMeta.error || "preview unavailable"}).`
            : overAiLimit
              ? ` Readable here; AI chat supports PDFs up to 20 MB / 500 pages.`
              : "";
        onUploaded({
          kind: "book",
          record: bookRecord,
          deduplicated: putResult.deduplicated,
          message: `Added book "${bookRecord.title}"${bookRecord.pageCount ? ` (${bookRecord.pageCount} pages)` : ""}.${aiNote}`,
        });
      } else {
        setStatusText("Reading image details...");
        const dims = await extractImageDimensions(
          new Blob([new Uint8Array(checked.bytes)], { type: checked.mimeType })
        );
        const imageRecord: ImageRecord = {
          id: newId,
          title: deriveTitleFromFileName(checked.fileName),
          fileName: checked.fileName,
          mimeType: checked.mimeType as "image/jpeg" | "image/png" | "image/webp",
          fileSizeBytes: checked.fileSizeBytes,
          sha256Hash: checked.sha256Hash,
          blobKey: putResult.blobKey,
          width: dims.width,
          height: dims.height,
          folderId: defaultFolderId,
          collectionIds: [],
          tags: [],
          lastOpenedAt: null,
          createdAt: now,
          updatedAt: now,
        };

        const saved = lib.saveImage(imageRecord);
        clearUploadActive(newId);
        if (!saved.ok) {
          await blobs.removeRefAndDeleteIfUnused(putResult.blobKey, newId);
          onError?.(saved.storageWarning || "Could not save image metadata.");
          return;
        }

        onUploaded({
          kind: "image",
          record: imageRecord,
          deduplicated: putResult.deduplicated,
          message: `Added image "${imageRecord.title}" independently. Link it to any book anytime.`,
        });
      }
    } catch (err) {
      onError?.(
        err instanceof Error && err.message
          ? err.message
          : "Upload failed. Please try again."
      );
    } finally {
      if (activeUploadId) {
        clearUploadActive(activeUploadId);
      }
      setBusy(false);
      setStatusText(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className={
          className ||
          "inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-orange-500 disabled:cursor-wait disabled:opacity-70"
        }
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
        <span>{busy ? statusText || "Uploading..." : label}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={UNIFIED_UPLOAD_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          e.currentTarget.value = "";
          if (f) void processFile(f);
        }}
      />
    </>
  );
}

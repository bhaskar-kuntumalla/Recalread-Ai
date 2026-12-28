import type { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import { getBlobStore } from "@/lib/repositories";

export interface CloudDocumentSummary {
  id: string;
  fileName: string;
  byteSize: number;
  pageCount: number | null;
  status: string;
  hasExtractableText: boolean | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Claims any eligible guest documents for the signed-in user, then merges
 * cloud-stored documents into the local library cache without duplicates.
 */
export async function syncCloudLibrary(
  lib: LocalLibraryRepository,
): Promise<{ synced: boolean; count: number }> {
  try {
    // Best-effort claim: returns 401 for unauthenticated guests, which is expected.
    await fetch("/api/documents/claim", { method: "POST" }).catch(() => undefined);

    const res = await fetch("/api/documents", { cache: "no-store" });
    if (!res.ok) return { synced: false, count: 0 };

    const json = (await res.json()) as {
      ok?: boolean;
      documents?: CloudDocumentSummary[];
    };
    const docs = Array.isArray(json.documents) ? json.documents : [];
    if (docs.length === 0) return { synced: true, count: 0 };

    const existing = lib.listBooks();
    const byDocId = new Set(
      existing.map((b) => b.documentId).filter((id): id is string => Boolean(id)),
    );

    let added = 0;
    for (const d of docs) {
      if (byDocId.has(d.id)) continue;
      const title = d.fileName.replace(/\.pdf$/i, "") || d.fileName;
      lib.saveBook({
        id: `cloud_${d.id}`,
        title,
        author: "",
        fileName: d.fileName,
        mimeType: "application/pdf",
        fileSizeBytes: d.byteSize,
        sha256Hash: "",
        pageCount: d.pageCount ?? 1,
        blobKey: `cloud_${d.id}`,
        documentId: d.id,
        folderId: null,
        collectionIds: [],
        tags: [],
        extractionStatus: d.status === "failed" ? "failed" : "ready",
        extractionError: d.lastError ?? undefined,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        lastOpenedAt: null,
      });
      added++;
    }

    return { synced: true, count: added };
  } catch {
    return { synced: false, count: 0 };
  }
}

/**
 * Ensures a PDF blob is available locally in IndexedDB, downloading it from
 * `/api/documents/[id]/file` when opened on another device.
 */
export async function ensureBookBlob(
  blobKey: string,
  documentId?: string,
): Promise<Blob | null> {
  const blobs = getBlobStore();
  const local = await blobs.getBlob(blobKey);
  if (local) return local;
  if (!documentId) return null;

  try {
    const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}/file`);
    if (!res.ok) return null;
    const blob = await res.blob();
    return blob;
  } catch {
    return null;
  }
}

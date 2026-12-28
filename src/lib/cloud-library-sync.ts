import type { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import { getBlobStore } from "@/lib/repositories";
import { getActiveStorageScope } from "@/lib/storage-scope";

export interface CloudDocumentSummary {
  id: string;
  fileName: string;
  byteSize: number;
  sha256Hash?: string | null;
  pageCount: number | null;
  status: string;
  hasExtractableText: boolean | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

let inFlightSync: {
  scope: string;
  promise: Promise<{ synced: boolean; count: number }>;
} | null = null;

/**
 * Claims any eligible guest documents for the signed-in user, then merges
 * cloud-stored documents into the local library cache without duplicates.
 * Uses an in-flight singleton promise per account scope so concurrent mounts
 * and upload callbacks share a single request and never race to create duplicates.
 */
export async function syncCloudLibrary(
  lib: LocalLibraryRepository,
): Promise<{ synced: boolean; count: number }> {
  const scope = getActiveStorageScope();
  if (inFlightSync && inFlightSync.scope === scope) {
    return inFlightSync.promise;
  }

  const run = async (): Promise<{ synced: boolean; count: number }> => {
    try {
      let changed = lib.deduplicateBooks();

      // Best-effort claim: returns 401 for unauthenticated callers.
      await fetch("/api/documents/claim", { method: "POST" }).catch(() => undefined);

      const res = await fetch("/api/documents", { cache: "no-store" });
      if (!res.ok) return { synced: false, count: changed };

      const json = (await res.json()) as {
        ok?: boolean;
        documents?: CloudDocumentSummary[];
      };
      const docs = Array.isArray(json.documents) ? json.documents : [];
      if (docs.length === 0) return { synced: true, count: changed };

      const existing = lib.listBooks();

      for (const d of docs) {
        const lowerName = d.fileName.trim().toLowerCase();
        const cloudHash = d.sha256Hash ? d.sha256Hash.trim() : "";
        // Priority matching: 1) documentId, 2) sha256Hash + fileSizeBytes, 3) fileName.toLowerCase() + fileSizeBytes.
        const match =
          existing.find((b) => b.documentId && b.documentId === d.id) ??
          (cloudHash
            ? existing.find(
                (b) =>
                  Boolean(b.sha256Hash) &&
                  b.sha256Hash.trim() === cloudHash &&
                  b.fileSizeBytes === d.byteSize,
              )
            : undefined) ??
          existing.find(
            (b) =>
              b.fileName.trim().toLowerCase() === lowerName &&
              b.fileSizeBytes === d.byteSize,
          );

        if (match) {
          const nextStatus = d.status === "failed" ? "failed" : "ready";
          const needsUpdate =
            match.documentId !== d.id ||
            (d.pageCount && d.pageCount > 0 && match.pageCount !== d.pageCount) ||
            (match.extractionStatus !== nextStatus && nextStatus === "ready");
          if (needsUpdate) {
            lib.updateBook(match.id, {
              documentId: d.id,
              ...(d.pageCount && d.pageCount > 0 ? { pageCount: d.pageCount } : {}),
              extractionStatus: nextStatus,
              extractionError: d.lastError ?? undefined,
            });
            match.documentId = d.id;
            if (d.pageCount && d.pageCount > 0) match.pageCount = d.pageCount;
            match.extractionStatus = nextStatus;
            changed++;
          }
          continue;
        }

        const title = d.fileName.replace(/\.pdf$/i, "") || d.fileName;
        const created = {
          id: `cloud_${d.id}`,
          title,
          author: "",
          fileName: d.fileName,
          mimeType: "application/pdf" as const,
          fileSizeBytes: d.byteSize,
          sha256Hash: "",
          pageCount: d.pageCount ?? 1,
          blobKey: `cloud_${d.id}`,
          documentId: d.id,
          folderId: null,
          collectionIds: [],
          tags: [],
          extractionStatus: (d.status === "failed" ? "failed" : "ready") as "failed" | "ready",
          extractionError: d.lastError ?? undefined,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          lastOpenedAt: null,
        };
        lib.saveBook(created);
        existing.push(created);
        changed++;
      }

      changed += lib.deduplicateBooks();
      return { synced: true, count: changed };
    } catch {
      return { synced: false, count: 0 };
    } finally {
      if (inFlightSync?.promise === promise) {
        inFlightSync = null;
      }
    }
  };

  const promise = run();
  inFlightSync = { scope, promise };
  return promise;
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

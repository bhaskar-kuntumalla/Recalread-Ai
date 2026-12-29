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

const CLOUD_LIBRARY_COOLDOWN_MS = 15_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves the canonical Supabase `pdf_documents.id` UUID for a book record,
 * preferring `book.documentId` and falling back to stripping the `cloud_` prefix
 * from `book.id`.
 */
export function resolveCanonicalDocumentId(
  book: { id?: string | null; documentId?: string | null } | null | undefined,
): string | null {
  if (!book) return null;
  const rawDocId = typeof book.documentId === "string" ? book.documentId.trim() : "";
  if (rawDocId) {
    const normalized = rawDocId.startsWith("cloud_") ? rawDocId.slice(6) : rawDocId;
    if (UUID_RE.test(normalized)) return normalized;
  }
  const rawId = typeof book.id === "string" ? book.id.trim() : "";
  if (rawId.startsWith("cloud_")) {
    const stripped = rawId.slice(6);
    if (UUID_RE.test(stripped)) return stripped;
  }
  return null;
}

let inFlightSync: {
  scope: string;
  promise: Promise<{ synced: boolean; count: number }>;
} | null = null;
const lastSyncAtByScope = new Map<string, number>();

/**
 * Merges cloud-stored documents into the local library cache without duplicates.
 * Uses an in-flight singleton promise and a 15s cooldown per account scope so
 * concurrent mounts and back-navigation never spam `/api/documents`.
 */
export async function syncCloudLibrary(
  lib: LocalLibraryRepository,
  options?: { force?: boolean },
): Promise<{ synced: boolean; count: number }> {
  const scope = getActiveStorageScope();
  if (inFlightSync && inFlightSync.scope === scope) {
    return inFlightSync.promise;
  }
  const lastAt = lastSyncAtByScope.get(scope) ?? 0;
  if (!options?.force && Date.now() - lastAt < CLOUD_LIBRARY_COOLDOWN_MS) {
    return { synced: true, count: 0 };
  }

  const run = async (): Promise<{ synced: boolean; count: number }> => {
    try {
      let changed = lib.deduplicateBooks();

      const res = await fetch("/api/documents", { cache: "no-store" });
      if (!res.ok) return { synced: false, count: changed };
      lastSyncAtByScope.set(scope, Date.now());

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

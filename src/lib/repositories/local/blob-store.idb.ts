// Content-addressed IndexedDB binary storage for local Phase 2 prototype.
// NEVER stores binary PDFs or images in localStorage.
// Handles quota errors, private-mode unavailability, aborted writes,
// collision-safe byte verification, ref counting, and orphan cleanup.

import { arraysEqual } from "@/lib/file-validation";
import type { BlobPutResult, BlobStore } from "@/lib/repositories/types";

const DB_NAME = "recallread.blobs.v1";
const DB_VERSION = 1;
const STORE_NAME = "blobs";
const DEFAULT_ORPHAN_GRACE_MS = 10 * 60 * 1000; // 10 minutes — protects concurrent uploads in other tabs
const ACTIVE_UPLOADS_KEY = "recallread.active-uploads.v1";

type StoredBlobEntry = {
  key: string;
  sha256Hash: string;
  fileSizeBytes: number;
  mimeType: string;
  blob: Blob;
  refs: string[];
  createdAt: string;
};

function readActiveUploads(): Record<string, number> {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ACTIVE_UPLOADS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

function markUploadActive(refId: string): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
  try {
    const map = readActiveUploads();
    map[refId] = Date.now();
    window.localStorage.setItem(ACTIVE_UPLOADS_KEY, JSON.stringify(map));
  } catch {
    // non-fatal; minAgeMs grace period still protects the write
  }
}

export function clearUploadActive(refId: string): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
  try {
    const map = readActiveUploads();
    if (refId in map) {
      delete map[refId];
      window.localStorage.setItem(ACTIVE_UPLOADS_KEY, JSON.stringify(map));
    }
  } catch {
    // non-fatal
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openBlobDb(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.reject(Object.assign(new Error("IndexedDB unavailable"), { name: "UnavailableError" }));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      dbPromise = null;
      reject(err);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error("Failed to open IndexedDB."));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error("Browser storage upgrade is blocked by another tab. Close other tabs and retry."));
    };
  });
  return dbPromise;
}

function mapStorageError(err: unknown): { error: string; code: "quota" | "unavailable" | "aborted" | "unknown" } {
  const name = err instanceof Error ? err.name : "";
  if (name === "QuotaExceededError") {
    return {
      code: "quota",
      error: "Browser storage quota is full. Delete unused local resources to free space and try again.",
    };
  }
  if (name === "UnavailableError" || name === "SecurityError") {
    return {
      code: "unavailable",
      error: "Local binary storage (IndexedDB) is unavailable in this browser mode.",
    };
  }
  if (name === "AbortError") {
    return {
      code: "aborted",
      error: "The upload was interrupted before finishing. Please try again.",
    };
  }
  return {
    code: "unknown",
    error: err instanceof Error && err.message ? err.message : "Could not save file to browser storage.",
  };
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error || Object.assign(new Error("Transaction aborted"), { name: "AbortError" }));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB request failed."));
  });
}

export class IndexedDbBlobStore implements BlobStore {
  async putContentAddressed(params: {
    sha256Hash: string;
    fileSizeBytes: number;
    bytes: Uint8Array;
    mimeType: string;
    refId: string;
  }): Promise<BlobPutResult> {
    const baseKey = `${params.sha256Hash}:${params.fileSizeBytes}`;
    markUploadActive(params.refId);

    // Proactive storage estimate check (when supported by browser).
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        if (
          typeof estimate.quota === "number" &&
          typeof estimate.usage === "number" &&
          estimate.quota - estimate.usage < params.fileSizeBytes + 5 * 1024 * 1024
        ) {
          return {
            ok: false,
            code: "quota",
            error: "Not enough browser storage space left for this file (needs file size + 5 MB headroom).",
          };
        }
      } catch {
        // Proceed if estimate() is unsupported or fails softly.
      }
    }

    try {
      const db = await openBlobDb();

      // Check existing entry for collision-safe deduplication.
      const readTx = db.transaction(STORE_NAME, "readonly");
      const existing = (await reqResult(readTx.objectStore(STORE_NAME).get(baseKey))) as
        | StoredBlobEntry
        | undefined;
      await txDone(readTx);

      let targetKey = baseKey;
      if (existing) {
        const existingBytes = new Uint8Array(await existing.blob.arrayBuffer());
        if (arraysEqual(existingBytes, params.bytes)) {
          // Exact byte-for-byte match: reuse existing blob, add refId cleanly.
          const updateTx = db.transaction(STORE_NAME, "readwrite");
          const refs = existing.refs.includes(params.refId)
            ? existing.refs
            : [...existing.refs, params.refId];
          updateTx.objectStore(STORE_NAME).put({ ...existing, refs } satisfies StoredBlobEntry);
          await txDone(updateTx);
          return { ok: true, blobKey: baseKey, deduplicated: true };
        }
        // Cryptographic collision safeguard: disambiguate key instead of overwriting.
        const suffix =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        targetKey = `${baseKey}:${suffix}`;
      }

      const plainBytes = new Uint8Array(params.bytes.byteLength);
      plainBytes.set(params.bytes);
      const entry: StoredBlobEntry = {
        key: targetKey,
        sha256Hash: params.sha256Hash,
        fileSizeBytes: params.fileSizeBytes,
        mimeType: params.mimeType,
        blob: new Blob([plainBytes], { type: params.mimeType }),
        refs: [params.refId],
        createdAt: new Date().toISOString(),
      };

      const writeTx = db.transaction(STORE_NAME, "readwrite");
      writeTx.objectStore(STORE_NAME).put(entry);
      await txDone(writeTx);

      return { ok: true, blobKey: targetKey, deduplicated: false };
    } catch (err) {
      return { ok: false, ...mapStorageError(err) };
    }
  }

  async getBlob(blobKey: string): Promise<Blob | null> {
    if (!blobKey) return null;
    try {
      const db = await openBlobDb();
      const tx = db.transaction(STORE_NAME, "readonly");
      const entry = (await reqResult(tx.objectStore(STORE_NAME).get(blobKey))) as
        | StoredBlobEntry
        | undefined;
      await txDone(tx);
      return entry?.blob ?? null;
    } catch {
      return null;
    }
  }

  async addRef(blobKey: string, refId: string): Promise<void> {
    try {
      const db = await openBlobDb();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const entry = (await reqResult(store.get(blobKey))) as StoredBlobEntry | undefined;
      if (entry && !entry.refs.includes(refId)) {
        store.put({ ...entry, refs: [...entry.refs, refId] } satisfies StoredBlobEntry);
      }
      await txDone(tx);
    } catch {
      // Non-fatal; orphan cleanup reconciles via metadata refs.
    }
  }

  async removeRefAndDeleteIfUnused(blobKey: string, refId: string): Promise<boolean> {
    try {
      const db = await openBlobDb();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const entry = (await reqResult(store.get(blobKey))) as StoredBlobEntry | undefined;
      if (!entry) {
        await txDone(tx);
        return false;
      }
      const nextRefs = entry.refs.filter((r) => r !== refId);
      let deleted = false;
      if (nextRefs.length === 0) {
        store.delete(blobKey);
        deleted = true;
      } else {
        store.put({ ...entry, refs: nextRefs } satisfies StoredBlobEntry);
      }
      await txDone(tx);
      return deleted;
    } catch {
      return false;
    }
  }

  async cleanupOrphans(
    activeRefIds: Set<string>,
    options?: { minAgeMs?: number }
  ): Promise<number> {
    const minAgeMs = options?.minAgeMs ?? DEFAULT_ORPHAN_GRACE_MS;
    const now = Date.now();
    const activeUploads = readActiveUploads();
    try {
      const db = await openBlobDb();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const all = (await reqResult(store.getAll())) as StoredBlobEntry[];
      let removed = 0;
      for (const entry of all) {
        const entryRefs = Array.isArray(entry.refs) ? entry.refs : [];
        // Protect any blob created within the grace window OR marked active by another tab.
        const createdMs = entry.createdAt ? new Date(entry.createdAt).getTime() : 0;
        const isFresh = Number.isFinite(createdMs) && createdMs > 0 && now - createdMs < minAgeMs;
        const activeUploadTtlMs = Math.max(minAgeMs, DEFAULT_ORPHAN_GRACE_MS);
        const hasActiveUpload = entryRefs.some((r) => {
          const startedAt = activeUploads[r];
          return typeof startedAt === "number" && now - startedAt < activeUploadTtlMs;
        });
        if (isFresh || hasActiveUpload) continue;

        const remaining = entryRefs.filter((r) => activeRefIds.has(r));
        if (remaining.length === 0) {
          store.delete(entry.key);
          removed += 1;
        } else if (remaining.length !== entryRefs.length) {
          store.put({ ...entry, refs: remaining } satisfies StoredBlobEntry);
        }
      }
      await txDone(tx);
      return removed;
    } catch {
      return 0;
    }
  }
}

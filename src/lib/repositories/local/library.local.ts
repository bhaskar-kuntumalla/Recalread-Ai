import { generateId } from "@/lib/conversation-utils";
import { isGuestStorageScope, scopedStorageKey } from "@/lib/storage-scope";
import { fireCloudLearningSync } from "@/lib/repositories/local/learning.local";
import type {
  BookImageLink,
  BookRecord,
  CollectionRecord,
  FolderRecord,
  ImageRecord,
  LibraryRepository,
  ReadingProgressRecord,
  ReadingStatus,
  StorageSaveResult,
} from "@/lib/repositories/types";

export const LIBRARY_STORAGE_KEY = "recallread.library.v1";

type StoredLibrary = {
  version: 1;
  books: BookRecord[];
  images: ImageRecord[];
  bookImages: BookImageLink[];
  folders: FolderRecord[];
  collections: CollectionRecord[];
  progress: Record<string, ReadingProgressRecord>;
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function emptyLibrary(): StoredLibrary {
  return {
    version: 1,
    books: [],
    images: [],
    bookImages: [],
    folders: [],
    collections: [],
    progress: {},
  };
}

export function readLibraryStore(scopeOverride?: string): StoredLibrary {
  if (!canUseStorage()) return emptyLibrary();
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(LIBRARY_STORAGE_KEY, scopeOverride));
    if (!raw) return emptyLibrary();
    const parsed = JSON.parse(raw) as Partial<StoredLibrary>;
    if (!parsed || parsed.version !== 1) return emptyLibrary();
    return {
      version: 1,
      books: Array.isArray(parsed.books) ? parsed.books : [],
      images: Array.isArray(parsed.images) ? parsed.images : [],
      bookImages: Array.isArray(parsed.bookImages) ? parsed.bookImages : [],
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      collections: Array.isArray(parsed.collections) ? parsed.collections : [],
      progress: parsed.progress && typeof parsed.progress === "object" ? parsed.progress : {},
    };
  } catch {
    return emptyLibrary();
  }
}

function readLibrary(): StoredLibrary {
  return readLibraryStore();
}

function writeLibrary(data: StoredLibrary, scopeOverride?: string): { ok: boolean; warning?: string } {
  if (!canUseStorage()) return { ok: true };
  try {
    window.localStorage.setItem(
      scopedStorageKey(LIBRARY_STORAGE_KEY, scopeOverride),
      JSON.stringify(data),
    );
    return { ok: true };
  } catch {
    return {
      ok: false,
      warning: "Could not save Library metadata to browser storage (quota full or disabled).",
    };
  }
}

function computeProgress(
  bookId: string,
  lastPage: number,
  pageCount: number | null,
  prev: ReadingProgressRecord | undefined
): ReadingProgressRecord {
  const safePage = Math.max(1, Math.floor(lastPage));
  const clampedPage = pageCount && pageCount > 0 ? Math.min(safePage, pageCount) : safePage;
  const maxPageReached = Math.max(prev?.maxPageReached ?? 0, clampedPage);
  const clampedMax = pageCount && pageCount > 0 ? Math.min(maxPageReached, pageCount) : maxPageReached;

  let percentComplete = 0;
  let status: ReadingStatus = "reading";
  if (pageCount && pageCount > 0) {
    percentComplete = Math.round((clampedMax / pageCount) * 100);
    if (clampedMax >= pageCount) {
      percentComplete = 100;
      status = "completed";
    } else if (clampedMax >= 1) {
      status = "reading";
    }
  } else {
    status = "reading";
  }

  return {
    bookId,
    lastPage: clampedPage,
    maxPageReached: clampedMax,
    percentComplete,
    status,
    updatedAt: new Date().toISOString(),
  };
}

export class LocalLibraryRepository implements LibraryRepository {
  listBooks(): BookRecord[] {
    return [...readLibrary().books].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getBook(id: string): BookRecord | null {
    return readLibrary().books.find((b) => b.id === id) ?? null;
  }

  findBookByHashAndSize(sha256Hash: string, fileSizeBytes: number): BookRecord | null {
    return (
      readLibrary().books.find(
        (b) => b.sha256Hash === sha256Hash && b.fileSizeBytes === fileSizeBytes
      ) ?? null
    );
  }

  saveBook(record: BookRecord): StorageSaveResult<BookRecord> {
    const lib = readLibrary();
    const idx = lib.books.findIndex((b) => b.id === record.id);
    if (idx >= 0) lib.books[idx] = record;
    else lib.books.unshift(record);
    const save = writeLibrary(lib);
    return { ok: save.ok, data: record, storageWarning: save.warning };
  }

  updateBook(
    id: string,
    patch: Partial<
      Pick<
        BookRecord,
        | "title"
        | "author"
        | "folderId"
        | "collectionIds"
        | "tags"
        | "pageCount"
        | "documentId"
        | "extractionStatus"
        | "extractionError"
        | "lastOpenedAt"
      >
    >
  ): StorageSaveResult<BookRecord | null> {
    const lib = readLibrary();
    const idx = lib.books.findIndex((b) => b.id === id);
    if (idx < 0) return { ok: false, data: null };
    const updated: BookRecord = {
      ...lib.books[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    lib.books[idx] = updated;
    const save = writeLibrary(lib);
    return { ok: save.ok, data: updated, storageWarning: save.warning };
  }

  /**
   * Collapses duplicate book records in place using priority matching:
   * 1) documentId, 2) sha256Hash + fileSizeBytes, 3) fileName.toLowerCase() + fileSizeBytes.
   * Prefers local (non-cloud_*) entries so local metadata & blobs are preserved.
   */
  deduplicateBooks(): number {
    const lib = readLibrary();
    if (lib.books.length <= 1) return 0;

    // Sort so non-cloud local records are processed first and kept as canonical.
    const sorted = [...lib.books].sort((a, b) => {
      const aIsCloud = a.id.startsWith("cloud_") ? 1 : 0;
      const bIsCloud = b.id.startsWith("cloud_") ? 1 : 0;
      if (aIsCloud !== bIsCloud) return aIsCloud - bIsCloud;
      const aHasHash = a.sha256Hash ? 0 : 1;
      const bHasHash = b.sha256Hash ? 0 : 1;
      if (aHasHash !== bHasHash) return aHasHash - bHasHash;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    const kept: BookRecord[] = [];
    const remap = new Map<string, string>();
    let removed = 0;

    for (const candidate of sorted) {
      const candDocId = candidate.documentId || undefined;
      const candHash = candidate.sha256Hash ? candidate.sha256Hash.trim() : "";
      const candName = candidate.fileName.trim().toLowerCase();

      const match = kept.find((k) => {
        if (candDocId && k.documentId && k.documentId === candDocId) return true;
        if (
          candHash &&
          k.sha256Hash &&
          k.sha256Hash.trim() === candHash &&
          k.fileSizeBytes === candidate.fileSizeBytes
        ) {
          return true;
        }
        if (candName && k.fileName.trim().toLowerCase() === candName && k.fileSizeBytes === candidate.fileSizeBytes) {
          return true;
        }
        return false;
      });

      if (!match) {
        kept.push({ ...candidate });
        continue;
      }

      // Merge metadata into the canonical kept record.
      if (!match.documentId && candDocId) match.documentId = candDocId;
      if (!match.sha256Hash && candHash) match.sha256Hash = candHash;
      if ((!match.pageCount || match.pageCount <= 1) && candidate.pageCount && candidate.pageCount > 1) {
        match.pageCount = candidate.pageCount;
      }
      if (!match.author && candidate.author) match.author = candidate.author;
      if (!match.folderId && candidate.folderId) match.folderId = candidate.folderId;
      if (candidate.collectionIds?.length) {
        match.collectionIds = Array.from(new Set([...match.collectionIds, ...candidate.collectionIds]));
      }
      if (candidate.tags?.length) {
        match.tags = Array.from(new Set([...match.tags, ...candidate.tags]));
      }
      if (candidate.extractionStatus === "ready" && match.extractionStatus !== "ready") {
        match.extractionStatus = "ready";
        match.extractionError = undefined;
      }
      if (
        candidate.lastOpenedAt &&
        (!match.lastOpenedAt ||
          new Date(candidate.lastOpenedAt).getTime() > new Date(match.lastOpenedAt).getTime())
      ) {
        match.lastOpenedAt = candidate.lastOpenedAt;
      }
      remap.set(candidate.id, match.id);
      removed++;
    }

    if (removed === 0) return 0;

    lib.books = kept;
    // Re-point book-image links and progress safely without creating duplicate links.
    const seenLinks = new Set<string>();
    const nextLinks: BookImageLink[] = [];
    for (const link of lib.bookImages) {
      const targetBookId = remap.get(link.bookId) ?? link.bookId;
      const key = `${targetBookId}::${link.imageId}`;
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
      nextLinks.push(targetBookId === link.bookId ? link : { ...link, bookId: targetBookId });
    }
    lib.bookImages = nextLinks;

    for (const [oldId, newId] of remap.entries()) {
      const oldProg = lib.progress[oldId];
      if (!oldProg) continue;
      const existingProg = lib.progress[newId];
      if (
        !existingProg ||
        new Date(oldProg.updatedAt).getTime() > new Date(existingProg.updatedAt).getTime()
      ) {
        lib.progress[newId] = { ...oldProg, bookId: newId };
      }
      delete lib.progress[oldId];
    }

    writeLibrary(lib);
    return removed;
  }

  deleteBook(id: string): StorageSaveResult<BookRecord | null> {
    const lib = readLibrary();
    const target = lib.books.find((b) => b.id === id) ?? null;
    if (!target) return { ok: false, data: null };
    lib.books = lib.books.filter((b) => b.id !== id);
    // Remove ONLY link rows — linked images remain independently stored in lib.images!
    lib.bookImages = lib.bookImages.filter((link) => link.bookId !== id);
    delete lib.progress[id];
    const save = writeLibrary(lib);
    return { ok: save.ok, data: target, storageWarning: save.warning };
  }

  listImages(): ImageRecord[] {
    return [...readLibrary().images].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getImage(id: string): ImageRecord | null {
    return readLibrary().images.find((i) => i.id === id) ?? null;
  }

  findImageByHashAndSize(sha256Hash: string, fileSizeBytes: number): ImageRecord | null {
    return (
      readLibrary().images.find(
        (i) => i.sha256Hash === sha256Hash && i.fileSizeBytes === fileSizeBytes
      ) ?? null
    );
  }

  saveImage(record: ImageRecord): StorageSaveResult<ImageRecord> {
    const lib = readLibrary();
    const idx = lib.images.findIndex((i) => i.id === record.id);
    if (idx >= 0) lib.images[idx] = record;
    else lib.images.unshift(record);
    const save = writeLibrary(lib);
    return { ok: save.ok, data: record, storageWarning: save.warning };
  }

  updateImage(
    id: string,
    patch: Partial<
      Pick<ImageRecord, "title" | "folderId" | "collectionIds" | "tags" | "width" | "height" | "lastOpenedAt">
    >
  ): StorageSaveResult<ImageRecord | null> {
    const lib = readLibrary();
    const idx = lib.images.findIndex((i) => i.id === id);
    if (idx < 0) return { ok: false, data: null };
    const updated: ImageRecord = {
      ...lib.images[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    lib.images[idx] = updated;
    const save = writeLibrary(lib);
    return { ok: save.ok, data: updated, storageWarning: save.warning };
  }

  deleteImage(id: string): StorageSaveResult<ImageRecord | null> {
    const lib = readLibrary();
    const target = lib.images.find((i) => i.id === id) ?? null;
    if (!target) return { ok: false, data: null };
    lib.images = lib.images.filter((i) => i.id !== id);
    lib.bookImages = lib.bookImages.filter((link) => link.imageId !== id);
    const save = writeLibrary(lib);
    return { ok: save.ok, data: target, storageWarning: save.warning };
  }

  listBookImageLinks(): BookImageLink[] {
    return [...readLibrary().bookImages];
  }

  getImagesForBook(bookId: string): ImageRecord[] {
    const lib = readLibrary();
    const ids = new Set(lib.bookImages.filter((l) => l.bookId === bookId).map((l) => l.imageId));
    return lib.images.filter((img) => ids.has(img.id));
  }

  getBooksForImage(imageId: string): BookRecord[] {
    const lib = readLibrary();
    const ids = new Set(lib.bookImages.filter((l) => l.imageId === imageId).map((l) => l.bookId));
    return lib.books.filter((b) => ids.has(b.id));
  }

  linkImageToBook(bookId: string, imageId: string): StorageSaveResult<boolean> {
    const lib = readLibrary();
    if (!lib.books.some((b) => b.id === bookId) || !lib.images.some((i) => i.id === imageId)) {
      return { ok: false, data: false };
    }
    if (lib.bookImages.some((l) => l.bookId === bookId && l.imageId === imageId)) {
      return { ok: true, data: true };
    }
    lib.bookImages.push({
      bookId,
      imageId,
      sortOrder: lib.bookImages.filter((l) => l.bookId === bookId).length,
      createdAt: new Date().toISOString(),
    });
    const save = writeLibrary(lib);
    return { ok: save.ok, data: true, storageWarning: save.warning };
  }

  unlinkImageFromBook(bookId: string, imageId: string): StorageSaveResult<boolean> {
    const lib = readLibrary();
    const before = lib.bookImages.length;
    lib.bookImages = lib.bookImages.filter((l) => !(l.bookId === bookId && l.imageId === imageId));
    const save = writeLibrary(lib);
    return { ok: save.ok, data: lib.bookImages.length < before, storageWarning: save.warning };
  }

  listFolders(): FolderRecord[] {
    return [...readLibrary().folders].sort((a, b) => a.name.localeCompare(b.name));
  }

  createFolder(name: string): StorageSaveResult<FolderRecord> {
    const lib = readLibrary();
    const now = new Date().toISOString();
    const folder: FolderRecord = {
      id: generateId(),
      name: name.trim().slice(0, 60) || "Untitled folder",
      createdAt: now,
      updatedAt: now,
    };
    lib.folders.push(folder);
    const save = writeLibrary(lib);
    return { ok: save.ok, data: folder, storageWarning: save.warning };
  }

  renameFolder(id: string, name: string): StorageSaveResult<FolderRecord | null> {
    const clean = name.trim().slice(0, 60);
    if (!clean) return { ok: false, data: null };
    const lib = readLibrary();
    const folder = lib.folders.find((f) => f.id === id);
    if (!folder) return { ok: false, data: null };
    folder.name = clean;
    folder.updatedAt = new Date().toISOString();
    const save = writeLibrary(lib);
    return { ok: save.ok, data: { ...folder }, storageWarning: save.warning };
  }

  deleteFolder(id: string): StorageSaveResult<boolean> {
    const lib = readLibrary();
    const before = lib.folders.length;
    lib.folders = lib.folders.filter((f) => f.id !== id);
    // ON DELETE SET NULL — deleting a folder NEVER deletes its books or images!
    lib.books = lib.books.map((b) => (b.folderId === id ? { ...b, folderId: null } : b));
    lib.images = lib.images.map((i) => (i.folderId === id ? { ...i, folderId: null } : i));
    const save = writeLibrary(lib);
    return { ok: save.ok, data: lib.folders.length < before, storageWarning: save.warning };
  }

  listCollections(): CollectionRecord[] {
    return [...readLibrary().collections].sort((a, b) => a.name.localeCompare(b.name));
  }

  createCollection(name: string, description = ""): StorageSaveResult<CollectionRecord> {
    const lib = readLibrary();
    const now = new Date().toISOString();
    const collection: CollectionRecord = {
      id: generateId(),
      name: name.trim().slice(0, 60) || "Untitled collection",
      description: description.trim().slice(0, 200),
      createdAt: now,
      updatedAt: now,
    };
    lib.collections.push(collection);
    const save = writeLibrary(lib);
    return { ok: save.ok, data: collection, storageWarning: save.warning };
  }

  deleteCollection(id: string): StorageSaveResult<boolean> {
    const lib = readLibrary();
    const before = lib.collections.length;
    lib.collections = lib.collections.filter((c) => c.id !== id);
    lib.books = lib.books.map((b) => ({
      ...b,
      collectionIds: b.collectionIds.filter((cid) => cid !== id),
    }));
    lib.images = lib.images.map((i) => ({
      ...i,
      collectionIds: i.collectionIds.filter((cid) => cid !== id),
    }));
    const save = writeLibrary(lib);
    return { ok: save.ok, data: lib.collections.length < before, storageWarning: save.warning };
  }

  getReadingProgress(bookId: string): ReadingProgressRecord | null {
    return readLibrary().progress[bookId] ?? null;
  }

  listAllReadingProgress(): ReadingProgressRecord[] {
    return Object.values(readLibrary().progress);
  }

  saveReadingProgress(
    bookId: string,
    lastPage: number,
    pageCount: number | null
  ): StorageSaveResult<ReadingProgressRecord> {
    const lib = readLibrary();
    const next = computeProgress(bookId, lastPage, pageCount, lib.progress[bookId]);
    lib.progress[bookId] = next;
    const save = writeLibrary(lib);
    if (save.ok && !isGuestStorageScope()) {
      fireCloudLearningSync("reading_progress", "upsert", {
        book_id: next.bookId,
        last_page: next.lastPage,
        max_page_reached: next.maxPageReached,
        percent_complete: next.percentComplete,
        status: next.status,
        updated_at: next.updatedAt,
      });
    }
    return { ok: save.ok, data: next, storageWarning: save.warning };
  }
}

// Server-only bounded in-memory LRU cache for extracted PDF page text.
// Avoids re-downloading and re-parsing the entire PDF from Supabase Storage on every question.
// IMPORTANT: Always verify document ownership BEFORE calling getCachedDocumentPages().

export type CachedPage = { page: number; text: string };

export type CachedDocumentEntry = {
  pages: CachedPage[];
  totalPages: number;
  usedOcr: boolean;
  cachedAt: number;
};

const MAX_ENTRIES = 50;
const TTL_MS = 30 * 60 * 1000; // 30 minutes; PDF page text is immutable once ready

const cache = new Map<string, CachedDocumentEntry>();

export function getCachedDocumentPages(documentId: string): CachedDocumentEntry | null {
  const entry = cache.get(documentId);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > TTL_MS) {
    cache.delete(documentId);
    return null;
  }
  // Refresh LRU position
  cache.delete(documentId);
  cache.set(documentId, entry);
  return entry;
}

export function setCachedDocumentPages(
  documentId: string,
  entry: Omit<CachedDocumentEntry, "cachedAt">
): void {
  if (cache.has(documentId)) cache.delete(documentId);
  if (cache.size >= MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(documentId, { ...entry, cachedAt: Date.now() });
}

export function invalidateCachedDocumentPages(documentId: string): void {
  cache.delete(documentId);
}

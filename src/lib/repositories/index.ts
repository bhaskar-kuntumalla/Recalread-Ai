import { IndexedDbBlobStore } from "@/lib/repositories/local/blob-store.idb";
import { LocalConversationRepository } from "@/lib/repositories/local/conversations.local";
import { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import type { BlobStore, ConversationRepository, LibraryRepository } from "@/lib/repositories/types";

// Single factory swap point for future Supabase integration (Phase 6).
// Phase 1-2 use local/guest adapters exclusively — no Supabase connection.
let conversationRepoInstance: ConversationRepository | null = null;
let libraryRepoInstance: LibraryRepository | null = null;
let blobStoreInstance: BlobStore | null = null;

export function getConversationRepository(): ConversationRepository {
  if (!conversationRepoInstance) {
    conversationRepoInstance = new LocalConversationRepository();
  }
  return conversationRepoInstance;
}

export function getLibraryRepository(): LibraryRepository {
  if (!libraryRepoInstance) {
    libraryRepoInstance = new LocalLibraryRepository();
  }
  return libraryRepoInstance;
}

export function getBlobStore(): BlobStore {
  if (!blobStoreInstance) {
    blobStoreInstance = new IndexedDbBlobStore();
  }
  return blobStoreInstance;
}

export * from "@/lib/repositories/types";

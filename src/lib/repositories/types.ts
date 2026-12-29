// Shared domain DTOs and repository interfaces for RecallRead AI.
// Designed for 1:1 parity with supabase/migrations/0001_profiles_and_auth.sql
// and 0002_conversations_and_messages.sql so Phase 6 swaps local -> Supabase
// without rewriting UI components.

export type ConversationContextType = "general" | "book" | "image";
export type ConversationTitleSource = "auto" | "manual";
export type MessageRole = "user" | "assistant";
export type MessageStatus = "complete" | "error";

export type SourceMode = "resources_only" | "resources_web";
export type WebStatus = "ok" | "empty" | "unavailable";

export type MessageSource = {
  page: number;
  excerpt: string;
};

export type WebSource = {
  title: string;
  url: string;
  snippet: string;
  domain?: string;
};

export type MessageAttachment = {
  id: string;
  name: string;
  kind: "pdf" | "library_book" | "image";
  documentId?: string;
  /** Persistent private Supabase Storage path (<userId>/<conversationId>/<uuid>.<ext>). */
  storagePath?: string;
  previewUrl?: string;
  sizeBytes?: number;
};

export type ConversationRecord = {
  id: string;
  contextType: ConversationContextType;
  bookId: string | null;
  imageId: string | null;
  /** Optional server-side pdf_documents.id (mapped to DB column pdf_document_id). */
  documentId?: string | null;
  /** Display name for attached/scoped resource (PDF or image filename). */
  resourceName: string | null;
  title: string;
  titleSource: ConversationTitleSource;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
};

export type MessageRecord = {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  meta?: string;
  languageCode?: string;
  sources?: MessageSource[];
  webSources?: WebSource[];
  webStatus?: WebStatus;
  attachments?: MessageAttachment[];
  documentName?: string;
  modelId?: string;
  status: MessageStatus;
  errorMessage?: string;
  retryText?: string;
  createdAt: string;
};

export type CreateConversationInput = {
  id?: string;
  contextType?: ConversationContextType;
  bookId?: string | null;
  imageId?: string | null;
  documentId?: string | null;
  resourceName?: string | null;
  title?: string;
  titleSource?: ConversationTitleSource;
};

export type AddMessageInput = {
  id?: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  meta?: string;
  languageCode?: string;
  sources?: MessageSource[];
  webSources?: WebSource[];
  webStatus?: WebStatus;
  attachments?: MessageAttachment[];
  documentName?: string;
  modelId?: string;
  status?: MessageStatus;
  errorMessage?: string;
  retryText?: string;
};

export type UpdateMessagePatch = Partial<
  Pick<
    MessageRecord,
    "content" | "meta" | "languageCode" | "sources" | "webSources" | "webStatus" | "attachments" | "documentName" | "modelId" | "status" | "errorMessage" | "retryText"
  >
>;

export type StorageSaveResult<T> = {
  ok: boolean;
  data: T;
  storageWarning?: string;
};

export interface ConversationRepository {
  listConversations(): ConversationRecord[];
  getConversation(id: string): ConversationRecord | null;
  createConversation(input?: CreateConversationInput): StorageSaveResult<ConversationRecord>;
  renameConversation(id: string, title: string): StorageSaveResult<ConversationRecord | null>;
  updateConversationDocument(id: string, documentId: string | null, resourceName?: string | null): StorageSaveResult<ConversationRecord | null>;
  deleteConversation(id: string): StorageSaveResult<boolean>;
  deleteConversationsByBookId(bookId: string): StorageSaveResult<number>;
  listMessages(conversationId: string): MessageRecord[];
  appendMessage(input: AddMessageInput): StorageSaveResult<MessageRecord>;
  updateMessage(conversationId: string, messageId: string, patch: UpdateMessagePatch): StorageSaveResult<MessageRecord | null>;
  deleteMessage(conversationId: string, messageId: string): StorageSaveResult<boolean>;
  truncateAfterMessage(conversationId: string, messageIdInclusive: string, includeTarget?: boolean): StorageSaveResult<MessageRecord[]>;
}

// ---------- Phase 2: Digital Library, M:N Book-Image Links & Reading Progress ----------

export type ResourceKind = "book" | "image";
export type ReadingStatus = "not_started" | "reading" | "completed";
export type BookExtractionStatus = "ready" | "too_large_for_ai" | "scanned_needs_ocr" | "failed";

export type BookRecord = {
  id: string;
  title: string;
  /** Real embedded PDF author or user-edited value. Null when unavailable (never invented). */
  author: string | null;
  fileName: string;
  mimeType: "application/pdf";
  fileSizeBytes: number;
  sha256Hash: string;
  /** Content-addressed key into BlobStore (collision-safe). */
  blobKey: string;
  /** Optional server-side pdf_documents.id when uploaded to private Supabase Storage. */
  documentId?: string;
  pageCount: number | null;
  folderId: string | null;
  collectionIds: string[];
  tags: string[];
  extractionStatus: BookExtractionStatus;
  extractionError?: string;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ImageRecord = {
  id: string;
  title: string;
  fileName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  fileSizeBytes: number;
  sha256Hash: string;
  /** Content-addressed key into BlobStore (collision-safe). */
  blobKey: string;
  width: number | null;
  height: number | null;
  folderId: string | null;
  collectionIds: string[];
  tags: string[];
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BookImageLink = {
  bookId: string;
  imageId: string;
  sortOrder: number;
  createdAt: string;
};

export type FolderRecord = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type CollectionRecord = {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
};

export type ReadingProgressRecord = {
  bookId: string;
  lastPage: number;
  maxPageReached: number;
  percentComplete: number;
  status: ReadingStatus;
  updatedAt: string;
};

export type BlobPutResult = {
  ok: true;
  blobKey: string;
  deduplicated: boolean;
} | {
  ok: false;
  error: string;
  code: "quota" | "unavailable" | "aborted" | "unknown";
};

export interface BlobStore {
  putContentAddressed(params: {
    sha256Hash: string;
    fileSizeBytes: number;
    bytes: Uint8Array;
    mimeType: string;
    refId: string;
  }): Promise<BlobPutResult>;
  getBlob(blobKey: string): Promise<Blob | null>;
  addRef(blobKey: string, refId: string): Promise<void>;
  removeRefAndDeleteIfUnused(blobKey: string, refId: string): Promise<boolean>;
  cleanupOrphans(activeRefIds: Set<string>, options?: { minAgeMs?: number }): Promise<number>;
}

export interface LibraryRepository {
  listBooks(): BookRecord[];
  getBook(id: string): BookRecord | null;
  findBookByHashAndSize(sha256Hash: string, fileSizeBytes: number): BookRecord | null;
  saveBook(record: BookRecord): StorageSaveResult<BookRecord>;
  updateBook(id: string, patch: Partial<Pick<BookRecord, "title" | "author" | "folderId" | "collectionIds" | "tags" | "pageCount" | "documentId" | "extractionStatus" | "extractionError" | "lastOpenedAt">>): StorageSaveResult<BookRecord | null>;
  deleteBook(id: string): StorageSaveResult<BookRecord | null>;
  deduplicateBooks(): number;

  listImages(): ImageRecord[];
  getImage(id: string): ImageRecord | null;
  findImageByHashAndSize(sha256Hash: string, fileSizeBytes: number): ImageRecord | null;
  saveImage(record: ImageRecord): StorageSaveResult<ImageRecord>;
  updateImage(id: string, patch: Partial<Pick<ImageRecord, "title" | "folderId" | "collectionIds" | "tags" | "width" | "height" | "lastOpenedAt">>): StorageSaveResult<ImageRecord | null>;
  deleteImage(id: string): StorageSaveResult<ImageRecord | null>;

  listBookImageLinks(): BookImageLink[];
  getImagesForBook(bookId: string): ImageRecord[];
  getBooksForImage(imageId: string): BookRecord[];
  linkImageToBook(bookId: string, imageId: string): StorageSaveResult<boolean>;
  unlinkImageFromBook(bookId: string, imageId: string): StorageSaveResult<boolean>;

  listFolders(): FolderRecord[];
  createFolder(name: string): StorageSaveResult<FolderRecord>;
  renameFolder(id: string, name: string): StorageSaveResult<FolderRecord | null>;
  deleteFolder(id: string): StorageSaveResult<boolean>;

  listCollections(): CollectionRecord[];
  createCollection(name: string, description?: string): StorageSaveResult<CollectionRecord>;
  deleteCollection(id: string): StorageSaveResult<boolean>;

  getReadingProgress(bookId: string): ReadingProgressRecord | null;
  listAllReadingProgress(): ReadingProgressRecord[];
  saveReadingProgress(bookId: string, lastPage: number, pageCount: number | null): StorageSaveResult<ReadingProgressRecord>;
}


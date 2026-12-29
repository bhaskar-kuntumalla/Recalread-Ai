import {
  DEFAULT_CONVERSATION_TITLE,
  deriveConversationTitle,
  generateId,
} from "@/lib/conversation-utils";
import { setCloudSyncStatus } from "@/lib/cloud-sync";
import { getActiveStorageScope, isGuestStorageScope, scopedStorageKey } from "@/lib/storage-scope";
import type {
  AddMessageInput,
  ConversationRecord,
  ConversationRepository,
  CreateConversationInput,
  MessageRecord,
  StorageSaveResult,
  UpdateMessagePatch,
} from "@/lib/repositories/types";

export const CONVERSATIONS_STORAGE_KEY = "recallread.conversations.v1";
const MAX_STORED_CONVERSATIONS = 80;
const MAX_MESSAGES_PER_CONVERSATION = 200;

type StoredPayload = {
  version: 1;
  conversations: ConversationRecord[];
  messagesByConversation: Record<string, MessageRecord[]>;
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function emptyPayload(): StoredPayload {
  return { version: 1, conversations: [], messagesByConversation: {} };
}

export function readConversationsPayload(scopeOverride?: string): StoredPayload {
  if (!canUseStorage()) return emptyPayload();
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(CONVERSATIONS_STORAGE_KEY, scopeOverride));
    if (!raw) return emptyPayload();
    const parsed = JSON.parse(raw) as Partial<StoredPayload>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.conversations)) {
      return emptyPayload();
    }
    const messagesByConversation =
      parsed.messagesByConversation && typeof parsed.messagesByConversation === "object"
        ? parsed.messagesByConversation
        : {};
    return {
      version: 1,
      conversations: parsed.conversations,
      messagesByConversation,
    };
  } catch {
    return emptyPayload();
  }
}

function readPayload(): StoredPayload {
  return readConversationsPayload();
}

function sanitizeMessageForStorage(msg: MessageRecord): MessageRecord {
  if (!msg.attachments || msg.attachments.length === 0) return msg;
  const cleaned = msg.attachments.map((att) =>
    att.previewUrl && att.previewUrl.startsWith("blob:")
      ? { ...att, previewUrl: undefined }
      : att
  );
  return { ...msg, attachments: cleaned };
}

function sanitizePayloadForStorage(payload: StoredPayload): StoredPayload {
  const sanitizedMessages: Record<string, MessageRecord[]> = {};
  for (const [convId, list] of Object.entries(payload.messagesByConversation)) {
    sanitizedMessages[convId] = Array.isArray(list) ? list.map(sanitizeMessageForStorage) : [];
  }
  return {
    version: 1,
    conversations: payload.conversations,
    messagesByConversation: sanitizedMessages,
  };
}

function writePayload(payload: StoredPayload, scopeOverride?: string): { ok: boolean; warning?: string } {
  if (!canUseStorage()) return { ok: true };
  const key = scopedStorageKey(CONVERSATIONS_STORAGE_KEY, scopeOverride);
  const storable = sanitizePayloadForStorage(payload);
  try {
    window.localStorage.setItem(key, JSON.stringify(storable));
    return { ok: true };
  } catch {
    // Graceful quota handling: trim oldest conversations if localStorage is full.
    try {
      const sorted = [...storable.conversations].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
      const keep = sorted.slice(0, Math.max(5, Math.floor(sorted.length * 0.7)));
      const keepIds = new Set(keep.map((c) => c.id));
      const trimmedMessages: Record<string, MessageRecord[]> = {};
      for (const id of keepIds) {
        if (storable.messagesByConversation[id]) {
          trimmedMessages[id] = storable.messagesByConversation[id];
        }
      }
      window.localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          conversations: keep,
          messagesByConversation: trimmedMessages,
        } satisfies StoredPayload)
      );
      return {
        ok: true,
        warning: "Browser storage is nearly full. Older local conversations were trimmed to save this message.",
      };
    } catch {
      return {
        ok: false,
        warning: "Browser storage is full. Please delete older conversations to keep saving history locally.",
      };
    }
  }
}

function enforceContextInvariants(
  contextType: ConversationRecord["contextType"],
  bookId: string | null,
  imageId: string | null
): { contextType: ConversationRecord["contextType"]; bookId: string | null; imageId: string | null } {
  if (contextType === "book" && bookId) {
    return { contextType: "book", bookId, imageId: null };
  }
  if (contextType === "image" && imageId) {
    return { contextType: "image", bookId: null, imageId };
  }
  return { contextType: "general", bookId: null, imageId: null };
}

export class LocalConversationRepository implements ConversationRepository {
  listConversations(): ConversationRecord[] {
    const payload = readPayload();
    return [...payload.conversations].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }

  getConversation(id: string): ConversationRecord | null {
    if (!id) return null;
    const payload = readPayload();
    return payload.conversations.find((c) => c.id === id) ?? null;
  }

  createConversation(input: CreateConversationInput = {}): StorageSaveResult<ConversationRecord> {
    const payload = readPayload();
    const now = new Date().toISOString();
    const context = enforceContextInvariants(
      input.contextType ?? "general",
      input.bookId ?? null,
      input.imageId ?? null
    );
    const title = (input.title || "").trim() || DEFAULT_CONVERSATION_TITLE;
    const record: ConversationRecord = {
      id: input.id || generateId(),
      contextType: context.contextType,
      bookId: context.bookId,
      imageId: context.imageId,
      documentId: input.documentId ?? null,
      resourceName: input.resourceName ?? null,
      title,
      titleSource: input.titleSource ?? "auto",
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const existingIdx = payload.conversations.findIndex((c) => c.id === record.id);
    if (existingIdx >= 0) {
      payload.conversations[existingIdx] = record;
    } else {
      payload.conversations.unshift(record);
    }
    if (!payload.messagesByConversation[record.id]) {
      payload.messagesByConversation[record.id] = [];
    }

    // Keep total stored conversations bounded (never stores binaries).
    if (payload.conversations.length > MAX_STORED_CONVERSATIONS) {
      const sorted = [...payload.conversations].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
      const keep = sorted.slice(0, MAX_STORED_CONVERSATIONS);
      const keepIds = new Set(keep.map((c) => c.id));
      payload.conversations = keep;
      for (const key of Object.keys(payload.messagesByConversation)) {
        if (!keepIds.has(key)) delete payload.messagesByConversation[key];
      }
    }

    const save = writePayload(payload);
    if (save.ok) {
      fireCloudConversationSync("upsert_conversation", toCloudConversation(record));
    }
    return { ok: save.ok, data: record, storageWarning: save.warning };
  }

  renameConversation(id: string, title: string): StorageSaveResult<ConversationRecord | null> {
    const clean = title.replace(/\s+/g, " ").trim().slice(0, 100);
    if (!clean) return { ok: false, data: null };
    const payload = readPayload();
    const conv = payload.conversations.find((c) => c.id === id);
    if (!conv) return { ok: false, data: null };
    conv.title = clean;
    conv.titleSource = "manual";
    conv.updatedAt = new Date().toISOString();
    const save = writePayload(payload);
    if (save.ok) {
      fireCloudConversationSync("upsert_conversation", toCloudConversation(conv));
    }
    return { ok: save.ok, data: { ...conv }, storageWarning: save.warning };
  }

  updateConversationDocument(
    id: string,
    documentId: string | null,
    resourceName?: string | null
  ): StorageSaveResult<ConversationRecord | null> {
    if (!id) return { ok: false, data: null };
    const payload = readPayload();
    const conv = payload.conversations.find((c) => c.id === id);
    if (!conv) return { ok: false, data: null };
    const nextDocId = documentId && documentId.trim() ? documentId.trim() : null;
    const nextName =
      resourceName !== undefined ? resourceName : conv.resourceName;
    if (conv.documentId === nextDocId && conv.resourceName === nextName) {
      return { ok: true, data: { ...conv } };
    }
    conv.documentId = nextDocId;
    conv.resourceName = nextName;
    conv.updatedAt = new Date().toISOString();
    const save = writePayload(payload);
    if (save.ok) {
      fireCloudConversationSync("upsert_conversation", toCloudConversation(conv));
    }
    return { ok: save.ok, data: { ...conv }, storageWarning: save.warning };
  }

  deleteConversation(id: string): StorageSaveResult<boolean> {
    const payload = readPayload();
    const before = payload.conversations.length;
    payload.conversations = payload.conversations.filter((c) => c.id !== id);
    delete payload.messagesByConversation[id];
    const save = writePayload(payload);
    const deleted = payload.conversations.length < before;
    if (save.ok && deleted) {
      fireCloudConversationSync("delete_conversation", id);
    }
    return { ok: save.ok, data: deleted, storageWarning: save.warning };
  }

  deleteConversationsByBookId(bookId: string): StorageSaveResult<number> {
    if (!bookId) return { ok: true, data: 0 };
    const payload = readPayload();
    const toRemove = new Set(
      payload.conversations
        .filter((c) => c.contextType === "book" && c.bookId === bookId)
        .map((c) => c.id)
    );
    if (toRemove.size === 0) return { ok: true, data: 0 };
    // Preserve all general conversations and all other books' conversations untouched.
    payload.conversations = payload.conversations.filter((c) => !toRemove.has(c.id));
    for (const id of toRemove) {
      delete payload.messagesByConversation[id];
    }
    const save = writePayload(payload);
    if (save.ok) {
      for (const id of toRemove) {
        fireCloudConversationSync("delete_conversation", id);
      }
    }
    return { ok: save.ok, data: toRemove.size, storageWarning: save.warning };
  }

  listMessages(conversationId: string): MessageRecord[] {
    if (!conversationId) return [];
    const payload = readPayload();
    const list = payload.messagesByConversation[conversationId];
    return Array.isArray(list) ? list.filter((m) => m.conversationId === conversationId) : [];
  }

  appendMessage(input: AddMessageInput): StorageSaveResult<MessageRecord> {
    const payload = readPayload();
    const now = new Date().toISOString();
    let conv = payload.conversations.find((c) => c.id === input.conversationId);
    if (!conv) {
      conv = {
        id: input.conversationId,
        contextType: input.documentName ? "book" : "general",
        bookId: null,
        imageId: null,
        resourceName: input.documentName ?? null,
        title: DEFAULT_CONVERSATION_TITLE,
        titleSource: "auto",
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      };
      payload.conversations.unshift(conv);
    }

    const record: MessageRecord = {
      id: input.id || generateId(),
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      meta: input.meta,
      languageCode: input.languageCode,
      sources: input.sources && input.sources.length > 0 ? input.sources : undefined,
      webSources: input.webSources && input.webSources.length > 0 ? input.webSources : undefined,
      webStatus: input.webStatus,
      attachments: input.attachments && input.attachments.length > 0 ? input.attachments : undefined,
      documentName: input.documentName,
      modelId: input.modelId,
      status: input.status ?? "complete",
      errorMessage: input.errorMessage,
      retryText: input.retryText,
      createdAt: now,
    };

    const existing = payload.messagesByConversation[input.conversationId] || [];
    const nextList = [...existing, record].slice(-MAX_MESSAGES_PER_CONVERSATION);
    payload.messagesByConversation[input.conversationId] = nextList;

    if (
      input.role === "user" &&
      conv.titleSource === "auto" &&
      (conv.title === DEFAULT_CONVERSATION_TITLE || existing.length === 0)
    ) {
      conv.title = deriveConversationTitle(input.content);
    }
    conv.lastMessageAt = now;
    conv.updatedAt = now;

    const save = writePayload(payload);
    if (save.ok) {
      fireCloudConversationSync("upsert_conversation", toCloudConversation(conv));
      fireCloudConversationSync("upsert_message", toCloudMessage(record));
    }
    return { ok: save.ok, data: record, storageWarning: save.warning };
  }

  updateMessage(
    conversationId: string,
    messageId: string,
    patch: UpdateMessagePatch
  ): StorageSaveResult<MessageRecord | null> {
    const payload = readPayload();
    const list = payload.messagesByConversation[conversationId];
    if (!Array.isArray(list)) return { ok: false, data: null };
    const idx = list.findIndex((m) => m.id === messageId);
    if (idx < 0) return { ok: false, data: null };
    const updated: MessageRecord = {
      ...list[idx],
      ...patch,
      conversationId,
      id: messageId,
    };
    list[idx] = updated;
    const conv = payload.conversations.find((c) => c.id === conversationId);
    if (conv) conv.updatedAt = new Date().toISOString();
    const save = writePayload(payload);
    if (save.ok) {
      fireCloudConversationSync("upsert_message", toCloudMessage(updated));
    }
    return { ok: save.ok, data: updated, storageWarning: save.warning };
  }

  deleteMessage(conversationId: string, messageId: string): StorageSaveResult<boolean> {
    const payload = readPayload();
    const list = payload.messagesByConversation[conversationId];
    if (!Array.isArray(list)) return { ok: true, data: false };
    const next = list.filter((m) => m.id !== messageId);
    payload.messagesByConversation[conversationId] = next;
    const save = writePayload(payload);
    return { ok: save.ok, data: next.length < list.length, storageWarning: save.warning };
  }

  truncateAfterMessage(
    conversationId: string,
    messageIdInclusive: string,
    includeTarget = false
  ): StorageSaveResult<MessageRecord[]> {
    const payload = readPayload();
    const list = payload.messagesByConversation[conversationId] || [];
    const idx = list.findIndex((m) => m.id === messageIdInclusive);
    const next = idx < 0 ? list : includeTarget ? list.slice(0, idx) : list.slice(0, idx + 1);
    payload.messagesByConversation[conversationId] = next;
    const save = writePayload(payload);
    return { ok: save.ok, data: next, storageWarning: save.warning };
  }
}

function toCloudConversation(conv: ConversationRecord): Record<string, unknown> {
  return {
    id: conv.id,
    context_type: conv.contextType,
    book_id: conv.contextType === "book" ? conv.bookId : null,
    image_id: conv.contextType === "image" ? conv.imageId : null,
    pdf_document_id: conv.documentId ?? null,
    resource_name: conv.resourceName,
    title: conv.title,
    title_source: conv.titleSource,
    last_message_at: conv.lastMessageAt,
    created_at: conv.createdAt,
    updated_at: conv.updatedAt,
  };
}

function toCloudMessage(msg: MessageRecord): Record<string, unknown> {
  return {
    id: msg.id,
    conversation_id: msg.conversationId,
    role: msg.role,
    content: msg.content,
    meta: msg.meta ?? null,
    language_code: msg.languageCode ?? null,
    sources_json: msg.sources ?? null,
    document_name: msg.documentName ?? null,
    model_id: msg.modelId ?? null,
    status: msg.status,
    error_message: msg.errorMessage ?? null,
    created_at: msg.createdAt,
  };
}

let cloudConversationQueue: Promise<void> = Promise.resolve();

export function fireCloudConversationSync(
  op: "upsert_conversation" | "upsert_message" | "delete_conversation",
  payload: Record<string, unknown> | string,
): void {
  if (typeof window === "undefined" || isGuestStorageScope()) return;
  const body =
    op === "delete_conversation"
      ? { op, id: String(payload) }
      : { op, record: payload };
  setCloudSyncStatus("saving");
  cloudConversationQueue = cloudConversationQueue
    .then(async () => {
      if (isGuestStorageScope()) return;
      const res = await fetch("/api/cloud/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        setCloudSyncStatus("idle");
        return;
      }
      if (!res.ok) {
        setCloudSyncStatus("error");
        return;
      }
      setCloudSyncStatus("synced");
    })
    .catch(() => {
      setCloudSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
      );
    });
}

const CONV_HYDRATE_COOLDOWN_MS = 15_000;
let inFlightConvHydrate: { scope: string; promise: Promise<boolean> } | null = null;
const lastConvHydrateAt = new Map<string, number>();

export async function hydrateConversationsFromCloud(options?: { force?: boolean }): Promise<boolean> {
  if (typeof window === "undefined" || isGuestStorageScope()) return false;
  const scope = getActiveStorageScope();
  if (inFlightConvHydrate && inFlightConvHydrate.scope === scope) {
    return inFlightConvHydrate.promise;
  }
  const lastAt = lastConvHydrateAt.get(scope) ?? 0;
  if (!options?.force && Date.now() - lastAt < CONV_HYDRATE_COOLDOWN_MS) {
    return true;
  }

  const run = async (): Promise<boolean> => {
  try {
    const res = await fetch("/api/cloud/conversations", { cache: "no-store" });
    if (!res.ok) return false;
    lastConvHydrateAt.set(scope, Date.now());
    const data = (await res.json()) as {
      ok?: boolean;
      conversations?: Array<Record<string, unknown>>;
      messages?: Array<Record<string, unknown>>;
    };
    if (!data.ok) return false;

    const payload = readPayload();
    const convById = new Map(payload.conversations.map((c) => [c.id, c]));

    for (const row of data.conversations ?? []) {
      const id = String(row.id ?? "");
      if (!id) continue;
      const remote: ConversationRecord = {
        id,
        contextType:
          row.context_type === "book" || row.context_type === "image"
            ? row.context_type
            : "general",
        bookId: typeof row.book_id === "string" ? row.book_id : null,
        imageId: typeof row.image_id === "string" ? row.image_id : null,
        documentId: typeof row.pdf_document_id === "string" && row.pdf_document_id ? row.pdf_document_id : null,
        resourceName: typeof row.resource_name === "string" ? row.resource_name : null,
        title: String(row.title ?? DEFAULT_CONVERSATION_TITLE),
        titleSource: row.title_source === "manual" ? "manual" : "auto",
        lastMessageAt: String(row.last_message_at ?? row.updated_at ?? new Date().toISOString()),
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      };
      const local = convById.get(id);
      if (!local) {
        convById.set(id, remote);
      } else if (remote.updatedAt >= local.updatedAt) {
        // Keep local documentId as fallback when remote row is a legacy row with null pdf_document_id.
        convById.set(id, {
          ...remote,
          documentId: remote.documentId ?? local.documentId ?? null,
        });
      } else if (!local.documentId && remote.documentId) {
        convById.set(id, { ...local, documentId: remote.documentId });
      }
    }

    payload.conversations = Array.from(convById.values());

    for (const row of data.messages ?? []) {
      const id = String(row.id ?? "");
      const conversationId = String(row.conversation_id ?? "");
      if (!id || !conversationId) continue;
      const existing = payload.messagesByConversation[conversationId] ?? [];
      if (existing.some((m) => m.id === id)) continue;
      const remoteMsg: MessageRecord = {
        id,
        conversationId,
        role: row.role === "assistant" ? "assistant" : "user",
        content: String(row.content ?? ""),
        meta: typeof row.meta === "string" ? row.meta : undefined,
        languageCode: typeof row.language_code === "string" ? row.language_code : undefined,
        sources: Array.isArray(row.sources_json)
          ? (row.sources_json as MessageRecord["sources"])
          : undefined,
        documentName: typeof row.document_name === "string" ? row.document_name : undefined,
        modelId: typeof row.model_id === "string" ? row.model_id : undefined,
        status: row.status === "error" ? "error" : "complete",
        errorMessage: typeof row.error_message === "string" ? row.error_message : undefined,
        createdAt: String(row.created_at ?? new Date().toISOString()),
      };
      payload.messagesByConversation[conversationId] = [...existing, remoteMsg].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
    }

    writePayload(payload);
    return true;
  } catch {
    return false;
  } finally {
    if (inFlightConvHydrate?.promise === promise) {
      inFlightConvHydrate = null;
    }
  }
  };

  const promise = run();
  inFlightConvHydrate = { scope, promise };
  return promise;
}

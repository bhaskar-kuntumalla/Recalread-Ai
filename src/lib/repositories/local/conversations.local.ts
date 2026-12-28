import {
  DEFAULT_CONVERSATION_TITLE,
  deriveConversationTitle,
  generateId,
} from "@/lib/conversation-utils";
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

function readPayload(): StoredPayload {
  if (!canUseStorage()) return emptyPayload();
  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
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

function writePayload(payload: StoredPayload): { ok: boolean; warning?: string } {
  if (!canUseStorage()) return { ok: true };
  try {
    window.localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch {
    // Graceful quota handling: trim oldest conversations if localStorage is full.
    try {
      const sorted = [...payload.conversations].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
      const keep = sorted.slice(0, Math.max(5, Math.floor(sorted.length * 0.7)));
      const keepIds = new Set(keep.map((c) => c.id));
      const trimmedMessages: Record<string, MessageRecord[]> = {};
      for (const id of keepIds) {
        if (payload.messagesByConversation[id]) {
          trimmedMessages[id] = payload.messagesByConversation[id];
        }
      }
      window.localStorage.setItem(
        CONVERSATIONS_STORAGE_KEY,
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
    return { ok: save.ok, data: { ...conv }, storageWarning: save.warning };
  }

  deleteConversation(id: string): StorageSaveResult<boolean> {
    const payload = readPayload();
    const before = payload.conversations.length;
    payload.conversations = payload.conversations.filter((c) => c.id !== id);
    delete payload.messagesByConversation[id];
    const save = writePayload(payload);
    return { ok: save.ok, data: payload.conversations.length < before, storageWarning: save.warning };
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

export function fireCloudConversationSync(
  op: "upsert_conversation" | "upsert_message" | "delete_conversation",
  payload: Record<string, unknown> | string,
): void {
  if (typeof window === "undefined") return;
  const body =
    op === "delete_conversation"
      ? { op, id: String(payload) }
      : { op, record: payload };
  void fetch("/api/cloud/conversations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

export async function hydrateConversationsFromCloud(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const res = await fetch("/api/cloud/conversations", { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

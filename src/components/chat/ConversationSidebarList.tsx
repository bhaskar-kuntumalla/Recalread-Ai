"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, FileText, MessageSquare, Pencil, Search, Trash2, X } from "lucide-react";
import { groupConversationsByDate } from "@/lib/conversation-utils";
import type { ConversationRecord } from "@/lib/repositories/types";

export default function ConversationSidebarList({
  conversations,
  activeConversationId,
  onSelect,
  onRename,
  onDelete,
  onViewAll,
  compact = false,
}: {
  conversations: ConversationRecord[];
  activeConversationId: string | null;
  onSelect: (conversation: ConversationRecord) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onViewAll?: () => void;
  compact?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const ts = Date.now();
    queueMicrotask(() => setNowMs(ts));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.resourceName || "").toLowerCase().includes(q)
    );
  }, [conversations, search]);

  const groups = useMemo(() => {
    if (filtered.length === 0 || nowMs === null) return [];
    return groupConversationsByDate(filtered, new Date(nowMs));
  }, [filtered, nowMs]);

  const commitRename = (id: string) => {
    const next = draftTitle.trim();
    if (next) onRename(id, next);
    setEditingId(null);
    setDraftTitle("");
  };

  return (
    <div className="space-y-2">
      {!compact && (
        <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5">
          <Search size={13} className="shrink-0 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full bg-transparent text-xs text-gray-200 outline-none placeholder:text-gray-600"
            aria-label="Search conversations"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-gray-500 hover:text-gray-300"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {groups.length === 0 ? (
        <p className="px-2 py-2 text-[11px] text-gray-600">
          {search.trim() ? "No matching conversations." : "No saved conversations yet."}
        </p>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <div key={group.bucket}>
              <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[1.4px] text-gray-600">
                {group.bucket}
              </p>
              <div className="space-y-0.5">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const isEditing = editingId === conv.id;
                  const isConfirming = confirmDeleteId === conv.id;

                  if (isEditing) {
                    return (
                      <div
                        key={conv.id}
                        className="flex items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-500/10 px-2 py-1.5"
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(conv.id);
                            if (e.key === "Escape") {
                              setEditingId(null);
                              setDraftTitle("");
                            }
                          }}
                          autoFocus
                          maxLength={100}
                          className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none"
                          aria-label="Rename conversation"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(conv.id)}
                          className="rounded p-0.5 text-emerald-300 hover:bg-white/10"
                          title="Save name"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setDraftTitle("");
                          }}
                          className="rounded p-0.5 text-gray-400 hover:bg-white/10"
                          title="Cancel"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  }

                  if (isConfirming) {
                    return (
                      <div
                        key={conv.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-red-200">Delete chat?</span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(conv.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-red-500/30 px-1.5 py-0.5 text-[10px] font-medium text-red-100 hover:bg-red-500/45"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-1.5 py-0.5 text-[10px] text-gray-300 hover:bg-white/10"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                        isActive
                          ? "bg-violet-500/15 text-violet-200"
                          : "text-gray-400 hover:bg-white/[0.04] hover:text-gray-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelect(conv)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        title={conv.title}
                      >
                        {conv.contextType === "book" ? (
                          <FileText size={13} className="shrink-0 text-violet-300/80" />
                        ) : (
                          <MessageSquare size={13} className="shrink-0 opacity-70" />
                        )}
                        <span className="truncate">{conv.title}</span>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(conv.id);
                            setDraftTitle(conv.title);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded p-1 text-gray-500 hover:bg-white/10 hover:text-white"
                          title="Rename"
                          aria-label={`Rename ${conv.title}`}
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(conv.id);
                            setEditingId(null);
                          }}
                          className="rounded p-1 text-gray-500 hover:bg-white/10 hover:text-red-300"
                          title="Delete"
                          aria-label={`Delete ${conv.title}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {onViewAll && conversations.length > 0 && (
        <button
          type="button"
          onClick={onViewAll}
          className="mt-1 block w-full rounded-lg px-2 py-1 text-left text-[11px] text-violet-300/80 hover:bg-white/[0.03] hover:text-violet-200"
        >
          Manage all history →
        </button>
      )}
    </div>
  );
}

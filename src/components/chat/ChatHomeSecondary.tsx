"use client";

import Link from "next/link";
import { BookOpen, Clock3, FileText, MessageSquare, NotebookPen } from "lucide-react";
import { formatRelativeTime } from "@/lib/conversation-utils";
import type { ConversationRecord } from "@/lib/repositories/types";

export default function ChatHomeSecondary({
  recentConversations,
  onSelectConversation,
  onOpenLibrary,
  onOpenNotes,
}: {
  recentConversations: ConversationRecord[];
  onSelectConversation: (conversation: ConversationRecord) => void;
  onOpenLibrary: () => void;
  onOpenNotes: () => void;
}) {
  const topRecent = recentConversations.slice(0, 3);

  return (
    <div className="mt-8 space-y-4">
      {topRecent.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[1.2px] text-[var(--muted)]">
              <Clock3 size={12} /> Recent conversations
            </span>
            <Link href="/history" className="text-[11px] text-orange-300/80 hover:text-orange-200">
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {topRecent.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv)}
                className="flex flex-col items-start rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5 text-left transition hover:border-orange-500/30 hover:bg-orange-500/[0.05]"
              >
                <div className="flex w-full items-center gap-1.5 text-xs font-medium text-[var(--foreground)]">
                  {conv.contextType === "book" ? (
                    <FileText size={12} className="shrink-0 text-orange-700 dark:text-orange-300" />
                  ) : (
                    <MessageSquare size={12} className="shrink-0 text-[var(--muted)]" />
                  )}
                  <span className="truncate">{conv.title}</span>
                </div>
                <span className="mt-1 text-[10px] text-[var(--muted)]">
                  {conv.contextType === "book" && conv.resourceName
                    ? conv.resourceName
                    : formatRelativeTime(conv.lastMessageAt)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] text-[var(--muted)]">
        <button
          type="button"
          onClick={onOpenLibrary}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 transition hover:border-white/15 hover:text-[var(--foreground)]"
        >
          <BookOpen size={12} /> My Library
        </button>
        <button
          type="button"
          onClick={onOpenNotes}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 transition hover:border-white/15 hover:text-[var(--foreground)]"
        >
          <NotebookPen size={12} /> My Notes
        </button>
        <Link
          href="/history"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 transition hover:border-white/15 hover:text-[var(--foreground)]"
        >
          <Clock3 size={12} /> History
        </Link>
      </div>
    </div>
  );
}

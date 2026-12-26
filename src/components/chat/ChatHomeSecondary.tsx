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
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[1.2px] text-gray-500">
              <Clock3 size={12} /> Recent conversations
            </span>
            <Link href="/history" className="text-[11px] text-violet-300/80 hover:text-violet-200">
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {topRecent.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv)}
                className="flex flex-col items-start rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-left transition hover:border-violet-500/30 hover:bg-violet-500/[0.05]"
              >
                <div className="flex w-full items-center gap-1.5 text-xs font-medium text-gray-200">
                  {conv.contextType === "book" ? (
                    <FileText size={12} className="shrink-0 text-violet-300" />
                  ) : (
                    <MessageSquare size={12} className="shrink-0 text-gray-400" />
                  )}
                  <span className="truncate">{conv.title}</span>
                </div>
                <span className="mt-1 text-[10px] text-gray-500">
                  {conv.contextType === "book" && conv.resourceName
                    ? conv.resourceName
                    : formatRelativeTime(conv.lastMessageAt)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] text-gray-500">
        <button
          type="button"
          onClick={onOpenLibrary}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] px-2.5 py-1.5 transition hover:border-white/15 hover:text-gray-200"
        >
          <BookOpen size={12} /> My Library
        </button>
        <button
          type="button"
          onClick={onOpenNotes}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] px-2.5 py-1.5 transition hover:border-white/15 hover:text-gray-200"
        >
          <NotebookPen size={12} /> My Notes
        </button>
        <Link
          href="/history"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] px-2.5 py-1.5 transition hover:border-white/15 hover:text-gray-200"
        >
          <Clock3 size={12} /> History
        </Link>
      </div>
    </div>
  );
}

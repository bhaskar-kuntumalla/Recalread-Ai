"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock3, Plus } from "lucide-react";
import ConversationSidebarList from "@/components/chat/ConversationSidebarList";
import { getConversationRepository } from "@/lib/repositories";
import type { ConversationRecord } from "@/lib/repositories/types";
import { useRouter } from "next/navigation";

export default function HistoryPage() {
  const router = useRouter();
  const repo = getConversationRepository();
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const items = repo.listConversations();
    queueMicrotask(() => {
      setConversations(items);
      setHydrated(true);
    });
  }, [repo]);

  const refresh = () => setConversations(repo.listConversations());

  return (
    <main className="min-h-screen bg-[#0b0d12] text-white">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/"
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white"
            >
              <ArrowLeft size={14} /> Back to Chat
            </Link>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Clock3 size={22} className="text-violet-400" />
              Conversation History
            </h1>
            <p className="mt-1 text-xs text-gray-500">
              Saved locally in this browser. Cloud cross-device sync arrives with Supabase in Phase 6.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
          >
            <Plus size={16} /> New conversation
          </Link>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#10131b] p-4">
          {!hydrated ? (
            <p className="py-6 text-center text-xs text-gray-500">Loading history...</p>
          ) : (
            <ConversationSidebarList
              conversations={conversations}
              activeConversationId={null}
              onSelect={(conv) => router.push(`/chat/${conv.id}`)}
              onRename={(id, title) => {
                repo.renameConversation(id, title);
                refresh();
              }}
              onDelete={(id) => {
                repo.deleteConversation(id);
                refresh();
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}

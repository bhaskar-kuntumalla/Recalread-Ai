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
    <main className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/dashboard"
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-[var(--muted)] transition hover:text-[var(--foreground)]"
            >
              <ArrowLeft size={14} /> Back to Chat
            </Link>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Clock3 size={22} className="text-orange-500" />
              Conversation History
            </h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Synced automatically with your account.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-orange-500"
          >
            <Plus size={16} /> New conversation
          </Link>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          {!hydrated ? (
            <p className="py-6 text-center text-xs text-[var(--muted)]">Loading history...</p>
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

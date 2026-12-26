"use client";

import DashboardApp from "@/components/dashboard-app";

export default function ChatConversationClient({
  conversationId,
}: {
  conversationId: string;
}) {
  return <DashboardApp initialConversationId={conversationId} />;
}

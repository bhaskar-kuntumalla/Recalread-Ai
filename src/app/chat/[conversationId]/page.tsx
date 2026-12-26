import { Suspense } from "react";
import ChatConversationClient from "@/components/chat/ChatConversationClient";

export default function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#0b0d12] text-sm text-gray-400">
          Loading conversation...
        </div>
      }
    >
      <ConversationLoader params={params} />
    </Suspense>
  );
}

async function ConversationLoader({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return <ChatConversationClient conversationId={conversationId} />;
}

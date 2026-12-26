import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import BookWorkspaceView from "@/components/library/BookWorkspaceView";

export default function BookWorkspacePage({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col bg-[#0b0d12] text-white">
      <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-white/[0.07] px-4 sm:px-7">
        <Link
          href="/library"
          className="inline-flex items-center gap-2 text-xs text-gray-300 transition hover:text-white"
        >
          <ArrowLeft size={14} /> My Library
        </Link>
        <Link href="/" className="text-xs text-gray-400 hover:text-white">
          General Chat
        </Link>
      </header>
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center p-10 text-xs text-gray-500">
            Loading book workspace...
          </div>
        }
      >
        <BookLoader params={params} />
      </Suspense>
    </main>
  );
}

async function BookLoader({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  return <BookWorkspaceView bookId={bookId} />;
}

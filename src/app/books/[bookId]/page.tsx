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
    <main className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-[var(--border)] px-4 sm:px-7">
        <Link
          href="/library"
          className="inline-flex items-center gap-2 text-xs text-[var(--foreground)]/85 transition hover:text-[var(--foreground)]"
        >
          <ArrowLeft size={14} /> My Library
        </Link>
        <Link href="/" className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]">
          General Chat
        </Link>
      </header>
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center p-10 text-xs text-[var(--muted)]">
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

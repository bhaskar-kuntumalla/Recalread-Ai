import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import LibraryView from "@/components/library/LibraryView";

export default function LibraryRoutePage() {
  return (
    <main className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-[var(--border)] px-4 sm:px-7">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-[var(--foreground)]/85 transition hover:text-[var(--foreground)]"
        >
          <ArrowLeft size={14} /> Back to Chat
        </Link>
        <span className="text-xs font-medium text-[var(--muted)]">RecallRead AI · My Library</span>
      </header>
      <LibraryView />
    </main>
  );
}

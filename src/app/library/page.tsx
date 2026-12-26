import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import LibraryView from "@/components/library/LibraryView";

export default function LibraryRoutePage() {
  return (
    <main className="flex min-h-screen flex-col bg-[#0b0d12] text-white">
      <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-white/[0.07] px-4 sm:px-7">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-gray-300 transition hover:text-white"
        >
          <ArrowLeft size={14} /> Back to Chat
        </Link>
        <span className="text-xs font-medium text-gray-400">RecallRead AI · My Library</span>
      </header>
      <LibraryView />
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, FileText, Library } from "lucide-react";
import { getLibraryRepository } from "@/lib/repositories";
import type { BookRecord, ReadingProgressRecord } from "@/lib/repositories/types";

export default function BookReaderPage({
  onOpenLibrary,
}: {
  onOpenLibrary: () => void;
}) {
  const lib = getLibraryRepository();
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgressRecord>>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const list = lib.listBooks();
    const prog: Record<string, ReadingProgressRecord> = {};
    for (const p of lib.listAllReadingProgress()) prog[p.bookId] = p;
    queueMicrotask(() => {
      setBooks(list);
      setProgressMap(prog);
      setHydrated(true);
    });
  }, [lib]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-700 dark:text-orange-300">
        <BookOpen size={26} />
      </div>
      <h2 className="text-2xl font-semibold text-[var(--foreground)]">Intelligent PDF Reader</h2>
      <p className="mt-2 max-w-md text-xs leading-6 text-[var(--muted)]">
        Choose a PDF from your Library to open the adjustable 70:30 split-screen Reader + contextual AI Chat.
      </p>

      {!hydrated ? (
        <p className="mt-6 text-xs text-[var(--muted)]">Loading your books...</p>
      ) : books.length === 0 ? (
        <button
          type="button"
          onClick={onOpenLibrary}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-orange-500"
        >
          <Library size={16} /> Upload a PDF in My Library
        </button>
      ) : (
        <div className="mt-6 w-full max-w-lg space-y-2 text-left">
          {books.slice(0, 8).map((b) => {
            const p = progressMap[b.id];
            return (
              <Link
                key={b.id}
                href={`/books/${b.id}/read${p ? `?page=${p.lastPage}` : ""}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 transition hover:border-orange-500/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <FileText size={18} className="shrink-0 text-orange-700 dark:text-orange-300" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--foreground)]">{b.title}</p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {p
                        ? `Last read: Page ${p.lastPage} (${p.percentComplete}%)`
                        : b.pageCount
                          ? `${b.pageCount} pages`
                          : "Ready to read"}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-orange-600/90 px-3 py-1.5 text-xs font-medium text-white">
                  {p && p.lastPage > 1 ? "Continue" : "Read"}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

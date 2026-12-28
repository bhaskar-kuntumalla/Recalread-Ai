"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, FileText, Search, X } from "lucide-react";
import { formatFileSize } from "@/lib/file-validation";
import { getLibraryRepository } from "@/lib/repositories";
import type { BookRecord } from "@/lib/repositories/types";

export default function LibraryPickerModal({
  open,
  alreadyAttachedIds,
  onClose,
  onAttach,
}: {
  open: boolean;
  alreadyAttachedIds: string[];
  onClose: () => void;
  onAttach: (books: BookRecord[]) => void;
}) {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const lib = getLibraryRepository();
    const list = lib.listBooks();
    queueMicrotask(() => {
      setBooks(list);
      setQuery("");
      setSelectedIds(new Set(alreadyAttachedIds));
    });
  }, [alreadyAttachedIds, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.fileName.toLowerCase().includes(q)
    );
  }, [books, query]);

  if (!open) return null;

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = () => {
    const picked = books.filter((b) => selectedIds.has(b.id));
    onAttach(picked);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Open My Library"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/15 text-orange-700 dark:text-orange-300">
              <BookOpen size={16} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Open My Library</h2>
              <p className="text-[11px] text-[var(--muted)]">
                Select one or more books to attach without re-uploading.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            aria-label="Close library picker"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search */}
        <div className="border-b border-[var(--border)] px-5 py-3">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search books by title..."
              autoFocus
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2 pl-9 pr-3 text-xs text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]/75 focus:border-orange-500/50"
            />
          </div>
        </div>

        {/* List */}
        <div className="min-h-[180px] flex-1 overflow-y-auto px-5 py-3">
          {books.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <BookOpen size={28} className="mb-2 text-[var(--muted)]/80" />
              <p className="text-sm font-medium text-[var(--foreground)]/85">No books in My Library yet</p>
              <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">
                Upload PDFs from My Library or attach them directly using Files in the + menu.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--muted)]">
              No books match &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <div className="space-y-2">
              {filtered.map((book) => {
                const checked = selectedIds.has(book.id);
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => toggle(book.id)}
                    aria-pressed={checked}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                      checked
                        ? "border-orange-500/50 bg-orange-500/15"
                        : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"
                    }`}
                  >
                    <div className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)] text-orange-700 dark:text-orange-300">
                      <FileText size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[var(--foreground)]">{book.title}</p>
                      <p className="mt-0.5 truncate text-[10px] text-[var(--muted)]">
                        PDF · {formatFileSize(book.fileSizeBytes)}
                        {book.pageCount ? ` · ${book.pageCount} pages` : ""}
                      </p>
                    </div>
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                        checked
                          ? "border-orange-400 bg-orange-600 text-white"
                          : "border-[var(--border)] bg-transparent"
                      }`}
                    >
                      {checked && <Check size={12} strokeWidth={2.5} />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-[var(--muted)]">
              {selectedIds.size} selected
            </span>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[11px] text-orange-700 dark:text-orange-300 hover:text-orange-200"
              >
                Clear selection
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedIds.size === 0}
              className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Attach{selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

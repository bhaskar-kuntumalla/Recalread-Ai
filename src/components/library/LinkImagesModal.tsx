"use client";

import { useEffect, useState } from "react";
import { Image as ImageIcon, Link2, Unlink, X } from "lucide-react";
import { formatFileSize } from "@/lib/file-validation";
import type { BookRecord, ImageRecord } from "@/lib/repositories/types";

export default function LinkImagesModal({
  book,
  allImages,
  linkedImageIds,
  onToggleLink,
  onClose,
}: {
  book: BookRecord;
  allImages: ImageRecord[];
  linkedImageIds: Set<string>;
  onToggleLink: (imageId: string, link: boolean) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const visible = allImages.filter((img) =>
    `${img.title} ${img.fileName} ${img.tags.join(" ")}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">Link Images to Book</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {book.title} · Linking does not duplicate or delete image files.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search library images..."
          className="mt-4 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
        />

        <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
          {visible.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--muted)]">
              {allImages.length === 0
                ? "No images uploaded to My Library yet. Upload a PNG, JPG, or WebP first."
                : "No matching images found."}
            </p>
          ) : (
            visible.map((img) => {
              const linked = linkedImageIds.has(img.id);
              return (
                <div
                  key={img.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-700 dark:text-orange-300">
                      <ImageIcon size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[var(--foreground)]">{img.title}</p>
                      <p className="truncate text-[10px] text-[var(--muted)]">
                        {formatFileSize(img.fileSizeBytes)}
                        {img.width && img.height ? ` · ${img.width}×${img.height}` : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleLink(img.id, !linked)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      linked
                        ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 hover:bg-red-500/15 hover:text-red-200 hover:border-red-500/30"
                        : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)] hover:border-orange-500/40 hover:bg-orange-500/15 hover:text-orange-200"
                    }`}
                  >
                    {linked ? <Unlink size={12} /> : <Link2 size={12} />}
                    <span>{linked ? "Unlink" : "Link"}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

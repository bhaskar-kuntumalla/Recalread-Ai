"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Highlighter,
  Image as ImageIcon,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export default function PdfToolbar({
  bookId,
  bookTitle,
  pageNumber,
  pageCount,
  zoom,
  fitWidth,
  percentComplete,
  linkedImageCount,
  annotationCount = 0,
  isCurrentPageBookmarked = false,
  citationNotice,
  onPageChange,
  onZoomChange,
  onToggleFitWidth,
  onToggleLinkedImages,
  onToggleBookmark,
  onToggleAnnotations,
}: {
  bookId: string;
  bookTitle: string;
  pageNumber: number;
  pageCount: number;
  zoom: number;
  fitWidth: boolean;
  percentComplete: number;
  linkedImageCount: number;
  annotationCount?: number;
  isCurrentPageBookmarked?: boolean;
  citationNotice: string | null;
  onPageChange: (nextPage: number) => void;
  onZoomChange: (nextZoom: number) => void;
  onToggleFitWidth: () => void;
  onToggleLinkedImages: () => void;
  onToggleBookmark?: () => void;
  onToggleAnnotations?: () => void;
}) {
  const [pageDraft, setPageDraft] = useState<string | null>(null);

  const commitPage = () => {
    if (pageDraft === null) return;
    const parsed = Number.parseInt(pageDraft, 10);
    if (Number.isFinite(parsed)) {
      onPageChange(Math.max(1, Math.min(parsed, Math.max(1, pageCount))));
    }
    setPageDraft(null);
  };

  return (
    <div className="shrink-0 border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={`/books/${bookId}`}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            title="Back to Book Workspace"
            aria-label="Back to Book Workspace"
          >
            <ArrowLeft size={15} />
          </Link>
          <span className="max-w-[160px] truncate text-xs font-medium text-[var(--foreground)] sm:max-w-[240px]">
            {bookTitle}
          </span>
          {citationNotice && (
            <span className="rounded-md bg-orange-500/20 px-2 py-0.5 text-[10px] font-medium text-orange-700 dark:text-orange-200">
              {citationNotice}
            </span>
          )}
        </div>

        {/* Page navigation */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, pageNumber - 1))}
            disabled={pageNumber <= 1}
            className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="Previous page"
          >
            <ChevronLeft size={15} />
          </button>
          <div className="inline-flex items-center gap-1 tabular-nums text-xs text-[var(--foreground)]/85">
            <input
              type="text"
              inputMode="numeric"
              value={pageDraft ?? String(pageNumber)}
              onFocus={() => setPageDraft(String(pageNumber))}
              onChange={(e) => setPageDraft(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={commitPage}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitPage();
                if (e.key === "Escape") setPageDraft(null);
              }}
              aria-label="Current page number"
              className="w-10 rounded-md border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-center tabular-nums text-xs text-[var(--foreground)] outline-none transition focus:border-orange-500/60 focus:ring-1 focus:ring-orange-500/40"
            />
            <span className="text-[var(--muted)]">/ {pageCount || 1}</span>
          </div>
          <button
            type="button"
            onClick={() => onPageChange(Math.min(Math.max(1, pageCount), pageNumber + 1))}
            disabled={pageCount > 0 && pageNumber >= pageCount}
            className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="Next page"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        {/* Zoom + Linked Images */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(50, zoom - 15))}
            className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <span className="w-10 text-center tabular-nums text-[11px] text-[var(--muted)]">
            {fitWidth ? "Fit" : `${zoom}%`}
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(250, zoom + 15))}
            className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            onClick={onToggleFitWidth}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] transition ${
              fitWidth
                ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200"
                : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
            title="Fit page width"
          >
            <Maximize2 size={11} />
            <span className="hidden sm:inline">Fit</span>
          </button>
          {onToggleBookmark && (
            <button
              type="button"
              onClick={onToggleBookmark}
              className={`rounded-lg border p-1.5 transition ${
                isCurrentPageBookmarked
                  ? "border-amber-400/50 bg-amber-500/20 text-amber-700 dark:text-amber-300"
                  : "border-[var(--border)] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] hover:text-amber-200"
              }`}
              title={isCurrentPageBookmarked ? "Edit/remove bookmark" : "Bookmark this page"}
              aria-label={isCurrentPageBookmarked ? "Page bookmarked" : "Bookmark current page"}
            >
              <Bookmark size={12} fill={isCurrentPageBookmarked ? "currentColor" : "none"} />
            </button>
          )}
          {onToggleAnnotations && (
            <button
              type="button"
              onClick={onToggleAnnotations}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-[10px] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
              title="Highlights & Bookmarks"
              aria-label="Open highlights and bookmarks"
            >
              <Highlighter size={11} className="text-yellow-700 dark:text-yellow-300" />
              <span className="tabular-nums">{annotationCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleLinkedImages}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-[10px] text-[var(--foreground)]/85 transition hover:bg-[var(--surface-elevated)]"
            title="View linked images"
          >
            <ImageIcon size={11} className="text-sky-700 dark:text-sky-300" />
            <span className="tabular-nums">{linkedImageCount}</span>
          </button>
        </div>
      </div>

      {/* Slim reading progress bar */}
      <div className="h-0.5 w-full bg-[var(--surface-elevated)]">
        <div
          className="h-full bg-orange-500 transition-[width]"
          style={{ width: `${Math.min(100, Math.max(0, percentComplete))}%` }}
        />
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type {
  BookRecord,
  CollectionRecord,
  FolderRecord,
  ImageRecord,
} from "@/lib/repositories/types";

export default function ResourceMetadataModal({
  kind,
  resource,
  folders,
  collections,
  onSave,
  onClose,
}: {
  kind: "book" | "image";
  resource: BookRecord | ImageRecord;
  folders: FolderRecord[];
  collections: CollectionRecord[];
  onSave: (patch: {
    title: string;
    author?: string | null;
    folderId: string | null;
    collectionIds: string[];
    tags: string[];
  }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(resource.title);
  const [author, setAuthor] = useState(
    kind === "book" ? (resource as BookRecord).author || "" : ""
  );
  const [folderId, setFolderId] = useState<string>(resource.folderId || "");
  const [collectionIds, setCollectionIds] = useState<string[]>(resource.collectionIds || []);
  const [tagsText, setTagsText] = useState((resource.tags || []).join(", "));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const toggleCollection = (id: string) => {
    setCollectionIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || resource.fileName;
    const tags = Array.from(
      new Set(
        tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 15)
      )
    );
    onSave({
      title: cleanTitle,
      ...(kind === "book" ? { author: author.trim() || null } : {}),
      folderId: folderId || null,
      collectionIds,
      tags,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#111113] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Edit {kind === "book" ? "Book" : "Image"} Details
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-gray-500">{resource.fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1 block text-[11px] text-gray-400">Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              className="w-full rounded-xl border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-white outline-none focus:border-orange-500/50"
            />
          </label>

          {kind === "book" && (
            <label className="block">
              <span className="mb-1 block text-[11px] text-gray-400">
                Author (optional — leave empty if unknown)
              </span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={120}
                placeholder="Unknown"
                className="w-full rounded-xl border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-white outline-none placeholder:text-gray-600 focus:border-orange-500/50"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-[11px] text-gray-400">Folder</span>
            <select
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-white outline-none focus:border-orange-500/50"
            >
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>

          {collections.length > 0 && (
            <div>
              <span className="mb-1.5 block text-[11px] text-gray-400">Collections</span>
              <div className="flex flex-wrap gap-1.5">
                {collections.map((col) => {
                  const active = collectionIds.includes(col.id);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => toggleCollection(col.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] transition ${
                        active
                          ? "border-orange-400/50 bg-orange-500/20 text-orange-200"
                          : "border-white/10 bg-white/[0.02] text-gray-400 hover:text-white"
                      }`}
                    >
                      {col.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-[11px] text-gray-400">
              Tags (comma-separated, e.g. Cryptography, Java, ML)
            </span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Cryptography, Exam"
              className="w-full rounded-xl border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-white outline-none placeholder:text-gray-600 focus:border-orange-500/50"
            />
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs text-gray-300 hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500"
          >
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}

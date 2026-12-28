"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  BookOpen,
  Check,
  FileText,
  Folder,
  FolderPlus,
  Grid2X2,
  Image as ImageIcon,
  Layers,
  Library,
  Link2,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import LinkImagesModal from "@/components/library/LinkImagesModal";
import ResourceMetadataModal from "@/components/library/ResourceMetadataModal";
import UnifiedUploadButton, { type UploadOutcome } from "@/components/upload/UnifiedUploadButton";
import { formatFileSize } from "@/lib/file-validation";
import { getBlobStore, getConversationRepository, getLibraryRepository } from "@/lib/repositories";
import { syncCloudLibrary } from "@/lib/cloud-library-sync";
import { deleteLearningByBookId } from "@/lib/repositories/local/learning.local";
import type {
  BookImageLink,
  BookRecord,
  CollectionRecord,
  FolderRecord,
  ImageRecord,
  ReadingProgressRecord,
} from "@/lib/repositories/types";

type FilterTab = "All Resources" | "Books" | "Images" | "Linked Resources" | "Recently Opened";
type SortOption = "recently_added" | "recently_opened" | "name" | "progress";

type UnifiedItem =
  | { kind: "book"; data: BookRecord; progress: ReadingProgressRecord | null; linkCount: number }
  | { kind: "image"; data: ImageRecord; progress: null; linkCount: number };

export default function LibraryView() {
  const lib = getLibraryRepository();
  const blobs = getBlobStore();
  const convRepo = getConversationRepository();

  const [hydrated, setHydrated] = useState(false);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [images, setImages] = useState<ImageRecord[]>([]);
  const [links, setLinks] = useState<BookImageLink[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgressRecord>>({});

  const [tab, setTab] = useState<FilterTab>("All Resources");
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("recently_added");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [notice, setNotice] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [showCollectionInput, setShowCollectionInput] = useState(false);
  const [linkingBook, setLinkingBook] = useState<BookRecord | null>(null);
  const [editing, setEditing] = useState<{ kind: "book" | "image"; record: BookRecord | ImageRecord } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: "book" | "image"; id: string; title: string } | null>(null);

  useEffect(() => {
    if (!confirmDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmDelete(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDelete]);

  const reload = useCallback(() => {
    const nextBooks = lib.listBooks();
    const nextImages = lib.listImages();
    const nextLinks = lib.listBookImageLinks();
    const nextFolders = lib.listFolders();
    const nextCols = lib.listCollections();
    const nextProg: Record<string, ReadingProgressRecord> = {};
    for (const p of lib.listAllReadingProgress()) {
      nextProg[p.bookId] = p;
    }
    setBooks(nextBooks);
    setImages(nextImages);
    setLinks(nextLinks);
    setFolders(nextFolders);
    setCollections(nextCols);
    setProgressMap(nextProg);
  }, [lib]);

  useEffect(() => {
    lib.deduplicateBooks();
    const nextBooks = lib.listBooks();
    const nextImages = lib.listImages();
    const nextLinks = lib.listBookImageLinks();
    const nextFolders = lib.listFolders();
    const nextCols = lib.listCollections();
    const nextProg: Record<string, ReadingProgressRecord> = {};
    for (const p of lib.listAllReadingProgress()) nextProg[p.bookId] = p;

    void syncCloudLibrary(lib).then((r) => {
      if (r.count > 0) reload();
    });

    queueMicrotask(() => {
      setBooks(nextBooks);
      setImages(nextImages);
      setLinks(nextLinks);
      setFolders(nextFolders);
      setCollections(nextCols);
      setProgressMap(nextProg);
      setHydrated(true);
    });

    // Lightweight startup orphan cleanup in IndexedDB (never touches active refs).
    const activeIds = new Set([...nextBooks.map((b) => b.id), ...nextImages.map((i) => i.id)]);
    void blobs.cleanupOrphans(activeIds);
  }, [blobs, lib]);

  const bookLinkCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) map.set(l.bookId, (map.get(l.bookId) || 0) + 1);
    return map;
  }, [links]);

  const imageLinkCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) map.set(l.imageId, (map.get(l.imageId) || 0) + 1);
    return map;
  }, [links]);

  const items = useMemo<UnifiedItem[]>(() => {
    const q = search.trim().toLowerCase();
    const all: UnifiedItem[] = [
      ...books.map((b) => ({
        kind: "book" as const,
        data: b,
        progress: progressMap[b.id] ?? null,
        linkCount: bookLinkCounts.get(b.id) || 0,
      })),
      ...images.map((i) => ({
        kind: "image" as const,
        data: i,
        progress: null,
        linkCount: imageLinkCounts.get(i.id) || 0,
      })),
    ];

    const filtered = all.filter((item) => {
      if (tab === "Books" && item.kind !== "book") return false;
      if (tab === "Images" && item.kind !== "image") return false;
      if (tab === "Linked Resources" && item.linkCount === 0) return false;
      if (tab === "Recently Opened" && !item.data.lastOpenedAt) return false;
      if (activeFolderId && item.data.folderId !== activeFolderId) return false;
      if (activeCollectionId && !item.data.collectionIds.includes(activeCollectionId)) return false;
      if (q) {
        const hay = `${item.data.title} ${item.data.fileName} ${item.kind === "book" ? item.data.author || "" : ""} ${item.data.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === "name") return a.data.title.localeCompare(b.data.title);
      if (sort === "progress") {
        return (b.progress?.percentComplete ?? -1) - (a.progress?.percentComplete ?? -1);
      }
      if (sort === "recently_opened") {
        const at = a.data.lastOpenedAt ? new Date(a.data.lastOpenedAt).getTime() : 0;
        const bt = b.data.lastOpenedAt ? new Date(b.data.lastOpenedAt).getTime() : 0;
        return bt - at;
      }
      return new Date(b.data.createdAt).getTime() - new Date(a.data.createdAt).getTime();
    });

    return filtered;
  }, [activeCollectionId, activeFolderId, bookLinkCounts, books, imageLinkCounts, images, progressMap, search, sort, tab]);

  const handleUploaded = (outcome: UploadOutcome) => {
    reload();
    setNotice({ kind: "info", text: outcome.message });
  };

  const handleCreateFolder = () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    lib.createFolder(clean);
    setNewFolderName("");
    setShowFolderInput(false);
    reload();
  };

  const handleStartRenameFolder = (folder: FolderRecord) => {
    setEditingFolderId(folder.id);
    setEditingFolderName(folder.name);
  };

  const handleCommitRenameFolder = () => {
    if (!editingFolderId) return;
    const clean = editingFolderName.trim();
    if (!clean) {
      setEditingFolderId(null);
      setEditingFolderName("");
      return;
    }
    lib.renameFolder(editingFolderId, clean);
    setEditingFolderId(null);
    setEditingFolderName("");
    reload();
  };

  const handleDeleteFolder = (folderId: string) => {
    lib.deleteFolder(folderId);
    if (activeFolderId === folderId) setActiveFolderId(null);
    reload();
    setNotice({ kind: "info", text: "Folder removed. All books and images inside remain safe in My Library." });
  };

  const handleCreateCollection = () => {
    const clean = newCollectionName.trim();
    if (!clean) return;
    lib.createCollection(clean);
    setNewCollectionName("");
    setShowCollectionInput(false);
    reload();
  };

  const handleDeleteCollection = (collectionId: string) => {
    lib.deleteCollection(collectionId);
    if (activeCollectionId === collectionId) setActiveCollectionId(null);
    reload();
    setNotice({ kind: "info", text: "Collection removed. All books and images remain safe in My Library." });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === "book") {
      const targetBook = lib.getBook(confirmDelete.id);
      if (targetBook?.documentId) {
        try {
          const res = await fetch(
            `/api/documents/${encodeURIComponent(targetBook.documentId)}`,
            { method: "DELETE" }
          );
          if (!res.ok && res.status !== 404) {
            const payload = (await res.json().catch(() => null)) as { error?: string } | null;
            setNotice({
              kind: "error",
              text:
                payload?.error ||
                `Could not delete "${confirmDelete.title}" from cloud storage. Please try again.`,
            });
            setConfirmDelete(null);
            return;
          }
        } catch {
          setNotice({
            kind: "error",
            text: `Network error deleting "${confirmDelete.title}" from cloud storage. Please try again.`,
          });
          setConfirmDelete(null);
          return;
        }
      }

      const removed = lib.deleteBook(confirmDelete.id);
      const deletedConvs = convRepo.deleteConversationsByBookId(confirmDelete.id);
      deleteLearningByBookId(confirmDelete.id);
      if (removed.data) {
        await blobs.removeRefAndDeleteIfUnused(removed.data.blobKey, removed.data.id);
      }
      const convNote =
        deletedConvs.data > 0
          ? ` Removed ${deletedConvs.data} book conversation${deletedConvs.data === 1 ? "" : "s"}.`
          : "";
      setNotice({
        kind: "info",
        text: `Deleted book "${confirmDelete.title}".${convNote} General chats and linked images remain untouched.`,
      });
    } else {
      const removed = lib.deleteImage(confirmDelete.id);
      if (removed.data) {
        await blobs.removeRefAndDeleteIfUnused(removed.data.blobKey, removed.data.id);
      }
      setNotice({ kind: "info", text: `Deleted image "${confirmDelete.title}".` });
    }
    setConfirmDelete(null);
    reload();
  };

  const linkingBookImageIds = useMemo(() => {
    if (!linkingBook) return new Set<string>();
    return new Set(links.filter((l) => l.bookId === linkingBook.id).map((l) => l.imageId));
  }, [linkingBook, links]);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-[1250px] px-5 py-7 sm:px-8 lg:px-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-1.5 flex items-center gap-2 text-xs text-orange-400">
              <Library size={14} /> YOUR DIGITAL LIBRARY
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)] sm:text-3xl">
              My Library
            </h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              PDF books and independent images stored locally in this browser (IndexedDB). Connect Supabase credentials in Settings to enable cloud sync.
            </p>
          </div>
          <UnifiedUploadButton
            defaultFolderId={activeFolderId}
            onUploaded={handleUploaded}
            onError={(msg) => setNotice({ kind: "error", text: msg })}
          />
        </div>

        {notice && (
          <div
            className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
              notice.kind === "error"
                ? "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-200"
                : "border-orange-500/20 bg-orange-500/10 text-orange-700 dark:text-orange-200"
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Total resources", value: books.length + images.length, icon: Library },
            { label: "Books (PDF)", value: books.length, icon: BookOpen },
            { label: "Images", value: images.length, icon: ImageIcon },
            { label: "Book–Image links", value: links.length, icon: Link2 },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:border-white/15">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--muted)]">{stat.label}</span>
                  <Icon size={16} className="text-orange-400" />
                </div>
                <p className="mt-2 tabular-nums text-2xl font-semibold text-[var(--foreground)]">
                  {hydrated ? stat.value : <span className="inline-block h-7 w-10 animate-pulse rounded-md bg-[var(--surface-elevated)]" />}
                </p>
              </div>
            );
          })}
        </div>

        {/* Folders row */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveFolderId(null)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
              activeFolderId === null
                ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200"
                : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            All folders
          </button>
          {folders.map((folder) =>
            editingFolderId === folder.id ? (
              <div
                key={folder.id}
                className="inline-flex items-center gap-1 rounded-lg border border-orange-500/40 bg-[var(--background)] px-2 py-0.5 text-xs"
              >
                <input
                  type="text"
                  value={editingFolderName}
                  onChange={(e) => setEditingFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCommitRenameFolder();
                    if (e.key === "Escape") {
                      setEditingFolderId(null);
                      setEditingFolderName("");
                    }
                  }}
                  maxLength={60}
                  autoFocus
                  aria-label="Rename folder input"
                  className="w-28 bg-transparent text-xs text-[var(--foreground)] outline-none"
                />
                <button
                  type="button"
                  onClick={handleCommitRenameFolder}
                  className="rounded p-0.5 text-emerald-700 dark:text-emerald-300 hover:bg-[var(--surface-elevated)]"
                  title="Save folder name"
                  aria-label="Save folder name"
                >
                  <Check size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolderId(null);
                    setEditingFolderName("");
                  }}
                  className="rounded p-0.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                  title="Cancel rename"
                  aria-label="Cancel folder rename"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <div
                key={folder.id}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${
                  activeFolderId === folder.id
                    ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200"
                    : "border-[var(--border)] text-[var(--muted)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveFolderId(folder.id)}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--foreground)]"
                >
                  <Folder size={12} />
                  <span>{folder.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartRenameFolder(folder)}
                  className="ml-0.5 rounded p-0.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-orange-200"
                  title="Rename folder"
                  aria-label={`Rename folder ${folder.name}`}
                >
                  <Pencil size={10} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(folder.id)}
                  className="rounded p-0.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                  title="Delete folder (keeps all resources)"
                  aria-label={`Delete folder ${folder.name}`}
                >
                  <X size={11} />
                </button>
              </div>
            )
          )}
          {showFolderInput ? (
            <div className="inline-flex items-center gap-1.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateFolder();
                  if (e.key === "Escape") setShowFolderInput(false);
                }}
                placeholder="Folder name..."
                autoFocus
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
              />
              <button
                type="button"
                onClick={handleCreateFolder}
                className="rounded-lg bg-orange-600 px-2.5 py-1 text-xs text-white hover:bg-orange-500"
              >
                Add
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowFolderInput(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:border-orange-500/40 hover:text-orange-200"
            >
              <FolderPlus size={12} /> New folder
            </button>
          )}
        </div>

        {/* Collections row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCollectionId(null)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
              activeCollectionId === null
                ? "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-200"
                : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            All collections
          </button>
          {collections.map((col) => (
            <div
              key={col.id}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${
                activeCollectionId === col.id
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-200"
                  : "border-[var(--border)] text-[var(--muted)]"
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveCollectionId(col.id)}
                className="inline-flex items-center gap-1.5 hover:text-[var(--foreground)]"
              >
                <Layers size={12} />
                <span>{col.name}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCollection(col.id)}
                className="ml-0.5 rounded p-0.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                title="Delete collection (keeps all resources)"
                aria-label={`Delete collection ${col.name}`}
              >
                <X size={11} />
              </button>
            </div>
          ))}
          {showCollectionInput ? (
            <div className="inline-flex items-center gap-1.5">
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateCollection();
                  if (e.key === "Escape") setShowCollectionInput(false);
                }}
                placeholder="Collection name..."
                autoFocus
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs text-[var(--foreground)] outline-none focus:border-sky-500/50"
              />
              <button
                type="button"
                onClick={handleCreateCollection}
                className="rounded-lg bg-sky-600 px-2.5 py-1 text-xs text-white hover:bg-sky-500"
              >
                Add
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowCollectionInput(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:border-sky-500/40 hover:text-sky-200"
            >
              <Plus size={12} /> New collection
            </button>
          )}
        </div>

        {/* Filter tabs + search + sort */}
        <div className="mt-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-1 border-b border-[var(--border)]">
            {(["All Resources", "Books", "Images", "Linked Resources", "Recently Opened"] as FilterTab[]).map(
              (item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTab(item)}
                  className={`shrink-0 border-b-2 px-3 py-2.5 text-xs transition ${
                    tab === item
                      ? "border-orange-500 text-orange-700 dark:text-orange-300"
                      : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {item}
                </button>
              )
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
              <Search size={13} className="text-[var(--muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, author, tag..."
                className="w-40 bg-transparent text-xs text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]/75 sm:w-52"
              />
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85">
              <ArrowUpDown size={12} className="text-[var(--muted)]" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOption)}
                className="bg-transparent text-xs outline-none"
                aria-label="Sort resources"
              >
                <option value="recently_added" className="bg-[var(--surface)]">Recently added</option>
                <option value="recently_opened" className="bg-[var(--surface)]">Recently opened</option>
                <option value="name" className="bg-[var(--surface)]">Name A–Z</option>
                <option value="progress" className="bg-[var(--surface)]">Reading progress</option>
              </select>
            </div>

            <div className="inline-flex shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5">
              <button
                type="button"
                onClick={() => setView("grid")}
                className={`rounded-lg p-1.5 ${view === "grid" ? "bg-orange-500/20 text-orange-700 dark:text-orange-300" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}
                aria-label="Grid view"
              >
                <Grid2X2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => setView("list")}
                className={`rounded-lg p-1.5 ${view === "list" ? "bg-orange-500/20 text-orange-700 dark:text-orange-300" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}
                aria-label="List view"
              >
                <List size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {!hydrated ? (
          <p className="py-16 text-center text-xs text-[var(--muted)]">Loading your library...</p>
        ) : items.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/60 px-6 py-16 text-center">
            <Library size={32} className="mb-3 text-orange-400/70" />
            <h2 className="text-base font-medium text-[var(--foreground)]">
              {books.length + images.length === 0 ? "Your library is empty" : "No matching resources"}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-5 text-[var(--muted)]">
              {books.length + images.length === 0
                ? "Upload a PDF book to open the 70:30 reader + AI chat, or upload JPG/PNG/WebP images to organize and link with books."
                : "Try clearing your search, switching tabs, or choosing All folders and All collections."}
            </p>
          </div>
        ) : view === "grid" ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const isBook = item.kind === "book";
              const href = isBook ? `/books/${item.data.id}` : `/images/${item.data.id}`;
              return (
                <div
                  key={`${item.kind}-${item.data.id}`}
                  className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:border-orange-500/35"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isBook ? "bg-orange-500/15 text-orange-700 dark:text-orange-300" : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                      }`}
                    >
                      {isBook ? <FileText size={19} /> : <ImageIcon size={19} />}
                    </div>
                    <div className="flex items-center gap-1">
                      {isBook && (
                        <button
                          type="button"
                          onClick={() => setLinkingBook(item.data)}
                          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-orange-300"
                          title="Link images"
                          aria-label={`Link images to ${item.data.title}`}
                        >
                          <Link2 size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditing({ kind: item.kind, record: item.data })}
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                        title="Edit details"
                        aria-label={`Edit ${item.data.title}`}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: item.kind, id: item.data.id, title: item.data.title })
                        }
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                        title="Delete"
                        aria-label={`Delete ${item.data.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <Link href={href} className="mt-3 block min-w-0">
                    <h3 className="truncate text-sm font-semibold text-[var(--foreground)] hover:text-orange-200">
                      {item.data.title}
                    </h3>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                      {isBook
                        ? item.data.author || "Author unknown"
                        : item.data.width && item.data.height
                          ? `${item.data.width}×${item.data.height} px`
                          : "Image resource"}
                    </p>
                  </Link>

                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] text-[var(--muted)]">
                    <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5">
                      {formatFileSize(item.data.fileSizeBytes)}
                    </span>
                    {isBook && item.data.pageCount && (
                      <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5">
                        {item.data.pageCount} pages
                      </span>
                    )}
                    {item.linkCount > 0 && (
                      <span className="rounded bg-orange-500/15 px-1.5 py-0.5 text-orange-700 dark:text-orange-200">
                        {item.linkCount} linked
                      </span>
                    )}
                    {item.data.tags.slice(0, 2).map((tag) => (
                      <span key={tag} className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[var(--foreground)]/85">
                        #{tag}
                      </span>
                    ))}
                  </div>

                  {isBook && item.progress && (
                    <div className="mt-3">
                      <div className="flex justify-between text-[10px] text-[var(--muted)]">
                        <span>Page {item.progress.lastPage}</span>
                        <span>{item.progress.percentComplete}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-orange-500"
                          style={{ width: `${Math.min(100, item.progress.percentComplete)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex items-center gap-2 pt-1">
                    {isBook ? (
                      <>
                        <Link
                          href={`/books/${item.data.id}/read${item.progress ? `?page=${item.progress.lastPage}` : ""}`}
                          className="flex-1 rounded-xl bg-orange-600 px-3 py-2 text-center text-xs font-medium text-white transition hover:bg-orange-500"
                        >
                          {item.progress && item.progress.lastPage > 1
                            ? `Continue (p.${item.progress.lastPage})`
                            : "Open Reader"}
                        </Link>
                        <Link
                          href={`/books/${item.data.id}`}
                          className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                        >
                          Workspace
                        </Link>
                      </>
                    ) : (
                      <Link
                        href={href}
                        className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-center text-xs font-medium text-[var(--foreground)] transition hover:bg-[var(--surface-elevated)]"
                      >
                        View Image
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 space-y-2">
            {items.map((item) => {
              const isBook = item.kind === "book";
              const href = isBook ? `/books/${item.data.id}` : `/images/${item.data.id}`;
              return (
                <div
                  key={`${item.kind}-${item.data.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                >
                  <Link href={href} className="flex min-w-0 flex-1 items-center gap-3">
                    {isBook ? (
                      <FileText size={18} className="shrink-0 text-orange-700 dark:text-orange-300" />
                    ) : (
                      <ImageIcon size={18} className="shrink-0 text-sky-700 dark:text-sky-300" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--foreground)]">{item.data.title}</p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {formatFileSize(item.data.fileSizeBytes)}
                        {isBook && item.data.pageCount ? ` · ${item.data.pageCount} pages` : ""}
                        {item.linkCount > 0 ? ` · ${item.linkCount} linked` : ""}
                      </p>
                    </div>
                  </Link>
                  <div className="flex items-center gap-2">
                    {isBook && (
                      <Link
                        href={`/books/${item.data.id}/read${item.progress ? `?page=${item.progress.lastPage}` : ""}`}
                        className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-500"
                      >
                        Read
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditing({ kind: item.kind, record: item.data })}
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                      aria-label={`Edit ${item.data.title}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ kind: item.kind, id: item.data.id, title: item.data.title })
                      }
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                      aria-label={`Delete ${item.data.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {linkingBook && (
        <LinkImagesModal
          book={linkingBook}
          allImages={images}
          linkedImageIds={linkingBookImageIds}
          onToggleLink={(imageId, shouldLink) => {
            if (shouldLink) lib.linkImageToBook(linkingBook.id, imageId);
            else lib.unlinkImageFromBook(linkingBook.id, imageId);
            reload();
          }}
          onClose={() => setLinkingBook(null)}
        />
      )}

      {editing && (
        <ResourceMetadataModal
          kind={editing.kind}
          resource={editing.record}
          folders={folders}
          collections={collections}
          onSave={(patch) => {
            if (editing.kind === "book") lib.updateBook(editing.record.id, patch);
            else lib.updateImage(editing.record.id, patch);
            setEditing(null);
            reload();
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDelete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Delete {confirmDelete.kind === "book" ? "book" : "image"}?
            </h2>
            <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
              {confirmDelete.kind === "book"
                ? `"${confirmDelete.title}" and its book-specific conversations will be removed from My Library. General chats, other books, and any linked images will stay safely stored.`
                : `"${confirmDelete.title}" will be removed from My Library and unlinked from any books.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

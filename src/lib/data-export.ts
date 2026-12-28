// Real local data export & clear helpers (Privacy & Data Control).
// Exports JSON backup or Markdown notes/highlights with zero secrets and zero raw binary blobs.

import { readGuestAuthState } from "@/lib/guest-auth";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { readLearningProfile } from "@/lib/learning-profile";
import { getConversationRepository, getLibraryRepository } from "@/lib/repositories";
import { getLearningSnapshot } from "@/lib/repositories/local/learning.local";

export function buildJsonExport(): Record<string, unknown> {
  const convRepo = getConversationRepository();
  const lib = getLibraryRepository();
  const conversations = convRepo.listConversations();
  const messagesByConversation: Record<string, unknown[]> = {};
  for (const c of conversations) {
    messagesByConversation[c.id] = convRepo.listMessages(c.id);
  }

  return {
    exportedAt: new Date().toISOString(),
    app: "RecallRead AI",
    schemaVersion: 1,
    note: "Binary PDF/image files live inside browser IndexedDB and are excluded from this JSON metadata backup.",
    profile: readLearningProfile(),
    languagePreferences: getLanguagePreferences(),
    guestState: readGuestAuthState(),
    library: {
      books: lib.listBooks(),
      images: lib.listImages(),
      links: lib.listBookImageLinks(),
      folders: lib.listFolders(),
      collections: lib.listCollections(),
      readingProgress: lib.listAllReadingProgress(),
    },
    conversations,
    messagesByConversation,
    learning: getLearningSnapshot(),
  };
}

export function buildMarkdownNotesExport(): string {
  const lib = getLibraryRepository();
  const booksById = new Map(lib.listBooks().map((b) => [b.id, b.title]));
  const learning = getLearningSnapshot();

  const lines: string[] = [
    "# RecallRead AI — Notes, Highlights & Flashcards Export",
    "",
    `Exported: ${new Date().toISOString()}`,
    "",
  ];

  lines.push("## Notes");
  if (learning.notes.length === 0) {
    lines.push("_No notes saved yet._");
  } else {
    for (const n of learning.notes) {
      const book = n.bookId ? booksById.get(n.bookId) || "Unknown Book" : "Global";
      lines.push(
        `### ${n.title} (${n.kind === "ai" ? "AI" : "Personal"} · ${book}${n.pageNumber ? ` · p.${n.pageNumber}` : ""})`
      );
      lines.push(n.content);
      lines.push("");
    }
  }

  lines.push("", "## Highlights");
  if (learning.highlights.length === 0) {
    lines.push("_No highlights saved yet._");
  } else {
    for (const h of learning.highlights) {
      const book = booksById.get(h.bookId) || "Unknown Book";
      lines.push(`- **[${h.color.toUpperCase()}] ${book} p.${h.pageNumber}:** "${h.text}"${h.comment ? ` — _${h.comment}_` : ""}`);
    }
  }

  lines.push("", "## Flashcards");
  if (learning.flashcards.length === 0) {
    lines.push("_No flashcards saved yet._");
  } else {
    for (const f of learning.flashcards) {
      lines.push(`- **Q:** ${f.question}\n  **A:** ${f.answer}${f.sourcePage ? ` _(p.${f.sourcePage})_` : ""}`);
    }
  }

  return lines.join("\n");
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function clearAllLocalRecallReadData(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith("recallread.") || k.startsWith("rr_"))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
  if (typeof window.indexedDB !== "undefined") {
    await new Promise<void>((resolve) => {
      try {
        const req = window.indexedDB.deleteDatabase("recallread.blobs.v1");
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

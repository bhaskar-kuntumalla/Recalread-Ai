"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { loadWorkspaceState, saveWorkspaceState, createNote, createDeck, createFlashcard, toggleNoteFavorite, findOrCreateDeck, isDuplicateNote, isDuplicateFlashcard } from "@/lib/workspace-store";
import type { WorkspaceStateV1, WorkspaceNote, WorkspaceFlashcard, WorkspaceFlashcardDeck, FlashcardDifficulty } from "@/lib/workspace-types";
import { setActiveStorageScope } from "@/lib/storage-scope";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  deleteLearningNote,
  fireCloudLearningSync,
  hydrateLearningFromCloud,
  listLearningNotes,
  type LearningNoteRecord,
} from "@/lib/repositories/local/learning.local";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(id: string): boolean {
  return UUID_RE.test(id);
}

function mergeLearningNotes(
  localNotes: WorkspaceNote[],
  cloudNotes: LearningNoteRecord[],
): WorkspaceNote[] {
  const byId = new Map<string, WorkspaceNote>();
  for (const n of localNotes) {
    byId.set(n.id, n);
  }
  for (const cn of cloudNotes) {
    const existing = byId.get(cn.id);
    if (existing) {
      if (cn.updatedAt > existing.updatedAt) {
        byId.set(cn.id, {
          ...existing,
          title: cn.title || existing.title,
          content: cn.content,
          sourceBookId: cn.bookId ?? existing.sourceBookId,
          pageNumber: cn.pageNumber ?? existing.pageNumber,
          tags: Array.isArray(cn.tags) ? cn.tags : existing.tags,
          updatedAt: cn.updatedAt,
        });
      }
      continue;
    }
    byId.set(cn.id, {
      id: cn.id,
      title: cn.title || "Untitled note",
      content: cn.content,
      createdAt: cn.createdAt,
      updatedAt: cn.updatedAt,
      sourceBookId: cn.bookId ?? undefined,
      pageNumber: cn.pageNumber ?? undefined,
      language: "en",
      tags: Array.isArray(cn.tags) ? cn.tags : [],
      favorite: false,
    });
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function toLearningNotePayload(note: WorkspaceNote) {
  return {
    id: note.id,
    book_id: note.sourceBookId && isUuid(note.sourceBookId) ? note.sourceBookId : null,
    page_number: typeof note.pageNumber === "number" && note.pageNumber >= 1 ? Math.floor(note.pageNumber) : null,
    kind: note.tags?.includes("ai-generated") ? "ai" : "personal",
    title: (note.title || "").trim().slice(0, 140) || "Untitled note",
    content: (note.content || "").slice(0, 12000),
    source_text: null,
    tags: Array.isArray(note.tags)
      ? Array.from(new Set(note.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 12)
      : [],
    created_at: note.createdAt,
    updated_at: note.updatedAt,
  };
}

export type ReaderTarget = { bookId?: string; bookTitle?: string; pageNumber?: number; chapter?: string } | null;

type WorkspaceContextValue = {
  ready: boolean;
  notes: WorkspaceNote[];
  decks: WorkspaceFlashcardDeck[];
  flashcards: WorkspaceFlashcard[];
  // notes
  addNote: (input: Partial<WorkspaceNote> & Pick<WorkspaceNote, "title" | "content" | "language" | "sourceBookId" | "sourceBookTitle" | "chapter" | "pageNumber" | "tags" | "notebookId">) => WorkspaceNote;
  updateNote: (id: string, patch: Partial<WorkspaceNote>) => void;
  deleteNote: (id: string) => void;
  toggleNoteFavorite: (id: string) => void;
  // decks/cards
  addDeck: (input: Partial<WorkspaceFlashcardDeck> & Pick<WorkspaceFlashcardDeck, "title" | "language" | "description" | "sourceBookId">) => WorkspaceFlashcardDeck;
  updateDeck: (id: string, patch: Partial<WorkspaceFlashcardDeck>) => void;
  deleteDeck: (id: string) => void;
  addFlashcard: (input: Partial<WorkspaceFlashcard> & Pick<WorkspaceFlashcard, "deckId" | "question" | "answer" | "language" | "sourceBookId" | "sourceBookTitle" | "chapter" | "pageNumber" | "difficulty">) => WorkspaceFlashcard | null;
  addFlashcards: (inputs: Array<Partial<WorkspaceFlashcard> & Pick<WorkspaceFlashcard, "deckId" | "question" | "answer" | "language" | "sourceBookId" | "sourceBookTitle" | "chapter" | "pageNumber">>) => WorkspaceFlashcard[];
  updateFlashcard: (id: string, patch: Partial<WorkspaceFlashcard>) => void;
  deleteFlashcard: (id: string) => void;
  setFlashcardDifficulty: (id: string, difficulty: FlashcardDifficulty) => void;
  getDeckCards: (deckId: string) => WorkspaceFlashcard[];
  findOrCreateDeck: (title: string, opts?: { language?: string; sourceBookId?: string; description?: string }) => WorkspaceFlashcardDeck;
  // cross-module navigation intents
  readerTarget: ReaderTarget;
  openReaderTarget: (target: ReaderTarget) => void;
  clearReaderTarget: () => void;
  pendingNoteId: string | null;
  setPendingNoteId: (id: string | null) => void;
  pendingDeckId: string | null;
  setPendingDeckId: (id: string | null) => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

/**
 * WorkspaceProvider maintains the shared workspace state in localStorage.
 * - On mount, loads state from localStorage (or seeds empty state).
 * - On state change, persists to localStorage immediately.
 * - Safe for SSR: only accesses window.localStorage on client.
 */
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceStateV1>({ version: 1, notes: [], decks: [], flashcards: [] });
  const [ready, setReady] = useState(false);
  const [readerTarget, setReaderTarget] = useState<ReaderTarget>(null);
  const [pendingNoteId, setPendingNoteId] = useState<string | null>(null);
  const [pendingDeckId, setPendingDeckId] = useState<string | null>(null);
  const loadedScopeRef = useRef<string | null>(null);
  const currentScopeRef = useRef<string | null>(null);
  const pendingNoteTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const scheduleCloudNoteUpsert = useCallback((note: WorkspaceNote) => {
    if (!isUuid(note.id) || !currentScopeRef.current) return;
    const prevTimer = pendingNoteTimersRef.current[note.id];
    if (prevTimer) clearTimeout(prevTimer);
    pendingNoteTimersRef.current[note.id] = setTimeout(() => {
      delete pendingNoteTimersRef.current[note.id];
      if (!currentScopeRef.current) return;
      fireCloudLearningSync("learning_notes", "upsert", toLearningNotePayload(note));
    }, 600);
  }, []);

  // Load workspace state from localStorage + Supabase learning_notes strictly scoped to the signed-in user.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const pendingTimers = pendingNoteTimersRef.current;

    const applyScope = (nextUserId: string | null) => {
      if (cancelled) return;
      if (!nextUserId) {
        for (const t of Object.values(pendingTimers)) clearTimeout(t);
        for (const k of Object.keys(pendingTimers)) delete pendingTimers[k];
        setActiveStorageScope(null);
        currentScopeRef.current = null;
        loadedScopeRef.current = null;
        setState({ version: 1, notes: [], decks: [], flashcards: [] });
        setReady(false);
        return;
      }
      const scope = setActiveStorageScope(nextUserId);
      currentScopeRef.current = scope;
      const stored = loadWorkspaceState(scope);
      const localLearningNotes = listLearningNotes();
      loadedScopeRef.current = scope;
      setState({
        ...stored,
        notes: mergeLearningNotes(stored.notes, localLearningNotes),
      });
      setReady(true);

      void hydrateLearningFromCloud().then((ok) => {
        if (cancelled || !ok || currentScopeRef.current !== scope) return;
        const cloudNotes = listLearningNotes();
        if (cloudNotes.length === 0) return;
        setState((prev) => ({
          ...prev,
          notes: mergeLearningNotes(prev.notes, cloudNotes),
        }));
      });
    };

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      queueMicrotask(() => applyScope(null));
      return () => {
        cancelled = true;
      };
    }

    void supabase.auth.getUser().then(({ data }) => {
      applyScope(data.user?.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      applyScope(session?.user?.id ?? null);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Persist to localStorage whenever state changes for the currently signed-in user scope.
  useEffect(() => {
    if (!ready) return;
    if (!loadedScopeRef.current || loadedScopeRef.current !== currentScopeRef.current) return;
    saveWorkspaceState(state, loadedScopeRef.current);
  }, [state, ready]);

  const addNote = useCallback((input: Partial<WorkspaceNote> & Pick<WorkspaceNote, "title" | "content" | "language" | "sourceBookId" | "sourceBookTitle" | "chapter" | "pageNumber" | "tags" | "notebookId">) => {
    const note = createNote(input);
    setState((s) => {
      // prevent exact duplicate (same source + title + content + page)
      const dup = s.notes.find((n) => n.title === note.title && n.content === note.content && n.sourceBookTitle === note.sourceBookTitle && n.pageNumber === note.pageNumber);
      if (dup) return s;
      return { ...s, notes: [note, ...s.notes] };
    });
    if (isUuid(note.id) && (note.title.trim() || note.content.trim())) {
      scheduleCloudNoteUpsert(note);
    }
    return note;
  }, [scheduleCloudNoteUpsert]);

  const updateNote = useCallback((id: string, patch: Partial<WorkspaceNote>) => {
    const updatedAt = new Date().toISOString();
    setState((s) => ({
      ...s,
      notes: s.notes.map((n) => {
        if (n.id !== id) return n;
        const next: WorkspaceNote = {
          ...n,
          ...patch,
          updatedAt,
          title: (patch.title ?? n.title).trim() || "Untitled note",
        };
        scheduleCloudNoteUpsert(next);
        return next;
      }),
    }));
  }, [scheduleCloudNoteUpsert]);

  const deleteNote = useCallback((id: string) => {
    const timer = pendingNoteTimersRef.current[id];
    if (timer) {
      clearTimeout(timer);
      delete pendingNoteTimersRef.current[id];
    }
    setState((s) => ({ ...s, notes: s.notes.filter((n) => n.id !== id) }));
    if (isUuid(id)) {
      const removedLocal = deleteLearningNote(id);
      if (!removedLocal && currentScopeRef.current) {
        fireCloudLearningSync("learning_notes", "delete", id);
      }
    }
  }, []);

  const toggleNoteFavorite = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      notes: s.notes.map((n) => n.id === id ? { ...n, favorite: !n.favorite, updatedAt: new Date().toISOString() } : n),
    }));
  }, []);

  const addDeck = useCallback((input: Partial<WorkspaceFlashcardDeck> & Pick<WorkspaceFlashcardDeck, "title" | "language" | "description" | "sourceBookId">) => {
    const deck = createDeck(input);
    setState((s) => {
      const dup = s.decks.find((d) => d.title.toLowerCase() === deck.title.toLowerCase() && d.sourceBookId === deck.sourceBookId);
      if (dup) return s;
      return { ...s, decks: [deck, ...s.decks] };
    });
    return deck;
  }, []);

  const updateDeck = useCallback((id: string, patch: Partial<WorkspaceFlashcardDeck>) => {
    setState((s) => ({
      ...s,
      decks: s.decks.map((d) => d.id === id ? { ...d, ...patch, title: (patch.title ?? d.title).trim() || d.title, updatedAt: new Date().toISOString() } : d),
    }));
  }, []);

  const deleteDeck = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      decks: s.decks.filter((d) => d.id !== id),
      flashcards: s.flashcards.filter((c) => c.deckId !== id),
    }));
  }, []);

  const addFlashcard = useCallback((input: Partial<WorkspaceFlashcard> & Pick<WorkspaceFlashcard, "deckId" | "question" | "answer" | "language" | "sourceBookId" | "sourceBookTitle" | "chapter" | "pageNumber" | "difficulty">) => {
    const card = createFlashcard(input);
    let added: WorkspaceFlashcard | null = card;
    setState((s) => {
      if (!s.decks.some((d) => d.id === card.deckId)) { added = null; return s; }
      const dup = s.flashcards.find((c) => c.deckId === card.deckId && c.question.toLowerCase() === card.question.toLowerCase() && c.answer.toLowerCase() === card.answer.toLowerCase());
      if (dup) { added = dup; return s; }
      return {
        ...s,
        flashcards: [card, ...s.flashcards],
        decks: s.decks.map((d) => d.id === card.deckId ? { ...d, cardIds: Array.from(new Set([card.id, ...d.cardIds])), updatedAt: new Date().toISOString() } : d),
      };
    });
    return added;
  }, []);

  const addFlashcards = useCallback((inputs: Array<Partial<WorkspaceFlashcard> & Pick<WorkspaceFlashcard, "deckId" | "question" | "answer" | "language" | "sourceBookId" | "sourceBookTitle" | "chapter" | "pageNumber">>) => {
    const created: WorkspaceFlashcard[] = [];
    setState((s) => {
      let next = s;
      for (const input of inputs) {
        const card = createFlashcard(input);
        if (!next.decks.some((d) => d.id === card.deckId)) continue;
        const dup = next.flashcards.find((c) => c.deckId === card.deckId && c.question.toLowerCase() === card.question.toLowerCase() && c.answer.toLowerCase() === card.answer.toLowerCase());
        if (dup) { created.push(dup); continue; }
        created.push(card);
        next = {
          ...next,
          flashcards: [card, ...next.flashcards],
          decks: next.decks.map((d) => d.id === card.deckId ? { ...d, cardIds: Array.from(new Set([card.id, ...d.cardIds])), updatedAt: new Date().toISOString() } : d),
        };
      }
      return next;
    });
    return created;
  }, []);

  const updateFlashcard = useCallback((id: string, patch: Partial<WorkspaceFlashcard>) => {
    setState((s) => ({
      ...s,
      flashcards: s.flashcards.map((c) => c.id === id ? { ...c, ...patch, question: (patch.question ?? c.question).trim() || c.question, answer: (patch.answer ?? c.answer).trim() || c.answer, updatedAt: new Date().toISOString() } : c),
    }));
  }, []);

  const deleteFlashcard = useCallback((id: string) => {
    setState((s) => {
      const card = s.flashcards.find((c) => c.id === id);
      if (!card) return s;
      return { ...s, flashcards: s.flashcards.filter((c) => c.id !== id), decks: s.decks.map((d) => d.id === card.deckId ? { ...d, cardIds: d.cardIds.filter((x: string) => x !== id), updatedAt: new Date().toISOString() } : d) };
    });
  }, []);

  const setFlashcardDifficulty = useCallback((id: string, difficulty: FlashcardDifficulty) => {
    setState((s) => ({ ...s, flashcards: s.flashcards.map((c) => c.id === id ? { ...c, difficulty, updatedAt: new Date().toISOString() } : c) }));
  }, []);

  const getDeckCards = useCallback((deckId: string) => state.flashcards.filter((c) => c.deckId === deckId), [state.flashcards]);

  const findOrCreateDeck = useCallback((title: string, opts?: { language?: string; sourceBookId?: string; description?: string }) => {
    const existing = state.decks.find((d) => d.title.toLowerCase() === title.toLowerCase() && (opts?.sourceBookId ? d.sourceBookId === opts.sourceBookId : true));
    if (existing) return existing;
    const deck = createDeck({ title, language: opts?.language || "en", sourceBookId: opts?.sourceBookId, description: opts?.description || `${title} flashcards` });
    setState((s) => {
      const dup = s.decks.find((d) => d.title.toLowerCase() === deck.title.toLowerCase() && d.sourceBookId === deck.sourceBookId);
      if (dup) return s;
      return { ...s, decks: [deck, ...s.decks] };
    });
    return deck;
  }, [state.decks]);

  const openReaderTarget = useCallback((target: ReaderTarget) => setReaderTarget(target), []);
  const clearReaderTarget = useCallback(() => setReaderTarget(null), []);

  const value = useMemo<WorkspaceContextValue>(() => ({
    ready, notes: state.notes, decks: state.decks, flashcards: state.flashcards,
    addNote, updateNote, deleteNote, toggleNoteFavorite,
    addDeck, updateDeck, deleteDeck, addFlashcard, addFlashcards, updateFlashcard, deleteFlashcard, setFlashcardDifficulty,
    getDeckCards, findOrCreateDeck,
    readerTarget, openReaderTarget, clearReaderTarget,
    pendingNoteId, setPendingNoteId, pendingDeckId, setPendingDeckId,
  }), [ready, state.notes, state.decks, state.flashcards, addNote, updateNote, deleteNote, toggleNoteFavorite, addDeck, updateDeck, deleteDeck, addFlashcard, addFlashcards, updateFlashcard, deleteFlashcard, setFlashcardDifficulty, getDeckCards, findOrCreateDeck, readerTarget, openReaderTarget, clearReaderTarget, pendingNoteId, pendingDeckId]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspaceContext() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspaceContext must be used within WorkspaceProvider");
  return ctx;
}
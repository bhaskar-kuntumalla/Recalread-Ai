/*
  Shared Workspace Store for RecallRead AI.
  Functions as a frontend-only data store with localStorage persistence.
  Designed to be replaceable with a Supabase adapter later.
*/

import { generateId } from "@/lib/conversation-utils";
import { scopedStorageKey } from "@/lib/storage-scope";
import {
  WORKSPACE_STORAGE_KEY,
  type WorkspaceStateV1,
  type WorkspaceNote,
  type WorkspaceFlashcard,
  type WorkspaceFlashcardDeck,
  type FlashcardDifficulty,
} from "./workspace-types";

const nowIso = () => new Date().toISOString();
const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export const makeId = uid;

/**
 * Safely test whether v is a non-array object.
 */
function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function asString(v: unknown, fallback = ""): string { return typeof v === "string" ? v : fallback; }
function asStringArray(v: unknown): string[] { return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; }
function asBool(v: unknown, fallback = false): boolean { return typeof v === "boolean" ? v : fallback; }
function asNumberOpt(v: unknown): number | undefined { return typeof v === "number" && Number.isFinite(v) ? v : undefined; }

/** Normalize a raw object into a WorkspaceNote (returns null if invalid) */
function normalizeNote(v: unknown): WorkspaceNote | null {
  if (!isObject(v)) return null;
  const id = asString(v.id);
  const title = asString(v.title).trim();
  const content = asString(v.content);
  if (!id || (!title && !content)) return null;
  const createdAt = asString(v.createdAt) || nowIso();
  const updatedAt = asString(v.updatedAt) || createdAt;
  return {
    id, title: title || "Untitled note", content, createdAt, updatedAt,
    sourceBookId: asString(v.sourceBookId) || undefined,
    sourceBookTitle: asString(v.sourceBookTitle) || undefined,
    chapter: asString(v.chapter) || undefined,
    pageNumber: asNumberOpt(v.pageNumber),
    language: asString(v.language, "en"),
    tags: asStringArray(v.tags),
    favorite: asBool(v.favorite, false),
    notebookId: asString(v.notebookId) || undefined,
    subject: asString(v.subject) || undefined,
    color: asString(v.color) || undefined,
    linkedTo: asString(v.linkedTo) || undefined,
  };
}

/** Normalize a raw object into a WorkspaceFlashcardDeck */
function normalizeDeck(v: unknown): WorkspaceFlashcardDeck | null {
  if (!isObject(v)) return null;
  const id = asString(v.id);
  const title = asString(v.title).trim();
  if (!id || !title) return null;
  const createdAt = asString(v.createdAt) || nowIso();
  const updatedAt = asString(v.updatedAt) || createdAt;
  return { id, title, description: asString(v.description), language: asString(v.language, "en"), sourceBookId: asString(v.sourceBookId) || undefined, cardIds: asStringArray(v.cardIds), createdAt, updatedAt };
}

/** Normalize a raw object into a WorkspaceFlashcard */
function normalizeCard(v: unknown): WorkspaceFlashcard | null {
  if (!isObject(v)) return null;
  const id = asString(v.id);
  const deckId = asString(v.deckId);
  const question = asString(v.question).trim();
  const answer = asString(v.answer).trim();
  if (!id || !deckId || !question || !answer) return null;
  const createdAt = asString(v.createdAt) || nowIso();
  const updatedAt = asString(v.updatedAt) || createdAt;
  const DIFFS = new Set(["again", "hard", "good", "easy"]);
  const difficulty = DIFFS.has(asString(v.difficulty)) ? (asString(v.difficulty) as WorkspaceFlashcard["difficulty"]) : "good";
  return { id, deckId, question, answer, explanation: asString(v.explanation) || undefined, language: asString(v.language, "en"), difficulty, sourceBookId: asString(v.sourceBookId) || undefined, sourceBookTitle: asString(v.sourceBookTitle) || undefined, chapter: asString(v.chapter) || undefined, pageNumber: asNumberOpt(v.pageNumber), createdAt, updatedAt, back: asString(v.back), front: asString(v.front), deck: asString(v.deck) };
}

/**
 * Seed state from mock data (used when no localStorage data exists).
 * This keeps the existing demo data working during development.
 */
function seedState(): WorkspaceStateV1 {
  const ts = "2026-12-20T10:00:00.000Z";
  return { version: 1, notes: [], decks: [], flashcards: [] };
}

/**
 * Load workspace state from localStorage.
 * Returns seeded state on server-side or if data is corrupted.
 */
export function loadWorkspaceState(scopeOverride?: string): WorkspaceStateV1 {
  if (typeof window === "undefined") return seedState();
  try {
    const raw = window.localStorage.getItem(
      scopedStorageKey(WORKSPACE_STORAGE_KEY, scopeOverride),
    );
    if (!raw) return seedState();
    const parsed = JSON.parse(raw) as unknown;
    if (!isObject(parsed) || (parsed as { version?: number }).version !== 1) return seedState();
    const notes = Array.isArray((parsed as { notes: unknown }).notes) ? (parsed as { notes: WorkspaceNote[] }).notes.map(normalizeNote).filter((n): n is WorkspaceNote => !!n) : [];
    const decks = Array.isArray((parsed as { decks: unknown }).decks) ? (parsed as { decks: WorkspaceFlashcardDeck[] }).decks.map(normalizeDeck).filter((d): d is WorkspaceFlashcardDeck => !!d) : [];
    let flashcards = Array.isArray((parsed as { flashcards: unknown }).flashcards) ? (parsed as { flashcards: WorkspaceFlashcard[] }).flashcards.map(normalizeCard).filter((c): c is WorkspaceFlashcard => !!c) : [];
    const deckIds = new Set(decks.map((d) => d.id));
    flashcards = flashcards.filter((c) => deckIds.has(c.deckId));
    for (const d of decks) {
      const actual = flashcards.filter((c) => c.deckId === d.id).map((c) => c.id);
      d.cardIds = Array.from(new Set([...d.cardIds.filter((id: string) => actual.includes(id)), ...actual]));
    }
    return { version: 1, notes, decks, flashcards };
  } catch {
    return seedState();
  }
}

/**
 * Save workspace state to localStorage.
 * No-op on the server (ssr).
 */
export function saveWorkspaceState(state: WorkspaceStateV1, scopeOverride?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      scopedStorageKey(WORKSPACE_STORAGE_KEY, scopeOverride),
      JSON.stringify(state),
    );
  } catch {
    // best-effort; ignore quota errors, etc.
  }
}

/**
 * Create a note with proper timestamps and defaults.
 */
export function createNote(partial: Partial<WorkspaceNote> & Pick<WorkspaceNote, "title" | "content" | "language">): WorkspaceNote {
  const ts = nowIso();
  return {
    id: generateId(),
    title: partial.title.trim() || "Untitled note",
    content: partial.content,
    createdAt: ts,
    updatedAt: ts,
    sourceBookId: partial.sourceBookId,
    sourceBookTitle: partial.sourceBookTitle,
    chapter: partial.chapter,
    pageNumber: partial.pageNumber,
    language: partial.language,
    tags: partial.tags || [],
    favorite: partial.favorite ?? false,
    notebookId: partial.notebookId,
    subject: partial.subject,
    color: partial.color,
    linkedTo: partial.linkedTo,
  };
}
/** Create a flashcard deck */
export function createDeck(partial: Partial<WorkspaceFlashcardDeck> & Pick<WorkspaceFlashcardDeck, "title" | "language">): WorkspaceFlashcardDeck {
  const ts = nowIso();
  return { id: uid("deck"), title: partial.title.trim() || "New deck", description: partial.description || "", language: partial.language, sourceBookId: partial.sourceBookId, cardIds: partial.cardIds || [], createdAt: ts, updatedAt: ts };
}
/** Create a single flashcard */
export function createFlashcard(partial: Partial<WorkspaceFlashcard> & Pick<WorkspaceFlashcard, "deckId" | "question" | "answer" | "language">): WorkspaceFlashcard {
  const ts = nowIso();
  return { id: uid("card"), deckId: partial.deckId, question: partial.question.trim(), answer: partial.answer.trim(), explanation: partial.explanation, language: partial.language, difficulty: partial.difficulty || "good", sourceBookId: partial.sourceBookId, sourceBookTitle: partial.sourceBookTitle, chapter: partial.chapter, pageNumber: partial.pageNumber, createdAt: ts, updatedAt: ts };
}

/**
 * Check if a note is a duplicate based on source + title + content + page
 */
export function isDuplicateNote(existing: WorkspaceNote, newNote: WorkspaceNote): boolean {
  return existing.title === newNote.title
    && existing.content === newNote.content
    && existing.sourceBookTitle === newNote.sourceBookTitle
    && existing.pageNumber === newNote.pageNumber;
}

/**
 * Check if a flashcard is a duplicate based on deck + question + answer
 */
export function isDuplicateFlashcard(existing: WorkspaceFlashcard, newCard: WorkspaceFlashcard): boolean {
  return existing.deckId === newCard.deckId
    && existing.question.toLowerCase() === newCard.question.toLowerCase()
    && existing.answer.toLowerCase() === newCard.answer.toLowerCase();
}

/**
 * Find a deck by title, optionally matching sourceBookId.
 * Creates one if none exists.
 */
export function findOrCreateDeck(state: WorkspaceStateV1, title: string, opts?: { language?: string; sourceBookId?: string; description?: string }): { deck: WorkspaceFlashcardDeck; new: boolean } {
  const existing = state.decks.find((d) => d.title.toLowerCase() === title.toLowerCase() && (opts?.sourceBookId ? d.sourceBookId === opts.sourceBookId : true));
  if (existing) return { deck: existing, new: false };
  const deck = createDeck({ title, language: opts?.language || "en", sourceBookId: opts?.sourceBookId, description: opts?.description || `${title} flashcards` });
  return { deck, new: true };
}

/**
 * Toggle a note's favorite status.
 * Returns the updated note or null if not found.
 */
export function toggleNoteFavorite(noteId: string, currentFavorited: boolean): WorkspaceNote | null {
  // This is handled in the context for state management
  return null;
}

/**
 * Duplicate check for notes based on source + title + content + page
 */
function internalIsDuplicateNote(existing: WorkspaceNote, newNote: WorkspaceNote): boolean {
  return existing.title === newNote.title
    && existing.content === newNote.content
    && existing.sourceBookTitle === newNote.sourceBookTitle
    && existing.pageNumber === newNote.pageNumber;
}

/**
 * Duplicate check for flashcards based on deck + question + answer
 */
function internalIsDuplicateFlashcard(existing: WorkspaceFlashcard, newCard: WorkspaceFlashcard): boolean {
  return existing.deckId === newCard.deckId
    && existing.question.toLowerCase() === newCard.question.toLowerCase()
    && existing.answer.toLowerCase() === newCard.answer.toLowerCase();
}
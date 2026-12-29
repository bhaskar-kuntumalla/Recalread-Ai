"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Layers,
  Plus,
  ChevronLeft,
  ChevronRight,
  Shuffle,
  RotateCcw,
  BookOpen,
  Sparkles,
  X,
  Check,
  Clock3,
  Loader2,
  Trash2,
} from "lucide-react";
import { getLibraryRepository } from "@/lib/repositories";
import type { BookRecord } from "@/lib/repositories/types";
import {
  addFlashcardsBatch,
  deleteFlashcard,
  listFlashcards,
  updateFlashcard,
  type FlashcardMastery,
  type FlashcardRecord,
} from "@/lib/repositories/local/learning.local";
import { generateBookLearningMaterial } from "@/lib/learning-client";
import ModuleLanguageBar from "@/components/language/ModuleLanguageBar";
import { getLanguagePreferences } from "@/lib/language-preferences";

export default function FlashcardsPage() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [cards, setCards] = useState<FlashcardRecord[]>([]);
  const [lang, setLang] = useState(() => {
    const p = getLanguagePreferences();
    return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage;
  });

  const [selectedBookId, setSelectedBookId] = useState<string>("");
  const [activeDeckId, setActiveDeckId] = useState<string>("All");
  const [genCount, setGenCount] = useState<number>(5);
  const [fromPage, setFromPage] = useState<string>("");
  const [toPage, setToPage] = useState<string>("");
  const [busyGen, setBusyGen] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genStatus, setGenStatus] = useState<string | null>(null);

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [studyMode, setStudyMode] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);

  // Manual card creation modal
  const [showCreate, setShowCreate] = useState(false);
  const [newCardBookId, setNewCardBookId] = useState<string>("");
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");
  const [newExplanation, setNewExplanation] = useState("");

  useEffect(() => {
    if (!showCreate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowCreate(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showCreate]);

  const reload = useCallback(() => {
    const libBooks = getLibraryRepository().listBooks();
    const allCards = listFlashcards();
    setBooks(libBooks);
    setCards(allCards);
    if (libBooks.length > 0 && !selectedBookId) {
      setSelectedBookId(libBooks[0].id);
      setNewCardBookId(libBooks[0].id);
    }
  }, [selectedBookId]);

  useEffect(() => {
    queueMicrotask(() => reload());
  }, [reload]);

  const bookMap = useMemo(() => {
    const map = new Map<string, BookRecord>();
    for (const b of books) map.set(b.id, b);
    return map;
  }, [books]);

  const deckEntries = useMemo(() => {
    const ids = new Set<string>();
    for (const b of books) ids.add(b.id);
    for (const c of cards) {
      if (c.bookId) ids.add(c.bookId);
    }
    const list: Array<{ id: string; title: string; count: number; mastered: number }> = [
      {
        id: "All",
        title: "All Books & Cards",
        count: cards.length,
        mastered: cards.filter((c) => c.mastery === "mastered").length,
      },
    ];
    for (const id of ids) {
      const bookCards = cards.filter((c) => c.bookId === id);
      if (bookCards.length === 0 && !bookMap.has(id)) continue;
      list.push({
        id,
        title: bookMap.get(id)?.title || "Saved Book",
        count: bookCards.length,
        mastered: bookCards.filter((c) => c.mastery === "mastered").length,
      });
    }
    const generalCards = cards.filter((c) => !c.bookId);
    if (generalCards.length > 0) {
      list.push({
        id: "__general__",
        title: "General Study Cards",
        count: generalCards.length,
        mastered: generalCards.filter((c) => c.mastery === "mastered").length,
      });
    }
    return list;
  }, [books, cards, bookMap]);

  const visible = useMemo(() => {
    const filtered = cards.filter((c) => {
      if (activeDeckId === "All") return true;
      if (activeDeckId === "__general__") return !c.bookId;
      return c.bookId === activeDeckId;
    });
    if (!shuffledOrder) return filtered;
    const byId = new Map(filtered.map((c) => [c.id, c]));
    const ordered: FlashcardRecord[] = [];
    for (const id of shuffledOrder) {
      const item = byId.get(id);
      if (item) ordered.push(item);
    }
    for (const item of filtered) {
      if (!shuffledOrder.includes(item.id)) ordered.push(item);
    }
    return ordered;
  }, [cards, activeDeckId, shuffledOrder]);

  const safeIndex = visible.length ? Math.min(index, visible.length - 1) : 0;
  const current = visible[safeIndex];
  const reviewed = useMemo(() => cards.filter((c) => c.reviewCount > 0).length, [cards]);
  const due = useMemo(() => cards.filter((c) => c.mastery !== "mastered").length, [cards]);

  const activeDeckTitle = deckEntries.find((d) => d.id === activeDeckId)?.title || "All Books & Cards";

  const handleShuffle = () => {
    const ids = visible.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setIndex(0);
    setFlipped(false);
  };

  const next = () => {
    setFlipped(false);
    setIndex((i) => (i + 1) % Math.max(visible.length, 1));
  };

  const prev = () => {
    setFlipped(false);
    setIndex((i) => (i - 1 + visible.length) % Math.max(visible.length, 1));
  };

  const rate = (level: "easy" | "good" | "hard") => {
    if (!current) return;
    const mastery: FlashcardMastery = level === "easy" ? "mastered" : "learning";
    updateFlashcard(current.id, {
      mastery,
      incrementReview: true,
    });
    reload();
    setTimeout(next, 120);
  };

  const handleGenerateFromBook = async () => {
    const book = books.find((b) => b.id === selectedBookId);
    if (!book || busyGen) return;
    setBusyGen(true);
    setGenError(null);
    setGenStatus(null);
    try {
      const result = await generateBookLearningMaterial(book, {
        mode: "flashcards",
        language: lang,
        count: genCount,
        fromPage: fromPage.trim() || undefined,
        toPage: toPage.trim() || undefined,
      });
      const created = Array.isArray(result.cards) ? addFlashcardsBatch(book.id, result.cards) : [];
      if (created.length === 0) {
        setGenError("No valid flashcards were returned. Try another page range.");
        return;
      }
      reload();
      setActiveDeckId(book.id);
      setShuffledOrder(null);
      setIndex(0);
      setFlipped(false);
      setGenStatus(`Generated ${created.length} flashcard(s) from "${book.title}".`);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Failed to generate flashcards.");
    } finally {
      setBusyGen(false);
    }
  };

  const handleCreateManualCard = () => {
    const q = newFront.trim();
    const a = newBack.trim();
    if (!q || !a) return;
    const targetBookId = newCardBookId && newCardBookId !== "__general__" ? newCardBookId : null;
    addFlashcardsBatch(targetBookId, [
      {
        question: q,
        answer: a,
        explanation: newExplanation.trim(),
        sourcePage: null,
      },
    ]);
    setNewFront("");
    setNewBack("");
    setNewExplanation("");
    setShowCreate(false);
    reload();
    if (targetBookId) setActiveDeckId(targetBookId);
  };

  const handleDeleteCurrent = () => {
    if (!current) return;
    deleteFlashcard(current.id);
    setFlipped(false);
    reload();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-[1300px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-orange-600 dark:text-orange-400">
              <Layers size={14} /> REMEMBER WHAT YOU LEARN
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">Flashcards</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Generate page-cited flashcards from your uploaded books using Sarvam 105B and practice active recall.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setStudyMode((s) => !s)}
              className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                studyMode
                  ? "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300"
                  : "border-[var(--border)] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
              }`}
            >
              {studyMode ? "Exit study mode" : "Study mode"}
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-medium text-white hover:bg-orange-500"
            >
              <Plus size={16} /> New card
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Total cards", value: String(cards.length), sub: "Saved from your books", icon: Layers },
            { label: "Book decks", value: String(Math.max(0, deckEntries.length - 1)), sub: "Organized by book", icon: BookOpen },
            { label: "Reviewed", value: String(reviewed), sub: "Cards practiced", icon: Check },
            { label: "Due for revision", value: String(due), sub: "Not yet mastered", icon: Clock3 },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--muted)]">{s.label}</span>
                  <Icon size={17} className="text-orange-600 dark:text-orange-400" />
                </div>
                <p className="mt-3 text-2xl font-semibold">{s.value}</p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">{s.sub}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[310px_minmax(0,1fr)]">
          {!studyMode && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-medium">Decks</h2>
                <div className="mt-3 space-y-1">
                  {deckEntries.map((d) => {
                    const pct = d.count ? Math.round((d.mastered / d.count) * 100) : 0;
                    return (
                      <button
                        key={d.id}
                        onClick={() => {
                          setActiveDeckId(d.id);
                          setShuffledOrder(null);
                          setIndex(0);
                          setFlipped(false);
                        }}
                        className={`w-full rounded-lg px-3 py-2.5 text-left transition ${
                          activeDeckId === d.id
                            ? "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                            : "text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                        }`}
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="truncate">{d.title}</span>
                          <span className="text-[11px] text-[var(--muted)]">{d.count}</span>
                        </div>
                        <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--border)]">
                          <div className="h-full rounded-full bg-orange-500" style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-orange-500/20 bg-orange-500/[0.06] p-4">
                <div className="flex items-center gap-2 text-orange-700 dark:text-orange-300">
                  <Sparkles size={15} />
                  <span className="text-sm font-medium">Generate from Book (Sarvam 105B)</span>
                </div>
                {books.length === 0 ? (
                  <div className="mt-3 text-xs leading-6 text-[var(--muted)]">
                    <p>Upload a PDF book in My Library first to generate grounded flashcards.</p>
                    <Link
                      href="/library"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-medium text-white hover:bg-orange-500"
                    >
                      Go to My Library
                    </Link>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-[var(--muted)]">Select book</span>
                      <select
                        value={selectedBookId}
                        onChange={(e) => setSelectedBookId(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
                      >
                        {books.map((b) => (
                          <option key={b.id} value={b.id} className="bg-[var(--surface)]">
                            {b.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="mb-1 block text-[11px] text-[var(--muted)]">Cards</span>
                        <select
                          value={genCount}
                          onChange={(e) => setGenCount(Number(e.target.value))}
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-xs text-[var(--foreground)] outline-none"
                        >
                          <option value={3}>3</option>
                          <option value={5}>5</option>
                          <option value={8}>8</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] text-[var(--muted)]">From pg</span>
                        <input
                          type="number"
                          min={1}
                          placeholder="1"
                          value={fromPage}
                          onChange={(e) => setFromPage(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-xs text-[var(--foreground)] outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] text-[var(--muted)]">To pg</span>
                        <input
                          type="number"
                          min={1}
                          placeholder="All"
                          value={toPage}
                          onChange={(e) => setToPage(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-xs text-[var(--foreground)] outline-none"
                        />
                      </label>
                    </div>

                    <ModuleLanguageBar
                      value={lang}
                      onChange={setLang}
                      label="Card language"
                      note="Sarvam 105B generates cards in this language."
                    />

                    {genError && (
                      <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-200">
                        {genError}
                      </p>
                    )}
                    {genStatus && (
                      <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-200">
                        {genStatus}
                      </p>
                    )}

                    <button
                      onClick={handleGenerateFromBook}
                      disabled={busyGen || !selectedBookId}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-600 px-3 py-2.5 text-xs font-medium text-white hover:bg-orange-500 disabled:opacity-50"
                    >
                      {busyGen ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                      {busyGen ? "Generating with Sarvam 105B..." : "Generate flashcards"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className={studyMode ? "xl:col-span-2" : ""}>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--muted)]">
                    {activeDeckTitle} · Card {visible.length ? safeIndex + 1 : 0} of {visible.length}
                  </p>
                  <h2 className="mt-1 text-base font-medium">Practice card</h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleShuffle}
                    disabled={visible.length < 2}
                    className="rounded-lg border border-[var(--border)] p-2 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] disabled:opacity-40"
                    title="Shuffle"
                  >
                    <Shuffle size={16} />
                  </button>
                  <button
                    onClick={() => {
                      setShuffledOrder(null);
                      setFlipped(false);
                      setIndex(0);
                    }}
                    className="rounded-lg border border-[var(--border)] p-2 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                    title="Restart"
                  >
                    <RotateCcw size={16} />
                  </button>
                  {current && (
                    <button
                      onClick={handleDeleteCurrent}
                      className="rounded-lg border border-[var(--border)] p-2 text-[var(--muted)] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-300"
                      title="Delete card"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>

              {current ? (
                <>
                  <button onClick={() => setFlipped((f) => !f)} className="group mt-6 w-full [perspective:1200px]">
                    <div
                      className="relative min-h-[300px] w-full rounded-2xl border border-[var(--border)] bg-gradient-to-b from-[var(--surface-elevated)] to-[var(--background)] p-8 text-center shadow-sm transition duration-300"
                      style={{ transformStyle: "preserve-3d" }}
                    >
                      <div className="mb-4 flex items-center justify-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[2px] text-orange-600 dark:text-orange-400">
                          {flipped ? "Answer" : "Question"}
                        </span>
                        {current.sourcePage && (
                          <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-medium text-orange-700 dark:text-orange-300">
                            Page {current.sourcePage}
                          </span>
                        )}
                      </div>
                      <div className="flex min-h-[180px] flex-col items-center justify-center gap-3">
                        <p className="max-w-[580px] text-xl leading-9 text-[var(--foreground)] sm:text-2xl">
                          {flipped ? current.answer : current.question}
                        </p>
                        {flipped && current.explanation && (
                          <p className="max-w-[540px] text-xs leading-6 text-[var(--muted)]">{current.explanation}</p>
                        )}
                      </div>
                      <p className="mt-4 text-xs text-[var(--muted)]">
                        Click card to {flipped ? "see question" : "reveal answer"}
                      </p>
                    </div>
                  </button>

                  <div className="mt-5 flex items-center justify-between gap-3">
                    <button
                      onClick={prev}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                    >
                      <ChevronLeft size={16} /> Previous
                    </button>
                    <div className="hidden items-center gap-2 sm:flex">
                      <button
                        onClick={() => rate("hard")}
                        className="rounded-lg bg-red-500/15 px-4 py-2 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-500/25"
                      >
                        Hard
                      </button>
                      <button
                        onClick={() => rate("good")}
                        className="rounded-lg bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/25"
                      >
                        Medium
                      </button>
                      <button
                        onClick={() => rate("easy")}
                        className="rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
                      >
                        Easy (Mastered)
                      </button>
                    </div>
                    <button
                      onClick={next}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                    >
                      Next <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="mt-4 flex items-center justify-center gap-2 sm:hidden">
                    <button
                      onClick={() => rate("hard")}
                      className="rounded-lg bg-red-500/15 px-4 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                    >
                      Hard
                    </button>
                    <button
                      onClick={() => rate("good")}
                      className="rounded-lg bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-700 dark:text-amber-300"
                    >
                      Medium
                    </button>
                    <button
                      onClick={() => rate("easy")}
                      className="rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      Easy
                    </button>
                  </div>
                </>
              ) : (
                <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-[var(--border)] py-16 text-center">
                  <Layers size={30} className="text-[var(--muted)]/80" />
                  <p className="mt-4 text-sm text-[var(--muted)]">No flashcards in this deck yet.</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Generate cards from an uploaded book on the left or create one manually.
                  </p>
                  <button onClick={() => setShowCreate(true)} className="mt-4 text-sm font-medium text-orange-600 hover:underline dark:text-orange-400">
                    Create a card
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {showCreate && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            onClick={() => setShowCreate(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Create flashcard</h3>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  aria-label="Close create flashcard modal"
                  className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--surface-elevated)]"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="mt-5 space-y-4">
                <label className="block">
                  <span className="mb-2 block text-xs text-[var(--muted)]">Book / Deck</span>
                  <select
                    value={newCardBookId}
                    onChange={(e) => setNewCardBookId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none focus:border-orange-500/50"
                  >
                    <option value="__general__" className="bg-[var(--surface)]">
                      General Study Cards
                    </option>
                    {books.map((b) => (
                      <option key={b.id} value={b.id} className="bg-[var(--surface)]">
                        {b.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs text-[var(--muted)]">Front (question)</span>
                  <textarea
                    value={newFront}
                    onChange={(e) => setNewFront(e.target.value)}
                    className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none focus:border-orange-500/50"
                    rows={3}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs text-[var(--muted)]">Back (answer)</span>
                  <textarea
                    value={newBack}
                    onChange={(e) => setNewBack(e.target.value)}
                    className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none focus:border-orange-500/50"
                    rows={3}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs text-[var(--muted)]">Explanation (optional)</span>
                  <input
                    value={newExplanation}
                    onChange={(e) => setNewExplanation(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm outline-none focus:border-orange-500/50"
                  />
                </label>
                <button
                  onClick={handleCreateManualCard}
                  disabled={!newFront.trim() || !newBack.trim()}
                  className="w-full rounded-xl bg-orange-600 py-3 text-sm font-medium text-white hover:bg-orange-500 disabled:opacity-50"
                >
                  Create card
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

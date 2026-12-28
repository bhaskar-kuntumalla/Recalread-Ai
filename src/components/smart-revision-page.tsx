"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Brain,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Flame,
  Layers,
  RotateCcw,
} from "lucide-react";
import {
  listFlashcards,
  updateFlashcard,
  type FlashcardMastery,
  type FlashcardRecord,
} from "@/lib/repositories/local/learning.local";
import { getLibraryRepository } from "@/lib/repositories";
import { computeReadingStreak, readLearningProfile } from "@/lib/learning-profile";

export default function SmartRevisionPage() {
  const [cards, setCards] = useState<FlashcardRecord[]>([]);
  const [bookTitles, setBookTitles] = useState<Record<string, string>>({});
  const [streak, setStreak] = useState(0);
  const [hydrated, setHydrated] = useState(false);

  const [sessionIndex, setSessionIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(0);

  const reload = useCallback(() => {
    const allCards = listFlashcards();
    const books = getLibraryRepository().listBooks();
    const map: Record<string, string> = {};
    for (const b of books) map[b.id] = b.title;
    const profile = readLearningProfile();
    setCards(allCards);
    setBookTitles(map);
    setStreak(computeReadingStreak(profile));
    setHydrated(true);
  }, []);

  useEffect(() => {
    queueMicrotask(() => reload());
  }, [reload]);

  const queue = useMemo(
    () => cards.filter((c) => c.mastery !== "mastered"),
    [cards],
  );
  const mastered = useMemo(
    () => cards.filter((c) => c.mastery === "mastered"),
    [cards],
  );
  const learning = useMemo(
    () => cards.filter((c) => c.mastery === "learning"),
    [cards],
  );
  const newCards = useMemo(
    () => cards.filter((c) => c.mastery === "new"),
    [cards],
  );

  const current = queue[sessionIndex];

  const rate = (level: "again" | "hard" | "good" | "easy") => {
    if (!current) return;
    const nextMastery: FlashcardMastery =
      level === "easy" ? "mastered" : level === "again" ? "new" : "learning";
    updateFlashcard(current.id, {
      mastery: nextMastery,
      incrementReview: true,
    });
    setShowAnswer(false);
    setSessionReviewed((n) => n + 1);
    reload();
    setSessionIndex(0);
  };

  const resetAll = () => {
    setSessionIndex(0);
    setShowAnswer(false);
    setSessionReviewed(0);
    reload();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#09090b] text-zinc-50">
      <div className="mx-auto max-w-[1200px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-orange-400">Spaced repetition</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Smart Revision</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Review real flashcards from your library to reinforce long-term recall.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#111113] px-4 py-2 text-sm tabular-nums">
            <Flame size={16} className="text-orange-400" />
            <span className="font-medium">{streak} day streak</span>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Due to review", value: queue.length, icon: Clock3, color: "text-orange-400" },
            { label: "New cards", value: newCards.length, icon: Layers, color: "text-zinc-300" },
            { label: "Learning", value: learning.length, icon: Brain, color: "text-amber-400" },
            { label: "Mastered", value: mastered.length, icon: CheckCircle2, color: "text-emerald-400" },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-xl border border-white/[0.08] bg-[#111113] p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">{stat.label}</span>
                  <Icon size={16} className={stat.color} />
                </div>
                <p className="mt-3 text-2xl font-semibold tabular-nums">{stat.value}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#111113] p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Revision queue</h2>
              <p className="mt-1 text-xs text-zinc-400">
                {sessionReviewed > 0
                  ? `${sessionReviewed} card${sessionReviewed === 1 ? "" : "s"} reviewed this session.`
                  : "Rate how well you remembered each card to update its mastery state."}
              </p>
            </div>
            {queue.length > 0 && (
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
              >
                <RotateCcw size={13} /> Refresh
              </button>
            )}
          </div>

          {!hydrated ? (
            <div className="mt-6 h-40 animate-pulse rounded-xl bg-white/[0.03]" />
          ) : cards.length === 0 ? (
            <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-white/10 px-6 py-12 text-center">
              <CalendarDays size={32} className="text-zinc-500" />
              <h3 className="mt-4 text-base font-semibold">No revision cards yet</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-zinc-400">
                Upload a PDF in My Library and generate flashcards from any chapter to start your personalized spaced-repetition queue.
              </p>
              <Link
                href="/library"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-orange-600"
              >
                Open Library
              </Link>
            </div>
          ) : !current ? (
            <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-emerald-500/30 bg-emerald-500/[0.05] px-6 py-12 text-center">
              <CheckCircle2 size={32} className="text-emerald-400" />
              <h3 className="mt-4 text-base font-semibold">All cards mastered</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-zinc-400">
                You have cleared every due card across your {cards.length} flashcard{cards.length === 1 ? "" : "s"}. Generate more from a new chapter whenever you are ready.
              </p>
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-white/10 bg-[#09090b] p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span>{current.bookId ? bookTitles[current.bookId] || "Library book" : "General"}</span>
                {current.sourcePage ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Page {current.sourcePage}</span>
                  </>
                ) : null}
                <span aria-hidden="true">·</span>
                <span className="capitalize">{current.mastery}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{queue.length} remaining</span>
              </div>

              <p className="mt-5 text-xl font-medium leading-8 text-zinc-50">
                {current.question}
              </p>

              {showAnswer ? (
                <>
                  <div className="mt-5 border-t border-white/10 pt-5 text-sm leading-7 text-zinc-200">
                    <p>{current.answer}</p>
                    {current.explanation && (
                      <p className="mt-2 text-xs leading-6 text-zinc-400">{current.explanation}</p>
                    )}
                  </div>
                  <div className="mt-6">
                    <p className="mb-3 text-xs text-zinc-400">How well did you recall this?</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => rate("again")}
                        className="rounded-lg bg-red-500/15 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-500/25"
                      >
                        Again
                      </button>
                      <button
                        type="button"
                        onClick={() => rate("hard")}
                        className="rounded-lg bg-amber-500/15 px-4 py-2 text-sm font-medium text-amber-300 hover:bg-amber-500/25"
                      >
                        Hard
                      </button>
                      <button
                        type="button"
                        onClick={() => rate("good")}
                        className="rounded-lg bg-orange-500/15 px-4 py-2 text-sm font-medium text-orange-300 hover:bg-orange-500/25"
                      >
                        Good
                      </button>
                      <button
                        type="button"
                        onClick={() => rate("easy")}
                        className="rounded-lg bg-emerald-500/15 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/25"
                      >
                        Easy (Mastered)
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="mt-6 rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-orange-600"
                >
                  Show answer
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

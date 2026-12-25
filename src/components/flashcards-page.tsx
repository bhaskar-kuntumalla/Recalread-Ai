"use client";

import { useMemo, useState, useEffect } from "react";
import { Layers, Plus, ChevronLeft, ChevronRight, Shuffle, RotateCcw, BookOpen, Sparkles, X, Check, Clock3 } from "lucide-react";
import { useWorkspaceContext } from "@/context/WorkspaceContext";
import ModuleLanguageBar from "@/components/language/ModuleLanguageBar";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";
import { generateMockExplanation } from "@/lib/explanation-service";

export default function FlashcardsPage() {
  const { decks, flashcards, addDeck, updateDeck, deleteDeck, addFlashcard, addFlashcards, updateFlashcard, deleteFlashcard, setFlashcardDifficulty, getDeckCards, findOrCreateDeck } = useWorkspaceContext();
  const [lang, setLang] = useState(() => { const p = getLanguagePreferences(); return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage; });
  const [showCreate, setShowCreate] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState("");
  const [activeDeck, setActiveDeck] = useState("All");
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [studyMode, setStudyMode] = useState(false);
  const [ratings, setRatings] = useState<Record<string, "easy" | "hard" | "good">>({});
  const [showNative, setShowNative] = useState(false);
  const [aiHelp, setAiHelp] = useState("");

  const decksList = useMemo(() => ["All", ...Array.from(new Set(decks.map((d) => d.title)))], [decks]);
  const visible = useMemo(() => flashcards.filter((c) => activeDeck === "All" || c.deckId === activeDeck), [flashcards, activeDeck]);
  const current = visible[index] || visible[0];
  const reviewed = useMemo(() => Object.keys(ratings).length, [ratings]);
  const due = useMemo(() => flashcards.filter((c) => !ratings[c.id]).length, [flashcards, ratings]);

  const handleShuffle = () => {
    setIndex(0);
    setFlipped(false);
  };

  const next = () => { setFlipped(false); setIndex((i) => (i + 1) % Math.max(visible.length, 1)); };
  const localize = (text: string) => {
    if (!showNative || lang === "en" || lang === "same_as_input") return text;
    const r = generateMockExplanation({ text, targetLanguage: lang, style: "simple", sourceLabel: "Flashcard" });
    return r.explanation;
  };
  const explainCurrent = () => {
    if (!current) return;
    const r = generateMockExplanation({ text: current.back ?? current.question, targetLanguage: lang, style: "simple", sourceLabel: current.front ?? current.question });
    setAiHelp(`Explanation (${getLanguageLabel(lang)} · sample mock): ${r.explanation}\n\nExample: ${r.simpleExample}`);
    setFlipped(true);
  };
  const generateFromTopic = () => {
    const deck = findOrCreateDeck(`${current?.deck || "Selected topic"} Flashcards`, {
      language: lang,
      description: `${current?.deck || "Selected topic"} flashcards`,
    });
    const cards = addFlashcards([{
      deckId: deck.id,
      question: `What is a key idea in "${current?.deck || "Selected topic"}"?`,
      answer: `Key concept explanation using ${getLanguageLabel(lang)} preference (mock).`,
      language: lang,
    }]);
    if (cards.length > 0) {
      setAiHelp(`Generated ${cards.length} sample flashcard(s) for "${deck.title}" using ${getLanguageLabel(lang)} preference (mock).`);
    }
    setIndex(0); setFlipped(false);
  };
  const prev = () => { setFlipped(false); setIndex((i) => (i - 1 + visible.length) % Math.max(visible.length, 1)); };
  const rate = (level: "easy" | "hard" | "good") => {
    if (!current) return;
    setRatings((r) => ({ ...r, [current.id]: level }));
    setTimeout(next, 150);
  };

  const deckStats = (deckId: string) => {
    const dcards = deckId === "All" ? flashcards : flashcards.filter((c) => c.deckId === deckId);
    const done = dcards.filter((c) => ratings[c.id]).length;
    return { total: dcards.length, done, pct: dcards.length ? Math.round((done / dcards.length) * 100) : 0 };
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1300px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><Layers size={14} /> REMEMBER WHAT YOU LEARN</div>
            <h1 className="text-3xl font-semibold tracking-tight">Flashcards</h1>
            <p className="mt-2 text-sm text-gray-500">Review key concepts with active recall and spaced practice.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setStudyMode((s) => !s)} className={`rounded-xl border px-4 py-3 text-sm font-medium ${studyMode ? "border-violet-500/40 bg-violet-500/10 text-violet-300" : "border-white/10 text-gray-300 hover:bg-white/5"}`}>{studyMode ? "Exit study mode" : "Study mode"}</button>
            <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500"><Plus size={16} /> New card</button>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[{ label: "Total cards", value: String(flashcards.length), sub: "Across all decks", icon: Layers }, { label: "Decks", value: String(decks.length), sub: "Organized by subject", icon: BookOpen }, { label: "Reviewed", value: String(reviewed), sub: "In this session (demo)", icon: Check }, { label: "Due for revision", value: String(due), sub: "Cards to revisit", icon: Clock3 }].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
                <div className="flex items-center justify-between"><span className="text-xs text-gray-500">{s.label}</span><Icon size={17} className="text-violet-400" /></div>
                <p className="mt-3 text-2xl font-semibold">{s.value}</p><p className="mt-1 text-[11px] text-gray-500">{s.sub}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-4">
              <h2 className="text-sm font-medium">Decks</h2>
              <div className="mt-3 space-y-1">
                {decks.map((d) => {
                  const st = deckStats(d.id);
                  return (
                    <button key={d.id} onClick={() => { setActiveDeck(d.id); setIndex(0); setFlipped(false); }} className={`w-full rounded-lg px-3 py-2.5 text-left transition ${activeDeck === d.id ? "bg-violet-500/15 text-violet-300" : "text-gray-400 hover:bg-white/[0.04] hover:text-white"}`}>
                      <div className="flex items-center justify-between text-sm"><span className="truncate">{d.title}</span><span className="text-[11px] text-gray-500">{st.total}</span></div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-500" style={{ width: `${st.pct}%` }} /></div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-4">
              <div className="flex items-center gap-2 text-violet-300"><Sparkles size={15} /><span className="text-sm font-medium">Generate from notes</span></div>
              <p className="mt-2 text-xs leading-6 text-gray-400">Create sample cards using your language preference (mock).</p>
              <ModuleLanguageBar value={lang} onChange={setLang} label="Flashcard language" note="Applies to generated/explained cards (sample mock)." />
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-gray-400">Show explanation in selected language</span>
                <button onClick={() => setShowNative((v)=>!v)} aria-pressed={showNative} className={`relative h-5 w-9 rounded-full transition ${showNative?"bg-violet-600":"bg-white/15"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${showNative?"left-[18px]":"left-0.5"}`} /></button>
              </div>
              <button onClick={generateFromTopic} className="mt-3 w-full rounded-lg bg-violet-600/90 px-3 py-2 text-xs font-medium hover:bg-violet-500">Generate cards (demo)</button>
              <button onClick={explainCurrent} className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-200 hover:bg-white/[0.05]">Explain current card in my language</button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-xs text-gray-500">{activeDeck} · Card {visible.length ? index + 1 : 0} of {visible.length}</p><h2 className="mt-1 text-base font-medium">Practice card</h2></div>
                <div className="flex items-center gap-2">
                  <button onClick={handleShuffle} className="rounded-lg border border-white/10 p-2 text-gray-400 hover:bg-white/5 hover:text-white" title="Shuffle"><Shuffle size={16} /></button>
                  <button onClick={() => { setFlipped(false); setIndex(0); }} className="rounded-lg border border-white/10 p-2 text-gray-400 hover:bg-white/5 hover:text-white" title="Restart"><RotateCcw size={16} /></button>
                </div>
              </div>

              {current ? (
                <>
                  <button onClick={() => setFlipped((f) => !f)} className="group mt-6 w-full [perspective:1200px]">
                    <div className="relative min-h-[300px] w-full rounded-2xl border border-white/10 bg-gradient-to-b from-[#171c28] to-[#121620] p-8 text-center transition duration-300" style={{ transformStyle: "preserve-3d" }}>
                      <p className="mb-4 text-[10px] font-semibold uppercase tracking-[2px] text-violet-400">{flipped ? "Answer" : "Question"}</p>
                      <div className="flex min-h-[180px] items-center justify-center">
                        <p className="max-w-[560px] text-xl leading-9 text-gray-100 sm:text-2xl">{flipped ? localize(current.back ?? current.question) : current.front}</p>
                      </div>
                      <p className="mt-4 text-xs text-gray-500">Click card to {flipped ? "see question" : "reveal answer"}</p>
                    </div>
                  </button>
                  {aiHelp && <p className="mt-4 whitespace-pre-wrap rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs leading-6 text-gray-400">{aiHelp}</p>}
                  {showNative && flipped && lang !== "en" && lang !== "same_as_input" && <p className="mt-3 text-[11px] text-gray-500">Original answer: <span className="text-gray-300">{current.back}</span></p>}

                  <div className="mt-5 flex items-center justify-between gap-3">
                    <button onClick={prev} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5"><ChevronLeft size={16} /> Previous</button>
                    <div className="hidden items-center gap-2 sm:flex">
                      <button onClick={() => rate("hard")} className="rounded-lg bg-red-500/15 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/25">Hard</button>
                      <button onClick={() => rate("good")} className="rounded-lg bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/25">Medium</button>
                      <button onClick={() => rate("easy")} className="rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-300/25">Easy</button>
                    </div>
                    <button onClick={next} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5">Next <ChevronRight size={16} /></button>
                  </div>
                  <div className="mt-4 flex items-center justify-center gap-2 sm:hidden">
                    <button onClick={() => rate("hard")} className="rounded-lg bg-red-500/15 px-4 py-2 text-xs font-medium text-red-300">Hard</button>
                    <button onClick={() => rate("good")} className="rounded-lg bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-300">Medium</button>
                    <button onClick={() => rate("easy")} className="rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-300">Easy</button>
                  </div>
                </>
              ) : (
                <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-white/10 py-16 text-center">
                  <Layers size={30} className="text-gray-600" />
                  <p className="mt-4 text-sm text-gray-400">No cards in this deck yet.</p>
                  <button onClick={() => setShowCreate(true)} className="mt-4 text-sm text-violet-400">Create a card</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {showCreate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowCreate(false)}>
            <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#171c27] p-6" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between"><h3 className="text-lg font-semibold">Create flashcard</h3><button onClick={() => setShowCreate(false)} className="rounded-lg p-2 text-gray-400 hover:bg-white/10"><X size={18} /></button></div>
              <div className="mt-5 space-y-4">
                <label className="block">
                  <span className="mb-2 block text-xs text-gray-400">Deck</span>
                  <select className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50">
                    {[...decks].map((d) => (
                      <option key={d.id} className="bg-[#121620]">{d.title}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs text-gray-400">Front (question)</span>
                  <textarea className="w-full resize-none rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50" rows={3} />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs text-gray-400">Back (answer)</span>
                  <textarea className="w-full resize-none rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50" rows={3} />
                </label>
                <button onClick={() => setShowCreate(false)} className="w-full rounded-xl bg-violet-600 py-3 text-sm font-medium hover:bg-violet-500">Create card</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
"use client";

import { useMemo, useState } from "react";
import { Brain, Clock3, Flame, CalendarDays, CheckCircle2, AlertCircle, ArrowRight, Sparkles, RotateCcw } from "lucide-react";
import { revisionSeed } from "@/lib/mock-data";
import ModuleLanguageBar from "@/components/language/ModuleLanguageBar";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { generateMockExplanation } from "@/lib/explanation-service";
import { getLanguageLabel } from "@/lib/languages";

type Rev = { id: string; title: string; subject: string; type: string; due: string; status: "due" | "overdue" | "upcoming"; cards: number };

const week = [
  { day: "Mon", done: 8, planned: 10 },
  { day: "Tue", done: 10, planned: 10 },
  { day: "Wed", done: 6, planned: 8 },
  { day: "Thu", done: 9, planned: 10 },
  { day: "Fri", done: 4, planned: 8 },
  { day: "Sat", done: 0, planned: 6 },
  { day: "Sun", done: 0, planned: 4 },
];

export default function SmartRevisionPage() {
  const [items, setItems] = useState<Rev[]>(revisionSeed);
  const [sessionIndex, setSessionIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [streak, setStreak] = useState(4);
  const [lang, setLang] = useState(() => { const p = getLanguagePreferences(); return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage; });

  const queue = useMemo(() => items.filter((i) => i.status !== "upcoming"), [items]);
  const overdue = items.filter((i) => i.status === "overdue");
  const dueToday = items.filter((i) => i.status === "due");
  const upcoming = items.filter((i) => i.status === "upcoming");
  const current = queue[sessionIndex];
  const hintText = (item: Rev) => {
    const base = `Key recall: Review the core concepts of ${item.title} and test yourself on the main definitions and examples. (${item.cards} cards/topics in this set.)`;
    if (lang === "en" || lang === "same_as_input") return base;
    return generateMockExplanation({ text: base, targetLanguage: lang, style: "simple", sourceLabel: item.title }).explanation;
  };
  const weakTopicTip = lang === "en" || lang === "same_as_input"
    ? "Focus on overdue DBMS and ML items first. Keep sessions short and consistent."
    : generateMockExplanation({ text: "Focus on overdue DBMS and ML items first. Keep sessions short and consistent.", targetLanguage: lang, style: "simple", sourceLabel: "Revision tip" }).explanation;

  const subjectProgress = [
    { name: "Machine Learning", due: 1, total: 18, pct: 72, color: "bg-violet-500" },
    { name: "DBMS", due: 2, total: 14, pct: 58, color: "bg-blue-500" },
    { name: "Data Structures", due: 1, total: 16, pct: 81, color: "bg-emerald-500" },
  ];

  const rate = (level: "Again" | "Hard" | "Good" | "Easy") => {
    if (!current) return;
    setRatings((r) => ({ ...r, [current.id]: level }));
    setShowAnswer(false);
    if (sessionIndex < queue.length - 1) {
      setSessionIndex((i) => i + 1);
    } else {
      setSessionDone(true);
      setStreak((s) => s); // keep streak
      // mark rated due/overdue as upcoming (demo)
      setItems((prev) => prev.map((it) => (ratings[it.id] || it.id === current.id) && it.status !== "upcoming" ? { ...it, status: "upcoming" as const, due: "Scheduled" } : it));
    }
  };

  const restart = () => { setSessionIndex(0); setShowAnswer(false); setSessionDone(false); setRatings({}); setItems(revisionSeed); };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1300px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><Brain size={14} /> SPACED REPETITION</div>
            <h1 className="text-3xl font-semibold tracking-tight">Smart Revision</h1>
            <p className="mt-2 text-sm text-gray-500">Review at the right time so you actually remember what you learn.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#121620] px-4 py-2.5 text-sm"><Flame size={16} className="text-orange-400" /><span className="font-medium">{streak} day streak</span></div>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[{ label: "Due today", value: String(dueToday.length), sub: "Ready to review now", icon: Clock3, color: "text-violet-400" },
            { label: "Overdue", value: String(overdue.length), sub: "Needs attention", icon: AlertCircle, color: "text-red-400" },
            { label: "Upcoming", value: String(upcoming.length), sub: "Scheduled ahead", icon: CalendarDays, color: "text-blue-400" },
            { label: "Reviewed this week", value: "37", sub: "Cards/topics", icon: CheckCircle2, color: "text-emerald-400" }].map((s) => { const Icon = s.icon; return (
            <div key={s.label} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <div className="flex items-center justify-between"><span className="text-xs text-gray-500">{s.label}</span><Icon size={17} className={s.color} /></div>
              <p className="mt-3 text-2xl font-semibold">{s.value}</p><p className="mt-1 text-[11px] text-gray-500">{s.sub}</p>
            </div>
          ); })}
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div><h2 className="text-base font-medium">Today&apos;s revision session</h2><p className="mt-1 text-xs text-gray-500">Rate each item to schedule the next review (demo).</p></div>
                <button onClick={restart} className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white"><RotateCcw size={13} /> Reset</button>
              </div>
              <div className="mt-4"><ModuleLanguageBar value={lang} onChange={setLang} label="Revision language" note="Revision explanations/summaries use this language (sample mock)." /></div>

              {!sessionDone && current ? (
                <div className="mt-6">
                  <div className="mb-4 flex items-center justify-between text-xs text-gray-500"><span>Item {sessionIndex + 1} of {queue.length}</span><span>{Math.round(((sessionIndex) / Math.max(queue.length,1)) * 100)}% complete</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${((sessionIndex) / Math.max(queue.length,1)) * 100}%` }} /></div>
                  <div className="mt-6 rounded-2xl border border-white/10 bg-[#171c28] p-6">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-full bg-violet-500/15 px-2.5 py-1 text-violet-300">{current.subject}</span>
                      <span className="rounded-full bg-white/5 px-2.5 py-1 text-gray-400">{current.type}</span>
                      <span className={`rounded-full px-2.5 py-1 ${current.status === "overdue" ? "bg-red-500/15 text-red-300" : "bg-amber-500/15 text-amber-300"}`}>{current.due}</span>
                    </div>
                    <p className="mt-5 text-xl font-medium leading-9 text-gray-100">{current.title}</p>
                    <p className="mt-3 text-sm leading-7 text-gray-400">{showAnswer ? hintText(current) : (lang === "en" || lang === "same_as_input" ? "Try to recall the key ideas before revealing the hint." : generateMockExplanation({ text: "Try to recall the key ideas before revealing the hint.", targetLanguage: lang, style: "simple", sourceLabel: "Revision" }).explanation)}</p>
                    {!showAnswer ? (
                      <button onClick={() => setShowAnswer(true)} className="mt-6 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500">Show answer</button>
                    ) : (
                      <div className="mt-6">
                        <p className="mb-3 text-xs text-gray-500">How well did you remember?</p>
                        <div className="flex flex-wrap gap-2">
                          <button onClick={() => rate("Again")} className="rounded-lg bg-red-500/15 px-4 py-2.5 text-sm font-medium text-red-300 hover:bg-red-500/25">Again</button>
                          <button onClick={() => rate("Hard")} className="rounded-lg bg-amber-500/15 px-4 py-2.5 text-sm font-medium text-amber-300 hover:bg-amber-500/25">Hard</button>
                          <button onClick={() => rate("Good")} className="rounded-lg bg-blue-500/15 px-4 py-2.5 text-sm font-medium text-blue-300 hover:bg-blue-500/25">Good</button>
                          <button onClick={() => rate("Easy")} className="rounded-lg bg-emerald-500/15 px-4 py-2.5 text-sm font-medium text-emerald-300 hover:bg-emerald-500/25">Easy</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-white/10 py-12 text-center">
                  <CheckCircle2 size={34} className="text-emerald-400" />
                  <h3 className="mt-4 text-lg font-semibold">Session complete</h3>
                  <p className="mt-2 max-w-sm text-sm leading-7 text-gray-500">You&apos;ve cleared today&apos;s due items in this demo. Come back tomorrow for the next review.</p>
                  <button onClick={restart} className="mt-5 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5">Restart demo session</button>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <h2 className="text-base font-medium">Revision queue</h2>
              <div className="mt-4 space-y-2">
                {items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className={`h-2.5 w-2.5 rounded-full ${item.status === "overdue" ? "bg-red-400" : item.status === "due" ? "bg-amber-400" : "bg-emerald-400"}`} />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm text-gray-200">{item.title}</p><p className="text-[11px] text-gray-500">{item.subject} · {item.type} · {item.cards} items</p></div>
                    <span className={`text-[11px] ${item.status === "overdue" ? "text-red-400" : item.status === "due" ? "text-amber-400" : "text-gray-500"}`}>{item.due}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <h2 className="text-base font-medium">Weekly revision calendar</h2>
              <p className="mt-1 text-xs text-gray-500">Consistency over the last 7 days.</p>
              <div className="mt-5 flex items-end gap-2">
                {week.map((d) => (
                  <div key={d.day} className="flex flex-1 flex-col items-center gap-2">
                    <div className="flex h-28 w-full items-end rounded-md bg-white/[0.03]">
                      <div className="w-full rounded-md bg-violet-500/80" style={{ height: `${(d.done / Math.max(d.planned, 1)) * 100}%` }} />
                    </div>
                    <span className="text-[10px] text-gray-500">{d.day}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <h2 className="text-base font-medium">Subject-wise revision</h2>
              <div className="mt-4 space-y-4">
                {subjectProgress.map((s) => (
                  <div key={s.name}>
                    <div className="mb-2 flex items-center justify-between text-sm"><span className="text-gray-300">{s.name}</span><span className="text-[11px] text-gray-500">{s.due} due</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.pct}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-5">
              <div className="flex items-center gap-2 text-amber-300"><AlertCircle size={16} /><h2 className="text-sm font-medium">Weak topics to focus on</h2></div>
              <ul className="mt-3 space-y-2 text-sm text-gray-300">
                <li className="flex items-center gap-2"><ArrowRight size={13} className="text-amber-400" /> Overfitting & regularization</li>
                <li className="flex items-center gap-2"><ArrowRight size={13} className="text-amber-400" /> SQL joins & normalization</li>
                <li className="flex items-center gap-2"><ArrowRight size={13} className="text-amber-400" /> Tree traversals (edge cases)</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-5">
              <div className="flex items-center gap-2 text-violet-300"><Sparkles size={16} /><h2 className="text-sm font-medium">AI revision recommendation</h2></div>
              <p className="mt-3 text-sm leading-7 text-gray-300">{weakTopicTip}</p>
              <p className="mt-3 text-[11px] text-gray-500">Demo recommendation · {getLanguageLabel(lang)}.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

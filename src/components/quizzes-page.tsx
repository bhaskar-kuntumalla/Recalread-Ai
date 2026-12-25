"use client";

import { useMemo, useState } from "react";
import { Brain, Plus, Clock3, CheckCircle2, XCircle, ChevronLeft, ChevronRight, Trophy, RotateCcw, FileText, Sparkles } from "lucide-react";
import { quizSeed } from "@/lib/mock-data";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";
import { generateMockExplanation } from "@/lib/explanation-service";
import ModuleLanguageBar from "@/components/language/ModuleLanguageBar";

type Q = { id: string; question: string; options: string[]; answer: number; explanation: string };

export default function QuizzesPage() {
  const [stage, setStage] = useState<"setup" | "active" | "result">("setup");
  const [difficulty, setDifficulty] = useState("Medium");
  const [count, setCount] = useState(5);
  const [source, setSource] = useState("Introduction to Machine Learning");
  const [questions, setQuestions] = useState<Q[]>(quizSeed.questions);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [timeLeft, setTimeLeft] = useState(300);
  const [lang, setLang] = useState(() => { const p = getLanguagePreferences(); return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage; });

  const q = questions[current];
  const score = useMemo(() => questions.filter((qq) => answers[qq.id] === qq.answer).length, [questions, answers]);
  const percent = Math.round((score / Math.max(questions.length, 1)) * 100);

  const start = () => {
    const slice = quizSeed.questions.slice(0, Math.min(count, quizSeed.questions.length));
    setQuestions(slice);
    setAnswers({});
    setCurrent(0);
    setTimeLeft(slice.length * 60);
    setStage("active");
  };

  const pick = (i: number) => { if (stage !== "active") return; setAnswers((a) => ({ ...a, [q.id]: i })); };
  const submit = () => setStage("result");
  const restart = () => { setStage("setup"); setAnswers({}); setCurrent(0); };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1250px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><Brain size={14} /> TEST YOUR KNOWLEDGE</div>
            <h1 className="text-3xl font-semibold tracking-tight">Quizzes</h1>
            <p className="mt-2 text-sm text-gray-500">Practice with quizzes and see exactly where to improve.</p>
          </div>
        </div>

        {stage === "setup" && (
          <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
              <h2 className="text-lg font-semibold">Create a quiz</h2>
              <p className="mt-1 text-sm text-gray-500">Choose a source, difficulty, and number of questions.</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Source</span>
                  <select value={source} onChange={(e) => setSource(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none">
                    <option>Introduction to Machine Learning</option><option>Database Management Systems</option><option>Data Structures and Algorithms</option><option>My Notes</option>
                  </select></label>
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Difficulty</span>
                  <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none">
                    <option>Easy</option><option>Medium</option><option>Hard</option>
                  </select></label>
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Number of questions</span>
                  <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none">
                    <option value={3}>3 questions</option><option value={5}>5 questions</option><option value={10}>10 questions (demo uses 5)</option>
                  </select></label>
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Question type</span>
                  <select className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none"><option>Multiple choice</option><option>Mixed (coming soon)</option></select></label>
              </div>
              <div className="mt-4">
                <ModuleLanguageBar value={lang} onChange={setLang} label="Quiz/explanation language" note="Questions remain original (demo). Explanations and feedback use this language (sample mock)." />
              </div>
              <div className="mt-6 rounded-xl border border-violet-500/20 bg-violet-500/[0.06] p-4 text-sm text-gray-300">
                <div className="flex items-center gap-2 text-violet-300"><Sparkles size={15} /><span className="font-medium">Demo quiz ready</span></div>
                <p className="mt-2 text-xs leading-6 text-gray-400">This demo uses a realistic sample quiz on Machine Learning basics. When connected to AI, questions will be generated from your selected source.</p>
              </div>
              <button onClick={start} className="mt-6 flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500"><Plus size={16} /> Start quiz</button>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
                <h3 className="text-sm font-medium">Recent quizzes</h3>
                <div className="mt-4 space-y-3">
                  {[{ name: "ML Basics", score: "4/5", date: "Today" }, { name: "SQL Intro", score: "3/5", date: "Yesterday" }, { name: "Trees & Graphs", score: "5/5", date: "2 days ago" }].map((r) => (
                    <div key={r.name} className="flex items-center justify-between rounded-xl bg-white/[0.03] p-3">
                      <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10 text-violet-300"><FileText size={16} /></div><div><p className="text-sm">{r.name}</p><p className="text-[11px] text-gray-500">{r.date}</p></div></div>
                      <span className="text-sm font-medium text-gray-300">{r.score}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
                <h3 className="text-sm font-medium">Your quiz stats</h3>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[11px] text-gray-500">Average score</p><p className="mt-1 text-xl font-semibold">78%</p></div>
                  <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[11px] text-gray-500">Quizzes taken</p><p className="mt-1 text-xl font-semibold">12</p></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {stage === "active" && q && (
          <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-xs text-violet-400">{source} · {difficulty}</p><h2 className="mt-1 text-lg font-semibold">Question {current + 1} of {questions.length}</h2></div>
                <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-gray-300"><Clock3 size={15} className="text-violet-400" /> {fmt(timeLeft)} <button onClick={() => setTimeLeft((t) => Math.max(0, t - 10))} className="ml-1 text-[10px] text-gray-500 hover:text-white">(demo)</button></div>
              </div>
              <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${((current + 1) / questions.length) * 100}%` }} /></div>
              <p className="mt-8 text-xl leading-9 text-gray-100">{q.question}</p>
              <div className="mt-6 space-y-3">
                {q.options.map((opt, i) => {
                  const selected = answers[q.id] === i;
                  return (
                    <button key={i} onClick={() => pick(i)} className={`flex w-full items-center gap-3 rounded-xl border px-4 py-4 text-left text-sm transition ${selected ? "border-violet-500/50 bg-violet-500/10 text-violet-100" : "border-white/10 bg-white/[0.02] text-gray-300 hover:bg-white/[0.05]"}`}>
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${selected ? "border-violet-400 bg-violet-500 text-white" : "border-white/20 text-gray-500"}`}>{String.fromCharCode(65 + i)}</span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
              {answers[q.id] !== undefined && (() => {
                const chosen = answers[q.id];
                const exp = (lang === "en" || lang === "same_as_input") ? q.explanation : generateMockExplanation({ text: q.explanation, targetLanguage: lang, style: "simple", sourceLabel: "Quiz explanation" }).explanation;
                return (
                  <div className={`mt-6 rounded-xl p-4 text-sm ${chosen === q.answer ? "bg-emerald-500/10 text-emerald-200" : "bg-amber-500/10 text-amber-100"}`}>
                    <div className="flex items-center justify-between gap-3"><p className="font-medium">{chosen === q.answer ? "Correct." : `Not quite. Correct answer: ${q.options[q.answer]}`}</p><span className="text-[10px] opacity-80">{getLanguageLabel(lang)} (sample mock)</span></div>
                    <p className="mt-1 text-xs leading-6 opacity-90">{exp}</p>
                    <p className="mt-2 text-[10px] opacity-70">Original question stays unchanged. Change language from setup to switch explanation language.</p>
                  </div>
                );
              })()}
              <div className="mt-8 flex items-center justify-between">
                <button onClick={() => setCurrent((c) => Math.max(0, c - 1))} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5"><ChevronLeft size={16} /> Previous</button>
                {current < questions.length - 1 ? (
                  <button onClick={() => setCurrent((c) => Math.min(questions.length - 1, c + 1))} className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium hover:bg-violet-500">Next <ChevronRight size={16} /></button>
                ) : (
                  <button onClick={submit} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium hover:bg-violet-500">Submit quiz</button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <h3 className="text-sm font-medium">Questions</h3>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {questions.map((qq, i) => {
                  const answered = answers[qq.id] !== undefined;
                  const active = i === current;
                  return <button key={qq.id} onClick={() => setCurrent(i)} className={`h-9 rounded-lg text-xs font-medium ${active ? "bg-violet-600 text-white" : answered ? "bg-violet-500/20 text-violet-300" : "bg-white/[0.04] text-gray-500 hover:bg-white/[0.08]"}`}>{i + 1}</button>;
                })}
              </div>
              <p className="mt-4 text-[11px] text-gray-500">{Object.keys(answers).length}/{questions.length} answered</p>
              <button onClick={submit} className="mt-6 w-full rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5">Submit quiz</button>
            </div>
          </div>
        )}

        {stage === "result" && (
          <div className="mt-8 space-y-6">
            <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300"><Trophy size={30} /></div>
                <h2 className="mt-4 text-2xl font-semibold">Quiz complete</h2>
                <p className="mt-1 text-sm text-gray-500">{source}</p>
                <p className="mt-6 text-5xl font-semibold text-violet-300">{percent}%</p>
                <p className="mt-2 text-sm text-gray-400">{score} out of {questions.length} correct</p>
                <div className="mt-6 grid grid-cols-2 gap-3 text-left">
                  <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[11px] text-gray-500">Correct</p><p className="mt-1 text-lg font-semibold text-emerald-400">{score}</p></div>
                  <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[11px] text-gray-500">Incorrect</p><p className="mt-1 text-lg font-semibold text-red-400">{questions.length - score}</p></div>
                </div>
                <button onClick={restart} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-medium hover:bg-violet-500"><RotateCcw size={16} /> Try another quiz</button>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
                <h3 className="text-base font-medium">Answer review</h3>
                <div className="mt-4 space-y-4">
                  {questions.map((qq, i) => {
                    const user = answers[qq.id];
                    const correct = user === qq.answer;
                    return (
                      <div key={qq.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                        <div className="flex items-start gap-3">
                          {correct ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-400" /> : <XCircle size={18} className="mt-0.5 shrink-0 text-red-400" />}
                          <div>
                            <p className="text-sm text-gray-200">{i + 1}. {qq.question}</p>
                            <p className="mt-2 text-xs text-gray-400">Your answer: <span className={correct ? "text-emerald-400" : "text-red-400"}>{user !== undefined ? qq.options[user] : "Not answered"}</span></p>
                            {!correct && <p className="mt-1 text-xs text-gray-400">Correct answer: <span className="text-emerald-400">{qq.options[qq.answer]}</span></p>}
                            <p className="mt-2 text-xs leading-6 text-gray-500">{(lang === "en" || lang === "same_as_input") ? qq.explanation : generateMockExplanation({ text: qq.explanation, targetLanguage: lang, style: "simple", sourceLabel: "Quiz explanation" }).explanation}</p>
                            {lang !== "en" && lang !== "same_as_input" && <p className="mt-1 text-[10px] text-gray-600">Shown in {getLanguageLabel(lang)} (sample mock). Original question unchanged.</p>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

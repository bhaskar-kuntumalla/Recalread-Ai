"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Plus, Clock3, Target, CheckCircle2, Circle, BookOpen, Sparkles, Trash2, X, Calendar, Flame } from "lucide-react";
import { plannerSeed } from "@/lib/mock-data";
import ModuleLanguageBar from "@/components/language/ModuleLanguageBar";
import { getLanguagePreferences } from "@/lib/language-preferences";

type Task = { id: string; title: string; subject: string; date: string; duration: string; done: boolean; type: string };
type Subject = { id: string; name: string; color: string; topics: string[] };

const days = ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"];
const dayLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const shortDay = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "short" });

export default function StudyPlannerPage() {
  const [hasPlan, setHasPlan] = useState(true);
  const [subjects, setSubjects] = useState<Subject[]>(plannerSeed.subjects);
  const [tasks, setTasks] = useState<Task[]>(plannerSeed.tasks);
  const [examDate, setExamDate] = useState("2027-01-15");
  const [dailyHours, setDailyHours] = useState("2");
  const [selectedDay, setSelectedDay] = useState("2026-12-25");
  const [showAdd, setShowAdd] = useState(false);
  const [lang, setLang] = useState(() => { const p = getLanguagePreferences(); return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage; });
  const [newTask, setNewTask] = useState({ title: "", subject: "Machine Learning", date: "2026-12-25", duration: "1h", type: "Study" });
  const [newSubject, setNewSubject] = useState("");

  const todayTasks = tasks.filter((t) => t.date === selectedDay);
  const completed = tasks.filter((t) => t.done).length;
  const progress = Math.round((completed / Math.max(tasks.length, 1)) * 100);
  const upcoming = tasks.filter((t) => !t.done).slice(0, 4);

  const subjectProgress = useMemo(() => subjects.map((s) => {
    const st = tasks.filter((t) => t.subject === s.name);
    const done = st.filter((t) => t.done).length;
    return { ...s, total: st.length, done, pct: st.length ? Math.round((done / st.length) * 100) : 0 };
  }), [subjects, tasks]);

  const addTask = () => {
    if (!newTask.title.trim()) return;
    setTasks((p) => [...p, { ...newTask, id: `t${Date.now()}`, done: false, title: newTask.title.trim() }]);
    setNewTask({ title: "", subject: subjects[0]?.name || "General", date: selectedDay, duration: "1h", type: "Study" });
    setShowAdd(false);
  };

  const addSubject = () => {
    const name = newSubject.trim();
    if (!name || subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
    const colors = ["bg-pink-500", "bg-cyan-500", "bg-amber-500", "bg-rose-500"];
    setSubjects((p) => [...p, { id: `s${Date.now()}`, name, color: colors[p.length % colors.length], topics: [] }]);
    setNewSubject("");
  };

  const toggleTask = (id: string) => setTasks((p) => p.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const removeTask = (id: string) => setTasks((p) => p.filter((t) => t.id !== id));

  if (!hasPlan) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8">
          <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><CalendarDays size={14} /> PLAN YOUR LEARNING</div>
          <h1 className="text-3xl font-semibold tracking-tight">Study Planner</h1>
          <p className="mt-2 text-sm text-gray-500">Create a realistic plan and stay consistent.</p>
          <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-white/10 bg-[#121620] px-6 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300"><CalendarDays size={30} /></div>
            <h2 className="mt-5 text-xl font-semibold">No study plan yet</h2>
            <p className="mt-2 max-w-md text-sm leading-7 text-gray-500">Set your exam date, daily hours, and subjects. RecallRead AI will organize a plan you can actually follow.</p>
            <button onClick={() => setHasPlan(true)} className="mt-6 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500">Create study plan</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1300px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><CalendarDays size={14} /> YOUR STUDY PLAN</div>
            <h1 className="text-3xl font-semibold tracking-tight">Study Planner</h1>
            <p className="mt-2 text-sm text-gray-500">Stay on track with a plan built around your goals.</p>
          </div>
          <button onClick={() => setShowAdd(true)} className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500"><Plus size={16} /> Add task</button>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Overall progress", value: `${progress}%`, sub: `${completed}/${tasks.length} tasks done`, icon: Target },
            { label: "Daily study goal", value: `${dailyHours}h`, sub: "Consistent daily effort", icon: Clock3 },
            { label: "Exam date", value: new Date(examDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }), sub: "Stay prepared early", icon: Calendar },
            { label: "Study streak", value: "4 days", sub: "Keep the momentum", icon: Flame },
          ].map((s) => { const Icon = s.icon; return (
            <div key={s.label} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <div className="flex items-center justify-between"><span className="text-xs text-gray-500">{s.label}</span><Icon size={17} className="text-violet-400" /></div>
              <p className="mt-3 text-2xl font-semibold">{s.value}</p>
              <p className="mt-1 text-[11px] text-gray-500">{s.sub}</p>
            </div>
          ); })}
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <div className="mb-4"><ModuleLanguageBar value={lang} onChange={setLang} label="Planner language" note="Applies to AI-generated plan text/reminders (sample mock)." /></div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-medium">Weekly schedule</h2>
                  <p className="mt-1 text-xs text-gray-500">A realistic plan for the week.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                  <label className="flex items-center gap-2">Exam: <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="rounded-lg border border-white/10 bg-[#0f131b] px-2 py-1.5 text-xs outline-none" /></label>
                  <label className="flex items-center gap-2">Hours/day: <input value={dailyHours} onChange={(e) => setDailyHours(e.target.value)} className="w-14 rounded-lg border border-white/10 bg-[#0f131b] px-2 py-1.5 text-xs outline-none" /></label>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-7">
                {days.map((d) => {
                  const count = tasks.filter((t) => t.date === d).length;
                  const doneCount = tasks.filter((t) => t.date === d && t.done).length;
                  const active = d === selectedDay;
                  return (
                    <button key={d} onClick={() => setSelectedDay(d)} className={`rounded-xl border p-3 text-left transition ${active ? "border-violet-500/40 bg-violet-500/10" : "border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]"}`}>
                      <p className={`text-[10px] font-medium ${active ? "text-violet-300" : "text-gray-500"}`}>{shortDay(d)}</p>
                      <p className="mt-1 text-sm font-semibold">{new Date(d + "T00:00:00").getDate()}</p>
                      <div className="mt-3 flex items-center gap-1">{count > 0 ? <span className="text-[10px] text-gray-400">{doneCount}/{count}</span> : <span className="text-[10px] text-gray-600">—</span>}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <div className="flex items-center justify-between">
                <div><h2 className="text-base font-medium">Tasks for {dayLabel(selectedDay)}</h2><p className="mt-1 text-xs text-gray-500">Check off what you complete.</p></div>
                <button onClick={() => { setNewTask((p) => ({ ...p, date: selectedDay })); setShowAdd(true); }} className="text-xs text-violet-400 hover:text-violet-300">+ Add</button>
              </div>
              <div className="mt-4 space-y-2">
                {todayTasks.length === 0 ? <p className="rounded-xl border border-dashed border-white/10 py-8 text-center text-sm text-gray-500">No tasks for this day. Add one to keep your plan moving.</p> : todayTasks.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <button onClick={() => toggleTask(t.id)} className="text-violet-400">{t.done ? <CheckCircle2 size={18} /> : <Circle size={18} className="text-gray-600" />}</button>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm ${t.done ? "text-gray-500 line-through" : "text-gray-200"}`}>{t.title}</p>
                      <p className="mt-0.5 text-[11px] text-gray-500">{t.subject} · {t.duration} · {t.type}</p>
                    </div>
                    <button onClick={() => removeTask(t.id)} className="rounded-lg p-2 text-gray-600 hover:bg-white/5 hover:text-red-400"><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <h2 className="text-base font-medium">Subjects & progress</h2>
              <p className="mt-1 text-xs text-gray-500">Track each subject at a glance.</p>
              <div className="mt-4 space-y-4">
                {subjectProgress.map((s) => (
                  <div key={s.id}>
                    <div className="mb-2 flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${s.color}`} />{s.name}</span><span className="text-xs text-gray-500">{s.pct}%</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.pct}%` }} /></div>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex gap-2">
                <input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} placeholder="Add a subject..." className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0f131b] px-3 py-2 text-xs outline-none" />
                <button onClick={addSubject} className="rounded-lg bg-white/5 px-3 py-2 text-xs text-gray-300 hover:bg-white/10">Add</button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <h2 className="text-base font-medium">Upcoming deadlines</h2>
              <div className="mt-4 space-y-3">
                {upcoming.map((t) => (
                  <div key={t.id} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10 text-violet-300"><BookOpen size={14} /></div>
                    <div className="min-w-0"><p className="truncate text-sm text-gray-200">{t.title}</p><p className="text-[11px] text-gray-500">{t.subject} · {dayLabel(t.date)}</p></div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-5">
              <div className="flex items-center gap-2 text-violet-300"><Sparkles size={16} /><h2 className="text-sm font-medium">AI plan suggestion</h2></div>
              <p className="mt-3 text-sm leading-7 text-gray-300">Based on your exam date, focus on <span className="text-violet-200">Machine Learning</span> in the morning and keep <span className="text-violet-200">DBMS practice</span> in shorter evening sessions. Leave one light revision block before Sunday.</p>
              <p className="mt-3 text-[11px] text-gray-500">Demo suggestion. Real AI planning will be connected later.</p>
            </div>
          </div>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowAdd(false)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#171c27] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-lg font-semibold">Add study task</h3><button onClick={() => setShowAdd(false)} className="rounded-lg p-2 text-gray-400 hover:bg-white/10"><X size={18} /></button></div>
            <div className="mt-5 space-y-4">
              <label className="block"><span className="mb-2 block text-xs text-gray-400">Task</span><input value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} placeholder="e.g. Revise chapter 3" className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Subject</span><select value={newTask.subject} onChange={(e) => setNewTask({ ...newTask, subject: e.target.value })} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none">{subjects.map((s) => <option key={s.id}>{s.name}</option>)}</select></label>
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Type</span><select value={newTask.type} onChange={(e) => setNewTask({ ...newTask, type: e.target.value })} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none"><option>Study</option><option>Revision</option><option>Practice</option><option>Quiz</option></select></label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Date</span><input type="date" value={newTask.date} onChange={(e) => setNewTask({ ...newTask, date: e.target.value })} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none" /></label>
                <label className="block"><span className="mb-2 block text-xs text-gray-400">Duration</span><input value={newTask.duration} onChange={(e) => setNewTask({ ...newTask, duration: e.target.value })} placeholder="1h" className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none" /></label>
              </div>
              <button onClick={addTask} className="w-full rounded-xl bg-violet-600 py-3 text-sm font-medium hover:bg-violet-500">Add task</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

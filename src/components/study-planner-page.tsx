"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock3,
  Flame,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { computeReadingStreak, readLearningProfile } from "@/lib/learning-profile";
import { scopedStorageKey } from "@/lib/storage-scope";

type StudyTask = {
  id: string;
  title: string;
  subject: string;
  date: string;
  duration: string;
  done: boolean;
  type: string;
};

type PlannerState = {
  examDate: string;
  dailyHours: string;
  subjects: string[];
  tasks: StudyTask[];
};

const PLANNER_STORAGE_BASE = "recallread.study-planner.v1";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function nextSevenDays(): string[] {
  const out: string[] = [];
  const base = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const dayLabel = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const shortDay = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "short" });

function loadPlanner(): PlannerState {
  const fallback: PlannerState = {
    examDate: "",
    dailyHours: "2",
    subjects: [],
    tasks: [],
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(PLANNER_STORAGE_BASE));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    return {
      examDate: typeof parsed.examDate === "string" ? parsed.examDate : "",
      dailyHours: typeof parsed.dailyHours === "string" ? parsed.dailyHours : "2",
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    return fallback;
  }
}

function savePlanner(next: PlannerState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedStorageKey(PLANNER_STORAGE_BASE), JSON.stringify(next));
  } catch {
    // non-fatal
  }
}

export default function StudyPlannerPage() {
  const days = useMemo(() => nextSevenDays(), []);
  const [state, setState] = useState<PlannerState>({
    examDate: "",
    dailyHours: "2",
    subjects: [],
    tasks: [],
  });
  const [streak, setStreak] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string>(todayIso());
  const [showAdd, setShowAdd] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newTask, setNewTask] = useState({
    title: "",
    subject: "General",
    date: todayIso(),
    duration: "1h",
    type: "Study",
  });

  useEffect(() => {
    if (!showAdd) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAdd(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAdd]);

  useEffect(() => {
    const loaded = loadPlanner();
    const profile = readLearningProfile();
    queueMicrotask(() => {
      setState(loaded);
      setStreak(computeReadingStreak(profile));
    });
  }, []);

  const updateState = (updater: (prev: PlannerState) => PlannerState) => {
    setState((prev) => {
      const next = updater(prev);
      savePlanner(next);
      return next;
    });
  };

  const todayTasks = state.tasks.filter((t) => t.date === selectedDay);
  const completed = state.tasks.filter((t) => t.done).length;
  const progress = state.tasks.length ? Math.round((completed / state.tasks.length) * 100) : 0;

  const addTask = () => {
    if (!newTask.title.trim()) return;
    updateState((prev) => ({
      ...prev,
      tasks: [
        ...prev.tasks,
        {
          ...newTask,
          id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          done: false,
          title: newTask.title.trim(),
        },
      ],
    }));
    setNewTask({
      title: "",
      subject: state.subjects[0] || "General",
      date: selectedDay,
      duration: "1h",
      type: "Study",
    });
    setShowAdd(false);
  };

  const addSubject = () => {
    const name = newSubject.trim();
    if (!name || state.subjects.some((s) => s.toLowerCase() === name.toLowerCase())) return;
    updateState((prev) => ({ ...prev, subjects: [...prev.subjects, name] }));
    setNewSubject("");
  };

  const toggleTask = (id: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }));
  };

  const removeTask = (id: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto max-w-[1250px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-orange-600 dark:text-orange-400">Your study plan</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Study Planner</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Schedule real reading blocks, revision sessions, and exam milestones saved per account.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewTask((p) => ({
                ...p,
                date: selectedDay,
                subject: state.subjects[0] || "General",
              }));
              setShowAdd(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-orange-600"
          >
            <Plus size={16} /> Add task
          </button>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Overall progress",
              value: `${progress}%`,
              sub: `${completed}/${state.tasks.length} tasks done`,
              icon: Target,
            },
            {
              label: "Daily study goal",
              value: `${state.dailyHours || "0"}h`,
              sub: "Consistent daily effort",
              icon: Clock3,
            },
            {
              label: "Target date",
              value: state.examDate
                ? new Date(state.examDate + "T00:00:00").toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })
                : "Not set",
              sub: "Edit below anytime",
              icon: Calendar,
            },
            {
              label: "Reading streak",
              value: `${streak} day${streak === 1 ? "" : "s"}`,
              sub: "Tracked automatically",
              icon: Flame,
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--muted)]">{stat.label}</span>
                  <Icon size={16} className="text-orange-600 dark:text-orange-400" />
                </div>
                <p className="mt-3 text-2xl font-semibold tabular-nums">{stat.value}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{stat.sub}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold">Next 7 days</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Pick a day to view or add study blocks.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
                  <label className="flex items-center gap-2">
                    Target:
                    <input
                      type="date"
                      value={state.examDate}
                      onChange={(e) =>
                        updateState((prev) => ({ ...prev, examDate: e.target.value }))
                      }
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs text-[var(--foreground)] outline-none focus:border-orange-500"
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    Hours/day:
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={state.dailyHours}
                      onChange={(e) =>
                        updateState((prev) => ({ ...prev, dailyHours: e.target.value }))
                      }
                      className="w-16 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs text-[var(--foreground)] outline-none tabular-nums focus:border-orange-500"
                    />
                  </label>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-7">
                {days.map((d) => {
                  const count = state.tasks.filter((t) => t.date === d).length;
                  const doneCount = state.tasks.filter((t) => t.date === d && t.done).length;
                  const active = d === selectedDay;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedDay(d)}
                      className={`rounded-lg border p-3 text-left transition ${
                        active
                          ? "border-orange-500/60 bg-orange-500/12"
                          : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"
                      }`}
                    >
                      <p className={`text-[10px] font-medium ${active ? "text-orange-600 dark:text-orange-400" : "text-[var(--muted)]"}`}>
                        {shortDay(d)}
                      </p>
                      <p className="mt-1 text-sm font-semibold tabular-nums">
                        {new Date(d + "T00:00:00").getDate()}
                      </p>
                      <p className="mt-2 text-[10px] tabular-nums text-[var(--muted)]">
                        {count > 0 ? `${doneCount}/${count}` : "—"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Tasks for {dayLabel(selectedDay)}</h2>
                <button
                  type="button"
                  onClick={() => {
                    setNewTask((p) => ({ ...p, date: selectedDay }));
                    setShowAdd(true);
                  }}
                  className="text-xs font-medium text-orange-600 hover:text-orange-700 dark:text-orange-400 dark:hover:text-orange-300"
                >
                  + Add
                </button>
              </div>
              <div className="mt-4 space-y-2">
                {todayTasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] py-10 text-center">
                    <CalendarDays size={24} className="mx-auto text-[var(--muted)]" />
                    <p className="mt-2 text-sm text-[var(--muted)]">No tasks scheduled for this day.</p>
                  </div>
                ) : (
                  todayTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-3"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(t.id)}
                        className="text-orange-600 dark:text-orange-400"
                        aria-label={`Mark ${t.title} ${t.done ? "incomplete" : "complete"}`}
                      >
                        {t.done ? (
                          <CheckCircle2 size={18} />
                        ) : (
                          <Circle size={18} className="text-[var(--muted)]" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm ${t.done ? "text-[var(--muted)] line-through" : "text-[var(--foreground)]"}`}>
                          {t.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">
                          {t.subject} · {t.duration} · {t.type}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeTask(t.id)}
                        className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-600 dark:hover:text-red-400"
                        aria-label={`Delete ${t.title}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 h-fit">
            <h2 className="text-base font-semibold">Subjects</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">Organize tasks by book or subject.</p>
            <div className="mt-4 space-y-2">
              {state.subjects.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">No subjects added yet.</p>
              ) : (
                state.subjects.map((subject) => {
                  const st = state.tasks.filter((t) => t.subject === subject);
                  const done = st.filter((t) => t.done).length;
                  const pct = st.length ? Math.round((done / st.length) * 100) : 0;
                  return (
                    <div key={subject} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--foreground)]">{subject}</span>
                        <span className="tabular-nums text-[var(--muted)]">
                          {done}/{st.length}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                        <div
                          className="h-full rounded-full bg-orange-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-5 flex gap-2">
              <input
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addSubject();
                }}
                placeholder="Add a subject…"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={addSubject}
                className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-medium text-white hover:bg-orange-600"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      </div>

      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShowAdd(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Add study task</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                aria-label="Close add task modal"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--muted)]">Task</span>
                <input
                  value={newTask.title}
                  onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
                  placeholder="e.g. Revise Chapter 3"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--muted)]">Subject</span>
                  <select
                    value={newTask.subject}
                    onChange={(e) => setNewTask({ ...newTask, subject: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500"
                  >
                    <option value="General">General</option>
                    {state.subjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--muted)]">Type</span>
                  <select
                    value={newTask.type}
                    onChange={(e) => setNewTask({ ...newTask, type: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500"
                  >
                    <option>Study</option>
                    <option>Revision</option>
                    <option>Practice</option>
                    <option>Quiz</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--muted)]">Date</span>
                  <input
                    type="date"
                    value={newTask.date}
                    onChange={(e) => setNewTask({ ...newTask, date: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--muted)]">Duration</span>
                  <input
                    value={newTask.duration}
                    onChange={(e) => setNewTask({ ...newTask, duration: e.target.value })}
                    placeholder="1h"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={addTask}
                  className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-white hover:bg-orange-600"
                >
                  Save task
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  Cloud,
  Download,
  Flame,
  Globe,
  Monitor,
  Moon,
  Plus,
  Save,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
} from "lucide-react";
import { useTheme, type ThemeMode } from "@/context/ThemeContext";
import LanguagePreferencePanel from "@/components/language/LanguagePreferencePanel";
import {
  buildJsonExport,
  buildMarkdownNotesExport,
  clearAllLocalRecallReadData,
  triggerFileDownload,
} from "@/lib/data-export";
import {
  addReminder,
  computeReadingStreak,
  DEFAULT_LEARNING_PROFILE,
  deleteReminder,
  getTodayProgress,
  readLearningProfile,
  saveLearningProfile,
  toggleReminder,
  type ExplanationDifficulty,
  type LearningProfile,
  type ReminderType,
} from "@/lib/learning-profile";
import { getSupabaseStatus } from "@/lib/supabase/config";

function Toggle({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onChange}
      aria-pressed={on}
      aria-label={label}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${
        on ? "bg-orange-600" : "bg-white/15"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
          on ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState("Profile");
  const [profile, setProfile] = useState<LearningProfile>(DEFAULT_LEARNING_PROFILE);
  const [topicsDraft, setTopicsDraft] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>("unsupported");
  const [confirmClear, setConfirmClear] = useState(false);

  const [remTitle, setRemTitle] = useState("");
  const [remType, setRemType] = useState<ReminderType>("reading");
  const [remTime, setRemTime] = useState("19:00");

  const supabaseStatus = getSupabaseStatus();

  useEffect(() => {
    if (!confirmClear) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmClear(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmClear]);

  useEffect(() => {
    const loaded = readLearningProfile();
    const perm =
      typeof window !== "undefined" && "Notification" in window
        ? Notification.permission
        : "unsupported";
    queueMicrotask(() => {
      setProfile(loaded);
      setTopicsDraft(loaded.topics.join(", "));
      setNotifPerm(perm);
    });
  }, []);

  const flash = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2400);
  };

  const persistProfile = () => {
    const topics = Array.from(
      new Set(
        topicsDraft
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 20)
      )
    );
    const updated = saveLearningProfile({ ...profile, topics });
    setProfile(updated);
    flash("Learning profile saved.");
  };

  const requestNotifPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifPerm("unsupported");
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
      if (res === "granted") {
        new Notification("RecallRead AI", {
          body: "In-browser study notifications enabled.",
        });
      }
    } catch {
      flash("Could not request notification permission.");
    }
  };

  const today = getTodayProgress(profile);
  const streak = computeReadingStreak(profile);

  const tabs = [
    { name: "Profile", icon: BookOpen },
    { name: "Language", icon: Globe },
    { name: "Goals & Reminders", icon: Bell },
    { name: "Privacy & Cloud", icon: Shield },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-[1100px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-orange-400">
              <SlidersHorizontal size={14} /> PERSONALIZE YOUR WORKSPACE
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-[var(--foreground)]">
              Learning Profile &amp; Settings
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Saved locally in this browser. Used directly by RecallRead AI chat responses.
            </p>
          </div>
          <button
            type="button"
            onClick={persistProfile}
            className="flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-medium text-white hover:bg-orange-500"
          >
            <Save size={16} /> Save changes
          </button>
        </div>

        {savedNotice && (
          <div className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-200">
            {savedNotice}
          </div>
        )}

        <div className="mt-8 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-[var(--surface-elevated)] p-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-orange-700 text-base font-semibold text-white">
                {(profile.displayName || "G").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[var(--foreground)]">{profile.displayName}</p>
                <p className="truncate text-[11px] text-[var(--muted)] capitalize">
                  {profile.difficulty} level
                </p>
              </div>
            </div>
            <nav className="space-y-1">
              {tabs.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setTab(t.name)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                      tab === t.name
                        ? "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                        : "text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    <Icon size={16} />
                    {t.name}
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="space-y-5">
            {tab === "Profile" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5 dark:border-white/[0.08] dark:bg-[var(--surface)] sm:p-6">
                  <h2 className="text-base font-medium text-[var(--foreground)]">Appearance</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Choose Orange + White (Light), Black + Orange (Dark), or match your device setting.
                  </p>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "light", label: "Light", icon: Sun },
                        { id: "dark", label: "Dark", icon: Moon },
                        { id: "system", label: "System", icon: Monitor },
                      ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setTheme(opt.id);
                            flash(`Theme set to ${opt.label}.`);
                          }}
                          className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition ${
                            active
                              ? "border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400"
                              : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:bg-[var(--background)] dark:text-zinc-300 dark:hover:bg-white/[0.05]"
                          }`}
                        >
                          <Icon size={14} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                <h2 className="text-base font-medium text-[var(--foreground)]">My Learning Profile</h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  These settings tailor streaming AI explanations to how you learn best.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs text-[var(--muted)]">Display name</span>
                    <input
                      value={profile.displayName}
                      onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500/50"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs text-[var(--muted)]">Explanation difficulty</span>
                    <select
                      value={profile.difficulty}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          difficulty: e.target.value as ExplanationDifficulty,
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500/50"
                    >
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </label>
                </div>

                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs text-[var(--muted)]">
                    Current learning topics (comma-separated)
                  </span>
                  <input
                    value={topicsDraft}
                    onChange={(e) => setTopicsDraft(e.target.value)}
                    placeholder="Cryptography, Machine Learning, Java"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-orange-500/50"
                  />
                </label>

                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--surface-elevated)] p-4">
                    <div>
                      <p className="text-sm text-[var(--foreground)]">Simple explanations</p>
                      <p className="text-xs text-[var(--muted)]">Use plain language before technical jargon.</p>
                    </div>
                    <Toggle
                      label="Toggle simple explanations"
                      on={profile.simpleExplanations}
                      onChange={() =>
                        setProfile({ ...profile, simpleExplanations: !profile.simpleExplanations })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--surface-elevated)] p-4">
                    <div>
                      <p className="text-sm text-[var(--foreground)]">Include concrete examples</p>
                      <p className="text-xs text-[var(--muted)]">Ask AI to pair concepts with practical examples.</p>
                    </div>
                    <Toggle
                      label="Toggle examples"
                      on={profile.includeExamples}
                      onChange={() =>
                        setProfile({ ...profile, includeExamples: !profile.includeExamples })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--surface-elevated)] p-4">
                    <div>
                      <p className="text-sm text-[var(--foreground)]">Step-by-step explanations</p>
                      <p className="text-xs text-[var(--muted)]">Break complex topics into ordered steps.</p>
                    </div>
                    <Toggle
                      label="Toggle step-by-step"
                      on={profile.stepByStep}
                      onChange={() => setProfile({ ...profile, stepByStep: !profile.stepByStep })}
                    />
                  </div>
                </div>
              </div>
              </div>
            )}

            {tab === "Language" && <LanguagePreferencePanel />}

            {tab === "Goals & Reminders" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-medium text-[var(--foreground)]">Daily Reading Goals</h2>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Automatically tracked when you read pages in the PDF Reader.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                      <Flame size={14} /> {streak} day streak
                    </div>
                  </div>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-[var(--muted)]">
                        Daily pages goal (today: {today.pages} pages)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={profile.dailyPagesGoal}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            dailyPagesGoal: Math.max(1, Number(e.target.value) || 15),
                          })
                        }
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm text-[var(--foreground)]"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-[var(--muted)]">Daily minutes goal</span>
                      <input
                        type="number"
                        min={5}
                        max={480}
                        value={profile.dailyMinutesGoal}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            dailyMinutesGoal: Math.max(5, Number(e.target.value) || 30),
                          })
                        }
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm text-[var(--foreground)]"
                      />
                    </label>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-orange-500 transition-[width]"
                      style={{
                        width: `${Math.min(100, Math.round((today.pages / Math.max(1, profile.dailyPagesGoal)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-medium text-[var(--foreground)]">Reading &amp; Revision Reminders</h2>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Browser notification permission: <strong className="text-[var(--foreground)]">{notifPerm}</strong>. Closed-tab push notifications require backend scheduling (Supabase/cron).
                      </p>
                    </div>
                    {notifPerm !== "granted" && notifPerm !== "unsupported" && (
                      <button
                        type="button"
                        onClick={() => void requestNotifPermission()}
                        className="rounded-xl border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-medium text-orange-700 dark:text-orange-200 hover:bg-orange-500/25"
                      >
                        Enable browser notifications
                      </button>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={remTitle}
                      onChange={(e) => setRemTitle(e.target.value)}
                      placeholder="Reminder title..."
                      className="min-w-[160px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)]"
                    />
                    <select
                      value={remType}
                      onChange={(e) => setRemType(e.target.value as ReminderType)}
                      className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)]"
                    >
                      <option value="reading">Daily reading</option>
                      <option value="unfinished_book">Unfinished book</option>
                      <option value="flashcards">Flashcard revision</option>
                      <option value="quiz">Quiz revision</option>
                      <option value="goal">Daily goal</option>
                      <option value="custom">Custom</option>
                    </select>
                    <input
                      type="time"
                      value={remTime}
                      onChange={(e) => setRemTime(e.target.value)}
                      className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const updated = addReminder({
                          title: remTitle || "Daily reading session",
                          type: remType,
                          time: remTime,
                          enabled: true,
                        });
                        setProfile(updated);
                        setRemTitle("");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3 py-2 text-xs font-medium text-white hover:bg-orange-500"
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>

                  {profile.reminders.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {profile.reminders.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-elevated)] px-4 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--foreground)]">{r.title}</p>
                            <p className="text-[11px] text-[var(--muted)]">
                              {r.type.replace("_", " ")} · {r.time}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Toggle
                              label={`Toggle reminder ${r.title}`}
                              on={r.enabled}
                              onChange={() => setProfile(toggleReminder(r.id))}
                            />
                            <button
                              type="button"
                              onClick={() => setProfile(deleteReminder(r.id))}
                              className="rounded p-1 text-[var(--muted)] hover:text-red-300"
                              aria-label={`Delete reminder ${r.title}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "Privacy & Cloud" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                    <Cloud size={16} className="text-orange-400" />
                    Supabase Cloud Sync &amp; Accounts
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                    {supabaseStatus.message}
                  </p>
                  {!supabaseStatus.configured ? (
                    <div className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-800 dark:text-amber-200">
                      Status: <strong>Supabase Configuration Required</strong>. Configure{" "}
                      <code>{supabaseStatus.missingEnvVars.join(", ")}</code> and apply the draft SQL migrations in <code>supabase/migrations/</code>.
                    </div>
                  ) : (
                    <div className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-[11px] leading-5 text-emerald-700 dark:text-emerald-200">
                      Status: <strong>Supabase Env Configured</strong>. Migrations <code>0001</code>–<code>0006</code> power accounts, library, learning tools, and private PDF storage with automatic background sync.
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                  <h2 className="text-base font-medium text-[var(--foreground)]">Privacy &amp; Data Export</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Export all local conversations, library metadata, notes, highlights, flashcards, and quiz attempts anytime.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        triggerFileDownload(
                          `recallread-backup-${new Date().toISOString().slice(0, 10)}.json`,
                          JSON.stringify(buildJsonExport(), null, 2),
                          "application/json"
                        );
                        flash("Downloaded JSON backup.");
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
                    >
                      <Download size={14} /> Export All Data (JSON)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerFileDownload(
                          `recallread-notes-${new Date().toISOString().slice(0, 10)}.md`,
                          buildMarkdownNotesExport(),
                          "text/markdown"
                        );
                        flash("Downloaded Markdown notes export.");
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
                    >
                      <Download size={14} /> Export Notes &amp; Highlights (Markdown)
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-5 sm:p-6">
                  <h2 className="text-base font-medium text-red-700 dark:text-red-300">Danger Zone</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Clears all local RecallRead AI data (conversations, library books/images in IndexedDB, notes, highlights, flashcards, quizzes, and profile) from this browser only.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="mt-4 rounded-xl border border-red-500/30 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-500/10"
                  >
                    Clear local browser data
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {confirmClear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmClear(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-[var(--foreground)]">Clear all local data?</h2>
            <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
              This permanently removes your local books, images, conversations, notes, highlights, flashcards, quizzes, and preferences from this browser. Export a backup first if needed.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void clearAllLocalRecallReadData().then(() => {
                    setConfirmClear(false);
                    window.location.reload();
                  });
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500"
              >
                Clear Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  Cloud,
  Download,
  Flame,
  Globe,
  Plus,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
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
        on ? "bg-violet-600" : "bg-white/15"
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
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1100px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400">
              <SlidersHorizontal size={14} /> PERSONALIZE YOUR WORKSPACE
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">
              Learning Profile &amp; Settings
            </h1>
            <p className="mt-2 text-sm text-gray-500">
              Saved locally in this browser. Used directly by RecallRead AI chat responses.
            </p>
          </div>
          <button
            type="button"
            onClick={persistProfile}
            className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium text-white hover:bg-violet-500"
          >
            <Save size={16} /> Save changes
          </button>
        </div>

        {savedNotice && (
          <div className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {savedNotice}
          </div>
        )}

        <div className="mt-8 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-white/[0.07] bg-[#121620] p-3">
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.03] p-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-base font-semibold text-white">
                {(profile.displayName || "G").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{profile.displayName}</p>
                <p className="truncate text-[11px] text-gray-500 capitalize">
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
                        ? "bg-violet-500/15 text-violet-300"
                        : "text-gray-400 hover:bg-white/[0.04] hover:text-white"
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
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                <h2 className="text-base font-medium text-white">My Learning Profile</h2>
                <p className="mt-1 text-xs text-gray-500">
                  These settings tailor streaming AI explanations to how you learn best.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs text-gray-400">Display name</span>
                    <input
                      value={profile.displayName}
                      onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-2.5 text-sm text-white outline-none focus:border-violet-500/50"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs text-gray-400">Explanation difficulty</span>
                    <select
                      value={profile.difficulty}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          difficulty: e.target.value as ExplanationDifficulty,
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-2.5 text-sm text-white outline-none focus:border-violet-500/50"
                    >
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </label>
                </div>

                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs text-gray-400">
                    Current learning topics (comma-separated)
                  </span>
                  <input
                    value={topicsDraft}
                    onChange={(e) => setTopicsDraft(e.target.value)}
                    placeholder="Cryptography, Machine Learning, Java"
                    className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-2.5 text-sm text-white outline-none focus:border-violet-500/50"
                  />
                </label>

                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4">
                    <div>
                      <p className="text-sm text-white">Simple explanations</p>
                      <p className="text-xs text-gray-500">Use plain language before technical jargon.</p>
                    </div>
                    <Toggle
                      label="Toggle simple explanations"
                      on={profile.simpleExplanations}
                      onChange={() =>
                        setProfile({ ...profile, simpleExplanations: !profile.simpleExplanations })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4">
                    <div>
                      <p className="text-sm text-white">Include concrete examples</p>
                      <p className="text-xs text-gray-500">Ask AI to pair concepts with practical examples.</p>
                    </div>
                    <Toggle
                      label="Toggle examples"
                      on={profile.includeExamples}
                      onChange={() =>
                        setProfile({ ...profile, includeExamples: !profile.includeExamples })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4">
                    <div>
                      <p className="text-sm text-white">Step-by-step explanations</p>
                      <p className="text-xs text-gray-500">Break complex topics into ordered steps.</p>
                    </div>
                    <Toggle
                      label="Toggle step-by-step"
                      on={profile.stepByStep}
                      onChange={() => setProfile({ ...profile, stepByStep: !profile.stepByStep })}
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === "Language" && <LanguagePreferencePanel />}

            {tab === "Goals & Reminders" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-medium text-white">Daily Reading Goals</h2>
                      <p className="mt-1 text-xs text-gray-500">
                        Automatically tracked when you read pages in the PDF Reader.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200">
                      <Flame size={14} /> {streak} day streak
                    </div>
                  </div>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-gray-400">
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
                        className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-2.5 text-sm text-white"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-gray-400">Daily minutes goal</span>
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
                        className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-2.5 text-sm text-white"
                      />
                    </label>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-violet-500 transition-[width]"
                      style={{
                        width: `${Math.min(100, Math.round((today.pages / Math.max(1, profile.dailyPagesGoal)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-medium text-white">Reading &amp; Revision Reminders</h2>
                      <p className="mt-1 text-xs text-gray-500">
                        Browser notification permission: <strong className="text-gray-200">{notifPerm}</strong>. Closed-tab push notifications require backend scheduling (Supabase/cron).
                      </p>
                    </div>
                    {notifPerm !== "granted" && notifPerm !== "unsupported" && (
                      <button
                        type="button"
                        onClick={() => void requestNotifPermission()}
                        className="rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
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
                      className="min-w-[160px] flex-1 rounded-xl border border-white/10 bg-[#0f131b] px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={remType}
                      onChange={(e) => setRemType(e.target.value as ReminderType)}
                      className="rounded-xl border border-white/10 bg-[#0f131b] px-3 py-2 text-xs text-white"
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
                      className="rounded-xl border border-white/10 bg-[#0f131b] px-3 py-2 text-xs text-white"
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
                      className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>

                  {profile.reminders.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {profile.reminders.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-4 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">{r.title}</p>
                            <p className="text-[11px] text-gray-500">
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
                              className="rounded p-1 text-gray-500 hover:text-red-300"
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
                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <Cloud size={16} className="text-violet-400" />
                    Supabase Cloud Sync &amp; Accounts
                  </div>
                  <p className="mt-2 text-xs leading-5 text-gray-400">
                    {supabaseStatus.message}
                  </p>
                  {!supabaseStatus.configured ? (
                    <div className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-200">
                      Status: <strong>Local Guest Mode Active</strong>. To enable Email/Password Auth, private cloud storage, and multi-device sync, configure{" "}
                      <code>{supabaseStatus.missingEnvVars.join(", ")}</code> and apply the draft SQL migrations in <code>supabase/migrations/</code>.
                    </div>
                  ) : (
                    <div className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-[11px] leading-5 text-emerald-200">
                      Status: <strong>Supabase Env Configured</strong>. Apply SQL drafts <code>0001</code>–<code>0005</code> in your Supabase SQL Editor before enabling live cloud sync. Google OAuth remains disabled until OAuth credentials are configured in the Supabase Dashboard.
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <h2 className="text-base font-medium text-white">Privacy &amp; Data Export</h2>
                  <p className="mt-1 text-xs text-gray-500">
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
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs text-gray-200 hover:bg-white/5"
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
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs text-gray-200 hover:bg-white/5"
                    >
                      <Download size={14} /> Export Notes &amp; Highlights (Markdown)
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-5 sm:p-6">
                  <h2 className="text-base font-medium text-red-300">Danger Zone</h2>
                  <p className="mt-1 text-xs text-gray-400">
                    Clears all local RecallRead AI data (conversations, library books/images in IndexedDB, notes, highlights, flashcards, quizzes, and profile) from this browser only.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="mt-4 rounded-xl border border-red-500/30 px-4 py-2.5 text-xs font-medium text-red-300 hover:bg-red-500/10"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#121620] p-5 shadow-2xl">
            <h2 className="text-base font-semibold text-white">Clear all local data?</h2>
            <p className="mt-2 text-xs leading-5 text-gray-400">
              This permanently removes your local books, images, conversations, notes, highlights, flashcards, quizzes, and preferences from this browser. Export a backup first if needed.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-gray-300 hover:bg-white/5"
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

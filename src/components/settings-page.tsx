"use client";

import { useState } from "react";
import { Bell, Palette, Shield, BookOpen, Save, Moon, Sun, Monitor, SlidersHorizontal, Globe } from "lucide-react";
import LanguagePreferencePanel from "@/components/language/LanguagePreferencePanel";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel, getStyleLabel } from "@/lib/languages";

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button onClick={onChange} aria-pressed={on} className={`relative h-6 w-11 rounded-full transition ${on ? "bg-violet-600" : "bg-white/15"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState("Profile");
  const [name, setName] = useState("Bittu");
  const [email, setEmail] = useState("bittu@example.com");
  const [goal, setGoal] = useState("Prepare for semester exams and build strong ML fundamentals.");
  const [theme, setTheme] = useState("Dark");
  const [answerMode, setAnswerMode] = useState("My Resources Only");
  const [saved, setSaved] = useState(false);
  const [prefs, setPrefs] = useState({
    studyReminders: true,
    revisionDue: true,
    quizResults: true,
    weeklySummary: false,
    emailNotifs: false,
    autoSaveNotes: true,
    showSources: true,
    reduceMotion: false,
    highContrast: false,
    compactMode: false,
  });

  const langSummary = (() => {
    const p = getLanguagePreferences();
    return `${getLanguageLabel(p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage)} · ${getStyleLabel(p.explanationStyle)}`;
  })();

  const tabs = [
    { name: "Profile", icon: BookOpen },
    { name: "Language", icon: Globe },
    { name: "Learning", icon: SlidersHorizontal },
    { name: "Appearance", icon: Palette },
    { name: "Notifications", icon: Bell },
    { name: "Privacy", icon: Shield },
  ];

  const save = () => { setSaved(true); setTimeout(() => setSaved(false), 1800); };
  const setP = (k: keyof typeof prefs) => setPrefs((p) => ({ ...p, [k]: !p[k] }));

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1100px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><SlidersHorizontal size={14} /> PERSONALIZE YOUR WORKSPACE</div>
            <h1 className="text-3xl font-semibold tracking-tight">Settings & Profile</h1>
            <p className="mt-2 text-sm text-gray-500">Manage your account, learning preferences, and workspace behavior.</p>
          </div>
          <button onClick={save} className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500"><Save size={16} /> {saved ? "Saved" : "Save changes"}</button>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-white/[0.07] bg-[#121620] p-3">
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.03] p-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-base font-semibold">{name.charAt(0).toUpperCase() || "U"}</div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{name || "User"}</p>
                <p className="truncate text-[11px] text-gray-500">Personal workspace</p>
              </div>
            </div>
            <nav className="space-y-1">
              {tabs.map((t) => { const Icon = t.icon; return (
                <button key={t.name} onClick={() => setTab(t.name)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${tab === t.name ? "bg-violet-500/15 text-violet-300" : "text-gray-400 hover:bg-white/[0.04] hover:text-white"}`}>
                  <Icon size={16} />{t.name}
                </button>
              ); })}
            </nav>
          </aside>

          <div className="space-y-5">
            {tab === "Profile" && (
              <>
                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <h2 className="text-base font-medium">Profile information</h2>
                  <p className="mt-1 text-xs text-gray-500">Your personal details used across RecallRead AI.</p>
                  <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-center">
                    <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-700 text-2xl font-semibold">{name.charAt(0).toUpperCase() || "U"}</div>
                    <div>
                      <p className="text-sm font-medium">Profile avatar</p>
                      <p className="mt-1 text-xs text-gray-500">Avatar is generated from your name in this prototype.</p>
                      <button className="mt-3 rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/5">Change avatar (coming soon)</button>
                    </div>
                  </div>
                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    <label className="block"><span className="mb-2 block text-xs text-gray-400">Display name</span><input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50" /></label>
                    <label className="block"><span className="mb-2 block text-xs text-gray-400">Email address</span><input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50" /></label>
                  </div>
                  <label className="mt-4 block"><span className="mb-2 block text-xs text-gray-400">Learning goal</span><textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={3} className="w-full resize-none rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50" /></label>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <h2 className="text-base font-medium">Account</h2>
                  <p className="mt-1 text-xs text-gray-500">Account actions (demo).</p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5">Change password</button>
                    <button className="rounded-xl border border-red-500/30 px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/10">Sign out</button>
                  </div>
                </div>
              </>
            )}

            {tab === "Language" && (
              <div className="space-y-5">
                <LanguagePreferencePanel />
                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <h2 className="text-base font-medium">Where your language preferences apply</h2>
                  <p className="mt-1 text-xs text-gray-500">These preferences are used across RecallRead AI (demo frontend wiring).</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {["Main Chat","Book Reader","Selected-text explanations","Study Planner","Notes","Flashcards","Quizzes","Smart Revision","Progress & Analytics"].map((x) => (
                      <span key={x} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] text-gray-300">{x}</span>
                    ))}
                  </div>
                  <p className="mt-4 text-xs text-gray-500">Current: <span className="text-gray-200">{langSummary}</span>. Per-chat overrides can be set in Chat without changing global settings.</p>
                </div>
              </div>
            )}

            {tab === "Learning" && (
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                <h2 className="text-base font-medium">Learning preferences</h2>
                <p className="mt-1 text-xs text-gray-500">Control how RecallRead AI helps you learn.</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <label className="block"><span className="mb-2 block text-xs text-gray-400">Default answer mode</span>
                    <select value={answerMode} onChange={(e) => setAnswerMode(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none"><option>My Resources Only</option><option>My Resources + Web</option></select></label>
                  <label className="block"><span className="mb-2 block text-xs text-gray-400">Daily study goal</span>
                    <select className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none"><option>1 hour / day</option><option>2 hours / day</option><option>3 hours / day</option><option>Custom</option></select></label>
                </div>
                <div className="mt-4 rounded-xl border border-violet-500/15 bg-violet-500/[0.05] p-4">
                  <p className="text-sm text-violet-200">Language & explanation style</p>
                  <p className="mt-1 text-xs text-gray-400">Managed in the <button onClick={() => setTab("Language")} className="text-violet-300 underline underline-offset-2">Language</button> tab so the same preferences apply across Chat, Book Reader, Notes, Quizzes, and more.</p>
                </div>
                <div className="mt-6 space-y-4">
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4"><div><p className="text-sm">Show sources in answers</p><p className="mt-1 text-xs text-gray-500">Display which resource an answer came from.</p></div><Toggle on={prefs.showSources} onChange={() => setP("showSources")} /></div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4"><div><p className="text-sm">Autosave notes</p><p className="mt-1 text-xs text-gray-500">Automatically save note edits while typing.</p></div><Toggle on={prefs.autoSaveNotes} onChange={() => setP("autoSaveNotes")} /></div>
                </div>
              </div>
            )}

            {tab === "Appearance" && (
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                <h2 className="text-base font-medium">Appearance</h2>
                <p className="mt-1 text-xs text-gray-500">Choose how RecallRead AI looks.</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  {[{ name: "Dark", icon: Moon }, { name: "Light", icon: Sun }, { name: "System", icon: Monitor }].map((t) => { const Icon = t.icon; return (
                    <button key={t.name} onClick={() => setTheme(t.name)} className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${theme === t.name ? "border-violet-500/50 bg-violet-500/10 text-violet-200" : "border-white/10 bg-white/[0.03] text-gray-300 hover:bg-white/[0.05]"}`}>
                      <Icon size={18} /><span className="text-sm font-medium">{t.name}</span>
                    </button>
                  ); })}
                </div>
                <p className="mt-4 text-xs text-gray-500">Theme selection is saved as a preference (visual switching will be applied in a later step).</p>
                <div className="mt-6 space-y-4">
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4"><div><p className="text-sm">Compact mode</p><p className="mt-1 text-xs text-gray-500">Reduce spacing to fit more content on screen.</p></div><Toggle on={prefs.compactMode} onChange={() => setP("compactMode")} /></div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4"><div><p className="text-sm">Reduce motion</p><p className="mt-1 text-xs text-gray-500">Minimize animations and transitions.</p></div><Toggle on={prefs.reduceMotion} onChange={() => setP("reduceMotion")} /></div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4"><div><p className="text-sm">High contrast</p><p className="mt-1 text-xs text-gray-500">Increase contrast for better readability.</p></div><Toggle on={prefs.highContrast} onChange={() => setP("highContrast")} /></div>
                </div>
              </div>
            )}

            {tab === "Notifications" && (
              <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                <h2 className="text-base font-medium">Notifications</h2>
                <p className="mt-1 text-xs text-gray-500">Choose what you want to be reminded about.</p>
                <div className="mt-6 space-y-4">
                  {([
                    ["studyReminders", "Study reminders", "Daily reminders to follow your study plan."],
                    ["revisionDue", "Revision due alerts", "Get notified when flashcards or topics are due."],
                    ["quizResults", "Quiz results", "Show a summary when you complete a quiz."],
                    ["weeklySummary", "Weekly progress summary", "A weekly report of your learning activity."],
                    ["emailNotifs", "Email notifications", "Receive important updates by email."],
                  ] as [keyof typeof prefs, string, string][]).map(([k, label, desc]) => (
                    <div key={k} className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.03] p-4"><div><p className="text-sm">{label}</p><p className="mt-1 text-xs text-gray-500">{desc}</p></div><Toggle on={prefs[k]} onChange={() => setP(k)} /></div>
                  ))}
                </div>
              </div>
            )}

            {tab === "Privacy" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
                  <h2 className="text-base font-medium">Privacy & data</h2>
                  <p className="mt-1 text-xs text-gray-500">Control your data in this prototype.</p>
                  <div className="mt-5 space-y-3 text-sm text-gray-400">
                    <div className="rounded-xl bg-white/[0.03] p-4"><p className="font-medium text-gray-200">Your resources</p><p className="mt-1 text-xs text-gray-500">Uploaded resources and notes are stored locally in this demo session (no backend connected).</p></div>
                    <div className="rounded-xl bg-white/[0.03] p-4"><p className="font-medium text-gray-200">AI responses</p><p className="mt-1 text-xs text-gray-500">AI answers are demo responses for now. Real Sarvam AI integration will be added later.</p></div>
                  </div>
                </div>
                <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-5 sm:p-6">
                  <h2 className="text-base font-medium text-red-300">Data management</h2>
                  <p className="mt-1 text-xs text-gray-500">Demo actions. No real account data is deleted.</p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/5">Export my data</button>
                    <button className="rounded-xl border border-red-500/30 px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/10">Clear local demo data</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

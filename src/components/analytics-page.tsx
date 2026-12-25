"use client";

import { BarChart3, Clock3, BookOpen, FileText, Brain, Flame, Target, TrendingUp, CalendarDays, CheckCircle2 } from "lucide-react";
import { analyticsSeed } from "@/lib/mock-data";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";

export default function AnalyticsPage() {
  const maxHours = Math.max(...analyticsSeed.weekly.map((d) => d.hours), 1);
  const maxQuiz = 100;
  const prefs = getLanguagePreferences();
  const lang = prefs.responseLanguage === "same_as_input" ? prefs.primaryLanguage : prefs.responseLanguage;

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1300px] px-5 py-8 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><BarChart3 size={14} /> TRACK YOUR LEARNING</div>
            <h1 className="text-3xl font-semibold tracking-tight">Progress & Analytics</h1>
            <p className="mt-2 text-sm text-gray-500">See how your learning is progressing over time (demo data).</p>
          <p className="mt-2 text-[11px] text-violet-300/80">Insight language preference: {getLanguageLabel(lang)} (demo). AI-generated insights would follow this preference; charts/numbers remain the same.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#121620] px-4 py-2 text-xs text-gray-400">Last 7 days</div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: analyticsSeed.stats[0].label, value: analyticsSeed.stats[0].value, change: analyticsSeed.stats[0].change, icon: Clock3 },
            { label: analyticsSeed.stats[1].label, value: analyticsSeed.stats[1].value, change: analyticsSeed.stats[1].change, icon: BookOpen },
            { label: analyticsSeed.stats[2].label, value: analyticsSeed.stats[2].value, change: analyticsSeed.stats[2].change, icon: FileText },
            { label: analyticsSeed.stats[3].label, value: analyticsSeed.stats[3].value, change: analyticsSeed.stats[3].change, icon: Brain },
          ].map((s) => { const Icon = s.icon; return (
            <div key={s.label} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
              <div className="flex items-center justify-between"><span className="text-xs text-gray-500">{s.label}</span><Icon size={17} className="text-violet-400" /></div>
              <p className="mt-3 text-2xl font-semibold">{s.value}</p>
              <p className="mt-1 text-[11px] text-emerald-400/90">{s.change}</p>
            </div>
          ); })}
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div><h2 className="text-base font-medium">Weekly study activity</h2><p className="mt-1 text-xs text-gray-500">Hours studied per day</p></div>
              <div className="flex items-center gap-2 text-xs text-gray-400"><span className="h-2 w-2 rounded-full bg-violet-500" /> Study hours</div>
            </div>
            <div className="mt-8 flex h-56 items-end gap-3 sm:gap-5">
              {analyticsSeed.weekly.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-2">
                  <span className="text-[10px] text-gray-500">{d.hours}h</span>
                  <div className="flex w-full flex-1 items-end rounded-t-md bg-white/[0.03]">
                    <div className="w-full rounded-t-md bg-gradient-to-t from-violet-600 to-violet-400" style={{ height: `${(d.hours / maxHours) * 100}%` }} />
                  </div>
                  <span className="text-[11px] text-gray-500">{d.day}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
            <h2 className="text-base font-medium">Subject-wise progress</h2>
            <p className="mt-1 text-xs text-gray-500">How much you&apos;ve covered per subject.</p>
            <div className="mt-6 space-y-5">
              {analyticsSeed.subjects.map((s) => (
                <div key={s.name}>
                  <div className="mb-2 flex items-center justify-between text-sm"><span className="text-gray-300">{s.name}</span><span className="text-xs text-gray-500">{s.progress}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.progress}%` }} /></div>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-xl bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 text-sm text-gray-200"><Target size={15} className="text-violet-400" /> Weekly goal</div>
              <p className="mt-2 text-xs text-gray-500">12 / 15 hours completed this week.</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full w-[80%] rounded-full bg-emerald-500" /></div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
            <h2 className="text-base font-medium">Quiz performance</h2>
            <p className="mt-1 text-xs text-gray-500">Recent quiz scores.</p>
            <div className="mt-6 space-y-4">
              {analyticsSeed.quizzes.map((q) => (
                <div key={q.name}>
                  <div className="mb-1.5 flex justify-between text-xs"><span className="text-gray-400">{q.name}</span><span className="text-gray-300">{q.score}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${q.score >= 75 ? "bg-emerald-500" : q.score >= 60 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${(q.score / maxQuiz) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
            <h2 className="text-base font-medium">Learning insights</h2>
            <p className="mt-1 text-xs text-gray-500">Strengths and areas to improve.</p>
            <div className="mt-5 space-y-3">
              <div className="rounded-xl bg-emerald-500/[0.08] p-4">
                <div className="flex items-center gap-2 text-sm text-emerald-300"><TrendingUp size={15} /> Strength</div>
                <p className="mt-2 text-xs leading-6 text-gray-400">Data Structures is your strongest area (81% progress, strong quiz scores).</p>
              </div>
              <div className="rounded-xl bg-amber-500/[0.08] p-4">
                <div className="flex items-center gap-2 text-sm text-amber-300"><Target size={15} /> Needs attention</div>
                <p className="mt-2 text-xs leading-6 text-gray-400">AI Notes coverage is low (35%). Plan two short sessions this week.</p>
              </div>
              <div className="rounded-xl bg-violet-500/[0.08] p-4">
                <div className="flex items-center gap-2 text-sm text-violet-300"><Flame size={15} /> Consistency</div>
                <p className="mt-2 text-xs leading-6 text-gray-400">You studied 6 of the last 7 days. Keep the streak going.</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 sm:p-6">
            <h2 className="text-base font-medium">Recent activity</h2>
            <p className="mt-1 text-xs text-gray-500">What you&apos;ve been working on.</p>
            <div className="mt-5 space-y-4">
              {analyticsSeed.activity.map((a, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.04] text-violet-300"><CheckCircle2 size={13} /></div>
                  <div className="min-w-0"><p className="text-sm text-gray-300">{a.text}</p><p className="mt-0.5 text-[11px] text-gray-600">{a.time}</p></div>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
              <div className="flex items-center gap-2 text-sm text-gray-200"><CalendarDays size={15} className="text-violet-400" /> Study streak</div>
              <p className="mt-2 text-2xl font-semibold">4 days</p>
              <p className="mt-1 text-xs text-gray-500">Your best this month: 6 days</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

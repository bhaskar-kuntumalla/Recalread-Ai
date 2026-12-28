"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/brand/Logo";
import {
  BookOpen,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  Target,
  BookMarked,
  FlaskConical,
  Briefcase,
  Sparkles,
  Brain,
  CalendarCheck,
  Clock3,
  Library,
  FileText,
  Files,
  Languages,
} from "lucide-react";
import LanguageSelector from "@/components/language/LanguageSelector";
import ExplanationStyleSelector from "@/components/language/ExplanationStyleSelector";
import { getLanguagePreferences, setLanguagePreferences } from "@/lib/language-preferences";
import { ALL_LANGUAGES, MIXED_LANGUAGES, type ExplanationStyle } from "@/lib/languages";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const purposeOptions = [
  { id: "academic", label: "Academic learning", icon: GraduationCap },
  { id: "exam", label: "Competitive exam preparation", icon: Target },
  { id: "reading", label: "Personal reading", icon: BookMarked },
  { id: "research", label: "Research", icon: FlaskConical },
  { id: "professional", label: "Professional learning", icon: Briefcase },
];

const goalOptions = [
  { id: "understand", label: "Understand concepts better", icon: Brain },
  { id: "remember", label: "Remember information longer", icon: Sparkles },
  { id: "exams", label: "Prepare for exams", icon: CalendarCheck },
  { id: "habits", label: "Improve reading habits", icon: Clock3 },
  { id: "organize", label: "Organize study materials", icon: Library },
];

const contentOptions = [
  { id: "books", label: "Books", icon: BookOpen },
  { id: "pdfs", label: "PDFs and documents", icon: FileText },
  { id: "notes", label: "Academic notes", icon: BookMarked },
  { id: "papers", label: "Research papers", icon: FlaskConical },
  { id: "multiple", label: "Multiple resources", icon: Files },
];

const timeOptions = ["30 minutes", "1–2 hours", "2–3 hours", "More than 3 hours"];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("there");
  const [saving, setSaving] = useState(false);
  const [purpose, setPurpose] = useState("academic");
  const [goals, setGoals] = useState<string[]>(["understand", "remember"]);
  const [contentTypes, setContentTypes] = useState<string[]>(["books", "pdfs"]);
  const [dailyTime, setDailyTime] = useState("1–2 hours");
  const [primaryLanguage, setPrimaryLanguage] = useState(() => (typeof window === "undefined" ? "en" : getLanguagePreferences().primaryLanguage));
  const [responseLanguage, setResponseLanguage] = useState(() => (typeof window === "undefined" ? "same_as_input" : getLanguagePreferences().responseLanguage));
  const [scriptPreference, setScriptPreference] = useState<"native" | "roman">(() => (typeof window === "undefined" ? "native" : getLanguagePreferences().scriptPreference));
  const [explanationStyle, setExplanationStyle] = useState<ExplanationStyle>(() => (typeof window === "undefined" ? "simple" : getLanguagePreferences().explanationStyle));
  const [mixedLanguageMode, setMixedLanguageMode] = useState(() => (typeof window === "undefined" ? true : getLanguagePreferences().mixedLanguageMode));

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      router.replace("/login");
      return;
    }
    void supabase.auth.getUser().then(({ data }) => {
      const user = data.user;
      if (!user) {
        router.replace("/login");
        return;
      }
      const meta = user.user_metadata as Record<string, unknown> | undefined;
      if (meta?.onboarded === true) {
        router.replace("/dashboard");
        return;
      }
      const rawName =
        (typeof meta?.full_name === "string" && meta.full_name) ||
        (typeof meta?.name === "string" && meta.name) ||
        user.email?.split("@")[0] ||
        "there";
      setName(rawName.split(" ")[0] || "there");
    });
  }, [router]);

  const total = 7;
  const progress = ((step + 1) / total) * 100;

  const toggle = (list: string[], value: string, set: (v: string[]) => void) => {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const next = () => setStep((s) => Math.min(total - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));

  const finish = async () => {
    if (saving) return;
    setSaving(true);
    setLanguagePreferences({
      primaryLanguage,
      responseLanguage,
      scriptPreference,
      explanationStyle,
      mixedLanguageMode,
      autoDetectEnabled: true,
      inputLanguage: "auto",
      voiceLanguage: primaryLanguage,
    });
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;
      const dailyMinutesGoal =
        dailyTime === "30 minutes"
          ? 30
          : dailyTime === "1–2 hours"
            ? 90
            : dailyTime === "2–3 hours"
              ? 150
              : 180;
      const dailyPageGoal = Math.max(5, Math.round(dailyMinutesGoal / 3));
      const difficulty =
        purpose === "research" || purpose === "professional"
          ? "advanced"
          : purpose === "reading"
            ? "beginner"
            : "intermediate";

      if (user) {
        const displayName =
          (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) ||
          (typeof user.user_metadata?.name === "string" && user.user_metadata.name) ||
          user.email?.split("@")[0] ||
          null;
        await supabase.from("user_learning_profiles").upsert(
          {
            user_id: user.id,
            display_name: displayName,
            preferred_language: responseLanguage,
            auto_detect_enabled: true,
            difficulty,
            simple_explanations: explanationStyle === "simple",
            include_examples: true,
            step_by_step: explanationStyle === "step_by_step",
            explanation_styles: [explanationStyle],
            current_topics: goals,
            daily_page_goal: dailyPageGoal,
            daily_minutes_goal: dailyMinutesGoal,
          },
          { onConflict: "user_id" },
        );
      }

      await supabase.auth.updateUser({
        data: {
          purpose,
          goals,
          contentTypes,
          dailyTime,
          language: ALL_LANGUAGES.find((l) => l.id === primaryLanguage)?.label || "English",
          responseStyle: explanationStyle,
          primaryLanguage,
          inputLanguage: "auto",
          responseLanguage,
          scriptPreference,
          explanationStyle,
          mixedLanguageMode,
          voiceLanguage: primaryLanguage,
          autoDetectEnabled: true,
          onboarded: true,
        },
      });
    }
    router.replace("/dashboard");
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute left-1/2 top-[-100px] h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-orange-600/15 blur-[120px]" />
      </div>
      <div className="relative mx-auto flex min-h-screen max-w-4xl flex-col px-5 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center">
            <Logo variant="symbol" size="md" />
          </Link>
          <button onClick={finish} className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">
            Skip for now
          </button>
        </div>

        <div className="mt-8">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Step {step + 1} of {total}</span>
            <span>{Math.round(progress)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-orange-500 transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[720px] rounded-2xl border border-[var(--border)] bg-[var(--surface)]/90 p-6 shadow-2xl shadow-black/20 backdrop-blur sm:p-10">
            {step === 0 && (
              <div className="text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-600 shadow-lg shadow-orange-600/20">
                  <Sparkles size={30} />
                </div>
                <p className="mt-6 text-xs font-medium uppercase tracking-[2px] text-orange-400">Welcome</p>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Welcome to RecallRead AI, {name}.</h1>
                <p className="mx-auto mt-4 max-w-lg text-sm leading-7 text-[var(--muted)]">
                  Let&apos;s personalize your learning experience. It only takes a minute, and you can change these anytime.
                </p>
                <button
                  onClick={next}
                  className="mt-8 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-7 py-3.5 text-sm font-medium hover:bg-orange-500"
                >
                  Let&apos;s personalize <ArrowRight size={16} />
                </button>
              </div>
            )}

            {step === 1 && (
              <div>
                <p className="text-xs font-medium uppercase tracking-[2px] text-orange-400">Personalize</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight">What do you mainly want to use RecallRead AI for?</h2>
                <p className="mt-2 text-sm text-[var(--muted)]">This helps us tailor your workspace.</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {purposeOptions.map((o) => {
                    const Icon = o.icon;
                    const active = purpose === o.id;
                    return (
                      <button
                        key={o.id}
                        onClick={() => setPurpose(o.id)}
                        className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${active ? "border-orange-500/50 bg-orange-500/10" : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"}`}
                      >
                        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${active ? "bg-orange-500/20 text-orange-700 dark:text-orange-300" : "bg-[var(--surface-elevated)] text-[var(--muted)]"}`}>
                          <Icon size={18} />
                        </div>
                        <span className="text-sm font-medium">{o.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <p className="text-xs font-medium uppercase tracking-[2px] text-orange-400">Your goals</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight">What are your learning goals?</h2>
                <p className="mt-2 text-sm text-[var(--muted)]">Pick all that apply.</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {goalOptions.map((o) => {
                    const Icon = o.icon;
                    const active = goals.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        onClick={() => toggle(goals, o.id, setGoals)}
                        className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${active ? "border-orange-500/50 bg-orange-500/10" : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"}`}
                      >
                        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${active ? "bg-orange-500/20 text-orange-700 dark:text-orange-300" : "bg-[var(--surface-elevated)] text-[var(--muted)]"}`}>
                          <Icon size={18} />
                        </div>
                        <span className="text-sm font-medium">{o.label}</span>
                        {active && <CheckCircle2 size={16} className="ml-auto text-orange-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <p className="text-xs font-medium uppercase tracking-[2px] text-orange-400">Your content</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight">What kind of content do you learn from?</h2>
                <p className="mt-2 text-sm text-[var(--muted)]">Select the types you use most.</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {contentOptions.map((o) => {
                    const Icon = o.icon;
                    const active = contentTypes.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        onClick={() => toggle(contentTypes, o.id, setContentTypes)}
                        className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${active ? "border-orange-500/50 bg-orange-500/10" : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"}`}
                      >
                        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${active ? "bg-orange-500/20 text-orange-700 dark:text-orange-300" : "bg-[var(--surface-elevated)] text-[var(--muted)]"}`}>
                          <Icon size={18} />
                        </div>
                        <span className="text-sm font-medium">{o.label}</span>
                        {active && <CheckCircle2 size={16} className="ml-auto text-orange-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <p className="text-xs font-medium uppercase tracking-[2px] text-orange-400">Daily time</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight">How much time can you spend learning daily?</h2>
                <p className="mt-2 text-sm text-[var(--muted)]">We&apos;ll use this to suggest realistic plans.</p>
                <div className="mt-6 space-y-3">
                  {timeOptions.map((t) => {
                    const active = dailyTime === t;
                    return (
                      <button
                        key={t}
                        onClick={() => setDailyTime(t)}
                        className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${active ? "border-orange-500/50 bg-orange-500/10" : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"}`}
                      >
                        <span className="text-sm font-medium">{t}</span>
                        {active && <CheckCircle2 size={16} className="text-orange-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 5 && (
              <div>
                <p className="text-xs font-medium uppercase tracking-[2px] text-orange-400">Preferences</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight">Language and AI response style</h2>
                <p className="mt-2 text-sm text-[var(--muted)]">Choose how RecallRead AI should understand and explain. You can change this anytime in Settings.</p>
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <LanguageSelector label="Primary language" value={primaryLanguage} onChange={setPrimaryLanguage} />
                  <LanguageSelector label="Preferred response language" value={responseLanguage} onChange={setResponseLanguage} includeSameAsInput />
                  <div>
                    <p className="mb-2 flex items-center gap-2 text-xs text-[var(--muted)]"><Languages size={14} /> Script preference</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(["native", "roman"] as const).map((s) => (
                        <button key={s} onClick={() => setScriptPreference(s)} className={`rounded-xl border p-3 text-left text-sm transition ${scriptPreference === s ? "border-orange-500/50 bg-orange-500/10" : "border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]"}`}>
                          <span className="font-medium">{s === "native" ? "Native Script" : "Roman Script"}</span>
                          <span className="mt-1 block text-[11px] text-[var(--muted)]">{s === "native" ? "e.g. తెలుగు" : "e.g. Telugulo"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <ExplanationStyleSelector value={explanationStyle} onChange={setExplanationStyle} />
                </div>
                <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <div>
                    <p className="text-sm">Mixed language mode</p>
                    <p className="mt-1 text-xs text-[var(--muted)]">Mix your language with English and keep technical terms in English.</p>
                  </div>
                  <button onClick={() => setMixedLanguageMode((v) => !v)} aria-pressed={mixedLanguageMode} className={`relative h-6 w-11 shrink-0 rounded-full transition ${mixedLanguageMode ? "bg-orange-600" : "bg-white/15"}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${mixedLanguageMode ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </div>
                <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <p className="text-xs font-medium text-[var(--foreground)]/85">Preview</p>
                  <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
                    RecallRead AI will respond in <span className="text-[var(--foreground)]">{responseLanguage === "same_as_input" ? "the same language as your input" : (ALL_LANGUAGES.find((l) => l.id === responseLanguage)?.label || responseLanguage)}</span> with a <span className="text-[var(--foreground)]">{explanationStyle.replace(/_/g, " ")}</span> style. {mixedLanguageMode ? "Technical terms stay in English." : ""}
                  </p>
                  <p className="mt-2 text-[11px] text-[var(--muted)]/80">Supported mixed options include {MIXED_LANGUAGES.slice(0, 3).map((m) => m.label).join(", ")} and more.</p>
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 size={32} />
                </div>
                <p className="mt-6 text-xs font-medium uppercase tracking-[2px] text-orange-400">All set</p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight">Your personal learning workspace is ready.</h2>
                <p className="mx-auto mt-4 max-w-lg text-sm leading-7 text-[var(--muted)]">
                  We&apos;ve saved your preferences. You can start by uploading a resource or asking your first question.
                </p>
                <div className="mx-auto mt-6 max-w-sm rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-left text-sm text-[var(--muted)]">
                  <p><span className="text-[var(--muted)]">Focus:</span> <span className="text-[var(--foreground)]">{purposeOptions.find((p) => p.id === purpose)?.label}</span></p>
                  <p className="mt-2"><span className="text-[var(--muted)]">Daily time:</span> <span className="text-[var(--foreground)]">{dailyTime}</span></p>
                  <p className="mt-2"><span className="text-[var(--muted)]">Language:</span> <span className="text-[var(--foreground)]">{ALL_LANGUAGES.find((l) => l.id === primaryLanguage)?.label || primaryLanguage}</span></p>
                  <p className="mt-2"><span className="text-[var(--muted)]">Style:</span> <span className="text-[var(--foreground)]">{explanationStyle.replace(/_/g, " ")}</span></p>
                </div>
                <button
                  onClick={finish}
                  className="mt-8 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-7 py-3.5 text-sm font-medium hover:bg-orange-500"
                >
                  Go to My Dashboard <ArrowRight size={16} />
                </button>
              </div>
            )}

            {step > 0 && step < 6 && (
              <div className="mt-8 flex items-center justify-between">
                <button
                  onClick={back}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                >
                  <ArrowLeft size={16} /> Back
                </button>
                <div className="flex items-center gap-3">
                  <button onClick={next} className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">Skip</button>
                  <button
                    onClick={next}
                    className="flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-medium hover:bg-orange-500"
                  >
                    Next <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

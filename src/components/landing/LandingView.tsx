"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Brain,
  Briefcase,
  CheckCircle2,
  Clock3,
  FileText,
  FlaskConical,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  Layers,
  Lock,
  MessageSquare,
  Mic,
  NotebookPen,
  Quote,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Target,
  Upload,
  Users,
} from "lucide-react";
import { markVisitorEnteredChat } from "@/lib/guest-auth";

const features = [
  { icon: MessageSquare, title: "AI Chat & Book Q&A", desc: "Ask general or document-grounded questions with streaming Markdown answers." },
  { icon: FileText, title: "70:30 Smart PDF Reader", desc: "Read PDFs beside AI chat with highlights, bookmarks, and clickable citations." },
  { icon: ImageIcon, title: "Image Intelligence", desc: "Explain diagrams, charts, equations, and handwritten notes with vision AI." },
  { icon: NotebookPen, title: "Personal & AI Notes", desc: "Save explanations, highlights, and summaries organized by book." },
  { icon: Layers, title: "AI Flashcards", desc: "Generate active-recall flashcards from books, chapters, or selected pages." },
  { icon: Brain, title: "Interactive Quizzes", desc: "Practice MCQ, True/False, and short-answer questions with citations." },
  { icon: RefreshCw, title: "Smart Revision", desc: "Track reading streaks, daily goals, and spaced revision reminders." },
  { icon: Languages, title: "10+ Indian Languages", desc: "Translate with Mayura and reply naturally in Telugu, Tanglish, Hindi & more." },
  { icon: Mic, title: "Voice Read-Aloud", desc: "Listen to answers and translations with Sarvam Bulbul text-to-speech." },
  { icon: BarChart3, title: "Progress & Goals", desc: "See pages read, streaks, quiz scores, and learning growth over time." },
];

const steps = [
  { num: "01", icon: Upload, title: "Upload your materials", desc: "Add PDF books or study images into your unified digital library." },
  { num: "02", icon: MessageSquare, title: "Ask and understand", desc: "Chat naturally, select PDF text, or explain diagrams in your language." },
  { num: "03", icon: Sparkles, title: "Turn reading into learning", desc: "Create highlights, bookmarks, notes, flashcards, and quizzes in seconds." },
  { num: "04", icon: Target, title: "Revise and remember", desc: "Track daily goals, quiz scores, and reading progress to retain more." },
];

const audiences = [
  { icon: GraduationCap, title: "Students", desc: "Understand subjects faster and prepare with confidence." },
  { icon: Target, title: "Exam aspirants", desc: "Stay organized and revise what matters most." },
  { icon: BookOpen, title: "Book readers", desc: "Remember key ideas from the books you love." },
  { icon: FlaskConical, title: "Researchers", desc: "Make sense of dense papers and connect insights." },
  { icon: Briefcase, title: "Professionals", desc: "Learn new skills and retain what you read for work." },
  { icon: Users, title: "Lifelong learners", desc: "Build a personal knowledge system that grows with you." },
];

export default function LandingView({ onStartReading }: { onStartReading?: () => void }) {
  const router = useRouter();

  const handleStart = () => {
    markVisitorEnteredChat();
    if (onStartReading) {
      onStartReading();
    } else {
      router.push("/");
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0d12] text-white">
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0b0d12]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 shadow-lg shadow-violet-600/20">
              <BookOpen size={22} />
            </div>
            <div className="leading-none">
              <p className="text-[17px] font-semibold tracking-tight">
                RecallRead <span className="text-violet-400">AI</span>
              </p>
              <p className="mt-1 hidden text-[9px] tracking-[2px] text-gray-500 sm:block">
                READ · LEARN · REMEMBER
              </p>
            </div>
          </div>
          <nav className="hidden items-center gap-7 text-sm text-gray-400 md:flex">
            <a href="#features" className="transition hover:text-white">
              Features
            </a>
            <a href="#how-it-works" className="transition hover:text-white">
              How it works
            </a>
            <a href="#privacy" className="transition hover:text-white">
              Privacy
            </a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="hidden rounded-lg px-4 py-2.5 text-sm text-gray-300 transition hover:text-white sm:block"
            >
              Log in
            </Link>
            <button
              type="button"
              onClick={handleStart}
              className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
            >
              Get Started – Start Reading
            </button>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[-120px] h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-violet-600/20 blur-[120px]" />
          <div className="absolute right-[10%] top-[200px] h-[260px] w-[260px] rounded-full bg-indigo-500/10 blur-[100px]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-16 sm:px-8 sm:pt-24 lg:pb-24 lg:pt-28">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-500/20 bg-violet-500/10 px-4 py-1.5 text-xs text-violet-300">
              <Sparkles size={13} /> Read · Learn · Remember
            </div>
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
              Read More. Understand Better. <span className="text-violet-400">Remember Longer.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-gray-400 sm:text-lg">
              RecallRead AI is your digital library, intelligent PDF reader, image tutor, and personal AI learning assistant — powered by Sarvam AI.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleStart}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-7 py-3.5 text-sm font-medium text-white transition hover:bg-violet-500 sm:w-auto"
              >
                Get Started – Start Reading <ArrowRight size={16} />
              </button>
              <a
                href="#features"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-7 py-3.5 text-sm font-medium text-gray-200 transition hover:bg-white/[0.06] sm:w-auto"
              >
                Explore features
              </a>
            </div>
            <p className="mt-5 text-xs text-gray-500">
              Try AI chat immediately as a guest · No account required to start
            </p>
          </div>

          <div className="mx-auto mt-14 max-w-5xl rounded-2xl border border-white/10 bg-[#121620]/80 p-2 shadow-2xl shadow-black/40 backdrop-blur">
            <div className="rounded-xl border border-white/[0.06] bg-[#0f131b]">
              <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
                <div className="flex gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                </div>
                <div className="mx-auto rounded-md bg-white/[0.04] px-4 py-1 text-[10px] text-gray-500">
                  RecallRead AI Workspace
                </div>
              </div>
              <div className="grid gap-0 md:grid-cols-[220px_minmax(0,1fr)]">
                <div className="hidden border-r border-white/[0.06] p-4 md:block">
                  <div className="mb-4 flex items-center gap-2">
                    <div className="h-8 w-8 rounded-lg bg-violet-600" />
                    <div>
                      <div className="h-2.5 w-20 rounded bg-white/20" />
                      <div className="mt-1.5 h-1.5 w-14 rounded bg-white/10" />
                    </div>
                  </div>
                  {["Home / New Chat", "Library", "Book Reader", "Notes & Learning", "Flashcards", "Quizzes"].map((n, i) => (
                    <div
                      key={n}
                      className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] ${
                        i === 0 ? "bg-violet-500/15 text-violet-300" : "text-gray-500"
                      }`}
                    >
                      <div className="h-3.5 w-3.5 rounded bg-current opacity-40" />
                      {n}
                    </div>
                  ))}
                </div>
                <div className="p-5 sm:p-8">
                  <div className="mx-auto max-w-xl">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300">
                      <Sparkles size={22} />
                    </div>
                    <p className="text-center text-[10px] uppercase tracking-[3px] text-violet-400">
                      Your personal learning companion
                    </p>
                    <p className="mt-2 text-center text-2xl font-semibold">
                      Read more. <span className="text-violet-400">Remember</span> longer.
                    </p>
                    <div className="mt-6 space-y-3">
                      <div className="ml-auto max-w-[80%] rounded-2xl bg-violet-600 px-4 py-3 text-xs leading-6 text-white">
                        Explain supervised learning from my ML book in simple steps.
                      </div>
                      <div className="max-w-[85%] rounded-2xl border border-white/[0.07] bg-[#151923] px-4 py-3 text-xs leading-6 text-gray-300">
                        Supervised learning trains a model on labeled examples (input → output) to predict outcomes for unseen inputs — like spam detection or price prediction.{" "}
                        <span className="text-violet-300">[Page 5]</span>
                      </div>
                    </div>
                    <div className="mt-5 flex items-center gap-2 rounded-xl border border-white/10 bg-[#151923] px-4 py-3 text-xs text-gray-500">
                      Ask anything about your books, images, or notes...
                      <span className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 text-white">
                        <ArrowRight size={13} />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20" id="why">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">The problem</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Reading more shouldn&apos;t mean remembering less.
            </h2>
            <p className="mt-4 leading-7 text-gray-400">
              Most of what we read fades away. RecallRead AI connects reading, active understanding, and spaced revision.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: BookOpen, title: "Too much to read", desc: "Books, PDFs, and images pile up faster than you can review them." },
              { icon: Brain, title: "Hard to remember", desc: "You understand a concept today and forget it before the exam." },
              { icon: Clock3, title: "Notes take forever", desc: "Extracting highlights, summaries, and cards eats study time." },
              { icon: Search, title: "Answers are buried", desc: "Finding one citation inside dense PDFs is frustrating." },
            ].map((p) => {
              const Icon = p.icon;
              return (
                <div key={p.title} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/10 text-red-300">
                    <Icon size={20} />
                  </div>
                  <h3 className="mt-4 font-medium">{p.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-gray-500">{p.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">The solution</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              One workspace to learn from everything you read.
            </h2>
            <p className="mt-4 leading-7 text-gray-400">
              RecallRead AI brings reading, image understanding, note-taking, flashcards, quizzes, and multilingual AI into one focused workspace.
            </p>
            <div className="mt-8 space-y-4">
              {[
                "Ask questions grounded in your PDFs with clickable page citations.",
                "Select PDF text to Explain, Translate, Highlight, or Save as Note.",
                "Generate flashcards and MCQ / True-False / short-answer quizzes.",
                "Learn in English, Telugu, Tanglish, Hindi, Hinglish, and more.",
              ].map((t) => (
                <div key={t} className="flex items-start gap-3 text-sm text-gray-300">
                  <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-violet-400" />
                  <span className="leading-7">{t}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={handleStart}
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-medium text-white transition hover:bg-violet-500"
            >
              Get Started – Start Reading <ArrowRight size={16} />
            </button>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
            <div className="rounded-xl border border-white/[0.06] bg-[#0f131b] p-5">
              <p className="text-xs text-gray-500">How RecallRead AI helps</p>
              <div className="mt-4 space-y-3">
                {[
                  { a: "READ", b: "70:30 PDF reader with highlights, bookmarks & progress", c: "bg-violet-500" },
                  { a: "LEARN", b: "Document Q&A, image explanations, and multilingual chat", c: "bg-blue-500" },
                  { a: "REMEMBER", b: "Flashcards, quizzes, daily goals, and smart revision", c: "bg-emerald-500" },
                  { a: "OWN", b: "Local-first storage today; cloud sync with Supabase", c: "bg-amber-500" },
                ].map((r) => (
                  <div key={r.a} className="flex items-center gap-4 rounded-xl bg-white/[0.03] p-4">
                    <div className={`h-10 w-1.5 rounded-full ${r.c}`} />
                    <div>
                      <p className="text-sm font-medium">{r.a}</p>
                      <p className="text-xs text-gray-500">{r.b}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20" id="features">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">Features</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Everything you need to learn deeply.
            </h2>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 transition hover:border-violet-500/30 hover:bg-[#141925]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300">
                    <Icon size={19} />
                  </div>
                  <h3 className="mt-4 text-sm font-medium">{f.title}</h3>
                  <p className="mt-2 text-xs leading-6 text-gray-500">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-20" id="how-it-works">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">How it works</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              From reading to remembering, in four steps.
            </h2>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.num} className="relative rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
                  <span className="text-3xl font-semibold text-violet-500/20">{s.num}</span>
                  <div className="mt-3 flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300">
                    <Icon size={19} />
                  </div>
                  <h3 className="mt-4 font-medium">{s.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-gray-500">{s.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">Who it&apos;s for</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Built for anyone who loves to learn.
            </h2>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {audiences.map((a) => {
              const Icon = a.icon;
              return (
                <div key={a.title} className="flex items-start gap-4 rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300">
                    <Icon size={19} />
                  </div>
                  <div>
                    <h3 className="font-medium">{a.title}</h3>
                    <p className="mt-1 text-sm leading-7 text-gray-500">{a.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-20" id="privacy">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">Private & trustworthy</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Your learning, your resources.
              </h2>
              <p className="mt-4 leading-7 text-gray-400">
                RecallRead AI keeps guest data strictly inside your browser until you opt into cloud synchronization.
              </p>
              <div className="mt-8 space-y-4">
                {[
                  { icon: Lock, t: "Local-first guest workspace", d: "Books, images, and history stay in your browser's IndexedDB and localStorage." },
                  { icon: Quote, t: "Answers grounded in your sources", d: "PDF chat answers cite exact source pages and never mix unrelated books." },
                  { icon: FileText, t: "Page-aware context", d: "Multiple independent conversations can belong to the same book." },
                  { icon: Shield, t: "Export & control", d: "Export your notes, highlights, flashcards, and learning data anytime." },
                ].map((i) => {
                  const Icon = i.icon;
                  return (
                    <div key={i.t} className="flex gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300">
                        <Icon size={18} />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{i.t}</p>
                        <p className="mt-1 text-sm leading-7 text-gray-500">{i.d}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-8">
              <p className="text-sm font-medium text-gray-200">Built for the way you actually study</p>
              <div className="mt-6 space-y-4">
                {[
                  "Open the chat immediately — paste notes, ask questions, or attach a PDF.",
                  "Switch seamlessly between reading a book and asking AI in the 70:30 reader.",
                  "Turn highlights and diagrams into flashcards, quizzes, and revision streaks.",
                ].map((q) => (
                  <div key={q} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-sm leading-7 text-gray-300">
                    {q}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20">
        <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-600 shadow-lg shadow-violet-600/20">
            <BookOpen size={26} />
          </div>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-5xl">
            Your next chapter starts here.
          </h2>
          <p className="mx-auto mt-5 max-w-xl leading-7 text-gray-400">
            Read more. Understand better. Remember longer — with RecallRead AI.
          </p>
          <button
            type="button"
            onClick={handleStart}
            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-8 py-3.5 text-sm font-medium text-white transition hover:bg-violet-500"
          >
            Get Started – Start Reading <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <footer className="border-t border-white/[0.06] py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600">
              <BookOpen size={18} />
            </div>
            <div>
              <span className="font-semibold">
                RecallRead <span className="text-violet-400">AI</span>
              </span>
              <p className="text-xs text-gray-500">Read More. Understand Better. Remember Longer.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-gray-400">
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#how-it-works" className="hover:text-white">How it works</a>
            <a href="#privacy" className="hover:text-white">Privacy</a>
            <Link href="/login" className="hover:text-white">Log in</Link>
            <Link href="/register" className="hover:text-white">Sign up</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

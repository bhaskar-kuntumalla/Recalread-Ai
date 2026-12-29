"use client";

import Link from "next/link";
import Logo from "@/components/brand/Logo";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  Languages,
  Layers,
  Lock,
  MessageSquare,
  Mic,
  NotebookPen,
  Quote,
  Shield,
  Sun,
  Moon,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";

const capabilities = [
  {
    num: "01",
    title: "70:30 Split-Screen PDF Reader",
    desc: "Upload PDFs up to 20 MB and 500 pages into your private cloud library. Read beside a streaming AI tutor with clickable [Page N] citations that jump directly to the source.",
    span: "md:col-span-2",
    icon: FileText,
  },
  {
    num: "02",
    title: "10+ Indian Languages",
    desc: "Ask in English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Odia, Punjabi, or code-mixed text and get natural explanations.",
    span: "md:col-span-1",
    icon: Languages,
  },
  {
    num: "03",
    title: "Hands-Free Voice Tutor",
    desc: "Speak questions naturally (Saaras STT), get book-grounded answers (Sarvam 105B), and listen aloud (Bulbul TTS) while you read.",
    span: "md:col-span-1",
    icon: Mic,
  },
  {
    num: "04",
    title: "Study Studio & Active Recall",
    desc: "Turn any chapter or page range into revision sheets, key concepts, question banks, study guides, flashcards, and page-cited quizzes.",
    span: "md:col-span-2",
    icon: Layers,
  },
  {
    num: "05",
    title: "Unified Rich-Text Notes",
    desc: "Write notes with checklists, embedded sketches, global undo/redo, and voice Dictate that transcribes and organizes text automatically.",
    span: "md:col-span-2",
    icon: NotebookPen,
  },
  {
    num: "06",
    title: "Real Learning Analytics",
    desc: "Track pages read, quiz accuracy, and flashcard mastery — paired with Sarvam Prism readiness and focus insights.",
    span: "md:col-span-1",
    icon: BarChart3,
  },
];

const loopSteps = [
  {
    num: "01",
    title: "Read",
    desc: "Upload PDFs up to 20 MB / 500 pages and read in a calm split-screen workspace with saved progress.",
  },
  {
    num: "02",
    title: "Understand",
    desc: "Ask book-grounded questions with exact page citations, vision analysis for diagrams, and instant translation.",
  },
  {
    num: "03",
    title: "Learn & Retain",
    desc: "Generate Study Studio sheets, flashcards, quizzes, and organized notes linked back to the book.",
  },
  {
    num: "04",
    title: "Own & Sync",
    desc: "Strict account isolation with automatic background cloud sync across every device you sign into.",
  },
];

export default function LandingView() {
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-white text-[#0F172A] dark:bg-[var(--background)] dark:text-[#FAFAFA]">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-50 border-b border-[#E2E8F0] bg-white/90 backdrop-blur-md dark:border-white/[0.08] dark:bg-[var(--background)]/90">
        <div className="mx-auto flex h-[64px] max-w-6xl items-center justify-between gap-6 px-5 sm:px-8">
          <Link href="/" className="shrink-0 whitespace-nowrap" aria-label="RecallRead AI home">
            <Logo variant="full" size="md" />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[var(--muted)] md:flex">
            <a href="#features" className="whitespace-nowrap shrink-0 transition hover:text-zinc-900 dark:hover:text-zinc-50">
              Features
            </a>
            <a href="#how-it-works" className="whitespace-nowrap shrink-0 transition hover:text-zinc-900 dark:hover:text-zinc-50">
              Workflow
            </a>
            <a href="#privacy" className="whitespace-nowrap shrink-0 transition hover:text-zinc-900 dark:hover:text-zinc-50">
              Privacy
            </a>
            <Link href="/login" prefetch={false} className="whitespace-nowrap shrink-0 transition hover:text-zinc-900 dark:hover:text-zinc-50">
              Log in
            </Link>
          </nav>

          <Link
            href="/register"
            prefetch={false}
            className="shrink-0 whitespace-nowrap rounded-lg bg-orange-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-orange-600"
          >
            Get Started
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="mx-auto max-w-6xl px-5 pb-16 pt-16 sm:px-8 sm:pt-24 lg:pb-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium text-orange-600 dark:text-orange-400">
              Read · Learn · Remember
            </p>
            <h1 className="mt-4 text-balance text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-[var(--foreground)] sm:text-5xl lg:text-6xl">
              Read more books. Actually remember what you learn.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-[1.65] text-[var(--muted)] sm:text-lg">
              RecallRead AI pairs a distraction-free 70:30 PDF reader with page-cited Q&amp;A, 10+ Indian languages, a hands-free voice tutor, and study tools that sync automatically across devices.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/register"
                prefetch={false}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-orange-500 px-6 py-3 text-sm font-medium text-white transition hover:bg-orange-600 sm:w-auto"
              >
                Get Started <ArrowRight size={16} />
              </Link>
              <Link
                href="/login"
                prefetch={false}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-zinc-200 px-6 py-3 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/[0.06] sm:w-auto"
              >
                Log in
              </Link>
            </div>
            <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-500">
              Sign in or create an account to keep your library, notes, flashcards, and conversations synced across devices
            </p>
          </div>

          {/* 70:30 Split-Screen Reader Preview */}
          <div className="mx-auto mt-14 max-w-5xl overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-2.5 text-xs text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--background)] dark:text-zinc-400">
              <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                Designing Data-Intensive Applications.pdf
              </span>
              <span className="tabular-nums">Page 142 of 590 · 70:30 Reader</span>
            </div>
            <div className="grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="border-b border-zinc-200 p-6 md:border-b-0 md:border-r dark:border-white/[0.08]">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Chapter 5 · Replication
                </p>
                <h2 className="mt-2 text-lg font-semibold text-[var(--foreground)]">
                  Leaders and Followers
                </h2>
                <div className="mt-3 space-y-2.5 text-sm leading-6 text-[var(--muted)]">
                  <p>
                    Each node that stores a copy of the database is called a replica. With multiple replicas, the most common solution for ensuring every write reaches every replica is leader-based replication.
                  </p>
                  <p className="rounded-md bg-orange-50 px-3 py-2 text-zinc-800 dark:bg-orange-500/10 dark:text-zinc-200">
                    When a client writes to the database, it sends the request to the leader, which writes the data to local storage and forwards the change stream to all followers.
                  </p>
                  <p>
                    Followers apply writes in the exact same order they were processed on the leader, keeping reads eventually or synchronously consistent depending on the configuration.
                  </p>
                </div>
              </div>
              <div className="flex flex-col justify-between bg-white p-5 dark:bg-[var(--background)]">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--muted)]">
                    <MessageSquare size={14} className="text-orange-500" />
                    <span>Book-grounded AI chat</span>
                  </div>
                  <div className="ml-auto max-w-[88%] rounded-lg bg-orange-500 px-3.5 py-2.5 text-xs leading-5 text-white">
                    Summarize leader-based replication in one clear example.
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs leading-5 text-zinc-700 dark:border-white/[0.08] dark:bg-[var(--surface)] dark:text-zinc-300">
                    All writes go to one leader node first, which saves them locally and streams updates in order to follower replicas for read scaling and failover.{" "}
                    <span className="font-medium text-orange-600 dark:text-orange-400">[Page 142]</span>
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400">
                  <span>Click any citation to jump to page</span>
                  <span className="font-medium text-orange-600 dark:text-orange-400">Jump →</span>
                </div>
              </div>
            </div>
          </div>
          {/* Ecosystem & Indian-Language Trust Band */}
          <div className="mx-auto mt-10 flex max-w-5xl flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-[#E2E8F0] pt-6 text-xs text-[#64748B] dark:border-white/[0.08] dark:text-[#A1A1AA]">
            <span className="font-medium text-[var(--foreground)]">Built on Sarvam AI</span>
            <span aria-hidden="true">·</span>
            <span>English</span>
            <span>తెలుగు</span>
            <span>हिन्दी</span>
            <span>தமிழ்</span>
            <span>ಕನ್ನಡ</span>
            <span>മലയാളം</span>
            <span>मराठी</span>
            <span>বাংলা</span>
            <span>ગુજરાતી</span>
            <span>ଓଡ଼ିଆ</span>
            <span>ਪੰਜਾਬੀ</span>
          </div>
        </div>
      </section>

      {/* Capabilities bento */}
      <section
        id="features"
        className="border-t border-[#E2E8F0] bg-[#F9FAFB] py-20 dark:border-white/[0.08] dark:bg-[var(--surface)]"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-orange-600 dark:text-orange-400">Capabilities</p>
            <h2 className="mt-2 text-balance text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
              Everything you need to finish books and retain concepts.
            </h2>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {capabilities.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.num}
                  className={`rounded-xl border border-zinc-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[var(--background)] ${item.span}`}
                >
                  <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                    <span className="font-mono tabular-nums">{item.num}</span>
                    <Icon size={18} className="text-orange-500" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-[var(--foreground)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 max-w-prose text-sm leading-6 text-[var(--muted)]">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4-Step Loop */}
      <section id="how-it-works" className="border-t border-zinc-200 py-20 dark:border-white/[0.08]">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-orange-600 dark:text-orange-400">Core product loop</p>
            <h2 className="mt-2 text-balance text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
              From uploading a PDF to long-term recall.
            </h2>
          </div>

          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {loopSteps.map((s) => (
              <div key={s.num} className="border-t border-zinc-200 pt-5 dark:border-white/[0.12]">
                <p className="font-mono text-xs tabular-nums text-orange-600 dark:text-orange-400">
                  {s.num}
                </p>
                <h3 className="mt-2 text-lg font-semibold text-[var(--foreground)]">
                  {s.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy & Grounding */}
      <section
        id="privacy"
        className="border-t border-zinc-200 bg-zinc-50 py-20 dark:border-white/[0.08] dark:bg-[var(--surface)]"
      >
        <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-medium text-orange-600 dark:text-orange-400">
              Privacy &amp; grounding
            </p>
            <h2 className="mt-2 text-balance text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
              Grounded in your books. Isolated per account.
            </h2>
            <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
              If an answer is not in the uploaded PDF, RecallRead AI says so instead of fabricating citations. Every signed-in account stays strictly isolated across tables, storage, and client caches.
            </p>
          </div>
          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[var(--background)]">
            {[
              {
                icon: Quote,
                title: "Exact [Page N] citations",
                desc: "Every document answer points back to verifiable pages in your uploaded book.",
              },
              {
                icon: Lock,
                title: "Row-level account isolation",
                desc: "Supabase RLS and server ownership checks prevent cross-account access.",
              },
              {
                icon: Shield,
                title: "Full export & local control",
                desc: "Export JSON backups or Markdown notes anytime, or clear local browser storage in one click.",
              },
              {
                icon: CheckCircle2,
                title: "Automatic background sync",
                desc: "No manual sync buttons — reads and writes persist cleanly when signed in.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-4 p-5">
                  <Icon size={18} className="mt-0.5 shrink-0 text-orange-500" />
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-zinc-200 py-20 dark:border-white/[0.08]">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
          <div className="mx-auto flex justify-center">
            <Logo variant="symbol" size="lg" />
          </div>
          <h2 className="mt-5 text-balance text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
            Your next chapter starts here.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-[var(--muted)]">
            Create an account to sync your library, notes, flashcards, and reading progress securely across devices.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/register"
              prefetch={false}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-6 py-3 text-sm font-medium text-white transition hover:bg-orange-600 sm:w-auto"
            >
              Get Started <ArrowRight size={16} />
            </Link>
            <Link
              href="/login"
              prefetch={false}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 px-6 py-3 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/[0.06] sm:w-auto"
            >
              Log in
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-zinc-200 py-8 dark:border-white/[0.08]">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <Logo variant="full" size="sm" />
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
            <span className="text-xs text-[var(--muted)]">Read · Learn · Remember</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-[var(--muted)]">
            <a href="#features" className="hover:text-zinc-900 dark:hover:text-zinc-50">Features</a>
            <a href="#how-it-works" className="hover:text-zinc-900 dark:hover:text-zinc-50">Workflow</a>
            <a href="#privacy" className="hover:text-zinc-900 dark:hover:text-zinc-50">Privacy</a>
            <Link href="/login" prefetch={false} className="hover:text-zinc-900 dark:hover:text-zinc-50">Sign in</Link>
            <Link href="/register" prefetch={false} className="hover:text-zinc-900 dark:hover:text-zinc-50">Register</Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1 text-zinc-700 transition hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
            >
              {resolvedTheme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
              <span>{resolvedTheme === "dark" ? "Light" : "Dark"}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

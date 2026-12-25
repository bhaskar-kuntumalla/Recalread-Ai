import Link from "next/link";
import {
  BookOpen, Sparkles, ArrowRight, Brain, FileText, Layers, BarChart3,
  MessageSquare, Mic, CalendarDays, NotebookPen, Search, Shield, Clock3,
  CheckCircle2, Upload, Target, RefreshCw, GraduationCap, Briefcase, Users, FlaskConical,
  Lock, Quote
} from "lucide-react";

const features = [
  { icon: MessageSquare, title: "AI Book Chat", desc: "Ask questions about your books and get clear, grounded answers." },
  { icon: FileText, title: "Smart PDF Reader", desc: "Read with an AI assistant, highlights, and page-aware help." },
  { icon: Search, title: "Multi-document Analysis", desc: "Find answers across multiple resources in one place." },
  { icon: CalendarDays, title: "AI Study Planner", desc: "Turn goals into a realistic, trackable study plan." },
  { icon: NotebookPen, title: "Smart Notes", desc: "Capture, organize, and connect notes to what you read." },
  { icon: Layers, title: "AI Flashcards", desc: "Turn key ideas into flashcards for active recall." },
  { icon: Brain, title: "Interactive Quizzes", desc: "Test understanding and see exactly where to improve." },
  { icon: RefreshCw, title: "Spaced Repetition", desc: "Revise at the right time so knowledge actually sticks." },
  { icon: BarChart3, title: "Progress & Analytics", desc: "Track reading, study time, and learning growth." },
  { icon: Mic, title: "Voice Interaction", desc: "Ask and learn hands-free when you're on the go." },
];

const steps = [
  { num: "01", icon: Upload, title: "Upload your materials", desc: "Add books, PDFs, notes, and study resources to your personal library." },
  { num: "02", icon: MessageSquare, title: "Ask and understand", desc: "Chat with AI to clarify concepts and get answers grounded in your resources." },
  { num: "03", icon: Sparkles, title: "Turn reading into learning", desc: "Generate notes, flashcards, quizzes, and a plan tailored to your goals." },
  { num: "04", icon: Target, title: "Revise and track progress", desc: "Use smart revision and analytics to remember more over time." },
];

const audiences = [
  { icon: GraduationCap, title: "Students", desc: "Understand subjects faster and prepare with confidence." },
  { icon: Target, title: "Exam aspirants", desc: "Stay organized and revise what matters most." },
  { icon: BookOpen, title: "Book readers", desc: "Remember key ideas from the books you love." },
  { icon: FlaskConical, title: "Researchers", desc: "Make sense of dense papers and connect insights." },
  { icon: Briefcase, title: "Professionals", desc: "Learn new skills and retain what you read for work." },
  { icon: Users, title: "Lifelong learners", desc: "Build a personal knowledge system that grows with you." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#0b0d12] text-white">
      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0b0d12]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 shadow-lg shadow-violet-600/20"><BookOpen size={22} /></div>
            <div className="leading-none">
              <p className="text-[17px] font-semibold tracking-tight">RecallRead <span className="text-violet-400">AI</span></p>
              <p className="mt-1 hidden text-[9px] tracking-[2px] text-gray-500 sm:block">READ · LEARN · REMEMBER</p>
            </div>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-gray-400 md:flex">
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#how-it-works" className="hover:text-white transition">How it works</a>
            <a href="#about" className="hover:text-white transition">About</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link href="/login" className="hidden rounded-lg px-4 py-2.5 text-sm text-gray-300 hover:text-white sm:block">Log in</Link>
            <Link href="/register" className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500">Get Started Free</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[-120px] h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-violet-600/20 blur-[120px]" />
          <div className="absolute right-[10%] top-[200px] h-[260px] w-[260px] rounded-full bg-indigo-500/10 blur-[100px]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-16 sm:px-8 sm:pt-24 lg:pb-24 lg:pt-28">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-500/20 bg-violet-500/10 px-4 py-1.5 text-xs text-violet-300">
              <Sparkles size={13} /> Your personal AI learning companion
            </div>
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
              Turn everything you read <span className="text-violet-400">into knowledge.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-gray-400 sm:text-lg">
              RecallRead AI helps you read, understand, organize, and remember information from books, PDFs, and notes — so learning actually sticks.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/register" className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-7 py-3.5 text-sm font-medium text-white transition hover:bg-violet-500 sm:w-auto">
                Get Started Free <ArrowRight size={16} />
              </Link>
              <a href="#features" className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-7 py-3.5 text-sm font-medium text-gray-200 transition hover:bg-white/[0.06] sm:w-auto">
                Explore features
              </a>
            </div>
            <p className="mt-5 text-xs text-gray-500">Free to start · No credit card required</p>
          </div>

          {/* Product preview */}
          <div className="mx-auto mt-14 max-w-5xl rounded-2xl border border-white/10 bg-[#121620]/80 p-2 shadow-2xl shadow-black/40 backdrop-blur">
            <div className="rounded-xl border border-white/[0.06] bg-[#0f131b]">
              <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
                <div className="flex gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-white/10" /><span className="h-2.5 w-2.5 rounded-full bg-white/10" /><span className="h-2.5 w-2.5 rounded-full bg-white/10" /></div>
                <div className="mx-auto rounded-md bg-white/[0.04] px-4 py-1 text-[10px] text-gray-500">RecallRead AI Workspace</div>
              </div>
              <div className="grid gap-0 md:grid-cols-[220px_minmax(0,1fr)]">
                <div className="hidden border-r border-white/[0.06] p-4 md:block">
                  <div className="mb-4 flex items-center gap-2"><div className="h-8 w-8 rounded-lg bg-violet-600" /><div><div className="h-2.5 w-20 rounded bg-white/20" /><div className="mt-1.5 h-1.5 w-14 rounded bg-white/10" /></div></div>
                  {["New Chat","My Library","Book Reader","Study Planner","My Notes","Flashcards"].map((n, i) => (
                    <div key={n} className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] ${i===0?"bg-violet-500/15 text-violet-300":"text-gray-500"}`}><div className="h-3.5 w-3.5 rounded bg-current opacity-40" />{n}</div>
                  ))}
                </div>
                <div className="p-5 sm:p-8">
                  <div className="mx-auto max-w-xl">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300"><Sparkles size={22} /></div>
                    <p className="text-center text-[10px] uppercase tracking-[3px] text-violet-400">Your personal learning companion</p>
                    <p className="mt-2 text-center text-2xl font-semibold">Read more. <span className="text-violet-400">Remember</span> everything.</p>
                    <div className="mt-6 space-y-3">
                      <div className="ml-auto max-w-[80%] rounded-2xl bg-violet-600 px-4 py-3 text-xs leading-6 text-white">Explain the key idea of supervised learning from my ML book.</div>
                      <div className="max-w-[85%] rounded-2xl border border-white/[0.07] bg-[#151923] px-4 py-3 text-xs leading-6 text-gray-300">Supervised learning trains a model on labeled examples (input → output). It learns the mapping so it can predict outputs for new inputs — like classifying spam or predicting a price. <span className="text-violet-300">Source: Intro to ML, p. 5</span></div>
                    </div>
                    <div className="mt-5 flex items-center gap-2 rounded-xl border border-white/10 bg-[#151923] px-4 py-3 text-xs text-gray-500">Ask anything about your books, notes or learning...<span className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 text-white"><ArrowRight size={13} /></span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem */}
      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20" id="about">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">The problem</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Reading more shouldn&apos;t mean remembering less.</h2>
            <p className="mt-4 text-gray-400 leading-7">Most of what we read fades away. RecallRead AI is built to change that.</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: BookOpen, title: "Too much to read", desc: "Books, PDFs, and notes pile up faster than you can process them." },
              { icon: Brain, title: "Hard to remember", desc: "You understand something today and forget it a week later." },
              { icon: Clock3, title: "Notes take forever", desc: "Making good notes and summaries eats up your study time." },
              { icon: Search, title: "Answers are buried", desc: "Finding one concept inside large documents is frustrating." },
            ].map((p) => { const Icon = p.icon; return (
              <div key={p.title} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/10 text-red-300"><Icon size={20} /></div>
                <h3 className="mt-4 font-medium">{p.title}</h3>
                <p className="mt-2 text-sm leading-7 text-gray-500">{p.desc}</p>
              </div>
            ); })}
          </div>
        </div>
      </section>

      {/* Solution */}
      <section className="py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">The solution</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">One workspace to learn from everything you read.</h2>
            <p className="mt-4 leading-7 text-gray-400">RecallRead AI brings your reading, understanding, note-taking, and revision into one calm, focused workspace — powered by AI that works with <span className="text-gray-200">your</span> resources.</p>
            <div className="mt-8 space-y-4">
              {["Ask questions and get answers grounded in your materials.","Turn chapters into notes, flashcards, and quizzes in minutes.","Plan your study and revise with spaced repetition.","Track real progress so you know what’s sticking."].map((t) => (
                <div key={t} className="flex items-start gap-3 text-sm text-gray-300"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-violet-400" /><span className="leading-7">{t}</span></div>
              ))}
            </div>
            <Link href="/register" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-medium hover:bg-violet-500">Start learning smarter <ArrowRight size={16} /></Link>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
            <div className="rounded-xl border border-white/[0.06] bg-[#0f131b] p-5">
              <p className="text-xs text-gray-500">What RecallRead AI does for you</p>
              <div className="mt-4 space-y-3">
                {[{a:"Understand",b:"Clear explanations from your own resources",c:"bg-violet-500"},{a:"Organize",b:"Notes, plans, and flashcards in one place",c:"bg-blue-500"},{a:"Remember",b:"Smart revision at the right moment",c:"bg-emerald-500"},{a:"Track",b:"See progress and stay consistent",c:"bg-amber-500"}].map((r) => (
                  <div key={r.a} className="flex items-center gap-4 rounded-xl bg-white/[0.03] p-4">
                    <div className={`h-10 w-1.5 rounded-full ${r.c}`} />
                    <div><p className="text-sm font-medium">{r.a}</p><p className="text-xs text-gray-500">{r.b}</p></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20" id="features">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">Features</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Everything you need to learn deeply.</h2>
            <p className="mt-4 leading-7 text-gray-400">From reading to revision — all in one place.</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {features.map((f) => { const Icon = f.icon; return (
              <div key={f.title} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-5 transition hover:border-violet-500/30 hover:bg-[#141925]">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300"><Icon size={19} /></div>
                <h3 className="mt-4 text-sm font-medium">{f.title}</h3>
                <p className="mt-2 text-xs leading-6 text-gray-500">{f.desc}</p>
              </div>
            ); })}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20" id="how-it-works">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">How it works</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">From reading to remembering, in four steps.</h2>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => { const Icon = s.icon; return (
              <div key={s.num} className="relative rounded-2xl border border-white/[0.07] bg-[#121620] p-6">
                <span className="text-3xl font-semibold text-violet-500/20">{s.num}</span>
                <div className="mt-3 flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300"><Icon size={19} /></div>
                <h3 className="mt-4 font-medium">{s.title}</h3>
                <p className="mt-2 text-sm leading-7 text-gray-500">{s.desc}</p>
              </div>
            ); })}
          </div>
        </div>
      </section>

      {/* Audience */}
      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">Who it&apos;s for</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Built for anyone who loves to learn.</h2>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {audiences.map((a) => { const Icon = a.icon; return (
              <div key={a.title} className="flex items-start gap-4 rounded-2xl border border-white/[0.07] bg-[#121620] p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300"><Icon size={19} /></div>
                <div><h3 className="font-medium">{a.title}</h3><p className="mt-1 text-sm leading-7 text-gray-500">{a.desc}</p></div>
              </div>
            ); })}
          </div>
        </div>
      </section>

      {/* Trust */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-medium uppercase tracking-[2px] text-violet-400">Private & trustworthy</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Your learning, your resources.</h2>
              <p className="mt-4 leading-7 text-gray-400">RecallRead AI is designed to help you learn from the materials you choose, with answers that stay connected to your sources.</p>
              <div className="mt-8 space-y-4">
                {[
                  { icon: Lock, t: "Your resources stay yours", d: "Your uploaded materials are used to power your personal learning workspace." },
                  { icon: Quote, t: "Answers grounded in your sources", d: "Responses can be based on your selected resources, not just generic text." },
                  { icon: FileText, t: "Page-aware context", d: "When using the reader, AI help is tied to the page you’re studying." },
                  { icon: Shield, t: "Privacy-minded by design", d: "We aim to handle your data responsibly. Full privacy details will be published before launch." },
                ].map((i) => { const Icon = i.icon; return (
                  <div key={i.t} className="flex gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300"><Icon size={18} /></div>
                    <div><p className="text-sm font-medium">{i.t}</p><p className="mt-1 text-sm leading-7 text-gray-500">{i.d}</p></div>
                  </div>
                ); })}
              </div>
              <p className="mt-6 text-[11px] leading-6 text-gray-600">Note: RecallRead AI is in active development. Security and privacy practices will be clearly documented as features roll out.</p>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-[#121620] p-8">
              <p className="text-sm font-medium text-gray-200">A calmer way to learn</p>
              <div className="mt-6 space-y-4">
                {[
                  "“I finally remember what I read.”",
                  "“My notes, flashcards, and quizzes come from my own books.”",
                  "“It feels like a study companion, not just a chatbot.”",
                ].map((q) => (
                  <div key={q} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-sm leading-7 text-gray-300">{q}</div>
                ))}
              </div>
              <p className="mt-4 text-[11px] text-gray-600">Example user sentiments shown for illustration.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-white/[0.06] bg-[#0e1118] py-20">
        <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-600 shadow-lg shadow-violet-600/20"><BookOpen size={26} /></div>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-5xl">Your next chapter starts here.</h2>
          <p className="mx-auto mt-5 max-w-xl text-gray-400 leading-7">Build a learning habit that lasts. Read, understand, and remember — with RecallRead AI by your side.</p>
          <Link href="/register" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-8 py-3.5 text-sm font-medium text-white hover:bg-violet-500">Create Your Free Account <ArrowRight size={16} /></Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.06] py-12">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 sm:px-8 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600"><BookOpen size={18} /></div>
              <span className="font-semibold">RecallRead <span className="text-violet-400">AI</span></span>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-7 text-gray-500">Read More. Understand Better. Remember Everything.</p>
          </div>
          <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-4">
            <div><p className="mb-3 font-medium text-gray-200">Product</p><ul className="space-y-2 text-gray-500"><li><a href="#features" className="hover:text-white">Features</a></li><li><a href="#how-it-works" className="hover:text-white">How it works</a></li><li><Link href="/register" className="hover:text-white">Get started</Link></li></ul></div>
            <div><p className="mb-3 font-medium text-gray-200">Company</p><ul className="space-y-2 text-gray-500"><li><a href="#about" className="hover:text-white">About</a></li><li><a href="mailto:hello@recallread.ai" className="hover:text-white">Contact</a></li></ul></div>
            <div><p className="mb-3 font-medium text-gray-200">Legal</p><ul className="space-y-2 text-gray-500"><li><span className="cursor-default">Privacy Policy</span></li><li><span className="cursor-default">Terms of Service</span></li></ul></div>
            <div><p className="mb-3 font-medium text-gray-200">Social</p><ul className="space-y-2 text-gray-500"><li><span className="cursor-default">X (Twitter)</span></li><li><span className="cursor-default">LinkedIn</span></li></ul></div>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-white/[0.06] px-5 pt-6 text-xs text-gray-600 sm:px-8">© 2026 RecallRead AI. All rights reserved.</div>
      </footer>
    </div>
  );
}

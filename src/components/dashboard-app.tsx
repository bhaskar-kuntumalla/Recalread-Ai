
"use client";


import LibraryPage from "@/components/library-page";
import BookReaderPage from "@/components/book-reader-page";
import StudyPlannerPage from "@/components/study-planner-page";
import NotesPage from "@/components/notes-page";
import FlashcardsPage from "@/components/flashcards-page";
import QuizzesPage from "@/components/quizzes-page";
import SmartRevisionPage from "@/components/smart-revision-page";
import AnalyticsPage from "@/components/analytics-page";
import SettingsPage from "@/components/settings-page";
import { WorkspaceProvider, useWorkspaceContext } from "@/context/WorkspaceContext";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getMockUser, isMockAuthenticated, mockSignOut } from "@/lib/auth";
import { getLanguagePreferences, getChatLanguageOverride, setChatLanguageOverride } from "@/lib/language-preferences";
import { getLanguageLabel, getStyleLabel, type ExplanationStyle } from "@/lib/languages";
import { detectLanguageMock } from "@/lib/language-detection";
import LanguageSelector from "@/components/language/LanguageSelector";
import {
  BookOpen,
  MessageSquare,
  NotebookPen,
  CalendarDays,
  Layers,
  Brain,
  ChartBar,
  Settings,
  Plus,
  Search,
  Paperclip,
  Mic,
  ArrowUp,
  Sparkles,
  ChevronDown,
  FileText,
  Image as ImageIcon,
  X,
  Menu,
  Clock3,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  User,
  Globe,
} from "lucide-react";

type Message = {
  role: "user" | "assistant";
  content: string;
  meta?: string;
};

const navigation = [
  { name: "New Chat", icon: MessageSquare },
  { name: "My Library", icon: BookOpen },
  { name: "Book Reader", icon: BookOpen },
  { name: "Study Planner", icon: CalendarDays },
  { name: "My Notes", icon: NotebookPen },
  { name: "Flashcards", icon: Layers },
  { name: "Quizzes", icon: Brain },
  { name: "Smart Revision", icon: Clock3 },
  { name: "Progress", icon: ChartBar },
];

const suggestions = [
  {
    icon: BookOpen,
    title: "Understand a book",
    description: "Upload a book and explore its concepts.",
    prompt: "Help me understand a book.",
  },
  {
    icon: CalendarDays,
    title: "Create a study plan",
    description: "Turn your syllabus into a daily plan.",
    prompt: "Help me create a study plan from my syllabus.",
  },
  {
    icon: Layers,
    title: "Make flashcards",
    description: "Remember important concepts easily.",
    prompt: "Create flashcards from my study material.",
  },
  {
    icon: Brain,
    title: "Test my knowledge",
    description: "Generate quizzes from your resources.",
    prompt: "Create a quiz to test my knowledge.",
  },
];

export default function DashboardApp() {
  return (
    <WorkspaceProvider>
      <DashboardAppInner />
    </WorkspaceProvider>
  );
}

function DashboardAppInner() {
  const router = useRouter();
  const { readerTarget, clearReaderTarget, pendingNoteId, setPendingNoteId, pendingDeckId, setPendingDeckId } = useWorkspaceContext();
  const [activePage, setActivePage] = useState("New Chat");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [mode, setMode] = useState("My Resources Only");
  const [modeOpen, setModeOpen] = useState(false);
  const [chatLang, setChatLang] = useState(() => {
    if (typeof window === "undefined") return getLanguagePreferences().responseLanguage;
    return getChatLanguageOverride()?.responseLanguage || getLanguagePreferences().responseLanguage;
  });
  const [chatStyle, setChatStyle] = useState<ExplanationStyle>(() => {
    if (typeof window === "undefined") return getLanguagePreferences().explanationStyle;
    return getChatLanguageOverride()?.explanationStyle || getLanguagePreferences().explanationStyle;
  });
  const [chatLangOpen, setChatLangOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [userName] = useState(() => {
    if (typeof window === "undefined") return "My Account";
    return getMockUser()?.name || "My Account";
  });
  const [userEmail] = useState(() => {
    if (typeof window === "undefined") return "Personal workspace";
    return getMockUser()?.email || "Personal workspace";
  });

  useEffect(() => {
    // Mock auth guard for prototype. Replace with real session check (Supabase/Auth) later.
    if (!isMockAuthenticated()) {
      router.replace("/login");
    }
  }, [router]);

  const sendMessage = async (overrideText?: string | unknown) => {
    const text = (typeof overrideText === "string" ? overrideText : input).trim();
    if (!text) return;
    setIsLoading(true);
    setInput("");
    setMessages((previous) => [
      ...previous,
      { role: "user", content: text }
    ]);
    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      if (!resp.ok) {
        const err = await resp.text();
        setMessages((previous) => [
          ...previous,
          { role: "user", content: text },
          { role: "assistant", content: "", meta: "Error: Sarvam API request failed. " + err }
        ]);
        setIsLoading(false);
        return;
      }
      const data = await resp.json();
      const answer = data.answer || data.content || "No response from AI.";
      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: answer, meta: `Response: ${getLanguageLabel(chatLang || undefined)} · Explanation` }
      ]);
    } catch (e) {
      setMessages((previous) => [
        ...previous,
        { role: "user", content: text },
        { role: "assistant", content: "", meta: "Error: Something went wrong while processing your request." }
      ]);
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setInput("");
    setActivePage("New Chat");
    setSidebarOpen(false);
  };

  const selectPage = (page: string) => {
    setActivePage(page);
    setMessages([]);
    setSidebarOpen(false);
  };

  return (
    <main className="flex h-screen overflow-hidden bg-[#0b0d12] text-white">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[270px] flex-col overflow-x-hidden border-r border-white/[0.07] bg-[#10131b] transition-[width,transform] duration-300 ease-in-out md:relative md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${sidebarCollapsed ? "md:w-[76px]" : "md:w-[270px]"}`}
      >
        <div
          className={`flex h-[76px] shrink-0 items-center ${
            sidebarCollapsed ? "px-3 md:justify-center" : "justify-between px-5"
          }`}
        >
          <div className={`flex min-w-0 items-center ${sidebarCollapsed ? "gap-3 md:gap-0" : "gap-3"}`}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 shadow-lg shadow-violet-600/20">
              <BookOpen size={22} />
            </div>
            <div className={`min-w-0 ${sidebarCollapsed ? "md:hidden" : ""}`}>
              <h1 className="truncate text-[17px] font-semibold tracking-tight">
                RecallRead <span className="text-violet-400">AI</span>
              </h1>
              <p className="truncate text-[10px] tracking-[2px] text-gray-500">
                READ · LEARN · REMEMBER
              </p>
            </div>
          </div>

          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-2 text-gray-500 transition hover:bg-white/5 hover:text-gray-300 md:hidden"
            aria-label="Close sidebar"
            title="Close sidebar"
          >
            <X size={18} />
          </button>
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className={`hidden rounded-lg p-2 text-gray-500 transition hover:bg-white/5 hover:text-gray-300 md:flex ${
              sidebarCollapsed ? "md:hidden" : ""
            }`}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose size={18} />
          </button>
        </div>

        {sidebarCollapsed && (
          <div className="hidden px-3 pb-2 md:flex md:justify-center">
            <button
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-lg p-2 text-gray-500 transition hover:bg-white/5 hover:text-gray-300"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen size={18} />
            </button>
          </div>
        )}

        <div className={`px-4 pb-5 ${sidebarCollapsed ? "md:px-3" : ""}`}>
          <button
            onClick={startNewChat}
            title="New conversation"
            aria-label="New conversation"
            className={`flex w-full items-center justify-center rounded-xl bg-violet-600 py-3 text-sm font-medium transition hover:bg-violet-500 ${
              sidebarCollapsed ? "gap-2 px-4 md:gap-0 md:px-0" : "gap-2 px-4"
            }`}
          >
            <Plus size={17} className="shrink-0" />
            <span className={`whitespace-nowrap ${sidebarCollapsed ? "md:hidden" : ""}`}>
              New conversation
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3">
          <p
            className={`mb-3 px-3 text-[10px] font-semibold uppercase tracking-[1.8px] text-gray-600 ${
              sidebarCollapsed ? "md:hidden" : ""
            }`}
          >
            Workspace
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.name;

              return (
                <button
                  key={item.name}
                  onClick={() => selectPage(item.name)}
                  title={item.name}
                  aria-label={item.name}
                  className={`flex w-full items-center rounded-lg py-2.5 text-[13px] transition ${
                    sidebarCollapsed ? "justify-center gap-0 px-0" : "gap-3 px-3 text-left"
                  } ${
                    active
                      ? "bg-violet-500/15 text-violet-300"
                      : "text-gray-400 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon size={17} className="shrink-0" />
                  <span className={`truncate ${sidebarCollapsed ? "md:hidden" : ""}`}>
                    {item.name}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className={sidebarCollapsed ? "md:hidden" : ""}>
            <div className="mb-3 mt-9 flex items-center justify-between px-3">
              <p className="text-[10px] font-semibold uppercase tracking-[1.8px] text-gray-600">
                Recent conversations
              </p>
              <Clock3 size={13} className="text-gray-600" />
            </div>

            <div className="space-y-1">
              {[
                "Machine Learning concepts",
                "Semester study schedule",
                "Python programming notes",
              ].map((item) => (
                <button
                  key={item}
                  onClick={() => selectPage("New Chat")}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs text-gray-500 transition hover:bg-white/[0.04] hover:text-gray-300"
                  title={item}
                >
                  <MessageSquare size={14} className="shrink-0" />
                  <span className="truncate">{item}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`relative border-t border-white/[0.07] ${sidebarCollapsed ? "p-2 md:p-3" : "p-4"}`}>
          {profileOpen && (
            <div className={`absolute bottom-full z-20 mb-2 w-56 rounded-xl border border-white/10 bg-[#1b2030] p-1.5 shadow-xl ${sidebarCollapsed ? "left-0 md:left-2" : "left-4 right-4 w-auto"}`}>
              <button onClick={() => { setActivePage("Settings"); setProfileOpen(false); setSidebarOpen(false); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-300 hover:bg-white/10"><User size={14} /> Account</button>
              <button onClick={() => { setActivePage("Settings"); setProfileOpen(false); setSidebarOpen(false); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-300 hover:bg-white/10"><Settings size={14} /> Settings</button>
              <button onClick={() => { mockSignOut(); setProfileOpen(false); router.push("/"); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-red-400 hover:bg-white/10"><LogOut size={14} /> Log out</button>
            </div>
          )}
          <button
            onClick={() => setProfileOpen((v) => !v)}
            className={`flex w-full items-center rounded-xl p-2 text-left transition hover:bg-white/[0.04] ${
              sidebarCollapsed ? "justify-center gap-0" : "gap-3"
            }`}
            title={userName}
            aria-label="Open profile menu"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-sm font-semibold">
              {userName.charAt(0).toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${sidebarCollapsed ? "md:hidden" : ""}`}>
              <p className="truncate text-xs font-medium">{userName}</p>
              <p className="truncate text-[10px] text-gray-500">{userEmail}</p>
            </div>
            <Settings
              size={17}
              className={`shrink-0 text-gray-500 ${sidebarCollapsed ? "md:hidden" : ""}`}
            />
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <section className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-[65px] shrink-0 items-center justify-between border-b border-white/[0.07] px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-gray-400 hover:bg-white/5 md:hidden"
            >
              <Menu size={20} />
            </button>
            <span className="text-sm font-medium text-gray-300">
              {activePage}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-[10px] text-emerald-400 sm:block">
              ● Workspace ready
            </span>
            <button className="rounded-lg p-2 text-gray-400 hover:bg-white/5" title="Search (coming soon)">
              <Search size={18} />
            </button>
            <button onClick={() => setProfileOpen((v) => !v)} className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-xs font-semibold md:hidden" aria-label="Profile menu">
              {userName.charAt(0).toUpperCase()}
            </button>
          </div>
        </header>

        {/* Chat content */}
        <div className="flex min-h-0 flex-1 flex-col">
          {activePage === "New Chat" ? (
            <>
              <div className="flex-1 overflow-y-auto px-4">
                {messages.length === 0 ? (
                  <div className="mx-auto flex min-h-full max-w-[790px] flex-col justify-center py-12">
                    <div className="mb-7 flex justify-center">
                      <div className="flex h-[65px] w-[65px] items-center justify-center rounded-[22px] border border-violet-400/20 bg-violet-500/10 shadow-xl shadow-violet-900/10">
                        <Sparkles size={30} className="text-violet-300" />
                      </div>
                    </div>

                    <div className="text-center">
                      <p className="mb-3 text-xs font-medium uppercase tracking-[3px] text-violet-400">
                        Your personal learning companion
                      </p>
                      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                        Read more. <span className="text-violet-400">Remember</span>
                        <br className="hidden sm:block" /> everything.
                      </h2>
                      <p className="mx-auto mt-4 max-w-[490px] text-sm leading-7 text-gray-400">
                        Explore books, understand complex concepts, create
                        study plans and turn what you read into lasting
                        knowledge.
                      </p>
                    </div>

                    <div className="mt-12 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {suggestions.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.title}
                            onClick={() => setInput(item.prompt)}
                            className="group rounded-2xl border border-white/[0.08] bg-[#121620] p-4 text-left transition hover:border-violet-500/40 hover:bg-violet-500/[0.06]"
                          >
                            <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300 transition group-hover:bg-violet-500/20">
                              <Icon size={18} />
                            </div>
                            <h3 className="text-sm font-medium">
                              {item.title}
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                              {item.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto max-w-[790px] space-y-7 py-10">
                    {messages.map((message, index) => (
                      <div
                        key={index}
                        className={`flex gap-3 ${
                          message.role === "user" ? "justify-end" : ""
                        }`}
                      >
                        {message.role === "assistant" && (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600">
                            <Sparkles size={17} />
                          </div>
                        )}
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-7 ${
                            message.role === "user"
                              ? "bg-violet-600 text-white"
                              : "border border-white/[0.07] bg-[#151923] text-gray-300"
                          }`}
                        >
                          {message.meta && message.role === "assistant" && (
                            <p className="mb-2 text-[10px] uppercase tracking-[1.2px] text-violet-300/80">{message.meta}</p>
                          )}
                          <span className="whitespace-pre-wrap">{message.content}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Composer */}
              <div className="shrink-0 px-4 pb-5 pt-3">
                <div className="mx-auto max-w-[790px]">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2 text-[11px] text-gray-500">
                      <Globe size={13} className="text-violet-300" />
                      <span>Response: <span className="text-gray-300">{getLanguageLabel(chatLang)}</span> · <span className="text-gray-300">{getStyleLabel(chatStyle)}</span></span>
                      {getChatLanguageOverride() && <span className="rounded bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-300">This chat only</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => { const last = [...messages].reverse().find(m=>m.role==='user')?.content || input; if(last.trim()) sendMessage(`Explain this more simply: ${last}`); }} className="text-[11px] text-gray-500 hover:text-gray-300">Simpler</button>
                      <button onClick={() => { const last = [...messages].reverse().find(m=>m.role==='user')?.content || input; if(last.trim()) sendMessage(`Give a real-life example for: ${last}`); }} className="text-[11px] text-gray-500 hover:text-gray-300">Example</button>
                      <button onClick={() => setChatLangOpen(v=>!v)} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-gray-300 hover:bg-white/[0.05]">Language</button>
                    </div>
                  </div>
                  {chatLangOpen && (
                    <div className="mb-3 rounded-xl border border-white/10 bg-[#121722] p-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <LanguageSelector label="Response language (this chat)" value={chatLang} onChange={(v)=>{ setChatLang(v); setChatLanguageOverride({ responseLanguage: v, explanationStyle: chatStyle }); }} includeSameAsInput />
                        <label className="block">
                          <span className="mb-2 block text-xs text-gray-400">Explanation style</span>
                          <select value={chatStyle} onChange={(e)=>{ const v=e.target.value as ExplanationStyle; setChatStyle(v); setChatLanguageOverride({ responseLanguage: chatLang, explanationStyle: v }); }} className="w-full rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 text-sm outline-none focus:border-violet-500/50">
                            <option value="simple">Simple Explanation</option>
                            <option value="detailed">Detailed Explanation</option>
                            <option value="academic">Academic / Textbook Style</option>
                            <option value="step_by_step">Step-by-Step</option>
                            <option value="beginner_friendly">Beginner Friendly</option>
                            <option value="exam_ready">Short Exam-Ready Answer</option>
                          </select>
                        </label>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[10px] text-gray-500">Per-chat override (mock). Global settings remain unchanged.</p>
                        <button onClick={() => { const p=getLanguagePreferences(); setChatLang(p.responseLanguage); setChatStyle(p.explanationStyle); setChatLanguageOverride(null); }} className="text-[11px] text-violet-300 hover:text-violet-200">Reset to global</button>
                      </div>
                    </div>
                  )}
                  <div className="relative rounded-2xl border border-white/10 bg-[#151923] shadow-2xl shadow-black/20 transition focus-within:border-violet-500/50">
                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendMessage();
                        }
                      }}
                      placeholder="Ask anything about your books, notes or learning..."
                      rows={2}
                      className="max-h-36 min-h-[75px] w-full resize-none bg-transparent px-5 pt-5 text-sm text-white outline-none placeholder:text-gray-600"
                    />

                    <div className="flex items-center justify-between px-3 pb-3">
                      <div className="flex items-center gap-1">
                        <div className="relative">
                          <button
                            onClick={() => setAttachmentOpen(!attachmentOpen)}
                            className="rounded-lg p-2 text-gray-400 transition hover:bg-white/10 hover:text-white"
                          >
                            <Paperclip size={18} />
                          </button>

                          {attachmentOpen && (
                            <div className="absolute bottom-12 left-0 z-20 w-48 rounded-xl border border-white/10 bg-[#202531] p-2 shadow-xl">
                              <button className="flex w-full items-center gap-3 rounded-lg p-2.5 text-xs text-gray-300 hover:bg-white/10">
                                <FileText size={16} /> Upload PDF / Document
                              </button>
                              <button className="flex w-full items-center gap-3 rounded-lg p-2.5 text-xs text-gray-300 hover:bg-white/10">
                                <ImageIcon size={16} /> Upload Image
                              </button>
                              <button className="flex w-full items-center gap-3 rounded-lg p-2.5 text-xs text-gray-300 hover:bg-white/10">
                                <BookOpen size={16} /> Add from Library
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="relative">
                          <button
                            onClick={() => setModeOpen(!modeOpen)}
                            className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-[10px] text-gray-400 hover:bg-white/5 sm:text-xs"
                          >
                            <span className="hidden sm:inline">{mode}</span>
                            <span className="sm:hidden">Mode</span>
                            <ChevronDown size={13} />
                          </button>

                          {modeOpen && (
                            <div className="absolute bottom-12 left-0 z-20 w-52 rounded-xl border border-white/10 bg-[#202531] p-2 shadow-xl">
                              {["My Resources Only", "My Resources + Web"].map(
                                (option) => (
                                  <button
                                    key={option}
                                    onClick={() => {
                                      setMode(option);
                                      setModeOpen(false);
                                    }}
                                    className="w-full rounded-lg p-2.5 text-left text-xs text-gray-300 hover:bg-white/10"
                                  >
                                    {option}
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          title="Voice input (coming soon)"
                          className="rounded-lg p-2 text-gray-400 hover:bg-white/10"
                        >
                          <Mic size={18} />
                        </button>
                        <button
                          onClick={() => sendMessage()}
                          disabled={!input.trim()}
                          className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ArrowUp size={19} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-center text-[10px] text-gray-600">
                    RecallRead AI can make mistakes. Verify important information
                    with your original resources.
                  </p>
                </div>
              </div>
            </>
          ) : activePage === "My Library" ? (
            <LibraryPage />
          ) : activePage === "Book Reader" ? (
            <BookReaderPage onOpenLibrary={() => selectPage("My Library")} />
          ) : activePage === "Study Planner" ? (
            <StudyPlannerPage />
          ) : activePage === "My Notes" ? (
            <NotesPage />
          ) : activePage === "Flashcards" ? (
            <FlashcardsPage />
          ) : activePage === "Quizzes" ? (
            <QuizzesPage />
          ) : activePage === "Progress" ? (
            <AnalyticsPage />
          ) : activePage === "Smart Revision" ? (
            <SmartRevisionPage />
          ) : activePage === "Settings" ? (
            <SettingsPage />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-5 text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300">
                <BookOpen size={28} />
              </div>
              <h2 className="text-2xl font-semibold">{activePage}</h2>
              <p className="mt-3 max-w-md text-sm leading-7 text-gray-500">
                This workspace is not available yet.
              </p>
              <button
                onClick={startNewChat}
                className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium transition hover:bg-violet-500"
              >
                <Plus size={17} />
                New conversation
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

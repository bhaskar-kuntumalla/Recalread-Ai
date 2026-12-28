"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Logo from "@/components/brand/Logo";
import {
  BookOpen,
  Brain,
  CalendarDays,
  ChartBar,
  Clock3,
  Layers,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sun,
  User,
  X,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import AnalyticsPage from "@/components/analytics-page";
import SyncStatusBadge from "@/components/SyncStatusBadge";
import { syncCloudLibrary } from "@/lib/cloud-library-sync";
import { setCloudSyncStatus } from "@/lib/cloud-sync";
import { hydrateLearningFromCloud } from "@/lib/repositories/local/learning.local";
import { hydrateConversationsFromCloud } from "@/lib/repositories/local/conversations.local";
import type { LocalLibraryRepository } from "@/lib/repositories/local/library.local";
import BookReaderPage from "@/components/book-reader-page";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import ConversationSidebarList from "@/components/chat/ConversationSidebarList";
import FlashcardsPage from "@/components/flashcards-page";
import LibraryPage from "@/components/library-page";
import NotesPage from "@/components/notes-page";
import QuizzesPage from "@/components/quizzes-page";
import SettingsPage from "@/components/settings-page";
import SmartRevisionPage from "@/components/smart-revision-page";
import StudyPlannerPage from "@/components/study-planner-page";
import {
  DEFAULT_LANGUAGE_PREFERENCES,
  getChatLanguageOverride,
  getLanguagePreferences,
  setChatLanguageOverride,
} from "@/lib/language-preferences";
import type { ExplanationStyle } from "@/lib/languages";
import { getConversationRepository, getLibraryRepository } from "@/lib/repositories";
import type { ConversationRecord } from "@/lib/repositories/types";
import { purgeScopedStorage, setActiveStorageScope } from "@/lib/storage-scope";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const navigation = [
  { name: "New Chat", label: "Home / New Chat", icon: MessageSquare },
  { name: "My Library", label: "Library", icon: BookOpen },
  { name: "Book Reader", label: "Book Reader", icon: BookOpen },
  { name: "Study Planner", label: "Study Planner", icon: CalendarDays },
  { name: "My Notes", label: "Notes & Learning", icon: NotebookPen },
  { name: "Flashcards", label: "Flashcards", icon: Layers },
  { name: "Quizzes", label: "Quizzes", icon: Brain },
  { name: "Smart Revision", label: "Smart Revision", icon: Clock3 },
  { name: "Progress", label: "Progress", icon: ChartBar },
];

export default function DashboardApp({
  initialConversationId = null,
}: {
  initialConversationId?: string | null;
}) {
  const router = useRouter();
  const repo = getConversationRepository();
  const { theme, setTheme, resolvedTheme, toggleTheme } = useTheme();
  const lastSyncedUserIdRef = useRef<string | null>(null);

  const [activePage, setActivePage] = useState("New Chat");
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialConversationId
  );
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [chatLang, setChatLang] = useState(DEFAULT_LANGUAGE_PREFERENCES.responseLanguage);
  const [chatStyle, setChatStyle] = useState<ExplanationStyle>(
    DEFAULT_LANGUAGE_PREFERENCES.explanationStyle
  );
  const [hasChatOverride, setHasChatOverride] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [syncRevision, setSyncRevision] = useState(0);

  const refreshConversations = useCallback(() => {
    setConversations(repo.listConversations());
  }, [repo]);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    const applyUser = (
      nextUser: {
        id: string;
        email?: string;
        user_metadata?: { full_name?: string; name?: string };
      } | null,
    ) => {
      if (cancelled) return;
      if (!nextUser) {
        lastSyncedUserIdRef.current = null;
        setActiveStorageScope(null);
        setUserId(null);
        setUserName("");
        setUserEmail("");
        setConversations([]);
        setActiveConversationId(null);
        setCloudSyncStatus("idle");
        router.replace("/login");
        return;
      }

      const switchedAccount = lastSyncedUserIdRef.current !== nextUser.id;
      setActiveStorageScope(nextUser.id);
      setUserId(nextUser.id);
      setUserName(
        nextUser.user_metadata?.full_name ||
          nextUser.user_metadata?.name ||
          nextUser.email?.split("@")[0] ||
          "Learner",
      );
      setUserEmail(nextUser.email || "");

      const prefs = getLanguagePreferences();
      const override = getChatLanguageOverride();
      setChatLang(override?.responseLanguage || prefs.responseLanguage);
      setChatStyle(override?.explanationStyle || prefs.explanationStyle);
      setHasChatOverride(override !== null);

      if (switchedAccount) {
        const signedInUserId = nextUser.id;
        lastSyncedUserIdRef.current = signedInUserId;
        setActiveConversationId(initialConversationId ?? null);
        setConversations(repo.listConversations());
        setCloudSyncStatus("saving");

        void (async () => {
          const [learnOk, convOk, libRes] = await Promise.all([
            hydrateLearningFromCloud(),
            hydrateConversationsFromCloud(),
            syncCloudLibrary(getLibraryRepository() as LocalLibraryRepository),
          ]);
          if (cancelled || lastSyncedUserIdRef.current !== signedInUserId) return;
          setConversations(repo.listConversations());
          setSyncRevision((v) => v + 1);
          setCloudSyncStatus(
            !learnOk || !convOk || !libRes.synced
              ? typeof navigator !== "undefined" && !navigator.onLine
                ? "offline"
                : "error"
              : "synced",
          );
        })();
      }
    };

    if (!supabase) {
      router.replace("/login");
      return () => {
        cancelled = true;
      };
    }

    void supabase.auth.getUser().then(({ data }) => {
      applyUser(data.user ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user ?? null);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [initialConversationId, repo, router]);

  // Close mobile drawer and profile menu cleanly with Escape.
  useEffect(() => {
    if (!sidebarOpen && !profileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSidebarOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen, profileOpen]);

  // Derive strictly from hydrated state (never read localStorage synchronously during render).
  const activeConversation = activeConversationId
    ? conversations.find((c) => c.id === activeConversationId) ?? null
    : null;

  const startNewChat = () => {
    setActiveConversationId(null);
    setActivePage("New Chat");
    setSidebarOpen(false);
    if (initialConversationId) {
      router.push("/dashboard");
    }
  };

  const selectPage = (page: string) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  const handleSelectConversation = (conv: ConversationRecord) => {
    setActiveConversationId(conv.id);
    setActivePage("New Chat");
    setSidebarOpen(false);
    if (typeof window !== "undefined" && window.location.pathname !== `/chat/${conv.id}`) {
      window.history.replaceState(null, "", `/chat/${conv.id}`);
    }
  };

  const handleConversationCreated = (conv: ConversationRecord) => {
    setActiveConversationId(conv.id);
    refreshConversations();
    if (typeof window !== "undefined" && (window.location.pathname === "/" || window.location.pathname === "/dashboard")) {
      window.history.replaceState(null, "", `/chat/${conv.id}`);
    }
  };

  const handleRenameConversation = (id: string, title: string) => {
    repo.renameConversation(id, title);
    refreshConversations();
  };

  const handleDeleteConversation = (id: string) => {
    repo.deleteConversation(id);
    refreshConversations();
    if (activeConversationId === id) {
      setActiveConversationId(null);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", "/dashboard");
      }
    }
  };

  const handleSignOut = async () => {
    const exitingUserId = lastSyncedUserIdRef.current ?? userId;
    lastSyncedUserIdRef.current = null;
    setProfileOpen(false);
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    purgeScopedStorage(exitingUserId);
    setActiveStorageScope(null);
    setUserId(null);
    setUserName("");
    setUserEmail("");
    setActiveConversationId(null);
    setConversations([]);
    setSyncRevision((v) => v + 1);
    setCloudSyncStatus("idle");
    router.replace("/login");
  };

  return (
    <main className="flex h-dvh overflow-hidden bg-white text-zinc-900 dark:bg-[var(--background)] dark:text-zinc-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs transition-opacity md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col overflow-x-hidden border-r border-[#E2E8F0] bg-[#F9FAFB] shadow-2xl transition-[width,transform] duration-200 ease-out dark:border-white/[0.08] dark:bg-[var(--surface)] md:relative md:translate-x-0 md:shadow-none ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${sidebarCollapsed ? "md:w-[72px]" : "md:w-[260px]"}`}
      >
        <div
          className={`flex h-[68px] shrink-0 items-center ${
            sidebarCollapsed ? "px-3 md:justify-center" : "justify-between px-5"
          }`}
        >
          <div className={`flex min-w-0 items-center ${sidebarCollapsed ? "gap-3 md:gap-0" : "gap-2.5"}`}>
            <Logo variant={sidebarCollapsed ? "symbol" : "full"} size="sm" />
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-2 text-[var(--muted)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] md:hidden"
            aria-label="Close sidebar"
            title="Close sidebar"
          >
            <X size={18} />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className={`hidden rounded-lg p-2 text-[var(--muted)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] md:flex ${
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
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-lg p-2 text-[var(--muted)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen size={18} />
            </button>
          </div>
        )}

        <div className={`px-4 pb-4 ${sidebarCollapsed ? "md:px-3" : ""}`}>
          <button
            type="button"
            onClick={startNewChat}
            title="New conversation"
            aria-label="New conversation"
            className={`flex w-full items-center justify-center rounded-lg bg-orange-500 py-2.5 text-sm font-medium text-white transition hover:bg-orange-600 ${
              sidebarCollapsed ? "gap-2 px-4 md:gap-0 md:px-0" : "gap-2 px-4"
            }`}
          >
            <Plus size={17} className="shrink-0" />
            <span className={`whitespace-nowrap ${sidebarCollapsed ? "md:hidden" : ""}`}>
              New conversation
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
          <p
            className={`mb-2 px-3 text-[11px] font-medium text-zinc-500 dark:text-zinc-500 ${
              sidebarCollapsed ? "md:hidden" : ""
            }`}
          >
            Workspace
          </p>

          <nav className="space-y-0.5">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.name;
              return (
                <button
                  type="button"
                  key={item.name}
                  onClick={() => selectPage(item.name)}
                  title={item.label}
                  aria-label={item.label}
                  className={`flex w-full items-center rounded-lg py-2 text-[13px] transition ${
                    sidebarCollapsed ? "justify-center gap-0 px-0" : "gap-3 px-3 text-left"
                  } ${
                    active
                      ? "bg-orange-500/12 font-medium text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"
                      : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-50"
                  }`}
                >
                  <Icon size={16} className="shrink-0" />
                  <span className={`truncate ${sidebarCollapsed ? "md:hidden" : ""}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
            <Link
              href="/history"
              title="History"
              className={`flex w-full items-center rounded-lg py-2 text-[13px] text-zinc-600 transition hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-50 ${
                sidebarCollapsed ? "justify-center gap-0 px-0" : "gap-3 px-3 text-left"
              }`}
            >
              <Clock3 size={16} className="shrink-0" />
              <span className={`truncate ${sidebarCollapsed ? "md:hidden" : ""}`}>History</span>
            </Link>
            <button
              type="button"
              onClick={() => selectPage("Settings")}
              title="Settings"
              aria-label="Settings"
              className={`flex w-full items-center rounded-lg py-2 text-[13px] transition ${
                sidebarCollapsed ? "justify-center gap-0 px-0" : "gap-3 px-3 text-left"
              } ${
                activePage === "Settings"
                  ? "bg-orange-500/12 font-medium text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"
                  : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-50"
              }`}
            >
              <Settings size={16} className="shrink-0" />
              <span className={`truncate ${sidebarCollapsed ? "md:hidden" : ""}`}>Settings</span>
            </button>
          </nav>

          <div className={`mt-6 ${sidebarCollapsed ? "md:hidden" : ""}`}>
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-[11px] font-medium text-[var(--muted)]">
                Recent conversations
              </p>
              <Clock3 size={12} className="text-zinc-400 dark:text-zinc-600" />
            </div>
            <ConversationSidebarList
              conversations={conversations}
              activeConversationId={activeConversationId}
              onSelect={handleSelectConversation}
              onRename={handleRenameConversation}
              onDelete={handleDeleteConversation}
              onViewAll={() => router.push("/history")}
            />
          </div>
        </div>

        <div
          className={`relative border-t border-[var(--border)] ${
            sidebarCollapsed ? "p-2 md:p-3" : "p-3.5"
          }`}
        >
          {profileOpen && (
            <div
              className={`absolute bottom-full z-20 mb-2 w-56 rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl dark:border-white/[0.1] dark:bg-[var(--surface)] ${
                sidebarCollapsed ? "left-0 md:left-2" : "left-3.5 right-3.5 w-auto"
              }`}
              role="menu"
              aria-label="Account menu"
            >
              <div className="mb-1 border-b border-[#E2E8F0] px-1.5 pb-1.5 dark:border-white/[0.08]">
                <p className="mb-1.5 px-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                  Theme
                </p>
                <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#F1F5F9] p-0.5 dark:bg-[var(--background)]">
                  {(["light", "dark", "system"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTheme(mode)}
                      className={`rounded-md py-1 text-[11px] font-medium capitalize transition duration-150 ${
                        theme === mode
                          ? "bg-white text-[#0F172A] shadow-xs dark:bg-[var(--surface-elevated)] dark:text-[#FAFAFA]"
                          : "text-[#64748B] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActivePage("Settings");
                  setProfileOpen(false);
                  setSidebarOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#0F172A] transition duration-150 hover:bg-[#F1F5F9] dark:text-zinc-200 dark:hover:bg-[var(--surface-elevated)]"
              >
                <User size={14} /> Profile / Account
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActivePage("Settings");
                  setProfileOpen(false);
                  setSidebarOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#0F172A] transition duration-150 hover:bg-[#F1F5F9] dark:text-zinc-200 dark:hover:bg-[var(--surface-elevated)]"
              >
                <Settings size={14} /> Settings
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSignOut()}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-red-600 transition duration-150 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
              >
                <LogOut size={14} /> Log out
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className={`flex w-full items-center rounded-lg p-2 text-left transition hover:bg-zinc-200/60 dark:hover:bg-white/[0.05] ${
              sidebarCollapsed ? "justify-center gap-0" : "gap-3"
            }`}
            title={userName ? `${userName} — Profile / Account` : "Profile / Account"}
            aria-label="Open Profile / Account menu"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-semibold text-white">
              {(userName || "L").charAt(0).toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${sidebarCollapsed ? "md:hidden" : ""}`}>
              <p className="truncate text-xs font-medium text-[var(--foreground)]">{userName || "Learner"}</p>
              <p className="truncate text-[10px] text-[var(--muted)]">{userEmail}</p>
            </div>
            <Settings
              size={16}
              className={`shrink-0 text-zinc-400 dark:text-zinc-500 ${sidebarCollapsed ? "md:hidden" : ""}`}
            />
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white/95 px-3 backdrop-blur-xs dark:border-white/[0.08] dark:bg-[var(--background)]/95 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition duration-150 hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:bg-[var(--surface-elevated)] dark:hover:text-[#FAFAFA] md:hidden"
              aria-label="Open sidebar"
            >
              <Menu size={20} />
            </button>
            <Logo variant="symbol" size="sm" className="shrink-0 md:hidden" />
            <span className="truncate text-sm font-medium text-[var(--foreground)]">
              {activePage === "New Chat" && activeConversation
                ? activeConversation.title
                : activePage}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <div className="hidden sm:flex">
              <SyncStatusBadge />
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition duration-150 hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:bg-[var(--surface-elevated)] dark:hover:text-[#FAFAFA] md:h-9 md:w-9"
              title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
              aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
            >
              {resolvedTheme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <Link
              href="/history"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition duration-150 hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:bg-[var(--surface-elevated)] dark:hover:text-[#FAFAFA] md:h-9 md:w-9"
              title="Search & manage history"
              aria-label="Search conversations"
            >
              <Search size={17} />
            </Link>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              className="ml-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 text-xs font-semibold text-white transition duration-150 hover:bg-orange-600 md:hidden"
              aria-label="Profile menu"
            >
              {(userName || "L").charAt(0).toUpperCase()}
            </button>
          </div>
        </header>

        <div key={userId ?? "loading"} className="flex min-h-0 flex-1 flex-col">
          {activePage === "New Chat" ? (
            <ChatWorkspace
              conversationId={activeConversationId}
              conversationMeta={activeConversation}
              recentConversations={conversations}
              onConversationCreated={handleConversationCreated}
              onConversationsChanged={refreshConversations}
              onSelectConversation={handleSelectConversation}
              onOpenLibrary={() => selectPage("My Library")}
              onOpenNotes={() => selectPage("My Notes")}
              chatLang={chatLang}
              chatStyle={chatStyle}
              hasChatOverride={hasChatOverride}
              onChatLangChange={(v) => {
                setChatLang(v);
                setChatLanguageOverride({ responseLanguage: v, explanationStyle: chatStyle });
                setHasChatOverride(true);
              }}
              onChatStyleChange={(v) => {
                setChatStyle(v);
                setChatLanguageOverride({ responseLanguage: chatLang, explanationStyle: v });
                setHasChatOverride(true);
              }}
              onResetLanguage={() => {
                const p = getLanguagePreferences();
                setChatLang(p.responseLanguage);
                setChatStyle(p.explanationStyle);
                setChatLanguageOverride(null);
                setHasChatOverride(false);
              }}
              isGuest={false}
            />
          ) : activePage === "My Library" ? (
            <LibraryPage key={`lib:${syncRevision}`} />
          ) : activePage === "Book Reader" ? (
            <BookReaderPage key={`reader:${syncRevision}`} onOpenLibrary={() => selectPage("My Library")} />
          ) : activePage === "Study Planner" ? (
            <StudyPlannerPage key={`planner:${syncRevision}`} />
          ) : activePage === "My Notes" ? (
            <NotesPage key={`notes:${syncRevision}`} />
          ) : activePage === "Flashcards" ? (
            <FlashcardsPage key={`fc:${syncRevision}`} />
          ) : activePage === "Quizzes" ? (
            <QuizzesPage key={`qz:${syncRevision}`} />
          ) : activePage === "Progress" ? (
            <AnalyticsPage
              key={`prog:${syncRevision}`}
              onOpenLibrary={() => selectPage("My Library")}
              onOpenFlashcards={() => selectPage("Flashcards")}
              onOpenQuizzes={() => selectPage("Quizzes")}
            />
          ) : activePage === "Smart Revision" ? (
            <SmartRevisionPage key={`rev:${syncRevision}`} />
          ) : activePage === "Settings" ? (
            <SettingsPage key={`set:${syncRevision}`} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-5 text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-700 dark:text-orange-300">
                <BookOpen size={28} />
              </div>
              <h2 className="text-2xl font-semibold">{activePage}</h2>
              <p className="mt-3 max-w-md text-sm leading-7 text-[var(--muted)]">
                Select a section from the sidebar to continue.
              </p>
              <button
                type="button"
                onClick={startNewChat}
                className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-medium transition hover:bg-orange-500"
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

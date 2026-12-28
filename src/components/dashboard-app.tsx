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
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  User,
  UserPlus,
  X,
} from "lucide-react";
import AnalyticsPage from "@/components/analytics-page";
import SyncStatusBadge from "@/components/SyncStatusBadge";
import { hasLocalDataToMigrate, migrateLocalDataToCloud } from "@/lib/cloud-migration";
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
import { setActiveStorageScope } from "@/lib/storage-scope";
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
  const [isGuest, setIsGuest] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState("Guest learner");
  const [userEmail, setUserEmail] = useState("Local browser session");
  const [syncRevision, setSyncRevision] = useState(0);

  const refreshConversations = useCallback(() => {
    setConversations(repo.listConversations());
  }, [repo]);

  useEffect(() => {
    let cancelled = false;

    // Hydrate browser-only preferences after mount so SSR and client HTML match.
    const prefs = getLanguagePreferences();
    const override = getChatLanguageOverride();
    const savedConversations = repo.listConversations();

    queueMicrotask(() => {
      if (cancelled) return;
      setChatLang(override?.responseLanguage || prefs.responseLanguage);
      setChatStyle(override?.explanationStyle || prefs.explanationStyle);
      setHasChatOverride(override !== null);
      setConversations(savedConversations);
      if (initialConversationId) {
        setActiveConversationId(initialConversationId);
      }
    });

    const supabase = getSupabaseBrowserClient();
    const applyUser = (
      nextUser: {
        id: string;
        email?: string;
        user_metadata?: { full_name?: string; name?: string };
      } | null,
    ) => {
      if (cancelled) return;
      if (nextUser) {
        const switchedAccount = lastSyncedUserIdRef.current !== nextUser.id;
        setActiveStorageScope(nextUser.id);
        setIsGuest(false);
        setUserId(nextUser.id);
        setUserName(
          nextUser.user_metadata?.full_name ||
            nextUser.user_metadata?.name ||
            nextUser.email?.split("@")[0] ||
            "Learner",
        );
        setUserEmail(nextUser.email || "");
        if (switchedAccount) {
          const signedInUserId = nextUser.id;
          lastSyncedUserIdRef.current = signedInUserId;
          setActiveConversationId(initialConversationId ?? null);
          setConversations(repo.listConversations());
          setCloudSyncStatus("saving");

          // Hydrate existing cloud data immediately; never wait for local->cloud migration.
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

          // Upload local-only data in the background with bounded concurrency.
          // collectMigrationTasks() snapshots local storage synchronously before
          // hydration can write anything, so both paths run safely in parallel.
          if (hasLocalDataToMigrate(signedInUserId)) {
            void migrateLocalDataToCloud(signedInUserId).then((migRes) => {
              if (cancelled || lastSyncedUserIdRef.current !== signedInUserId) return;
              if (migRes.failed > 0) {
                setCloudSyncStatus(
                  typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
                );
              }
            });
          }
        }
      } else {
        lastSyncedUserIdRef.current = null;
        setActiveStorageScope(null);
        setIsGuest(true);
        setUserId(null);
        setUserName("Guest learner");
        setUserEmail("Local browser session");
        setActiveConversationId(initialConversationId ?? null);
        setConversations(repo.listConversations());
        setCloudSyncStatus("idle");
      }
    };

    if (supabase) {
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
    }

    return () => {
      cancelled = true;
    };
  }, [initialConversationId, repo]);

  // Derive strictly from hydrated state (never read localStorage synchronously during render).
  const activeConversation = activeConversationId
    ? conversations.find((c) => c.id === activeConversationId) ?? null
    : null;

  const startNewChat = () => {
    setActiveConversationId(null);
    setActivePage("New Chat");
    setSidebarOpen(false);
    if (initialConversationId) {
      router.push("/");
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
    if (typeof window !== "undefined" && window.location.pathname === "/") {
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
        window.history.replaceState(null, "", "/");
      }
    }
  };

  const handleSignOut = () => {
    lastSyncedUserIdRef.current = null;
    setActiveStorageScope(null);
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      void supabase.auth.signOut();
    }
    setIsGuest(true);
    setUserId(null);
    setUserName("Guest learner");
    setUserEmail("Local browser session");
    setActiveConversationId(null);
    setConversations(repo.listConversations());
    setCloudSyncStatus("idle");
    setProfileOpen(false);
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
            <Logo variant="symbol" size="md" />
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-2 text-gray-500 transition hover:bg-white/5 hover:text-gray-300 md:hidden"
            aria-label="Close sidebar"
            title="Close sidebar"
          >
            <X size={18} />
          </button>
          <button
            type="button"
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
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-lg p-2 text-gray-500 transition hover:bg-white/5 hover:text-gray-300"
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
            className={`flex w-full items-center justify-center rounded-xl bg-violet-600 py-2.5 text-sm font-medium transition hover:bg-violet-500 ${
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
            className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-[1.8px] text-gray-600 ${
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
                      ? "bg-violet-500/15 text-violet-300"
                      : "text-gray-400 hover:bg-white/[0.04] hover:text-white"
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
              className={`flex w-full items-center rounded-lg py-2 text-[13px] text-gray-400 transition hover:bg-white/[0.04] hover:text-white ${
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
                  ? "bg-violet-500/15 text-violet-300"
                  : "text-gray-400 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <Settings size={16} className="shrink-0" />
              <span className={`truncate ${sidebarCollapsed ? "md:hidden" : ""}`}>Settings</span>
            </button>
          </nav>

          <div className={`mt-6 ${sidebarCollapsed ? "md:hidden" : ""}`}>
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-[10px] font-semibold uppercase tracking-[1.6px] text-gray-600">
                Recent conversations
              </p>
              <Clock3 size={12} className="text-gray-600" />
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
          className={`relative border-t border-white/[0.07] ${
            sidebarCollapsed ? "p-2 md:p-3" : "p-3.5"
          }`}
        >
          {profileOpen && (
            <div
              className={`absolute bottom-full z-20 mb-2 w-56 rounded-xl border border-white/10 bg-[#1b2030] p-1.5 shadow-xl ${
                sidebarCollapsed ? "left-0 md:left-2" : "left-3.5 right-3.5 w-auto"
              }`}
            >
              {isGuest ? (
                <>
                  <Link
                    href="/login"
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-200 hover:bg-white/10"
                  >
                    <LogIn size={14} /> Log in
                  </Link>
                  <Link
                    href="/register"
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-violet-300 hover:bg-white/10"
                  >
                    <UserPlus size={14} /> Create free account
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage("Settings");
                      setProfileOpen(false);
                      setSidebarOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-300 hover:bg-white/10"
                  >
                    <Settings size={14} /> Preferences
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage("Settings");
                      setProfileOpen(false);
                      setSidebarOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-300 hover:bg-white/10"
                  >
                    <User size={14} /> Profile / Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage("Settings");
                      setProfileOpen(false);
                      setSidebarOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-300 hover:bg-white/10"
                  >
                    <Settings size={14} /> Settings
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-red-400 hover:bg-white/10"
                  >
                    <LogOut size={14} /> Log out
                  </button>
                </>
              )}
            </div>
          )}
          {isGuest && (
            <Link
              href="/login"
              title="Login / Sign Up"
              aria-label="Login / Sign Up"
              className={`mb-2 flex w-full items-center justify-center rounded-xl border border-violet-500/35 bg-violet-500/15 py-2 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25 ${
                sidebarCollapsed ? "gap-0 px-0" : "gap-2 px-3"
              }`}
            >
              <LogIn size={15} className="shrink-0" />
              <span className={`truncate ${sidebarCollapsed ? "md:hidden" : ""}`}>
                Login / Sign Up
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className={`flex w-full items-center rounded-xl p-2 text-left transition hover:bg-white/[0.04] ${
              sidebarCollapsed ? "justify-center gap-0" : "gap-3"
            }`}
            title={isGuest ? userName : `${userName} — Profile / Account`}
            aria-label={isGuest ? "Open profile menu" : "Open Profile / Account menu"}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-sm font-semibold">
              {userName.charAt(0).toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${sidebarCollapsed ? "md:hidden" : ""}`}>
              <p className="truncate text-xs font-medium">{userName}</p>
              <p className="truncate text-[10px] text-gray-500">{userEmail}</p>
            </div>
            <Settings
              size={16}
              className={`shrink-0 text-gray-500 ${sidebarCollapsed ? "md:hidden" : ""}`}
            />
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[62px] shrink-0 items-center justify-between border-b border-white/[0.07] px-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-gray-400 hover:bg-white/5 md:hidden"
              aria-label="Open sidebar"
            >
              <Menu size={20} />
            </button>
            <span className="truncate text-sm font-medium text-gray-300">
              {activePage === "New Chat" && activeConversation
                ? activeConversation.title
                : activePage}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!isGuest && <SyncStatusBadge />}
            {isGuest ? (
              <Link
                href="/login"
                className="hidden rounded-lg border border-white/10 px-3 py-1.5 text-xs text-gray-300 transition hover:bg-white/[0.05] hover:text-white sm:inline-flex"
              >
                Sign in
              </Link>
            ) : (
              <span className="hidden rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-[10px] text-emerald-400 sm:block">
                ● Workspace ready
              </span>
            )}
            <Link
              href="/history"
              className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-white"
              title="Search & manage history"
              aria-label="Search conversations"
            >
              <Search size={18} />
            </Link>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-xs font-semibold md:hidden"
              aria-label="Profile menu"
            >
              {userName.charAt(0).toUpperCase()}
            </button>
          </div>
        </header>

        <div key={userId ?? "guest"} className="flex min-h-0 flex-1 flex-col">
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
              isGuest={isGuest}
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
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300">
                <BookOpen size={28} />
              </div>
              <h2 className="text-2xl font-semibold">{activePage}</h2>
              <p className="mt-3 max-w-md text-sm leading-7 text-gray-500">
                This workspace is not available yet.
              </p>
              <button
                type="button"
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

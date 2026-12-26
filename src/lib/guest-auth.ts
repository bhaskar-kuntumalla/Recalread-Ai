// Client-side visitor detection & progressive guest authentication state.
// Stores ONLY lightweight JSON metadata in localStorage and a small cookie.
// Zero secrets, zero binary files, zero forced registration.

export const VISITOR_COOKIE_NAME = "rr_onboarding_seen";
export const VISITOR_STORAGE_KEY = "recallread.visitor.v1";
export const GUEST_AUTH_STORAGE_KEY = "recallread.guest.v1";
export const CONVERSATIONS_KEY_REF = "recallread.conversations.v1";

export const FIRST_PROMPT_THRESHOLD = 3;
export const REPROMPT_ADDITIONAL_MESSAGES = 10;
export const REPROMPT_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_AUTO_DISMISSALS = 2;

export type VisitorState = {
  version: 1;
  firstSeenAt: string;
  enteredChatAt: string;
};

export type GuestAuthState = {
  version: 1;
  userMessageCount: number;
  promptShownCount: number;
  dismissCount: number;
  dismissedAtMessageCount: number | null;
  dismissedAt: string | null;
  autoPromptMuted: boolean;
  lastPromptShownAt: string | null;
  migratedToUserId: string | null;
  migratedAt: string | null;
};

export function emptyGuestAuthState(): GuestAuthState {
  return {
    version: 1,
    userMessageCount: 0,
    promptShownCount: 0,
    dismissCount: 0,
    dismissedAtMessageCount: null,
    dismissedAt: null,
    autoPromptMuted: false,
    lastPromptShownAt: null,
    migratedToUserId: null,
    migratedAt: null,
  };
}

function canUseWindow(): boolean {
  return typeof window !== "undefined";
}

function canUseLocalStorage(): boolean {
  return canUseWindow() && typeof window.localStorage !== "undefined";
}

export function setVisitorCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${VISITOR_COOKIE_NAME}=1; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function hasVisitorCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${VISITOR_COOKIE_NAME}=1`));
}

export function markVisitorEnteredChat(): VisitorState {
  const now = new Date().toISOString();
  const state: VisitorState = {
    version: 1,
    firstSeenAt: now,
    enteredChatAt: now,
  };
  setVisitorCookie();
  if (canUseLocalStorage()) {
    try {
      const existingRaw = window.localStorage.getItem(VISITOR_STORAGE_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw) as Partial<VisitorState>;
        if (typeof parsed.firstSeenAt === "string" && parsed.firstSeenAt) {
          state.firstSeenAt = parsed.firstSeenAt;
        }
      }
      window.localStorage.setItem(VISITOR_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // non-fatal
    }
  }
  return state;
}

export function isReturningVisitorLocalFallback(): boolean {
  if (hasVisitorCookie()) return true;
  if (!canUseLocalStorage()) return false;
  try {
    if (window.localStorage.getItem(VISITOR_STORAGE_KEY)) {
      return true;
    }
    const convRaw = window.localStorage.getItem(CONVERSATIONS_KEY_REF);
    if (convRaw) {
      const parsed = JSON.parse(convRaw) as { conversations?: unknown[] };
      if (Array.isArray(parsed?.conversations) && parsed.conversations.length > 0) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function readGuestAuthState(): GuestAuthState {
  if (!canUseLocalStorage()) return emptyGuestAuthState();
  try {
    const raw = window.localStorage.getItem(GUEST_AUTH_STORAGE_KEY);
    if (!raw) return emptyGuestAuthState();
    const p = JSON.parse(raw) as Partial<GuestAuthState>;
    if (!p || p.version !== 1) return emptyGuestAuthState();
    return {
      version: 1,
      userMessageCount:
        typeof p.userMessageCount === "number" && Number.isFinite(p.userMessageCount) && p.userMessageCount >= 0
          ? Math.floor(p.userMessageCount)
          : 0,
      promptShownCount:
        typeof p.promptShownCount === "number" && Number.isFinite(p.promptShownCount) && p.promptShownCount >= 0
          ? Math.floor(p.promptShownCount)
          : 0,
      dismissCount:
        typeof p.dismissCount === "number" && Number.isFinite(p.dismissCount) && p.dismissCount >= 0
          ? Math.floor(p.dismissCount)
          : 0,
      dismissedAtMessageCount:
        typeof p.dismissedAtMessageCount === "number" && Number.isFinite(p.dismissedAtMessageCount)
          ? Math.floor(p.dismissedAtMessageCount)
          : null,
      dismissedAt: typeof p.dismissedAt === "string" ? p.dismissedAt : null,
      autoPromptMuted: Boolean(p.autoPromptMuted),
      lastPromptShownAt: typeof p.lastPromptShownAt === "string" ? p.lastPromptShownAt : null,
      migratedToUserId: typeof p.migratedToUserId === "string" ? p.migratedToUserId : null,
      migratedAt: typeof p.migratedAt === "string" ? p.migratedAt : null,
    };
  } catch {
    return emptyGuestAuthState();
  }
}

export function writeGuestAuthState(state: GuestAuthState): void {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.setItem(GUEST_AUTH_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // non-fatal
  }
}

export function recordGuestUserMessage(): GuestAuthState {
  const prev = readGuestAuthState();
  const next: GuestAuthState = {
    ...prev,
    userMessageCount: prev.userMessageCount + 1,
  };
  writeGuestAuthState(next);
  // Any submitted message confirms the user is active in Chat-First.
  markVisitorEnteredChat();
  return next;
}

export function shouldShowGuestAuthPrompt(
  state: GuestAuthState,
  nowMs: number = Date.now()
): boolean {
  if (state.autoPromptMuted) return false;
  if (state.userMessageCount < FIRST_PROMPT_THRESHOLD) return false;
  if (state.dismissCount >= MAX_AUTO_DISMISSALS) return false;
  // Never yet dismissed: show on message 3+ once AI is idle.
  if (state.dismissedAtMessageCount === null || !state.dismissedAt) {
    return true;
  }
  // After 1st dismissal: require BOTH +10 additional messages AND 24 hours elapsed.
  const msgsSince = state.userMessageCount - state.dismissedAtMessageCount;
  const dismissedMs = Date.parse(state.dismissedAt);
  if (!Number.isFinite(dismissedMs)) return false;
  const elapsedMs = nowMs - dismissedMs;
  return msgsSince >= REPROMPT_ADDITIONAL_MESSAGES && elapsedMs >= REPROMPT_COOLDOWN_MS;
}

export function markGuestPromptShown(): GuestAuthState {
  const prev = readGuestAuthState();
  const now = new Date().toISOString();
  const next: GuestAuthState = {
    ...prev,
    promptShownCount: prev.promptShownCount + 1,
    lastPromptShownAt: now,
  };
  writeGuestAuthState(next);
  return next;
}

export function dismissGuestPrompt(nowMs: number = Date.now()): GuestAuthState {
  const prev = readGuestAuthState();
  const nextDismissCount = prev.dismissCount + 1;
  const permanentlyMuted = nextDismissCount >= MAX_AUTO_DISMISSALS;
  const next: GuestAuthState = {
    ...prev,
    dismissCount: nextDismissCount,
    dismissedAtMessageCount: prev.userMessageCount,
    dismissedAt: new Date(nowMs).toISOString(),
    autoPromptMuted: permanentlyMuted,
  };
  writeGuestAuthState(next);
  return next;
}

export function markGuestMigrated(userId: string): GuestAuthState {
  const prev = readGuestAuthState();
  const next: GuestAuthState = {
    ...prev,
    migratedToUserId: userId,
    migratedAt: new Date().toISOString(),
  };
  writeGuestAuthState(next);
  return next;
}

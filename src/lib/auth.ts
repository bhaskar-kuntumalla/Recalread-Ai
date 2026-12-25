/*
  MOCK AUTH (frontend prototype only)
  -----------------------------------
  This is a localStorage-based mock for demo flows.
  It is NOT real authentication and MUST be replaced with Supabase Auth
  (or another real provider) before production use.
*/

export type MockUser = {
  name: string;
  email: string;
  purpose?: string;
  goals?: string[];
  contentTypes?: string[];
  dailyTime?: string;
  // legacy/simple fields (kept for compatibility)
  language?: string;
  responseStyle?: string;
  // multilingual preference fields (frontend mock)
  primaryLanguage?: string;
  inputLanguage?: string;
  responseLanguage?: string;
  scriptPreference?: "native" | "roman";
  explanationStyle?: string;
  mixedLanguageMode?: boolean;
  voiceLanguage?: string;
  autoDetectEnabled?: boolean;
  onboarded?: boolean;
};

const USER_KEY = "rr_mock_user";
const SESSION_KEY = "rr_mock_session";

function canUseStorage() {
  return typeof window !== "undefined";
}

export function getMockUser(): MockUser | null {
  if (!canUseStorage()) return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw) as MockUser; } catch { return null; }
}

export function isMockAuthenticated(): boolean {
  if (!canUseStorage()) return false;
  return localStorage.getItem(SESSION_KEY) === "1" && !!getMockUser();
}

export function mockSignUp(data: { name: string; email: string; password: string }): { ok: boolean; error?: string } {
  if (!canUseStorage()) return { ok: false, error: "Storage unavailable." };
  const name = data.name.trim();
  const email = data.email.trim().toLowerCase();
  if (!name || !email || !data.password) return { ok: false, error: "All fields are required." };
  const user: MockUser = { name, email, onboarded: false };
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  // store password only for mock demo (NOT secure, NOT for production)
  localStorage.setItem("rr_mock_pw", data.password);
  localStorage.setItem(SESSION_KEY, "1");
  return { ok: true };
}

export function mockSignIn(data: { email: string; password: string }): { ok: boolean; error?: string } {
  if (!canUseStorage()) return { ok: false, error: "Storage unavailable." };
  const user = getMockUser();
  const email = data.email.trim().toLowerCase();
  const pw = localStorage.getItem("rr_mock_pw");
  if (!user || user.email !== email) return { ok: false, error: "No account found for this email. Please register first." };
  if (pw !== data.password) return { ok: false, error: "Incorrect password. Please try again." };
  localStorage.setItem(SESSION_KEY, "1");
  return { ok: true };
}

export function mockSignOut() {
  if (!canUseStorage()) return;
  localStorage.removeItem(SESSION_KEY);
}

export function mockUpdateUser(patch: Partial<MockUser>) {
  if (!canUseStorage()) return;
  const user = getMockUser();
  if (!user) return;
  localStorage.setItem(USER_KEY, JSON.stringify({ ...user, ...patch }));
}

export function mockResetPassword(email: string): { ok: boolean; error?: string } {
  if (!canUseStorage()) return { ok: false, error: "Storage unavailable." };
  const user = getMockUser();
  if (!user || user.email !== email.trim().toLowerCase()) {
    // Don't reveal account existence in real apps; for demo we give a friendly message.
    return { ok: true };
  }
  return { ok: true };
}

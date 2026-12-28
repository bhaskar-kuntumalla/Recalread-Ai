/*
  Frontend language preference store (mock/local only).
  - Stores global preferences in localStorage.
  - Supports per-chat override (session-only in memory/localStorage key).
  - No real backend sync. Replace with real user profile persistence later.
*/

import { ExplanationStyle } from "./languages";
import { scopedStorageKey } from "@/lib/storage-scope";

export type ScriptPreference = "native" | "roman";
export type InputLanguageSetting = "auto" | string; // "auto" or language id
export type ResponseLanguageSetting = "same_as_input" | string; // "same_as_input" or language id

export type LanguagePreferences = {
  primaryLanguage: string; // language id
  inputLanguage: InputLanguageSetting;
  responseLanguage: ResponseLanguageSetting;
  scriptPreference: ScriptPreference;
  explanationStyle: ExplanationStyle;
  mixedLanguageMode: boolean;
  voiceLanguage: string; // language id
  autoDetectEnabled: boolean;
};

export const DEFAULT_LANGUAGE_PREFERENCES: LanguagePreferences = {
  primaryLanguage: "en",
  inputLanguage: "auto",
  responseLanguage: "same_as_input",
  scriptPreference: "native",
  explanationStyle: "simple",
  mixedLanguageMode: false,
  voiceLanguage: "en",
  autoDetectEnabled: true,
};

const PREF_KEY = "rr_language_prefs";
const CHAT_OVERRIDE_KEY = "rr_chat_language_override";

function canUseStorage() {
  return typeof window !== "undefined";
}

export function getLanguagePreferences(): LanguagePreferences {
  if (!canUseStorage()) return DEFAULT_LANGUAGE_PREFERENCES;
  try {
    const raw = localStorage.getItem(scopedStorageKey(PREF_KEY));
    if (!raw) return DEFAULT_LANGUAGE_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<LanguagePreferences>;
    return { ...DEFAULT_LANGUAGE_PREFERENCES, ...parsed };
  } catch {
    return DEFAULT_LANGUAGE_PREFERENCES;
  }
}

export function setLanguagePreferences(patch: Partial<LanguagePreferences>): LanguagePreferences {
  const next = { ...getLanguagePreferences(), ...patch };
  if (canUseStorage()) localStorage.setItem(scopedStorageKey(PREF_KEY), JSON.stringify(next));
  return next;
}

export function resetLanguagePreferences(): LanguagePreferences {
  if (canUseStorage()) localStorage.removeItem(scopedStorageKey(PREF_KEY));
  return DEFAULT_LANGUAGE_PREFERENCES;
}

export type ChatLanguageOverride = {
  responseLanguage: ResponseLanguageSetting;
  explanationStyle?: ExplanationStyle;
  scriptPreference?: ScriptPreference;
};

export function getChatLanguageOverride(): ChatLanguageOverride | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(scopedStorageKey(CHAT_OVERRIDE_KEY));
    if (!raw) return null;
    return JSON.parse(raw) as ChatLanguageOverride;
  } catch {
    return null;
  }
}

export function setChatLanguageOverride(override: ChatLanguageOverride | null) {
  if (!canUseStorage()) return;
  if (!override) localStorage.removeItem(scopedStorageKey(CHAT_OVERRIDE_KEY));
  else localStorage.setItem(scopedStorageKey(CHAT_OVERRIDE_KEY), JSON.stringify(override));
}

export function getEffectiveResponseLanguage(override?: ChatLanguageOverride | null): ResponseLanguageSetting {
  const prefs = getLanguagePreferences();
  return override?.responseLanguage || prefs.responseLanguage;
}

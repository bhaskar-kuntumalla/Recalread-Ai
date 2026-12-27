/*
  Language catalog for RecallRead AI (frontend).
  Supports native scripts and Romanized/mixed options.
  No real translation/detection is performed by this module.
*/

export type ScriptType = "native" | "roman" | "mixed";
export type LanguageKind = "native" | "mixed";

export type LanguageOption = {
  id: string; // stable key
  label: string;
  description?: string;
  kind: LanguageKind;
  script: ScriptType;
  /** BCP-47-ish hint for future TTS/STT integration (not used for real detection now) */
  localeHint?: string;
  /** For mixed languages, the base language name */
  base?: string;
};

export const NATIVE_LANGUAGES: LanguageOption[] = [
  { id: "en", label: "English", kind: "native", script: "native", localeHint: "en-IN", description: "English" },
  { id: "te", label: "Telugu", kind: "native", script: "native", localeHint: "te-IN", description: "తెలుగు" },
  { id: "hi", label: "Hindi", kind: "native", script: "native", localeHint: "hi-IN", description: "हिन्दी" },
  { id: "ta", label: "Tamil", kind: "native", script: "native", localeHint: "ta-IN", description: "தமிழ்" },
  { id: "kn", label: "Kannada", kind: "native", script: "native", localeHint: "kn-IN", description: "ಕನ್ನಡ" },
  { id: "ml", label: "Malayalam", kind: "native", script: "native", localeHint: "ml-IN", description: "മലയാളം" },
  { id: "bn", label: "Bengali", kind: "native", script: "native", localeHint: "bn-IN", description: "বাংলা" },
  { id: "mr", label: "Marathi", kind: "native", script: "native", localeHint: "mr-IN", description: "मराठी" },
  { id: "gu", label: "Gujarati", kind: "native", script: "native", localeHint: "gu-IN", description: "ગુજરાતી" },
  { id: "pa", label: "Punjabi", kind: "native", script: "native", localeHint: "pa-IN", description: "ਪੰਜਾਬੀ" },
  { id: "or", label: "Odia", kind: "native", script: "native", localeHint: "or-IN", description: "ଓଡ଼ିଆ" },
  { id: "ur", label: "Urdu", kind: "native", script: "native", localeHint: "ur-IN", description: "اردو" },
];

export const MIXED_LANGUAGES: LanguageOption[] = [
  { id: "tanglish", label: "Tanglish", description: "Telugu + English (Roman script)", kind: "mixed", script: "roman", base: "Telugu" },
  { id: "hinglish", label: "Hinglish", description: "Hindi + English (Roman script)", kind: "mixed", script: "roman", base: "Hindi" },
  { id: "te-en", label: "Telugu + English", description: "తెలుగు + English (Natural mix)", kind: "mixed", script: "mixed", localeHint: "te-IN", base: "Telugu" },
  { id: "hi-en", label: "Hindi + English", description: "हिन्दी + English (Natural mix)", kind: "mixed", script: "mixed", localeHint: "hi-IN", base: "Hindi" },
  { id: "tenglish", label: "Tenglish", description: "Tamil + English (Roman script)", kind: "mixed", script: "mixed", base: "Tamil" },
  { id: "kanglish", label: "Kanglish", description: "Kannada + English (Roman script)", kind: "mixed", script: "mixed", base: "Kannada" },
  { id: "manglish", label: "Manglish", description: "Malayalam + English (Roman script)", kind: "mixed", script: "mixed", base: "Malayalam" },
  { id: "benglish", label: "Benglish", description: "Bengali + English (Roman script)", kind: "mixed", script: "mixed", base: "Bengali" },
];

export const ALL_LANGUAGES: LanguageOption[] = [...NATIVE_LANGUAGES, ...MIXED_LANGUAGES];

export const RESPONSE_LANGUAGE_OPTIONS = [
  { id: "same_as_input", label: "Auto Detect (default)" },
  ...NATIVE_LANGUAGES.map((l) => ({ id: l.id, label: l.label })),
  ...MIXED_LANGUAGES.map((l) => ({ id: l.id, label: `${l.label} (${l.description})` })),
];

export type ExplanationStyle =
  | "simple"
  | "detailed"
  | "academic"
  | "step_by_step"
  | "beginner_friendly"
  | "exam_ready";

export const EXPLANATION_STYLES: { id: ExplanationStyle; label: string; description: string }[] = [
  { id: "simple", label: "Simple Explanation", description: "Easy words, no jargon" },
  { id: "detailed", label: "Detailed Explanation", description: "Thorough with context" },
  { id: "academic", label: "Academic / Textbook Style", description: "Formal and precise" },
  { id: "step_by_step", label: "Step-by-Step", description: "Break it into steps" },
  { id: "beginner_friendly", label: "Beginner Friendly", description: "Assumes no prior knowledge" },
  { id: "exam_ready", label: "Short Exam-Ready Answer", description: "Concise, key points" },
];

export function getLanguageById(id: string | undefined | null): LanguageOption | undefined {
  if (!id) return undefined;
  return ALL_LANGUAGES.find((l) => l.id === id);
}

export function getLanguageLabel(id: string | undefined | null): string {
  if (!id) return "Auto Detect";
  if (id === "same_as_input" || id === "auto") return "Auto Detect";
  return getLanguageById(id)?.label ?? id;
}

export function getStyleLabel(id: ExplanationStyle | string | undefined | null): string {
  return EXPLANATION_STYLES.find((s) => s.id === id)?.label ?? "Simple Explanation";
}

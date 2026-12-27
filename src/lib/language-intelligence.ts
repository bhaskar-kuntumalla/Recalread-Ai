// Centralized Smart Language Intelligence for RecallRead AI.
// Single source of truth for auto-detection, prompt instructions, and BCP-47 mapping
// across Normal Chat, Streaming Chat, PDF Document Chat, Summary, Flashcards, Quiz, STT, and TTS.

import { getLanguageLabel, type ExplanationStyle } from "./languages";

export type DetectedStyle =
  | "en"
  | "te"
  | "tanglish"
  | "hi"
  | "hinglish"
  | "te-en"
  | "hi-en"
  | "ta"
  | "tenglish"
  | "kn"
  | "kanglish"
  | "ml"
  | "manglish"
  | "bn"
  | "benglish"
  | "mr"
  | "gu"
  | "pa"
  | "or"
  | "ur";

export type ResolvedLanguage = {
  id: string;
  label: string;
  sarvamCode: string;
  isAutoDetected: boolean;
  promptInstruction: string;
};

const SCRIPT_PATTERNS: Array<{ id: DetectedStyle; re: RegExp }> = [
  { id: "te", re: /[\u0C00-\u0C7F]/ },
  { id: "ta", re: /[\u0B80-\u0BFF]/ },
  { id: "kn", re: /[\u0C80-\u0CFF]/ },
  { id: "ml", re: /[\u0D00-\u0D7F]/ },
  { id: "bn", re: /[\u0980-\u09FF]/ },
  { id: "gu", re: /[\u0A80-\u0AFF]/ },
  { id: "pa", re: /[\u0A00-\u0A7F]/ },
  { id: "or", re: /[\u0B00-\u0B7F]/ },
  { id: "hi", re: /[\u0900-\u097F]/ },
  { id: "ur", re: /[\u0600-\u06FF]/ },
];

const ROMANIZED_MARKERS: Array<{ id: DetectedStyle; words: Set<string> }> = [
  {
    id: "tanglish",
    words: new Set([
      "cheyyi", "cheppu", "cheppandi", "enti", "emiti", "ela", "undi", "ledu",
      "chala", "nenu", "meeru", "manam", "oka", "ante", "lo", "ni", "ki", "kuda",
      "gurinchi", "telugu", "telugulo", "ardham", "explain cheyyi", "ivvu", "ivvandi",
      "kavali", "undhi", "ledhu", "avunu", "kadhu", "mari", "kani", "enduku", "ekkada",
      "eppudu", "evaru", "chudandi", "rayandi", "nerchukovali",
    ]),
  },
  {
    id: "hinglish",
    words: new Set([
      "samjhao", "batao", "bataiye", "kya", "kaise", "hai", "hain", "nahi", "mera",
      "meri", "mere", "tum", "aap", "bahut", "aur", "mein", "ko", "ka", "ki", "ke",
      "liya", "liye", "wala", "wali", "kyu", "kyun", "kahan", "kab", "kaun", "achha",
      "theek", "zaroor", "hindi", "hinglish", "matlab", "sikhao", "likho",
    ]),
  },
  {
    id: "tenglish",
    words: new Set([
      "sollu", "sollunga", "enna", "epdi", "eppadi", "illa", "iruku", "irukku",
      "nalla", "romba", "naan", "neenga", "unga", "athu", "ithu", "yen", "enga",
      "eppo", "puriyala", "tamizh", "tamil",
    ]),
  },
  {
    id: "kanglish",
    words: new Set([
      "heli", "helu", "yenu", "enu", "hege", "ide", "illa", "nanu", "neevu",
      "bahala", "tumba", "adu", "idu", "yake", "elli", "yavaga", "arthavagilla",
    ]),
  },
  {
    id: "manglish",
    words: new Set([
      "parayu", "parayamo", "enthu", "enthanu", "engane", "undu", "illa", "njan",
      "ningal", "vallare", "athu", "ithu", "entha", "evide", "eppol", "manasilayilla",
    ]),
  },
];

const ID_TO_SARVAM_CODE: Record<string, string> = {
  en: "en-IN",
  te: "te-IN",
  "te-en": "te-IN",
  tanglish: "te-IN",
  hi: "hi-IN",
  "hi-en": "hi-IN",
  hinglish: "hi-IN",
  ta: "ta-IN",
  tenglish: "ta-IN",
  kn: "kn-IN",
  kanglish: "kn-IN",
  ml: "ml-IN",
  manglish: "ml-IN",
  bn: "bn-IN",
  benglish: "bn-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  pa: "pa-IN",
  or: "od-IN",
  ur: "en-IN",
};

/**
 * Lightweight, honest heuristic language/style detector.
 * Identifies native Indian scripts, Romanized mixed languages (Tanglish, Hinglish, etc.),
 * and falls back to English.
 */
export function detectLanguageFromText(text: string): DetectedStyle {
  const sample = (text || "").trim();
  if (!sample) return "en";

  const hasLatin = /[a-zA-Z]{2,}/.test(sample);

  for (const hint of SCRIPT_PATTERNS) {
    if (hint.re.test(sample)) {
      if (hint.id === "te" && hasLatin) return "te-en";
      if (hint.id === "hi" && hasLatin) return "hi-en";
      return hint.id;
    }
  }

  const lower = sample.toLowerCase();
  const tokens = lower.split(/[^a-z0-9']+/).filter(Boolean);

  // Explicit request phrases take priority (e.g., "explain in tanglish")
  if (/\b(in tanglish|tanglish lo|telugu\s*\+\s*english)\b/i.test(lower)) return "tanglish";
  if (/\b(in telugu|telugulo)\b/i.test(lower)) return "te";
  if (/\b(in hinglish|hindi\s*\+\s*english)\b/i.test(lower)) return "hinglish";
  if (/\b(in hindi)\b/i.test(lower)) return "hi";
  if (/\b(in english)\b/i.test(lower)) return "en";

  let bestId: DetectedStyle | null = null;
  let bestScore = 0;

  for (const group of ROMANIZED_MARKERS) {
    let score = 0;
    for (const token of tokens) {
      if (group.words.has(token)) {
        // Longer distinctive words carry higher weight than 2-letter particles like "lo"/"ni"/"ki"
        score += token.length >= 4 ? 2 : 1;
      }
    }
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestId = group.id;
    }
  }

  return bestId ?? "en";
}

function buildLanguageInstruction(langId: string): string {
  switch (langId) {
    case "tanglish":
      return [
        "Respond in natural Tanglish (Telugu written in Roman/English script mixed naturally with English technical terms).",
        'Style example: "Python lo loops ante oka task ni multiple times execute cheyyadaniki use chestham."',
        "Do NOT translate technical terms (like loops, functions, variables, algorithms, APIs) into Telugu. Do NOT switch to Telugu script unless the user did.",
      ].join(" ");
    case "hinglish":
      return [
        "Respond in natural Hinglish (Hindi written in Roman/English script mixed naturally with English technical terms).",
        'Style example: "Python mein loops ek hi task ko multiple times execute karne ke liye use hote hain."',
        "Do NOT translate technical terms into Hindi. Keep the tone clear and natural.",
      ].join(" ");
    case "te-en":
      return [
        "Respond in a natural Telugu + English mix. Use Telugu script (తెలుగు) for conversational explanation while keeping technical terms, code keywords, formulas, and key English nouns naturally in English.",
        "Do not blindly translate or transliterate everything into pure Telugu.",
      ].join(" ");
    case "hi-en":
      return [
        "Respond in a natural Hindi + English mix. Use Devanagari script (हिन्दी) for conversational explanation while keeping technical terms, code keywords, formulas, and key English nouns naturally in English.",
        "Do not blindly translate everything into pure Hindi.",
      ].join(" ");
    case "te":
      return "Respond in clear, natural Telugu (తెలుగు script). Keep code keywords, formulas, and standard technical terms readable.";
    case "hi":
      return "Respond in clear, natural Hindi (हिन्दी / Devanagari script). Keep code keywords, formulas, and standard technical terms readable.";
    case "en":
      return "Respond in clear, natural English.";
    default: {
      const label = getLanguageLabel(langId);
      return `Respond in natural ${label}. Preserve technical terms, formulas, and code keywords accurately.`;
    }
  }
}

export function buildExplanationStyleInstruction(style?: ExplanationStyle | string | null): string {
  switch (style) {
    case "detailed":
      return "Explanation style: detailed and thorough with helpful context.";
    case "academic":
      return "Explanation style: academic and textbook-precise.";
    case "step_by_step":
      return "Explanation style: break the explanation into clear numbered steps.";
    case "beginner_friendly":
      return "Explanation style: beginner-friendly, assuming no prior knowledge.";
    case "exam_ready":
      return "Explanation style: concise, exam-ready bullet points with key definitions.";
    case "simple":
    default:
      return "Explanation style: simple, clear language.";
  }
}

/**
 * Resolves the effective language preference and produces a prompt instruction
 * plus the closest Sarvam BCP-47 language code for TTS/STT compatibility.
 */
export function resolveLanguagePreference(
  preference: string | null | undefined,
  userText: string,
  style?: ExplanationStyle | string | null
): ResolvedLanguage {
  const normalized = (preference || "auto").trim().toLowerCase();
  const isAuto = !normalized || normalized === "auto" || normalized === "same_as_input";

  const effectiveId = isAuto ? detectLanguageFromText(userText) : normalized;
  const sarvamCode = ID_TO_SARVAM_CODE[effectiveId] ?? "en-IN";
  const label = getLanguageLabel(effectiveId);

  const autoNote = isAuto
    ? `Auto-detected user language/style as ${label}. Match the user's exact language and mixing style naturally. `
    : "";

  const styleNote = style ? ` ${buildExplanationStyleInstruction(style)}` : "";

  return {
    id: effectiveId,
    label,
    sarvamCode,
    isAutoDetected: isAuto,
    promptInstruction: `${autoNote}${buildLanguageInstruction(effectiveId)}${styleNote}`.trim(),
  };
}

export function getSarvamCodeForPreference(
  preference: string | null | undefined,
  fallbackText?: string
): string {
  const normalized = (preference || "auto").trim().toLowerCase();
  if (!normalized || normalized === "auto" || normalized === "same_as_input") {
    const detected = detectLanguageFromText(fallbackText || "");
    return ID_TO_SARVAM_CODE[detected] ?? "en-IN";
  }
  return ID_TO_SARVAM_CODE[normalized] ?? "en-IN";
}

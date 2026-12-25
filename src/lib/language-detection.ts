/*
  Mock language detection interface.
  IMPORTANT: This is NOT a real AI language detector.
  It uses simple heuristics only for demo UX and is clearly labeled as mock.
  Replace with a real detection service (e.g., Sarvam/other backend API) later.
*/

import { ALL_LANGUAGES } from "./languages";

export type DetectionResult = {
  languageId: string; // detected or fallback
  confidence: number; // 0..1 (mock)
  isMock: true;
  note: string;
};

const SCRIPT_HINTS: { id: string; re: RegExp }[] = [
  { id: "te", re: /[\u0C00-\u0C7F]/ },
  { id: "hi", re: /[\u0900-\u097F]/ }, // Devanagari (Hindi/Marathi share; default to Hindi)
  { id: "ta", re: /[\u0B80-\u0BFF]/ },
  { id: "kn", re: /[\u0C80-\u0CFF]/ },
  { id: "ml", re: /[\u0D00-\u0D7F]/ },
  { id: "bn", re: /[\u0980-\u09FF]/ },
  { id: "gu", re: /[\u0A80-\u0AFF]/ },
  { id: "pa", re: /[\u0A00-\u0A7F]/ },
  { id: "or", re: /[\u0B00-\u0B7F]/ },
  { id: "ur", re: /[\u0600-\u06FF]/ },
];

export function detectLanguageMock(text: string): DetectionResult {
  const sample = (text || "").trim();
  if (!sample) {
    return { languageId: "en", confidence: 0, isMock: true, note: "Mock detection: empty input, defaulted to English." };
  }
  for (const hint of SCRIPT_HINTS) {
    if (hint.re.test(sample)) {
      const lang = ALL_LANGUAGES.find((l) => l.id === hint.id);
      return {
        languageId: hint.id,
        confidence: 0.6,
        isMock: true,
        note: `Mock detection: matched ${lang?.label ?? hint.id} script heuristic (not AI).`,
      };
    }
  }
  // Roman script heuristic: look for common mixed-language markers (very rough/demo only)
  const lower = sample.toLowerCase();
  const markers: { id: string; words: string[] }[] = [
    { id: "tanglish", words: ["undi", "ledu", "chala", "enti", "ela", "nenu", "meeru"] },
    { id: "hinglish", words: ["hai", "nahi", "kya", "kaise", "mera", "tum", "bahut"] },
    { id: "tenglish", words: ["illa", "iruku", "enna", "epdi", "nalla"] },
    { id: "kanglish", words: ["ide", "illa", "hegide", "nanu", "bahala"] },
    { id: "manglish", words: ["undu", "illa", "enthu", "njan", "vallare"] },
  ];
  for (const m of markers) {
    if (m.words.some((w) => lower.includes(w))) {
      return { languageId: m.id, confidence: 0.35, isMock: true, note: "Mock detection: rough Romanized keyword heuristic (not AI)." };
    }
  }
  return { languageId: "en", confidence: 0.4, isMock: true, note: "Mock detection: defaulted to English/Roman script (not AI)." };
}

export interface LanguageDetectionService {
  detect(text: string): Promise<DetectionResult> | DetectionResult;
}

export const mockLanguageDetectionService: LanguageDetectionService = {
  detect(text: string) {
    return detectLanguageMock(text);
  },
};

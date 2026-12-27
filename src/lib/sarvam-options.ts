// Official Sarvam Mayura + Bulbul language/voice catalog.
// Sources:
// - https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura
// - https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices
// - https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul
// Every voice below was also verified with a live Bulbul v4 Flash request.

export type SarvamVoice = {
  id: string;
  label: string;
};

export type SarvamLanguage = {
  id: string;
  code: string;
  label: string;
  nativeLabel: string;
  voices: SarvamVoice[];
};

export const SARVAM_LANGUAGES: SarvamLanguage[] = [
  {
    id: "en",
    code: "en-IN",
    label: "English",
    nativeLabel: "English",
    voices: [
      { id: "simran_en_customer", label: "Simran · Customer" },
      { id: "shubh_en_narration", label: "Shubh · Narration" },
    ],
  },
  {
    id: "te",
    code: "te-IN",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    voices: [
      { id: "kavitha_te_narration", label: "Kavitha · Narration" },
      { id: "sravani_te_companion", label: "Sravani · Companion" },
      { id: "tarun_te_narration", label: "Tarun · Narration" },
    ],
  },
  {
    id: "hi",
    code: "hi-IN",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    voices: [
      { id: "ishita_hi_edtech", label: "Ishita · EdTech" },
      { id: "shubh_hi_customer", label: "Shubh · Customer" },
      { id: "ritu_hi_edtech", label: "Ritu · EdTech" },
    ],
  },
  {
    id: "ta",
    code: "ta-IN",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    voices: [
      { id: "meenakshi_ta_narration", label: "Meenakshi · Narration" },
      { id: "gokul_ta_narration", label: "Gokul · Narration" },
      { id: "vijay_ta_narration", label: "Vijay · Narration" },
    ],
  },
  {
    id: "kn",
    code: "kn-IN",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    voices: [
      { id: "chaitra_kn_narration", label: "Chaitra · Narration" },
      { id: "chaitra_kn_conversation", label: "Chaitra · Conversation" },
      { id: "chetan_kn_conversation", label: "Chetan · Conversation" },
    ],
  },
  {
    id: "ml",
    code: "ml-IN",
    label: "Malayalam",
    nativeLabel: "മലയാളം",
    voices: [
      { id: "anagha_ml_companion", label: "Anagha · Companion" },
      { id: "nimisha_ml_companion", label: "Nimisha · Companion" },
    ],
  },
  {
    id: "bn",
    code: "bn-IN",
    label: "Bengali",
    nativeLabel: "বাংলা",
    voices: [
      { id: "roopa_bn_conversational", label: "Roopa · Conversational" },
      { id: "arnab_bn_conversation", label: "Arnab · Conversation" },
    ],
  },
  {
    id: "mr",
    code: "mr-IN",
    label: "Marathi",
    nativeLabel: "मराठी",
    voices: [
      { id: "ishita_mr_conversational", label: "Ishita · Conversational" },
      { id: "mrunal_mr_narration", label: "Mrunal · Narration" },
    ],
  },
  {
    id: "gu",
    code: "gu-IN",
    label: "Gujarati",
    nativeLabel: "ગુજરાતી",
    voices: [
      { id: "pooja_gu_customer", label: "Pooja · Customer" },
      { id: "bhavik_gu_conversation", label: "Bhavik · Conversation" },
    ],
  },
  {
    id: "pa",
    code: "pa-IN",
    label: "Punjabi",
    nativeLabel: "ਪੰਜਾਬੀ",
    voices: [
      { id: "anand_pa_conversation", label: "Anand · Conversation" },
      { id: "harpreet_pa_narration", label: "Harpreet · Narration" },
    ],
  },
  {
    id: "or",
    code: "od-IN",
    label: "Odia",
    nativeLabel: "ଓଡ଼ିଆ",
    voices: [
      { id: "debasish_or_narration", label: "Debasish · Narration" },
      { id: "soumya_or_stories", label: "Soumya · Stories" },
    ],
  },
];

export const SARVAM_LANGUAGE_CODES = SARVAM_LANGUAGES.map((l) => l.code);

export function getSarvamLanguageByCode(code: string | null | undefined): SarvamLanguage | undefined {
  if (!code) return undefined;
  return SARVAM_LANGUAGES.find((l) => l.code === code);
}

export function getSarvamLanguageById(id: string | null | undefined): SarvamLanguage | undefined {
  if (!id) return undefined;
  return SARVAM_LANGUAGES.find((l) => l.id === id);
}

const APP_LANGUAGE_TO_SARVAM: Record<string, string> = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
  ta: "ta-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  bn: "bn-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  pa: "pa-IN",
  or: "od-IN",
  tanglish: "te-IN",
  "te-en": "te-IN",
  hinglish: "hi-IN",
  "hi-en": "hi-IN",
  tenglish: "ta-IN",
  kanglish: "kn-IN",
  manglish: "ml-IN",
  benglish: "bn-IN",
};

export function mapAppLanguageToSarvamCode(id: string | null | undefined): string | null {
  if (!id) return null;
  return APP_LANGUAGE_TO_SARVAM[id] ?? null;
}

export function detectSarvamLanguageFromText(text: string): string {
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN";
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn-IN";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml-IN";
  if (/[\u0980-\u09FF]/.test(text)) return "bn-IN";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN";
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa-IN";
  if (/[\u0B00-\u0B7F]/.test(text)) return "od-IN";
  return "en-IN";
}

/*
  Mock explanation service (frontend only).
  IMPORTANT: This does NOT call a real AI/translation model.
  It returns deterministic, clearly-labeled sample outputs for UI/demo.
  Replace with real Sarvam/LLM integration later.
*/

import { ExplanationStyle, getLanguageLabel, getStyleLabel } from "./languages";
import { LanguagePreferences } from "./language-preferences";

export type ExplainRequest = {
  text: string;
  targetLanguage: string; // language id or 'same_as_input'
  style: ExplanationStyle;
  sourceLabel?: string; // e.g. "Page 4"
  context?: string;
  preferences?: Partial<LanguagePreferences>;
};

export type ExplanationResultData = {
  originalText: string;
  detectedLanguage: string; // mock
  targetLanguage: string;
  style: ExplanationStyle;
  explanation: string;
  simpleExample: string;
  keyTakeaway: string;
  keywords: string[];
  sourceLabel?: string;
  isMock: boolean;
  note: string;
};

function pickKeywords(text: string): string[] {
  const words = (text || "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 5);
  const uniq: string[] = [];
  for (const w of words) {
    const k = w[0].toUpperCase() + w.slice(1).toLowerCase();
    if (!uniq.includes(k)) uniq.push(k);
    if (uniq.length >= 5) break;
  }
  return uniq.length ? uniq : ["Concept", "Example", "Key idea"];
}

function styleLead(style: ExplanationStyle): string {
  switch (style) {
    case "step_by_step":
      return "Step-by-step:";
    case "detailed":
      return "Detailed explanation:";
    case "academic":
      return "Academic explanation:";
    case "beginner_friendly":
      return "Beginner-friendly explanation:";
    case "exam_ready":
      return "Exam-ready answer:";
    default:
      return "Simple explanation:";
  }
}

function buildExplanation(text: string, targetLanguage: string, style: ExplanationStyle): string {
  const clean = (text || "").trim().replace(/\s+/g, " ");
  const base = clean.length > 220 ? clean.slice(0, 220) + "..." : clean || "the selected concept";
  const lead = styleLead(style);

  // Clearly labeled sample/mock outputs for a few key demo languages.
  if (targetLanguage === "tanglish") {
    if (style === "step_by_step") {
      return `${lead}\n1) Ee concept main idea enti ante: ${base}\n2) Simple ga cheppalante, idi real-life lo ela work avutundo chudali.\n3) Key point: technical terms English lo ne unchutamu, kani meaning easy ga ardham ayyela cheptamu. (Sample demo output)`;
    }
    return `${lead} Ee concept ni simple ga cheppalante: "${base}". Idi oka important idea. Dinni real example tho connect chesukunte easy ga gurthu untundi. Technical terms (like data, system, process) ni English lo ne preserve chestham. (Sample demo output)`;
  }
  if (targetLanguage === "te") {
    return `${lead} "${base}" అనే భావనను సులభంగా అర్థం చేసుకుంటే, ఇది ఒక ముఖ్యమైన విషయం. దీనిని దశలవారిగా చదివి, ఉదాహరణతో కలిపి నేర్చుకుంటే బాగా గుర్తుంటుంది. సాంకేతిక పదాలను అవసరమైన చోట English లోనే ఉంచాము. (నమూనా డెమో వివరణ)`;
  }
  if (targetLanguage === "hinglish") {
    return `${lead} Simple words me: "${base}". Is concept ka main idea samajhna important hai. Agar hum ise ek real-life example se connect karein, to yaad rakhna easy ho jata hai. Technical terms English me hi rakhe gaye hain. (Sample demo output)`;
  }
  if (targetLanguage === "hi") {
    return `${lead} "${base}" को सरल भाषा में समझें तो यह एक महत्वपूर्ण अवधारणा है। इसे उदाहरण और चरणों के साथ समझने पर याद रखना आसान होता है। तकनीकी शब्द जहाँ ज़रूरी हो, English में रखे गए हैं। (नमूना डेमो व्याख्या)`;
  }
  if (targetLanguage === "ta") {
    return `${lead} "${base}" என்பதை எளிமையாக சொன்னால், இது ஒரு முக்கியமான கருத்து. உதாரணத்துடன் படித்தால் எளிதில் நினைவில் இருக்கும். தொழில்நுட்ப சொற்கள் English-லேயே வைத்துள்ளோம். (மாதிரி டெமோ விளக்கம்)`;
  }
  if (targetLanguage === "en" || targetLanguage === "same_as_input") {
    if (style === "exam_ready") {
      return `${lead} ${base} This is the core idea; remember the definition, the purpose, and one example. (Sample demo output)`;
    }
    return `${lead} ${base} In plain terms, this means the idea can be understood by breaking it into its purpose, how it works, and why it matters. (Sample demo output)`;
  }
  // Generic fallback for other supported languages (mock placeholder, clearly labeled)
  const langLabel = getLanguageLabel(targetLanguage);
  return `${lead} [${langLabel} demo output] ${base} This is a sample explanation shown in the selected language mode. Connect a real translation/LLM service to generate actual ${langLabel} explanations. Technical terms are preserved in English where appropriate.`;
}

function buildExample(targetLanguage: string): string {
  const examples: Record<string, string> = {
    tanglish: "Example: Meeru daily photos teesukunte, phone gallery face patterns recognise chesinattu — adi ML laanti concept.",
    te: "ఉదాహరణ: మీ ఫోన్ ఫోటోల్లో ముఖాలను గుర్తించడం వంటి పనులు ఈ భావనకు మంచి ఉదాహరణ.",
    hinglish: "Example: Jaise phone gallery faces pehchaan leti hai, waise hi system data se pattern seekhta hai.",
    hi: "उदाहरण: जैसे आपका फोन फोटो में चेहरों को पहचान लेता है, वैसे ही सिस्टम डेटा से पैटर्न सीखता है।",
    ta: "உதாரணம்: உங்கள் மொபைல் புகைப்படங்களில் முகங்களை அடையாளம் காணுவது போன்றது.",
    en: "Example: Like a phone recognizing faces in photos by learning patterns from many images.",
    same_as_input: "Example: Like a phone recognizing faces in photos by learning patterns from many images.",
  };
  return examples[targetLanguage] || `Example: A real-world case would make this concept easier to remember. (Sample demo for ${getLanguageLabel(targetLanguage)})`;
}

export function generateMockExplanation(req: ExplainRequest): ExplanationResultData {
  const targetLanguage = req.targetLanguage || "en";
  const style = req.style || "simple";
  const text = req.text || "";
  return {
    originalText: text,
    detectedLanguage: "Mock: auto-detect not connected",
    targetLanguage,
    style,
    explanation: buildExplanation(text, targetLanguage, style),
    simpleExample: buildExample(targetLanguage),
    keyTakeaway: `Key takeaway (${getStyleLabel(style)}): focus on the core idea and remember it with one example.`,
    keywords: pickKeywords(text),
    sourceLabel: req.sourceLabel,
    isMock: true,
    note: "Sample/mock explanation only. Real AI translation/explanation requires a connected model/service.",
  };
}

export function generateMockChatReply(input: string, prefs: { responseLanguage: string; style: ExplanationStyle; mixed: boolean }): string {
  const lang = prefs.responseLanguage === "same_as_input" ? "en" : prefs.responseLanguage;
  const prefix = lang === "tanglish"
    ? "Sure, mee question ki simple ga answer istanu:"
    : lang === "te"
    ? "సరే, మీ ప్రశ్నకు సులభమైన సమాధానం:"
    : lang === "hinglish"
    ? "Sure, main aapke sawal ka simple answer deta hoon:"
    : lang === "hi"
    ? "ठीक है, मैं आपके सवाल का सरल उत्तर देता हूँ:"
    : "Sure — here is a clear answer:";
  const styleNote = `(${getStyleLabel(prefs.style)} style, ${getLanguageLabel(lang)}; sample mock response)`;
  return `${prefix} ${styleNote}\n\n${input.trim() ? `You asked: "${input.trim()}". ` : ""}This is a frontend demo response. When Sarvam/LLM services are connected, RecallRead AI will generate real ${getLanguageLabel(lang)} explanations grounded in your resources.${prefs.mixed ? " Technical terms will be preserved in English." : ""}`;
}

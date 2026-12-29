export type StudyStudioMode =
  | "revision_sheet"
  | "key_concepts"
  | "question_bank"
  | "study_guide";

export const STUDY_STUDIO_MODES: ReadonlySet<StudyStudioMode> = new Set([
  "revision_sheet",
  "key_concepts",
  "question_bank",
  "study_guide",
]);

export function isStudyStudioMode(mode: string): mode is StudyStudioMode {
  return STUDY_STUDIO_MODES.has(mode as StudyStudioMode);
}

export interface RevisionSheetOutput {
  overview: string;
  definitions: Array<{ term: string; definition: string; sourcePage: number | null }>;
  formulasOrPrinciples: Array<{ title: string; detail: string; sourcePage: number | null }>;
  importantFacts: Array<{ fact: string; sourcePage: number | null }>;
  examRevisionPoints: Array<{ point: string; sourcePage: number | null }>;
  commonlyConfused: Array<{
    conceptA: string;
    conceptB: string;
    difference: string;
    sourcePage: number | null;
  }>;
}

export interface KeyConceptItem {
  concept: string;
  simpleDefinition: string;
  detailedExplanation: string;
  example: string | null;
  sourcePage: number | null;
}

export interface QuestionBankItem {
  category: "short_answer" | "long_answer" | "conceptual" | "application";
  difficulty: "easy" | "medium" | "hard";
  question: string;
  modelAnswer: string;
  sourcePage: number | null;
}

export interface StudyGuideOutput {
  introduction: string;
  learningObjectives: string[];
  stepByStepExplanations: Array<{
    title: string;
    explanation: string;
    sourcePage: number | null;
  }>;
  importantSubtopics: Array<{
    title: string;
    summary: string;
    sourcePage: number | null;
  }>;
  examples: Array<{ title: string; detail: string; sourcePage: number | null }>;
  chapterRecap: string;
}

export type StudyStudioOutput =
  | { mode: "revision_sheet"; revisionSheet: RevisionSheetOutput }
  | { mode: "key_concepts"; concepts: KeyConceptItem[] }
  | { mode: "question_bank"; questions: QuestionBankItem[] }
  | { mode: "study_guide"; studyGuide: StudyGuideOutput };

export function extractStudioJsonObject(raw: string): Record<string, unknown> | null {
  const withoutThink = raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<think\b[^>]*>[\s\S]*$/gi, "")
    .trim();
  const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const cleaned = (fenced ? fenced[1] : withoutThink).trim();
  const stripTrailingCommas = (text: string) => text.replace(/,\s*([}\]])/g, "$1");

  try {
    const parsed = JSON.parse(stripTrailingCommas(cleaned));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(stripTrailingCommas(cleaned.slice(start, end + 1)));
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export interface SourcePageBounds {
  fromPage?: number | null;
  toPage?: number | null;
}

function parseSourcePage(val: unknown, bounds?: SourcePageBounds): number | null {
  if (typeof val === "number" && Number.isInteger(val) && val >= 1 && val <= 20000) {
    if (bounds?.fromPage && val < bounds.fromPage) return null;
    if (bounds?.toPage && val > bounds.toPage) return null;
    return val;
  }
  return null;
}

function nonEmptyString(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return !!val && typeof val === "object" && !Array.isArray(val);
}

export function buildStudyStudioPrompts(params: {
  mode: StudyStudioMode;
  contextText: string;
  languageLabel: string;
  promptInstruction: string;
  chapterLabel?: string;
  count?: number;
  difficulty?: string;
}): { systemPrompt: string; userPrompt: string } {
  const {
    mode,
    contextText,
    languageLabel,
    promptInstruction,
    chapterLabel,
    count = 6,
    difficulty = "medium",
  } = params;
  const scopeLabel = chapterLabel ? ` for "${chapterLabel}"` : "";

  if (mode === "revision_sheet") {
    return {
      systemPrompt: `You are RecallRead AI. Output ONLY valid JSON matching {"overview":"...","definitions":[{"term":"...","definition":"...","sourcePage":1}],"formulasOrPrinciples":[{"title":"...","detail":"...","sourcePage":1}],"importantFacts":[{"fact":"...","sourcePage":1}],"examRevisionPoints":[{"point":"...","sourcePage":1}],"commonlyConfused":[{"conceptA":"...","conceptB":"...","difference":"...","sourcePage":1}]}. Ground every item strictly in the provided document. Use null for sourcePage if unknown. Never invent page numbers or facts. ${promptInstruction}`,
      userPrompt: `Create a structured exam revision sheet${scopeLabel} (${languageLabel}) from the document below.\n\nDOCUMENT:\n${contextText}`,
    };
  }

  if (mode === "key_concepts") {
    return {
      systemPrompt: `You are RecallRead AI. Output ONLY valid JSON matching {"concepts":[{"concept":"...","simpleDefinition":"...","detailedExplanation":"...","example":"..."|null,"sourcePage":1}]}. Ground every concept strictly in the provided document. Use null for sourcePage if unknown. Never invent examples or page numbers. ${promptInstruction}`,
      userPrompt: `Extract up to ${count} key concepts and definitions${scopeLabel} (${languageLabel}) from the document below.\n\nDOCUMENT:\n${contextText}`,
    };
  }

  if (mode === "question_bank") {
    return {
      systemPrompt: `You are RecallRead AI. Output ONLY valid JSON matching {"questions":[{"category":"short_answer"|"long_answer"|"conceptual"|"application","difficulty":"easy"|"medium"|"hard","question":"...","modelAnswer":"...","sourcePage":1}]}. Include a mix of short_answer, long_answer, conceptual, and application questions. Ground every question and modelAnswer strictly in the document. Use null for sourcePage if unknown. ${promptInstruction}`,
      userPrompt: `Generate ${count} ${difficulty} question-bank items${scopeLabel} (${languageLabel}) from the document below.\n\nDOCUMENT:\n${contextText}`,
    };
  }

  return {
    systemPrompt: `You are RecallRead AI. Output ONLY valid JSON matching {"introduction":"...","learningObjectives":["..."],"stepByStepExplanations":[{"title":"...","explanation":"...","sourcePage":1}],"importantSubtopics":[{"title":"...","summary":"...","sourcePage":1}],"examples":[{"title":"...","detail":"...","sourcePage":1}],"chapterRecap":"..."}. Ground everything strictly in the provided document. Use null for sourcePage if unknown. ${promptInstruction}`,
    userPrompt: `Create a structured study guide${scopeLabel} (${languageLabel}) from the document below.\n\nDOCUMENT:\n${contextText}`,
  };
}

export function parseStudyStudioOutput(
  mode: StudyStudioMode,
  rawContent: string,
  bounds?: SourcePageBounds,
): StudyStudioOutput | null {
  const parsed = extractStudioJsonObject(rawContent);
  if (!parsed) return null;

  if (mode === "revision_sheet") {
    const overview = nonEmptyString(parsed.overview);
    if (!overview) return null;

    const definitions = (Array.isArray(parsed.definitions) ? parsed.definitions : [])
      .filter(isPlainObject)
      .map((d) => ({
        term: nonEmptyString(d.term),
        definition: nonEmptyString(d.definition),
        sourcePage: parseSourcePage(d.sourcePage, bounds),
      }))
      .filter((d) => d.term && d.definition);

    const formulasOrPrinciples = (
      Array.isArray(parsed.formulasOrPrinciples) ? parsed.formulasOrPrinciples : []
    )
      .filter(isPlainObject)
      .map((f) => ({
        title: nonEmptyString(f.title),
        detail: nonEmptyString(f.detail),
        sourcePage: parseSourcePage(f.sourcePage, bounds),
      }))
      .filter((f) => f.title && f.detail);

    const importantFacts = (
      Array.isArray(parsed.importantFacts) ? parsed.importantFacts : []
    )
      .filter(isPlainObject)
      .map((f) => ({
        fact: nonEmptyString(f.fact),
        sourcePage: parseSourcePage(f.sourcePage, bounds),
      }))
      .filter((f) => f.fact);

    const examRevisionPoints = (
      Array.isArray(parsed.examRevisionPoints) ? parsed.examRevisionPoints : []
    )
      .filter(isPlainObject)
      .map((p) => ({
        point: nonEmptyString(p.point),
        sourcePage: parseSourcePage(p.sourcePage, bounds),
      }))
      .filter((p) => p.point);

    const commonlyConfused = (
      Array.isArray(parsed.commonlyConfused) ? parsed.commonlyConfused : []
    )
      .filter(isPlainObject)
      .map((c) => ({
        conceptA: nonEmptyString(c.conceptA),
        conceptB: nonEmptyString(c.conceptB),
        difference: nonEmptyString(c.difference),
        sourcePage: parseSourcePage(c.sourcePage, bounds),
      }))
      .filter((c) => c.conceptA && c.conceptB && c.difference);

    if (
      definitions.length === 0 &&
      importantFacts.length === 0 &&
      examRevisionPoints.length === 0
    ) {
      return null;
    }

    return {
      mode: "revision_sheet",
      revisionSheet: {
        overview,
        definitions,
        formulasOrPrinciples,
        importantFacts,
        examRevisionPoints,
        commonlyConfused,
      },
    };
  }

  if (mode === "key_concepts") {
    const rawConcepts = Array.isArray(parsed.concepts) ? parsed.concepts : [];
    const concepts: KeyConceptItem[] = rawConcepts
      .filter(isPlainObject)
      .map((c) => ({
        concept: nonEmptyString(c.concept),
        simpleDefinition: nonEmptyString(c.simpleDefinition),
        detailedExplanation: nonEmptyString(c.detailedExplanation),
        example: nonEmptyString(c.example) || null,
        sourcePage: parseSourcePage(c.sourcePage, bounds),
      }))
      .filter((c) => c.concept && c.simpleDefinition);

    if (concepts.length === 0) return null;
    return { mode: "key_concepts", concepts };
  }

  if (mode === "question_bank") {
    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const validCategories = new Set([
      "short_answer",
      "long_answer",
      "conceptual",
      "application",
    ]);
    const validDiffs = new Set(["easy", "medium", "hard"]);

    const questions: QuestionBankItem[] = rawQuestions
      .filter(isPlainObject)
      .map((q) => ({
        category: (validCategories.has(String(q.category))
          ? String(q.category)
          : "short_answer") as QuestionBankItem["category"],
        difficulty: (validDiffs.has(String(q.difficulty))
          ? String(q.difficulty)
          : "medium") as QuestionBankItem["difficulty"],
        question: nonEmptyString(q.question),
        modelAnswer: nonEmptyString(q.modelAnswer),
        sourcePage: parseSourcePage(q.sourcePage, bounds),
      }))
      .filter((q) => q.question && q.modelAnswer);

    if (questions.length === 0) return null;
    return { mode: "question_bank", questions };
  }

  const introduction = nonEmptyString(parsed.introduction);
  const chapterRecap = nonEmptyString(parsed.chapterRecap);
  const learningObjectives = (
    Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : []
  )
    .map(nonEmptyString)
    .filter(Boolean);

  const stepByStepExplanations = (
    Array.isArray(parsed.stepByStepExplanations) ? parsed.stepByStepExplanations : []
  )
    .filter(isPlainObject)
    .map((s) => ({
      title: nonEmptyString(s.title),
      explanation: nonEmptyString(s.explanation),
      sourcePage: parseSourcePage(s.sourcePage, bounds),
    }))
    .filter((s) => s.title && s.explanation);

  const importantSubtopics = (
    Array.isArray(parsed.importantSubtopics) ? parsed.importantSubtopics : []
  )
    .filter(isPlainObject)
    .map((s) => ({
      title: nonEmptyString(s.title),
      summary: nonEmptyString(s.summary),
      sourcePage: parseSourcePage(s.sourcePage, bounds),
    }))
    .filter((s) => s.title && s.summary);

  const examples = (Array.isArray(parsed.examples) ? parsed.examples : [])
    .filter(isPlainObject)
    .map((e) => ({
      title: nonEmptyString(e.title),
      detail: nonEmptyString(e.detail),
      sourcePage: parseSourcePage(e.sourcePage, bounds),
    }))
    .filter((e) => e.title && e.detail);

  if (!introduction || (stepByStepExplanations.length === 0 && importantSubtopics.length === 0)) {
    return null;
  }

  return {
    mode: "study_guide",
    studyGuide: {
      introduction,
      learningObjectives,
      stepByStepExplanations,
      importantSubtopics,
      examples,
      chapterRecap,
    },
  };
}

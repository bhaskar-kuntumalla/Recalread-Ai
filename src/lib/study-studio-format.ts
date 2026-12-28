import type { StudyMaterialRecord } from "@/lib/repositories/local/learning.local";
import type { StudyStudioMode } from "@/lib/study-studio";

const MODE_LABELS: Record<StudyStudioMode, string> = {
  revision_sheet: "Revision Sheet",
  key_concepts: "Key Concepts",
  question_bank: "Question Bank",
  study_guide: "Study Guide",
};

export function getStudyModeLabel(mode: StudyStudioMode): string {
  return MODE_LABELS[mode];
}

export function safeStudioFilename(title: string, mode: StudyStudioMode): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "study-material"}-${mode}.md`;
}

function pageTag(page: number | null | undefined): string {
  return typeof page === "number" && page >= 1 ? ` [Page ${page}]` : "";
}

export function studyMaterialToMarkdown(record: StudyMaterialRecord): string {
  const lines: string[] = [
    `# ${record.title}`,
    "",
    `- **Type:** ${getStudyModeLabel(record.materialType)}`,
  ];
  if (record.fromPage || record.toPage) {
    lines.push(
      `- **Pages:** ${record.fromPage ?? 1}–${record.toPage ?? "end"}`,
    );
  }
  lines.push("");

  const c = record.content;
  if (c.mode === "revision_sheet") {
    const rs = c.revisionSheet;
    lines.push("## Overview", rs.overview, "");
    if (rs.definitions.length > 0) {
      lines.push("## Definitions");
      for (const d of rs.definitions) {
        lines.push(`- **${d.term}:** ${d.definition}${pageTag(d.sourcePage)}`);
      }
      lines.push("");
    }
    if (rs.formulasOrPrinciples.length > 0) {
      lines.push("## Formulas & Principles");
      for (const f of rs.formulasOrPrinciples) {
        lines.push(`- **${f.title}:** ${f.detail}${pageTag(f.sourcePage)}`);
      }
      lines.push("");
    }
    if (rs.importantFacts.length > 0) {
      lines.push("## Important Facts");
      for (const f of rs.importantFacts) {
        lines.push(`- ${f.fact}${pageTag(f.sourcePage)}`);
      }
      lines.push("");
    }
    if (rs.examRevisionPoints.length > 0) {
      lines.push("## Exam Revision Points");
      for (const p of rs.examRevisionPoints) {
        lines.push(`- ${p.point}${pageTag(p.sourcePage)}`);
      }
      lines.push("");
    }
    if (rs.commonlyConfused.length > 0) {
      lines.push("## Commonly Confused Concepts");
      for (const cc of rs.commonlyConfused) {
        lines.push(
          `- **${cc.conceptA} vs ${cc.conceptB}:** ${cc.difference}${pageTag(cc.sourcePage)}`,
        );
      }
      lines.push("");
    }
  } else if (c.mode === "key_concepts") {
    lines.push("## Key Concepts");
    for (const item of c.concepts) {
      lines.push(`### ${item.concept}${pageTag(item.sourcePage)}`);
      lines.push(`- **Simple Definition:** ${item.simpleDefinition}`);
      if (item.detailedExplanation) {
        lines.push(`- **Explanation:** ${item.detailedExplanation}`);
      }
      if (item.example) {
        lines.push(`- **Example:** ${item.example}`);
      }
      lines.push("");
    }
  } else if (c.mode === "question_bank") {
    lines.push("## Question Bank");
    c.questions.forEach((q, idx) => {
      lines.push(
        `### ${idx + 1}. ${q.question}${pageTag(q.sourcePage)}`,
        `- **Category:** ${q.category} · **Difficulty:** ${q.difficulty}`,
        `- **Model Answer:** ${q.modelAnswer}`,
        "",
      );
    });
  } else if (c.mode === "study_guide") {
    const sg = c.studyGuide;
    lines.push("## Introduction", sg.introduction, "");
    if (sg.learningObjectives.length > 0) {
      lines.push("## Learning Objectives");
      for (const obj of sg.learningObjectives) {
        lines.push(`- ${obj}`);
      }
      lines.push("");
    }
    if (sg.stepByStepExplanations.length > 0) {
      lines.push("## Step-by-Step Explanations");
      for (const step of sg.stepByStepExplanations) {
        lines.push(`### ${step.title}${pageTag(step.sourcePage)}`);
        lines.push(step.explanation, "");
      }
    }
    if (sg.importantSubtopics.length > 0) {
      lines.push("## Important Subtopics");
      for (const sub of sg.importantSubtopics) {
        lines.push(`- **${sub.title}:** ${sub.summary}${pageTag(sub.sourcePage)}`);
      }
      lines.push("");
    }
    if (sg.examples.length > 0) {
      lines.push("## Examples");
      for (const ex of sg.examples) {
        lines.push(`- **${ex.title}:** ${ex.detail}${pageTag(ex.sourcePage)}`);
      }
      lines.push("");
    }
    if (sg.chapterRecap) {
      lines.push("## Chapter Recap", sg.chapterRecap, "");
    }
  }

  return lines.join("\n").trim() + "\n";
}

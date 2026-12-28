"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import {
  addLearningNote,
  addStudyMaterial,
  deleteStudyMaterial,
  listLearningNotes,
  listStudyMaterials,
  updateStudyMaterial,
  type StudyMaterialRecord,
} from "@/lib/repositories/local/learning.local";
import {
  parseStudyStudioOutput,
  type StudyStudioMode,
  type StudyStudioOutput,
} from "@/lib/study-studio";
import {
  getStudyModeLabel,
  safeStudioFilename,
  studyMaterialToMarkdown,
} from "@/lib/study-studio-format";

interface StudyStudioPanelProps {
  bookId: string;
  bookTitle: string;
  documentId?: string;
  pageCount?: number | null;
  onSavedToNotes?: () => void;
}

const STUDIO_OPTIONS: Array<{
  mode: StudyStudioMode;
  title: string;
  description: string;
  icon: typeof FileText;
}> = [
  {
    mode: "revision_sheet",
    title: "Revision Sheet",
    description: "Condensed overview, definitions, formulas, and exam points.",
    icon: FileText,
  },
  {
    mode: "key_concepts",
    title: "Key Concepts",
    description: "Structured glossary with simple definitions and examples.",
    icon: Layers,
  },
  {
    mode: "question_bank",
    title: "Question Bank",
    description: "Short, long, conceptual, and application questions with answers.",
    icon: HelpCircle,
  },
  {
    mode: "study_guide",
    title: "Study Guide",
    description: "Objectives, step-by-step explanations, and chapter recap.",
    icon: BookOpen,
  },
];

export default function StudyStudioPanel({
  bookId,
  bookTitle,
  documentId,
  pageCount,
  onSavedToNotes,
}: StudyStudioPanelProps) {
  const [selectedMode, setSelectedMode] =
    useState<StudyStudioMode>("revision_sheet");
  const [fromPage, setFromPage] = useState("");
  const [toPage, setToPage] = useState("");
  const [language, setLanguage] = useState("en");

  const [materials, setMaterials] = useState<StudyMaterialRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editJson, setEditJson] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const refreshMaterials = useCallback(() => {
    const list = listStudyMaterials(bookId);
    setMaterials(list);
    setActiveId((prev) =>
      prev && list.some((m) => m.id === prev) ? prev : (list[0]?.id ?? null),
    );
  }, [bookId]);

  useEffect(() => {
    queueMicrotask(() => {
      refreshMaterials();
    });
  }, [refreshMaterials]);

  const activeMaterial = materials.find((m) => m.id === activeId) ?? null;

  const runGeneration = async (
    mode: StudyStudioMode,
    replaceRecord?: StudyMaterialRecord,
  ) => {
    if (!documentId) {
      setErrorMsg("This book does not have a linked document for AI generation.");
      return;
    }
    const parsedFrom = fromPage.trim() ? Number(fromPage) : null;
    const parsedTo = toPage.trim() ? Number(toPage) : null;
    if (
      (parsedFrom !== null && (!Number.isInteger(parsedFrom) || parsedFrom < 1)) ||
      (parsedTo !== null && (!Number.isInteger(parsedTo) || parsedTo < 1)) ||
      (parsedFrom !== null && parsedTo !== null && parsedFrom > parsedTo)
    ) {
      setErrorMsg("Enter a valid page range (fromPage <= toPage).");
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/learning/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          documentId,
          fromPage: parsedFrom,
          toPage: parsedTo,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || `Generation failed (${res.status}).`);
        return;
      }

      const output = data as StudyStudioOutput;
      if (replaceRecord) {
        const updated = updateStudyMaterial(replaceRecord.id, { content: output });
        if (!updated) {
          setErrorMsg("Failed to save regenerated material.");
          return;
        }
        refreshMaterials();
        setActiveId(updated.id);
        setStatusMsg(`Regenerated "${updated.title}".`);
      } else {
        const rangeLabel =
          parsedFrom || parsedTo
            ? ` (pp. ${parsedFrom ?? 1}–${parsedTo ?? pageCount ?? "end"})`
            : "";
        const saved = addStudyMaterial({
          bookId,
          materialType: mode,
          title: `${bookTitle} — ${getStudyModeLabel(mode)}${rangeLabel}`,
          content: output,
          fromPage: parsedFrom,
          toPage: parsedTo,
          language,
        });
        if (!saved) {
          setErrorMsg("Generated material could not be saved to local storage.");
          return;
        }
        refreshMaterials();
        setActiveId(saved.id);
        setStatusMsg(`Saved "${saved.title}".`);
      }
      setIsEditing(false);
    } catch {
      setErrorMsg("Network error while generating study material.");
    } finally {
      setGenerating(false);
    }
  };

  const handleStartEdit = () => {
    if (!activeMaterial) return;
    setEditTitle(activeMaterial.title);
    setEditJson(JSON.stringify(activeMaterial.content, null, 2));
    setIsEditing(true);
    setErrorMsg(null);
  };

  const handleSaveEdit = () => {
    if (!activeMaterial) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setErrorMsg("Title cannot be empty.");
      return;
    }
    let jsonForParser = editJson;
    try {
      const rawObj = JSON.parse(editJson) as Record<string, unknown>;
      if (activeMaterial.materialType === "revision_sheet" && rawObj.revisionSheet) {
        jsonForParser = JSON.stringify(rawObj.revisionSheet);
      } else if (activeMaterial.materialType === "study_guide" && rawObj.studyGuide) {
        jsonForParser = JSON.stringify(rawObj.studyGuide);
      }
    } catch {
      // let parseStudyStudioOutput report invalid JSON
    }
    const validated = parseStudyStudioOutput(activeMaterial.materialType, jsonForParser, {
      fromPage: activeMaterial.fromPage,
      toPage: activeMaterial.toPage,
    });
    if (!validated) {
      setErrorMsg("Edited JSON is invalid or missing required fields.");
      return;
    }
    const updated = updateStudyMaterial(activeMaterial.id, {
      title: trimmedTitle,
      content: validated,
    });
    if (!updated) {
      setErrorMsg("Could not save changes.");
      return;
    }
    setIsEditing(false);
    refreshMaterials();
    setStatusMsg("Changes saved.");
  };

  const handleRenameSave = () => {
    if (!activeMaterial) return;
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setErrorMsg("Title cannot be empty.");
      return;
    }
    const updated = updateStudyMaterial(activeMaterial.id, { title: trimmed });
    if (!updated) {
      setErrorMsg("Failed to rename material.");
      return;
    }
    setIsRenaming(false);
    refreshMaterials();
    setStatusMsg("Renamed material.");
  };

  const handleDeleteConfirm = (id: string) => {
    deleteStudyMaterial(id);
    setConfirmDeleteId(null);
    setIsEditing(false);
    refreshMaterials();
    setStatusMsg("Material deleted.");
  };

  const handleSaveToNotes = () => {
    if (!activeMaterial) return;
    const md = studyMaterialToMarkdown(activeMaterial).trim();
    const trimmedTitle = activeMaterial.title.trim();
    const existing = listLearningNotes({ bookId });
    const duplicate = existing.some(
      (n) => n.title === trimmedTitle && n.content === md,
    );
    if (duplicate) {
      setStatusMsg("Already saved to My Notes.");
      return;
    }
    addLearningNote({
      bookId,
      pageNumber: activeMaterial.fromPage ?? null,
      kind: "ai",
      title: trimmedTitle,
      content: md,
      tags: ["study-studio", activeMaterial.materialType],
    });
    onSavedToNotes?.();
    setStatusMsg("Saved to My Notes.");
  };

  const handleExportMarkdown = () => {
    if (!activeMaterial) return;
    const md = studyMaterialToMarkdown(activeMaterial);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeStudioFilename(
      activeMaterial.title,
      activeMaterial.materialType,
    );
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg("Exported Markdown file.");
  };

  const handlePrintPdf = () => {
    if (!activeMaterial) return;
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Generation Controls */}
      <div className="no-print rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2 text-xs font-medium text-orange-400">
          <Sparkles size={14} /> STUDY STUDIO
        </div>
        <h2 className="mt-1 text-lg font-semibold">
          Generate Structured Study Materials
        </h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Create book-grounded revision sheets, key concepts, question banks, and
          study guides with page citations.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STUDIO_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = selectedMode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => setSelectedMode(opt.mode)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-orange-500/60 bg-orange-500/10"
                    : "border-[var(--border)] bg-[var(--surface-elevated)] hover:border-white/20"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                  <Icon size={15} className="text-orange-400" />
                  {opt.title}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] text-[var(--muted)]">From page</label>
            <input
              type="number"
              min={1}
              max={pageCount ?? undefined}
              value={fromPage}
              onChange={(e) => setFromPage(e.target.value)}
              placeholder="1"
              className="mt-1 w-24 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)]">To page</label>
            <input
              type="number"
              min={1}
              max={pageCount ?? undefined}
              value={toPage}
              onChange={(e) => setToPage(e.target.value)}
              placeholder={pageCount ? String(pageCount) : "End"}
              className="mt-1 w-24 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)]">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
            >
              <option value="en">English</option>
              <option value="te">Telugu (తెలుగు)</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="kn">Kannada (ಕನ್ನಡ)</option>
              <option value="ml">Malayalam (മലയാളം)</option>
              <option value="mr">Marathi (मराठी)</option>
              <option value="bn">Bengali (বাংলা)</option>
              <option value="gu">Gujarati (ગુજરાતી)</option>
              <option value="od">Odia (ଓଡ଼ିଆ)</option>
              <option value="pa">Punjabi (ਪੰਜਾਬੀ)</option>
            </select>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => void runGeneration(selectedMode)}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-orange-500 disabled:opacity-50"
          >
            {generating ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            {generating ? "Generating..." : `Generate ${getStudyModeLabel(selectedMode)}`}
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle size={14} /> {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={14} /> {statusMsg}
          </div>
        )}
      </div>

      {/* Saved Materials + Viewer */}
      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="no-print rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            Saved Materials ({materials.length})
          </h3>
          {materials.length === 0 ? (
            <p className="mt-4 text-xs text-[var(--muted)]">
              No saved study materials for this book yet. Generate one above to
              get started.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {materials.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setActiveId(m.id);
                    setIsEditing(false);
                    setIsRenaming(false);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    m.id === activeId
                      ? "border-orange-500/50 bg-orange-500/10"
                      : "border-[var(--border)] bg-[var(--surface-elevated)] hover:border-white/15"
                  }`}
                >
                  <p className="truncate text-xs font-medium text-[var(--foreground)]">
                    {m.title}
                  </p>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">
                    {getStudyModeLabel(m.materialType)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="study-studio-print-area rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          {!activeMaterial ? (
            <div className="py-12 text-center text-sm text-[var(--muted)]">
              Select or generate a Study Studio material to view, edit, or export.
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div className="min-w-0 flex-1">
                  {isRenaming ? (
                    <div className="no-print flex items-center gap-2">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-sm text-[var(--foreground)]"
                      />
                      <button
                        type="button"
                        onClick={handleRenameSave}
                        className="rounded-lg bg-orange-600 px-2.5 py-1 text-xs text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsRenaming(false)}
                        className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--foreground)]/85"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <h3 className="text-lg font-semibold text-[var(--foreground)]">
                      {activeMaterial.title}
                    </h3>
                  )}
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {getStudyModeLabel(activeMaterial.materialType)}
                    {activeMaterial.fromPage || activeMaterial.toPage
                      ? ` · Pages ${activeMaterial.fromPage ?? 1}–${activeMaterial.toPage ?? "end"}`
                      : ""}
                  </p>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameValue(activeMaterial.title);
                      setIsRenaming(true);
                    }}
                    className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                  >
                    <Edit3 size={12} /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      if (
                        activeMaterial.updatedAt !== activeMaterial.createdAt &&
                        !window.confirm(
                          "This material has been edited. Regenerating will replace its current content. Continue?",
                        )
                      ) {
                        return;
                      }
                      void runGeneration(
                        activeMaterial.materialType,
                        activeMaterial,
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                  >
                    <RefreshCw size={12} /> Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveToNotes}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                  >
                    <StickyNote size={12} /> Save to My Notes
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                  >
                    <Download size={12} /> .md
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
                  >
                    <Printer size={12} /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeMaterial.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-300 hover:bg-red-500/10"
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              </div>

              {confirmDeleteId === activeMaterial.id && (
                <div className="no-print mt-3 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-200">
                  <span>Delete &ldquo;{activeMaterial.title}&rdquo; permanently?</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteConfirm(activeMaterial.id)}
                      className="rounded-lg bg-red-600 px-3 py-1 text-white"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-[var(--border)] px-3 py-1 text-[var(--foreground)]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {isEditing ? (
                <div className="no-print mt-4 space-y-3">
                  <div>
                    <label className="block text-xs text-[var(--muted)]">Title</label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--muted)]">
                      Structured Content (JSON)
                    </label>
                    <textarea
                      rows={14}
                      value={editJson}
                      onChange={(e) => setEditJson(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs text-[var(--foreground)]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      <Save size={13} /> Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-1.5 text-xs text-[var(--foreground)]/85"
                    >
                      <X size={13} /> Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-5 text-sm text-[var(--foreground)]">
                  {activeMaterial.content.mode === "revision_sheet" && (
                    <>
                      <section>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                          Overview
                        </h4>
                        <p className="mt-1.5 leading-relaxed text-[var(--foreground)]/85">
                          {activeMaterial.content.revisionSheet.overview}
                        </p>
                      </section>
                      {activeMaterial.content.revisionSheet.definitions.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Definitions
                          </h4>
                          <ul className="mt-2 space-y-2">
                            {activeMaterial.content.revisionSheet.definitions.map((d, i) => (
                              <li key={i} className="rounded-lg bg-[var(--surface-elevated)] p-3">
                                <span className="font-medium text-[var(--foreground)]">{d.term}:</span>{" "}
                                {d.definition}
                                {d.sourcePage && (
                                  <span className="ml-2 text-xs text-orange-400">
                                    [Page {d.sourcePage}]
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {activeMaterial.content.revisionSheet.formulasOrPrinciples.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Formulas &amp; Principles
                          </h4>
                          <ul className="mt-2 space-y-2">
                            {activeMaterial.content.revisionSheet.formulasOrPrinciples.map((f, i) => (
                              <li key={i} className="rounded-lg bg-[var(--surface-elevated)] p-3">
                                <span className="font-medium text-[var(--foreground)]">{f.title}:</span>{" "}
                                {f.detail}
                                {f.sourcePage && (
                                  <span className="ml-2 text-xs text-orange-400">
                                    [Page {f.sourcePage}]
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {activeMaterial.content.revisionSheet.importantFacts.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Important Facts
                          </h4>
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--foreground)]/85">
                            {activeMaterial.content.revisionSheet.importantFacts.map((f, i) => (
                              <li key={i}>
                                {f.fact}
                                {f.sourcePage && (
                                  <span className="ml-1.5 text-xs text-orange-400">
                                    [Page {f.sourcePage}]
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {activeMaterial.content.revisionSheet.examRevisionPoints.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Exam Revision Points
                          </h4>
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--foreground)]/85">
                            {activeMaterial.content.revisionSheet.examRevisionPoints.map((p, i) => (
                              <li key={i}>
                                {p.point}
                                {p.sourcePage && (
                                  <span className="ml-1.5 text-xs text-orange-400">
                                    [Page {p.sourcePage}]
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {activeMaterial.content.revisionSheet.commonlyConfused.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Commonly Confused Concepts
                          </h4>
                          <ul className="mt-2 space-y-2">
                            {activeMaterial.content.revisionSheet.commonlyConfused.map((cc, i) => (
                              <li key={i} className="rounded-lg bg-[var(--surface-elevated)] p-3">
                                <span className="font-medium text-[var(--foreground)]">
                                  {cc.conceptA} vs {cc.conceptB}:
                                </span>{" "}
                                {cc.difference}
                                {cc.sourcePage && (
                                  <span className="ml-2 text-xs text-orange-400">
                                    [Page {cc.sourcePage}]
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </>
                  )}

                  {activeMaterial.content.mode === "key_concepts" && (
                    <div className="space-y-3">
                      {activeMaterial.content.concepts.map((c, i) => (
                        <div key={i} className="rounded-xl bg-[var(--surface-elevated)] p-4">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-semibold text-[var(--foreground)]">{c.concept}</h4>
                            {c.sourcePage && (
                              <span className="text-xs text-orange-400">
                                [Page {c.sourcePage}]
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-[var(--foreground)]/85">{c.simpleDefinition}</p>
                          {c.detailedExplanation && (
                            <p className="mt-1 text-xs text-[var(--muted)]">
                              {c.detailedExplanation}
                            </p>
                          )}
                          {c.example && (
                            <p className="mt-1.5 text-xs text-emerald-300/90">
                              Example: {c.example}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {activeMaterial.content.mode === "question_bank" && (
                    <div className="space-y-3">
                      {activeMaterial.content.questions.map((q, i) => (
                        <div key={i} className="rounded-xl bg-[var(--surface-elevated)] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                            <span>
                              {q.category} · {q.difficulty}
                            </span>
                            {q.sourcePage && (
                              <span className="text-orange-400">
                                [Page {q.sourcePage}]
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 font-medium text-[var(--foreground)]">
                            {i + 1}. {q.question}
                          </p>
                          <p className="mt-2 text-xs leading-relaxed text-[var(--foreground)]/85">
                            <span className="font-medium text-emerald-700 dark:text-emerald-300">
                              Model Answer:
                            </span>{" "}
                            {q.modelAnswer}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeMaterial.content.mode === "study_guide" && (
                    <>
                      <section>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                          Introduction
                        </h4>
                        <p className="mt-1.5 leading-relaxed text-[var(--foreground)]/85">
                          {activeMaterial.content.studyGuide.introduction}
                        </p>
                      </section>
                      {activeMaterial.content.studyGuide.learningObjectives.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Learning Objectives
                          </h4>
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--foreground)]/85">
                            {activeMaterial.content.studyGuide.learningObjectives.map((obj, i) => (
                              <li key={i}>{obj}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {activeMaterial.content.studyGuide.stepByStepExplanations.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Step-by-Step Explanations
                          </h4>
                          <div className="mt-2 space-y-2">
                            {activeMaterial.content.studyGuide.stepByStepExplanations.map((s, i) => (
                              <div key={i} className="rounded-lg bg-[var(--surface-elevated)] p-3">
                                <p className="font-medium text-[var(--foreground)]">
                                  {s.title}
                                  {s.sourcePage && (
                                    <span className="ml-2 text-xs text-orange-400">
                                      [Page {s.sourcePage}]
                                    </span>
                                  )}
                                </p>
                                <p className="mt-1 text-xs text-[var(--foreground)]/85">
                                  {s.explanation}
                                </p>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                      {activeMaterial.content.studyGuide.importantSubtopics.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Important Subtopics
                          </h4>
                          <div className="mt-2 space-y-2">
                            {activeMaterial.content.studyGuide.importantSubtopics.map((sub, i) => (
                              <div key={i} className="rounded-lg bg-[var(--surface-elevated)] p-3">
                                <span className="font-medium text-[var(--foreground)]">{sub.title}:</span>{" "}
                                {sub.summary}
                                {sub.sourcePage && (
                                  <span className="ml-2 text-xs text-orange-400">
                                    [Page {sub.sourcePage}]
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                      {activeMaterial.content.studyGuide.examples.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Examples
                          </h4>
                          <div className="mt-2 space-y-2">
                            {activeMaterial.content.studyGuide.examples.map((ex, i) => (
                              <div key={i} className="rounded-lg bg-[var(--surface-elevated)] p-3">
                                <span className="font-medium text-[var(--foreground)]">{ex.title}:</span>{" "}
                                {ex.detail}
                                {ex.sourcePage && (
                                  <span className="ml-2 text-xs text-orange-400">
                                    [Page {ex.sourcePage}]
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                      {activeMaterial.content.studyGuide.chapterRecap && (
                        <section>
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Chapter Recap
                          </h4>
                          <p className="mt-1.5 leading-relaxed text-[var(--foreground)]/85">
                            {activeMaterial.content.studyGuide.chapterRecap}
                          </p>
                        </section>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

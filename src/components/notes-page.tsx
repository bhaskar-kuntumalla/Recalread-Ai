"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { Plus, Search, NotebookPen, Trash2, Tag, BookOpen, Bold, Italic, Underline, List, ListOrdered, Heading1, Highlighter, Download, PenTool, Eraser, Loader2 } from "lucide-react";
import { useWorkspaceContext } from "@/context/WorkspaceContext";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";
import { generateMockExplanation } from "@/lib/explanation-service";
import {
  detectSarvamLanguageFromText,
  getSarvamLanguageByCode,
  mapAppLanguageToSarvamCode,
} from "@/lib/sarvam-options";
import { translatePreservingCitations } from "@/lib/translation-client";
import ListenControls from "@/components/audio/ListenControls";

export default function NotesPage() {
  const { notes, addNote, updateNote, deleteNote: delNote, toggleNoteFavorite } = useWorkspaceContext();
  const [query, setQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("All");
  const [mode, setMode] = useState<"text" | "draw">("text");
  const [saved, setSaved] = useState("Saved");
  const [penColor, setPenColor] = useState("#a78bfa");
  const [tool, setTool] = useState("pen");
  const [lang, setLang] = useState(() => { const p = getLanguagePreferences(); return p.responseLanguage === "same_as_input" ? p.primaryLanguage : p.responseLanguage; });
  const [aiOutput, setAiOutput] = useState<{ title: string; body: string; speechLanguageCode?: string; isTranslation?: boolean } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const subjects = useMemo(() => ["All", ...Array.from(new Set(notes.map((n) => n.subject)))], [notes]);
  const filtered = useMemo(() => notes.filter((n) => {
    const q = query.toLowerCase();
    const matchQ = !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q) || n.sourceBookTitle?.toLowerCase().includes(q);
    const matchS = subjectFilter === "All" || n.subject === subjectFilter;
    return matchQ && matchS;
  }), [notes, query, subjectFilter]);

  // Track active note ID via ref to avoid eslint exhaust-deps + ref-in-memo issues
  const activeIdRef = useRef(notes.length > 0 ? notes[0].id : "");

  useEffect(() => {
    if (notes.length === 0) {
      activeIdRef.current = "";
    } else if (!notes.some((n) => n.id === activeIdRef.current)) {
      activeIdRef.current = notes[0]?.id || "";
    }
  }, [notes.length]);

  // Compute active note from notes directly - no ref needed in memo deps
  const activeId = notes.length > 0 ? notes[0].id : "";

  const active = useMemo(() => notes.find((n) => n.id === activeId) || notes[0], [notes, activeId]);

  const updateActive = (patch: Partial<{ content: string }>) => {
    if (!active) return;
    updateNote(active.id, { content: patch.content, updatedAt: new Date().toISOString() });
    setSaved("Saving...");
    setTimeout(() => setSaved("Saved"), 600);
  };

  const createNote = () => {
    const n = addNote({
      title: "Untitled note",
      content: "",
      language: lang,
      sourceBookTitle: "None",
      tags: [],
    });
    activeIdRef.current = n.id;
  };

  const deleteNote = (id: string) => {
    delNote(id);
    if (activeId === id && active) {
      const remaining = notes.filter((n) => n.id !== id);
      if (remaining.length > 0) activeIdRef.current = remaining[0].id;
      else activeIdRef.current = "";
    }
  };

  const exportNote = () => {
    if (!active) return;
    const blob = new Blob([`# ${active.title}\n\n${active.content}`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${active.title || "note"}.txt`; a.click();
    URL.revokeObjectURL(url);
  };

  const explainNote = () => {
    if (!active) return;
    const lang = getEffectiveResponseLanguage();
    const r = generateMockExplanation({ text: active.content || active.title, targetLanguage: lang, style: getLanguagePreferences().explanationStyle, sourceLabel: active.title });
    setAiOutput({ title: `Explanation (${getLanguageLabel(lang)} · sample mock)`, body: r.explanation + "\n\nSimple example: " + r.simpleExample + "\n\nKey takeaway: " + r.keyTakeaway });
  };
  const translateNote = async () => {
    if (!active || aiLoading) return;
    const sourceText = (active.content || active.title).trim();
    if (!sourceText) {
      setAiError("Write something in the note before translating.");
      return;
    }
    if (sourceText.length > 5000) {
      setAiError("Note is too long to translate here. Translate up to 5,000 characters at a time.");
      return;
    }
    const detectedSource = detectSarvamLanguageFromText(sourceText);
    let targetCode = mapAppLanguageToSarvamCode(getEffectiveResponseLanguage());
    if (!targetCode || targetCode === detectedSource) {
      targetCode = detectedSource === "te-IN" ? "en-IN" : "te-IN";
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await translatePreservingCitations({
        text: sourceText,
        sourceLanguageCode: "auto",
        targetLanguageCode: targetCode,
      });
      const targetLabel = getSarvamLanguageByCode(targetCode)?.label || targetCode;
      setAiOutput({
        title: `Mayura Translation (${targetLabel})`,
        body: result.translatedText,
        speechLanguageCode: targetCode,
        isTranslation: true,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Translation failed. Please try again.");
    } finally {
      setAiLoading(false);
    }
  };
  const bilingualNote = () => {
    if (!active) return;
    const source = (active.content || active.title).slice(0, 320);
    const lang = getEffectiveResponseLanguage();
    const r = generateMockExplanation({ text: source, targetLanguage: lang, style: "simple", sourceLabel: active.title });
    setAiOutput({ title: `Bilingual view (source + ${getLanguageLabel(lang)} · sample mock)`, body: "Original (unchanged):\n" + source + "\n\n" + getLanguageLabel(lang) + " explanation (sample):\n" + r.explanation });
  };

  const applyFormat = (prefix: string, suffix = "") => {
    const el = document.getElementById("note-editor") as HTMLTextAreaElement | null;
    if (!el || !active) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const value = active.content;
    const selected = value.slice(start, end) || "text";
    const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    updateActive({ content: next });
    setTimeout(() => { el.focus(); el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length); }, 0);
  };

  const getEffectiveResponseLanguage = (): string => {
    const prefs = getLanguagePreferences();
    return prefs.responseLanguage;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#0b0d12]">
      <div className="border-b border-white/[0.07] px-5 py-5 sm:px-8">
        <div className="flex flex-col gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400"><NotebookPen size={14} /> YOUR DIGITAL NOTEBOOK</div>
            <h1 className="text-3xl font-semibold tracking-tight">My Notes</h1>
            <p className="mt-2 text-sm text-gray-500">Capture ideas, organize by subject, and connect notes to your learning.</p>
          </div>
          <button onClick={createNote} className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500"><Plus size={16} /> New note</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {active ? (
          <div>
            <div className="flex flex-col gap-3 px-4 py-3">
              <div>
                <input value={active.title} onChange={(e) => updateNote(active.id, { title: e.target.value })} className="w-full bg-transparent text-lg font-semibold outline-none placeholder:text-gray-600" placeholder="Note title..." />
                <div className="flex gap-3 text-xs text-gray-500">
                  <span className="flex items-center gap-1"><Tag size={12} />
                    <select value={active.subject} onChange={(e) => updateNote(active.id, { subject: e.target.value })} className="bg-transparent outline-none">
                      <option value="General" className="bg-[#121620]">General</option>
                      <option value="Computer Science" className="bg-[#121620]">Computer Science</option>
                      <option value="DBMS" className="bg-[#121620]">DBMS</option>
                      <option value="Data Structures" className="bg-[#121620]">Data Structures</option>
                      <option value="Artificial Intelligence" className="bg-[#121620]">Artificial Intelligence</option>
                      <option value="Programming" className="bg-[#121620]">Programming</option>
                    </select>
                  </span>
                  <span className="flex items-center gap-1"><BookOpen size={12} />
                    <select value={active.linkedTo || "None"} onChange={(e) => updateNote(active.id, { linkedTo: e.target.value })} className="max-w-[200px] bg-transparent outline-none">
                      <option value="None" className="bg-[#121620]">None</option>
                      <option value="Introduction to Machine Learning" className="bg-[#121620]">Introduction to Machine Learning</option>
                      <option value="Database Management Systems" className="bg-[#121620]">Database Management Systems</option>
                      <option value="Data Structures and Algorithms" className="bg-[#121620]">Data Structures and Algorithms</option>
                      <option value="Artificial Intelligence Notes" className="bg-[#121620]">Artificial Intelligence Notes</option>
                    </select>
                  </span>
                  <span className="text-emerald-400/80">{saved}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setMode("text")} className={`rounded px-3 py-1.5 text-xs ${mode === "text" ? "bg-violet-500/20 text-violet-300" : "text-gray-400"}`}>Text</button>
                <button onClick={() => setMode("draw")} className={`rounded px-3 py-1.5 text-xs ${mode === "draw" ? "bg-violet-500/20 text-violet-300" : "text-gray-400"}`}>Draw</button>
              </div>
              <div className="flex gap-2">
                <button onClick={explainNote} className="rounded-lg border border-violet-500/20 bg-violet-500/10 px-3 py-2 text-xs text-violet-200 hover:bg-violet-500/15">Explain</button>
                <button onClick={translateNote} disabled={aiLoading} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/5 disabled:cursor-wait disabled:opacity-60">
                  {aiLoading && <Loader2 size={13} className="animate-spin" />}
                  {aiLoading ? "Translating with Mayura..." : "Translate"}
                </button>
                <button onClick={bilingualNote} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/5">Bilingual</button>
                <button onClick={exportNote} className="rounded-lg border border-white/10 p-2 text-gray-400 hover:bg-white/5 hover:text-white" title="Export note"><Download size={16} /></button>
                <button onClick={() => deleteNote(active.id)} className="rounded-lg border border-white/10 p-2 text-gray-400 hover:bg-white/5 hover:text-red-400" title="Delete note"><Trash2 size={16} /></button>
              </div>
            </div>

            {mode === "text" ? (
              <div>
                <div className="flex gap-1 border-b border-white/[0.07] px-4 py-2">
                  <button onClick={() => applyFormat("**", "**")} className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-white" title="Bold"><Bold size={16} /></button>
                  <button onClick={() => applyFormat("*", "*")} className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-white" title="Italic"><Italic size={16} /></button>
                  <button onClick={() => applyFormat("<u>", "</u>")} className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-white" title="Underline"><Underline size={16} /></button>
                </div>
                <textarea id="note-editor" value={active.content} onChange={(e) => updateActive({ content: e.target.value })} placeholder="Start writing your note..." className="min-h-[200px] w-full resize-none bg-transparent text-sm leading-8 text-gray-200 outline-none placeholder:text-gray-600" />
                {aiError && (
                  <div className="mx-4 mb-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-200">{aiError}</div>
                )}
                {aiOutput && (
                  <div className="mx-4 mb-2 rounded-xl border border-violet-500/20 bg-violet-500/[0.05] p-3">
                    <div className="mb-1 flex items-center justify-between gap-3"><p className="text-xs font-medium text-violet-200">{aiOutput.title}</p><button onClick={() => setAiOutput(null)} className="text-[11px] text-gray-500 hover:text-white">Dismiss</button></div>
                    <p className="whitespace-pre-wrap text-sm leading-7 text-gray-300">{aiOutput.body}</p>
                    <p className="mt-1 text-[10px] text-gray-500">{aiOutput.isTranslation ? "Translated by Sarvam Mayura. Original note is unchanged; translated wording is not the literal original note text. [Page N] citations are preserved." : "Original note is unchanged. Sample mock output only."}</p>
                    <div className="mt-2">
                      <ListenControls key={`${aiOutput.speechLanguageCode || "auto"}-${aiOutput.body.slice(0, 40)}`} text={aiOutput.body} defaultLanguageCode={aiOutput.speechLanguageCode} />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="flex gap-2 border-b border-white/[0.07] px-4 py-2">
                  <button onClick={() => setTool("pen")} className={`rounded-lg p-2 ${tool === "pen" ? "bg-violet-500/20 text-violet-300" : "text-gray-400 hover:bg-white/5"}`} title="Pen"><PenTool size={16} /></button>
                  <button onClick={() => setTool("highlighter")} className={`rounded-lg p-2 ${tool === "highlighter" ? "bg-violet-500/20 text-violet-300" : "text-gray-400 hover:bg-white/5"}`} title="Highlighter"><Highlighter size={16} /></button>
                  <button onClick={() => setTool("eraser")} className={`rounded-lg p-2 ${tool === "eraser" ? "bg-violet-500/20 text-violet-300" : "text-gray-400 hover:bg-white/5"}`} title="Eraser"><Eraser size={16} /></button>
                </div>
                <textarea placeholder="Drawing workspace (demo)" className="min-h-[200px] w-full resize-none bg-transparent px-4 text-sm leading-8 text-gray-200 outline-none placeholder:text-gray-600" />
                {aiError && (
                  <div className="mx-4 mb-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-200">{aiError}</div>
                )}
                {aiOutput && (
                  <div className="mx-4 mb-2 rounded-xl border border-violet-500/20 bg-violet-500/[0.05] p-3">
                    <div className="mb-1 flex items-center justify-between gap-3"><p className="text-xs font-medium text-violet-200">{aiOutput.title}</p><button onClick={() => setAiOutput(null)} className="text-[11px] text-gray-500 hover:text-white">Dismiss</button></div>
                    <p className="whitespace-pre-wrap text-sm leading-7 text-gray-300">{aiOutput.body}</p>
                    <p className="mt-1 text-[10px] text-gray-500">{aiOutput.isTranslation ? "Translated by Sarvam Mayura. Original note is unchanged; translated wording is not the literal original note text. [Page N] citations are preserved." : "Original note is unchanged. Sample mock output only."}</p>
                    <div className="mt-2">
                      <ListenControls key={`${aiOutput.speechLanguageCode || "auto"}-${aiOutput.body.slice(0, 40)}`} text={aiOutput.body} defaultLanguageCode={aiOutput.speechLanguageCode} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 items-center justify-center p-10 text-center text-gray-500">Select or create a note.</div>
        )}
      </div>
    </div>
  );
}
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Eraser,
  Heading1,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Mic,
  NotebookPen,
  PenTool,
  Pin,
  Plus,
  Redo2,
  Search,
  Sparkles,
  Square,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
} from "lucide-react";
import { useWorkspaceContext } from "@/context/WorkspaceContext";
import VoiceInputButton from "@/components/audio/VoiceInputButton";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getLibraryRepository } from "@/lib/repositories";

type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

type NoteBlock =
  | { id: string; type: "text"; html: string }
  | { id: string; type: "checklist"; items: ChecklistItem[] }
  | { id: string; type: "drawing"; dataUrl: string | null };

type NoteExtra = {
  pinned?: boolean;
  blocks?: NoteBlock[];
  // Legacy fields retained strictly for backward-compatible migration
  checklist?: ChecklistItem[];
  drawingDataUrl?: string | null;
  textColor?: string;
};

type NoteExtraMap = Record<string, NoteExtra>;

const EXTRA_STORAGE_PREFIX = "recallread.notes-extra.v2";

function getScopedStorageKey(ownerKey: string): string {
  return `${EXTRA_STORAGE_PREFIX}:${ownerKey}`;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function readExtras(storageKey: string): NoteExtraMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as NoteExtraMap)
      : {};
  } catch {
    return {};
  }
}

function writeExtras(storageKey: string, map: NoteExtraMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // non-fatal
  }
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

const ALLOWED_PREVIEW_TAGS = new Set([
  "h1",
  "h2",
  "h3",
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
]);

function sanitizeClientNoteHtml(input: string): string {
  let clean = input;
  for (let i = 0; i < 3; i++) {
    const next = clean
      .replace(/<(script|style|iframe|object|embed|svg|math)(?=[\s/>])[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<\/?([a-zA-Z0-9]+)(?:[\s/][^>]*)?>/g, (match, rawTag: string) => {
        const tag = rawTag.toLowerCase();
        if (!ALLOWED_PREVIEW_TAGS.has(tag)) return "";
        if (tag === "br") return "<br>";
        return match.startsWith("</") ? `</${tag}>` : `<${tag}>`;
      })
      .replace(/<[a-zA-Z/!][^>]*$/g, "");
    if (next === clean) break;
    clean = next;
  }
  return clean.trim();
}

function formatDate(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getInitialBlocks(content: string, extra: NoteExtra): NoteBlock[] {
  if (Array.isArray(extra.blocks) && extra.blocks.length > 0) {
    return extra.blocks;
  }
  const blocks: NoteBlock[] = [];
  const escaped = (content || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");
  blocks.push({ id: uid("txt"), type: "text", html: escaped });
  if (extra.checklist && extra.checklist.length > 0) {
    blocks.push({ id: uid("chk"), type: "checklist", items: extra.checklist });
  }
  if (extra.drawingDataUrl) {
    blocks.push({ id: uid("drw"), type: "drawing", dataUrl: extra.drawingDataUrl });
  }
  return blocks;
}

function DrawingBlock({
  block,
  penColor,
  penSize,
  drawTool,
  onSave,
  onRemove,
}: {
  block: { id: string; type: "drawing"; dataUrl: string | null };
  penColor: string;
  penSize: number;
  drawTool: "pen" | "eraser";
  onSave: (dataUrl: string | null) => void;
  onRemove: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!block.dataUrl) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = block.dataUrl;
  }, [block.dataUrl]);

  const coords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (c.width / r.width),
      y: (e.clientY - r.top) * (c.height / r.height),
    };
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    c.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastRef.current = coords(e);
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current || !lastRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const next = coords(e);
    ctx.beginPath();
    ctx.moveTo(lastRef.current.x, lastRef.current.y);
    ctx.lineTo(next.x, next.y);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (drawTool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = Math.max(12, penSize * 4);
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = penColor;
      ctx.lineWidth = penSize;
    }
    ctx.stroke();
    lastRef.current = next;
  };

  const up = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    lastRef.current = null;
    onSave(canvasRef.current.toDataURL("image/png"));
  };

  const clear = () => {
    const c = canvasRef.current;
    if (!c) return;
    c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    onSave(null);
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2">
      <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-[var(--muted)]">
        <span className="inline-flex items-center gap-1">
          <PenTool size={11} className="text-orange-700 dark:text-orange-300" /> Drawing
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={clear} className="hover:text-[var(--foreground)]">
            Clear
          </button>
          <button type="button" onClick={onRemove} className="hover:text-red-300" aria-label="Remove drawing block">
            <X size={12} />
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={1200}
        height={420}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="h-[220px] w-full cursor-crosshair touch-none rounded-xl bg-[var(--background)] sm:h-[260px]"
      />
    </div>
  );
}

function RichTextBlock({
  html,
  syncKey,
  onChange,
  onRemove,
  canRemove,
}: {
  html: string;
  syncKey: number;
  onChange: (nextHtml: string) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const lastSyncRef = useRef<number>(-1);

  useEffect(() => {
    if (!ref.current) return;
    if (lastSyncRef.current !== syncKey) {
      const safeHtml = sanitizeClientNoteHtml(html);
      if (ref.current.innerHTML !== safeHtml) {
        ref.current.innerHTML = safeHtml;
      }
      lastSyncRef.current = syncKey;
    }
  }, [html, syncKey]);

  return (
    <div className="group relative">
      {canRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute -right-2 -top-2 hidden rounded-full bg-[var(--surface-elevated)] p-1 text-[var(--muted)] ring-1 ring-[var(--border)] hover:text-red-300 group-hover:block"
          aria-label="Remove text block"
        >
          <X size={11} />
        </button>
      )}
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
        data-placeholder="Write something..."
        className="min-h-[44px] w-full rounded-xl px-1 py-1.5 text-sm leading-7 text-[var(--foreground)] outline-none empty:before:text-gray-600 empty:before:content-[attr(data-placeholder)] focus:bg-white/[0.02] [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:my-0.5 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:text-base [&_h3]:font-semibold"
      />
    </div>
  );
}

export default function NotesPage() {
  const { notes, addNote, updateNote, deleteNote } = useWorkspaceContext();
  const [tagDraft, setTagDraft] = useState("");
  const availableBooks = useMemo(() => {
    try {
      return getLibraryRepository().listBooks();
    } catch {
      return [];
    }
  }, []);

  const [extras, setExtras] = useState<NoteExtraMap>({});
  const [storageKey, setStorageKey] = useState<string>("");
  const storageKeyRef = useRef<string>("");
  const [query, setQuery] = useState("");
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"Saved" | "Saving...">("Saved");

  const [drawTool, setDrawTool] = useState<"pen" | "eraser">("pen");
  const [activeColor, setActiveColor] = useState("#a78bfa");
  const [highlightColor, setHighlightColor] = useState("#fef08a");
  const [penSize, setPenSize] = useState(3);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    ul: false,
    ol: false,
    block: "p",
  });
  const [floatingPos, setFloatingPos] = useState<{ top: number; left: number } | null>(null);
  const [dictateOpen, setDictateOpen] = useState(false);
  const [dictateText, setDictateText] = useState("");
  const [dictateError, setDictateError] = useState<string | null>(null);
  const [dictateOrganizing, setDictateOrganizing] = useState(false);
  const [dictateOrganizedHtml, setDictateOrganizedHtml] = useState<string | null>(null);
  const [dictateOrganizedChecklist, setDictateOrganizedChecklist] = useState<string[]>([]);
  const previewEditorRef = useRef<HTMLDivElement | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const historyRef = useRef<Record<string, { past: NoteBlock[][]; future: NoteBlock[][] }>>({});
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const syncFormats = () => {
      try {
        setActiveFormats({
          bold: document.queryCommandState("bold"),
          italic: document.queryCommandState("italic"),
          underline: document.queryCommandState("underline"),
          strike: document.queryCommandState("strikeThrough"),
          ul: document.queryCommandState("insertUnorderedList"),
          ol: document.queryCommandState("insertOrderedList"),
          block: (document.queryCommandValue("formatBlock") || "p").toLowerCase().replace(/[<>]/g, ""),
        });

        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setFloatingPos(null);
          return;
        }
        const anchorEl = sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
        if (!anchorEl?.closest("[contenteditable='true']")) {
          setFloatingPos(null);
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          setFloatingPos(null);
          return;
        }
        const top = rect.top > 56 ? rect.top - 48 : rect.bottom + 8;
        const left = Math.max(120, Math.min(rect.left + rect.width / 2, window.innerWidth - 120));
        setFloatingPos({ top, left });
      } catch {
        setFloatingPos(null);
      }
    };
    document.addEventListener("selectionchange", syncFormats);
    return () => document.removeEventListener("selectionchange", syncFormats);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadForOwner = (userId: string | null) => {
      if (!userId) {
        storageKeyRef.current = "";
        if (!cancelled) {
          setStorageKey("");
          setExtras({});
        }
        return;
      }
      const nextKey = getScopedStorageKey(`user:${userId}`);
      storageKeyRef.current = nextKey;
      const loaded = readExtras(nextKey);
      if (!cancelled) {
        setStorageKey(nextKey);
        setExtras(loaded);
      }
    };

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        void supabase.auth.getUser().then(({ data }) => {
          if (cancelled) return;
          loadForOwner(data?.user?.id ?? null);
        });
        const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
          if (cancelled) return;
          loadForOwner(session?.user?.id ?? null);
        });
        return () => {
          cancelled = true;
          sub.subscription.unsubscribe();
          if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        };
      }
    }

    return () => {
      cancelled = true;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const flashSaved = useCallback(() => {
    setSaveState("Saving...");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSaveState("Saved"), 400);
  }, []);

  const patchExtra = useCallback(
    (noteId: string, patch: Partial<NoteExtra>) => {
      setExtras((prev) => {
        const next: NoteExtraMap = {
          ...prev,
          [noteId]: { ...(prev[noteId] || {}), ...patch },
        };
        writeExtras(storageKeyRef.current || storageKey, next);
        return next;
      });
      flashSaved();
    },
    [flashSaved, storageKey]
  );

  const activeNote = useMemo(
    () => (activeNoteId ? notes.find((n) => n.id === activeNoteId) ?? null : null),
    [activeNoteId, notes]
  );
  const activeExtra = useMemo<NoteExtra>(
    () => (activeNote ? extras[activeNote.id] || {} : {}),
    [activeNote, extras]
  );
  const activeBlocks = useMemo(
    () => (activeNote ? getInitialBlocks(activeNote.content, activeExtra) : []),
    [activeExtra, activeNote]
  );
  const activeBlocksRef = useRef<NoteBlock[]>(activeBlocks);
  useEffect(() => {
    activeBlocksRef.current = activeBlocks;
  }, [activeBlocks]);

  const applyBlocksState = useCallback(
    (noteId: string, nextBlocks: NoteBlock[]) => {
      activeBlocksRef.current = nextBlocks;
      patchExtra(noteId, { blocks: nextBlocks });
      const plain = nextBlocks
        .map((b) => {
          if (b.type === "text") return stripHtml(b.html);
          if (b.type === "checklist") return b.items.map((i) => `${i.done ? "☑" : "☐"} ${i.text}`).join("\n");
          return "[Drawing]";
        })
        .filter(Boolean)
        .join("\n");
      updateNote(noteId, { content: plain, updatedAt: new Date().toISOString() });
    },
    [patchExtra, updateNote]
  );

  const saveBlocks = useCallback(
    (noteId: string, nextBlocks: NoteBlock[]) => {
      if (!historyRef.current[noteId]) {
        historyRef.current[noteId] = { past: [], future: [] };
      }
      const stack = historyRef.current[noteId];
      const prevBlocks = activeBlocksRef.current;
      if (prevBlocks.length > 0) {
        stack.past.push(JSON.parse(JSON.stringify(prevBlocks)) as NoteBlock[]);
        if (stack.past.length > 40) stack.past.shift();
      }
      stack.future = [];
      applyBlocksState(noteId, nextBlocks);
    },
    [applyBlocksState]
  );

  const handleGlobalUndo = useCallback(() => {
    if (!activeNote) return;
    const stack = historyRef.current[activeNote.id];
    if (!stack || stack.past.length === 0) return;
    const previous = stack.past.pop()!;
    stack.future.push(JSON.parse(JSON.stringify(activeBlocksRef.current)) as NoteBlock[]);
    applyBlocksState(activeNote.id, previous);
    setHistoryVersion((v) => v + 1);
  }, [activeNote, applyBlocksState]);

  const handleGlobalRedo = useCallback(() => {
    if (!activeNote) return;
    const stack = historyRef.current[activeNote.id];
    if (!stack || stack.future.length === 0) return;
    const next = stack.future.pop()!;
    stack.past.push(JSON.parse(JSON.stringify(activeBlocksRef.current)) as NoteBlock[]);
    applyBlocksState(activeNote.id, next);
    setHistoryVersion((v) => v + 1);
  }, [activeNote, applyBlocksState]);

  const applyRichCommand = (command: string, value?: string) => {
    document.execCommand(command, false, value);
  };

  const handleCreateNote = () => {
    const created = addNote({ title: "", content: "", language: "en", sourceBookTitle: "", tags: [] });
    patchExtra(created.id, { blocks: [{ id: uid("txt"), type: "text", html: "" }] });
    setActiveNoteId(created.id);
  };

  const handleDeleteNote = (id: string) => {
    deleteNote(id);
    setExtras((prev) => {
      const next = { ...prev };
      delete next[id];
      writeExtras(storageKeyRef.current || storageKey, next);
      return next;
    });
    if (activeNoteId === id) setActiveNoteId(null);
  };

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = notes.filter((n) => !q || `${n.title} ${n.content}`.toLowerCase().includes(q));
    return list.sort((a, b) => {
      const aPin = extras[a.id]?.pinned ? 1 : 0;
      const bPin = extras[b.id]?.pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
    });
  }, [extras, notes, query]);

  const pinnedNotes = filteredNotes.filter((n) => extras[n.id]?.pinned);
  const otherNotes = filteredNotes.filter((n) => !extras[n.id]?.pinned);

  // --- UNIFIED BLOCK EDITOR VIEW ---
  if (activeNote) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--background)] text-[var(--foreground)]">
        {floatingPos && (
          <div
            style={{ top: floatingPos.top, left: floatingPos.left }}
            onMouseDown={(e) => e.preventDefault()}
            className="fixed z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-1 shadow-2xl"
          >
            <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("bold"); }} className={`rounded-lg p-1.5 ${activeFormats.bold ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Bold">
              <Bold size={14} />
            </button>
            <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("italic"); }} className={`rounded-lg p-1.5 ${activeFormats.italic ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Italic">
              <Italic size={14} />
            </button>
            <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("underline"); }} className={`rounded-lg p-1.5 ${activeFormats.underline ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Underline">
              <Underline size={14} />
            </button>
            <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("strikeThrough"); }} className={`rounded-lg p-1.5 ${activeFormats.strike ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Strikethrough">
              <Strikethrough size={14} />
            </button>
            <label className="cursor-pointer rounded-lg p-1 hover:bg-[var(--surface-elevated)]" title="Text color">
              <input
                type="color"
                value={activeColor}
                onChange={(e) => {
                  setActiveColor(e.target.value);
                  applyRichCommand("foreColor", e.target.value);
                }}
                className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
              />
            </label>
            <label className="cursor-pointer rounded-lg p-1 hover:bg-[var(--surface-elevated)]" title="Highlight color">
              <input
                type="color"
                value={highlightColor}
                onChange={(e) => {
                  setHighlightColor(e.target.value);
                  applyRichCommand("hiliteColor", e.target.value);
                }}
                className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
              />
            </label>
          </div>
        )}
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveNoteId(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
            >
              <ArrowLeft size={14} /> Notes
            </button>
            <span className="text-[11px] text-[var(--muted)]">{saveState}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => patchExtra(activeNote.id, { pinned: !activeExtra.pinned })}
              className={`rounded-lg border p-2 transition ${
                activeExtra.pinned
                  ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300"
                  : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface-elevated)]"
              }`}
              title={activeExtra.pinned ? "Unpin" : "Pin"}
            >
              <Pin size={14} />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteNote(activeNote.id)}
              className="rounded-lg border border-[var(--border)] p-2 text-[var(--muted)] hover:bg-red-500/15 hover:text-red-300"
              title="Delete note"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {/* Single unified smart formatting toolbar */}
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 sm:px-6">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleGlobalUndo} className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={14} />
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleGlobalRedo} className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Redo (Ctrl+Y)" aria-label="Redo">
            <Redo2 size={14} />
          </button>
          <div className="mx-1 h-4 w-px bg-white/10" />

          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("bold"); }} className={`rounded-lg p-1.5 ${activeFormats.bold ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Bold">
            <Bold size={15} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("italic"); }} className={`rounded-lg p-1.5 ${activeFormats.italic ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Italic">
            <Italic size={15} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("underline"); }} className={`rounded-lg p-1.5 ${activeFormats.underline ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Underline">
            <Underline size={15} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("strikeThrough"); }} className={`rounded-lg p-1.5 ${activeFormats.strike ? "bg-orange-600 text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"}`} title="Strikethrough">
            <Strikethrough size={15} />
          </button>

          <select
            aria-label="Heading level"
            value={["h1", "h2", "h3"].includes(activeFormats.block) ? activeFormats.block : "p"}
            onChange={(e) => applyRichCommand("formatBlock", e.target.value.toUpperCase())}
            className="ml-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] text-[var(--foreground)] outline-none"
          >
            <option value="p">Normal</option>
            <option value="h1">H1</option>
            <option value="h2">H2</option>
            <option value="h3">H3</option>
          </select>

          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("formatBlock", "H2"); }} className="hidden rounded-lg p-1.5 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] sm:inline-flex" title="Quick Heading">
            <Heading1 size={14} />
          </button>

          <select
            aria-label="Font size"
            defaultValue="3"
            onChange={(e) => applyRichCommand("fontSize", e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] text-[var(--foreground)] outline-none"
          >
            <option value="2">Small</option>
            <option value="3">Normal</option>
            <option value="5">Large</option>
          </select>

          <label className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Text / Drawing color">
            <input
              type="color"
              value={activeColor}
              onChange={(e) => {
                setActiveColor(e.target.value);
                setDrawTool("pen");
                applyRichCommand("foreColor", e.target.value);
              }}
              className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <span>Color</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Highlight color">
            <Highlighter size={12} className="text-amber-700 dark:text-amber-300" />
            <input
              type="color"
              value={highlightColor}
              onChange={(e) => {
                setHighlightColor(e.target.value);
                applyRichCommand("hiliteColor", e.target.value);
              }}
              className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </label>

          <div className="mx-1 h-4 w-px bg-white/10" />

          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("justifyLeft"); }} className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Align left">
            <AlignLeft size={14} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("justifyCenter"); }} className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Align center">
            <AlignCenter size={14} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("justifyRight"); }} className="rounded-lg p-1.5 text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]" title="Align right">
            <AlignRight size={14} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("insertUnorderedList"); }} className={`rounded-lg p-1.5 ${activeFormats.ul ? "bg-orange-600 text-white" : "text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"}`} title="Bullet list">
            <List size={14} />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyRichCommand("insertOrderedList"); }} className={`rounded-lg p-1.5 ${activeFormats.ol ? "bg-orange-600 text-white" : "text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"}`} title="Numbered list">
            <ListOrdered size={14} />
          </button>

          <div className="mx-1 h-4 w-px bg-white/10" />

          <button
            type="button"
            onClick={() => saveBlocks(activeNote.id, [...activeBlocks, { id: uid("txt"), type: "text", html: "" }])}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
          >
            <Type size={13} /> Text
          </button>
          <button
            type="button"
            onClick={() =>
              saveBlocks(activeNote.id, [
                ...activeBlocks,
                { id: uid("chk"), type: "checklist", items: [{ id: uid("item"), text: "", done: false }] },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
          >
            <CheckSquare size={13} /> Checklist
          </button>
          <button
            type="button"
            onClick={() => saveBlocks(activeNote.id, [...activeBlocks, { id: uid("drw"), type: "drawing", dataUrl: null }])}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
          >
            <PenTool size={13} /> Drawing
          </button>
          <button
            type="button"
            onClick={() => setDictateOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] transition ${
              dictateOpen
                ? "bg-orange-600 text-white"
                : "border border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-200 hover:bg-orange-500/20"
            }`}
            title="Dictate notes with Sarvam Saaras v4"
            aria-pressed={dictateOpen}
          >
            <Mic size={13} /> Dictate
          </button>

          <div className="mx-1 h-4 w-px bg-white/10" />

          <button
            type="button"
            onClick={() => setDrawTool((t) => (t === "eraser" ? "pen" : "eraser"))}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${
              drawTool === "eraser" ? "bg-orange-600 text-white" : "border border-[var(--border)] text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
            }`}
            title="Toggle Eraser"
          >
            <Eraser size={13} /> {drawTool === "eraser" ? "Eraser On" : "Eraser"}
          </button>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
            <span>Size</span>
            <input type="range" min={1} max={12} value={penSize} onChange={(e) => setPenSize(Number(e.target.value))} className="w-16 accent-orange-500" />
          </label>
        </div>

        {/* Sarvam Dictate panel */}
        {dictateOpen && (
          <div className="mb-5 rounded-2xl border border-orange-500/25 bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mic size={14} className="text-orange-400" />
                <span className="text-xs font-medium text-[var(--foreground)]">Dictate Note (Sarvam Saaras v4)</span>
                <span className="text-[10px] text-[var(--muted)]">Clips append automatically (up to 30s each)</span>
              </div>
              <button
                type="button"
                onClick={() => setDictateOpen(false)}
                className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                aria-label="Close Dictate panel"
              >
                <X size={14} />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1">
                <VoiceInputButton
                  onError={setDictateError}
                  onTranscript={(transcript) => {
                    setDictateError(null);
                    setDictateText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
                  }}
                />
                <span className="text-[11px] text-[var(--foreground)]/85">Tap mic to record (English, Telugu, or mixed)</span>
              </div>
              {dictateText && (
                <button
                  type="button"
                  onClick={() => {
                    setDictateText("");
                    setDictateOrganizedHtml(null);
                    setDictateOrganizedChecklist([]);
                    setDictateError(null);
                  }}
                  className="ml-auto rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)]"
                >
                  Clear
                </button>
              )}
            </div>

            <textarea
              rows={3}
              value={dictateText}
              onChange={(e) => setDictateText(e.target.value)}
              placeholder="Your spoken transcription will appear here. Multiple recordings append without overwriting..."
              className="mt-3 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs leading-5 text-[var(--foreground)] outline-none focus:border-orange-500/50"
            />

            {dictateError && (
              <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[11px] text-red-700 dark:text-red-200">
                {dictateError}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!dictateText.trim()}
                onClick={() => {
                  const escaped = dictateText
                    .trim()
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/\n/g, "<br>");
                  saveBlocks(activeNote.id, [...activeBlocks, { id: uid("txt"), type: "text", html: escaped }]);
                  setDictateText("");
                  setDictateOrganizedHtml(null);
                  setDictateOrganizedChecklist([]);
                  setDictateOpen(false);
                }}
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
              >
                Insert Raw Text
              </button>

              <button
                type="button"
                disabled={!dictateText.trim()}
                onClick={() => {
                  const lines = dictateText
                    .split(/\r?\n|(?:\.\s+)/)
                    .map((l) => l.trim())
                    .filter(Boolean);
                  if (lines.length === 0) return;
                  saveBlocks(activeNote.id, [
                    ...activeBlocks,
                    { id: uid("chk"), type: "checklist", items: lines.map((text) => ({ id: uid("item"), text, done: false })) },
                  ]);
                  setDictateText("");
                  setDictateOrganizedHtml(null);
                  setDictateOrganizedChecklist([]);
                  setDictateOpen(false);
                }}
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
              >
                Insert as Checklist
              </button>

              <button
                type="button"
                disabled={!dictateText.trim() || dictateOrganizing}
                onClick={async () => {
                  setDictateOrganizing(true);
                  setDictateError(null);
                  try {
                    const resp = await fetch("/api/notes/organize", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        transcript: dictateText.trim(),
                        title: activeNote.title,
                      }),
                    });
                    const data = (await resp.json().catch(() => ({}))) as {
                      html?: string;
                      checklist?: string[];
                      error?: string;
                    };
                    if (!resp.ok) {
                      setDictateError(data.error || "Could not organize note. Your raw transcript is preserved.");
                      return;
                    }
                    setDictateOrganizedHtml(typeof data.html === "string" ? data.html : null);
                    setDictateOrganizedChecklist(Array.isArray(data.checklist) ? data.checklist : []);
                  } catch {
                    setDictateError("Network error while organizing note. Your raw transcript is preserved.");
                  } finally {
                    setDictateOrganizing(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-orange-500 disabled:opacity-50"
              >
                {dictateOrganizing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                {dictateOrganizing ? "Organizing..." : "Organize with AI (Sarvam 105B)"}
              </button>
            </div>

            {(dictateOrganizedHtml !== null || dictateOrganizedChecklist.length > 0) && (
              <div className="mt-3 rounded-xl border border-orange-500/20 bg-[var(--background)] p-3">
                <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-orange-700 dark:text-orange-300">
                  Structured Preview (Editable)
                </p>
                {dictateOrganizedHtml !== null && (
                  <div
                    ref={(el) => {
                      previewEditorRef.current = el;
                      if (el && document.activeElement !== el) {
                        const safeHtml = sanitizeClientNoteHtml(dictateOrganizedHtml);
                        if (el.innerHTML !== safeHtml) {
                          el.innerHTML = safeHtml;
                        }
                      }
                    }}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => setDictateOrganizedHtml((e.target as HTMLDivElement).innerHTML)}
                    aria-label="Editable structured preview"
                    className="prose dark:prose-invert min-h-[56px] max-w-none rounded-lg border border-[var(--border)] bg-[var(--surface)]/60 px-2.5 py-2 text-xs leading-6 text-[var(--foreground)] outline-none focus:border-orange-500/50 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_h2]:text-sm [&_h2]:font-semibold"
                  />
                )}
                <div className="mt-2 space-y-1.5">
                  {dictateOrganizedChecklist.map((item, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-xs text-[var(--muted)]">☐</span>
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDictateOrganizedChecklist((prev) =>
                            prev.map((it, idx) => (idx === i ? val : it))
                          );
                        }}
                        placeholder="Checklist item..."
                        aria-label={`Preview checklist item ${i + 1}`}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)]/60 px-2.5 py-1 text-xs text-[var(--foreground)] outline-none focus:border-orange-500/50"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDictateOrganizedChecklist((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-red-300"
                        aria-label={`Remove preview checklist item ${i + 1}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDictateOrganizedChecklist((prev) => [...prev, ""])}
                    className="inline-flex items-center gap-1 text-[11px] text-orange-700 dark:text-orange-300 hover:text-orange-200"
                  >
                    <Plus size={12} /> Add checklist item
                  </button>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextBlocks: NoteBlock[] = [...activeBlocksRef.current];
                      const rawEdited = previewEditorRef.current
                        ? previewEditorRef.current.innerHTML
                        : dictateOrganizedHtml || "";
                      const sanitizedHtml = sanitizeClientNoteHtml(rawEdited);
                      if (sanitizedHtml) {
                        nextBlocks.push({ id: uid("txt"), type: "text", html: sanitizedHtml });
                      }
                      const cleanChecklist = dictateOrganizedChecklist
                        .map((text) => text.trim())
                        .filter(Boolean);
                      if (cleanChecklist.length > 0) {
                        nextBlocks.push({
                          id: uid("chk"),
                          type: "checklist",
                          items: cleanChecklist.map((text) => ({ id: uid("item"), text, done: false })),
                        });
                      }
                      saveBlocks(activeNote.id, nextBlocks);
                      setDictateText("");
                      setDictateOrganizedHtml(null);
                      setDictateOrganizedChecklist([]);
                      setDictateOpen(false);
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
                  >
                    Insert Organized Note
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Notebook body — all blocks together */}
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 overflow-y-auto px-4 py-6 sm:px-6">
          <input
            type="text"
            value={activeNote.title}
            onChange={(e) => {
              updateNote(activeNote.id, { title: e.target.value, updatedAt: new Date().toISOString() });
              flashSaved();
            }}
            placeholder="Note title..."
            className="w-full bg-transparent text-2xl font-semibold text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]/75"
          />

          {/* Book Link & Tags Bar (persists to Supabase learning_notes) */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3 text-[11px]">
            <select
              aria-label="Link note to a book"
              value={activeNote.sourceBookId ?? ""}
              onChange={(e) => {
                const selectedId = e.target.value || undefined;
                const matched = selectedId
                  ? availableBooks.find((b) => b.id === selectedId)
                  : undefined;
                updateNote(activeNote.id, {
                  sourceBookId: selectedId,
                  sourceBookTitle: matched?.title ?? "",
                });
                flashSaved();
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] text-[var(--foreground)]/85 outline-none focus:border-orange-500/50"
            >
              <option value="">No linked book</option>
              {availableBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  Book: {b.title}
                </option>
              ))}
            </select>

            {(activeNote.tags ?? []).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md border border-orange-500/25 bg-orange-500/10 px-2 py-0.5 text-[10px] text-orange-700 dark:text-orange-200"
              >
                #{tag}
                <button
                  type="button"
                  onClick={() => {
                    updateNote(activeNote.id, {
                      tags: (activeNote.tags ?? []).filter((t) => t !== tag),
                    });
                    flashSaved();
                  }}
                  aria-label={`Remove tag ${tag}`}
                  className="text-orange-300/70 hover:text-[var(--foreground)]"
                >
                  <X size={10} />
                </button>
              </span>
            ))}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = tagDraft.trim().replace(/^#+/, "");
                if (!clean) return;
                const existing = activeNote.tags ?? [];
                if (!existing.includes(clean)) {
                  updateNote(activeNote.id, { tags: [...existing, clean].slice(0, 12) });
                  flashSaved();
                }
                setTagDraft("");
              }}
              className="inline-flex items-center"
            >
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                placeholder="+ Add tag..."
                aria-label="Add tag"
                className="w-24 rounded-md border border-dashed border-[var(--border)] bg-transparent px-2 py-0.5 text-[10px] text-[var(--foreground)]/85 outline-none placeholder:text-[var(--muted)]/75 focus:border-orange-500/50"
              />
            </form>
          </div>

          {activeBlocks.map((block) => {
            if (block.type === "text") {
              return (
                <RichTextBlock
                  key={block.id}
                  html={block.html}
                  syncKey={historyVersion}
                  canRemove={activeBlocks.length > 1}
                  onChange={(nextHtml) =>
                    saveBlocks(
                      activeNote.id,
                      activeBlocks.map((b) => (b.id === block.id ? { ...b, html: nextHtml } : b))
                    )
                  }
                  onRemove={() =>
                    saveBlocks(
                      activeNote.id,
                      activeBlocks.filter((b) => b.id !== block.id)
                    )
                  }
                />
              );
            }

            if (block.type === "checklist") {
              return (
                <div key={block.id} className="space-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1">
                      <CheckSquare size={11} className="text-orange-700 dark:text-orange-300" /> Checklist
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        saveBlocks(
                          activeNote.id,
                          activeBlocks.filter((b) => b.id !== block.id)
                        )
                      }
                      className="hover:text-red-300"
                      aria-label="Remove checklist block"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  {block.items.map((item) => (
                    <div key={item.id} className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          saveBlocks(
                            activeNote.id,
                            activeBlocks.map((b) =>
                              b.id === block.id && b.type === "checklist"
                                ? {
                                    ...b,
                                    items: b.items.map((it) =>
                                      it.id === item.id ? { ...it, done: !it.done } : it
                                    ),
                                  }
                                : b
                            )
                          )
                        }
                        className="shrink-0 text-orange-700 dark:text-orange-300"
                        aria-label={item.done ? "Uncheck task" : "Check task"}
                      >
                        {item.done ? <CheckSquare size={16} /> : <Square size={16} className="text-[var(--muted)]" />}
                      </button>
                      <input
                        type="text"
                        value={item.text}
                        placeholder="Task..."
                        onChange={(e) =>
                          saveBlocks(
                            activeNote.id,
                            activeBlocks.map((b) =>
                              b.id === block.id && b.type === "checklist"
                                ? {
                                    ...b,
                                    items: b.items.map((it) =>
                                      it.id === item.id ? { ...it, text: e.target.value } : it
                                    ),
                                  }
                                : b
                            )
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const newItem: ChecklistItem = { id: uid("item"), text: "", done: false };
                            saveBlocks(
                              activeNote.id,
                              activeBlocks.map((b) =>
                                b.id === block.id && b.type === "checklist"
                                  ? { ...b, items: [...b.items, newItem] }
                                  : b
                              )
                            );
                          }
                        }}
                        className={`min-w-0 flex-1 bg-transparent text-sm outline-none ${
                          item.done ? "text-[var(--muted)] line-through" : "text-[var(--foreground)]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          saveBlocks(
                            activeNote.id,
                            activeBlocks.map((b) =>
                              b.id === block.id && b.type === "checklist"
                                ? { ...b, items: b.items.filter((it) => it.id !== item.id) }
                                : b
                            )
                          )
                        }
                        className="text-[var(--muted)]/80 hover:text-red-300"
                        aria-label="Remove item"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      saveBlocks(
                        activeNote.id,
                        activeBlocks.map((b) =>
                          b.id === block.id && b.type === "checklist"
                            ? { ...b, items: [...b.items, { id: uid("item"), text: "", done: false }] }
                            : b
                        )
                      )
                    }
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-orange-700 dark:text-orange-300 hover:text-orange-200"
                  >
                    <Plus size={12} /> Add item
                  </button>
                </div>
              );
            }

            return (
              <DrawingBlock
                key={block.id}
                block={block}
                penColor={activeColor}
                penSize={penSize}
                drawTool={drawTool}
                onSave={(dataUrl) =>
                  saveBlocks(
                    activeNote.id,
                    activeBlocks.map((b) => (b.id === block.id ? { ...b, dataUrl } : b))
                  )
                }
                onRemove={() =>
                  saveBlocks(
                    activeNote.id,
                    activeBlocks.filter((b) => b.id !== block.id)
                  )
                }
              />
            );
          })}
        </div>
      </div>
    );
  }

  // --- NOTES HOME VIEW ---
  const renderCard = (note: (typeof notes)[number]) => {
    const extra = extras[note.id] || {};
    const blocks = extra.blocks || [];
    const checklistCount = blocks.filter((b) => b.type === "checklist").length + (extra.checklist?.length ? 1 : 0);
    const hasDrawing = blocks.some((b) => b.type === "drawing" && b.dataUrl) || Boolean(extra.drawingDataUrl);

    return (
      <div
        key={note.id}
        onClick={() => setActiveNoteId(note.id)}
        className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:border-orange-500/40 hover:bg-orange-500/[0.04]"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-sm font-semibold text-[var(--foreground)]">{note.title?.trim() || "Untitled note"}</h3>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  patchExtra(note.id, { pinned: !extra.pinned });
                }}
                className={`rounded p-1 transition ${
                  extra.pinned ? "text-orange-700 dark:text-orange-300" : "text-[var(--muted)]/80 opacity-0 group-hover:opacity-100 hover:text-[var(--foreground)]"
                }`}
              >
                <Pin size={13} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteNote(note.id);
                }}
                className="rounded p-1 text-[var(--muted)]/80 opacity-0 transition group-hover:opacity-100 hover:text-red-300"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs leading-5 text-[var(--muted)]">
            {note.content?.trim() || "Empty note"}
          </p>
        </div>
        <div className="mt-4 flex items-center justify-between text-[10px] text-[var(--muted)]">
          <span>{formatDate(note.updatedAt || note.createdAt)}</span>
          <div className="flex items-center gap-2">
            {checklistCount > 0 && (
              <span className="inline-flex items-center gap-1 text-orange-700 dark:text-orange-300">
                <CheckSquare size={11} /> Checklist
              </span>
            )}
            {hasDrawing && (
              <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                <PenTool size={11} /> Sketch
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">My Notes</h1>
            <p className="mt-1 text-xs text-[var(--muted)]">Write, add checklists, and sketch freely in the same note.</p>
          </div>
          <button
            type="button"
            onClick={handleCreateNote}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-orange-500"
          >
            <Plus size={16} /> New Note
          </button>
        </div>

        <div className="relative mt-6">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes by title or content..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]/75 focus:border-orange-500/50"
          />
        </div>

        {filteredNotes.length === 0 ? (
          <div className="mt-16 flex flex-col items-center justify-center text-center">
            <NotebookPen size={34} className="mb-3 text-[var(--muted)]/80" />
            <p className="text-sm font-medium text-[var(--foreground)]/85">
              {query.trim() ? "No notes match your search." : "No notes yet"}
            </p>
            {!query.trim() && (
              <button
                type="button"
                onClick={handleCreateNote}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-medium text-white hover:bg-orange-500"
              >
                <Plus size={14} /> Create your first note
              </button>
            )}
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {pinnedNotes.length > 0 && (
              <section>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">Pinned</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{pinnedNotes.map(renderCard)}</div>
              </section>
            )}
            {otherNotes.length > 0 && (
              <section>
                {pinnedNotes.length > 0 && (
                  <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">All Notes</p>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{otherNotes.map(renderCard)}</div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

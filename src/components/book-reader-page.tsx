"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { useWorkspaceContext } from "@/context/WorkspaceContext";
import {
  BookOpen, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Search, Bookmark, BookmarkCheck,
  Highlighter, MessageSquare, Sparkles, StickyNote, Layers, List, X, Maximize2, Minimize2,
  Send, Library, FileText, Bot, Languages, Volume2, Wand2
} from "lucide-react";
import { demoDocument } from "@/lib/mock-data";
import ExplainInMyLanguagePanel, { type ExplainAction } from "@/components/explanation/ExplainInMyLanguagePanel";
import LanguageSelector from "@/components/language/LanguageSelector";
import { getLanguagePreferences } from "@/lib/language-preferences";
import { getLanguageLabel } from "@/lib/languages";
import { generateMockExplanation } from "@/lib/explanation-service";

type Msg = { role: "user" | "assistant"; content: string; meta?: string };

type Props = {
  onOpenLibrary: () => void;
  onOpenNotes?: () => void;
  onOpenFlashcards?: () => void;
  readerTarget?: { bookId?: string; bookTitle?: string; pageNumber?: number; chapter?: string } | null;
  onClearReaderTarget?: () => void;
};

export default function BookReaderPage({ onOpenLibrary, onOpenNotes, onOpenFlashcards, readerTarget, onClearReaderTarget }: Props) {
  const { addNote, addFlashcards, findOrCreateDeck, openReaderTarget, clearReaderTarget, pendingNoteId, pendingDeckId, setPendingNoteId, setPendingDeckId } = useWorkspaceContext();
  const { notes, decks, readerTarget: rt } = useWorkspaceContext();

  const [bookTitle, setBookTitle] = useState("");
  const [currentChapter, setCurrentChapter] = useState("");
  const bookTitleRef = useRef(bookTitle);
  const currentChapterRef = useRef(currentChapter);

  useEffect(() => {
    if (rt) {
      bookTitleRef.current = rt.bookTitle || "Untitled";
      currentChapterRef.current = rt.chapter || "";
    }
  }, [rt]);

  const openTarget = openReaderTarget ?? (() => {});
  const clearTarget = clearReaderTarget ?? (() => {});

  return null;
}
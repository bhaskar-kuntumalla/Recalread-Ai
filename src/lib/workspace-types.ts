export type WorkspaceLanguage = string;

export type WorkspaceNote = {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  sourceBookId?: string;
  sourceBookTitle?: string;
  chapter?: string;
  pageNumber?: number;
  language: WorkspaceLanguage;
  tags: string[];
  favorite: boolean;
  notebookId?: string;
  // legacy/display helpers
  subject?: string;
  color?: string;
  linkedTo?: string;
};

export type FlashcardDifficulty = "again" | "hard" | "good" | "easy";

export type WorkspaceFlashcard = {
  id: string;
  deckId: string;
  question: string;
  answer: string;
  explanation?: string;
  language: WorkspaceLanguage;
  difficulty: FlashcardDifficulty;
  sourceBookId?: string;
  sourceBookTitle?: string;
  chapter?: string;
  pageNumber?: number;
  createdAt: string;
  updatedAt: string;
  // Display helpers
  back?: string;
  front?: string;
  deck?: string;
};

export type WorkspaceFlashcardDeck = {
  id: string;
  title: string;
  description: string;
  language: WorkspaceLanguage;
  sourceBookId?: string;
  cardIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceStateV1 = {
  version: 1;
  notes: WorkspaceNote[];
  decks: WorkspaceFlashcardDeck[];
  flashcards: WorkspaceFlashcard[];
};

export const WORKSPACE_STORAGE_KEY = "recallread.workspace.v1";

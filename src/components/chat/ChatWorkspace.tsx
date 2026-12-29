"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Brain, CalendarDays, Layers } from "lucide-react";
import Logo from "@/components/brand/Logo";
import ChatComposer, { type QueuedImageItem, type QueuedPdfItem } from "@/components/chat/ChatComposer";
import ChatHomeSecondary from "@/components/chat/ChatHomeSecondary";
import MessageList from "@/components/chat/MessageList";
import { useWorkspaceContext } from "@/context/WorkspaceContext";
import { resolveCanonicalDocumentId } from "@/lib/cloud-library-sync";
import { buildPdfFingerprint, generateId } from "@/lib/conversation-utils";
import { detectKindFromBytes } from "@/lib/file-validation";
import { getLanguageLabel, type ExplanationStyle } from "@/lib/languages";
import { getSarvamCodeForPreference } from "@/lib/language-intelligence";
import { readLearningProfile } from "@/lib/learning-profile";
import { runDocumentOcr, type OcrProgressView } from "@/lib/pdf-ocr-client";
import {
  CLIENT_IMAGE_MAX_COUNT,
  CLIENT_MAX_ATTACHMENTS,
  CLIENT_PDF_MAX_COUNT,
  precheckPdfFile,
  uploadPdfDirect,
  PdfUploadError,
  type UploadedPdfDocument,
} from "@/lib/pdf-upload-client";
import { getBlobStore, getConversationRepository } from "@/lib/repositories";
import type {
  BookRecord,
  ConversationRecord,
  MessageAttachment,
  MessageRecord,
  MessageSource,
  SourceMode,
  WebSource,
  WebStatus,
} from "@/lib/repositories/types";
import { streamChatCompletion } from "@/lib/sse-client";
import { scopedStorageKey } from "@/lib/storage-scope";

const MAX_CHAT_IMAGE_SIZE = 7 * 1024 * 1024;
const CONV_DOC_MAP_KEY = "recallread.conv-doc-ids.v1";
const SOURCE_MODE_STORAGE_KEY = "recallread.source-mode.v1";

function readStoredSourceMode(): SourceMode {
  if (typeof window === "undefined") return "resources_only";
  try {
    const val = window.localStorage.getItem(scopedStorageKey(SOURCE_MODE_STORAGE_KEY));
    return val === "resources_web" ? "resources_web" : "resources_only";
  } catch {
    return "resources_only";
  }
}

function writeStoredSourceMode(mode: SourceMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedStorageKey(SOURCE_MODE_STORAGE_KEY), mode);
  } catch {
    // non-fatal
  }
}

function sanitizeIncomingWebSources(raw: unknown): WebSource[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const clean: WebSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { title?: unknown; url?: unknown; snippet?: unknown; domain?: unknown };
    if (typeof obj.url !== "string" || !obj.url.trim()) continue;
    try {
      const parsed = new URL(obj.url.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const domain =
        typeof obj.domain === "string" && obj.domain.trim()
          ? obj.domain.trim()
          : parsed.hostname.replace(/^www\./i, "");
      const title = typeof obj.title === "string" && obj.title.trim() ? obj.title.trim() : domain;
      const snippet = typeof obj.snippet === "string" ? obj.snippet.trim() : "";
      clean.push({ title, url: parsed.toString(), snippet, domain });
    } catch {
      continue;
    }
  }
  return clean.length > 0 ? clean : undefined;
}

function readConvDocMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(CONV_DOC_MAP_KEY));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function getStoredDocId(key: string | null | undefined): string | null {
  if (!key) return null;
  const val = readConvDocMap()[key];
  return typeof val === "string" && val ? val : null;
}

function setStoredDocId(key: string, docId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const map = readConvDocMap();
    if (docId) map[key] = docId;
    else delete map[key];
    window.localStorage.setItem(scopedStorageKey(CONV_DOC_MAP_KEY), JSON.stringify(map));
  } catch {
    // non-fatal
  }
}

type UploadedChatImage = {
  storagePath: string;
  previewUrl: string;
};

async function uploadChatImage(file: File, conversationId: string): Promise<UploadedChatImage | null> {
  try {
    const form = new FormData();
    form.append("file", file, file.name);
    form.append("conversationId", conversationId);
    const resp = await fetch("/api/chat/images", { method: "POST", body: form });
    if (!resp.ok) return null;
    const data = (await resp.json().catch(() => null)) as {
      ok?: unknown;
      storagePath?: unknown;
      url?: unknown;
      signedUrl?: unknown;
    } | null;
    if (!data?.ok || typeof data.storagePath !== "string" || !data.storagePath.trim()) {
      return null;
    }
    const previewUrl =
      typeof data.url === "string" && data.url.startsWith("/api/chat/images?")
        ? data.url
        : typeof data.signedUrl === "string" && data.signedUrl.startsWith("https://")
          ? data.signedUrl
          : "";
    if (!previewUrl) return null;
    return { storagePath: data.storagePath, previewUrl };
  } catch {
    return null;
  }
}

function getLatestStoredImage(
  msgs: MessageRecord[]
): { name: string; storagePath: string; previewUrl?: string } | null {
  for (let i = msgs.length - 1; i >= Math.max(0, msgs.length - 8); i--) {
    const m = msgs[i];
    if (m.role !== "user" || !m.attachments || m.attachments.length === 0) continue;
    for (let j = m.attachments.length - 1; j >= 0; j--) {
      const att = m.attachments[j];
      if (att.kind === "image" && typeof att.storagePath === "string" && att.storagePath.trim()) {
        return {
          name: att.name,
          storagePath: att.storagePath,
          previewUrl: att.previewUrl,
        };
      }
    }
  }
  return null;
}

const suggestions = [
  {
    icon: BookOpen,
    title: "Understand a book",
    description: "Attach a PDF and explore its concepts with page citations.",
    prompt: "Help me understand a book chapter clearly.",
  },
  {
    icon: CalendarDays,
    title: "Create a study plan",
    description: "Turn your syllabus into a daily revision plan.",
    prompt: "Help me create a 7-day study plan for my exams.",
  },
  {
    icon: Layers,
    title: "Explain with math & code",
    description: "Get structured answers, tables, formulas, and code blocks.",
    prompt: "Explain binary search with a table, time complexity formula, and Python code.",
  },
  {
    icon: Brain,
    title: "Test my knowledge",
    description: "Practice concepts with crisp questions and answers.",
    prompt: "Give me 3 practice questions on database normalization with short answers.",
  },
];

function buildCleanHistory(
  msgs: MessageRecord[],
  maxItems = 8,
  maxCharsPerItem = 1500
): Array<{ role: "user" | "assistant"; content: string }> {
  // Exclude error assistant turns AND the unanswered user turn immediately before them
  // so retries never send the failed question twice in history.
  return msgs
    .filter((m, idx, arr) => {
      if (!m.content.trim()) return false;
      const isErr = m.status === "error" || (m.meta || "").startsWith("Error:");
      if (isErr) return false;
      const next = arr[idx + 1];
      const nextIsErr =
        next && (next.status === "error" || (next.meta || "").startsWith("Error:"));
      if (m.role === "user" && nextIsErr) return false;
      return true;
    })
    .slice(-maxItems)
    .map((m) => ({ role: m.role, content: m.content.slice(0, maxCharsPerItem) }));
}

export default function ChatWorkspace({
  conversationId,
  conversationMeta,
  recentConversations,
  onConversationCreated,
  onConversationsChanged,
  onSelectConversation,
  onOpenLibrary,
  onOpenNotes,
  chatLang,
  chatStyle,
  hasChatOverride,
  onChatLangChange,
  onChatStyleChange,
  onResetLanguage,
  isGuest: _isGuest = false,
  lockedBook,
  currentPage,
  onPageCitationClick,
  compact = false,
  externalPrompt,
  onExternalPromptConsumed,
  onAssistantResponse,
}: {
  conversationId: string | null;
  conversationMeta: ConversationRecord | null;
  recentConversations: ConversationRecord[];
  onConversationCreated: (conv: ConversationRecord) => void;
  onConversationsChanged: () => void;
  onSelectConversation: (conv: ConversationRecord) => void;
  onOpenLibrary: () => void;
  onOpenNotes: () => void;
  chatLang: string;
  chatStyle: ExplanationStyle;
  hasChatOverride: boolean;
  onChatLangChange: (lang: string) => void;
  onChatStyleChange: (style: ExplanationStyle) => void;
  onResetLanguage: () => void;
  isGuest?: boolean;
  lockedBook?: {
    id: string;
    documentId?: string;
    fileName: string;
    aiEligible: boolean;
    aiIneligibleReason?: string;
    loadFile: () => Promise<File | null>;
  };
  currentPage?: number;
  onPageCitationClick?: (page: number) => void;
  compact?: boolean;
  externalPrompt?: { id: string; text: string; autoSend?: boolean } | null;
  onExternalPromptConsumed?: () => void;
  onAssistantResponse?: (msg: { id: string; content: string; status: "complete" | "error" }) => void;
}) {
  const { addNote } = useWorkspaceContext();
  const repo = getConversationRepository();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const sentBlobUrlsRef = useRef<Set<string>>(new Set());
  const lastSentImageRef = useRef<{
    conversationId: string;
    file: File;
    name: string;
    storagePath?: string;
    previewUrl?: string;
  } | null>(null);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<UploadedPdfDocument | null>(null);
  const [pdfPhase, setPdfPhase] = useState<"idle" | "uploading" | "ocr" | "ready" | "failed">("idle");
  const [ocrProgress, setOcrProgress] = useState<OcrProgressView | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [libraryBooks, setLibraryBooks] = useState<BookRecord[]>([]);
  const [pdfQueue, setPdfQueue] = useState<QueuedPdfItem[]>([]);
  const [imageQueue, setImageQueue] = useState<QueuedImageItem[]>([]);
  const [loadingStatusText, setLoadingStatusText] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [sourceMode, setSourceMode] = useState<SourceMode>("resources_only");
  const [translateMessageId, setTranslateMessageId] = useState<string | null>(null);
  const [composerTranslateOpen, setComposerTranslateOpen] = useState(false);
  const [composerTranslationSeed, setComposerTranslationSeed] = useState("");
  void _isGuest;

  useEffect(() => {
    queueMicrotask(() => {
      setSourceMode(readStoredSourceMode());
    });
  }, []);

  const handleSourceModeChange = useCallback((nextMode: SourceMode) => {
    setSourceMode(nextMode);
    writeStoredSourceMode(nextMode);
  }, []);

  const persistConversationDocId = useCallback(
    (convId: string | null | undefined, docId: string | null, fileName?: string | null) => {
      if (!convId) return;
      setStoredDocId(convId, docId);
      if (!convId.startsWith("book:")) {
        repo.updateConversationDocument(convId, docId, fileName);
      }
    },
    [repo]
  );

  // Synchronize messages strictly by conversationId and cancel any in-flight request.
  useEffect(() => {
    const prevId = activeConvIdRef.current;
    // When ensureConversation() just created this conversation for an active send/stream,
    // activeConvIdRef already matches conversationId — do NOT reload from storage and wipe
    // the live streaming assistant placeholder.
    if (prevId === conversationId && conversationId !== null) {
      return;
    }

    activeConvIdRef.current = conversationId;
    if (lastSentImageRef.current && lastSentImageRef.current.conversationId !== conversationId) {
      lastSentImageRef.current = null;
    }
    const knownDocId = conversationMeta?.documentId || getStoredDocId(conversationId);
    const shouldClearPdf =
      !lockedBook &&
      (selectedPdf !== null
        ? conversationMeta?.bookId !== buildPdfFingerprint(selectedPdf)
        : uploadedDoc !== null && knownDocId !== uploadedDoc.id);

    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    ocrAbortRef.current?.abort();
    ocrAbortRef.current = null;

    const loadedMessages = conversationId ? repo.listMessages(conversationId) : [];

    queueMicrotask(() => {
      if (activeConvIdRef.current !== conversationId) return;
      setIsLoading(false);
      setStreamingMessageId(null);
      setTranslateMessageId(null);
      setComposerTranslateOpen(false);
      setPdfError(null);
      setStorageWarning(null);
      setOcrProgress(null);
      if (shouldClearPdf) {
        setSelectedPdf(null);
        setUploadedDoc(null);
        setPdfPhase("idle");
      }
      setMessages(loadedMessages);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  const startOcrLoop = useCallback(
    async (docId: string, expectedConvId: string | null) => {
      ocrAbortRef.current?.abort();
      const controller = new AbortController();
      ocrAbortRef.current = controller;
      setPdfPhase("ocr");
      setPdfError(null);

      const languageCode = getSarvamCodeForPreference(chatLang || "auto");
      const result = await runDocumentOcr(docId, {
        signal: controller.signal,
        languageCode,
        onProgress: (p) => {
          if (activeConvIdRef.current !== expectedConvId) return;
          setOcrProgress(p);
        },
      });
      if (ocrAbortRef.current === controller) ocrAbortRef.current = null;
      if (activeConvIdRef.current !== expectedConvId) return;

      if (result.state === "ready") {
        setUploadedDoc((prev) => (prev && prev.id === docId ? { ...prev, status: "ready" } : prev));
        setPdfPhase("ready");
        setOcrProgress(result.progress);
      } else if (result.state === "failed") {
        setUploadedDoc((prev) => (prev && prev.id === docId ? { ...prev, status: "failed" } : prev));
        setPdfPhase("failed");
        setPdfError(result.message || "OCR processing failed. Click Retry to try again.");
      }
    },
    [chatLang]
  );

  // Refresh / cross-device recovery: prefer cloud pdf_document_id on conversationMeta,
  // falling back to localStorage for legacy conversations with null pdf_document_id.
  useEffect(() => {
    const lookupKey = lockedBook ? `book:${lockedBook.id}` : conversationId;
    const cloudDocId = !lockedBook ? conversationMeta?.documentId || null : null;
    const savedDocId = cloudDocId || getStoredDocId(lookupKey);
    if (!savedDocId) return;
    if (!lockedBook && conversationId && cloudDocId && getStoredDocId(conversationId) !== cloudDocId) {
      setStoredDocId(conversationId, cloudDocId);
    }

    let cancelled = false;
    const expectedConv = conversationId;
    void fetch(`/api/documents/${encodeURIComponent(savedDocId)}`)
      .then(async (resp) => {
        if (!resp.ok || cancelled) return;
        const body = (await resp.json()) as { document?: UploadedPdfDocument & { lastError?: string | null } };
        const doc = body?.document;
        if (!doc || cancelled || activeConvIdRef.current !== expectedConv) return;
        setUploadedDoc(doc);
        if (doc.status === "ready") {
          setPdfPhase("ready");
        } else if (doc.status === "ocr_pending" || doc.status === "ocr_running") {
          void startOcrLoop(doc.id, expectedConv);
        } else if (doc.status === "failed") {
          setPdfPhase("failed");
          setPdfError(doc.lastError || "Document processing failed. Please retry or re-upload.");
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [conversationId, conversationMeta?.documentId, lockedBook, startOcrLoop]);

  useEffect(() => {
    const blobUrls = sentBlobUrlsRef.current;
    return () => {
      streamAbortRef.current?.abort();
      ocrAbortRef.current?.abort();
      for (const url of blobUrls) {
        URL.revokeObjectURL(url);
      }
      blobUrls.clear();
    };
  }, []);

  const missingPdfNotice =
    !lockedBook &&
    conversationMeta?.contextType === "book" &&
    conversationMeta.resourceName &&
    !selectedPdf &&
    !uploadedDoc &&
    pdfQueue.length === 0 &&
    libraryBooks.length === 0 &&
    !conversationMeta.documentId &&
    !getStoredDocId(conversationId)
      ? `Re-attach "${conversationMeta.resourceName}" to ask new questions grounded in this PDF. Past messages remain preserved.`
      : lockedBook && !lockedBook.aiEligible
        ? lockedBook.aiIneligibleReason ||
          "This PDF exceeds current AI chat limits (20 MB). You can still read it here."
        : null;

  const ensureConversation = useCallback(
    (pdfFile: File | null): ConversationRecord => {
      if (conversationId) {
        const existing = repo.getConversation(conversationId);
        if (existing) return existing;
      }
      const created = repo.createConversation(
        lockedBook
          ? {
              contextType: "book",
              bookId: lockedBook.id,
              resourceName: lockedBook.fileName,
            }
          : pdfFile
            ? {
                contextType: "book",
                bookId: buildPdfFingerprint(pdfFile),
                resourceName: pdfFile.name,
              }
            : {
                contextType: "general",
                bookId: null,
                imageId: null,
                resourceName: null,
              }
      );
      if (created.storageWarning) setStorageWarning(created.storageWarning);
      activeConvIdRef.current = created.data.id;
      onConversationCreated(created.data);
      return created.data;
    },
    [conversationId, lockedBook, onConversationCreated, repo]
  );

  // Revoke the preview URL when the selected image is replaced, removed or the workspace unmounts,
  // unless it was handed off to a sent message as an in-session fallback thumbnail.
  useEffect(() => {
    const previewUrl = selectedImage?.previewUrl;
    const sentUrls = sentBlobUrlsRef.current;
    return () => {
      if (previewUrl && !sentUrls.has(previewUrl)) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [selectedImage]);

  const handleImageSelect = async (file: File | null) => {
    setImageError(null);
    if (!file) {
      setSelectedImage(null);
      return;
    }
    if (isLoading) {
      setImageError("Please wait for the current request to finish before changing the image.");
      return;
    }
    if (selectedPdf || lockedBook) {
      setImageError("Remove the PDF before attaching an image.");
      return;
    }
    if (conversationMeta?.contextType === "book") {
      setImageError("Images cannot be added to a PDF conversation. Start a new conversation to ask about an image.");
      return;
    }
    if (file.size === 0) {
      setImageError("The selected image is empty.");
      return;
    }
    if (file.size > MAX_CHAT_IMAGE_SIZE) {
      setImageError("This image is too large. Maximum size is 7 MB.");
      return;
    }
    // Validate by file signature, not only by the browser-reported type or extension.
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const detected = detectKindFromBytes(head);
    if (!detected || detected.kind !== "image") {
      setImageError("Unsupported file. Please choose a JPEG, PNG or WebP image.");
      return;
    }
    setSelectedImage({ file, previewUrl: URL.createObjectURL(file) });
  };

  const startDirectUpload = useCallback(
    async (file: File, convId: string) => {
      setPdfPhase("uploading");
      setPdfError(null);
      setOcrProgress(null);
      try {
        const doc = await uploadPdfDirect(file);
        if (activeConvIdRef.current !== convId) return;
        persistConversationDocId(convId, doc.id, doc.fileName);
        lastSentImageRef.current = null;
        setUploadedDoc(doc);
        if (doc.status === "ready") {
          setPdfPhase("ready");
        } else if (doc.status === "ocr_pending" || doc.status === "ocr_running") {
          void startOcrLoop(doc.id, convId);
        } else if (doc.status === "failed") {
          setPdfPhase("failed");
          setPdfError("PDF validation failed. Please upload a valid PDF.");
        }
      } catch (err) {
        if (activeConvIdRef.current !== convId) return;
        setPdfPhase("failed");
        setPdfError(
          err instanceof PdfUploadError
            ? err.message
            : "Unable to upload PDF directly to storage. Please try again."
        );
      }
    },
    [persistConversationDocId, startOcrLoop]
  );

  const handlePdfSelect = (file: File | null) => {
    setPdfError(null);
    if (!file) return;
    if (selectedImage) {
      setPdfError("Remove the image before attaching a PDF.");
      return;
    }
    const precheckErr = precheckPdfFile(file);
    if (precheckErr) {
      setPdfError(precheckErr);
      return;
    }

    const nextFingerprint = buildPdfFingerprint(file);
    const sameAsCurrentFile =
      selectedPdf !== null && buildPdfFingerprint(selectedPdf) === nextFingerprint;
    const sameAsConversation =
      conversationMeta?.contextType === "book" &&
      conversationMeta.bookId === nextFingerprint;

    let targetConvId = conversationId;
    if ((!sameAsCurrentFile && !sameAsConversation && messages.length > 0) || !targetConvId) {
      streamAbortRef.current?.abort();
      ocrAbortRef.current?.abort();
      const fresh = repo.createConversation({
        contextType: "book",
        bookId: nextFingerprint,
        resourceName: file.name,
      });
      if (fresh.storageWarning) setStorageWarning(fresh.storageWarning);
      targetConvId = fresh.data.id;
      activeConvIdRef.current = fresh.data.id;
      setMessages([]);
      setInput("");
      setTranslateMessageId(null);
      setComposerTranslateOpen(false);
      onConversationCreated(fresh.data);
    }

    setSelectedPdf(file);
    setUploadedDoc(null);
    void startDirectUpload(file, targetConvId);
  };

  const handleRetryPdf = async () => {
    if (uploadedDoc && pdfPhase === "failed" && uploadedDoc.status === "failed") {
      setPdfError(null);
      try {
        const resp = await fetch(`/api/documents/${encodeURIComponent(uploadedDoc.id)}/ocr/retry`, {
          method: "POST",
        });
        if (!resp.ok) {
          const data = (await resp.json().catch(() => ({}))) as { error?: unknown };
          setPdfError(
            typeof data.error === "string" && data.error.trim()
              ? data.error
              : "Could not retry OCR. Please re-upload the PDF."
          );
          return;
        }
        void startOcrLoop(uploadedDoc.id, activeConvIdRef.current);
      } catch {
        setPdfError("Network error while retrying OCR. Please try again.");
      }
      return;
    }

    if (selectedPdf && activeConvIdRef.current) {
      void startDirectUpload(selectedPdf, activeConvIdRef.current);
    }
  };

  const uploadQueuedPdf = useCallback(
    async (item: QueuedPdfItem, expectedConvId: string | null) => {
      try {
        const doc = await uploadPdfDirect(item.file);
        if (expectedConvId) {
          persistConversationDocId(expectedConvId, doc.id, doc.fileName);
        }
        lastSentImageRef.current = null;
        if (doc.status === "ready") {
          setUploadedDoc(doc);
          setPdfPhase("ready");
        }
        setPdfQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  doc,
                  phase:
                    doc.status === "ready"
                      ? "ready"
                      : doc.status === "ocr_pending" || doc.status === "ocr_running"
                        ? "ocr"
                        : "failed",
                  error: doc.status === "failed" ? "Validation failed." : null,
                }
              : q
          )
        );
        if (doc.status === "ocr_pending" || doc.status === "ocr_running") {
          const langCode = getSarvamCodeForPreference(chatLang || "auto");
          const ocrRes = await runDocumentOcr(doc.id, {
            languageCode: langCode,
            onProgress: (p) => {
              setPdfQueue((prev) =>
                prev.map((q) => (q.id === item.id ? { ...q, ocrProgress: p } : q))
              );
            },
          });
          if (ocrRes.state === "ready" && activeConvIdRef.current === expectedConvId) {
            setUploadedDoc({ ...doc, status: "ready" });
            setPdfPhase("ready");
          }
          setPdfQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    phase: ocrRes.state === "ready" ? "ready" : "failed",
                    doc: q.doc
                      ? { ...q.doc, status: ocrRes.state === "ready" ? "ready" : "failed" }
                      : null,
                    error:
                      ocrRes.state === "failed"
                        ? ocrRes.message || "OCR processing failed."
                        : null,
                  }
                : q
            )
          );
        }
      } catch (err) {
        const msg =
          err instanceof PdfUploadError
            ? err.message
            : "Upload failed. Click Retry.";
        setPdfQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, phase: "failed", error: msg } : q))
        );
      }
    },
    [chatLang, persistConversationDocId]
  );

  const handleSelectFiles = useCallback(
    async (files: File[]) => {
      setPdfError(null);
      setImageError(null);
      const pdfErrors: string[] = [];
      const imgErrors: string[] = [];
      const newPdfItems: QueuedPdfItem[] = [];
      const newImgItems: QueuedImageItem[] = [];

      const existingPdfIds = new Set(pdfQueue.map((q) => q.id));
      const existingImgIds = new Set(imageQueue.map((q) => q.id));

      let pdfCount = pdfQueue.length + libraryBooks.length;
      let imgCount = imageQueue.length;

      for (const file of files) {
        if (pdfCount + imgCount >= CLIENT_MAX_ATTACHMENTS) {
          pdfErrors.push(`Maximum ${CLIENT_MAX_ATTACHMENTS} attachments allowed per message.`);
          break;
        }
        const isImg =
          file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
        const isPdf =
          file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

        if (isPdf) {
          if (pdfCount >= CLIENT_PDF_MAX_COUNT) {
            pdfErrors.push(`Maximum ${CLIENT_PDF_MAX_COUNT} PDFs allowed per message.`);
            continue;
          }
          const check = precheckPdfFile(file);
          if (check) {
            pdfErrors.push(`${file.name}: ${check}`);
            continue;
          }
          const fp = buildPdfFingerprint(file);
          if (existingPdfIds.has(fp)) continue;
          existingPdfIds.add(fp);
          pdfCount++;
          newPdfItems.push({
            id: fp,
            file,
            phase: "uploading",
            doc: null,
            ocrProgress: null,
            error: null,
          });
        } else if (isImg) {
          if (imgCount >= CLIENT_IMAGE_MAX_COUNT) {
            imgErrors.push(`Maximum ${CLIENT_IMAGE_MAX_COUNT} images allowed per message.`);
            continue;
          }
          if (file.size === 0) {
            imgErrors.push(`${file.name}: Image is empty.`);
            continue;
          }
          if (file.size > MAX_CHAT_IMAGE_SIZE) {
            imgErrors.push(`${file.name}: Exceeds 7 MB limit.`);
            continue;
          }
          const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
          const detected = detectKindFromBytes(head);
          if (!detected || detected.kind !== "image") {
            imgErrors.push(`${file.name}: Invalid image file.`);
            continue;
          }
          const imgId = `${file.name}-${file.size}-${file.lastModified}`;
          if (existingImgIds.has(imgId)) continue;
          existingImgIds.add(imgId);
          imgCount++;
          newImgItems.push({
            id: imgId,
            file,
            previewUrl: URL.createObjectURL(file),
          });
        } else {
          pdfErrors.push(`${file.name}: Unsupported file type (use PDF, JPG, PNG, WebP).`);
        }
      }

      if (pdfErrors.length > 0) setPdfError(pdfErrors.join(" · "));
      if (imgErrors.length > 0) setImageError(imgErrors.join(" · "));

      if (newImgItems.length > 0) {
        setImageQueue((prev) => [...prev, ...newImgItems]);
      }

      if (newPdfItems.length > 0) {
        let targetConvId = activeConvIdRef.current;
        if (!targetConvId) {
          const fresh = repo.createConversation({
            contextType: "book",
            bookId: newPdfItems[0].id,
            resourceName: newPdfItems[0].file.name,
          });
          targetConvId = fresh.data.id;
          activeConvIdRef.current = targetConvId;
          onConversationCreated(fresh.data);
        }
        setPdfQueue((prev) => [...prev, ...newPdfItems]);
        // Upload each PDF independently in parallel so one failure never drops the rest.
        for (const item of newPdfItems) {
          void uploadQueuedPdf(item, targetConvId);
        }
      }
    },
    [imageQueue, libraryBooks.length, onConversationCreated, pdfQueue, repo, uploadQueuedPdf]
  );

  const handleRetryPdfQueueItem = useCallback(
    async (id: string) => {
      const target = pdfQueue.find((q) => q.id === id);
      if (!target) return;
      setPdfQueue((prev) =>
        prev.map((q) =>
          q.id === id
            ? { ...q, phase: target.doc?.status === "failed" ? "ocr" : "uploading", error: null }
            : q
        )
      );
      if (target.doc && target.doc.status === "failed") {
        try {
          const resp = await fetch(`/api/documents/${encodeURIComponent(target.doc.id)}/ocr/retry`, {
            method: "POST",
          });
          if (!resp.ok) {
            setPdfQueue((prev) =>
              prev.map((q) => (q.id === id ? { ...q, phase: "failed", error: "Could not retry OCR." } : q))
            );
            return;
          }
          const ocrRes = await runDocumentOcr(target.doc.id, {
            languageCode: getSarvamCodeForPreference(chatLang || "auto"),
            onProgress: (p) => {
              setPdfQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ocrProgress: p } : q)));
            },
          });
          setPdfQueue((prev) =>
            prev.map((q) =>
              q.id === id
                ? {
                    ...q,
                    phase: ocrRes.state === "ready" ? "ready" : "failed",
                    doc: q.doc
                      ? { ...q.doc, status: ocrRes.state === "ready" ? "ready" : "failed" }
                      : null,
                    error: ocrRes.state === "failed" ? ocrRes.message || "OCR failed." : null,
                  }
                : q
            )
          );
        } catch {
          setPdfQueue((prev) =>
            prev.map((q) => (q.id === id ? { ...q, phase: "failed", error: "Retry failed." } : q))
          );
        }
        return;
      }
      void uploadQueuedPdf(target, activeConvIdRef.current);
    },
    [chatLang, pdfQueue, uploadQueuedPdf]
  );

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
  };

  // IMAGE PATH: reuses the existing /api/image-chat route (Gemma 4 vision) and uploads
  // the image to private Supabase Storage ("chat-images") in parallel with local blob fallback.
  const sendImageMessage = async (image: File, text: string, localPreviewUrl?: string) => {
    if (conversationMeta?.contextType === "book") {
      setImageError("Images cannot be added to a PDF conversation. Start a new conversation to ask about an image.");
      return;
    }

    const prompt = text || "Explain this image clearly.";
    const conv = ensureConversation(null);
    const convId = conv.id;
    const historyForRequest = buildCleanHistory(messages, 8, 2000);
    const attId = generateId();
    const fallbackPreview = localPreviewUrl || URL.createObjectURL(image);
    if (fallbackPreview.startsWith("blob:")) {
      sentBlobUrlsRef.current.add(fallbackPreview);
    }

    setIsLoading(true);
    setImageError(null);
    setPdfError(null);
    setStorageWarning(null);
    setInput("");

    const initialAttachment: MessageAttachment = {
      id: attId,
      name: image.name,
      kind: "image",
      previewUrl: fallbackPreview,
      sizeBytes: image.size,
    };

    const userSaved = repo.appendMessage({
      conversationId: convId,
      role: "user",
      content: prompt,
      meta: `Image: ${image.name}`,
      attachments: [initialAttachment],
      status: "complete",
    });
    if (userSaved.storageWarning) setStorageWarning(userSaved.storageWarning);
    setMessages((prev) => [...prev, userSaved.data]);
    onConversationsChanged();

    // Always persist the reply. Only update the visible list if this conversation is still active.
    const appendAssistant = (
      content: string,
      meta: string,
      status: "complete" | "error",
      extra?: { modelId?: string; errorMessage?: string }
    ) => {
      const saved = repo.appendMessage({
        conversationId: convId,
        role: "assistant",
        content,
        meta,
        status,
        modelId: extra?.modelId,
        errorMessage: extra?.errorMessage,
      });
      if (saved.storageWarning) setStorageWarning(saved.storageWarning);
      if (activeConvIdRef.current === convId) {
        setMessages((prev) => [...prev, saved.data]);
      }
      onConversationsChanged();
    };

    try {
      const form = new FormData();
      form.append("file", image, image.name);
      form.append("mode", text ? "ask" : "explain");
      form.append("message", prompt);
      form.append("language", getLanguageLabel(chatLang || undefined));
      if (historyForRequest.length > 0) {
        form.append("history", JSON.stringify(historyForRequest));
      }

      const [uploadRes, resp] = await Promise.all([
        uploadChatImage(image, convId),
        fetch("/api/image-chat", { method: "POST", body: form }),
      ]);

      if (uploadRes) {
        const persistentAttachment: MessageAttachment = {
          ...initialAttachment,
          storagePath: uploadRes.storagePath,
          previewUrl: uploadRes.previewUrl,
        };
        repo.updateMessage(convId, userSaved.data.id, { attachments: [persistentAttachment] });
        if (activeConvIdRef.current === convId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === userSaved.data.id ? { ...m, attachments: [persistentAttachment] } : m
            )
          );
        }
        if (fallbackPreview.startsWith("blob:")) {
          sentBlobUrlsRef.current.delete(fallbackPreview);
          URL.revokeObjectURL(fallbackPreview);
        }
        lastSentImageRef.current = {
          conversationId: convId,
          file: image,
          name: image.name,
          storagePath: uploadRes.storagePath,
          previewUrl: uploadRes.previewUrl,
        };
      } else {
        lastSentImageRef.current = {
          conversationId: convId,
          file: image,
          name: image.name,
          previewUrl: fallbackPreview,
        };
      }

      const data = (await resp.json().catch(() => null)) as {
        answer?: unknown;
        error?: unknown;
        modelUsed?: unknown;
      } | null;

      if (!resp.ok || typeof data?.answer !== "string" || !data.answer.trim()) {
        const msg =
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : "Image analysis failed. Please try again.";
        appendAssistant(msg, "Error: Image request failed", "error", { errorMessage: msg });
        // Keep the image and the typed question so the user can retry without re-selecting.
        setInput(text);
        return;
      }

      const modelId = typeof data.modelUsed === "string" && data.modelUsed ? data.modelUsed : "gemma4";
      appendAssistant(data.answer, `Image analysis · ${modelId === "gemma4" ? "Gemma 4" : modelId}`, "complete", {
        modelId,
      });
      // Clear only the image that was sent, never a different one chosen while the request ran.
      setSelectedImage((current) => (current?.file === image ? null : current));
    } catch {
      const msg = "Network error while analyzing the image. Check your connection and try again.";
      appendAssistant(msg, "Error: Image request failed", "error", { errorMessage: msg });
      setInput(text);
    } finally {
      setIsLoading(false);
    }
  };

  const sendMessage = async (
    overrideText?: string,
    options?: { skipUserAppend?: boolean; baseMessages?: MessageRecord[] }
  ) => {
    const text = (typeof overrideText === "string" ? overrideText : input).trim();
    if (isLoading || submittingRef.current) return;
    submittingRef.current = true;
    try {

    // Only the composer's send action uses the attached image(s). Retry, regenerate and quick
    // prompts pass explicit text and must stay on the text path.
    if (
      typeof overrideText !== "string" &&
      imageQueue.length > 0 &&
      pdfQueue.length === 0 &&
      libraryBooks.length === 0 &&
      !selectedPdf &&
      !uploadedDoc &&
      !lockedBook
    ) {
      const prompt = text || "Explain these images clearly.";
      const conv = ensureConversation(null);
      const convId = conv.id;
      const historyForRequest = buildCleanHistory(messages, 8, 2000);
      setIsLoading(true);
      setImageError(null);
      setInput("");
      const initialAttachments: MessageAttachment[] = imageQueue.map((img) => {
        if (img.previewUrl.startsWith("blob:")) {
          sentBlobUrlsRef.current.add(img.previewUrl);
        }
        return {
          id: img.id,
          name: img.file.name,
          kind: "image",
          previewUrl: img.previewUrl,
          sizeBytes: img.file.size,
        };
      });
      const userSaved = repo.appendMessage({
        conversationId: convId,
        role: "user",
        content: prompt,
        meta: `Images (${imageQueue.length}): ${imageQueue.map((i) => i.file.name).join(", ")}`,
        attachments: initialAttachments,
        status: "complete",
      });
      setMessages((prev) => [...prev, userSaved.data]);
      onConversationsChanged();
      const snapshotQueue = [...imageQueue];
      const results = await Promise.allSettled(
        snapshotQueue.map(async (img) => {
          const form = new FormData();
          form.append("file", img.file, img.file.name);
          form.append("mode", text ? "ask" : "explain");
          form.append("message", prompt);
          form.append("language", getLanguageLabel(chatLang || undefined));
          if (historyForRequest.length > 0) {
            form.append("history", JSON.stringify(historyForRequest));
          }
          const [uploaded, resp] = await Promise.all([
            uploadChatImage(img.file, convId),
            fetch("/api/image-chat", { method: "POST", body: form }),
          ]);
          const data = (await resp.json().catch(() => null)) as { answer?: unknown; error?: unknown } | null;
          if (!resp.ok || typeof data?.answer !== "string" || !data.answer.trim()) {
            throw new Error(typeof data?.error === "string" ? data.error : `Failed to analyze ${img.file.name}`);
          }
          return {
            id: img.id,
            file: img.file,
            name: img.file.name,
            previewUrl: img.previewUrl,
            uploaded,
            answer: data.answer.trim(),
          };
        })
      );
      const succeededIds = new Set<string>();
      const uploadedById = new Map<string, UploadedChatImage>();
      const parts: string[] = [];
      const failedNames: string[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") {
          succeededIds.add(r.value.id);
          if (r.value.uploaded) {
            uploadedById.set(r.value.id, r.value.uploaded);
          }
          lastSentImageRef.current = {
            conversationId: convId,
            file: r.value.file,
            name: r.value.name,
            storagePath: r.value.uploaded?.storagePath,
            previewUrl: r.value.uploaded?.previewUrl ?? r.value.previewUrl,
          };
          parts.push(
            results.length > 1
              ? `### ${r.value.name}\n\n${r.value.answer}`
              : r.value.answer
          );
        } else {
          failedNames.push(r.reason instanceof Error ? r.reason.message : "Image failed");
        }
      }
      if (uploadedById.size > 0) {
        const updatedAttachments = initialAttachments.map((att) => {
          const up = uploadedById.get(att.id);
          if (!up) return att;
          return { ...att, storagePath: up.storagePath, previewUrl: up.previewUrl };
        });
        repo.updateMessage(convId, userSaved.data.id, { attachments: updatedAttachments });
        if (activeConvIdRef.current === convId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === userSaved.data.id ? { ...m, attachments: updatedAttachments } : m
            )
          );
        }
      }
      if (parts.length > 0) {
        const saved = repo.appendMessage({
          conversationId: convId,
          role: "assistant",
          content: parts.join("\n\n---\n\n"),
          meta: `Image analysis · ${succeededIds.size}/${snapshotQueue.length} succeeded`,
          modelId: "gemma4",
          status: "complete",
        });
        setMessages((prev) => [...prev, saved.data]);
      }
      if (failedNames.length > 0) {
        setImageError(failedNames.join(" · "));
      }
      setImageQueue((prev) => prev.filter((img) => !succeededIds.has(img.id)));
      setIsLoading(false);
      onConversationsChanged();
      return;
    }

    if (selectedImage && typeof overrideText !== "string") {
      await sendImageMessage(selectedImage.file, text, selectedImage.previewUrl);
      return;
    }

    if (!text) return;

    // Resolve direct-uploaded document reference (never send PDF bytes to /api/document-chat).
    let activeDoc: UploadedPdfDocument | null = uploadedDoc;

    if (lockedBook) {
      if (!lockedBook.aiEligible) {
        setPdfError(
          lockedBook.aiIneligibleReason ||
            "This PDF exceeds current AI Document Chat limits (20 MB)."
        );
        return;
      }
      if (!activeDoc || activeDoc.status === "failed") {
        const canonicalLockedId = resolveCanonicalDocumentId(lockedBook);
        const cachedDocId = canonicalLockedId || getStoredDocId(`book:${lockedBook.id}`);
        if (cachedDocId) {
          try {
            const statusResp = await fetch(`/api/documents/${encodeURIComponent(cachedDocId)}`);
            if (statusResp.ok) {
              const statusBody = (await statusResp.json()) as { document?: UploadedPdfDocument };
              if (statusBody.document) {
                activeDoc = statusBody.document;
                setStoredDocId(`book:${lockedBook.id}`, statusBody.document.id);
                setUploadedDoc(activeDoc);
              }
            }
          } catch {
            // Will fall back to upload only if no canonical cloud record is reachable.
          }
        }
      }
      if (!activeDoc || activeDoc.status === "failed") {
        const canonicalLockedId = resolveCanonicalDocumentId(lockedBook);
        const loadedFile = await lockedBook.loadFile();
        if (!loadedFile) {
          setPdfError(
            canonicalLockedId
              ? `Could not load "${lockedBook.fileName}" from cloud storage. Please refresh and try again.`
              : `Could not load "${lockedBook.fileName}" from local browser storage. Please re-upload it in My Library.`
          );
          return;
        }
        setPdfPhase("uploading");
        setPdfError(null);
        try {
          const uploaded = await uploadPdfDirect(loadedFile);
          setStoredDocId(`book:${lockedBook.id}`, uploaded.id);
          activeDoc = uploaded;
          setUploadedDoc(uploaded);
          if (uploaded.status === "ready") {
            setPdfPhase("ready");
          } else if (uploaded.status === "ocr_pending" || uploaded.status === "ocr_running") {
            void startOcrLoop(uploaded.id, activeConvIdRef.current);
            setPdfError("This scanned PDF is running OCR. Please wait until pages are ready, then send again.");
            return;
          } else {
            setPdfPhase("failed");
            setPdfError("PDF validation failed. Please upload a valid PDF.");
            return;
          }
        } catch (err) {
          setPdfPhase("failed");
          setPdfError(
            err instanceof PdfUploadError
              ? err.message
              : "Unable to upload PDF directly to storage. Please try again."
          );
          return;
        }
      }
    }

    // Multi-book / unified attachment resolution: gather all ready document IDs.
    const resolvedDocIds: string[] = [];
    const resolvedDocNames: string[] = [];
    if (activeDoc && (pdfPhase === "ready" || activeDoc.status === "ready")) {
      resolvedDocIds.push(activeDoc.id);
      resolvedDocNames.push(activeDoc.fileName);
    }
    for (const qItem of pdfQueue) {
      if (qItem.phase === "ready" && qItem.doc && !resolvedDocIds.includes(qItem.doc.id)) {
        resolvedDocIds.push(qItem.doc.id);
        resolvedDocNames.push(qItem.doc.fileName);
      }
    }
    const stillUploadingPdf = pdfQueue.some((q) => q.phase === "uploading" || q.phase === "ocr");
    if (stillUploadingPdf) {
      setPdfError("Please wait for attached PDFs to finish uploading/OCR before sending.");
      return;
    }

    let resolvedPrimaryDoc: UploadedPdfDocument | null = null;
    if (libraryBooks.length > 0) {
      const blobs = getBlobStore();
      setIsLoading(true);
      setLoadingStatusText("Retrieving book content...");
      for (const libBook of libraryBooks) {
        const canonicalLibId = resolveCanonicalDocumentId(libBook);
        let libDocId = canonicalLibId || getStoredDocId(`book:${libBook.id}`);
        if (libDocId) {
          try {
            const stResp = await fetch(`/api/documents/${encodeURIComponent(libDocId)}`);
            if (stResp.ok) {
              const stBody = (await stResp.json()) as { document?: UploadedPdfDocument };
              if (stBody.document?.status === "ready") {
                setStoredDocId(`book:${libBook.id}`, stBody.document.id);
                if (!resolvedPrimaryDoc) resolvedPrimaryDoc = stBody.document;
                if (!resolvedDocIds.includes(stBody.document.id)) {
                  resolvedDocIds.push(stBody.document.id);
                  resolvedDocNames.push(libBook.title);
                }
                continue;
              }
            }
          } catch {
            // Fall through to upload once.
          }
        }
        const blob = await blobs.getBlob(libBook.blobKey);
        if (!blob) {
          setIsLoading(false);
          setLoadingStatusText(null);
          setPdfError(
            canonicalLibId
              ? `Could not reach "${libBook.title}" in cloud storage. Please refresh and try again.`
              : `Could not load "${libBook.title}" from local storage.`
          );
          return;
        }
        try {
          setLoadingStatusText(`Uploading "${libBook.title}" once to private storage...`);
          const uploaded = await uploadPdfDirect(
            new File([blob], libBook.fileName, { type: "application/pdf" })
          );
          setStoredDocId(`book:${libBook.id}`, uploaded.id);
          libDocId = uploaded.id;
          if (uploaded.status === "ocr_pending" || uploaded.status === "ocr_running") {
            setIsLoading(false);
            setLoadingStatusText(null);
            setPdfError(`"${libBook.title}" is a scanned PDF. OCR must finish before asking questions.`);
            void startOcrLoop(uploaded.id, activeConvIdRef.current);
            return;
          }
          if (uploaded.status !== "ready") {
            setIsLoading(false);
            setLoadingStatusText(null);
            setPdfError(`"${libBook.title}" could not be validated.`);
            return;
          }
          if (!resolvedPrimaryDoc) resolvedPrimaryDoc = uploaded;
          if (!resolvedDocIds.includes(libDocId)) {
            resolvedDocIds.push(libDocId);
            resolvedDocNames.push(libBook.title);
          }
        } catch (err) {
          setIsLoading(false);
          setLoadingStatusText(null);
          setPdfError(
            err instanceof PdfUploadError
              ? err.message
              : `Unable to upload "${libBook.title}". Please try again.`
          );
          return;
        }
      }
      setLoadingStatusText("Preparing relevant context...");
    }

    // Multi-turn recovery for non-locked document conversations:
    // if composer chips were cleared after Turn 1 (or page refreshed), recover the bound documentId.
    if (!lockedBook && resolvedDocIds.length === 0) {
      const fallbackConvKey = conversationId || activeConvIdRef.current;
      const fallbackDocId = conversationMeta?.documentId || getStoredDocId(fallbackConvKey);
      if (fallbackDocId) {
        try {
          setIsLoading(true);
          setLoadingStatusText("Retrieving attached document...");
          const stResp = await fetch(`/api/documents/${encodeURIComponent(fallbackDocId)}`);
          if (stResp.ok) {
            const stBody = (await stResp.json()) as {
              document?: UploadedPdfDocument & { lastError?: string | null };
            };
            if (stBody.document) {
              activeDoc = stBody.document;
              setUploadedDoc(stBody.document);
              if (stBody.document.status === "ready") {
                setPdfPhase("ready");
                resolvedPrimaryDoc = stBody.document;
                resolvedDocIds.push(stBody.document.id);
                resolvedDocNames.push(stBody.document.fileName);
              } else if (
                stBody.document.status === "ocr_pending" ||
                stBody.document.status === "ocr_running"
              ) {
                setPdfPhase("ocr");
              } else if (stBody.document.status === "failed") {
                setPdfPhase("failed");
                if (stBody.document.lastError) setPdfError(stBody.document.lastError);
              }
            }
          }
        } catch {
          // Leave resolvedDocIds empty so the standard error message is shown below.
        }
      }
    }

    const isPdfConversation =
      Boolean(lockedBook) ||
      Boolean(selectedPdf) ||
      Boolean(activeDoc) ||
      libraryBooks.length > 0 ||
      conversationMeta?.contextType === "book";

    if (isPdfConversation && resolvedDocIds.length === 0) {
      setIsLoading(false);
      setLoadingStatusText(null);
      if (pdfPhase === "uploading") {
        setPdfError("Your PDF is still uploading to private storage. Please wait a moment and send again.");
      } else if (pdfPhase === "failed") {
        setPdfError(pdfError || "PDF upload failed. Click Retry or re-upload the PDF.");
      } else if (conversationMeta?.resourceName) {
        setPdfError(
          `Please re-attach "${conversationMeta.resourceName}" before asking a new document question, or start a New conversation.`
        );
      } else {
        setPdfError("Please wait for the PDF upload to finish.");
      }
      return;
    }

    if (activeDoc && (pdfPhase === "uploading" || activeDoc.status === "uploaded" || activeDoc.status === "validating")) {
      setIsLoading(true);
      setPdfError(null);
      setLoadingStatusText("Preparing PDF…");

      const deadline = Date.now() + 15_000;
      let latestDoc = activeDoc;
      while (Date.now() < deadline) {
        try {
          const pollRes = await fetch(
            `/api/documents/${encodeURIComponent(activeDoc.id)}`,
            { cache: "no-store" }
          );
          if (pollRes.ok) {
            const payload = (await pollRes.json()) as {
              document?: {
                id: string;
                fileName: string;
                byteSize: number;
                pageCount: number | null;
                status: UploadedPdfDocument["status"];
                hasExtractableText: boolean | null;
                lastError: string | null;
              };
            };
            if (payload.document) {
              latestDoc = payload.document;
              setUploadedDoc(payload.document);
              if (payload.document.status === "ready") {
                setPdfPhase("ready");
                if (!resolvedDocIds.includes(payload.document.id)) {
                  resolvedDocIds.push(payload.document.id);
                  resolvedDocNames.push(payload.document.fileName);
                }
                break;
              }
              if (
                payload.document.status === "ocr_pending" ||
                payload.document.status === "ocr_running"
              ) {
                setPdfPhase("ocr");
                setIsLoading(false);
                setLoadingStatusText(null);
                setPdfError(
                  "OCR is still processing pages for this PDF. Please wait until it finishes."
                );
                return;
              }
              if (payload.document.status === "failed") {
                setPdfPhase("failed");
                setIsLoading(false);
                setLoadingStatusText(null);
                setPdfError(
                  payload.document.lastError ||
                    "PDF validation failed. Please re-upload a valid PDF."
                );
                return;
              }
            }
          }
        } catch {
          // Transient poll error; keep retrying within the 15 s window.
        }
        if (Date.now() + 1_500 >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, 1_500));
      }

      if (latestDoc.status !== "ready") {
        setIsLoading(false);
        setLoadingStatusText(null);
        setPdfError(
          "Your PDF is taking longer than expected to prepare. Please wait a moment and send again."
        );
        return;
      }
      setLoadingStatusText("Preparing relevant context...");
    }
    if (activeDoc && (pdfPhase === "ocr" || activeDoc.status === "ocr_pending" || activeDoc.status === "ocr_running")) {
      setPdfError("OCR is still processing pages for this PDF. Please wait until it finishes.");
      return;
    }
    if (activeDoc && (pdfPhase === "failed" || activeDoc.status === "failed")) {
      setPdfError(pdfError || "PDF processing failed. Click Retry or re-upload the PDF.");
      return;
    }

    const conv = ensureConversation(selectedPdf);
    const convId = conv.id;
    const baseList = options?.baseMessages ?? messages;
    const historyForRequest = buildCleanHistory(baseList, 8, activeDoc ? 1500 : 2000);

    setIsLoading(true);
    setPdfError(null);
    setStorageWarning(null);
    setInput("");

    let workingMessages = baseList;
    if (!options?.skipUserAppend) {
      const msgAttachments: MessageAttachment[] = [
        ...pdfQueue.map<MessageAttachment>((q) => ({
          id: q.id,
          name: q.doc?.fileName || q.file.name,
          kind: "pdf",
          documentId: q.doc?.id,
          sizeBytes: q.doc?.byteSize ?? q.file.size,
        })),
        ...libraryBooks.map<MessageAttachment>((b) => ({
          id: `book:${b.id}`,
          name: b.title,
          kind: "library_book",
          documentId: getStoredDocId(`book:${b.id}`) || undefined,
          sizeBytes: b.fileSizeBytes,
        })),
        ...imageQueue.map<MessageAttachment>((img) => ({
          id: img.id,
          name: img.file.name,
          kind: "image",
          previewUrl: img.previewUrl,
          sizeBytes: img.file.size,
        })),
      ];
      if (msgAttachments.length === 0 && activeDoc) {
        msgAttachments.push({
          id: activeDoc.id,
          name: activeDoc.fileName,
          kind: "pdf",
          documentId: activeDoc.id,
          sizeBytes: activeDoc.byteSize,
        });
      }
      const userSaved = repo.appendMessage({
        conversationId: convId,
        role: "user",
        content: text,
        meta: activeDoc ? `Attached: ${activeDoc.fileName}` : undefined,
        attachments: msgAttachments.length > 0 ? msgAttachments : undefined,
        status: "complete",
      });
      if (userSaved.storageWarning) setStorageWarning(userSaved.storageWarning);
      workingMessages = [...baseList, userSaved.data];
      setMessages(workingMessages);
      onConversationsChanged();
    }

    // Take immutable snapshot of queued attachments so the composer clears immediately (ChatGPT-style)
    // and async work never reads cleared React state.
    const snapshotImages = [...imageQueue];
    const snapshotPdfs = [...pdfQueue];
    const snapshotBooks = [...libraryBooks];

    // DOCUMENT-GROUNDED + OPTIONAL IMAGE MULTIMODAL PATH:
    // If images are also queued, analyze them first via /api/image-chat (vision model),
    // then send ONE unified JSON request to /api/document-chat containing both documentIds & imageAnalyses.
    if (resolvedDocIds.length > 0) {
      const controller = new AbortController();
      streamAbortRef.current = controller;
      const imageAnalyses: Array<{ name: string; analysis: string }> = [];
      let failedImageCount = 0;

      // Clear composer queues immediately after submission snapshot is captured.
      if (snapshotImages.length > 0) setImageQueue([]);
      if (snapshotPdfs.length > 0) setPdfQueue([]);
      if (snapshotBooks.length > 0) setLibraryBooks([]);
      if (!lockedBook && resolvedDocIds.length > 0) {
        // Persist the conversation's primary document binding locally & to Supabase pdf_document_id.
        const boundName =
          resolvedDocNames[0] ||
          resolvedPrimaryDoc?.fileName ||
          activeDoc?.fileName ||
          undefined;
        persistConversationDocId(convId, resolvedDocIds[0], boundName);
        lastSentImageRef.current = null;
      }
      if (!lockedBook && (snapshotPdfs.length > 0 || snapshotBooks.length > 0)) {
        // Clear only the composer selection chip; keep the conversation's document binding active.
        setSelectedPdf(null);
        const primaryDoc =
          snapshotPdfs.find((q) => q.doc && q.doc.id === resolvedDocIds[0])?.doc ??
          resolvedPrimaryDoc ??
          (activeDoc && activeDoc.id === resolvedDocIds[0] ? activeDoc : null);
        if (primaryDoc) {
          setUploadedDoc(primaryDoc);
          setPdfPhase("ready");
        }
      }

      if (snapshotImages.length > 0) {
        setLoadingStatusText(`Analyzing ${snapshotImages.length} attached image(s)...`);
        const imgResults = await Promise.allSettled(
          snapshotImages.map(async (img) => {
            const form = new FormData();
            form.append("file", img.file, img.file.name);
            form.append("mode", "ask");
            form.append(
              "message",
              text
                ? `Describe what is clearly visible in this image that helps answer: ${text}`
                : "Describe all clearly visible text, diagrams, labels, and key details in this image."
            );
            form.append("language", getLanguageLabel(chatLang || undefined));
            const r = await fetch("/api/image-chat", { method: "POST", body: form, signal: controller.signal });
            const d = (await r.json().catch(() => null)) as { answer?: unknown; error?: unknown } | null;
            if (!r.ok || typeof d?.answer !== "string" || !d.answer.trim()) {
              throw new Error(typeof d?.error === "string" ? d.error : `Failed to analyze ${img.file.name}`);
            }
            return { id: img.id, name: img.file.name, analysis: d.answer.trim() };
          })
        );
        const succeededImgIds = new Set<string>();
        const failedImgItems: QueuedImageItem[] = [];
        const imgErrors: string[] = [];
        imgResults.forEach((res, idx) => {
          if (res.status === "fulfilled") {
            succeededImgIds.add(res.value.id);
            imageAnalyses.push({ name: res.value.name, analysis: res.value.analysis });
          } else {
            failedImageCount++;
            failedImgItems.push(snapshotImages[idx]);
            imgErrors.push(res.reason instanceof Error ? res.reason.message : "Image analysis failed");
          }
        });
        if (imgErrors.length > 0) setImageError(imgErrors.join(" · "));
        // Keep succeeded preview URLs alive while displayed inside the sent user message.
        if (failedImgItems.length > 0) {
          setImageQueue((prev) => [...prev, ...failedImgItems]);
        }

        // Do not silently produce a PDF-only answer when all attached images failed analysis.
        if (failedImageCount > 0 && imageAnalyses.length === 0) {
          const errMsg = `Could not analyze the attached image(s): ${imgErrors.join(" · ")}. Failed image(s) remain attached so you can retry without re-uploading your PDF.`;
          const errSaved = repo.appendMessage({
            conversationId: convId,
            role: "assistant",
            content: errMsg,
            meta: "Error: Image analysis failed",
            status: "error",
            errorMessage: errMsg,
            retryText: text,
          });
          setMessages((prev) => [...prev, errSaved.data]);
          setLoadingStatusText(null);
          setIsLoading(false);
          onConversationsChanged();
          return;
        }
      }

      setLoadingStatusText(
        imageAnalyses.length > 0
          ? "Combining PDF and image findings..."
          : "Generating AI answer..."
      );
      try {
        const resp = await fetch("/api/document-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(resolvedDocIds.length === 1
              ? { documentId: resolvedDocIds[0] }
              : { documentIds: resolvedDocIds }),
            ...(imageAnalyses.length > 0 ? { imageAnalyses } : {}),
            ...(typeof currentPage === "number" && Number.isInteger(currentPage) && currentPage >= 1
              ? { currentPage }
              : {}),
            message: text,
            sourceMode,
            language: chatLang || "same_as_input",
            style: chatStyle || "simple",
            ...(historyForRequest.length > 0 ? { history: historyForRequest } : {}),
          }),
          signal: controller.signal,
        });
        if (activeConvIdRef.current !== convId) return;

        if (!resp.ok) {
          let errMsg = "Document request failed. Please try again.";
          const errText = await resp.text();
          try {
            const j = JSON.parse(errText) as { error?: unknown };
            if (typeof j?.error === "string" && j.error.trim()) errMsg = j.error;
            else if (errText.trim()) errMsg = errText.trim().slice(0, 400);
          } catch {
            if (errText.trim()) errMsg = errText.trim().slice(0, 400);
          }
          const errSaved = repo.appendMessage({
            conversationId: convId,
            role: "assistant",
            content: errMsg,
            meta: "Error: Document request failed",
            status: "error",
            errorMessage: errMsg,
            retryText: text,
          });
          setMessages((prev) => [...prev, errSaved.data]);
          setInput(text);
          onConversationsChanged();
          return;
        }

        const data = (await resp.json()) as {
          answer?: unknown;
          content?: unknown;
          sources?: unknown;
          webSources?: unknown;
          webStatus?: unknown;
          usedOcr?: unknown;
          truncatedContext?: unknown;
        };
        const answer =
          (typeof data.answer === "string" && data.answer) ||
          (typeof data.content === "string" && data.content) ||
          "No response from AI.";
        const sources: MessageSource[] | undefined = Array.isArray(data.sources)
          ? (data.sources as unknown[])
              .filter((s): s is { page: unknown; excerpt: unknown } => !!s && typeof s === "object")
              .filter(
                (s) =>
                  Number.isFinite(Number(s.page)) && typeof s.excerpt === "string"
              )
              .map((s) => ({ page: Number(s.page), excerpt: String(s.excerpt) }))
          : undefined;
        const webSources = sanitizeIncomingWebSources(data.webSources);
        const webStatus: WebStatus | undefined =
          data.webStatus === "ok" || data.webStatus === "empty" || data.webStatus === "unavailable"
            ? data.webStatus
            : undefined;

        const metaParts = [
          `Response: ${getLanguageLabel(chatLang || undefined)}`,
          data.usedOcr ? "Sarvam Document AI OCR" : "Document-grounded",
        ];
        if (resolvedDocNames.length > 1) metaParts.push(`${resolvedDocNames.length} PDFs`);
        if (webSources && webSources.length > 0) metaParts.push(`${webSources.length} web source(s)`);
        if (imageAnalyses.length > 0) metaParts.push(`${imageAnalyses.length} image(s) analyzed`);
        if (failedImageCount > 0) metaParts.push(`${failedImageCount} image(s) failed`);
        if (data.truncatedContext) metaParts.push("Key pages selected");

        const saved = repo.appendMessage({
          conversationId: convId,
          role: "assistant",
          content: answer,
          meta: metaParts.join(" · "),
          sources: sources && sources.length > 0 ? sources : undefined,
          webSources,
          webStatus,
          documentName: resolvedDocNames.join(", "),
          modelId: "sarvam-105b",
          status: "complete",
        });
        if (saved.storageWarning) setStorageWarning(saved.storageWarning);
        setMessages((prev) => [...prev, saved.data]);
        onConversationsChanged();
      } catch (err) {
        if (activeConvIdRef.current !== convId) return;
        if (err instanceof Error && err.name === "AbortError") return;
        const msg = "Something went wrong while processing your request.";
        const errSaved = repo.appendMessage({
          conversationId: convId,
          role: "assistant",
          content: msg,
          meta: "Error: Document request failed",
          status: "error",
          errorMessage: msg,
          retryText: text,
        });
        setMessages((prev) => [...prev, errSaved.data]);
        setInput(text);
        onConversationsChanged();
      } finally {
        if (streamAbortRef.current === controller) streamAbortRef.current = null;
        setLoadingStatusText(null);
        setIsLoading(false);
      }
      return;
    }

    // IMAGE FOLLOW-UP PATH: when recent turn(s) in this conversation include an image
    // (and no PDF/book override is active), route follow-up Q2/Q3 directly through
    // /api/image-chat so Gemma 4 sees the actual image rather than only Q1's summary.
    const storedFollowUpImage = !isPdfConversation ? getLatestStoredImage(baseList) : null;
    const memFollowUpImage =
      !isPdfConversation &&
      lastSentImageRef.current &&
      lastSentImageRef.current.conversationId === convId
        ? lastSentImageRef.current
        : null;
    if (
      sourceMode !== "resources_web" &&
      !isPdfConversation &&
      (storedFollowUpImage || memFollowUpImage)
    ) {
      setLoadingStatusText("Analyzing attached image...");
      const controller = new AbortController();
      streamAbortRef.current = controller;
      try {
        const form = new FormData();
        if (storedFollowUpImage?.storagePath) {
          form.append("storagePath", storedFollowUpImage.storagePath);
        } else if (memFollowUpImage?.storagePath) {
          form.append("storagePath", memFollowUpImage.storagePath);
        } else if (memFollowUpImage?.file) {
          form.append("file", memFollowUpImage.file, memFollowUpImage.name);
        }
        form.append("mode", "ask");
        form.append("message", text);
        form.append("language", getLanguageLabel(chatLang || undefined));
        if (historyForRequest.length > 0) {
          form.append("history", JSON.stringify(historyForRequest));
        }
        const resp = await fetch("/api/image-chat", { method: "POST", body: form, signal: controller.signal });
        const data = (await resp.json().catch(() => null)) as {
          answer?: unknown;
          error?: unknown;
          modelUsed?: unknown;
        } | null;
        if (!resp.ok || typeof data?.answer !== "string" || !data.answer.trim()) {
          const msg =
            typeof data?.error === "string" && data.error.trim()
              ? data.error
              : "Image follow-up failed. Please try again or re-attach the image.";
          const errSaved = repo.appendMessage({
            conversationId: convId,
            role: "assistant",
            content: msg,
            meta: "Error: Image follow-up failed",
            status: "error",
            errorMessage: msg,
            retryText: text,
          });
          setMessages((prev) => [...prev, errSaved.data]);
          setInput(text);
          onConversationsChanged();
          return;
        }
        const modelId = typeof data.modelUsed === "string" && data.modelUsed ? data.modelUsed : "gemma4";
        const saved = repo.appendMessage({
          conversationId: convId,
          role: "assistant",
          content: data.answer,
          meta: `Image analysis · ${modelId === "gemma4" ? "Gemma 4" : modelId}`,
          modelId,
          status: "complete",
        });
        if (saved.storageWarning) setStorageWarning(saved.storageWarning);
        setMessages((prev) => [...prev, saved.data]);
        onConversationsChanged();
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        const msg = "Network error while analyzing the image follow-up. Please retry.";
        const errSaved = repo.appendMessage({
          conversationId: convId,
          role: "assistant",
          content: msg,
          meta: "Error: Image follow-up failed",
          status: "error",
          errorMessage: msg,
          retryText: text,
        });
        setMessages((prev) => [...prev, errSaved.data]);
        setInput(text);
        onConversationsChanged();
      } finally {
        if (streamAbortRef.current === controller) streamAbortRef.current = null;
        setLoadingStatusText(null);
        setIsLoading(false);
      }
      return;
    }

    // GENERAL STREAMING CHAT PATH (new /api/chat/stream; /api/chat/route.ts stays untouched)
    const tempId = generateId();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let streamedContent = "";
    let streamWebSources: WebSource[] | undefined;
    let streamWebStatus: WebStatus | undefined;

    const placeholder: MessageRecord = {
      id: tempId,
      conversationId: convId,
      role: "assistant",
      content: "",
      meta: `Response: ${getLanguageLabel(chatLang || undefined)}`,
      modelId: "sarvam-105b",
      status: "complete",
      createdAt: new Date().toISOString(),
    };
    setStreamingMessageId(tempId);
    setMessages((prev) => [...prev, placeholder]);

    try {
      const lp = readLearningProfile();
      const result = await streamChatCompletion({
        message: text,
        history: historyForRequest,
        languageHint: chatLang,
        sourceMode,
        learningProfile: {
          difficulty: lp.difficulty,
          simpleExplanations: lp.simpleExplanations,
          includeExamples: lp.includeExamples,
          stepByStep: lp.stepByStep,
        },
        signal: controller.signal,
        onMeta: (meta) => {
          streamWebSources = meta.webSources;
          streamWebStatus = meta.webStatus;
          if (activeConvIdRef.current !== convId) return;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId
                ? { ...m, webSources: meta.webSources, webStatus: meta.webStatus }
                : m
            )
          );
        },
        onDelta: (_chunk, accumulated) => {
          streamedContent = accumulated;
          if (activeConvIdRef.current !== convId) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...m, content: accumulated } : m))
          );
        },
      });
      if (activeConvIdRef.current !== convId) return;

      const finalWebSources = result.webSources ?? streamWebSources;
      const finalWebStatus = result.webStatus ?? streamWebStatus;
      const streamMetaParts = [`Response: ${getLanguageLabel(chatLang || undefined)}`];
      if (finalWebSources && finalWebSources.length > 0) {
        streamMetaParts.push(`${finalWebSources.length} web source(s)`);
      }
      if (result.truncated) streamMetaParts.push("Truncated");

      const finalSaved = repo.appendMessage({
        id: tempId,
        conversationId: convId,
        role: "assistant",
        content: result.content,
        meta: streamMetaParts.join(" · "),
        webSources: finalWebSources,
        webStatus: finalWebStatus,
        modelId: "sarvam-105b",
        status: "complete",
      });
      if (finalSaved.storageWarning) setStorageWarning(finalSaved.storageWarning);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? finalSaved.data : m)));
      onConversationsChanged();
    } catch (err) {
      if (activeConvIdRef.current !== convId) return;
      if (err instanceof Error && err.name === "AbortError") {
        // User stopped streaming: keep any partial text cleanly, or drop empty bubble.
        if (streamedContent.trim()) {
          const partialSaved = repo.appendMessage({
            id: tempId,
            conversationId: convId,
            role: "assistant",
            content: streamedContent,
            meta: `Response: ${getLanguageLabel(chatLang || undefined)} · Stopped`,
            webSources: streamWebSources,
            webStatus: streamWebStatus,
            modelId: "sarvam-105b",
            status: "complete",
          });
          setMessages((prev) => prev.map((m) => (m.id === tempId ? partialSaved.data : m)));
          onConversationsChanged();
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
        }
        return;
      }

      const errMsg =
        err instanceof Error && err.message.trim()
          ? err.message
          : "Something went wrong while processing your request.";
      const errSaved = repo.appendMessage({
        id: tempId,
        conversationId: convId,
        role: "assistant",
        content: errMsg,
        meta: "Error: Request failed",
        status: "error",
        errorMessage: errMsg,
        retryText: text,
      });
      setMessages((prev) => prev.map((m) => (m.id === tempId ? errSaved.data : m)));
      setInput(text);
      onConversationsChanged();
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      setStreamingMessageId(null);
      setIsLoading(false);
    }
    } finally {
      submittingRef.current = false;
    }
  };

  const consumedPromptIdRef = useRef<string | null>(null);
  const onAssistantResponseRef = useRef(onAssistantResponse);
  useEffect(() => {
    onAssistantResponseRef.current = onAssistantResponse;
  }, [onAssistantResponse]);
  const prevLoadingRef = useRef(false);
  const lastNotifiedMsgIdRef = useRef<string | null>(null);

  useEffect(() => {
    const wasLoading = prevLoadingRef.current;
    prevLoadingRef.current = isLoading;
    if (wasLoading && !isLoading && !streamingMessageId) {
      const last = messages[messages.length - 1];
      if (last && last.role === "assistant" && last.id !== lastNotifiedMsgIdRef.current) {
        lastNotifiedMsgIdRef.current = last.id;
        onAssistantResponseRef.current?.({
          id: last.id,
          content: last.content,
          status: last.status,
        });
      }
    }
  }, [isLoading, streamingMessageId, messages]);

  useEffect(() => {
    if (!externalPrompt || externalPrompt.id === consumedPromptIdRef.current) return;
    consumedPromptIdRef.current = externalPrompt.id;
    queueMicrotask(() => {
      if (externalPrompt.autoSend && !isLoading) {
        void sendMessage(externalPrompt.text);
      } else {
        setInput(externalPrompt.text);
        inputRef.current?.focus();
      }
      onExternalPromptConsumed?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  const handleRetry = (retryText: string) => {
    if (isLoading || !conversationId) {
      sendMessage(retryText);
      return;
    }
    // Find the matching failed assistant turn + its user prompt and retry cleanly without duplicates.
    let errIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (
        m.role === "assistant" &&
        (m.status === "error" || (m.meta || "").startsWith("Error:")) &&
        m.retryText === retryText
      ) {
        errIdx = i;
        break;
      }
    }
    if (errIdx > 0 && messages[errIdx - 1].role === "user") {
      const userIdx = errIdx - 1;
      const priorHistory = messages.slice(0, userIdx);
      repo.truncateAfterMessage(conversationId, messages[userIdx].id, false);
      setMessages(messages.slice(0, userIdx + 1));
      sendMessage(retryText, { skipUserAppend: true, baseMessages: priorHistory });
      return;
    }
    sendMessage(retryText);
  };

  const handleRegenerate = (assistantMsg: MessageRecord, index: number) => {
    if (isLoading || !conversationId) return;
    // Find the user message that triggered this assistant answer.
    let userIndex = -1;
    for (let i = index - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        userIndex = i;
        break;
      }
    }
    if (userIndex < 0) return;
    // An image turn cannot be re-run as text: the image is not stored, so regenerating would
    // answer a question about an image the model never received. Ask the user to re-send it.
    if ((messages[userIndex].meta || "").startsWith("Image:")) {
      setImageError("To regenerate this image answer, attach the image again and send it.");
      return;
    }
    const promptText = messages[userIndex].content;
    const priorHistory = messages.slice(0, userIndex);
    // Remove the old assistant reply (and anything after it) from storage before re-running.
    repo.truncateAfterMessage(conversationId, messages[userIndex].id, false);
    const kept = messages.slice(0, userIndex + 1);
    setMessages(kept);
    setTranslateMessageId(null);
    sendMessage(promptText, { skipUserAppend: true, baseMessages: priorHistory });
  };

  const handleSaveToNotes = (message: MessageRecord) => {
    const firstLine = message.content
      .replace(/[#>*_`]+/g, "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    const title = firstLine
      ? firstLine.slice(0, 60)
      : message.documentName
        ? `Summary from ${message.documentName}`
        : "Saved AI answer";

    addNote({
      title,
      content: message.content,
      language: chatLang === "same_as_input" ? "en" : chatLang,
      sourceBookId: undefined,
      sourceBookTitle: message.documentName || "AI Chat",
      chapter: "",
      pageNumber: message.sources?.[0]?.page,
      tags: message.documentName ? ["ai-answer", "pdf"] : ["ai-answer"],
      notebookId: undefined,
      subject: message.documentName ? "Document Study" : "General",
    });
  };

  const handleFollowUp = (message: MessageRecord) => {
    const snippet = message.content.replace(/\s+/g, " ").trim().slice(0, 90);
    setInput((prev) =>
      prev.trim() ? prev : `Regarding "${snippet}...": `
    );
    inputRef.current?.focus();
  };

  const handleToggleComposerTranslate = () => {
    if (composerTranslateOpen) {
      setComposerTranslateOpen(false);
      return;
    }
    const selected =
      typeof window !== "undefined" ? window.getSelection()?.toString().trim() || "" : "";
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.status !== "error")?.content;
    setComposerTranslationSeed(selected || input.trim() || lastAssistant || "");
    setTranslateMessageId(null);
    setComposerTranslateOpen(true);
  };

  const handleQuickPrompt = (kind: "simpler" | "example") => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content || input;
    if (!lastUser.trim()) return;
    sendMessage(
      kind === "simpler"
        ? `Explain this more simply: ${lastUser}`
        : `Give a real-life example for: ${lastUser}`
    );
  };

  return (
    <>
      <div className="flex-1 overflow-y-auto px-4">
        {storageWarning && (
          <div className="mx-auto mt-3 max-w-[790px] rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {storageWarning}
          </div>
        )}

        {messages.length === 0 ? (
          <div className={`mx-auto flex min-h-full max-w-[790px] flex-col justify-center ${compact ? "py-6" : "py-8"}`}>
            {compact ? (
              <div className="px-2 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-orange-500/20 bg-orange-500/10">
                  <Logo variant="symbol" size="sm" />
                </div>
                <h2 className="text-base font-semibold text-[var(--foreground)]">Ask about this book</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                  {lockedBook
                    ? `Strictly grounded in "${lockedBook.fileName}" with clickable [Page N] citations.`
                    : "Ask a question to start a document-grounded conversation."}
                </p>
                <div className="mt-4 space-y-2 text-left">
                  {[
                    "What is this PDF about?",
                    "List the important topics with page numbers.",
                    "Summarize page 1 simply.",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        setInput(prompt);
                        inputRef.current?.focus();
                      }}
                      className="block w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--foreground)]/85 transition hover:border-orange-500/40 hover:bg-orange-500/[0.06] hover:text-[var(--foreground)]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="mb-5 flex justify-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-orange-500/20 bg-orange-500/10 shadow-xl shadow-orange-900/10">
                    <Logo variant="symbol" size="md" />
                  </div>
                </div>

                <div className="text-center">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-[2.6px] text-orange-600 dark:text-orange-400">
                    Read · Learn · Remember
                  </p>
                  <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">
                    Read more. <span className="text-orange-600 dark:text-orange-400">Understand</span> better.
                  </h2>
                  <p className="mx-auto mt-3 max-w-[500px] text-sm leading-6 text-[var(--muted)]">
                    Ask any question, paste notes with <kbd className="rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">Ctrl+V</kbd>, or attach a PDF for page-cited answers.
                  </p>
                </div>

                <div className="mt-8 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {suggestions.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => {
                          setInput(item.prompt);
                          inputRef.current?.focus();
                        }}
                        className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition hover:border-orange-500/40 hover:bg-orange-500/[0.06]"
                      >
                        <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/10 text-orange-700 dark:text-orange-300 transition group-hover:bg-orange-500/20">
                          <Icon size={16} />
                        </div>
                        <h3 className="text-sm font-medium text-[var(--foreground)]">{item.title}</h3>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{item.description}</p>
                      </button>
                    );
                  })}
                </div>

                <ChatHomeSecondary
                  recentConversations={recentConversations}
                  onSelectConversation={onSelectConversation}
                  onOpenLibrary={onOpenLibrary}
                  onOpenNotes={onOpenNotes}
                />
              </>
            )}
          </div>
        ) : (
          <MessageList
            messages={messages}
            streamingMessageId={streamingMessageId}
            isBusy={isLoading}
            loadingStatusText={loadingStatusText}
            chatLang={chatLang}
            translateMessageId={translateMessageId}
            hasAttachedPdf={Boolean(selectedPdf || uploadedDoc || lockedBook)}
            onToggleTranslate={(id) =>
              setTranslateMessageId((prev) => (prev === id ? null : id))
            }
            onRetry={handleRetry}
            onRegenerate={handleRegenerate}
            onSaveToNotes={handleSaveToNotes}
            onFollowUp={handleFollowUp}
            onUseTranslatedText={(translated) => {
              setInput(translated);
              setTranslateMessageId(null);
              inputRef.current?.focus();
            }}
            onPageCitationClick={onPageCitationClick}
          />
        )}
      </div>

      <ChatComposer
        inputRef={inputRef}
        input={input}
        onInputChange={setInput}
        onSend={() => sendMessage()}
        onStopStreaming={handleStopStreaming}
        isLoading={isLoading}
        isStreaming={streamingMessageId !== null}
        selectedPdf={selectedPdf}
        uploadedDoc={uploadedDoc}
        pdfPhase={pdfPhase}
        ocrProgress={ocrProgress}
        libraryBooks={libraryBooks}
        pdfQueue={pdfQueue}
        imageQueue={imageQueue}
        loadingStatusText={loadingStatusText}
        onSelectFiles={(files) => void handleSelectFiles(files)}
        onRemovePdfQueueItem={(id) => {
          setPdfQueue((prev) => prev.filter((q) => q.id !== id));
        }}
        onRetryPdfQueueItem={(id) => void handleRetryPdfQueueItem(id)}
        onRemoveImageQueueItem={(id) => {
          setImageQueue((prev) => {
            const target = prev.find((img) => img.id === id);
            if (target) URL.revokeObjectURL(target.previewUrl);
            return prev.filter((img) => img.id !== id);
          });
        }}
        onAttachLibraryBooks={(picked) => {
          setLibraryBooks(picked);
          if (!lockedBook && picked.length > 0) {
            setSelectedPdf(null);
            setUploadedDoc(null);
            setPdfPhase("idle");
          }
          setPdfError(null);
        }}
        onRemoveLibraryBook={(bookId) => {
          setLibraryBooks((prev) => prev.filter((b) => b.id !== bookId));
        }}
        onSelectPdf={handlePdfSelect}
        onRetryPdf={() => void handleRetryPdf()}
        onRemovePdf={() => {
          ocrAbortRef.current?.abort();
          ocrAbortRef.current = null;
          if (conversationId) persistConversationDocId(conversationId, null);
          setSelectedPdf(null);
          setUploadedDoc(null);
          setPdfPhase("idle");
          setOcrProgress(null);
          setPdfError(null);
        }}
        pdfError={pdfError}
        selectedImage={selectedImage?.file ?? null}
        imagePreviewUrl={selectedImage?.previewUrl ?? null}
        onSelectImage={(file) => void handleImageSelect(file)}
        onRemoveImage={() => {
          setSelectedImage(null);
          setImageError(null);
        }}
        imageError={imageError}
        missingPdfNotice={missingPdfNotice}
        sourceMode={sourceMode}
        onSourceModeChange={handleSourceModeChange}
        hasDocumentContext={Boolean(
          lockedBook ||
            selectedPdf ||
            uploadedDoc ||
            pdfQueue.length > 0 ||
            libraryBooks.length > 0 ||
            conversationMeta?.documentId ||
            getStoredDocId(conversationId)
        )}
        chatLang={chatLang}
        chatStyle={chatStyle}
        hasChatOverride={hasChatOverride}
        onChatLangChange={onChatLangChange}
        onChatStyleChange={onChatStyleChange}
        onResetLanguage={onResetLanguage}
        composerTranslateOpen={composerTranslateOpen}
        composerTranslationSeed={composerTranslationSeed}
        onToggleComposerTranslate={handleToggleComposerTranslate}
        onUseTranslatedText={(translated) => {
          setInput(translated);
          setComposerTranslateOpen(false);
          inputRef.current?.focus();
        }}
        onQuickPrompt={handleQuickPrompt}
        hideAttachButton={Boolean(lockedBook)}
      />
    </>
  );
}

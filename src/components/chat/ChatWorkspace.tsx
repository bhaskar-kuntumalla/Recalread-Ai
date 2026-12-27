"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Brain, CalendarDays, Layers, Sparkles } from "lucide-react";
import ProgressiveAuthBanner from "@/components/auth/ProgressiveAuthBanner";
import ChatComposer from "@/components/chat/ChatComposer";
import ChatHomeSecondary from "@/components/chat/ChatHomeSecondary";
import MessageList from "@/components/chat/MessageList";
import { useWorkspaceContext } from "@/context/WorkspaceContext";
import { buildPdfFingerprint, generateId } from "@/lib/conversation-utils";
import { detectKindFromBytes } from "@/lib/file-validation";
import {
  dismissGuestPrompt,
  markGuestPromptShown,
  readGuestAuthState,
  recordGuestUserMessage,
  shouldShowGuestAuthPrompt,
} from "@/lib/guest-auth";
import { getLanguageLabel, type ExplanationStyle } from "@/lib/languages";
import { readLearningProfile } from "@/lib/learning-profile";
import { getConversationRepository } from "@/lib/repositories";
import type {
  ConversationRecord,
  MessageRecord,
  MessageSource,
} from "@/lib/repositories/types";
import { streamChatCompletion } from "@/lib/sse-client";

const MAX_PDF_SIZE = 10 * 1024 * 1024;
// Must match the server limit in /api/image-chat (raw image size; base64 body cap applies on top).
const MAX_CHAT_IMAGE_SIZE = 7 * 1024 * 1024;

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
  isGuest,
  lockedBook,
  onPageCitationClick,
  compact = false,
  externalPrompt,
  onExternalPromptConsumed,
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
  isGuest: boolean;
  lockedBook?: {
    id: string;
    fileName: string;
    aiEligible: boolean;
    aiIneligibleReason?: string;
    loadFile: () => Promise<File | null>;
  };
  onPageCitationClick?: (page: number) => void;
  compact?: boolean;
  externalPrompt?: { id: string; text: string; autoSend?: boolean } | null;
  onExternalPromptConsumed?: () => void;
}) {
  const { addNote } = useWorkspaceContext();
  const repo = getConversationRepository();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const activeConvIdRef = useRef<string | null>(null);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [mode, setMode] = useState("My Resources Only");
  const [translateMessageId, setTranslateMessageId] = useState<string | null>(null);
  const [composerTranslateOpen, setComposerTranslateOpen] = useState(false);
  const [composerTranslationSeed, setComposerTranslationSeed] = useState("");
  const [showGuestAuthPrompt, setShowGuestAuthPrompt] = useState(false);
  const [guestMessageCount, setGuestMessageCount] = useState(0);
  const promptCountedRef = useRef(false);

  const evaluateGuestPrompt = useCallback(() => {
    if (!isGuest) {
      setShowGuestAuthPrompt(false);
      return;
    }
    const state = readGuestAuthState();
    setGuestMessageCount(state.userMessageCount);
    const eligible = shouldShowGuestAuthPrompt(state);
    if (eligible && !promptCountedRef.current) {
      markGuestPromptShown();
      promptCountedRef.current = true;
    }
    setShowGuestAuthPrompt(eligible);
  }, [isGuest]);

  useEffect(() => {
    if (!isGuest || isLoading || streamingMessageId !== null) return;
    queueMicrotask(() => {
      evaluateGuestPrompt();
    });
  }, [evaluateGuestPrompt, isGuest, isLoading, streamingMessageId]);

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
    const shouldClearPdf =
      selectedPdf !== null &&
      conversationMeta?.bookId !== buildPdfFingerprint(selectedPdf);

    streamAbortRef.current?.abort();
    streamAbortRef.current = null;

    const loadedMessages = conversationId ? repo.listMessages(conversationId) : [];

    queueMicrotask(() => {
      if (activeConvIdRef.current !== conversationId) return;
      setIsLoading(false);
      setStreamingMessageId(null);
      setTranslateMessageId(null);
      setComposerTranslateOpen(false);
      setPdfError(null);
      setStorageWarning(null);
      if (shouldClearPdf) setSelectedPdf(null);
      setMessages(loadedMessages);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const missingPdfNotice =
    !lockedBook &&
    conversationMeta?.contextType === "book" &&
    conversationMeta.resourceName &&
    !selectedPdf
      ? `Re-attach "${conversationMeta.resourceName}" to ask new questions grounded in this PDF. Past messages remain preserved.`
      : lockedBook && !lockedBook.aiEligible
        ? lockedBook.aiIneligibleReason ||
          "This PDF exceeds current AI chat limits (10 MB / 25 pages). You can still read it here."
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

  // Revoke the preview URL when the selected image is replaced, removed or the workspace unmounts.
  useEffect(() => {
    const previewUrl = selectedImage?.previewUrl;
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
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

  const handlePdfSelect = (file: File | null) => {
    setPdfError(null);
    if (!file) return;
    if (selectedImage) {
      setPdfError("Remove the image before attaching a PDF.");
      return;
    }
    const name = file.name || "";
    const lower = name.toLowerCase();
    const type = (file.type || "").toLowerCase();
    const isPdf = lower.endsWith(".pdf") || type === "application/pdf" || type === "application/x-pdf";
    if (!isPdf) {
      setPdfError("Only PDF files are supported. Please select a .pdf file.");
      return;
    }
    if (file.size === 0) {
      setPdfError("The selected PDF is empty.");
      return;
    }
    if (file.size > MAX_PDF_SIZE) {
      setPdfError("PDF is too large. Maximum allowed size is 10 MB.");
      return;
    }

    const nextFingerprint = buildPdfFingerprint(file);
    const sameAsCurrentFile =
      selectedPdf !== null && buildPdfFingerprint(selectedPdf) === nextFingerprint;
    const sameAsConversation =
      conversationMeta?.contextType === "book" &&
      conversationMeta.bookId === nextFingerprint;

    if (!sameAsCurrentFile && !sameAsConversation && messages.length > 0) {
      // Replacing a PDF starts a fresh isolated document conversation so prior answers never leak.
      streamAbortRef.current?.abort();
      const fresh = repo.createConversation({
        contextType: "book",
        bookId: nextFingerprint,
        resourceName: file.name,
      });
      if (fresh.storageWarning) setStorageWarning(fresh.storageWarning);
      activeConvIdRef.current = fresh.data.id;
      setMessages([]);
      setInput("");
      setTranslateMessageId(null);
      setComposerTranslateOpen(false);
      onConversationCreated(fresh.data);
    }

    setSelectedPdf(file);
  };

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
  };

  // IMAGE PATH: reuses the existing /api/image-chat route (Gemma 4 vision). Text is optional.
  const sendImageMessage = async (image: File, text: string) => {
    if (conversationMeta?.contextType === "book") {
      setImageError("Images cannot be added to a PDF conversation. Start a new conversation to ask about an image.");
      return;
    }

    const prompt = text || "Explain this image clearly.";
    const conv = ensureConversation(null);
    const convId = conv.id;
    const historyForRequest = buildCleanHistory(messages, 8, 2000);

    setIsLoading(true);
    setImageError(null);
    setPdfError(null);
    setStorageWarning(null);
    setInput("");

    const userSaved = repo.appendMessage({
      conversationId: convId,
      role: "user",
      content: prompt,
      meta: `Image: ${image.name}`,
      status: "complete",
    });
    if (userSaved.storageWarning) setStorageWarning(userSaved.storageWarning);
    setMessages((prev) => [...prev, userSaved.data]);
    onConversationsChanged();
    if (isGuest) {
      const nextGuest = recordGuestUserMessage();
      setGuestMessageCount(nextGuest.userMessageCount);
    }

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

      const resp = await fetch("/api/image-chat", { method: "POST", body: form });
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
    if (isLoading) return;

    // Only the composer's send action uses the attached image. Retry, regenerate and quick
    // prompts pass explicit text and must stay on the text path.
    if (selectedImage && typeof overrideText !== "string") {
      await sendImageMessage(selectedImage.file, text);
      return;
    }

    if (!text) return;

    let pdfToSend = selectedPdf;
    if (lockedBook) {
      if (!lockedBook.aiEligible) {
        setPdfError(
          lockedBook.aiIneligibleReason ||
            "This PDF exceeds current AI Document Chat limits (10 MB / 25 pages)."
        );
        return;
      }
      const loadedFile = await lockedBook.loadFile();
      if (!loadedFile) {
        setPdfError(
          `Could not load "${lockedBook.fileName}" from local browser storage. Please re-upload it in My Library.`
        );
        return;
      }
      pdfToSend = loadedFile;
    }

    if (pdfToSend && (!(pdfToSend instanceof File) || pdfToSend.size === 0)) {
      setPdfError("The attached PDF is no longer valid. Please remove it and upload again.");
      return;
    }

    // If user reopened a book-scoped conversation without re-attaching the PDF, block mixing general answers in.
    if (
      !lockedBook &&
      conversationMeta?.contextType === "book" &&
      conversationMeta.resourceName &&
      !pdfToSend
    ) {
      setPdfError(
        `Please re-attach "${conversationMeta.resourceName}" before asking a new document question, or start a New conversation.`
      );
      return;
    }

    const conv = ensureConversation(pdfToSend);
    const convId = conv.id;
    const baseList = options?.baseMessages ?? messages;
    const historyForRequest = buildCleanHistory(baseList, 8, pdfToSend ? 1500 : 2000);

    setIsLoading(true);
    setPdfError(null);
    setStorageWarning(null);
    setInput("");

    let workingMessages = baseList;
    if (!options?.skipUserAppend) {
      const userSaved = repo.appendMessage({
        conversationId: convId,
        role: "user",
        content: text,
        meta: pdfToSend ? `Attached: ${pdfToSend.name}` : undefined,
        status: "complete",
      });
      if (userSaved.storageWarning) setStorageWarning(userSaved.storageWarning);
      workingMessages = [...baseList, userSaved.data];
      setMessages(workingMessages);
      onConversationsChanged();
      if (isGuest) {
        const nextGuest = recordGuestUserMessage();
        setGuestMessageCount(nextGuest.userMessageCount);
      }
    }

    // DOCUMENT-GROUNDED PATH (existing /api/document-chat preserved untouched)
    if (pdfToSend) {
      const controller = new AbortController();
      streamAbortRef.current = controller;
      try {
        const form = new FormData();
        form.append("file", pdfToSend);
        form.append("message", text);
        form.append("language", chatLang || "same_as_input");
        form.append("style", chatStyle || "simple");
        if (historyForRequest.length > 0) {
          form.append("history", JSON.stringify(historyForRequest));
        }
        const resp = await fetch("/api/document-chat", {
          method: "POST",
          body: form,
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

        const metaParts = [
          `Response: ${getLanguageLabel(chatLang || undefined)}`,
          data.usedOcr ? "Sarvam Document AI OCR" : "Document-grounded",
        ];
        if (data.truncatedContext) metaParts.push("Key pages selected");

        const saved = repo.appendMessage({
          conversationId: convId,
          role: "assistant",
          content: answer,
          meta: metaParts.join(" · "),
          sources: sources && sources.length > 0 ? sources : undefined,
          documentName: pdfToSend.name,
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
        setIsLoading(false);
      }
      return;
    }

    // GENERAL STREAMING CHAT PATH (new /api/chat/stream; /api/chat/route.ts stays untouched)
    const tempId = generateId();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let streamedContent = "";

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
        learningProfile: {
          difficulty: lp.difficulty,
          simpleExplanations: lp.simpleExplanations,
          includeExamples: lp.includeExamples,
          stepByStep: lp.stepByStep,
        },
        signal: controller.signal,
        onDelta: (_chunk, accumulated) => {
          streamedContent = accumulated;
          if (activeConvIdRef.current !== convId) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...m, content: accumulated } : m))
          );
        },
      });
      if (activeConvIdRef.current !== convId) return;

      const finalSaved = repo.appendMessage({
        id: tempId,
        conversationId: convId,
        role: "assistant",
        content: result.content,
        meta: result.truncated
          ? `Response: ${getLanguageLabel(chatLang || undefined)} · Truncated`
          : `Response: ${getLanguageLabel(chatLang || undefined)}`,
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
  };

  const consumedPromptIdRef = useRef<string | null>(null);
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
          <div className="mx-auto mt-3 max-w-[790px] rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {storageWarning}
          </div>
        )}

        {messages.length === 0 ? (
          <div className={`mx-auto flex min-h-full max-w-[790px] flex-col justify-center ${compact ? "py-6" : "py-8"}`}>
            {compact ? (
              <div className="px-2 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-500/10">
                  <Sparkles size={20} className="text-violet-300" />
                </div>
                <h2 className="text-base font-semibold text-white">Ask about this book</h2>
                <p className="mt-1 text-xs leading-5 text-gray-400">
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
                      className="block w-full rounded-xl border border-white/[0.08] bg-[#121620] px-3 py-2 text-xs text-gray-300 transition hover:border-violet-500/40 hover:bg-violet-500/[0.06] hover:text-white"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="mb-5 flex justify-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-500/10 shadow-xl shadow-violet-900/10">
                    <Sparkles size={26} className="text-violet-300" />
                  </div>
                </div>

                <div className="text-center">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-[2.6px] text-violet-400">
                    Read · Learn · Remember
                  </p>
                  <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">
                    Read more. <span className="text-violet-400">Understand</span> better.
                  </h2>
                  <p className="mx-auto mt-3 max-w-[500px] text-sm leading-6 text-gray-400">
                    Ask any question, paste notes with <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-gray-200">Ctrl+V</kbd>, or attach a PDF for page-cited answers.
                    {isGuest && (
                      <span className="mt-1 block text-[11px] text-gray-500">
                        Guest chat works right away and saves locally in this browser.
                      </span>
                    )}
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
                        className="group rounded-2xl border border-white/[0.08] bg-[#121620] p-3.5 text-left transition hover:border-violet-500/40 hover:bg-violet-500/[0.06]"
                      >
                        <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10 text-violet-300 transition group-hover:bg-violet-500/20">
                          <Icon size={16} />
                        </div>
                        <h3 className="text-sm font-medium text-gray-100">{item.title}</h3>
                        <p className="mt-0.5 text-xs text-gray-500">{item.description}</p>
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
            chatLang={chatLang}
            translateMessageId={translateMessageId}
            hasAttachedPdf={Boolean(selectedPdf || lockedBook)}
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

      {isGuest && showGuestAuthPrompt && !isLoading && streamingMessageId === null && (
        <ProgressiveAuthBanner
          messageCount={guestMessageCount}
          onMaybeLater={() => {
            dismissGuestPrompt();
            promptCountedRef.current = false;
            setShowGuestAuthPrompt(false);
          }}
        />
      )}

      <ChatComposer
        inputRef={inputRef}
        input={input}
        onInputChange={setInput}
        onSend={() => sendMessage()}
        onStopStreaming={handleStopStreaming}
        isLoading={isLoading}
        isStreaming={streamingMessageId !== null}
        selectedPdf={selectedPdf}
        onSelectPdf={handlePdfSelect}
        onRemovePdf={() => {
          setSelectedPdf(null);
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
        mode={mode}
        onModeChange={setMode}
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

"use client";

import { useEffect, useRef, useState } from "react";
import { Highlighter, Languages, Loader2, MessageSquare, NotebookPen, Sparkles, X } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { HighlightColor } from "@/lib/repositories/local/learning.local";

export type PdfSelectionAction =
  | { kind: "ask"; text: string; pageNumber: number }
  | { kind: "explain"; text: string; pageNumber: number }
  | { kind: "translate"; text: string; pageNumber: number }
  | { kind: "note"; text: string; pageNumber: number }
  | { kind: "highlight"; text: string; pageNumber: number; color: HighlightColor };

type TextSpanItem = {
  key: string;
  str: string;
  left: number;
  top: number;
  fontSize: number;
  width: number;
};

const HIGHLIGHT_DOTS: { color: HighlightColor; bg: string; label: string }[] = [
  { color: "yellow", bg: "bg-yellow-400", label: "Highlight yellow" },
  { color: "green", bg: "bg-emerald-400", label: "Highlight green" },
  { color: "blue", bg: "bg-sky-400", label: "Highlight blue" },
  { color: "pink", bg: "bg-pink-400", label: "Highlight pink" },
];

export default function PdfCanvasViewer({
  blob,
  pageNumber,
  zoom,
  fitWidth,
  onDocumentLoaded,
  onLoadError,
  onSelectionAction,
}: {
  blob: Blob;
  pageNumber: number;
  zoom: number;
  fitWidth: boolean;
  onDocumentLoaded: (pageCount: number) => void;
  onLoadError: (message: string) => void;
  onSelectionAction?: (action: PdfSelectionAction) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [docReady, setDocReady] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number>(800);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [textSpans, setTextSpans] = useState<TextSpanItem[]>([]);
  const [selectedText, setSelectedText] = useState<string>("");

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const update = (w: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (w > 100) setContainerWidth(Math.floor(w));
      }, 120);
    };
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === "number") update(w);
    });
    ro.observe(el);
    setContainerWidth(Math.max(240, Math.floor(el.clientWidth || 800)));
    return () => {
      if (timer) clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setDocReady(false);
      setRenderError(null);
      setTextSpans([]);
      setSelectedText("");
    });

    const load = async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const buffer = await blob.arrayBuffer();
        if (cancelled) return;
        const data = new Uint8Array(buffer);

        const task = pdfjs.getDocument({
          data,
          isEvalSupported: false,
          useSystemFonts: true,
        });
        loadingTaskRef.current = task;

        const pdf = await task.promise;
        if (cancelled) {
          await pdf.destroy().catch(() => undefined);
          return;
        }
        docRef.current = pdf;
        onDocumentLoaded(pdf.numPages || 1);
        setDocReady(true);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        const message =
          name === "PasswordException"
            ? "This PDF is password-protected and cannot be previewed here."
            : "Could not render this PDF. The file may be corrupted or unsupported.";
        setRenderError(message);
        onLoadError(message);
      }
    };

    void load();

    const canvasEl = canvasRef.current;
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      const oldDoc = docRef.current;
      docRef.current = null;
      const oldTask = loadingTaskRef.current;
      loadingTaskRef.current = null;
      void oldDoc?.destroy().catch(() => undefined);
      void oldTask?.destroy().catch(() => undefined);
      if (canvasEl) {
        canvasEl.width = 0;
        canvasEl.height = 0;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  useEffect(() => {
    if (!docReady || !docRef.current || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      const pdf = docRef.current;
      const canvas = canvasRef.current;
      if (!pdf || !canvas) return;

      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      setRendering(true);
      setRenderError(null);
      setSelectedText("");

      try {
        const pdfjs = await import("pdfjs-dist");
        const clampedPage = Math.max(1, Math.min(pageNumber, pdf.numPages || 1));
        const page = await pdf.getPage(clampedPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const usableWidth = Math.max(240, containerWidth - 40);
        const scale = fitWidth
          ? Math.max(0.4, Math.min(3.0, usableWidth / baseViewport.width))
          : Math.max(0.5, Math.min(2.5, zoom / 100));

        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setRenderError("Browser canvas context is unavailable.");
          return;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;

        if (cancelled) return;
        setPageSize({ w: cssW, h: cssH });

        // Build selectable text overlay aligned to viewport coordinates.
        try {
          const textContent = await page.getTextContent();
          if (cancelled) return;
          const spans: TextSpanItem[] = [];
          const items = (textContent.items || []) as Array<{
            str?: string;
            transform?: number[];
            width?: number;
            height?: number;
          }>;
          items.forEach((item, idx) => {
            if (!item.str || !item.str.trim() || !Array.isArray(item.transform)) return;
            const tx = pdfjs.Util.transform(viewport.transform, item.transform);
            const fontHeight = Math.hypot(tx[2], tx[3]) || (item.height || 10) * scale;
            spans.push({
              key: `${clampedPage}-${idx}`,
              str: item.str,
              left: tx[4],
              top: tx[5] - fontHeight,
              fontSize: Math.max(6, fontHeight),
              width: Math.max(4, (item.width || 0) * scale),
            });
          });
          setTextSpans(spans);
        } catch {
          setTextSpans([]);
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (!cancelled && name !== "RenderingCancelledException") {
          setRenderError("Failed to render this page. Try changing zoom or reloading.");
        }
      } finally {
        if (!cancelled) {
          renderTaskRef.current = null;
          setRendering(false);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
    };
  }, [docReady, pageNumber, zoom, fitWidth, containerWidth]);

  const handleMouseUp = () => {
    if (!onSelectionAction) return;
    const sel = window.getSelection()?.toString().replace(/\s+/g, " ").trim() || "";
    setSelectedText(sel.length >= 2 ? sel.slice(0, 1500) : "");
  };

  const dispatchAction = (action: PdfSelectionAction) => {
    onSelectionAction?.(action);
    setSelectedText("");
    window.getSelection()?.removeAllRanges();
  };

  return (
    <div
      ref={containerRef}
      className="relative flex flex-1 flex-col items-center overflow-auto bg-[var(--background)] p-5"
    >
      {/* Floating PDF Text Selection Action Bar */}
      {selectedText && onSelectionAction && (
        <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-orange-500/40 bg-[var(--surface)]/95 px-2.5 py-2 shadow-2xl backdrop-blur">
          <span className="max-w-[140px] truncate pr-1 text-[10px] text-[var(--muted)]">
            &ldquo;{selectedText}&rdquo;
          </span>
          <button
            type="button"
            onClick={() => dispatchAction({ kind: "ask", text: selectedText, pageNumber })}
            className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-orange-500"
          >
            <MessageSquare size={11} /> Ask AI
          </button>
          <button
            type="button"
            onClick={() => dispatchAction({ kind: "explain", text: selectedText, pageNumber })}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
          >
            <Sparkles size={11} className="text-orange-700 dark:text-orange-300" /> Explain
          </button>
          <button
            type="button"
            onClick={() => dispatchAction({ kind: "translate", text: selectedText, pageNumber })}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
          >
            <Languages size={11} className="text-sky-700 dark:text-sky-300" /> Translate
          </button>
          <button
            type="button"
            onClick={() => dispatchAction({ kind: "note", text: selectedText, pageNumber })}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
          >
            <NotebookPen size={11} className="text-emerald-700 dark:text-emerald-300" /> Note
          </button>
          <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-1.5 py-1">
            <Highlighter size={11} className="text-[var(--muted)]" />
            {HIGHLIGHT_DOTS.map((d) => (
              <button
                key={d.color}
                type="button"
                aria-label={d.label}
                title={d.label}
                onClick={() =>
                  dispatchAction({ kind: "highlight", text: selectedText, pageNumber, color: d.color })
                }
                className={`h-3.5 w-3.5 rounded-full ${d.bg} transition hover:scale-110`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedText("");
              window.getSelection()?.removeAllRanges();
            }}
            className="rounded p-1 text-[var(--muted)] hover:text-[var(--foreground)]"
            aria-label="Clear selection bar"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {renderError ? (
        <div className="my-auto max-w-sm rounded-2xl border border-red-500/25 bg-red-500/10 p-5 text-center text-xs leading-5 text-red-700 dark:text-red-200">
          {renderError}
        </div>
      ) : (
        <div
          className="relative"
          onMouseUp={handleMouseUp}
          onTouchEnd={handleMouseUp}
        >
          {(!docReady || rendering) && (
            <div className="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]/90 px-2.5 py-1 text-[10px] text-[var(--foreground)]/85 shadow">
              <Loader2 size={11} className="animate-spin text-orange-700 dark:text-orange-300" />
              <span>{docReady ? "Rendering page..." : "Opening PDF..."}</span>
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="block rounded-lg bg-white shadow-2xl shadow-black/60"
          />
          {textSpans.length > 0 && pageSize.w > 0 && (
            <div
              aria-label="Selectable PDF text layer"
              style={{ width: `${pageSize.w}px`, height: `${pageSize.h}px` }}
              className="absolute inset-0 overflow-hidden select-text"
            >
              {textSpans.map((span) => (
                <span
                  key={span.key}
                  style={{
                    position: "absolute",
                    left: `${span.left}px`,
                    top: `${span.top}px`,
                    fontSize: `${span.fontSize}px`,
                    lineHeight: 1,
                    whiteSpace: "pre",
                    color: "transparent",
                    transformOrigin: "0 0",
                    width: `${span.width}px`,
                  }}
                  className="cursor-text selection:bg-orange-500/35"
                >
                  {span.str}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

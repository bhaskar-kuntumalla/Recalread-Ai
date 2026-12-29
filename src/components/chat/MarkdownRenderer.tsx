"use client";

import React, { useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import CodeBlock from "@/components/chat/CodeBlock";

const CITATION_SPLIT = /(\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\])/g;
const CITATION_EXACT = /^\[(?:Pages?|pages?)\s*(\d+)(?:\s*[-–]\s*\d+)?\]$/;

function renderTextWithCitations(
  node: React.ReactNode,
  onCitationClick?: (page: number) => void
): React.ReactNode {
  if (typeof node === "string") {
    if (!/\[(?:Pages?|pages?)\s*\d+/i.test(node)) return node;
    const parts = node.split(CITATION_SPLIT);
    return parts.map((part, idx) => {
      const m = part.match(CITATION_EXACT);
      if (!m) return part;
      const pageNum = Number(m[1]);
      return (
        <button
          key={`cite-${idx}-${pageNum}`}
          type="button"
          onClick={() => onCitationClick?.(pageNum)}
          className="mx-0.5 inline-flex items-center rounded-md border border-orange-400/25 bg-orange-500/15 px-1.5 py-0.5 align-middle text-[11px] font-medium leading-none text-orange-700 dark:text-orange-200 transition hover:bg-orange-500/25"
          title={`View source for Page ${pageNum}`}
        >
          {part}
        </button>
      );
    });
  }
  if (Array.isArray(node)) {
    return node.map((child, idx) => (
      <React.Fragment key={idx}>{renderTextWithCitations(child, onCitationClick)}</React.Fragment>
    ));
  }
  return node;
}

function getFallbackLinkLabel(href?: string): string {
  if (!href) return "link";
  try {
    const parsed = new URL(href);
    const host = parsed.hostname.replace(/^www\./i, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const shortPath = path.length > 32 ? `${path.slice(0, 32)}…` : path;
    return `${host}${shortPath}` || href;
  } catch {
    return href;
  }
}

function hasVisibleLinkText(node: React.ReactNode): boolean {
  if (typeof node === "string") return node.trim().length > 0;
  if (typeof node === "number") return true;
  if (Array.isArray(node)) return node.some(hasVisibleLinkText);
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return hasVisibleLinkText(props.children);
  }
  return false;
}

const LIST_REF_DEF_RE =
  /^([ \t]*(?:[-*+]|\d+\.)[ \t]+)\[([^\]]+)\]:[ \t]*<?(https?:\/\/[^\s>]+)>?(?:[ \t]+(?:"([^"]*)"|'([^']*)'))?[ \t]*$/;

/**
 * Prevents CommonMark from swallowing list-item reference link definitions
 * (e.g. "- [Web: example.com]: https://...") into invisible empty bullet items.
 * Preserves fenced code blocks and keeps matching inline [label] references clickable.
 */
function normalizeMarkdownLinks(raw: string): string {
  if (!raw || !raw.includes("]:")) return raw;

  const lines = raw.split(/\r?\n/);
  const refs = new Map<string, string>();
  let inFence = false;
  let fenceChar = "";

  const transformed = lines.map((line) => {
    const fenceMatch = line.match(/^[ \t]*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = "";
      }
      return line;
    }
    if (inFence) return line;

    const m = line.match(LIST_REF_DEF_RE);
    if (!m) return line;
    const [, prefix, rawLabel, url, doubleTitle, singleTitle] = m;
    const cleanUrl = url.replace(/[.,;)]+$/, "");
    const trailing = url.slice(cleanUrl.length);
    if (!/^https?:\/\//i.test(cleanUrl)) return line;

    const key = rawLabel.trim().toLowerCase().replace(/\s+/g, " ");
    if (key) refs.set(key, cleanUrl);
    const displayLabel = (doubleTitle || singleTitle || rawLabel).trim() || getFallbackLinkLabel(cleanUrl);
    return `${prefix}[${displayLabel}](${cleanUrl})${trailing}`;
  });

  if (refs.size === 0) return raw;

  // Also convert matching bare inline reference links [label] to inline links
  // so moving definitions out of list items never breaks inline citations.
  inFence = false;
  fenceChar = "";
  return transformed
    .map((line) => {
      const fenceMatch = line.match(/^[ \t]*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const marker = fenceMatch[1][0];
        if (!inFence) {
          inFence = true;
          fenceChar = marker;
        } else if (marker === fenceChar) {
          inFence = false;
          fenceChar = "";
        }
        return line;
      }
      if (inFence) return line;

      return line.replace(/\[([^\]]+)\](?![(\[:])/g, (full, label: string) => {
        const key = label.trim().toLowerCase().replace(/\s+/g, " ");
        const url = refs.get(key);
        return url ? `[${label}](${url})` : full;
      });
    })
    .join("\n");
}

export default function MarkdownRenderer({
  content,
  onCitationClick,
}: {
  content: string;
  onCitationClick?: (page: number) => void;
}) {
  const normalizedContent = useMemo(() => normalizeMarkdownLinks(content), [content]);

  const components = useMemo<Components>(
    () => ({
      p: ({ children }) => <p>{renderTextWithCitations(children, onCitationClick)}</p>,
      li: ({ children }) => <li>{renderTextWithCitations(children, onCitationClick)}</li>,
      td: ({ children }) => <td>{renderTextWithCitations(children, onCitationClick)}</td>,
      th: ({ children }) => <th>{renderTextWithCitations(children, onCitationClick)}</th>,
      blockquote: ({ children }) => (
        <blockquote>{renderTextWithCitations(children, onCitationClick)}</blockquote>
      ),
      table: ({ children }) => (
        <div className="rr-table-wrap">
          <table>{children}</table>
        </div>
      ),
      pre: ({ children }) => {
        const child = React.Children.toArray(children)[0];
        if (React.isValidElement(child)) {
          const props = child.props as { className?: string; children?: React.ReactNode };
          return <CodeBlock className={props.className}>{props.children}</CodeBlock>;
        }
        return (
          <pre className="my-3 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-[13px]">
            {children}
          </pre>
        );
      },
      code: ({ className, children, node: _node, ...props }) => {
        void _node;
        return (
          <code className={className} {...props}>
            {children}
          </code>
        );
      },
      a: ({ href, children, node: _node, ...props }) => {
        void _node;
        const safeLabel = hasVisibleLinkText(children) ? children : getFallbackLinkLabel(href);
        return (
          <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
            {safeLabel}
          </a>
        );
      },
    }),
    [onCitationClick]
  );

  return (
    <div className="rr-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { throwOnError: false, strict: "ignore" }],
          [rehypeHighlight, { detect: false, ignoreMissing: true }],
        ]}
        components={components}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
}

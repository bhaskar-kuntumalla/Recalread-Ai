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

export default function MarkdownRenderer({
  content,
  onCitationClick,
}: {
  content: string;
  onCitationClick?: (page: number) => void;
}) {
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
      code: ({ className, children, ...props }) => (
        <code className={className} {...props}>
          {children}
        </code>
      ),
      a: ({ href, children, ...props }) => (
        <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
          {children}
        </a>
      ),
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
        {content}
      </ReactMarkdown>
    </div>
  );
}

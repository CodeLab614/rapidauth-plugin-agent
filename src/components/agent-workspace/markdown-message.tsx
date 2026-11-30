'use client';

import type * as React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Props of an assistant answer written in Markdown.
export interface MarkdownMessageProps {
  content: string;
}

// Markdown elements drawn with RapidAuth's tokens: medium weight (500), link color,
// code and quotes on `bg-piece`, thin row separators, no shadows.
const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
  h1: ({ children }) => <h3 className="text-[15px] font-medium">{children}</h3>,
  h2: ({ children }) => <h3 className="text-[15px] font-medium">{children}</h3>,
  h3: ({ children }) => <h4 className="text-sm font-medium">{children}</h4>,
  h4: ({ children }) => <h4 className="text-sm font-medium">{children}</h4>,
  strong: ({ children }) => <strong className="font-medium">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="flex list-disc flex-col gap-1 pl-5 marker:text-muted-foreground">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="flex list-decimal flex-col gap-1 pl-5 marker:text-muted-foreground">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="pl-1 leading-relaxed [&>ol]:mt-1 [&>ul]:mt-1">{children}</li>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-link underline-offset-4 hover:underline"
    >
      {children}
    </a>
  ),
  code: ({ children }) => (
    <code className="rounded-md bg-piece px-1.5 py-0.5 font-mono text-[13px]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-[12px] bg-piece p-3 font-mono text-[13px] leading-relaxed [&_code]:bg-transparent [&_code]:p-0">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="rounded-[12px] bg-piece px-3 py-2 text-muted-foreground">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-border/60" />,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-border/60 py-1.5 pr-4 font-medium text-muted-foreground">
      {children}
    </th>
  ),
  td: ({ children }) => <td className="border-b border-border/60 py-1.5 pr-4">{children}</td>,
};

/**
 * Renders an assistant answer as Markdown (GitHub flavour: lists, bold, links,
 * tables and code) like Orca does with react-markdown and remark-gfm. Raw HTML
 * from the model is skipped, so nothing it writes can run in the page.
 */
export function MarkdownMessage({ content }: MarkdownMessageProps): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm break-words text-foreground">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS} skipHtml>
        {content}
      </ReactMarkdown>
    </div>
  );
}

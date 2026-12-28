"use client";

import React from "react";

interface MarkdownAnswerProps {
  content: string;
}

/**
 * Strips inline citation tokens such as [SOURCE_1], [SC_2], [1], [2], [1, 2],
 * [BARE_ACT_1], [CIT_3], etc. so prose reads cleanly like a legal brief.
 */
function stripInlineCitations(text: string): string {
  return (
    text
      // Remove bracketed source/numeric markers like [SOURCE_1], [SC_1], [1], [1, 2], [SOURCE_1, SOURCE_2]
      .replace(
        /\s*\[(?:\s*(?:SOURCE|SC|BARE_ACT|ACT|STATUTE|CIT|REF|DOC|CASE)[\s_-]*\d+\s*(?:,\s*(?:SOURCE|SC|BARE_ACT|ACT|STATUTE|CIT|REF|DOC|CASE)[\s_-]*\d+\s*)*|\s*\d+\s*(?:,\s*\d+\s*)*)\]/gi,
        ""
      )
      // Clean up space left before punctuation after stripping
      .replace(/\s+([.,;:!?])/g, "$1")
      // Collapse accidental double spaces (preserve newlines)
      .replace(/[ \t]{2,}/g, " ")
  );
}

/**
 * Renders inline markdown (**bold**, *italic*, `code`) cleanly without ever
 * leaking raw ** or * delimiters.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const cleaned = stripInlineCitations(text);
  // Match `code`, **bold**, or *italic* (non-greedy)
  const tokenRegex = /(`[^`\n]+`|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/g;
  const parts = cleaned.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return null;

    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={key}
          className="rounded-md border border-slate-200/80 bg-slate-100/90 px-1.5 py-0.5 font-mono text-[12.5px] font-medium text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <strong key={key} className="font-semibold text-slate-950">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
      return (
        <em key={key} className="italic text-slate-700">
          {part.slice(1, -1)}
        </em>
      );
    }

    // Strip any stray unmatched ** (e.g. mid-stream partial bold)
    const safeText = part.replace(/\*\*/g, "");
    return <React.Fragment key={key}>{safeText}</React.Fragment>;
  });
}

type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "ol"; items: { num: string; text: string }[] }
  | { type: "ul"; items: string[] }
  | { type: "blockquote"; text: string }
  | { type: "hr" }
  | { type: "paragraph"; text: string };

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip empty lines
    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Headings: #, ##, ###, ####
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const hashLen = headingMatch[1].length;
      const level: 1 | 2 | 3 = hashLen === 1 ? 1 : hashLen === 2 ? 2 : 3;
      blocks.push({
        type: "heading",
        level,
        text: headingMatch[2].replace(/#+\s*$/, "").trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "blockquote", text: quoteLines.join(" ") });
      continue;
    }

    // Ordered list: 1. ... or 1) ...
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^(\d+)[.)]\s+(.+)$/);
        if (m) {
          items.push({ num: m[1], text: m[2] });
          i++;
        } else if (
          cur &&
          !cur.startsWith("#") &&
          !/^[-*•]\s+/.test(cur) &&
          items.length > 0 &&
          /^\s{2,}/.test(lines[i])
        ) {
          // Continuation line indented under previous item
          items[items.length - 1].text += ` ${cur}`;
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Unordered list: - , * , •
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^[-*•]\s+(.+)$/);
        if (m) {
          items.push(m[1]);
          i++;
        } else if (
          cur &&
          !cur.startsWith("#") &&
          !/^\d+[.)]\s+/.test(cur) &&
          items.length > 0 &&
          /^\s{2,}/.test(lines[i])
        ) {
          items[items.length - 1] += ` ${cur}`;
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Paragraph: collect contiguous normal lines
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^#{1,4}\s+/.test(cur) ||
        /^[-*•]\s+/.test(cur) ||
        /^\d+[.)]\s+/.test(cur) ||
        cur.startsWith(">") ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur)
      ) {
        break;
      }
      // Strip any stray leading ### without space
      paraLines.push(cur.replace(/^#{1,4}\s*/, ""));
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join(" ") });
    }
  }

  return blocks;
}

export function MarkdownAnswer({ content }: MarkdownAnswerProps) {
  const blocks = React.useMemo(() => parseBlocks(content), [content]);

  return (
    <div className="space-y-3 font-sans text-[14.5px] leading-[1.72] text-slate-800">
      {blocks.map((block, bIdx) => {
        const key = `md-b-${bIdx}`;

        switch (block.type) {
          case "heading": {
            if (block.level === 1) {
              return (
                <h2
                  key={key}
                  className="mt-4 first:mt-0 border-b border-slate-200/80 pb-1.5 text-[16.5px] font-bold tracking-tight text-slate-950"
                >
                  {renderInline(block.text, key)}
                </h2>
              );
            }
            if (block.level === 2) {
              return (
                <h3
                  key={key}
                  className="mt-4 first:mt-0 flex items-center gap-2 text-[15px] font-bold tracking-tight text-slate-950"
                >
                  <span
                    className="h-4 w-1 shrink-0 rounded-full bg-amber-500"
                    aria-hidden="true"
                  />
                  <span>{renderInline(block.text, key)}</span>
                </h3>
              );
            }
            return (
              <h4
                key={key}
                className="mt-3 first:mt-0 flex items-center gap-1.5 text-[13.5px] font-bold uppercase tracking-wide text-emerald-900"
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                  aria-hidden="true"
                />
                <span>{renderInline(block.text, key)}</span>
              </h4>
            );
          }

          case "ol":
            return (
              <ol key={key} className="space-y-2 pl-0.5">
                {block.items.map((item, idx) => (
                  <li
                    key={`${key}-li-${idx}`}
                    className="flex items-start gap-2.5"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-300/80 bg-amber-50 font-mono text-[11px] font-bold text-amber-900">
                      {item.num}
                    </span>
                    <span className="min-w-0 flex-1 text-slate-800">
                      {renderInline(item.text, `${key}-li-${idx}`)}
                    </span>
                  </li>
                ))}
              </ol>
            );

          case "ul":
            return (
              <ul key={key} className="space-y-1.5 pl-1">
                {block.items.map((item, idx) => (
                  <li
                    key={`${key}-ul-${idx}`}
                    className="flex items-start gap-2.5"
                  >
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600/80"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 text-slate-800">
                      {renderInline(item, `${key}-ul-${idx}`)}
                    </span>
                  </li>
                ))}
              </ul>
            );

          case "blockquote":
            return (
              <blockquote
                key={key}
                className="rounded-r-xl border-l-2 border-amber-500 bg-amber-50/50 px-3.5 py-2 text-[13.5px] italic text-slate-700"
              >
                {renderInline(block.text, key)}
              </blockquote>
            );

          case "hr":
            return (
              <hr key={key} className="my-3 border-t border-slate-200/80" />
            );

          case "paragraph":
          default:
            return (
              <p key={key} className="text-slate-800">
                {renderInline(block.text, key)}
              </p>
            );
        }
      })}
    </div>
  );
}

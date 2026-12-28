import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { copyText } from "~/features/scrape/utils/design/file-actions";

type MarkdownBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "blockquote"; text: string }
  | { kind: "code"; language: string; lines: string[] }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "rule" };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
};

function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (match, name: string) => ENTITIES[name] ?? match);
}

function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Renders inline Markdown as React nodes. Raw HTML is never interpreted: any
 * tag-like text stays a text node and links accept only http(s) destinations.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let buffer = "";
  let index = 0;
  let nodeIndex = 0;
  const flush = () => {
    if (buffer.length > 0) {
      nodes.push(decodeEntities(buffer));
      buffer = "";
    }
  };
  while (index < text.length) {
    const char = text[index];
    if (char === "`") {
      const close = text.indexOf("`", index + 1);
      if (close > index + 1) {
        flush();
        nodes.push(
          <code key={`${keyPrefix}-code-${nodeIndex}`}>{text.slice(index + 1, close)}</code>,
        );
        nodeIndex += 1;
        index = close + 1;
        continue;
      }
    }
    if (text.startsWith("**", index)) {
      const close = text.indexOf("**", index + 2);
      if (close > index + 2) {
        flush();
        const inner = text.slice(index + 2, close);
        nodes.push(
          <strong key={`${keyPrefix}-strong-${nodeIndex}`}>
            {renderInline(inner, `${keyPrefix}-strong-${nodeIndex}`)}
          </strong>,
        );
        nodeIndex += 1;
        index = close + 2;
        continue;
      }
    }
    if (char === "_" && !/\w/.test(text[index - 1] ?? "")) {
      const close = text.indexOf("_", index + 1);
      if (close > index + 1 && !/\w/.test(text[close + 1] ?? "")) {
        flush();
        const inner = text.slice(index + 1, close);
        nodes.push(
          <em key={`${keyPrefix}-em-${nodeIndex}`}>
            {renderInline(inner, `${keyPrefix}-em-${nodeIndex}`)}
          </em>,
        );
        nodeIndex += 1;
        index = close + 1;
        continue;
      }
    }
    if (char === "[") {
      const closeLabel = text.indexOf("]", index + 1);
      if (closeLabel !== -1 && text[closeLabel + 1] === "(") {
        const closeUrl = text.indexOf(")", closeLabel + 2);
        if (closeUrl !== -1) {
          const label = text.slice(index + 1, closeLabel);
          const href = safeHref(text.slice(closeLabel + 2, closeUrl));
          flush();
          if (href) {
            nodes.push(
              <a
                key={`${keyPrefix}-link-${nodeIndex}`}
                href={href}
                target="_blank"
                rel="noreferrer noopener"
              >
                {renderInline(label, `${keyPrefix}-link-${nodeIndex}`)}
              </a>,
            );
          } else {
            nodes.push(...renderInline(label, `${keyPrefix}-label-${nodeIndex}`));
          }
          nodeIndex += 1;
          index = closeUrl + 1;
          continue;
        }
      }
    }
    buffer += char;
    index += 1;
  }
  flush();
  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed;
  const body = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  const cells: string[] = [];
  let current = "";
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === "\\" && body[index + 1] === "|") {
      current += "|";
      index += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

function isAlignmentRow(line: string): boolean {
  if (!line.includes("|")) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isTableStart(lines: string[], index: number): boolean {
  const current = lines[index]?.trim() ?? "";
  const next = lines[index + 1]?.trim() ?? "";
  return current.startsWith("|") && next.startsWith("|") && isAlignmentRow(next);
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) return true;
  if (/^(-{3,}|\*{3,})$/.test(trimmed)) return true;
  return isTableStart(lines, index);
}

function keyedValues(values: string[], prefix: string): { key: string; value: string }[] {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const occurrence = (seen.get(value) ?? 0) + 1;
    seen.set(value, occurrence);
    return { key: `${prefix}-${occurrence}-${value.slice(0, 32)}`, value };
  });
}

function parseBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
      continue;
    }
    const fence = trimmed.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const language = fence[1] ?? "";
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ kind: "code", language, lines: codeLines });
      continue;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1]?.length ?? 1, text: heading[2] ?? "" });
      index += 1;
      continue;
    }
    if (isTableStart(lines, index)) {
      const headers = splitTableRow(lines[index] ?? "");
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? "").trim().startsWith("|")) {
        if (!isAlignmentRow(lines[index] ?? "")) {
          rows.push(splitTableRow(lines[index] ?? ""));
        }
        index += 1;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }
    if (/^>\s?/.test(trimmed)) {
      const parts: string[] = [];
      while (index < lines.length) {
        const current = (lines[index] ?? "").trim();
        if (!current.startsWith(">")) break;
        parts.push(current.replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ kind: "blockquote", text: parts.join(" ").trim() });
      continue;
    }
    const listMatch = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[1] ?? "");
      const items: string[] = [];
      while (index < lines.length) {
        const item = (lines[index] ?? "").match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (!item || /^\d/.test(item[1] ?? "") !== ordered) break;
        items.push(item[2] ?? "");
        index += 1;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ kind: "rule" });
      index += 1;
      continue;
    }
    const paragraph: string[] = [trimmed];
    index += 1;
    while (index < lines.length && !isBlockStart(lines, index)) {
      paragraph.push((lines[index] ?? "").trim());
      index += 1;
    }
    blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
  }
  return blocks;
}

function MarkdownCodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

  async function handleCopy() {
    const ok = await copyText(code);
    if (!ok) return;
    setCopied(true);
    clearTimeout(timer.current ?? undefined);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="design-markdown__code-block">
      <button
        type="button"
        className="design-markdown__code-copy"
        onClick={() => void handleCopy()}
        aria-label={copied ? copy.designResult.codeCopied : copy.designResult.copyCode}
        title={copied ? copy.designResult.codeCopied : copy.designResult.copyCode}
      >
        {copied ? (
          <CheckIcon size={14} weight="bold" aria-hidden="true" />
        ) : (
          <CopyIcon size={14} weight="regular" aria-hidden="true" />
        )}
      </button>
      <pre>
        <code data-language={language || undefined}>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Safe Markdown renderer for the canonical DESIGN.md document. It supports the
 * generated document's headings, tables, lists, blockquotes and code fences and
 * never injects raw HTML or executes content from scraped/AI text.
 */
export function DesignMarkdownView({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => parseBlocks(markdown), [markdown]);
  return (
    <div className="design-markdown" data-testid="design-markdown-view">
      {blocks.map((block, blockIndex) => {
        const key = `block-${blockIndex}`;
        if (block.kind === "heading") {
          const level = Math.min(block.level + 1, 6);
          const content = renderInline(block.text, key);
          if (level === 2) return <h2 key={key}>{content}</h2>;
          if (level === 3) return <h3 key={key}>{content}</h3>;
          if (level === 4) return <h4 key={key}>{content}</h4>;
          if (level === 5) return <h5 key={key}>{content}</h5>;
          return <h6 key={key}>{content}</h6>;
        }
        if (block.kind === "paragraph") {
          return <p key={key}>{renderInline(block.text, key)}</p>;
        }
        if (block.kind === "blockquote") {
          return <blockquote key={key}>{renderInline(block.text, key)}</blockquote>;
        }
        if (block.kind === "code") {
          return (
            <MarkdownCodeBlock key={key} language={block.language} code={block.lines.join("\n")} />
          );
        }
        if (block.kind === "list") {
          const items = keyedValues(block.items, `${key}-item`).map((entry) => (
            <li key={entry.key}>{renderInline(entry.value, entry.key)}</li>
          ));
          return block.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
        }
        if (block.kind === "table") {
          const headers = keyedValues(block.headers, `${key}-header`);
          const rows = keyedValues(
            block.rows.map((row) => row.join("|")),
            `${key}-row`,
          );
          const renderedRows = block.rows.map((row, rowPosition) => {
            const rowKey = rows[rowPosition]?.key ?? `${key}-row`;
            return { rowKey, cells: keyedValues(row, rowKey) };
          });
          return (
            <div key={key} className="design-markdown__table-wrap">
              <table>
                <thead>
                  <tr>
                    {headers.map((header) => (
                      <th key={header.key}>{renderInline(header.value, header.key)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {renderedRows.map((row) => (
                    <tr key={row.rowKey}>
                      {row.cells.map((cell) => (
                        <td key={cell.key}>{renderInline(cell.value, cell.key)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <hr key={key} />;
      })}
    </div>
  );
}

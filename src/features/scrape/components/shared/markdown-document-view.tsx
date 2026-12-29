import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { copyText } from "~/features/scrape/utils/design/file-actions";
import { safeHttpUrl } from "~/lib/safe-url";
import {
  isAtomicTableCell,
  type MarkdownListBlock,
  parseMarkdownBlocks,
  type TableAlignment,
} from "./markdown-document-parse";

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
          const href = safeHttpUrl(text.slice(closeLabel + 2, closeUrl));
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

function keyedValues(values: string[], prefix: string): { key: string; value: string }[] {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const occurrence = (seen.get(value) ?? 0) + 1;
    seen.set(value, occurrence);
    return { key: `${prefix}-${occurrence}-${value.slice(0, 32)}`, value };
  });
}

function alignmentStyle(alignment: TableAlignment | null | undefined): CSSProperties | undefined {
  return alignment ? { textAlign: alignment } : undefined;
}

function MarkdownList({ list, keyPrefix }: { list: MarkdownListBlock; keyPrefix: string }) {
  const seen = new Map<string, number>();
  const items = list.items.map((item) => {
    const occurrence = (seen.get(item.text) ?? 0) + 1;
    seen.set(item.text, occurrence);
    const itemKey = `${keyPrefix}-${occurrence}-${item.text.slice(0, 24)}`;
    return (
      <li key={itemKey} className={item.task ? "markdown-document__task-item" : undefined}>
        {item.task ? (
          <input
            type="checkbox"
            className="markdown-document__task-box"
            checked={item.task === "checked"}
            disabled
            readOnly
            aria-label={
              item.task === "checked"
                ? copy.documentViewer.taskCompleted
                : copy.documentViewer.taskNotCompleted
            }
          />
        ) : null}
        {renderInline(item.text, itemKey)}
        {item.children.map((child) => {
          const childKey = `${itemKey}-${child.ordered ? "ol" : "ul"}-${child.items.length}-${child.items[0]?.text.slice(0, 16) ?? ""}`;
          return <MarkdownList key={childKey} list={child} keyPrefix={childKey} />;
        })}
      </li>
    );
  });
  return list.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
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
    <div className="markdown-document__code-block">
      <button
        type="button"
        className="markdown-document__code-copy"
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

function MarkdownTable({
  headers,
  alignments,
  rows,
}: {
  headers: string[];
  alignments: (TableAlignment | null)[];
  rows: string[][];
}) {
  const keyedHeaders = keyedValues(headers, "header");
  const keyedRows = rows.map((row, rowIndex) => ({
    key: `row-${rowIndex}`,
    cells: keyedValues(row, `row-${rowIndex}-cell`),
  }));
  return (
    <div className="markdown-document__table-wrap">
      <table>
        <thead>
          <tr>
            {keyedHeaders.map((header, columnIndex) => (
              <th key={header.key} style={alignmentStyle(alignments[columnIndex])}>
                {renderInline(header.value, header.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keyedRows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, columnIndex) => (
                <td
                  key={cell.key}
                  style={alignmentStyle(alignments[columnIndex])}
                  className={
                    isAtomicTableCell(cell.value) ? "markdown-document__cell--nowrap" : undefined
                  }
                >
                  {renderInline(cell.value, cell.key)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Safe Markdown renderer for stored documents such as DESIGN.md and the crawl
 * website blueprint. It supports headings, tables, nested and task lists,
 * blockquotes and code fences and never injects raw HTML or executes content
 * from scraped/AI text.
 */
export function MarkdownDocumentView({
  markdown,
  className,
}: {
  markdown: string;
  className?: string;
}) {
  const blocks = useMemo(() => parseMarkdownBlocks(markdown), [markdown]);
  return (
    <div
      className={className ? `markdown-document ${className}` : "markdown-document"}
      data-testid="markdown-document-view"
    >
      {blocks.map((block, blockIndex) => {
        const key = `block-${blockIndex}`;
        if (block.kind === "heading") {
          const content = renderInline(block.text, key);
          if (block.level <= 1) return <h1 key={key}>{content}</h1>;
          if (block.level === 2) return <h2 key={key}>{content}</h2>;
          if (block.level === 3) return <h3 key={key}>{content}</h3>;
          if (block.level === 4) return <h4 key={key}>{content}</h4>;
          if (block.level === 5) return <h5 key={key}>{content}</h5>;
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
          return <MarkdownList key={key} list={block} keyPrefix={key} />;
        }
        if (block.kind === "table") {
          return (
            <MarkdownTable
              key={key}
              headers={block.headers}
              alignments={block.alignments}
              rows={block.rows}
            />
          );
        }
        return <hr key={key} />;
      })}
    </div>
  );
}

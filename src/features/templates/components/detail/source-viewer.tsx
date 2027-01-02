import { useEffect, useMemo, useRef, useState } from "react";
import { copy } from "~/config/copy";
import {
  buildMarkdownSourceView,
  buildPlainMarkdownSourceView,
  MARKDOWN_SOURCE_TOKEN_CLASS,
  type MarkdownSourceToken,
  type MarkdownSourceView as MarkdownSourceViewModel,
} from "~/features/scrape/components/shared/markdown-source-highlight";

const ROW_HEIGHT = 21;
const OVERSCAN = 12;
const VIRTUALIZE_THRESHOLD = 300;

function resolveView(markdown: string): MarkdownSourceViewModel {
  try {
    return buildMarkdownSourceView(markdown);
  } catch {
    return buildPlainMarkdownSourceView(markdown);
  }
}

function renderRowTokens(tokens: readonly MarkdownSourceToken[]) {
  let offset = 0;
  return tokens.map((token) => {
    const key = offset;
    offset += token.text.length;
    const className = MARKDOWN_SOURCE_TOKEN_CLASS[token.kind];
    return (
      <span key={key} className={className ?? undefined}>
        {token.text}
      </span>
    );
  });
}

/**
 * Source viewer for template detail. It reuses the existing Markdown tokenizer
 * and row markup, and switches to fixed-row-height windowing for long
 * documents so a full DESIGN.md never mounts tens of thousands of rows. Line
 * numbers always come from the complete tokenized view.
 */
export function TemplateSourceViewer({ markdown }: { markdown: string }) {
  const view = useMemo(() => resolveView(markdown), [markdown]);
  const gutterWidth = `${Math.max(3, String(view.totalLines).length) + 2}ch`;
  const virtualized = view.totalLines > VIRTUALIZE_THRESHOLD;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [range, setRange] = useState({ start: 0, end: Math.min(view.totalLines, 80) });

  useEffect(() => {
    if (!virtualized) return;
    const node = scrollRef.current;
    if (!node) return;
    const update = () => {
      const height = node.clientHeight || 600;
      const scrollTop = node.scrollTop;
      const visibleStart = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
      const visibleEnd = Math.min(
        view.totalLines,
        Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN,
      );
      setRange((current) =>
        current.start === visibleStart && current.end === visibleEnd
          ? current
          : { start: visibleStart, end: visibleEnd },
      );
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resizeObserver?.observe(node);
    return () => {
      node.removeEventListener("scroll", update);
      resizeObserver?.disconnect();
    };
  }, [virtualized, view.totalLines]);

  const rows = virtualized ? view.rows.slice(range.start, range.end) : view.rows;
  const topPad = virtualized ? range.start * ROW_HEIGHT : 0;
  const bottomPad = virtualized ? Math.max(0, view.totalLines - range.end) * ROW_HEIGHT : 0;

  return (
    <div
      className={virtualized ? "md-source md-source--windowed" : "md-source"}
      data-testid="template-source-viewer"
    >
      <section
        ref={scrollRef}
        className="md-source__scroll"
        aria-label={copy.documentViewer.sourceRegionLabel}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: long sources are independently scrollable by keyboard.
        tabIndex={0}
      >
        <div className="md-source__rows">
          {topPad > 0 ? <div aria-hidden="true" style={{ height: topPad }} /> : null}
          {rows.map((row) => (
            <div key={row.lineNumber} className="md-source__line" data-line={row.lineNumber}>
              <span className="md-source__number" style={{ width: gutterWidth }} aria-hidden="true">
                {row.lineNumber}
              </span>
              <span className="md-source__text">
                {row.tokens.length === 0 ? "\u00a0" : renderRowTokens(row.tokens)}
              </span>
            </div>
          ))}
          {bottomPad > 0 ? <div aria-hidden="true" style={{ height: bottomPad }} /> : null}
        </div>
      </section>
    </div>
  );
}

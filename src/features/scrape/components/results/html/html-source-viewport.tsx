import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS,
  SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT,
  SCRAPE_HTML_SOURCE_ROW_HEIGHT,
  SCRAPE_HTML_VIRTUALIZE_CHAR_THRESHOLD,
  SCRAPE_HTML_VIRTUALIZE_LINE_THRESHOLD,
  SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT,
} from "~/features/scrape/types/limits";
import { HTML_SOURCE_TOKEN_CLASS, type HtmlSourceToken } from "~/features/scrape/utils/html-source";
import {
  type HtmlSourceIndex,
  tokenizeIndexedLine,
} from "~/features/scrape/utils/html-source-lines";

const OVERSCAN_ROWS = 15;
const MAX_DISPLAY_ROWS = Math.floor(
  SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT / SCRAPE_HTML_SOURCE_ROW_HEIGHT,
);

export interface HtmlSourceDisplayStats {
  totalLines: number;
  displayLines: number;
  isPartial: boolean;
  virtualized: boolean;
}

export function getHtmlSourceDisplayStats(
  index: HtmlSourceIndex,
  offset = 0,
): HtmlSourceDisplayStats {
  const displayLines = Math.min(index.lineCount - offset, MAX_DISPLAY_ROWS);
  const virtualized =
    index.lineCount > SCRAPE_HTML_VIRTUALIZE_LINE_THRESHOLD ||
    index.content.length > SCRAPE_HTML_VIRTUALIZE_CHAR_THRESHOLD ||
    index.maxLineLength > SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS;
  return {
    totalLines: index.lineCount,
    displayLines,
    isPartial: displayLines < index.lineCount,
    virtualized,
  };
}

function renderRowTokens(tokens: readonly HtmlSourceToken[]) {
  if (tokens.length === 0) return "\u00a0";
  let offset = 0;
  return tokens.map((token) => {
    const key = offset;
    offset += token.text.length;
    const className = HTML_SOURCE_TOKEN_CLASS[token.kind];
    if (!className) return token.text;
    return (
      <span key={key} className={className}>
        {token.text}
      </span>
    );
  });
}

const SourceLineRow = memo(function SourceLineRow({
  index,
  lineNumber,
  gutterWidth,
  top,
}: {
  index: HtmlSourceIndex;
  lineNumber: number;
  gutterWidth: string;
  top?: number;
}) {
  const tokens = useMemo(() => tokenizeIndexedLine(index, lineNumber), [index, lineNumber]);
  return (
    <div
      className={
        top === undefined
          ? "html-source-panel__line"
          : "html-source-panel__line html-source-panel__line--virtual"
      }
      style={top === undefined ? undefined : { top }}
      data-testid="html-source-row"
      data-line={lineNumber}
    >
      <span className="html-source-panel__number" style={{ width: gutterWidth }} aria-hidden="true">
        {lineNumber}
      </span>
      <span className="html-source-panel__text">{renderRowTokens(tokens)}</span>
    </div>
  );
});

export interface HtmlSourceViewportProps {
  index: HtmlSourceIndex;
  ariaLabel: string;
  fill?: boolean;
  offset?: number;
}

/**
 * Scrollable read-only HTML source viewport. Small documents mount all rows for
 * native selection and browser find-in-page; large documents switch to fixed-
 * row viewport virtualization (uniform 21px rows with sticky gutter numbers)
 * so thousands of formatted lines stay responsive without truncating content.
 */
export function HtmlSourceViewport({
  index,
  ariaLabel,
  fill = false,
  offset = 0,
}: HtmlSourceViewportProps) {
  const scrollerRef = useRef<HTMLElement>(null);
  const frameRef = useRef<number | null>(null);
  const stats = useMemo(() => getHtmlSourceDisplayStats(index, offset), [index, offset]);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT);
  const gutterWidth = `${Math.max(3, String(stats.totalLines).length) + 2}ch`;

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !stats.virtualized) return;
    const measure = () => {
      if (scroller.clientHeight > 0) setViewportHeight(scroller.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [stats.virtualized]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  function handleScroll(event: React.UIEvent<HTMLElement>) {
    if (!stats.virtualized) return;
    const nextTop = event.currentTarget.scrollTop;
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      setScrollTop(nextTop);
    });
  }

  const totalHeight = stats.displayLines * SCRAPE_HTML_SOURCE_ROW_HEIGHT;
  const visibleRows = Math.max(1, Math.ceil(viewportHeight / SCRAPE_HTML_SOURCE_ROW_HEIGHT));
  const startIndex = stats.virtualized
    ? Math.max(0, Math.floor(scrollTop / SCRAPE_HTML_SOURCE_ROW_HEIGHT) - OVERSCAN_ROWS)
    : 0;
  const endIndex = stats.virtualized
    ? Math.min(stats.displayLines, startIndex + visibleRows + OVERSCAN_ROWS * 2)
    : stats.displayLines;

  const lineNumbers: number[] = [];
  for (let i = startIndex; i < endIndex; i += 1) {
    lineNumbers.push(offset + i + 1);
  }

  const canvasMinWidth =
    index.maxLineLength > 0 ? `calc(${gutterWidth} + ${index.maxLineLength}ch + 2rem)` : "100%";

  return (
    <section
      ref={scrollerRef}
      className="html-source-panel__body"
      style={fill ? undefined : { maxHeight: SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT }}
      aria-label={ariaLabel}
      onScroll={handleScroll}
      data-testid="html-source-body"
      data-virtualized={stats.virtualized ? "true" : "false"}
    >
      {stats.virtualized ? (
        <div
          className="html-source-panel__rows html-source-panel__rows--virtual"
          style={{ height: totalHeight, minWidth: canvasMinWidth }}
        >
          {lineNumbers.map((lineNumber) => (
            <SourceLineRow
              key={lineNumber}
              index={index}
              lineNumber={lineNumber}
              gutterWidth={gutterWidth}
              top={(lineNumber - offset - 1) * SCRAPE_HTML_SOURCE_ROW_HEIGHT}
            />
          ))}
        </div>
      ) : (
        <div className="html-source-panel__rows">
          {lineNumbers.map((lineNumber) => (
            <SourceLineRow
              key={lineNumber}
              index={index}
              lineNumber={lineNumber}
              gutterWidth={gutterWidth}
            />
          ))}
        </div>
      )}
    </section>
  );
}

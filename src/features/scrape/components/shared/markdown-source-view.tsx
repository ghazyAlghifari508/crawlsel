import { useMemo } from "react";
import { copy } from "~/config/copy";
import {
  buildMarkdownSourceView,
  buildPlainMarkdownSourceView,
  MARKDOWN_SOURCE_TOKEN_CLASS,
  type MarkdownSourceToken,
  type MarkdownSourceView as MarkdownSourceViewModel,
} from "./markdown-source-highlight";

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

function resolveView(markdown: string): MarkdownSourceViewModel {
  try {
    return buildMarkdownSourceView(markdown);
  } catch {
    return buildPlainMarkdownSourceView(markdown);
  }
}

/**
 * Read-only, line-numbered Markdown source view. Each line is one row that
 * contains its own gutter number and code text, so numbers can never render as
 * a separate vertical block before the source. Long lines scroll horizontally
 * inside the viewer; the complete stored artifact is always shown.
 */
export function MarkdownSourceView({ markdown }: { markdown: string }) {
  const view = useMemo(() => resolveView(markdown), [markdown]);
  const gutterWidth = `${Math.max(3, String(view.totalLines).length) + 2}ch`;

  return (
    <div className="md-source" data-testid="markdown-source-view">
      <section className="md-source__scroll" aria-label={copy.documentViewer.sourceRegionLabel}>
        <div className="md-source__rows">
          {view.rows.map((row) => (
            <div key={row.lineNumber} className="md-source__line" data-line={row.lineNumber}>
              <span className="md-source__number" style={{ width: gutterWidth }} aria-hidden="true">
                {row.lineNumber}
              </span>
              <span className="md-source__text">
                {row.tokens.length === 0 ? "\u00a0" : renderRowTokens(row.tokens)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

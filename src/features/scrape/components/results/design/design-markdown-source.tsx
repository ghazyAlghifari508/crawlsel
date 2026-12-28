import { useMemo } from "react";
import { copy } from "~/config/copy";
import {
  buildMarkdownSourceView,
  MARKDOWN_SOURCE_TOKEN_CLASS,
  type MarkdownSourceToken,
} from "./design-markdown-highlight";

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
 * Read-only, line-numbered Markdown source view mirroring HtmlSourcePanel's
 * syntax presentation without adding a heavyweight editor dependency or a
 * nested vertical scrollbar.
 */
export function DesignMarkdownSource({ markdown }: { markdown: string }) {
  const view = useMemo(() => buildMarkdownSourceView(markdown), [markdown]);
  const clipped = view.truncatedLines || view.truncatedChars;

  return (
    <div className="md-source" data-testid="design-markdown-source">
      {clipped ? (
        <p className="md-source__notice" role="status">
          {copy.designResult.sourceTruncationNotice} ({view.shownLines} / {view.totalLines} lines)
        </p>
      ) : null}
      <div className="md-source__scroll">
        <div className="md-source__rows">
          <div className="md-source__numbers" aria-hidden="true">
            {view.rows.map((row) => (
              <div key={row.lineNumber} className="md-source__line">
                {row.lineNumber}
              </div>
            ))}
          </div>
          <div className="md-source__code">
            {view.rows.map((row) => (
              <div key={row.lineNumber} className="md-source__line">
                {row.tokens.length === 0 ? "\u00a0" : renderRowTokens(row.tokens)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

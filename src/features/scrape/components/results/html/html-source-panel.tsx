import { ArrowClockwiseIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { useMemo } from "react";
import { EmptyState, EmptyStateDescription } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import type { PreviewLoadState } from "~/features/scrape/hooks/use-html-preview";
import { SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT } from "~/features/scrape/types/limits";
import {
  buildHtmlSourceView,
  HTML_SOURCE_TOKEN_CLASS,
  type HtmlSourceToken,
} from "~/features/scrape/utils/html-source";
import { Notice } from "../../shared/notice";

export interface HtmlSourcePanelProps {
  hasSourceArtifact: boolean;
  sourceState: PreviewLoadState;
  sourceHtml: string | null;
  sourceError: string | null;
  onRetry: () => void;
}

function renderRowTokens(tokens: readonly HtmlSourceToken[]) {
  let offset = 0;
  return tokens.map((token) => {
    const key = offset;
    offset += token.text.length;
    const className = HTML_SOURCE_TOKEN_CLASS[token.kind];
    return (
      <span key={key} className={className ?? undefined}>
        {token.text}
      </span>
    );
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Bounded source inspection for the complete stored HTML artifact. The view is
 * clipped for rendering performance; copy and download never use this clipped
 * representation.
 */
export function HtmlSourcePanel({
  hasSourceArtifact,
  sourceState,
  sourceHtml,
  sourceError,
  onRetry,
}: HtmlSourcePanelProps) {
  const view = useMemo(
    () => (sourceHtml === null ? null : buildHtmlSourceView(sourceHtml)),
    [sourceHtml],
  );

  if (!hasSourceArtifact) {
    return (
      <div className="html-source-panel html-source-panel--padded">
        <EmptyState variant="compact">
          <EmptyStateDescription>{copy.htmlResult.sourceEmpty}</EmptyStateDescription>
        </EmptyState>
      </div>
    );
  }

  if (sourceState === "idle" || sourceState === "loading") {
    return (
      <div className="html-preview__state" role="status">
        <CircleNotchIcon size={18} weight="bold" aria-hidden="true" className="spin" />
        <span>{copy.htmlResult.loadingSource}</span>
      </div>
    );
  }

  if (sourceState === "error") {
    return (
      <div className="html-source-panel html-source-panel--padded">
        <Notice tone="error">
          <span className="html-preview__notice-title">{copy.htmlResult.sourceUnavailable}</span>
          {sourceError ? <span className="html-preview__notice-detail">{sourceError}</span> : null}
        </Notice>
        <div className="html-preview__actions">
          <button type="button" className="button-secondary button--small" onClick={onRetry}>
            <ArrowClockwiseIcon size={14} weight="bold" aria-hidden="true" />
            {copy.htmlResult.retry}
          </button>
        </div>
      </div>
    );
  }

  if (!view) {
    return (
      <div className="html-source-panel html-source-panel--padded">
        <EmptyState variant="compact">
          <EmptyStateDescription>{copy.htmlResult.sourceEmpty}</EmptyStateDescription>
        </EmptyState>
      </div>
    );
  }

  const clipped = view.truncatedLines || view.truncatedChars;
  return (
    <div className="html-source-panel" data-testid="html-source-panel">
      <div className="html-source-panel__meta">
        <span>{copy.htmlResult.sourceLanguage}</span>
        <span>{formatBytes(view.totalBytes)}</span>
        <span>
          {view.totalLines} {view.totalLines === 1 ? "line" : "lines"}
        </span>
      </div>
      {clipped ? (
        <div className="html-source-panel__notice">
          <Notice tone="info">
            <span>{copy.htmlResult.truncationNotice}</span>{" "}
            <span>
              Showing {view.shownLines} of {view.totalLines} lines.
            </span>
          </Notice>
        </div>
      ) : null}
      <div
        className="html-source-panel__body"
        style={{ maxHeight: SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT }}
        data-testid="html-source-body"
      >
        <div className="html-source-panel__rows">
          <div className="html-source-panel__numbers" aria-hidden="true">
            {view.rows.map((row) => (
              <div key={row.lineNumber} className="html-source-panel__line">
                {row.lineNumber}
              </div>
            ))}
          </div>
          <div className="html-source-panel__code">
            {view.rows.map((row) => (
              <div
                key={row.lineNumber}
                className="html-source-panel__line"
                data-testid="html-source-row"
                data-line={row.lineNumber}
              >
                {row.tokens.length === 0 ? "\u00a0" : renderRowTokens(row.tokens)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

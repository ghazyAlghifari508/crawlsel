import { ArrowClockwiseIcon, CircleNotchIcon, InfoIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { EmptyState, EmptyStateDescription } from "~/components/ui/empty-state";
import { Popover } from "~/components/ui/knowns/popover";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import { useFormattedHtmlSource } from "~/features/scrape/hooks/use-formatted-html";
import type { PreviewLoadState } from "~/features/scrape/hooks/use-html-preview";
import { indexHtmlSource } from "~/features/scrape/utils/html-source-lines";
import { Notice } from "../../shared/notice";
import { getHtmlSourceDisplayStats, HtmlSourceViewport } from "./html-source-viewport";

export interface HtmlSourcePanelProps {
  hasSourceArtifact: boolean;
  active: boolean;
  sourceState: PreviewLoadState;
  sourceHtml: string | null;
  sourceError: string | null;
  onRetry: () => void;
  fill?: boolean;
  complete?: boolean;
}

type SourceRepresentation = "formatted" | "original";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatFallbackMessage(
  status: "skipped" | "failed",
  reason: "too-large" | "timeout" | "error" | "unavailable" | null,
): string {
  if (status === "skipped" || reason === "too-large") return copy.htmlResult.sourceFormatSkipped;
  if (reason === "timeout") return copy.htmlResult.sourceFormatTimeout;
  return copy.htmlResult.sourceFormatFailed;
}

/**
 * Read-only HTML source viewer displaying parser-formatted markup by default
 * with an instant switch to the untouched original artifact. Formatting never
 * alters stored artifacts, consumes credits, or runs extracted code.
 */
export function HtmlSourcePanel({
  hasSourceArtifact,
  active,
  sourceState,
  sourceHtml,
  sourceError,
  onRetry,
  fill = false,
  complete = false,
}: HtmlSourcePanelProps) {
  const formatted = useFormattedHtmlSource(sourceHtml, active);
  const [sourcePage, setSourcePage] = useState<{ content: string; offset: number } | null>(null);
  const [preference, setPreference] = useState<{
    forSource: string | null;
    mode: SourceRepresentation;
  } | null>(null);
  const [infoState, setInfoState] = useState<{
    forSource: string | null;
    open: boolean;
  }>({ forSource: null, open: false });

  const userPreference = preference?.forSource === sourceHtml ? preference.mode : null;
  const infoOpen = infoState.forSource === sourceHtml && infoState.open;

  const formattedReady = formatted.status === "formatted" && formatted.html !== null;
  const formatUnavailable = formatted.status === "skipped" || formatted.status === "failed";
  const formatPending =
    formatted.status === "formatting" || (active && formatted.status === "idle");

  const activeRepresentation: SourceRepresentation =
    userPreference === "original" || !formattedReady ? "original" : "formatted";

  const activeContent =
    activeRepresentation === "formatted" && formatted.html !== null
      ? formatted.html
      : (sourceHtml ?? "");

  const originalIndex = useMemo(
    () => (sourceHtml === null ? null : indexHtmlSource(sourceHtml)),
    [sourceHtml],
  );
  const formattedIndex = useMemo(
    () => (formatted.html === null ? null : indexHtmlSource(formatted.html)),
    [formatted.html],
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

  if (!originalIndex) {
    return (
      <div className="html-source-panel html-source-panel--padded">
        <EmptyState variant="compact">
          <EmptyStateDescription>{copy.htmlResult.sourceEmpty}</EmptyStateDescription>
        </EmptyState>
      </div>
    );
  }

  const activeIndex =
    activeRepresentation === "formatted" && formattedIndex ? formattedIndex : originalIndex;
  const stats = getHtmlSourceDisplayStats(activeIndex);
  const offset = complete && sourcePage?.content === activeContent ? sourcePage.offset : 0;
  const lastLine = Math.min(offset + stats.displayLines, stats.totalLines);
  const waitingForDefaultFormat = userPreference === null && formatPending;
  const fallbackMessage = formatUnavailable
    ? formatFallbackMessage(formatted.status === "skipped" ? "skipped" : "failed", formatted.reason)
    : null;
  const sizeTitle =
    activeRepresentation === "formatted"
      ? copy.htmlResult.sourceOriginalSize(formatBytes(originalIndex.totalBytes))
      : undefined;

  return (
    <div className="html-source-panel" data-testid="html-source-panel">
      <div className="html-source-panel__meta">
        <div className="html-source-panel__stats">
          <span>{copy.htmlResult.sourceLanguage}</span>
          <span title={sizeTitle}>{formatBytes(activeIndex.totalBytes)}</span>
          <span data-testid="html-source-line-count">
            {activeIndex.lineCount.toLocaleString("en-US")}{" "}
            {activeIndex.lineCount === 1 ? "line" : "lines"}
          </span>
        </div>

        <div className="html-source-panel__controls">
          {stats.isPartial && !complete ? (
            <Popover
              open={infoOpen}
              onOpenChange={(open) => setInfoState({ forSource: sourceHtml, open })}
              side="bottom"
              align="end"
              aria-label={copy.htmlResult.sourcePartialLabel}
              className="html-preview-info__popover"
              trigger={
                <button
                  type="button"
                  className="html-source-panel__partial-trigger"
                  aria-label={copy.htmlResult.sourcePartialLabel}
                >
                  <InfoIcon size={13} weight="regular" aria-hidden="true" />
                  <span>{copy.htmlResult.sourcePartialLabel}</span>
                </button>
              }
            >
              <div className="html-preview-info">
                <p className="html-preview-info__title">{copy.htmlResult.sourcePartialLabel}</p>
                <p className="html-preview-info__body">{copy.htmlResult.sourcePartialBody}</p>
                {fallbackMessage ? (
                  <p className="html-preview-info__note">{fallbackMessage}</p>
                ) : null}
              </div>
            </Popover>
          ) : fallbackMessage ? (
            <Tooltip content={fallbackMessage} side="bottom">
              <button
                type="button"
                className="html-source-panel__info-icon"
                aria-label={fallbackMessage}
              >
                <InfoIcon size={14} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
          ) : null}

          <fieldset
            className="html-source-panel__toggle"
            aria-label={copy.htmlResult.sourceFormatLabel}
          >
            <button
              type="button"
              className="html-source-panel__toggle-btn"
              aria-pressed={activeRepresentation === "formatted"}
              disabled={!formattedReady}
              title={fallbackMessage ?? undefined}
              onClick={() => setPreference({ forSource: sourceHtml, mode: "formatted" })}
            >
              {copy.htmlResult.sourceFormatted}
            </button>
            <button
              type="button"
              className="html-source-panel__toggle-btn"
              aria-pressed={activeRepresentation === "original"}
              onClick={() => setPreference({ forSource: sourceHtml, mode: "original" })}
            >
              {copy.htmlResult.sourceOriginal}
            </button>
          </fieldset>
        </div>
      </div>

      {complete && stats.isPartial && (
        <div className="html-source-panel__pages">
          <button
            type="button"
            className="button-secondary button--small"
            disabled={offset === 0}
            onClick={() =>
              setSourcePage({
                content: activeContent,
                offset: Math.max(0, offset - stats.displayLines),
              })
            }
          >
            Previous lines
          </button>
          <output>
            Lines {(offset + 1).toLocaleString("en-US")}â€“{lastLine.toLocaleString("en-US")}
          </output>
          <button
            type="button"
            className="button-secondary button--small"
            disabled={lastLine === stats.totalLines}
            onClick={() => setSourcePage({ content: activeContent, offset: lastLine })}
          >
            Next lines
          </button>
        </div>
      )}
      {waitingForDefaultFormat ? (
        <div className="html-preview__state" role="status">
          <CircleNotchIcon size={18} weight="bold" aria-hidden="true" className="spin" />
          <span>{copy.htmlResult.sourceFormatting}</span>
        </div>
      ) : (
        <HtmlSourceViewport
          fill={fill}
          offset={offset}
          key={`${activeRepresentation}:${activeContent.length}:${offset}`}
          index={activeIndex}
          ariaLabel={
            activeRepresentation === "formatted"
              ? `${copy.htmlResult.sourceLanguage} (${copy.htmlResult.sourceFormatted})`
              : `${copy.htmlResult.sourceLanguage} (${copy.htmlResult.sourceOriginal})`
          }
        />
      )}
    </div>
  );
}

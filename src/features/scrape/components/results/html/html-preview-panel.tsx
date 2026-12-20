import { ArrowClockwiseIcon, CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import { Notice } from "../../shared/notice";

export type PreviewLoadState = "idle" | "loading" | "ready" | "error";
export type HtmlVisualMode = "dom" | "screenshot";

export interface HtmlPreviewPanelProps {
  domain: string;
  hasPreviewArtifact: boolean;
  previewState: PreviewLoadState;
  previewHtml: string | null;
  previewError: string | null;
  screenshotUrl: string | null;
  visualMode: HtmlVisualMode;
  onVisualMode: (mode: HtmlVisualMode) => void;
  onRetryPreview: () => void;
}

function Screenshot({ url, domain }: { url: string; domain: string }) {
  return (
    <div className="html-preview__screenshot-scroll" data-testid="html-visual-screenshot-view">
      <img
        src={url}
        alt={`Screenshot of ${domain}`}
        className="html-preview__screenshot"
        data-testid="html-result-screenshot"
      />
    </div>
  );
}

/**
 * Visual tab content with honest availability:
 * - only renders a DOM preview when the safe preview document loaded;
 * - only renders a screenshot when its artifact exists;
 * - offers DOM/screenshot selection only when both are genuinely available.
 */
export function HtmlPreviewPanel({
  domain,
  hasPreviewArtifact,
  previewState,
  previewHtml,
  previewError,
  screenshotUrl,
  visualMode,
  onVisualMode,
  onRetryPreview,
}: HtmlPreviewPanelProps) {
  const hasScreenshot = screenshotUrl !== null;
  const domReady = hasPreviewArtifact && previewState === "ready" && previewHtml !== null;
  const showSelector = domReady && hasScreenshot;

  if (hasPreviewArtifact && (previewState === "idle" || previewState === "loading")) {
    return (
      <div className="html-preview__state" role="status">
        <CircleNotchIcon size={18} weight="bold" aria-hidden="true" className="spin" />
        <span>{copy.htmlResult.preparingPreview}</span>
      </div>
    );
  }

  if (hasPreviewArtifact && previewState === "error") {
    const message = previewError ?? copy.htmlResult.previewFailureBody;
    return (
      <div className="html-preview" data-testid="html-preview-fallback">
        <Notice tone="error">
          <span className="html-preview__notice-title">
            {hasScreenshot ? copy.htmlResult.previewFailedWithScreenshot : message}
          </span>
          {hasScreenshot ? <span className="html-preview__notice-detail">{message}</span> : null}
        </Notice>
        <div className="html-preview__actions">
          <button type="button" className="button-secondary" onClick={onRetryPreview}>
            <ArrowClockwiseIcon size={15} weight="bold" aria-hidden="true" />
            {copy.htmlResult.retry}
          </button>
        </div>
        {hasScreenshot && screenshotUrl ? (
          <Screenshot url={screenshotUrl} domain={domain} />
        ) : (
          <p className="html-preview__note">{copy.htmlResult.previewUnavailableBody}</p>
        )}
      </div>
    );
  }

  if (domReady && previewHtml !== null) {
    const showDom = visualMode === "dom" || !hasScreenshot;
    return (
      <div className="html-preview">
        {showSelector && screenshotUrl ? (
          <fieldset className="html-preview__modes">
            <legend className="visually-hidden">{copy.htmlResult.visualModeLabel}</legend>
            <button
              type="button"
              className="html-preview__mode"
              aria-pressed={visualMode === "dom"}
              onClick={() => onVisualMode("dom")}
            >
              {copy.htmlResult.domMode}
            </button>
            <button
              type="button"
              className="html-preview__mode"
              aria-pressed={visualMode === "screenshot"}
              onClick={() => onVisualMode("screenshot")}
            >
              {copy.htmlResult.screenshotMode}
            </button>
          </fieldset>
        ) : null}
        {showDom ? (
          <iframe
            title={`Preview of ${domain}`}
            className="html-preview__frame"
            srcDoc={previewHtml}
            sandbox=""
            referrerPolicy="no-referrer"
            data-testid="html-result-preview-frame"
          />
        ) : (
          screenshotUrl && <Screenshot url={screenshotUrl} domain={domain} />
        )}
        <p className="html-preview__note">{copy.htmlResult.previewNote}</p>
      </div>
    );
  }

  if (hasScreenshot && screenshotUrl) {
    return (
      <div className="html-preview">
        <Screenshot url={screenshotUrl} domain={domain} />
        <p className="html-preview__note">{copy.htmlResult.screenshotOnlyNote}</p>
      </div>
    );
  }

  return (
    <div className="html-preview">
      <Notice tone="info">
        <span className="html-preview__notice-title">{copy.htmlResult.previewUnavailable}</span>
        <span className="html-preview__notice-detail">
          {copy.htmlResult.previewUnavailableBody}
        </span>
      </Notice>
      {previewError ? (
        <p className="html-preview__error">
          <WarningCircleIcon size={14} weight="bold" aria-hidden="true" />
          {previewError}
        </p>
      ) : null}
    </div>
  );
}

import { ArrowClockwiseIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { HtmlPreview } from "~/features/scrape/hooks/use-html-preview";
import { Notice } from "../../shared/notice";
import { HtmlPreviewFrame, type PreviewViewport } from "./html-preview-frame";

export interface HtmlPreviewPanelProps {
  domain: string;
  hasPreviewArtifact: boolean;
  preview: HtmlPreview;
  viewport?: PreviewViewport | null;
}

/**
 * Isolated HTML preview content. Renders only the authorized, sanitized
 * `preview_html` artifact inside a sandboxed iframe scaled to the workspace.
 */
export function HtmlPreviewPanel({
  domain,
  hasPreviewArtifact,
  preview,
  viewport,
}: HtmlPreviewPanelProps) {
  const { state: previewState, html: previewHtml, error: previewError, refreshing } = preview;
  const ready = hasPreviewArtifact && previewState === "ready" && previewHtml !== null;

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
      <div className="html-preview html-preview--padded" data-testid="html-preview-error">
        <Notice tone="error">
          <span className="html-preview__notice-title">{message}</span>
        </Notice>
        <div className="html-preview__actions">
          <button
            type="button"
            className="button-secondary button--small"
            onClick={preview.refresh}
            disabled={refreshing}
          >
            <ArrowClockwiseIcon size={14} weight="bold" aria-hidden="true" />
            {copy.htmlResult.retry}
          </button>
        </div>
      </div>
    );
  }

  if (ready && previewHtml !== null) {
    return (
      <div className="html-preview">
        {previewError ? (
          <div className="html-preview__feedback">
            <Notice tone="error">
              <span className="html-preview__notice-title">{copy.htmlResult.refreshFailed}</span>
              <span className="html-preview__notice-detail">{previewError}</span>
            </Notice>
            <button
              type="button"
              className="button-secondary button--small"
              onClick={preview.refresh}
              disabled={refreshing}
            >
              <ArrowClockwiseIcon size={14} weight="bold" aria-hidden="true" />
              {copy.htmlResult.retry}
            </button>
          </div>
        ) : null}
        <HtmlPreviewFrame
          key={preview.revision}
          title={`Preview of ${domain}`}
          html={previewHtml}
          viewport={viewport}
        />
      </div>
    );
  }

  return (
    <div className="html-preview html-preview--padded">
      <Notice tone="info">
        <span className="html-preview__notice-title">{copy.htmlResult.previewUnavailable}</span>
        <span className="html-preview__notice-detail">
          {copy.htmlResult.previewUnavailableBody}
        </span>
      </Notice>
    </div>
  );
}

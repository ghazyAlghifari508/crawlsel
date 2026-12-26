import { LinkSimpleIcon } from "@phosphor-icons/react";
import { COMPOSER_ACTION_LABELS } from "~/features/scrape/components/composer/composer-config";
import { WORKFLOW_REFERENCE, type WorkflowScenarioId } from "./workflow-data";

const MODE_META: Record<WorkflowScenarioId, string> = {
  design: "Desktop · Light",
  html: "Rendered DOM",
  images: "Page images",
  crawl: "Max pages 10",
};

/**
 * Static presentation of the existing landing composer for one extraction
 * mode. It never accepts input, submits, or starts an extraction.
 */
export function WorkflowComposer({ mode }: { mode: WorkflowScenarioId }) {
  return (
    <div className="workflow-composer" data-mode={mode} aria-hidden="true">
      <div className="composer__body workflow-composer__body">
        <div className="composer__url workflow-composer__url">
          <LinkSimpleIcon size={16} className="composer__url-icon" aria-hidden="true" />
          <span className="composer__input workflow-composer__url-text">
            {WORKFLOW_REFERENCE.url}
          </span>
          {mode === "design" ? <span className="workflow-composer__caret" /> : null}
        </div>
        <div className="composer__toolbar workflow-composer__toolbar">
          <span className="workflow-composer__meta">{MODE_META[mode]}</span>
          <span className="button-primary workflow-composer__action">
            {COMPOSER_ACTION_LABELS[mode]}
          </span>
        </div>
        <span className="workflow-composer__progress" />
      </div>
    </div>
  );
}

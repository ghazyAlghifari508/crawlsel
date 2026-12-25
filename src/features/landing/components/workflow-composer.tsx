import { LinkSimpleIcon } from "@phosphor-icons/react";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import {
  COMPOSER_ACTION_LABELS,
  COMPOSER_MODE_ORDER,
  COMPOSER_TAB_LABELS,
} from "./composer-config";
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
      <div className="composer__tabs workflow-composer__tabs">
        {COMPOSER_MODE_ORDER.map((entry) => (
          <span
            key={entry}
            className={`composer__tab workflow-composer__tab${
              entry === mode ? " workflow-composer__tab--active" : ""
            }`}
            data-active={entry === mode ? "true" : "false"}
          >
            <span className="composer__tab-icon">
              <ModeIcon mode={entry} size={14} />
            </span>
            <span className="composer__tab-label">{COMPOSER_TAB_LABELS[entry]}</span>
          </span>
        ))}
      </div>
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

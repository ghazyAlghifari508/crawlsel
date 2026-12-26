import type { KeyboardEvent } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { useTabIndicator } from "~/components/ui/use-tab-indicator";
import { COMPOSER_TAB_LABELS } from "~/features/scrape/components/composer/composer-config";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import { WORKFLOW_SCENARIO_ORDER, type WorkflowScenarioId } from "./workflow-data";

/**
 * UI-13: one shared scenario selector for the whole comparison. The purple
 * underline is a single element measured against the selected tab, so it
 * glides between tabs (and between rows when the navigation wraps on mobile).
 */
export function WorkflowModeTabs({
  mode,
  onSelect,
}: {
  mode: WorkflowScenarioId;
  onSelect: (mode: WorkflowScenarioId) => void;
}) {
  const { tabsRef, indicator, animated } = useTabIndicator(mode, "data-workflow-tab");

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: WorkflowScenarioId) {
    const next = nextTabTarget(event.key, WORKFLOW_SCENARIO_ORDER, current);
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    document.getElementById(`workflow-tab-${next}`)?.focus();
  }

  return (
    <div ref={tabsRef} className="workflow-tabs" role="tablist" aria-label="Extraction scenario">
      {WORKFLOW_SCENARIO_ORDER.map((id) => {
        const selected = id === mode;
        return (
          <button
            key={id}
            id={`workflow-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="workflow-comparison"
            tabIndex={selected ? 0 : -1}
            className="workflow-tabs__tab"
            data-workflow-tab={id}
            onClick={() => {
              if (!selected) onSelect(id);
            }}
            onKeyDown={(event) => onTabKeyDown(event, id)}
          >
            <span className="workflow-tabs__icon" aria-hidden="true">
              <ModeIcon mode={id} size={16} />
            </span>
            {COMPOSER_TAB_LABELS[id]}
          </button>
        );
      })}
      <span
        className="workflow-tabs__indicator"
        aria-hidden="true"
        data-ready={indicator ? "true" : "false"}
        data-animate={animated ? "true" : "false"}
        style={
          indicator
            ? {
                width: `${indicator.width}px`,
                transform: `translate(${indicator.x}px, ${indicator.y + indicator.height - 2}px)`,
              }
            : undefined
        }
      />
    </div>
  );
}

import {
  CheckCircleIcon,
  CircleHalfIcon,
  CircleIcon,
  CircleNotchIcon,
  MinusCircleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { ProgressStageState, StageView } from "~/features/scrape/types/progress";

function StageIcon({ state }: { state: ProgressStageState }) {
  if (state === "done") {
    return <CheckCircleIcon size={16} weight="regular" aria-hidden="true" />;
  }
  if (state === "active") {
    return (
      <>
        <span className="progress-step__spinner" aria-hidden="true">
          <CircleNotchIcon size={16} weight="regular" aria-hidden="true" />
        </span>
        <span className="progress-step__static-active" aria-hidden="true">
          <CircleHalfIcon size={16} weight="regular" aria-hidden="true" />
        </span>
      </>
    );
  }
  if (state === "failed") {
    return <WarningCircleIcon size={16} weight="regular" aria-hidden="true" />;
  }
  if (state === "unavailable") {
    return <MinusCircleIcon size={16} weight="regular" aria-hidden="true" />;
  }
  return <CircleIcon size={16} weight="regular" aria-hidden="true" />;
}

/** Connected vertical lifecycle steps derived from persisted job status. */
export function StageList({ stages }: { stages: readonly StageView[] }) {
  return (
    <ol className="progress__steps" aria-label={copy.progress.lifecycleLabel}>
      {stages.map((stage, index) => {
        const isLast = index === stages.length - 1;
        const showContext = stage.state === "active" || stage.state === "unavailable";
        return (
          <li
            key={stage.key}
            className="progress-step"
            data-state={stage.state}
            aria-current={stage.state === "active" ? "step" : undefined}
          >
            <span className="progress-step__rail" aria-hidden="true">
              <span className="progress-step__icon">
                <StageIcon state={stage.state} />
              </span>
              {isLast ? null : <span className="progress-step__connector" />}
            </span>
            <div className="progress-step__body">
              <p className="progress-step__label">{stage.label}</p>
              {showContext && stage.description ? (
                <p className="progress-step__description">{stage.description}</p>
              ) : null}
              {stage.state === "active" && stage.facts?.length ? (
                <dl className="progress-step__facts" aria-label={stage.factsLabel}>
                  {stage.facts.map((fact) => (
                    <div key={fact.label} className="progress-step__fact">
                      <dt>{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

import {
  CheckCircleIcon,
  CircleIcon,
  CircleNotchIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import type { StageView } from "~/features/scrape/types/progress";

const STATE_ICONS = {
  done: CheckCircleIcon,
  active: CircleNotchIcon,
  pending: CircleIcon,
  failed: WarningCircleIcon,
} as const;

/** Steps come from the real persisted status; the spinner only marks actual work. */
export function StageList({ stages }: { stages: readonly StageView[] }) {
  return (
    <ol className="stage-list">
      {stages.map((stage) => {
        const Icon = STATE_ICONS[stage.state];
        return (
          <li key={stage.status} className={`stage stage--${stage.state}`}>
            <Icon
              size={16}
              weight={stage.state === "active" ? "bold" : "regular"}
              aria-hidden="true"
              className={stage.state === "active" ? "stage__icon spin" : "stage__icon"}
            />
            <div>
              <p className="stage__label">{stage.label}</p>
              <p className="stage__description">{stage.description}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

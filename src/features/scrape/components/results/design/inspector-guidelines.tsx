import { CheckIcon, XIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { InspectorGuideline } from "~/features/scrape/utils/design/md-inspector";

export function GuidelineList({
  rules,
  tone,
}: {
  rules: InspectorGuideline[];
  tone: "do" | "dont";
}) {
  return (
    <ul className="design-guideline-list">
      {rules.map((rule) => (
        <li key={rule.rule} className="design-guideline">
          {tone === "do" ? (
            <CheckIcon
              size={15}
              weight="bold"
              className="design-guideline__icon"
              aria-hidden="true"
            />
          ) : (
            <XIcon size={15} weight="bold" className="design-guideline__icon" aria-hidden="true" />
          )}
          <span className="design-guideline__body">
            <span className="design-guideline__rule">{rule.rule}</span>
            {rule.evidence ? (
              <span className="design-guideline__evidence">{rule.evidence}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function LimitationList({ limitations }: { limitations: string[] }) {
  if (limitations.length === 0) {
    return <p className="design-inspector__description">{copy.designResult.limitations.empty}</p>;
  }
  return (
    <ul className="design-limitation-list">
      {limitations.map((limitation) => (
        <li key={limitation} className="design-limitation">
          {limitation}
        </li>
      ))}
    </ul>
  );
}

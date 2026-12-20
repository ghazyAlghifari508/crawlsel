import { CaretDownIcon } from "@phosphor-icons/react";
import { useId } from "react";
import { copy } from "~/config/copy";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import type {
  AdvancedParameterGroup,
  AnySettings,
  NumericParameterSpec,
  ToggleParameterSpec,
} from "~/features/scrape/types/parameter-spec";
import { URL_FILTER_SPEC } from "~/features/scrape/types/parameter-spec";
import { ParameterGroup } from "./parameter-group";

/**
 * Controlled disclosure: a real button with aria-expanded and a rotating
 * chevron instead of a native details element.
 */
export function AdvancedPanel({
  open,
  onToggle,
  groups,
  settings,
  issues,
  urlRegex,
  onUrlRegexChange,
  onNumberChange,
  onToggleChange,
  onSelectChange,
  onReset,
}: {
  open: boolean;
  onToggle: () => void;
  groups: ReadonlyArray<AdvancedParameterGroup>;
  settings: AnySettings;
  issues: Record<string, string>;
  urlRegex: string;
  onUrlRegexChange: (value: string) => void;
  onNumberChange: (key: NumericParameterSpec["key"], displayValue: number) => void;
  onToggleChange: (key: ToggleParameterSpec["key"], value: boolean) => void;
  onSelectChange: (key: string, value: string) => void;
  onReset: () => void;
}) {
  const panelId = useId();
  return (
    <div className="advanced-panel">
      <h2 className="advanced-panel__heading">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="advanced-panel__trigger"
        >
          <span>{copy.workspace.form.advanced}</span>
          <CaretDownIcon
            size={16}
            weight="bold"
            aria-hidden="true"
            className={
              open
                ? "advanced-panel__chevron advanced-panel__chevron--open"
                : "advanced-panel__chevron"
            }
          />
        </button>
      </h2>
      {open ? (
        <div id={panelId} className="advanced-panel__body">
          {groups.map((group) => (
            <ParameterGroup
              key={group.key}
              group={group}
              settings={settings}
              issues={issues}
              onNumberChange={onNumberChange}
              onToggleChange={onToggleChange}
              onSelectChange={onSelectChange}
            />
          ))}
          {groups.some((group) => group.key === "scope") ? (
            <label className="field-group">
              <span className="field-label">{URL_FILTER_SPEC.label}</span>
              <input
                className="field field--mono"
                value={urlRegex}
                maxLength={SCRAPE_LIMITS.regexChars}
                onChange={(event) => onUrlRegexChange(event.currentTarget.value)}
              />
              <span className="field-helper">{URL_FILTER_SPEC.helper}</span>
            </label>
          ) : null}
          <div className="advanced-panel__footer">
            <button type="button" className="button-ghost" onClick={onReset}>
              {copy.workspace.form.reset}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import { CaretDownIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type AdvancedParameterGroup,
  type AnySettings,
  type NumericParameterSpec,
  type ToggleParameterSpec,
  URL_FILTER_SPEC,
} from "~/features/scrape/types/parameter-spec";
import { ParameterGroup } from "./parameter-group";

interface AdvancedPanelTriggerProps {
  open: boolean;
  onToggle: () => void;
  controlsId: string;
  disabled?: boolean;
}

/**
 * Bottom-row disclosure trigger. It stays next to the primary action while the
 * expanded settings render inside the composer above this row.
 */
export function AdvancedPanelTrigger({
  open,
  onToggle,
  controlsId,
  disabled = false,
}: AdvancedPanelTriggerProps) {
  return (
    <h2 className="advanced-panel__heading">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={controlsId}
        disabled={disabled}
        className="advanced-panel__trigger"
      >
        <SlidersHorizontalIcon size={15} weight="regular" aria-hidden="true" />
        <span>{copy.workspace.form.advanced}</span>
        <CaretDownIcon
          size={14}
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
  );
}

interface AdvancedPanelBodyProps {
  id: string;
  groups: ReadonlyArray<AdvancedParameterGroup>;
  settings: AnySettings;
  issues: Record<string, string>;
  urlRegex: string;
  onUrlRegexChange: (value: string) => void;
  onNumberChange: (key: NumericParameterSpec["key"], displayValue: number) => void;
  onToggleChange: (key: ToggleParameterSpec["key"], value: boolean) => void;
  onSelectChange: (key: string, value: string) => void;
  onReset: () => void;
}

/** Inline mode-specific settings; mounted only while the disclosure is open. */
export function AdvancedPanelBody({
  id,
  groups,
  settings,
  issues,
  urlRegex,
  onUrlRegexChange,
  onNumberChange,
  onToggleChange,
  onSelectChange,
  onReset,
}: AdvancedPanelBodyProps) {
  return (
    <div id={id} className="advanced-panel__body">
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
  );
}

import type {
  AdvancedParameterGroup,
  AnySettings,
  NumericParameterSpec,
  ToggleParameterSpec,
} from "~/features/scrape/types/parameter-spec";
import {
  fromDisplayValue,
  readNumericSetting,
  readToggleSetting,
  toDisplayValue,
} from "~/features/scrape/types/parameter-spec";

export function ParameterGroup({
  group,
  settings,
  issues,
  onNumberChange,
  onToggleChange,
  onSelectChange,
}: {
  group: AdvancedParameterGroup;
  settings: AnySettings;
  issues: Record<string, string>;
  onNumberChange: (key: NumericParameterSpec["key"], displayValue: number) => void;
  onToggleChange: (key: ToggleParameterSpec["key"], value: boolean) => void;
  onSelectChange: (key: string, value: string) => void;
}) {
  return (
    <fieldset className="parameter-group">
      <legend className="parameter-group__title">{group.title}</legend>
      <p className="parameter-group__description">{group.description}</p>
      <div className="parameter-group__grid">
        {group.selects.map((spec) => (
          <label key={spec.key} className="field-group">
            <span className="field-label">{spec.label}</span>
            <select
              className="field"
              value={String(settings[spec.key] ?? "")}
              onChange={(event) => onSelectChange(spec.key, event.currentTarget.value)}
            >
              {spec.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="field-helper">{spec.helper}</span>
          </label>
        ))}
        {group.numbers.map((spec) => {
          const value = toDisplayValue(spec, readNumericSetting(settings, spec.key));
          const error = issues[spec.key];
          return (
            <label key={spec.key} className="field-group">
              <span className="field-label">
                {spec.label} <span className="field-unit">({spec.unit})</span>
              </span>
              <input
                className="field"
                type="number"
                inputMode="numeric"
                min={spec.min}
                max={spec.max}
                step={1}
                value={Number.isFinite(value) ? value : ""}
                aria-invalid={Boolean(error)}
                onChange={(event) =>
                  onNumberChange(
                    spec.key,
                    fromDisplayValue(spec, event.currentTarget.valueAsNumber),
                  )
                }
              />
              <span className="field-helper">{spec.helper}</span>
              {error ? (
                <span className="field-error" role="alert">
                  {error}
                </span>
              ) : null}
            </label>
          );
        })}
        {group.toggles.map((spec) => (
          <label key={spec.key} className="toggle-field">
            <span>
              <span className="field-label">{spec.label}</span>
              <span className="field-helper">{spec.helper}</span>
            </span>
            <input
              type="checkbox"
              checked={readToggleSetting(settings, spec.key)}
              onChange={(event) => onToggleChange(spec.key, event.currentTarget.checked)}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

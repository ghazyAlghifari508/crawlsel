import { CopyValueButton } from "~/components/ui/copy-value-button";
import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import { colorPaint, groupColors } from "../presentation-utils";

/**
 * Authored color documentation. Swatches use the exact authored value with a
 * checkerboard underneath so alpha and modern color spaces preview honestly.
 */
export function DetailColorsSection({
  colors,
}: {
  colors: NonNullable<TemplateDesignPresentation["colors"]>;
}) {
  const labels = templatesCopy.detail;
  const groups = groupColors(colors.entries, colors.groups);
  if (groups.length === 0) return null;

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-colors-heading">
      <h2 id="tpl-colors-heading" className="tpl-doc-section__title">
        {labels.colors}
      </h2>
      <div className="tpl-doc-section__body">
        {groups.map((group) => (
          <div key={group.key} className="tpl-doc-subgroup">
            {group.label ? <h3 className="tpl-doc-subgroup__title">{group.label}</h3> : null}
            <ul className="tpl-colors">
              {group.entries.map((entry) => {
                const paint = colorPaint(entry.authoredValue);
                const usage = entry.usage ?? entry.role;
                return (
                  <li key={entry.id} className="tpl-color">
                    <span className="tpl-color__swatch" aria-hidden="true">
                      <span className="tpl-color__checker">
                        {paint ? <span className="tpl-color__paint" style={paint} /> : null}
                      </span>
                    </span>
                    <span className="tpl-color__name">{entry.name}</span>
                    <span className="tpl-color__value-row">
                      <code className="tpl-color__value">{entry.authoredValue}</code>
                      <CopyValueButton
                        value={entry.authoredValue}
                        label={labels.copyTokenValue(entry.authoredValue)}
                      />
                    </span>
                    {usage ? <span className="tpl-color__usage">{usage}</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

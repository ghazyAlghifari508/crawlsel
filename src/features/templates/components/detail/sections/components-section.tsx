import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import {
  anatomyRows,
  componentPropertyGroups,
  componentSpecimenStyle,
  variantPropertyEntries,
} from "../component-utils";

type Component = NonNullable<TemplateDesignPresentation["components"]>[number];

function ComponentSpecimen({ component, label }: { component: Component; label: string }) {
  const style = componentSpecimenStyle(component);
  if (Object.keys(style).length === 0) return null;
  return (
    <div className="tpl-component__stage">
      <span className="tpl-component__specimen" style={style}>
        {label}
      </span>
    </div>
  );
}

function ComponentCard({ component }: { component: Component }) {
  const labels = templatesCopy.detail;
  const anatomy = anatomyRows(component);
  const properties = componentPropertyGroups(component);
  const variants = component.variants ?? [];
  const states = component.states ?? [];
  const usage = component.usageGuidance ?? [];
  const examples = component.examples ?? [];
  const hasSpecimen = Object.keys(componentSpecimenStyle(component)).length > 0;

  return (
    <article className="tpl-component">
      <header className="tpl-component__head">
        <h3 className="tpl-component__name">{component.name}</h3>
        {component.visualRole ? (
          <span className="tpl-component__role">{component.visualRole}</span>
        ) : null}
        {component.description ? (
          <p className="tpl-component__description">{component.description}</p>
        ) : null}
      </header>

      {hasSpecimen ? <ComponentSpecimen component={component} label={component.name} /> : null}

      {anatomy.length > 0 ? (
        <div className="tpl-component__block">
          <h4 className="tpl-component__label">{labels.anatomy}</h4>
          <ul className="tpl-anatomy">
            {anatomy.map((part) => (
              <li
                key={part.id}
                className="tpl-anatomy__item"
                style={part.depth > 0 ? { paddingLeft: `${part.depth * 16}px` } : undefined}
              >
                <span className="tpl-anatomy__name">{part.name}</span>
                <span className="tpl-anatomy__role">{part.role}</span>
                {part.description ? (
                  <span className="tpl-anatomy__description">{part.description}</span>
                ) : null}
                {part.properties.length > 0 ? (
                  <span className="tpl-anatomy__properties">
                    {part.properties.map(([key, value]) => `${key}: ${value}`).join("; ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {properties.length > 0 ? (
        <div className="tpl-component__block">
          <h4 className="tpl-component__label">{labels.properties}</h4>
          <div className="tpl-props">
            {properties.map((group) => (
              <dl key={group.key} className="tpl-props__group">
                <dt className="tpl-props__group-title">{group.label}</dt>
                {group.entries.map(([key, value]) => (
                  <div key={`${group.key}-${key}`} className="tpl-props__row">
                    <dt className="tpl-props__key">{key}</dt>
                    <dd className="tpl-props__value">{value}</dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
        </div>
      ) : null}

      {variants.length > 0 ? (
        <div className="tpl-component__block">
          <h4 className="tpl-component__label">{labels.variants}</h4>
          <ul className="tpl-variants">
            {variants.map((variant) => {
              const style = componentSpecimenStyle(component, variant);
              const props = variantPropertyEntries(variant);
              return (
                <li key={variant.name} className="tpl-variant">
                  {Object.keys(style).length > 0 ? (
                    <div className="tpl-variant__stage">
                      <span className="tpl-variant__specimen" style={style}>
                        {variant.name}
                      </span>
                    </div>
                  ) : null}
                  <span className="tpl-variant__name">{variant.name}</span>
                  <span className="tpl-variant__kind">{variant.kind}</span>
                  {variant.description ? (
                    <span className="tpl-variant__description">{variant.description}</span>
                  ) : null}
                  {props.length > 0 ? (
                    <span className="tpl-variant__props">
                      {props.map(([key, value]) => `${key}: ${value}`).join("; ")}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {states.length > 0 ? (
        <div className="tpl-component__block">
          <h4 className="tpl-component__label">{labels.states}</h4>
          <ul className="tpl-states">
            {states.map((state) => (
              <li key={state.state} className="tpl-state">
                <span className="tpl-state__name">{state.state}</span>
                {state.description ? (
                  <span className="tpl-state__description">{state.description}</span>
                ) : null}
                {state.properties ? (
                  <span className="tpl-state__props">
                    {Object.entries(state.properties)
                      .map(([key, value]) => `${key}: ${value}`)
                      .join("; ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {usage.length > 0 ? (
        <div className="tpl-component__block">
          <h4 className="tpl-component__label">{labels.usage}</h4>
          <ul className="tpl-component__guidance">
            {usage.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {examples.length > 0 ? (
        <div className="tpl-component__block">
          <h4 className="tpl-component__label">Examples</h4>
          <div className="tpl-examples">
            {examples.map((example) => (
              <figure
                key={`${example.language}-${example.label ?? ""}-${example.code.slice(0, 64)}`}
                className="tpl-example"
              >
                <figcaption className="tpl-example__caption">
                  {[example.label, example.language].filter(Boolean).join(" · ")}
                </figcaption>
                <pre className="tpl-example__code">
                  <code>{example.code}</code>
                </pre>
              </figure>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Generalized component documentation for arbitrary documented families. */
export function DetailComponentsSection({
  components,
}: {
  components: NonNullable<TemplateDesignPresentation["components"]>;
}) {
  const labels = templatesCopy.detail;
  if (components.length === 0) return null;

  const families: { key: string; label: string | null; items: Component[] }[] = [];
  for (const component of components) {
    const family = component.family?.trim() || null;
    const existing = family ? families.find((item) => item.label === family) : undefined;
    if (existing) {
      existing.items.push(component);
    } else {
      families.push({
        key: `${family ?? "none"}-${component.id}`,
        label: family,
        items: [component],
      });
    }
  }

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-components-heading">
      <h2 id="tpl-components-heading" className="tpl-doc-section__title">
        {labels.components}
      </h2>
      <div className="tpl-doc-section__body">
        {families.map((family) => (
          <div key={family.key} className="tpl-doc-subgroup">
            {family.label ? <h3 className="tpl-doc-subgroup__title">{family.label}</h3> : null}
            <div className="tpl-components">
              {family.items.map((component) => (
                <ComponentCard key={component.id} component={component} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

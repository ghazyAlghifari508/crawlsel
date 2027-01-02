import { CheckIcon, XIcon } from "@phosphor-icons/react";
import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import { layoutDisplayValue, layoutWidthSpecimen, motionDurationMs } from "../presentation-utils";

type LayoutItem = NonNullable<TemplateDesignPresentation["layout"]>[number];
type Motion = NonNullable<TemplateDesignPresentation["motion"]>;
type Responsive = NonNullable<TemplateDesignPresentation["responsive"]>;
type Guidelines = NonNullable<TemplateDesignPresentation["guidelines"]>;
type Implementation = NonNullable<TemplateDesignPresentation["implementationGuidance"]>;

function LayoutItemRow({ item }: { item: LayoutItem }) {
  const labels = templatesCopy.detail;
  const display = layoutDisplayValue(item);
  const width = layoutWidthSpecimen(item);
  return (
    <li className="tpl-layout__item">
      <div className="tpl-layout__head">
        <span className="tpl-layout__name">{item.name}</span>
        <span className="tpl-layout__kind">{item.kind}</span>
        <span className="tpl-layout__scope">
          {item.scope === "example" ? labels.exampleLabel : labels.reusableLabel}
        </span>
      </div>
      {width ? (
        <div className="tpl-layout__track" aria-hidden="true">
          <span className="tpl-layout__bar" style={{ width: `min(${width}, 100%)` }} />
        </div>
      ) : null}
      {display ? <code className="tpl-layout__value">{display}</code> : null}
      {item.description ? <p className="tpl-layout__description">{item.description}</p> : null}
    </li>
  );
}

/** Authored layout, iconography, imagery, and decorative guidance. */
export function DetailLayoutSection({
  layout,
  artDirection,
}: {
  layout: TemplateDesignPresentation["layout"];
  artDirection: TemplateDesignPresentation["artDirection"];
}) {
  const labels = templatesCopy.detail;
  const layoutItems = layout ?? [];
  const hasArt = Boolean(
    artDirection &&
      (artDirection.iconography.length > 0 ||
        artDirection.imagery.length > 0 ||
        (artDirection.decorative?.length ?? 0) > 0),
  );
  if (layoutItems.length === 0 && !hasArt) return null;

  const reusable = layoutItems.filter((item) => item.scope === "reusable");
  const examples = layoutItems.filter((item) => item.scope === "example");

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-layout-heading">
      <h2 id="tpl-layout-heading" className="tpl-doc-section__title">
        {labels.layout}
      </h2>
      <div className="tpl-doc-section__body">
        {reusable.length > 0 ? (
          <ul className="tpl-layout">
            {reusable.map((item) => (
              <LayoutItemRow key={`${item.kind}-${item.name}`} item={item} />
            ))}
          </ul>
        ) : null}
        {examples.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.exampleLabel}</h3>
            <ul className="tpl-layout">
              {examples.map((item) => (
                <LayoutItemRow key={`${item.kind}-${item.name}`} item={item} />
              ))}
            </ul>
          </div>
        ) : null}

        {artDirection && artDirection.iconography.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.aspectIconography}</h3>
            <ul className="tpl-art-list">
              {artDirection.iconography.map((entry) => (
                <li key={`${entry.aspect}-${entry.description}`}>
                  <span className="tpl-art-list__aspect">{entry.aspect}</span>
                  <span>{entry.description}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {artDirection && artDirection.imagery.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.aspectImagery}</h3>
            <ul className="tpl-art-list">
              {artDirection.imagery.map((entry) => (
                <li key={`${entry.aspect}-${entry.description}`}>
                  <span className="tpl-art-list__aspect">{entry.aspect}</span>
                  <span>{entry.description}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {artDirection && (artDirection.decorative?.length ?? 0) > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.aspectDecorative}</h3>
            <ul className="tpl-art-list">
              {(artDirection.decorative ?? []).map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Motion tokens, responsive breakpoints, and authored adaptation guidance. */
export function DetailMotionResponsiveSection({
  motion,
  responsive,
}: {
  motion: Motion | undefined;
  responsive: Responsive | undefined;
}) {
  const labels = templatesCopy.detail;
  const motionTokens = motion?.tokens ?? [];
  const motionGuidance = motion?.guidance ?? [];
  const breakpoints = responsive?.breakpoints ?? [];
  const responsiveGuidance = responsive?.guidance ?? [];
  if (
    motionTokens.length === 0 &&
    motionGuidance.length === 0 &&
    breakpoints.length === 0 &&
    responsiveGuidance.length === 0
  ) {
    return null;
  }

  const durations = motionTokens
    .map((token) => motionDurationMs(token))
    .filter((value): value is number => value !== null);
  const maxDuration = durations.length > 0 ? Math.max(...durations) : 0;

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-motion-heading">
      <h2 id="tpl-motion-heading" className="tpl-doc-section__title">
        Motion &amp; responsive
      </h2>
      <div className="tpl-doc-section__body">
        {motionTokens.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.motion}</h3>
            <ul className="tpl-motion">
              {motionTokens.map((token) => {
                const duration = motionDurationMs(token);
                const pct =
                  duration !== null && maxDuration > 0
                    ? Math.max(2, Math.min(100, (duration / maxDuration) * 100))
                    : null;
                return (
                  <li key={token.id} className="tpl-motion__row">
                    <div className="tpl-motion__label">
                      <span className="tpl-motion__name">{token.name}</span>
                      <span className="tpl-motion__meta">
                        {[
                          token.kind,
                          token.property,
                          token.isRecommendation ? "recommendation" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    {pct !== null ? (
                      <div className="tpl-motion__track" aria-hidden="true">
                        <span className="tpl-motion__bar" style={{ width: `${pct}%` }} />
                      </div>
                    ) : (
                      <span />
                    )}
                    <code className="tpl-motion__value">{token.authoredValue}</code>
                    {token.usage ? <span className="tpl-motion__usage">{token.usage}</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {motionGuidance.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">Interaction behavior</h3>
            <ul className="tpl-art-list">
              {motionGuidance.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {breakpoints.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.responsive}</h3>
            <ul className="tpl-breakpoints">
              {breakpoints.map((entry) => (
                <li key={`${entry.name}-${entry.authoredValue}`} className="tpl-breakpoint">
                  <span className="tpl-breakpoint__name">{entry.name}</span>
                  <code className="tpl-breakpoint__value">{entry.authoredValue}</code>
                  {entry.usage ? (
                    <span className="tpl-breakpoint__usage">{entry.usage}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {responsiveGuidance.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">Adaptation guidance</h3>
            <ul className="tpl-art-list">
              {responsiveGuidance.map((entry) => (
                <li key={`${entry.category}-${entry.text}`}>
                  <span className="tpl-art-list__aspect">
                    {entry.category}
                    {entry.isRecommendation ? " · recommendation" : ""}
                  </span>
                  <span>{entry.text}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

const GUIDELINE_ORDER = ["do", "dont", "principle", "accessibility", "note", "constraint"] as const;

const GUIDELINE_LABELS: Record<(typeof GUIDELINE_ORDER)[number], string> = {
  do: templatesCopy.detail.guidelinesDo,
  dont: templatesCopy.detail.guidelinesDont,
  principle: templatesCopy.detail.guidelinesPrinciple,
  accessibility: templatesCopy.detail.guidelinesAccessibility,
  note: templatesCopy.detail.guidelinesNote,
  constraint: templatesCopy.detail.guidelinesConstraint,
};

/** Authored do/don't guidance and implementation notes, in source order. */
export function DetailGuidelinesSection({
  guidelines,
  implementationGuidance,
}: {
  guidelines: Guidelines | undefined;
  implementationGuidance: Implementation | undefined;
}) {
  const labels = templatesCopy.detail;
  const items = guidelines ?? [];
  const implementation = implementationGuidance ?? [];
  if (items.length === 0 && implementation.length === 0) return null;

  const groups = GUIDELINE_ORDER.map((kind) => ({
    kind,
    label: GUIDELINE_LABELS[kind],
    entries: items.filter((item) => item.kind === kind),
  })).filter((group) => group.entries.length > 0);

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-guidelines-heading">
      <h2 id="tpl-guidelines-heading" className="tpl-doc-section__title">
        Design guidelines
      </h2>
      <div className="tpl-doc-section__body">
        {groups.map((group) => (
          <div key={group.kind} className="tpl-guidelines">
            <h3 className="tpl-guidelines__title">
              {group.kind === "do" ? (
                <CheckIcon size={14} weight="bold" aria-hidden="true" />
              ) : group.kind === "dont" ? (
                <XIcon size={14} weight="bold" aria-hidden="true" />
              ) : null}
              <span>{group.label}</span>
            </h3>
            <ul className="tpl-guidelines__list">
              {group.entries.map((entry) => (
                <li key={`${entry.kind}-${entry.text}`}>
                  <span>{entry.text}</span>
                  {entry.context ? (
                    <span className="tpl-guidelines__context">{entry.context}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}

        {implementation.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.implementation}</h3>
            <ul className="tpl-implementation">
              {implementation.map((entry) => (
                <li
                  key={`${entry.category}-${entry.title ?? ""}-${entry.summary?.slice(0, 64) ?? ""}`}
                  className="tpl-implementation__item"
                >
                  <div className="tpl-implementation__head">
                    {entry.title ? (
                      <span className="tpl-implementation__title">{entry.title}</span>
                    ) : null}
                    <span className="tpl-implementation__category">{entry.category}</span>
                  </div>
                  {entry.summary ? <p>{entry.summary}</p> : null}
                  {entry.examples && entry.examples.length > 0 ? (
                    <details className="tpl-implementation__examples">
                      <summary>Examples ({entry.examples.length})</summary>
                      {entry.examples.map((example) => (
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
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

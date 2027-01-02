import { useState } from "react";
import { CopyValueButton } from "~/components/ui/copy-value-button";
import { copy } from "~/config/copy";
import type { ModelRadiusToken, ModelSpacingToken } from "~/features/scrape/types/design-model";
import { clampedShapeRadius } from "~/features/scrape/utils/design/implementation-tokens";
import { radiusShapeLabel } from "~/features/scrape/utils/design/radius-geometry";
import { isSafeRadius, parseSinglePx } from "~/lib/css-safety";
import { groupSpacing, TOKEN_PREVIEW_LIMIT, type TokenSpacingGroup } from "./token-data";

const SPACING_GROUP_LABELS: Record<TokenSpacingGroup["property"], string> = {
  padding: copy.designResult.spacing.padding,
  gap: copy.designResult.spacing.gap,
  margin: copy.designResult.spacing.margin,
  "max-width": copy.designResult.spacing.maxWidth,
};

function SpacingGroupBlock({ group }: { group: TokenSpacingGroup }) {
  const [expanded, setExpanded] = useState(false);
  const labels = copy.designResult;
  const hiddenCount = Math.max(0, group.tokens.length - TOKEN_PREVIEW_LIMIT);
  const visible = expanded ? group.tokens : group.tokens.slice(0, TOKEN_PREVIEW_LIMIT);
  const scaleMax = group.maxPx > 0 ? Math.max(group.maxPx, 1) : 1;

  return (
    <div className="token-subgroup">
      <h3 className="token-subgroup__title">{SPACING_GROUP_LABELS[group.property]}</h3>
      <div className="token-spacing-list">
        {visible.map((token) => {
          const px = parseSinglePx(token.value);
          const isZero = px === 0;
          const isScalarPositive = Number.isFinite(px) && px > 0;
          const widthPct = isScalarPositive ? Math.max(2, Math.min(100, (px / scaleMax) * 100)) : 0;
          const meta = [
            token.frequency > 0 ? labels.elementsCount(token.frequency) : null,
            token.roles.length > 0 ? token.roles.join(", ") : null,
          ].filter((part): part is string => Boolean(part));

          return (
            <div key={`${token.property}-${token.value}`} className="token-spacing-row">
              <div className="token-spacing-row__value-col">
                <code className="token-spacing-row__value">{token.value}</code>
                <span className="token-spacing-row__meta">
                  {meta.join(labels.contextSeparator)}
                </span>
              </div>
              <div className="token-spacing-row__ruler">
                {isZero ? (
                  <span
                    role="img"
                    className="token-spacing-row__zero"
                    aria-label={labels.spacing.zeroSpacing}
                  >
                    0
                  </span>
                ) : isScalarPositive ? (
                  <span
                    className="token-spacing-row__bar"
                    style={{ width: `${widthPct}%` }}
                    role="img"
                    aria-label={`${token.property} ${token.value}`}
                  />
                ) : (
                  <span className="token-spacing-row__shorthand">
                    {labels.spacing.shorthandNote}
                  </span>
                )}
              </div>
              <CopyValueButton value={token.value} />
            </div>
          );
        })}
      </div>
      {hiddenCount > 0 ? (
        <button
          type="button"
          className="token-expand-btn"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? labels.showLess : labels.showMore(hiddenCount)}
        </button>
      ) : null}
    </div>
  );
}

export function SpacingSection({
  spacing,
  baseUnitPx,
}: {
  spacing: readonly ModelSpacingToken[];
  baseUnitPx: number;
}) {
  if (spacing.length === 0) return null;
  const groups = groupSpacing(spacing);
  if (groups.length === 0) return null;
  const labels = copy.designResult;

  return (
    <section className="token-section" aria-labelledby="tokens-spacing-heading">
      <header className="token-section__head">
        <h2 id="tokens-spacing-heading" className="token-section__title">
          {labels.tokensSections.spacing}
        </h2>
        <p className="token-section__description">
          {labels.spacing.description}
          {Number.isFinite(baseUnitPx) && baseUnitPx > 0
            ? ` ${labels.spacing.baseUnitPrefix}${baseUnitPx}px${labels.spacing.baseUnitSuffix}.`
            : ""}
        </p>
      </header>
      <div className="token-section__body">
        {groups.map((group) => (
          <SpacingGroupBlock key={group.property} group={group} />
        ))}
      </div>
    </section>
  );
}

export function RadiusSection({
  radii,
  canonical = false,
}: {
  radii: readonly ModelRadiusToken[];
  canonical?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (radii.length === 0) return null;
  const labels = copy.designResult;
  const hiddenCount = Math.max(0, radii.length - TOKEN_PREVIEW_LIMIT);
  const visible = expanded ? radii : radii.slice(0, TOKEN_PREVIEW_LIMIT);

  return (
    <section className="token-section" aria-labelledby="tokens-radii-heading">
      <header className="token-section__head">
        <h2 id="tokens-radii-heading" className="token-section__title">
          {labels.tokensSections.radii}
        </h2>
        <p className="token-section__description">{labels.radii.description}</p>
      </header>
      <div className="token-section__body">
        <div className="token-radius-grid">
          {visible.map((token) => {
            const shapeLabel = radiusShapeLabel(token);
            const clamped = canonical && clampedShapeRadius(token.value, token.shape);
            const previewRadius =
              token.shape === "circle" || token.shape === "ellipse"
                ? "50%"
                : token.pill
                  ? "9999px"
                  : isSafeRadius(token.value)
                    ? token.value
                    : undefined;
            const meta = [
              shapeLabel,
              token.frequency > 0 ? labels.elementsCount(token.frequency) : null,
              token.roles.length > 0 ? token.roles.join(", ") : null,
            ].filter((part): part is string => Boolean(part));

            return (
              <div
                key={`${token.value}-${token.shape ?? (token.pill ? "pill" : "exact")}`}
                className="token-radius-item"
              >
                <div
                  className="token-radius-item__shape"
                  style={
                    previewRadius
                      ? {
                          borderRadius: previewRadius,
                          ...(token.shape === "circle" ? { aspectRatio: "1", width: "44px" } : {}),
                        }
                      : undefined
                  }
                  role="img"
                  aria-label={`${labels.tokensSections.radii} ${shapeLabel ?? token.value}`}
                />
                <div className="token-radius-item__body">
                  <div className="token-radius-item__value-row">
                    <code className="token-radius-item__value">{shapeLabel ?? token.value}</code>
                    {!clamped && <CopyValueButton value={token.value} />}
                  </div>
                  {shapeLabel && !clamped ? (
                    <code className="token-radius-item__raw">{token.value}</code>
                  ) : null}
                  <p className="token-radius-item__meta">{meta.join(labels.contextSeparator)}</p>
                </div>
              </div>
            );
          })}
        </div>
        {hiddenCount > 0 ? (
          <button
            type="button"
            className="token-expand-btn"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? labels.showLess : labels.showMore(hiddenCount)}
          </button>
        ) : null}
      </div>
    </section>
  );
}

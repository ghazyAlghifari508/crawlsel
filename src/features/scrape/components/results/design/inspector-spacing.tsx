import { copy } from "~/config/copy";
import type {
  InspectorRadiusToken,
  InspectorToken,
} from "~/features/scrape/utils/design/md-inspector";
import { isSafeLineHeight } from "./css-values";

export function SpacingRow({ token }: { token: InspectorToken }) {
  const px = token.value.trim().match(/^([\d.]+)px$/);
  const pxValue = px?.[1] !== undefined ? Number(px[1]) : null;
  const isZero = pxValue === 0;
  const width =
    pxValue !== null && Number.isFinite(pxValue) && !isZero
      ? Math.min(180, Math.max(12, pxValue))
      : null;
  return (
    <div className="design-spacing-row">
      <div className="design-spacing-row__meta">
        <p className="design-spacing-row__label" title={token.label}>
          {token.label}
        </p>
        <p className="design-spacing-row__value">
          {token.value}
          {token.frequency > 1 ? (
            <span>
              {token.frequency}
              {copy.designResult.spacing.elementsSuffix}
            </span>
          ) : null}
        </p>
        {token.context ? <p className="design-spacing-row__context">{token.context}</p> : null}
      </div>
      {isZero ? (
        <span
          role="img"
          aria-label={`${token.label} ${copy.designResult.spacing.zeroSpacing}`}
          title={copy.designResult.spacing.zeroSpacing}
          className="design-spacing-row__zero"
        >
          0
        </span>
      ) : width !== null && Number.isFinite(width) ? (
        <div
          role="img"
          aria-label={`${token.label} ${token.value}`}
          title={token.value}
          className="design-spacing-row__bar"
          style={{ width }}
        />
      ) : null}
    </div>
  );
}

export function RadiusRow({ token }: { token: InspectorRadiusToken }) {
  const normalized = token.value.trim().toLowerCase();
  const isPill =
    normalized.includes("full") ||
    normalized.includes("pill") ||
    normalized === "50%" ||
    token.pill;
  const previewRadius = isPill
    ? "999px"
    : Number.isFinite(token.valuePx)
      ? `${Math.min(24, token.valuePx)}px`
      : undefined;
  return (
    <div className="design-radius-row">
      <div className="design-spacing-row__meta">
        <p className="design-spacing-row__label" title={token.label}>
          {token.label}
        </p>
        <p className="design-spacing-row__value">
          {token.value}
          {token.frequency > 1 ? (
            <span>
              {token.frequency}
              {copy.designResult.spacing.elementsSuffix}
            </span>
          ) : null}
        </p>
        {token.context ? <p className="design-spacing-row__context">{token.context}</p> : null}
      </div>
      <div
        role="img"
        aria-label={`${token.label} ${token.value}`}
        title={token.value}
        className="design-radius-preview"
        style={
          previewRadius && isSafeLineHeight(previewRadius)
            ? { borderRadius: previewRadius }
            : undefined
        }
      />
    </div>
  );
}

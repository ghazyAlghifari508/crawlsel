import { WarningCircleIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type {
  InspectorTypeEntry,
  InspectorTypeface,
} from "~/features/scrape/utils/design/md-inspector";
import { firstCssLength } from "~/features/scrape/utils/design/md-parse-markdown";
import { specimenTextForRole } from "~/features/scrape/utils/design/normalize-typography";
import { isCssLength, isSafeFontFamily, isSafeLineHeight } from "./css-values";

// A display heading must read as a display heading. Capping the preview at a
// fixed size made a 64px style look identical to body copy, so the specimen is
// rendered at its measured size up to a shared ceiling; the measured value is
// still stated, so nothing is invented.
const SPECIMEN_MAX_PX = 48;

function specimenFontSize(sizePx: number): string | null {
  if (!Number.isFinite(sizePx) || sizePx <= 0) return null;
  const rendered = Math.min(sizePx, SPECIMEN_MAX_PX);
  return `${Number(rendered.toFixed(1))}px`;
}

function safeWeight(value: string): string | undefined {
  const normalized = value.trim();
  return /^\d{3}$|^(bold|normal|bolder|lighter)$/i.test(normalized) ? normalized : undefined;
}

export function TypeSpecimenRow({ entry }: { entry: InspectorTypeEntry }) {
  const style: React.CSSProperties = {};
  const size = firstCssLength(entry.size);
  const specimenSize = specimenFontSize(entry.sizePx);
  if (specimenSize) style.fontSize = specimenSize;
  else if (size && isCssLength(size)) style.fontSize = size;
  const weight = safeWeight(entry.weight);
  if (weight) style.fontWeight = weight;
  if (entry.lineHeight && isSafeLineHeight(entry.lineHeight)) style.lineHeight = entry.lineHeight;
  if (entry.family && isSafeFontFamily(entry.family)) style.fontFamily = entry.family;
  const meta = [
    entry.size,
    entry.weight ? `w${entry.weight}` : "",
    entry.lineHeight ? `lh ${entry.lineHeight}` : "",
    entry.letterSpacing ? `ls ${entry.letterSpacing}` : "",
  ]
    .filter((part) => part.length > 0)
    .join(copy.designResult.contextSeparator);
  const scaled = Number.isFinite(entry.sizePx) && entry.sizePx > SPECIMEN_MAX_PX;
  return (
    <div className="design-type-row">
      <div className="design-type-row__head">
        <span className="design-type-row__role">{entry.role}</span>
        <span className="design-type-row__meta">{meta}</span>
      </div>
      <p className="design-type-row__specimen" style={style}>
        {specimenTextForRole(entry.role)}
      </p>
      {scaled ? (
        <p className="design-type-row__note">
          {copy.designResult.typography.specimenClampedPrefix}
          {entry.size}.
        </p>
      ) : null}
    </div>
  );
}

export function TypefaceCard({ typeface }: { typeface: InspectorTypeface }) {
  const empty = copy.designResult.typography.emptyValue;
  const rows: [string, string][] = [
    [copy.designResult.typography.roles, typeface.roles.join(", ") || empty],
    [copy.designResult.typography.weights, typeface.weights.join(", ") || empty],
    [copy.designResult.typography.sizes, typeface.sizes.join(", ") || empty],
    [
      copy.designResult.typography.lineHeight,
      [...new Set(typeface.lineHeights)].join(", ") || empty,
    ],
    [
      copy.designResult.typography.letterSpacing,
      [...new Set(typeface.letterSpacings)].join(", ") || empty,
    ],
  ];
  const specimen = specimenTextForRole(typeface.roles[0] ?? "Body");
  return (
    <div className="design-typeface-card">
      <div className="design-typeface-card__head">
        <p className="design-typeface-card__family">{typeface.family}</p>
        <p className="design-typeface-card__status">
          {typeface.loadedEvidence
            ? copy.designResult.typography.fontResourceLoaded
            : copy.designResult.typography.unverifiedFont}
        </p>
      </div>
      <dl className="design-typeface-card__rows">
        {rows.map(([label, value]) => (
          <div key={label} className="design-typeface-card__row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p
        className="design-typeface-card__specimen"
        style={isSafeFontFamily(typeface.family) ? { fontFamily: typeface.stack } : undefined}
      >
        {specimen}
      </p>
      <p className="design-typeface-card__note">
        {typeface.loadedEvidence
          ? copy.designResult.typography.previewLoadedNote
          : copy.designResult.typography.previewNote}
      </p>
      <details className="design-typeface-card__details">
        <summary>{copy.designResult.typography.stackSummary}</summary>
        <p className="design-typeface-card__stack">{typeface.stack}</p>
        {typeface.uncertainty ? (
          <p className="design-typeface-card__uncertainty">
            <WarningCircleIcon size={12} weight="bold" aria-hidden="true" />
            {typeface.uncertainty}
          </p>
        ) : null}
      </details>
    </div>
  );
}

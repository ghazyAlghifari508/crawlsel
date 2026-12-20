import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { copyText } from "~/features/scrape/utils/design/file-actions";
import { isValidCssColor } from "~/features/scrape/utils/design/md-css";
import type { InspectorColorToken } from "~/features/scrape/utils/design/md-inspector";
import type { PaletteGroupKey as MeasuredPaletteGroup } from "~/features/scrape/utils/design/normalize-color";

type PaletteGroupKey = MeasuredPaletteGroup | "other";

export interface PaletteGroup {
  key: PaletteGroupKey;
  label: string;
  colors: InspectorColorToken[];
}

const GROUP_LABELS: Record<PaletteGroupKey, string> = {
  brand: copy.designResult.palette.brand,
  text: copy.designResult.palette.text,
  surface: copy.designResult.palette.surface,
  border: copy.designResult.palette.border,
  semantic: copy.designResult.palette.semantic,
  neutral: copy.designResult.palette.neutral,
  other: copy.designResult.palette.other,
};

const GROUP_ORDER: PaletteGroupKey[] = [
  "brand",
  "text",
  "surface",
  "border",
  "semantic",
  "neutral",
  "other",
];

// The inspector reads the palette section the model already derived from
// measured usage, so a colour that paints text is never filed under surfaces.
// An archived document carries no measured context and stays unclassified.
export function classifyPaletteGroup(color: InspectorColorToken): PaletteGroupKey {
  if (color.group) return color.group;
  if (color.roleClass === "brand" || color.roleClass === "accent") return "brand";
  if (color.roleClass === "semantic") return "semantic";
  if (color.roleClass === "neutral") return "neutral";
  return "other";
}

export function groupPaletteColors(colors: InspectorColorToken[]): PaletteGroup[] {
  const buckets = new Map<PaletteGroupKey, InspectorColorToken[]>();
  for (const color of colors) {
    const key = classifyPaletteGroup(color);
    const bucket = buckets.get(key) ?? [];
    bucket.push(color);
    buckets.set(key, bucket);
  }
  return GROUP_ORDER.filter((key) => buckets.has(key)).map((key) => ({
    key,
    label: GROUP_LABELS[key],
    colors: buckets.get(key) ?? [],
  }));
}

function PaletteColorCard({ color, featured }: { color: InspectorColorToken; featured: boolean }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => clearTimeout(copiedTimer.current ?? undefined);
  }, []);

  async function handleCopy() {
    const ok = await copyText(color.value);
    clearTimeout(copiedTimer.current ?? undefined);
    if (!ok) {
      setCopied(false);
      setCopyFailed(true);
      copiedTimer.current = setTimeout(() => setCopyFailed(false), 2000);
      return;
    }
    setCopyFailed(false);
    setCopied(true);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  const swatchStyle = isValidCssColor(color.value) ? { backgroundColor: color.value } : undefined;

  return (
    <div className={`design-color-card${featured ? " design-color-card--featured" : ""}`}>
      <div className="design-swatch-wrap">
        <div
          role="img"
          aria-label={`${copy.designResult.palette.swatchLabel} ${color.role} ${color.value}`}
          className="design-swatch"
          style={swatchStyle}
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`${copied ? copy.designResult.palette.colorCopied : copy.designResult.palette.copyColor} ${color.value}`}
          className="design-swatch__copy"
        >
          {copied ? (
            <CheckIcon size={14} weight="bold" aria-hidden="true" />
          ) : (
            <CopyIcon size={14} weight="regular" aria-hidden="true" />
          )}
        </button>
      </div>
      <p className="design-color-card__role">{color.role}</p>
      <p className="design-color-card__value">
        {color.value}
        {color.token ? <span className="design-color-card__token">{color.token}</span> : null}
      </p>
      {copyFailed ? (
        <p className="design-color-card__note">{copy.designResult.palette.copyFailed}</p>
      ) : null}
      {color.captures && color.captures > 1 ? (
        <p className="design-color-card__note">
          {color.captures}
          {copy.designResult.palette.capturedInSuffix}
        </p>
      ) : null}
      {color.rationale || color.frequency > 0 ? (
        <details className="design-color-card__details">
          <summary>
            {color.confidence}
            {color.frequency > 0
              ? `${copy.designResult.contextSeparator}${color.frequency}${copy.designResult.palette.elementsSuffix}`
              : ""}
            {`${copy.designResult.contextSeparator}${copy.designResult.palette.evidence}`}
          </summary>
          {color.rationale ? <p>{color.rationale}</p> : null}
        </details>
      ) : (
        <p className="design-color-card__note">{color.confidence}</p>
      )}
    </div>
  );
}

export function PaletteGroupSection({ group }: { group: PaletteGroup }) {
  const featured = group.key === "brand" && group.colors.length === 1;
  return (
    <section aria-label={group.label} className="design-palette__group">
      <h4 className="design-palette__group-title">{group.label}</h4>
      <div className="design-palette__grid">
        {group.colors.map((color) => (
          <PaletteColorCard
            key={`${color.role}-${color.value}`}
            color={color}
            featured={featured}
          />
        ))}
      </div>
    </section>
  );
}

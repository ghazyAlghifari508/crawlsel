import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { copyText } from "~/features/scrape/utils/design/file-actions";
import type { PaletteGroupKey } from "~/features/scrape/utils/design/normalize-color";
import { isSafeColor } from "./token-css";
import { groupMeasuredColors, TOKEN_PREVIEW_LIMIT, type TokenColorItem } from "./token-data";

const GROUP_LABELS: Record<PaletteGroupKey, string> = {
  text: copy.designResult.palette.text,
  surface: copy.designResult.palette.surface,
  border: copy.designResult.palette.border,
  brand: copy.designResult.palette.brand,
  semantic: copy.designResult.palette.semantic,
  neutral: copy.designResult.palette.neutral,
};

function ColorSpecimen({ item }: { item: TokenColorItem }) {
  const { token, captures } = item;
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

  async function handleCopy() {
    const ok = await copyText(token.value);
    clearTimeout(timer.current ?? undefined);
    setCopyState(ok ? "copied" : "failed");
    timer.current = setTimeout(() => setCopyState("idle"), 1800);
  }

  const paintStyle = isSafeColor(token.value) ? { backgroundColor: token.value } : undefined;
  const labels = copy.designResult;
  const ariaLabel =
    copyState === "copied"
      ? `${labels.palette.colorCopied} ${token.value}`
      : copyState === "failed"
        ? labels.copyValueFailed
        : `${labels.palette.copyColor} ${token.value}`;
  const usageParts = [
    token.role,
    token.representations?.some((color) => !color.inSrgbGamut) ? "Outside sRGB gamut" : null,
    token.confidence !== "observed" ? labels.confidenceLabel[token.confidence] : null,
  ].filter((part): part is string => Boolean(part));
  const metaParts = [
    token.frequency > 0 ? labels.elementsCount(token.frequency) : null,
    captures > 1 ? labels.capturesCount(captures) : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <div className="token-color">
      <button
        type="button"
        className="token-color__swatch"
        onClick={() => void handleCopy()}
        aria-label={ariaLabel}
        title={token.contexts?.length ? `${ariaLabel} · ${token.contexts.join(", ")}` : ariaLabel}
      >
        <span className="token-color__checker" aria-hidden="true">
          <span className="token-color__paint" style={paintStyle} />
        </span>
        <span className="token-color__badge" aria-hidden="true">
          {copyState === "copied" ? (
            <CheckIcon size={13} weight="bold" />
          ) : (
            <CopyIcon size={13} weight="regular" />
          )}
        </span>
      </button>
      <div className="token-color__body">
        <div className="token-color__value-row">
          <code className="token-color__value">{token.value}</code>
          {copyState === "failed" ? (
            <span className="token-inline-error" role="status">
              {labels.copyValueFailed}
            </span>
          ) : null}
        </div>
        {token.variableNames[0] ? (
          <code className="token-color__var">{token.variableNames[0]}</code>
        ) : null}
        <p className="token-color__meta">{usageParts.join(labels.contextSeparator)}</p>
        {metaParts.length > 0 ? (
          <p className="token-color__count">{metaParts.join(labels.contextSeparator)}</p>
        ) : null}
      </div>
    </div>
  );
}

function ColorGroupBlock({
  groupKey,
  colors,
}: {
  groupKey: PaletteGroupKey;
  colors: readonly TokenColorItem[];
}) {
  const [expanded, setExpanded] = useState(false);
  const hiddenCount = Math.max(0, colors.length - TOKEN_PREVIEW_LIMIT);
  const visible = expanded ? colors : colors.slice(0, TOKEN_PREVIEW_LIMIT);

  return (
    <div className="token-subgroup">
      <h3 className="token-subgroup__title">{GROUP_LABELS[groupKey]}</h3>
      <div className="token-color-grid">
        {visible.map((item) => (
          <ColorSpecimen
            key={`${item.token.group}-${item.token.role}-${item.token.value}`}
            item={item}
          />
        ))}
      </div>
      {hiddenCount > 0 ? (
        <button
          type="button"
          className="token-expand-btn"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? copy.designResult.showLess : copy.designResult.showMore(hiddenCount)}
        </button>
      ) : null}
    </div>
  );
}

export function ColorsSection({ colors }: { colors: readonly TokenColorItem[] }) {
  if (colors.length === 0) return null;
  const groups = groupMeasuredColors(colors);

  return (
    <section className="token-section" aria-labelledby="tokens-colors-heading">
      <header className="token-section__head">
        <h2 id="tokens-colors-heading" className="token-section__title">
          {copy.designResult.tokensSections.colors}
        </h2>
        <p className="token-section__description">{copy.designResult.palette.description}</p>
      </header>
      <div className="token-section__body">
        {groups.map((group) => (
          <ColorGroupBlock key={group.key} groupKey={group.key} colors={group.colors} />
        ))}
      </div>
    </section>
  );
}

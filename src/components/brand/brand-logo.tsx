import { publicConfig } from "~/config/public";
import {
  BRAND_MARK_COLORS,
  type BrandLogoVariant,
  brandMarkAspectRatio,
  selectBrandMarkGeometry,
} from "./brand-mark";

const WORDMARK_COLORS: Record<BrandLogoVariant, string> = {
  brand: "var(--color-fg)",
  "monochrome-light": BRAND_MARK_COLORS["monochrome-light"].center,
  "monochrome-dark": BRAND_MARK_COLORS["monochrome-dark"].center,
};

export interface BrandLogoProps {
  /** Rendered height of the Solid Carousel mark in pixels; width follows the artwork ratio. */
  size?: number;
  /** Show the Crawlsel wordmark beside the mark. */
  showWordmark?: boolean;
  /** Color treatment. Use `monochrome-light` on purple, `monochrome-dark` on light surfaces. */
  variant?: BrandLogoVariant;
  /** Accessible name for standalone use. Pass an empty string for a decorative mark. */
  label?: string;
  className?: string;
}

/**
 * Canonical Crawlsel brand lockup (UI-14): the Solid Carousel mark with an
 * optional Uncut Sans wordmark. Sizes up to 20px switch to the compact optical
 * geometry so the transparent gaps survive at icon sizes. The mark is
 * decorative whenever the wordmark or a surrounding label supplies the name.
 */
export function BrandLogo({
  size = 24,
  showWordmark = false,
  variant = "brand",
  label,
  className,
}: BrandLogoProps) {
  const geometry = selectBrandMarkGeometry(size);
  const colors = BRAND_MARK_COLORS[variant];
  const accessibleLabel = showWordmark ? undefined : (label ?? publicConfig.appName);
  const decorative = !accessibleLabel;
  const classes = ["brand-logo", `brand-logo--${variant}`, className].filter(Boolean).join(" ");

  return (
    <span
      className={classes}
      style={showWordmark ? { gap: `${Math.round(size / 3)}px` } : undefined}
    >
      <svg
        className="brand-logo__mark"
        width={Number((size * brandMarkAspectRatio(geometry)).toFixed(2))}
        height={size}
        viewBox={geometry.viewBox}
        fill="none"
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : accessibleLabel}
        aria-hidden={decorative ? true : undefined}
        focusable="false"
      >
        <path d={geometry.center} fill={colors.center} />
        <path d={geometry.left} fill={colors.support} />
        <path d={geometry.right} fill={colors.support} />
      </svg>
      {showWordmark ? (
        <span
          className="brand-logo__wordmark"
          style={{ fontSize: `${size * 0.75}px`, color: WORDMARK_COLORS[variant] }}
        >
          {publicConfig.appName}
        </span>
      ) : null}
    </span>
  );
}

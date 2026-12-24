import { publicConfig } from "~/config/public";

export interface BrandLogoProps {
  /** Rendered height of the page-carousel mark in pixels; width follows the artwork ratio. */
  size?: number;
  /** Show the Crawlsel wordmark beside the mark. */
  showWordmark?: boolean;
  /** Accessible name for icon-only use. The visible wordmark labels the mark when shown. */
  label?: string;
  className?: string;
}

const MARK_VIEWBOX = "32 20 96 74";
const MARK_WIDTH_RATIO = 96 / 74;

/**
 * Canonical Crawlsel brand lockup: the approved Page Carousel mark, optionally
 * paired with the Crawlsel wordmark. The artwork is used verbatim; only its
 * rendered size changes.
 */
export function BrandLogo({ size = 24, showWordmark = false, label, className }: BrandLogoProps) {
  const iconLabel = showWordmark ? undefined : (label ?? publicConfig.appName);
  const classes = ["brand-logo", showWordmark ? "brand-logo--wordmark" : null, className]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={classes}>
      <svg
        className="brand-logo__mark"
        width={Math.round(size * MARK_WIDTH_RATIO)}
        height={size}
        viewBox={MARK_VIEWBOX}
        fill="none"
        role={iconLabel ? "img" : undefined}
        aria-label={iconLabel}
        aria-hidden={iconLabel ? undefined : true}
        focusable="false"
      >
        <g stroke="#AD48CE" strokeWidth="3.5" strokeLinejoin="round">
          <rect
            x="40"
            y="36"
            width="34"
            height="43"
            rx="6"
            fill="#101010"
            transform="rotate(-18 57 57)"
          />
          <rect
            x="86"
            y="36"
            width="34"
            height="43"
            rx="6"
            fill="#101010"
            transform="rotate(18 103 57)"
          />
          <rect x="61" y="27" width="38" height="55" rx="6" fill="#AD48CE" />
          <path d="M70 39H90M70 48H85" stroke="#101010" strokeLinecap="round" />
        </g>
      </svg>
      {showWordmark ? <span className="brand-logo__wordmark">{publicConfig.appName}</span> : null}
    </span>
  );
}

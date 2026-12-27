/**
 * Compact extraction-history illustration: a document list with a clock,
 * built from neutral surfaces and one restrained purple accent.
 */
export function HistoryEmptyIllustration() {
  return (
    <svg
      width="88"
      height="88"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="history-empty-illustration"
    >
      <rect
        x="15"
        y="9"
        width="50"
        height="68"
        rx="8"
        fill="var(--color-bg-elevated)"
        stroke="var(--color-border)"
        strokeWidth="1.5"
      />
      <rect x="25" y="21" width="18" height="3.5" rx="1.75" fill="var(--color-accent)" />
      <rect
        x="25"
        y="33"
        width="6"
        height="6"
        rx="1.5"
        fill="var(--color-surface)"
        stroke="var(--color-border)"
      />
      <rect x="36" y="34.5" width="19" height="3" rx="1.5" fill="var(--color-border-strong)" />
      <rect
        x="25"
        y="45"
        width="6"
        height="6"
        rx="1.5"
        fill="var(--color-surface)"
        stroke="var(--color-border)"
      />
      <rect x="36" y="46.5" width="19" height="3" rx="1.5" fill="var(--color-border-strong)" />
      <rect
        x="25"
        y="57"
        width="6"
        height="6"
        rx="1.5"
        fill="var(--color-surface)"
        stroke="var(--color-border)"
      />
      <rect x="36" y="58.5" width="12" height="3" rx="1.5" fill="var(--color-border-strong)" />
      <circle
        cx="68"
        cy="68"
        r="16"
        fill="var(--color-bg-elevated)"
        stroke="var(--color-border)"
        strokeWidth="1.5"
      />
      <path
        d="M68 59V68L75 72"
        stroke="var(--color-accent)"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="68" cy="68" r="1.75" fill="var(--color-accent)" />
    </svg>
  );
}

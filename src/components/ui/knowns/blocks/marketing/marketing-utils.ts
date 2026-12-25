/** @registry part-of="marketing-core" (trimmed to the action contract used by the FAQ block) */

export interface MarketingAction {
  label: string;
  href?: string;
  onClick?: () => void;
  /** Opens in a new tab with rel="noreferrer". */
  external?: boolean;
  /** Extra plain attributes on the element, such as data-track for analytics. */
  attrs?: Record<string, string>;
}

import { useTabIndicator } from "~/components/ui/use-tab-indicator";
import {
  ANNUAL_PRICING_PREVIEW,
  BILLING_INTERVALS,
  type BillingInterval,
} from "~/features/billing/pricing-preview";

const INTERVAL_LABELS = {
  monthly: "Monthly",
  yearly: "Yearly",
} as const satisfies Record<BillingInterval, string>;

export interface BillingIntervalSelectorProps {
  value: BillingInterval;
  onChange: (value: BillingInterval) => void;
}

/**
 * One shared billing interval control. A single measured surface slides
 * between the two content-sized options; the cards receive the same state.
 */
export function BillingIntervalSelector({ value, onChange }: BillingIntervalSelectorProps) {
  const { tabsRef, indicator, animated } = useTabIndicator(value, "data-billing-interval");
  const ready = indicator !== null;

  return (
    <div
      ref={tabsRef}
      role="radiogroup"
      aria-label="Billing interval"
      className="pricing-billing"
      data-ready={ready ? "true" : "false"}
    >
      <span
        aria-hidden="true"
        className="pricing-billing__indicator"
        data-ready={ready ? "true" : "false"}
        data-animate={animated ? "true" : "false"}
        style={
          indicator
            ? {
                transform: `translate(${indicator.x}px, ${indicator.y}px)`,
                width: `${indicator.width}px`,
                height: `${indicator.height}px`,
              }
            : undefined
        }
      />
      {BILLING_INTERVALS.map((interval) => {
        const selected = interval === value;
        return (
          <label
            key={interval}
            data-billing-interval={interval}
            data-selected={selected ? "true" : "false"}
            className="pricing-billing__option"
          >
            <input
              type="radio"
              name="billing-interval"
              value={interval}
              checked={selected}
              aria-controls="pricing-plans"
              onChange={() => onChange(interval)}
              className="visually-hidden"
            />
            <span>{INTERVAL_LABELS[interval]}</span>
            {interval === "yearly" ? (
              <span className="pricing-billing__save">
                · Save {ANNUAL_PRICING_PREVIEW.discountPercent}%
              </span>
            ) : null}
          </label>
        );
      })}
    </div>
  );
}

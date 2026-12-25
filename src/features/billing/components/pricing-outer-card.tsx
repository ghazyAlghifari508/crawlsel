import type { ReactNode } from "react";
import { MicroSlatsBackground } from "./micro-slats-background";

export interface PricingOuterCardProps {
  children: ReactNode;
}

/**
 * UI-16: the decorative frame around the unified pricing panel. MicroSlats is
 * clipped to this card only; the inner pricing surface stays opaque and
 * determines the card's natural height.
 */
export function PricingOuterCard({ children }: PricingOuterCardProps) {
  return (
    <div className="pricing-outer-card">
      <div aria-hidden="true" className="pricing-outer-card__background">
        <MicroSlatsBackground />
      </div>
      <div className="pricing-outer-card__content">{children}</div>
    </div>
  );
}

import { FaqSection } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { pricingFaqItems } from "../faq-content";

/** Commercial FAQ for the Pricing page, below the pricing comparison and credit rules. */
export function PricingFaq() {
  return <FaqSection idPrefix="pricing-faq-" items={pricingFaqItems} />;
}

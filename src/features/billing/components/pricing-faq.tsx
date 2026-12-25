import { FaqSection } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { pricingFaqItems } from "../faq-content";

/**
 * Commercial FAQ for the Pricing page. The accordion rows use the full pricing
 * composition width; only the expanded answer paragraphs keep a reading measure.
 */
export function PricingFaq() {
  const items = pricingFaqItems.map((item) => ({
    ...item,
    answer: <p className="pricing-faq__answer">{item.answer}</p>,
  }));

  return (
    <div className="pricing-faq">
      <FaqSection idPrefix="pricing-faq-" items={items} />
    </div>
  );
}

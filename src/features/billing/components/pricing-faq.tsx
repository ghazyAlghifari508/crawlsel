import { FaqSection } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { pricingFaqItems } from "../faq-content";

/**
 * Commercial FAQ for the Pricing page. The shared wide FAQ layout spans the
 * pricing composition width; only expanded answer paragraphs keep a reading measure.
 */
export function PricingFaq() {
  const items = pricingFaqItems.map((item) => ({
    ...item,
    answer: <p className="faq-section__answer">{item.answer}</p>,
  }));

  return <FaqSection className="faq-section--wide" idPrefix="pricing-faq-" items={items} />;
}

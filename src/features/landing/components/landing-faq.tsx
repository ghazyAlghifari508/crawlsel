import { FaqSection } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { generalFaqItems } from "../content";

/** General product FAQ for the landing page, below the pricing section. */
export function LandingFaq() {
  const items = generalFaqItems.map((item) => ({
    ...item,
    answer: <p className="faq-section__answer">{item.answer}</p>,
  }));

  return (
    <div id="faq" className="landing-faq">
      <FaqSection className="faq-section--wide" idPrefix="faq-" items={items} />
    </div>
  );
}

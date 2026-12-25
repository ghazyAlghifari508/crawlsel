import { FaqSection } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { generalFaqItems } from "../content";

/** General product FAQ for the landing page, below the pricing section. */
export function LandingFaq() {
  return (
    <div id="faq" className="landing-faq">
      <FaqSection idPrefix="faq-" items={generalFaqItems} />
    </div>
  );
}

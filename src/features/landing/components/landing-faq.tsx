import { FaqSection } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { LANDING_FAQ_CATEGORIES, LANDING_FAQ_ITEMS } from "../content";

/**
 * UI-09 landing FAQ: the Knowns UI stacked block, wired to Crawlsel's product
 * content and Wonder Design tokens. Search and category filters are local; no
 * request or credit is involved.
 */
export function LandingFaq() {
  return (
    <FaqSection
      className="landing-faq"
      layout="stacked"
      idPrefix="faq-"
      title="Frequently asked questions"
      lead="Everything you need to know about Crawlsel, credits, and website extraction."
      categories={LANDING_FAQ_CATEGORIES}
      items={LANDING_FAQ_ITEMS}
      contact={false}
    />
  );
}

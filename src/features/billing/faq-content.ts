import type { FaqItem } from "~/components/ui/knowns/blocks/marketing/faq-section";
import {
  EXTRACTION_CREDIT_COSTS,
  getPlanDefinition,
  getPublicPricingCatalog,
  PLAN_IDS,
} from "~/features/billing/catalog";
import { SCRAPE_MODES } from "~/features/scrape/types/status";

const freePlan = getPlanDefinition("free");
const policies = getPublicPricingCatalog().policies;

const htmlCost = EXTRACTION_CREDIT_COSTS.html.credits;
const imageCost = EXTRACTION_CREDIT_COSTS.images.credits;
const designCost = EXTRACTION_CREDIT_COSTS.design.credits;
const crawlCost = EXTRACTION_CREDIT_COSTS.crawl.creditsPerPage;
const crawlUnit = crawlCost === 1 ? "credit" : "credits";

const modeCountLabel = SCRAPE_MODES.length === 4 ? "four" : String(SCRAPE_MODES.length);
const planCountLabel = PLAN_IDS.length === 3 ? "three" : String(PLAN_IDS.length);

const renewalAnswer = policies.manualMonthlyRenewal
  ? "No. Paid plans use manual renewal, so you are not automatically charged for another subscription period."
  : "Yes. Paid plans renew automatically.";

/**
 * Commercial FAQ for the Pricing page. Values come from the canonical billing
 * catalog; payment and entitlement logic live outside this dataset.
 */
export const pricingFaqItems: FaqItem[] = [
  {
    id: "is-crawlsel-free-to-use",
    question: "Is Crawlsel free to use?",
    answer: `Yes. The Free plan includes ${freePlan.monthlyCredits} monthly credits and access to all ${modeCountLabel} extraction modes.`,
  },
  {
    id: "how-are-credits-calculated",
    question: "How are credits calculated?",
    answer: `Scrape HTML costs ${htmlCost} credits, Scrape Images costs ${imageCost} credits, Generate DESIGN.md costs ${designCost} credits, and Crawl Website costs ${crawlCost} ${crawlUnit} per completed page. HTML, Images, and DESIGN.md jobs reserve their full cost when the job is created, charge it on completion, and release it if the job fails. Crawl Website reserves ${crawlCost} ${crawlUnit} per allowed page up front, settles against the pages that complete, and releases any unused credits.`,
  },
  {
    id: "what-is-the-difference-between-free-pro-and-max",
    question: "What is the difference between Free, Pro, and Max?",
    answer: `All ${planCountLabel} plans include access to the ${modeCountLabel} extraction modes. Paid plans provide more monthly credits, higher concurrent job limits, and larger website crawl limits.`,
  },
  {
    id: "will-my-subscription-renew-automatically",
    question: "Will my subscription renew automatically?",
    answer: renewalAnswer,
  },
  {
    id: "what-happens-when-i-run-out-of-credits",
    question: "What happens when I run out of credits?",
    answer:
      "When your available balance is lower than the credits an extraction needs, Crawlsel blocks the request with an insufficient-credits message and does not create the job. Unused credits expire at the end of the period and do not roll over. Free credits refresh with each monthly Free period, and paid credits are allocated when a renewal period starts. Crawlsel does not top up your balance or upgrade your plan automatically.",
  },
];

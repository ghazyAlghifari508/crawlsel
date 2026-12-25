import type { FaqItem } from "~/components/ui/knowns/blocks/marketing/faq-section";
import {
  EXTRACTION_CREDIT_COSTS,
  formatIdr,
  getPlanDefinition,
  getPublicPricingCatalog,
  PLAN_IDS,
  type PlanCatalogEntry,
} from "~/features/billing/catalog";
import { SCRAPE_MODES } from "~/features/scrape/types/status";

const freePlan = getPlanDefinition("free");
const proPlan = getPlanDefinition("pro");
const maxPlan = getPlanDefinition("max");
const policies = getPublicPricingCatalog().policies;

const htmlCost = EXTRACTION_CREDIT_COSTS.html.credits;
const imageCost = EXTRACTION_CREDIT_COSTS.images.credits;
const designCost = EXTRACTION_CREDIT_COSTS.design.credits;
const crawlCost = EXTRACTION_CREDIT_COSTS.crawl.creditsPerPage;
const crawlUnit = crawlCost === 1 ? "credit" : "credits";

const modeCountLabel = SCRAPE_MODES.length === 4 ? "four" : String(SCRAPE_MODES.length);
const planCountLabel = PLAN_IDS.length === 3 ? "three" : String(PLAN_IDS.length);

function concurrentLabel(jobs: number): string {
  return `${jobs} concurrent job${jobs === 1 ? "" : "s"}`;
}

function planCapacity(plan: PlanCatalogEntry): string {
  return `${plan.name} includes ${plan.monthlyCredits.toLocaleString("en-US")} monthly credits, ${concurrentLabel(plan.entitlements.concurrentJobs)}, and up to ${plan.entitlements.maxPagesPerCrawl} pages per crawl`;
}

const renewalAnswer = policies.manualMonthlyRenewal
  ? "No. Paid plans use manual renewal, so you are not automatically charged for another subscription period."
  : "Yes. Paid plans renew automatically.";

const rolloverAnswer = policies.creditRollover
  ? "Yes. Unused credits carry over to your next period."
  : "No. Unused credits expire at the end of your current monthly period and do not roll over. A fresh allocation is granted when your next period starts.";

/**
 * Commercial FAQ for the Pricing page. Values come from the canonical billing
 * catalog; payment and entitlement logic live outside this dataset.
 */
export const pricingFaqItems: FaqItem[] = [
  {
    id: "is-crawlsel-free-to-use",
    question: "Is Crawlsel free to use?",
    answer: `Yes. Every account starts on the Free plan with ${freePlan.monthlyCredits.toLocaleString("en-US")} monthly credits and access to all ${modeCountLabel} extraction modes, plus ${concurrentLabel(freePlan.entitlements.concurrentJobs)} and up to ${freePlan.entitlements.maxPagesPerCrawl} pages per crawl.`,
  },
  {
    id: "how-are-credits-calculated",
    question: "How are credits calculated?",
    answer: `Scrape HTML costs ${htmlCost} credits, Scrape Images ${imageCost}, and Generate DESIGN.md ${designCost} per extraction. Crawl Website costs ${crawlCost} ${crawlUnit} per unique completed page: it reserves ${crawlCost} ${crawlUnit} per allowed page up front, settles against the pages that complete, and releases unused credits. Fixed-cost jobs reserve their full cost when created, charge it on completion, and release it if the job fails.`,
  },
  {
    id: "what-is-the-difference-between-free-pro-and-max",
    question: "What is the difference between Free, Pro, and Max?",
    answer: `All ${planCountLabel} plans include the same extraction modes and features. They differ in capacity: ${planCapacity(freePlan)}; ${planCapacity(proPlan)}; ${planCapacity(maxPlan)}.`,
  },
  {
    id: "will-my-subscription-renew-automatically",
    question: "Will my subscription renew automatically?",
    answer: renewalAnswer,
  },
  {
    id: "do-unused-credits-roll-over",
    question: "Do unused credits roll over?",
    answer: rolloverAnswer,
  },
  {
    id: "can-i-upgrade-or-downgrade-my-plan",
    question: "Can I upgrade or downgrade my plan?",
    answer: `Switching from Free to Pro or Max activates immediately at the plan's monthly price with its monthly credits and replaces your current balance. Upgrading from Pro to Max also activates immediately at the full ${formatIdr(maxPlan.monthlyPriceIdr)} monthly price with ${maxPlan.monthlyCredits.toLocaleString("en-US")} new credits; unused credits do not roll over. Downgrades and renewals are scheduled: you pay for the next period when you start the change, and the new plan starts when your current period ends with its credits allocated then. You cannot start another change while a checkout is pending or a plan change is already scheduled.`,
  },
  {
    id: "what-happens-when-i-run-out-of-credits",
    question: "What happens when I run out of credits?",
    answer:
      "When your available balance is lower than the credits an extraction requires, Crawlsel blocks the request with an insufficient-credits message and does not create the job. It does not top up your balance or upgrade your plan automatically.",
  },
];

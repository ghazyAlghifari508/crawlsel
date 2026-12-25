import type { FaqItem } from "~/components/ui/knowns/blocks/marketing/faq-section";
import {
  EXTRACTION_CREDIT_COSTS,
  getPlanDefinition,
  getPublicPricingCatalog,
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
const modeCount = SCRAPE_MODES.length;
const modeCountLabel = modeCount === 4 ? "four" : String(modeCount);

const downloadSentence = [freePlan, proPlan, maxPlan].every(
  (plan) => plan.entitlements.copyAndDownload,
)
  ? " Copy and download are available on every plan."
  : "";

const renewalSentence = policies.manualMonthlyRenewal
  ? "Paid plans use manual monthly renewal: you start each renewal yourself, and Crawlsel does not charge you automatically for another period."
  : "Paid plans renew automatically.";
const rolloverSentence = policies.creditRollover
  ? "Unused credits roll over."
  : "Unused credits expire at the end of their period and do not roll over.";

const concurrentLabel = (count: number) => `${count} concurrent ${count === 1 ? "job" : "jobs"}`;

export const LANDING_FAQ_CATEGORIES = ["Product", "Credits & Plans", "Security"];

/**
 * Landing FAQ content. Commercial values come from the canonical billing
 * catalog, and every answer is limited to behavior implemented by Crawlsel.
 */
export const LANDING_FAQ_ITEMS: FaqItem[] = [
  {
    id: "extract-from-website",
    category: "Product",
    question: "What can I extract from a website?",
    answer: `Crawlsel supports ${modeCountLabel} extraction modes: rendered HTML, DESIGN.md, images, and website crawling. Each mode produces a different type of resource for your design or development workflow.`,
  },
  {
    id: "design-md",
    category: "Product",
    question: "What is a DESIGN.md file?",
    answer:
      "A DESIGN.md file documents a website's visual characteristics, including typography, colors, spacing, and component styling. You can use it as a design reference when building your own interfaces.",
  },
  {
    id: "scraping-vs-crawling",
    category: "Product",
    question: "What is the difference between scraping and crawling?",
    answer:
      "Scraping extracts resources from an individual page. Crawling discovers and processes multiple linked pages within the same site, subject to your plan's page limit.",
  },
  {
    id: "html-in-react",
    category: "Product",
    question: "Can I use extracted HTML in a React project?",
    answer:
      "Yes. You can use extracted HTML as a reference when implementing your own React components. Crawlsel does not automatically convert HTML into production-ready React code.",
  },
  {
    id: "download-results",
    category: "Product",
    question: "Can I download my extraction results?",
    answer: `Yes. HTML extractions let you copy or download the complete HTML file and download the screenshot; DESIGN.md can be copied or downloaded as Markdown; images can be downloaded individually; and Crawl Website exports a website blueprint as Markdown.${downloadSentence}`,
  },
  {
    id: "account-required",
    category: "Product",
    question: "Do I need an account to use Crawlsel?",
    answer:
      "You can browse Crawlsel and configure an extraction without signing in. Running an extraction, opening stored results, and keeping history requires an account; sign-in is currently available with Google.",
  },
  {
    id: "free-plan",
    category: "Credits & Plans",
    question: "Is Crawlsel free to use?",
    answer: `Yes. The Free plan includes ${freePlan.monthlyCredits} monthly credits and access to all ${modeCountLabel} extraction modes.`,
  },
  {
    id: "credit-costs",
    category: "Credits & Plans",
    question: "How are credits calculated?",
    answer: `Scraping HTML costs ${htmlCost} credits, extracting images costs ${imageCost} credits, and generating DESIGN.md costs ${designCost} credits. Website crawling costs ${crawlCost} ${crawlUnit} per successfully extracted page. Fixed-cost jobs reserve their full cost when they start and release it if the job fails; crawl reservations settle against the pages that actually completed.`,
  },
  {
    id: "plan-differences",
    category: "Credits & Plans",
    question: "What is the difference between Free, Pro, and Max?",
    answer: `All ${modeCountLabel} extraction modes are available on every plan. Free includes ${freePlan.monthlyCredits} monthly credits, ${concurrentLabel(freePlan.entitlements.concurrentJobs)}, and crawls up to ${freePlan.entitlements.maxPagesPerCrawl} pages. Pro includes ${proPlan.monthlyCredits.toLocaleString("en-US")} credits, ${concurrentLabel(proPlan.entitlements.concurrentJobs)}, and ${proPlan.entitlements.maxPagesPerCrawl} pages per crawl. Max includes ${maxPlan.monthlyCredits.toLocaleString("en-US")} credits, ${concurrentLabel(maxPlan.entitlements.concurrentJobs)}, and ${maxPlan.entitlements.maxPagesPerCrawl} pages per crawl.`,
  },
  {
    id: "subscription-renewal",
    category: "Credits & Plans",
    question: "Will my subscription renew automatically?",
    answer: `${renewalSentence} ${rolloverSentence}`,
  },
  {
    id: "out-of-credits",
    category: "Credits & Plans",
    question: "What happens when I run out of credits?",
    answer: `Starting an extraction that needs more credits than your available balance is blocked with an insufficient-credits message, and the job is not created. Free credits refresh at the start of each monthly Free period; paid credits are allocated when a renewal period starts. ${rolloverSentence} Crawlsel does not top up or upgrade your plan automatically.`,
  },
  {
    id: "supported-websites",
    category: "Security",
    question: "Can Crawlsel extract any website?",
    answer:
      "Crawlsel is designed for supported public websites. Some websites may restrict automated access or require authentication, which can prevent successful extraction. Only public HTTP and HTTPS destinations are accepted; private, internal, and metadata addresses are rejected.",
  },
  {
    id: "private-pages",
    category: "Security",
    question: "Can I extract private or password-protected pages?",
    answer:
      "No. Crawlsel fetches public HTTP and HTTPS pages only. It does not sign in, submit credentials, or bypass paywalls, CAPTCHAs, or other access controls; pages that require authentication will fail or expose only their public content.",
  },
  {
    id: "reuse-extracted-assets",
    category: "Security",
    question: "Can I reuse extracted images and website designs?",
    answer:
      "Extracted resources may be used as references. Reusing third-party code, images, or other copyrighted materials remains subject to applicable licenses, permissions, and website terms.",
  },
  {
    id: "result-storage",
    category: "Security",
    question: "How are my extraction results stored?",
    answer:
      "Results are stored as owner-scoped artifacts: metadata in PostgreSQL and files in Crawlsel's configured artifact store (local filesystem or Cloudflare R2). Previews and downloads go through authenticated routes that verify the owning account. Deleting a scrape from your history queues its artifacts for removal.",
  },
];

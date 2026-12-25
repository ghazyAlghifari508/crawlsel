import type { FaqItem } from "~/components/ui/knowns/blocks/marketing/faq-section";
import { SCRAPE_MODES } from "~/features/scrape/types/status";

const modeCountLabel = SCRAPE_MODES.length === 4 ? "four" : String(SCRAPE_MODES.length);

/**
 * General product FAQ for the landing page. Commercial questions live on the
 * Pricing page; this dataset stays focused on extraction workflows.
 */
export const generalFaqItems: FaqItem[] = [
  {
    id: "what-can-i-extract-from-a-website",
    question: "What can I extract from a website?",
    answer: `Crawlsel supports ${modeCountLabel} extraction modes: rendered HTML, DESIGN.md, images, and website crawling. Each mode provides resources that you can use in your design and development workflows.`,
  },
  {
    id: "what-is-a-design-md-file",
    question: "What is a DESIGN.md file?",
    answer:
      "A DESIGN.md file documents a website's visual characteristics, including typography, colors, spacing, and component styling. It provides a structured design reference for building your own interfaces.",
  },
  {
    id: "what-is-the-difference-between-scraping-and-crawling",
    question: "What is the difference between scraping and crawling?",
    answer:
      "Scraping extracts resources from an individual web page. Crawling discovers and processes multiple linked pages within a website, subject to the applicable crawl limit.",
  },
  {
    id: "can-i-download-my-extraction-results",
    question: "Can I download my extraction results?",
    answer:
      "Yes. Scrape HTML lets you copy the HTML source and download the HTML file and screenshot. Generate DESIGN.md lets you copy or download the Markdown file. Scrape Images lets you download saved images individually. Crawl Website exports a website blueprint as Markdown.",
  },
  {
    id: "can-crawlsel-extract-any-website",
    question: "Can Crawlsel extract any website?",
    answer:
      "Crawlsel is designed for supported public websites. Websites that require authentication, restrict automated access, or have other technical limitations may not be accessible. Crawlsel only accepts public HTTP and HTTPS URLs and does not sign in or bypass access controls.",
  },
  {
    id: "can-i-reuse-extracted-code-designs-and-images",
    question: "Can I reuse extracted code, designs, and images?",
    answer:
      "Extracted resources can be used as references for your own projects. Reusing third-party code, images, and other copyrighted materials remains subject to applicable licenses, permissions, and website terms.",
  },
];

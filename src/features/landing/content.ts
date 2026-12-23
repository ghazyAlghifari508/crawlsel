import type { ScrapeMode } from "~/features/scrape/types/status";

export interface LandingModeStory {
  mode: ScrapeMode;
  /** What the user receives from this mode. */
  artifact: string;
  /** What the result interface lets them do with it. */
  capabilities: readonly string[];
}

export const LANDING_MODE_STORIES: readonly LandingModeStory[] = [
  {
    mode: "html",
    artifact: "HTML source, safe preview, screenshot",
    capabilities: [
      "Visual preview and syntax-highlighted source in one result",
      "Copy or download the complete extracted HTML",
      "Screenshot artifact whenever the capture produced one",
    ],
  },
  {
    mode: "design",
    artifact: "DESIGN.md and a measured inspector",
    capabilities: [
      "Palette, type scale, spacing, surfaces and component patterns",
      "Rendered and source views of the canonical document",
      "Copy, download, or hand the document to an AI agent",
    ],
  },
  {
    mode: "images",
    artifact: "Stored image set with metadata",
    capabilities: [
      "Format and type filters over an incrementally loaded gallery",
      "Original source, copy and individual download per image",
      "Honest partial and all-failed summaries grouped by cause",
    ],
  },
  {
    mode: "crawl",
    artifact: "Page inventory, sitemap and website blueprint",
    capabilities: [
      "Interactive sitemap plus a searchable page inventory",
      "Per-page explorer with headings, sections, links and images",
      "Website blueprint export from the persisted pages",
    ],
  },
];

export const LANDING_FAQ = [
  {
    question: "What can I extract from a website?",
    answer:
      "Four artifacts: the rendered HTML source with a safe preview, a measured DESIGN.md, the image set with metadata, and a bounded crawl of linked pages.",
  },
  {
    question: "Do I need an account?",
    answer:
      "You can browse modes and configure an extraction without signing in. Running one, opening results, and keeping history requires a Crawlsel account.",
  },
  {
    question: "How are credits charged?",
    answer:
      "HTML, Images and DESIGN.md reserve a fixed cost when a job starts. Crawl reserves one credit per allowed page and settles on the pages it actually completed.",
  },
  {
    question: "What does Crawlsel refuse to fetch?",
    answer:
      "Only public HTTP and HTTPS destinations. Private, internal and metadata addresses are rejected, and subresources are held to the same network policy.",
  },
] as const;

/**
 * Example document describing this interface with its real tokens. It mirrors
 * the generated DESIGN.md structure; it is a viewer example, not a live capture.
 */
export const SAMPLE_DESIGN_MD = `# Crawlsel - Style Reference

## Overview & Capture Confidence

**Source:** the Crawlsel interface.

**Analysis status:** example document describing this interface's own design tokens.

## Foundations / Shared Tokens

### Colors & Semantic Roles

| Semantic Role | Value | Confidence |
| --- | --- | --- |
| Base text | #ffffff | observed |
| Canvas | #0d0d0d | observed |
| Elevated surface | #141414 | observed |
| Accent | #bc49e9 | observed |
| Border | #3e3e3e | observed |

### Typography Scale

| Role | Family | Size | Weight | Line height | Letter spacing |
| --- | --- | --- | --- | --- | --- |
| Display | Uncut Sans | 42px | 600 | 43.68px | -1.05px |
| Large heading | Uncut Sans | 34px | 600 | 37.4px | -0.85px |
| Heading | Uncut Sans | 26px | 500 | 29.9px | -0.26px |
| Body | Inter | 16px | 400 | 24px | normal |
| Monospace | JetBrains Mono | 12px | 400 | 16px | 0.5px |

### Spacing & Shapes

- Base spacing unit: \`4px\`.
- Radius by component: buttons \`8px\`; surfaces \`10px\`; tags fully rounded.

## Component Specifications

### Buttons and CTAs

- Primary: foreground fill with canvas text, 8px radius, 14px medium label.
- Secondary: transparent fill with a 1px border; hover raises the border only.
- Focus: a 2px accent outline with a 2px offset, never removed.

## Do's & Don'ts

### DON'T

- Do not wrap every block in a card. *(evidence: flat sections with hairlines carry most of the layout.)*
- Do not show a progress percentage that the job did not persist. *(evidence: progress is read from stored status metadata.)*

## CSS Reference

\`\`\`css
:root {
  --background: #0d0d0d;
  --foreground: #ffffff;
  --surface: #202020;
  --accent: #bc49e9;
  --radius-control: 8px;
}
\`\`\`
`;

/** Representative markup of the hero composer, used by the source viewer demo. */
export const SAMPLE_HTML = `<form class="composer" action="/scrape" method="get">
  <div role="tablist" aria-label="Extraction mode">
    <button type="button" role="tab" aria-selected="true">Scrape HTML</button>
    <button type="button" role="tab" aria-selected="false">Generate DESIGN.md</button>
    <button type="button" role="tab" aria-selected="false">Scrape Images</button>
    <button type="button" role="tab" aria-selected="false">Crawl Website</button>
  </div>
  <label for="target-url">Website URL</label>
  <div class="url-field">
    <span aria-hidden="true">https://</span>
    <input id="target-url" name="url" type="url" inputmode="url"
      placeholder="example.com/page" required />
    <button type="submit">Extract</button>
  </div>
</form>`;

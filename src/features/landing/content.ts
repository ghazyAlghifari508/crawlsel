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

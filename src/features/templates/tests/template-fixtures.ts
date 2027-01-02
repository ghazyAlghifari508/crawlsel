import type { TemplateDesignData } from "~/features/templates/types/design-data";

/**
 * Development and test data only, written for this repository. It describes no
 * real brand or website, and nothing seeds it into a catalog.
 */

export const DEV_DESIGN_MD = `# Development Fixture — Paper Lantern

> Test data for the Crawlsel Templates library. Not a real product or brand.

## Visual direction

A quiet reading surface: warm paper, ink text and one amber accent.

## Colors

| Token | Value | Role |
| --- | --- | --- |
| paper | #faf7f0 | Page background |
| ink | #1d1b16 | Body text |
| amber | #b45309 | Primary action |

## Typography

System serif for headings, system sans-serif for body text.

## Spacing and shape

Base unit 8px. Corner radius 6px.

## Guidelines

- Do keep one primary action per view.
- Do not place amber text on the paper background below 18px.
`;

export const DEV_HTML_SOURCE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Development Fixture — Paper Lantern</title>
    <style>
      body { margin: 0; background: #faf7f0; color: #1d1b16; font-family: system-ui, sans-serif; }
      main { max-width: 40rem; margin: 0 auto; padding: 4rem 1.5rem; }
      h1 { font-family: Georgia, serif; }
      a { color: #b45309; }
    </style>
  </head>
  <body>
    <main>
      <h1>Paper Lantern</h1>
      <p>Development fixture for the Crawlsel Templates library. Not a real product.</p>
      <p><a href="#details">Read the details</a></p>
    </main>
  </body>
</html>
`;

export const DEV_DESIGN_DATA: TemplateDesignData = {
  schemaVersion: 1,
  visualDirection: { summary: "A quiet reading surface with one amber accent." },
  colors: [
    { name: "paper", value: "#faf7f0", role: "Page background" },
    { name: "ink", value: "#1d1b16", role: "Body text" },
    { name: "amber", value: "#b45309", role: "Primary action" },
  ],
  radius: [{ name: "default", value: "6px" }],
  guidelines: [{ kind: "do", text: "Keep one primary action per view." }],
  provenance: { origin: "authored", notes: "Development fixture." },
  parsing: { parserVersion: null, validatedAt: null, warnings: [] },
};

/** One transparent pixel. */
export const DEV_THUMBNAIL_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
  "hex",
);
export const DEV_HTML_ZIP = new Uint8Array(
  Buffer.from(
    "UEsDBBQAAAAAAAAAIl7+8d1fMAAAADAAAAAMAAAAZXhhbXBsZS5odG1sPCFkb2N0eXBlIGh0bWw+PGh0bWw+PGJvZHk+RXhhbXBsZTwvYm9keT48L2h0bWw+UEsBAhQAFAAAAAAAAAAiXv7x3V8wAAAAMAAAAAwAAAAAAAAAAAAAAIABAAAAAGV4YW1wbGUuaHRtbFBLBQYAAAAAAQABADoAAABaAAAAAAA=",
    "base64",
  ),
);

import type { DesignLanguage } from "~/features/scrape/types/design-language";

export const VALID_EXTRACTION_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03,
  0x03, 0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08, 0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07,
  0x07, 0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a, 0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d,
  0x0e, 0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11, 0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f,
  0x17, 0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x09, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x37, 0xff, 0xd9,
]);

export const RICH_EXTRACTION_HTML =
  "<!doctype html><html><head><title>Fixture Site</title></head><body><h1>Hello Original</h1></body></html>";

export const RICH_EXTRACTION_PREVIEW =
  "<!doctype html><html><head><title>Fixture Site</title><style>body{color:#111}</style></head><body><h1>Hello Preview</h1></body></html>";

export const RICH_CANONICAL_LANGUAGE: DesignLanguage = {
  version: 1,
  views: [
    {
      viewport: { width: 1440, height: 900 },
      appearance: "light",
      spacingBaseUnit: 8,
      paints: [
        { id: "p-bg", value: "#faf9f5", alpha: 1, roles: ["canvas"] },
        { id: "p-ink", value: "#191816", alpha: 1, roles: ["text", "action-fill"] },
      ],
      aliases: [
        { id: "a-bg", role: "canvas", paint: "p-bg" },
        { id: "a-ink", role: "text", paint: "p-ink" },
        { id: "a-act", role: "action-fill", paint: "p-ink" },
      ],
      typography: [
        {
          id: "t-h1",
          roles: ["h1"],
          properties: {
            "font-family": "Inter, sans-serif",
            "font-size": "32px",
            "line-height": "38px",
          },
        },
      ],
      spacing: [{ property: "padding", value: "24px", roles: ["card"] }],
      shapes: [{ value: "8px", shape: "exact", roles: ["card"] }],
      borders: [{ width: "1px", style: "solid", color: "#e4e2dc", roles: ["card"] }],
      shadows: [],
      components: [
        {
          id: "c-btn",
          role: "button",
          variants: [
            {
              id: "v-1",
              parts: [
                {
                  id: "root",
                  role: "root",
                  dimensions: { width: 120, height: 40 },
                  styles: { padding: "8px 16px" },
                  paints: { background: "p-ink" },
                },
              ],
              states: [],
            },
          ],
        },
      ],
      layouts: [
        {
          role: "header",
          dimensions: { width: 1440, height: 64 },
          styles: { display: "flex", "justify-content": "space-between" },
          children: [{ role: "nav", dimensions: { width: 400, height: 32 }, x: 40, y: 16 }],
        },
      ],
      media: [
        { role: "svg", dimensions: { width: 16, height: 16 }, styles: { stroke: "currentColor" } },
        { role: "img", dimensions: { width: 640, height: 360 }, styles: { "object-fit": "cover" } },
      ],
      motion: [{ role: "button", declarations: { "transition-duration": "150ms" } }],
      interpretation: {
        essence: "Calm editorial interface.",
        overview: "Balanced typography with restrained surface contrast.",
        identity: "Sharp hairline framing.",
        principles: ["Keep contrast readable."],
        recommendations: ["Preserve 8px spatial rhythm."],
        componentPatterns: [{ name: "Button", description: "Solid ink action control." }],
        families: [{ family: "c-btn", description: "Primary action button family." }],
        artDirection: [{ mediaIndex: 1, description: "Wide editorial photography." }],
      },
    },
    {
      viewport: { width: 390, height: 844 },
      appearance: "light",
      paints: [{ id: "p-bg-m", value: "#faf9f5", alpha: 1, roles: ["canvas"] }],
      aliases: [{ id: "a-bg-m", role: "canvas", paint: "p-bg-m" }],
      typography: [],
      spacing: [],
      shapes: [],
      borders: [],
      shadows: [],
      components: [],
      layouts: [],
      media: [],
      motion: [],
    },
  ],
  responsive: [
    {
      role: "header",
      property: "padding-inline",
      values: [
        { view: 1, value: "32px" },
        { view: 2, value: "16px" },
      ],
    },
  ],
};

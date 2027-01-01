/**
 * Original controlled DESIGN.md evaluation fixtures for TPL-03 verification.
 * These documents describe invented test systems only, contain no proprietary
 * third-party content, and are never seeded into the production Templates catalog.
 */

export {
  FIXTURE_COMPOSITE_COMPONENTS,
  FIXTURE_MODERN_COLORS,
  FIXTURE_SEMANTIC_REFS,
  FIXTURE_UNSAFE_MALFORMED,
} from "./design-parser-edge-fixtures";

export const FIXTURE_TABLE_ORIENTED = `# Atlas Ledger — Design Guide

> Calm financial workspace built on crisp boundaries and legible tabular numbers.

## Palette

| Token | Name | Value | Role | Group |
| --- | --- | --- | --- | --- |
| --bg-canvas | Paper | #f8f7f4 | Page background | surface |
| --fg-body | Ink | #1a1b1f | Primary body copy | text |
| --action-bg | Cobalt | #1d4ed8 | Primary action fill | brand |
| --action-fg | Snow | #ffffff | Primary action label | text |
| --border-subtle | Hairline | #e2e0da | Panel dividers | border |

## Type Scale

| Style | Typeface | Size / Line height | Weight / Style | Tracking | Use |
| --- | --- | --- | --- | --- | --- |
| Display | Inter, system-ui, sans-serif | 2.25rem / 1.15 | 600 / normal | -0.02em | Page title |
| Body | Inter, system-ui, sans-serif | 0.9375rem / 1.55 | 400 / normal | 0 | Paragraphs |
| Numeric | JetBrains Mono, monospace | 13px / 1.4 | 500 / normal | 0 | Ledger amounts |

## Spacing & Density

Base unit 4px.

| Token | Property | Value | Purpose |
| --- | --- | --- | --- |
| space-2 | gap | 8px | Tight item spacing |
| space-4 | padding | 16px | Default inset |
| space-6 | padding | 24px | Section padding |
| btn-pad | padding | 8px 14px | Button padding |

## Corners & Borders

| Radius | Shape | Dimension | Context |
| --- | --- | --- | --- |
| 6px | rounded | 120x36 | Controls |
| 999px | pill | 96x28 | Status chip |
| 10px | rounded | 320x200 | Card surface |

| Width | Style | Color | Use |
| --- | --- | --- | --- |
| 1px | solid | #e2e0da | Card outline |

## Surfaces & Shadows

| Level | Color | Purpose |
| --- | --- | --- |
| Canvas | #f8f7f4 | Outer backdrop |
| Elevated | #ffffff | Active drawer |

| Shadow | Purpose |
| --- | --- |
| 0 1px 2px rgba(26, 27, 31, 0.06), 0 8px 24px rgba(26, 27, 31, 0.08) | Floating popover |

## Do's and Don'ts

- Do: keep one primary action visible in each toolbar.
- Don't: mix serif headings into tabular data views.
- Ensure keyboard focus outlines meet 3:1 contrast against adjacent surfaces.
`;

export const FIXTURE_PROSE_ORIENTED = `# Reading Room Notes

A light theme designed for long-form essays with quiet warmth and minimal ornament.

## Aesthetic & Philosophy

Pages emphasize generous margins and steady vertical pacing. Color is reserved for subtle dividers and links so reading remains effortless.

## Guiding Principles

- Prioritize clarity over decorative density.
- Keep navigation unobtrusive while scrolling.

## Colours

- Cream background (#f6f1e7): default canvas across essay views.
- Charcoal ink (#22201d): main heading and body copy color.
- Terracotta link (#9a3412): interactive inline anchors.

## Fonts & Hierarchy

- Display font: Newsreader, Georgia, serif (400, 600) used for essay titles.
- Body font: Source Sans 3, system-ui, sans-serif (400, 500) for long-form prose.
- Essay title: 2.5rem / 1.15
- Paragraph: 1.0625rem / 1.7

## Layout Approach

| Region | Constraint |
| --- | --- |
| Reading column | max-width: 65ch centered |
| Homepage example | Two-column featured essay split |
`;

export const FIXTURE_CSS_TOKEN_ORIENTED = `# Token Sheet Reference

## Design Variables

\`\`\`css
:root {
  --palette-slate-900: #111827;
  --palette-slate-50: #f9fafb;
  --color-canvas: var(--palette-slate-50);
  --color-text: var(--palette-slate-900);
  --font-display: "Instrument Sans", sans-serif;
  --space-sm: 0.5rem;
  --space-md: 1rem;
  --radius-card: 12px;
  --shadow-card: 0 2px 6px rgba(17, 24, 39, 0.08);
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --duration-fast: 150ms;
}

@theme static {
  --color-brand-accent: #0f766e;
  --spacing-section: 3rem;
  --radius-pill: 9999px;
  --breakpoint-tablet: 768px;
}

.card-panel {
  padding: 20px;
  border-radius: 12px;
  border: 1px solid var(--palette-slate-900);
}
\`\`\`
`;

export const FIXTURE_MIXED_CODE = `# Hybrid Spec

## Visual Identity

Compact utility dashboard using crisp monochrome panels.

## Color Tokens

\`\`\`json
{
  "color": {
    "$type": "color",
    "base": {
      "ink": { "$value": "#0f172a", "$description": "Primary ink" },
      "surface": { "$value": "#ffffff" }
    },
    "semantic": {
      "text": { "$value": "{color.base.ink}" },
      "panel": { "$ref": "#/color/base/surface" }
    }
  },
  "type": {
    "heading": {
      "$type": "typography",
      "$value": {
        "fontFamily": "Inter, sans-serif",
        "fontSize": { "value": 24, "unit": "px" },
        "fontWeight": 600,
        "lineHeight": 1.25
      }
    }
  },
  "spacing": {
    "md": { "$type": "dimension", "$value": { "value": 16, "unit": "px" } }
  },
  "elevation": {
    "soft": {
      "$type": "shadow",
      "$value": {
        "color": { "colorSpace": "srgb", "components": [0, 0, 0], "alpha": 0.12, "hex": "#000000" },
        "offsetX": { "value": 0, "unit": "px" },
        "offsetY": { "value": 4, "unit": "px" },
        "blur": { "value": 12, "unit": "px" },
        "spread": { "value": 0, "unit": "px" }
      }
    }
  }
}
\`\`\`

## Arbitrary API Payload (must not become tokens)

\`\`\`json
{
  "user": { "id": "u-123", "name": "Example", "active": true },
  "items": [1, 2, 3]
}
\`\`\`

## Implementation Notes

\`\`\`html
<button class="action">Continue</button>
\`\`\`
`;

export const FIXTURE_PARTIAL_INCOMPLETE = `# Minimal Color Memo

## Swatches

| Name | Hex |
| --- | --- |
| Backdrop | #fcfcfd |
| Ink | #18181b |

## Changelog Note

Updated references from issue #123456 and commit #abcdef without changing colors.
`;

export const FIXTURE_CONFLICTING_DEFS = `# Conflict Evaluation

## Colors

| Token | Value | Role |
| --- | --- | --- |
| --ink | #1e293b | Body text |
| --border-strong | #1e293b | Card border |
| --action-fill | #1e293b | Action fill |
| --accent | #2563eb | Primary accent |
| --accent | #7c3aed | Secondary accent |

## Styles

\`\`\`css
:root {
  --space-unit: 4px;
  --space-unit: 8px;
}
\`\`\`
`;
